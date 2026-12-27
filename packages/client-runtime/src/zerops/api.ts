/**
 * Zerops account client — sign-in, TOTP, refresh, and the read-only project
 * calls the Zerops Mate entry flow needs.
 *
 * Deliberately plain async/await (no Effect runtime): this talks to the Zerops
 * REST API, not to a mate server, so it needs neither the contracts package nor
 * the orchestration machinery. It is
 * the **one** Zerops auth model of the client.
 *
 * The access token stays on the client. It is presented to the Zerops API and,
 * once per identity bootstrap, to the mate server — nowhere else, and never
 * persisted server-side.
 */

import { ZeropsApiError, ZeropsWriteNotSent, type ZeropsApiErrorKind } from "./errors.ts";
import type {
  ZeropsOrganization,
  ZeropsOrganizationInvitation,
  ZeropsUser,
} from "./api/account.ts";
import type { ZeropsProject } from "./api/project.ts";
import { activeZeropsMemberships } from "./accountScope.ts";
import { DEFAULT_ZEROPS_API_BASE } from "./apiBase.ts";
import { keptPicture } from "./memberPicture.ts";
import {
  isUsableZeropsSession,
  isZeropsSession,
  requiresZeropsTwoFactor,
  type ZeropsSession,
} from "./session.ts";

const PUBLIC_API_PREFIX = "/api/rest/public";

/** The person's Zerops access token and its expiry (ISO). */
export interface ZeropsAccess {
  readonly token: string;
  readonly expiresAt: string;
}

/**
 * Why a caller asks for the access token. `refused`, a token HQ refused, renews the session first
 * unless a renewal has already replaced it. `operationAtMs`, the wall-clock instant a person's
 * press hands the token to an HQ operation that runs on it after the request ends, renews first a
 * session {@link operationTokenFresh} says ends too soon.
 */
export type ZeropsAccessAsk = { readonly refused: string } | { readonly operationAtMs: number };

/**
 * The least life a token handed to an HQ operation has: one hour, the maintainers' decision.
 * `@zerops/session` renews the session in every visible page of it 5 to 30 minutes (random per
 * page) before its `expiresAt`, and Zerops revokes the access token it replaces at once, so a
 * handed token lives at least 30 minutes after the press.
 */
const OPERATION_TOKEN_MIN_LIFE_MS = 60 * 60_000;

/**
 * A session expiring at `expiresAtMs` hands an operation pressed at `nowMs` its token as is: it
 * has at least {@link OPERATION_TOKEN_MIN_LIFE_MS} left. An expiry that does not read as an
 * instant says nothing, and the token is handed as is.
 */
function operationTokenFresh(expiresAtMs: number, nowMs: number): boolean {
  return !Number.isFinite(expiresAtMs) || expiresAtMs - nowMs >= OPERATION_TOKEN_MIN_LIFE_MS;
}

/** Whether `ask` renews `held` before its token is handed. */
function renewsBeforeHanding(held: ZeropsSession, ask: ZeropsAccessAsk | undefined): boolean {
  if (ask === undefined) return false;
  if ("refused" in ask) return held.accessToken === ask.refused;
  return !operationTokenFresh(Date.parse(held.expiresAt), ask.operationAtMs);
}

/**
 * zcp's own reading of `ZCP_MATE_ENABLED`, the service env key it keys every mate-shaped effect
 * off: `1` or `true`, case-insensitive, surrounding space tolerated. Deliberately forgiving,
 * because it is a value a person types into a service's env in the Zerops GUI, where a silently
 * ignored spelling is indistinguishable from a broken feature.
 */
export function readsAsEnabled(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true";
}

interface ZeropsLoginResponse {
  readonly auth: ZeropsSession;
  /** Null while a second factor is still outstanding. */
  readonly user: ZeropsUser | null;
}

/** The longest a `Retry-After` holds a read: a header asking for a day is read as ten minutes. */
const RETRY_AFTER_CAP_MS = 10 * 60_000;

/**
 * How long Zerops has to answer a request whose caller sets no bound of its own (the pattern "a
 * call to Zerops"): a person waits on it. A read gets the person's whole read, about 8 s, for
 * all its tries: one refused unreadably is asked once more within them, the stream machine retries
 * the data reads, and the person's own press retries the rest. A write gets a clear request's 10 s
 * (the slowest measured, a mint, took 5.1 s). The person's screen says the wait is slow long before
 * (`SLOW_AFTER_MS`).
 */
const READ_BOUND_MS = 8_000;
const WRITE_BOUND_MS = 10_000;

/** A lost answer to an account write (a sign-in, a second factor): it may have been taken. */
const ACCOUNT_WRITE_UNCERTAIN =
  "Zerops may have taken this, but its answer was lost. Try again in a moment.";

/**
 * A `Retry-After` header as milliseconds from `nowMs`: delta seconds or an HTTP date; `null` when
 * absent or unreadable, never negative and never past `RETRY_AFTER_CAP_MS`.
 */
function parseRetryAfterMs(header: string | null, nowMs: number): number | null {
  const value = header?.trim();
  if (!value) return null;
  if (/^\d+$/u.test(value)) return Math.min(RETRY_AFTER_CAP_MS, Number(value) * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.min(RETRY_AFTER_CAP_MS, Math.max(0, at - nowMs));
}

/** An organization's name and its picture, as a membership's record carries them. */
function organizationFace({
  client,
}: NonNullable<ZeropsUser["clientUserList"]>[number]): Pick<
  ZeropsOrganization,
  "name" | "picture"
> {
  const picture = keptPicture(client?.avatar);
  return {
    name: client?.accountName ?? client?.companyName ?? "Organization",
    ...(picture === null ? {} : { picture }),
  };
}

/**
 * Every org the account is an active member of. An account can belong to
 * several; callers select one exact membership before loading scoped data.
 */
export function zeropsClientsFromUser(user: ZeropsUser): ReadonlyArray<ZeropsOrganization> {
  return activeZeropsMemberships(user.clientUserList ?? []).map(
    ({ id, membershipId, membership }) => ({
      id,
      membershipId,
      ...organizationFace(membership),
      ...(membership.roleCode ? { roleCode: membership.roleCode } : {}),
      ...(membership.canCreateProjects !== undefined
        ? { canCreateProjects: membership.canCreateProjects }
        : {}),
      ...(membership.canViewFinances !== undefined
        ? { canViewFinances: membership.canViewFinances }
        : {}),
      ...(membership.canEditFinances !== undefined
        ? { canEditFinances: membership.canEditFinances }
        : {}),
    }),
  );
}

/**
 * Every organization whose invitation the account has not accepted yet: a `clientUserList` row
 * in `WAITING_AUTHORIZATION` (measured on a test account's row, 2026-11-08). The row carries no
 * accept token. Only the invitation email has one (`PUT /user/authorize-client`), so Mate can
 * show the invitation but cannot accept it.
 */
export function zeropsInvitationsFromUser(
  user: ZeropsUser,
): ReadonlyArray<ZeropsOrganizationInvitation> {
  const joined = new Set(zeropsClientsFromUser(user).map((organization) => organization.id));
  const seen = new Set<string>();
  const invitations: ZeropsOrganizationInvitation[] = [];
  for (const membership of user.clientUserList ?? []) {
    if (membership.status !== "WAITING_AUTHORIZATION") continue;
    const id = membership.clientId ?? membership.client?.id ?? "";
    if (!id || joined.has(id) || seen.has(id)) continue;
    seen.add(id);
    invitations.push({
      id,
      ...organizationFace(membership),
    });
  }
  return invitations;
}

export type FetchImplementation = (input: string, init?: RequestInit) => Promise<Response>;

function findString(value: unknown, keys: ReadonlyArray<string>): string | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  for (const key of keys) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  for (const candidate of Object.values(record)) {
    const nested = findString(candidate, keys);
    if (nested) return nested;
  }
  return null;
}

/** The code of Zerops' own error envelope, `{ error: { code } }`; `null` for any other body. */
function namedCodeOf(body: unknown): string | null {
  const error = (body as { readonly error?: { readonly code?: unknown } | null } | null)?.error;
  return typeof error?.code === "string" && error.code.trim() ? error.code.trim() : null;
}

/**
 * A 401, 403 or 404 is Zerops' no only where its envelope names one: a proxy, a restarting backend
 * or a cut body answers the same statuses and decides nothing (`unreadableRefusal`).
 */
function errorKindFor(
  status: number,
  code: string | null,
  named: string | null,
): ZeropsApiErrorKind {
  if (status === 401) return named === "notAuthorized" ? "expired-session" : "unexpected";
  if (status === 403) return named === null ? "unexpected" : "forbidden";
  if (status === 404)
    return named !== null && /notFound$/i.test(named) ? "not-found" : "unexpected";
  if (status === 400) {
    // A refresh token already spent or revoked: the session is over, whatever the status says.
    if (code === "refreshTokenInvalid") return "expired-session";
    // The API answers a made-up id with `400 projectNotFound`, so "gone" and
    // "malformed" have to be separated by the code, not the status.
    return code && /notFound$/i.test(code) ? "not-found" : "invalid-input";
  }
  if (status >= 500) return "server";
  return "unexpected";
}

async function apiErrorFromResponse(response: Response): Promise<ZeropsApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // An empty or non-JSON error response still carries a useful status.
  }
  const code = findString(body, ["code", "errorCode"]);
  const backendMessage = findString(body, ["message", "detail", "description"]);
  const kind = errorKindFor(response.status, code, namedCodeOf(body));
  const message =
    kind === "expired-session"
      ? "Your Zerops session has expired. Sign in again."
      : kind === "forbidden"
        ? "This Zerops account is not allowed to do that."
        : (backendMessage ?? `Zerops API request failed (${response.status}).`);
  return new ZeropsApiError(
    message,
    kind,
    response.status,
    code,
    backendMessage ?? null,
    // @effect-diagnostics-next-line globalDate:off -- an HTTP date is read against the wall clock it names.
    parseRetryAfterMs(response.headers.get("retry-after"), Date.now()),
  );
}

/** Whether a refusal says nothing: a 401, 403 or 404 whose body does not name Zerops' own no. */
export const unreadableRefusal = (error: ZeropsApiError): boolean =>
  error.kind === "unexpected" &&
  (error.status === 401 || error.status === 403 || error.status === 404);

export interface ZeropsApiClientOptions {
  readonly baseUrl?: string;
  readonly fetch?: FetchImplementation;
  /** Fired whenever the held session changes — persist it, or clear on null. */
  readonly onSessionChange?: (session: ZeropsSession | null) => Promise<void> | void;
  /**
   * Runs every renewal of `stale`. It either runs `refresh` — the network
   * refresh, which also stores its answer — or answers a session another tab
   * already renewed for this login, which is held without being stored again.
   * A refusal it throws leaves the held session and storage as they are.
   * Without it, every renewal is a network refresh.
   */
  readonly renewSession?: (
    stale: ZeropsSession,
    refresh: () => Promise<ZeropsSession>,
  ) => Promise<ZeropsSession>;
  /**
   * Renews the held session before a request once it expires within `withinMs` of `nowMs()`
   * (wall-clock milliseconds), so no request carries a token that renewal is about to revoke.
   * Without it, a session renews only after a request is refused.
   */
  readonly renewAhead?: { readonly withinMs: number; readonly nowMs: () => number };
  /**
   * The session belongs to another party that keeps its refresh token (hq's session bridge). A
   * renewal hands it the refused session and holds what it answers; `null` says the session ended.
   * A `ZeropsApiError` it throws refuses the renewal and keeps the session.
   */
  readonly sessionOwner?: ZeropsSessionOwnerPort;
}

/** The party that renews a session this client holds only the access token of. */
export interface ZeropsSessionOwnerPort {
  readonly renew: (stale: ZeropsSession) => Promise<ZeropsSession | null>;
}

interface ZeropsDataHttpRequest {
  readonly path: string;
  readonly method?: "GET" | "POST" | "PUT" | "DELETE";
  readonly body?: unknown;
  readonly operationKind: "read" | "project-write";
  readonly signal: AbortSignal;
  readonly beforeWrite?: () => Promise<void>;
  /**
   * Background data failures stay scoped: a background read's own 401 never signs the account
   * out, while a refresh the platform refuses still ends the session.
   */
  readonly background: boolean;
}

export interface RequestOptions {
  /**
   * Explicit transport intent. POST is also used for Zerops reads, so method
   * and URL shape cannot safely decide access admission or uncertainty.
   */
  readonly operationKind?: "read" | "account-write" | "project-write";
  readonly authenticated?: boolean;
  readonly retryAfterRefresh?: boolean;
  /** Rechecked immediately before every project-mutating fetch, including retries. */
  readonly beforeProjectWrite?: () => Promise<void>;
  /**
   * Whether a 401 that survives a refresh attempt signs the account out via
   * `onSessionChange(null)`. Defaults to `true` for every ordinary call — an
   * expired session should sign a person out of the UI they are looking at.
   * `false` is for a background reader whose own 401 is not evidence the
   * account's session is gone (a poll that only proves that ONE endpoint
   * refused THIS request): it still surfaces the 401 as a thrown
   * `ZeropsApiError`, it just never clears the held session for that 401
   * alone. A refresh the platform refuses is that evidence: it ends the
   * session whichever way this is set.
   */
  readonly clearSessionOnUnauthorized?: boolean;
  /**
   * Whether a request lost in transport may still have been carried out, so
   * its failure is `uncertain` rather than `network`. Defaults to whether it
   * writes at all (a project or the account).
   */
  readonly mayHaveWritten?: boolean;
  /** The answer carries no JSON (an upload's empty body): it is not read. */
  readonly ignoreAnswer?: boolean;
}

export type ZeropsDoor = <T = unknown>(
  path: string,
  init?: RequestInit,
  options?: RequestOptions,
) => Promise<T>;

/**
 * Whether the platform refused a project variable because the key is already
 * there. Its words are the only marker: the code is the generic
 * `invalidUserInput` every bad body gets.
 */
function waitForPromiseOrAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal | null | undefined,
): Promise<T> {
  if (signal == null) return promise;
  if (signal.aborted)
    return Promise.reject(new DOMException("The request was aborted.", "AbortError"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("The request was aborted.", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (cause: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(cause);
      },
    );
  });
}

/** A `GET /user/info` answered, and when (wall ms). */
interface VerifiedUser {
  readonly user: ZeropsUser;
  readonly atMs: number;
}

/**
 * Owns request serialization so N parallel 401s cause exactly one refresh, and
 * so the caller never has to think about the Authorization header.
 */
export class ZeropsApiClient {
  readonly #baseUrl: string;
  readonly #fetch: FetchImplementation;
  readonly #onSessionChange: (session: ZeropsSession | null) => Promise<void> | void;
  readonly #renewSession: NonNullable<ZeropsApiClientOptions["renewSession"]>;
  readonly #renewAhead: ZeropsApiClientOptions["renewAhead"];
  /** The session whose renewal ahead failed: it stays in use, and renews only once refused. */
  #renewAheadFailed: ZeropsSession | null = null;
  /** The access token the platform last refused. */
  #refusedToken: string | null = null;
  #session: ZeropsSession | null = null;
  #generation = 0;
  #refreshPromise: Promise<ZeropsSession> | null = null;
  readonly #sessionOwner: ZeropsSessionOwnerPort | undefined;

  constructor(options: ZeropsApiClientOptions = {}) {
    this.#baseUrl = (options.baseUrl ?? DEFAULT_ZEROPS_API_BASE).replace(/\/+$/, "");
    // Bound to globalThis on purpose: the browser's `fetch` is brand-checked
    // against Window, so storing the bare function and calling it as
    // `this.#fetch(...)` throws "Illegal invocation".
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.#onSessionChange = options.onSessionChange ?? (() => undefined);
    this.#renewSession = options.renewSession ?? ((_stale, refresh) => refresh());
    this.#renewAhead = options.renewAhead;
    this.#sessionOwner = options.sessionOwner;
  }

  get session(): ZeropsSession | null {
    return this.#session;
  }

  get baseUrl(): string {
    return this.#baseUrl;
  }

  readonly door: ZeropsDoor = this.#request.bind(this);

  /** Authenticated transport seam for the central data adapter. */
  requestData(input: ZeropsDataHttpRequest): Promise<unknown> {
    return this.#request(
      input.path,
      {
        method: input.method ?? "GET",
        ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
        signal: input.signal,
      },
      {
        operationKind: input.operationKind,
        ...(input.beforeWrite === undefined ? {} : { beforeProjectWrite: input.beforeWrite }),
        clearSessionOnUnauthorized: !input.background,
      },
    );
  }

  /**
   * Renews the held session once, for a background reader: the same refresh every request makes
   * after a 401. A session the platform has not refused stays as it is, since renewing it revokes
   * the token other requests carry. A renewal the platform refuses ends the session — nothing
   * repairs it until the person signs in again — while one that never reached the platform leaves
   * it held.
   */
  async renewHeldSession(): Promise<void> {
    const held = this.#session;
    if (this.#refreshPromise === null && held !== null && held.accessToken !== this.#refusedToken)
      return;
    await this.#refreshSession();
  }

  /**
   * The held session's access token and its expiry, for a call that hands them to HQ, once no
   * renewal stands in front of it. `ask` may renew the session first ({@link ZeropsAccessAsk}),
   * as a request does after a 401: a refused renewal ends the session and an unreachable one
   * rejects, and either way nothing is handed.
   */
  async accessToken(ask?: ZeropsAccessAsk): Promise<ZeropsAccess> {
    const current = await this.#currentSession(null);
    const held =
      current !== null && renewsBeforeHanding(current, ask)
        ? await this.#refreshSession()
        : current;
    if (held === null) throw new ZeropsApiError("Sign in to Zerops again.", "expired-session", 401);
    return { token: held.accessToken, expiresAt: held.expiresAt };
  }

  /** Adopts a session read back from storage without re-notifying the owner. */
  restoreSession(session: ZeropsSession): void {
    this.#nextGeneration();
    this.#session = session;
  }

  /**
   * Holds a session another tab renewed for this same login. Requests in
   * flight keep their generation, and nothing is stored: the other tab did.
   */
  adoptRenewedSession(session: ZeropsSession): void {
    this.#session = session;
  }

  /**
   * Drops a session another tab removed. Requests in flight lose their
   * answers, and storage is left alone: by now it may hold that tab's next
   * session, which is not this tab's to clear.
   */
  forgetSession(): void {
    this.#generation += 1;
    this.#session = null;
  }

  async signOutLocally(): Promise<void> {
    this.#nextGeneration();
    await this.#setSession(null);
  }

  /**
   * Ends `session` at the platform, after it was already forgotten here. One the
   * platform already refused (its access token expired) is first swapped, with
   * its own refresh token, for a pair this revoke alone uses. Never fails: the
   * person is signed out here whatever the platform answers. HQ's session
   * carries no refresh token, which never leaves HQ, and HQ ends it, so nothing
   * is sent for one.
   */
  async revokeSession(session: ZeropsSession): Promise<void> {
    if (session.refreshToken === undefined) return;
    const logout = (accessToken: string) =>
      this.#fetch(`${this.#baseUrl}${PUBLIC_API_PREFIX}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: "{}",
      });
    try {
      const first = await logout(session.accessToken);
      if (first.status !== 401) return;
      const renewed = await this.#fetch(`${this.#baseUrl}${PUBLIC_API_PREFIX}/auth/refresh`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ refreshTokenId: session.refreshToken }),
      });
      if (!renewed.ok) return;
      const fresh: unknown = await renewed.json();
      if (isZeropsSession(fresh)) await logout(fresh.accessToken);
    } catch {
      // Offline, or the platform failing: the session lapses on its own.
    }
  }

  async login(email: string, password: string): Promise<ZeropsLoginResponse> {
    const response = await this.#request<ZeropsLoginResponse>(
      "/auth/login",
      { method: "POST", body: JSON.stringify({ email: email.trim(), password }) },
      { authenticated: false, retryAfterRefresh: false, operationKind: "account-write" },
    );
    if (!isZeropsSession(response.auth)) {
      throw new ZeropsApiError("Zerops returned an invalid sign-in session.", "unexpected");
    }
    // A half-session (2FA outstanding) is held in memory so the TOTP call can
    // authenticate with it; storage refuses it (see session.ts).
    await this.#setSession(response.auth);
    return response;
  }

  async verifyTotp(code: string): Promise<ZeropsSession> {
    if (!requiresZeropsTwoFactor(this.#session)) {
      throw new ZeropsApiError(
        "Start a Zerops sign-in before entering a two-factor code.",
        "invalid-input",
      );
    }
    const response = await this.#request<{
      readonly auth: ZeropsSession;
      readonly newRecoveryToken?: string;
    }>(
      "/2fa/totp/login",
      { method: "POST", body: JSON.stringify({ token: code.trim() }) },
      { retryAfterRefresh: false, operationKind: "account-write" },
    );
    const session = response.newRecoveryToken
      ? { ...response.auth, newRecoveryToken: response.newRecoveryToken }
      : response.auth;
    if (!isUsableZeropsSession(session)) {
      await this.#setSession(null);
      throw new ZeropsApiError("Zerops returned an invalid two-factor session.", "unexpected");
    }
    await this.#setSession(session);
    return session;
  }

  async logout(): Promise<void> {
    const session = this.#session;
    // Local closure precedes network work, including an offline logout. This
    // request holds the old credential and cannot clear a subsequent login.
    await this.signOutLocally();
    if (session) {
      const response = await this.#fetch(`${this.#baseUrl}${PUBLIC_API_PREFIX}/auth/logout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      if (!response.ok && response.status !== 401) throw await apiErrorFromResponse(response);
    }
  }

  /** Ends the account epoch: nothing asked for in it runs in the next. */
  #nextGeneration(): number {
    this.#generation += 1;
    return this.#generation;
  }

  #assertGeneration(generation: number): void {
    if (generation !== this.#generation) {
      throw new ZeropsApiError("This account session has ended.", "expired-session", 401);
    }
  }

  fetchUser(signal?: AbortSignal): Promise<ZeropsUser> {
    return this.#readUser(signal ?? null, {});
  }

  async #readUser(signal: AbortSignal | null, options: RequestOptions): Promise<ZeropsUser> {
    const read = this.#request<ZeropsUser | null>("/user/info", { signal }, options).then(
      (user) => {
        // An answer that names nobody is not "somebody else": it says nothing about this session.
        if (typeof user?.id !== "string" || !user.id)
          throw new ZeropsApiError("Zerops API request failed (200).", "unexpected");
        return {
          user,
          // @effect-diagnostics-next-line globalDate:off -- dated on the wall clock its readers' Clock reads.
          atMs: Date.now(),
        };
      },
    );
    this.#verified = { read, generation: this.#generation };
    return (await read).user;
  }

  /**
   * This session's last `GET /user/info`, answered or still under way: the user it answers with
   * and when, so a reader beside the session's own read waits on that answer rather than asking
   * again. It rejects as that read does.
   */
  verifiedUser(): Promise<VerifiedUser> | null {
    const verified = this.#verified;
    return verified === null || verified.generation !== this.#generation ? null : verified.read;
  }

  #verified: {
    readonly read: Promise<VerifiedUser>;
    readonly generation: number;
  } | null = null;

  /** `GET /project/{id}` — also the membership check: 200 member, 403 not. */
  fetchProject(projectId: string, signal?: AbortSignal): Promise<ZeropsProject> {
    return this.#request<ZeropsProject>(`/project/${projectId}`, { signal: signal ?? null });
  }

  /**
   * `GET /project/{id}/log` — a signed URL for the project's log backend
   * (auth rides inside the URL itself; the backend ignores an Authorization
   * header). The response's `url` arrives as `GET https://…` (a legacy
   * method-prefixed form); the prefix is stripped here so no caller has to
   * know about it. Never logged: it is a bearer credential in URL form.
   *
   * `clearSessionOnUnauthorized: false` — this backs a build-log read behind
   * an advisory overlay, not a user-initiated action, so its own 401 must
   * never sign the whole UI out.
   */
  async fetchProjectLogAccess(
    projectId: string,
    signal?: AbortSignal,
  ): Promise<{ readonly url: string }> {
    const response = await this.#request<{ readonly url: string }>(
      `/project/${projectId}/log`,
      { signal: signal ?? null },
      { clearSessionOnUnauthorized: false, operationKind: "read" },
    );
    return { url: response.url.replace(/^GET\s+/, "") };
  }

  /**
   * `POST /web-socket/login` — trades the account's current access token for a
   * short-lived `webSocketToken`, the credential the platform push channel's
   * upgrade URL carries. The request body uses `token`.
   *
   * Retries a `401` itself rather than going through `#request`'s own retry:
   * that retry re-sends the exact `init.body` string it was given, so it
   * would resend the STALE token in the body under the FRESH one in the
   * `Authorization` header. Building the body fresh per attempt is the fix.
   * `clearSessionOnUnauthorized: false` on every attempt: this backs a
   * background reconnect (`platformWatch.ts`), not a user-initiated action,
   * so its own 401 must never sign the whole UI out from under something
   * else using the session.
   */
  async exchangeWebSocketToken(signal?: AbortSignal): Promise<{ readonly webSocketToken: string }> {
    /** The access token the last attempt carried. */
    let sentToken: string | undefined;
    const attempt = async (): Promise<{ readonly webSocketToken: string }> => {
      const session = await this.#currentSession(signal);
      sentToken = session?.accessToken;
      if (!session) {
        throw new ZeropsApiError(
          "Sign in to Zerops before opening a live connection.",
          "expired-session",
          401,
        );
      }
      return this.#request<{ readonly webSocketToken: string }>(
        "/web-socket/login",
        {
          method: "POST",
          body: JSON.stringify({ token: session.accessToken }),
          ...(signal === undefined ? {} : { signal }),
        },
        {
          retryAfterRefresh: false,
          clearSessionOnUnauthorized: false,
          operationKind: "read",
        },
      );
    };

    try {
      return await attempt();
    } catch (cause) {
      if (
        !(cause instanceof ZeropsApiError) ||
        cause.kind !== "expired-session" ||
        !this.#renewable(this.#session)
      ) {
        throw cause;
      }
      // A renewal that replaced the token this login carried leaves nothing to renew again.
      if (this.#session.accessToken === sentToken)
        await waitForPromiseOrAbort(this.#refreshSession(), signal);
      return attempt();
    }
  }

  async #setSession(session: ZeropsSession | null): Promise<void> {
    if (session === null) this.#nextGeneration();
    this.#session = session;
    await this.#onSessionChange(session);
  }

  /**
   * Renews the held session: one `/auth/refresh` shared by every caller that
   * asks while it runs, a background reader's as much as a person's. A
   * renewed session is adopted. A refresh the platform refuses
   * (`expired-session`) or no refresh token to renew with ends the held
   * session: nothing repairs it until the person signs in again. Any other
   * failure — the network, a 403 or 5xx answer, a body without a session —
   * rejects and leaves the session held: the next renewal asks again. An answer that arrives
   * after another login replaced this one changes nothing.
   */
  async #refreshSession(): Promise<ZeropsSession> {
    if (this.#refreshPromise) return this.#refreshPromise;
    const generation = this.#generation;
    const current = this.#session;
    if (!this.#renewable(current)) {
      await this.#setSession(null);
      throw new ZeropsApiError(
        "Your Zerops session has expired. Sign in again.",
        "expired-session",
        401,
      );
    }

    const refresh = async () => {
      const response = await this.#fetch(`${this.#baseUrl}${PUBLIC_API_PREFIX}/auth/refresh`, {
        method: "POST",
        // No bearer: the refresh token is the credential, and the access token
        // it replaces may already be refused.
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ refreshTokenId: current.refreshToken }),
      });
      this.#assertGeneration(generation);
      if (!response.ok) {
        const error = await apiErrorFromResponse(response);
        this.#assertGeneration(generation);
        if (error.kind === "expired-session") await this.#setSession(null);
        throw error;
      }
      // `/auth/refresh` answers with the session fields at the top level, not
      // wrapped in `auth` the way `/auth/login` does.
      const session = (await response.json()) as ZeropsSession;
      this.#assertGeneration(generation);
      if (!isUsableZeropsSession(session))
        throw new ZeropsApiError("Zerops returned an invalid refreshed session.", "unexpected");
      await this.#setSession(session);
      return session;
    };
    this.#refreshPromise = (async () => {
      const renewed =
        this.#sessionOwner === undefined
          ? await this.#renewSession(current, refresh)
          : await this.#renewWithOwner(this.#sessionOwner, current, generation);
      this.#assertGeneration(generation);
      if (renewed !== this.#session) this.adoptRenewedSession(renewed);
      return renewed;
    })().finally(() => {
      this.#refreshPromise = null;
    });

    return this.#refreshPromise;
  }

  /** A session this client can renew: one with a refresh token, or any while its owner renews it. */
  #renewable(session: ZeropsSession | null): session is ZeropsSession {
    return session !== null && (this.#sessionOwner !== undefined || Boolean(session.refreshToken));
  }

  /** The owner's answer for `stale`. An owner that can't answer leaves the session held, as a network failure does. */
  async #renewWithOwner(
    owner: ZeropsSessionOwnerPort,
    stale: ZeropsSession,
    generation: number,
  ): Promise<ZeropsSession> {
    let renewed: ZeropsSession | null;
    try {
      renewed = await owner.renew(stale);
    } catch (cause) {
      if (cause instanceof ZeropsApiError) throw cause;
      throw new ZeropsApiError("Couldn't reach Zerops to renew the session.", "network");
    }
    this.#assertGeneration(generation);
    if (renewed !== null) return renewed;
    await this.#setSession(null);
    throw new ZeropsApiError(
      "Your Zerops session has ended. Sign in again.",
      "expired-session",
      401,
    );
  }

  /**
   * The held session once no renewal stands in front of it: a renewal already under way is
   * waited for, and one that is due runs first. A renewal the platform refuses ends the session,
   * and the request with it. Any other failed renewal leaves the held session in use and says
   * nothing: the platform's refusal of it, if any, is the request's to answer.
   */
  #currentSession(
    signal: AbortSignal | null | undefined,
  ): ZeropsSession | null | Promise<ZeropsSession | null> {
    const held = this.#session;
    // Without a renewal in front, the request leaves in this same tick.
    if (this.#refreshPromise === null && !this.#renewalDue(held)) return held;
    return this.#afterRenewal(held, signal);
  }

  async #afterRenewal(
    held: ZeropsSession | null,
    signal: AbortSignal | null | undefined,
  ): Promise<ZeropsSession | null> {
    const generation = this.#generation;
    try {
      await waitForPromiseOrAbort(this.#refreshSession(), signal);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
      if (this.#session === held) this.#renewAheadFailed = held;
    }
    this.#assertGeneration(generation);
    return this.#session;
  }

  #renewalDue(held: ZeropsSession | null): boolean {
    if (this.#renewAhead === undefined || held?.refreshToken === undefined) return false;
    if (held === this.#renewAheadFailed) return false;
    const expiresAtMs = Date.parse(held.expiresAt);
    return (
      Number.isFinite(expiresAtMs) &&
      expiresAtMs - this.#renewAhead.nowMs() < this.#renewAhead.withinMs
    );
  }

  async #request<T = unknown>(
    path: string,
    init: RequestInit = {},
    options: RequestOptions = {},
  ): Promise<T> {
    const method = init.method ?? "GET";
    const operationKind = options.operationKind ?? (method === "GET" ? "read" : "project-write");
    const mutatesProject = operationKind === "project-write";
    // An account write's lost answer is as unknown as a project write's: only a read changed nothing.
    const mayHaveWritten = options.mayHaveWritten ?? operationKind !== "read";
    const boundMs = operationKind === "read" ? READ_BOUND_MS : WRITE_BOUND_MS;
    const generation = this.#generation;
    const authenticated = options.authenticated ?? true;
    const retryAfterRefresh = options.retryAfterRefresh ?? true;
    const clearSessionOnUnauthorized = options.clearSessionOnUnauthorized ?? true;

    /** A refusal before anything was sent reaches the caller as one: never as maybe written. */
    let refusedBeforeSending = false;
    /** The access token the last attempt carried. */
    let sentToken: string | undefined;
    /** The door's own bound, from the first send: a read asked once more gets what is left of it. */
    let bound: AbortSignal | undefined;
    const run = async () => {
      if (mutatesProject || options.beforeProjectWrite !== undefined) {
        try {
          await options.beforeProjectWrite?.();
        } catch (cause) {
          refusedBeforeSending = true;
          // The caller's own giving up stays an abort; anything else is the admission's refusal.
          if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
          throw new ZeropsWriteNotSent(cause);
        }
        // An admission can wait, and whoever holds the session once it
        // resolves is not necessarily who asked for the write.
        this.#assertGeneration(generation);
      }
      const current = authenticated ? this.#currentSession(init.signal) : null;
      let session: ZeropsSession | null;
      try {
        session = current instanceof Promise ? await current : current;
      } catch (cause) {
        // Given up on while it waited for a renewal: nothing was sent.
        refusedBeforeSending = true;
        throw cause;
      }
      sentToken = session?.accessToken;
      const answer = await this.#fetch(`${this.#baseUrl}${PUBLIC_API_PREFIX}${path}`, {
        ...init,
        signal: init.signal ?? (bound ??= AbortSignal.timeout(boundMs)),
        headers: {
          Accept: "application/json",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
          ...(authenticated && session ? { Authorization: `Bearer ${session.accessToken}` } : {}),
        },
      });
      const refusal = answer.ok ? null : await apiErrorFromResponse(answer);
      if (refusal?.kind === "expired-session" && sentToken !== undefined)
        this.#refusedToken = sentToken;
      return { answer, refusal };
    };

    let response: Response;
    let refusal: ZeropsApiError | null;
    try {
      ({ answer: response, refusal } = await run());
      this.#assertGeneration(generation);
      if (refusal !== null && unreadableRefusal(refusal) && operationKind === "read") {
        ({ answer: response, refusal } = await run());
        this.#assertGeneration(generation);
      }
      if (refusal?.kind === "expired-session" && retryAfterRefresh) {
        const session = this.#session;
        if (this.#renewable(session)) {
          // A renewal that replaced the token this request carried revoked it: the request
          // repeats with the renewed one, and renewing again would revoke that under others.
          if (session.accessToken === sentToken)
            await waitForPromiseOrAbort(this.#refreshSession(), init.signal);
          bound = undefined;
          ({ answer: response, refusal } = await run());
          this.#assertGeneration(generation);
        }
        if (refusal?.kind === "expired-session" && clearSessionOnUnauthorized)
          await this.#setSession(null);
      }
    } catch (cause) {
      if (cause instanceof ZeropsApiError || refusedBeforeSending) throw cause;
      if (mayHaveWritten)
        throw new ZeropsApiError(
          mutatesProject
            ? "Zerops may have accepted this operation, but its response was lost. Check the project and its services before starting another operation."
            : ACCOUNT_WRITE_UNCERTAIN,
          "uncertain",
        );
      // The door's own bound ran out: the failure names the request and the bound.
      if (cause instanceof DOMException && cause.name === "TimeoutError" && init.signal == null)
        throw new ZeropsApiError(
          `Zerops did not answer ${method} ${path} within ${boundMs / 1000} s.`,
          "network",
        );
      throw new ZeropsApiError(
        cause instanceof Error
          ? `Network error contacting Zerops: ${cause.message}`
          : "Network error contacting Zerops.",
        "network",
      );
    }

    if (refusal !== null) {
      if (mutatesProject && (response.status >= 500 || unreadableRefusal(refusal)))
        throw new ZeropsApiError(
          "Zerops could not confirm whether this operation finished. Check the project before trying again.",
          "uncertain",
          response.status,
        );
      throw refusal;
    }
    if (response.status === 204 || options.ignoreAnswer === true) return undefined as T;
    const result = (await response.json()) as T;
    this.#assertGeneration(generation);
    return result;
  }
}
