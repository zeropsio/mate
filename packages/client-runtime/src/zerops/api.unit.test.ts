import { ZeropsUserId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { ZeropsApiError } from "./errors.ts";
import {
  type FetchImplementation,
  ZeropsApiClient,
  readsAsEnabled,
  zeropsClientsFromUser,
  zeropsInvitationsFromUser,
} from "./api.ts";
import { restartService } from "./api/service.ts";
import { probeZeropsPrincipal } from "./data/zeropsSession.ts";
import { servicePortOrigin } from "./containerAddress.ts";

const project = {
  id: "p1",
  name: "z3-eval",
  status: "ACTIVE" as const,
  publicZone: "fte8c51d7.prg1-zerops.zone",
  zeropsSubdomainHost: "2fa4",
};
const service = { id: "s1", name: "weatherdash", status: "ACTIVE" as const, subdomainAccess: true };

// witness: packages/client-runtime/src/zerops/containerAddress.ts | return port.port === 80 → return port.port !== 80
it("ZV9: A service port's public origin carries no port segment on port 80 and its own port on every other port, as Zerops serves them", () => {
  expect(servicePortOrigin(project, service, { port: 80, scheme: "http" })).toBe(
    "https://weatherdash-2fa4.prg1.zerops.app",
  );
  expect(
    servicePortOrigin(project, { ...service, name: "zcp" }, { port: 8080, scheme: "http" }),
  ).toBe("https://zcp-2fa4-8080.prg1.zerops.app");
});

// witness: packages/client-runtime/src/zerops/containerAddress.ts | if (service.subdomainAccess !== true) return undefined; → if (service.subdomainAccess === undefined) return undefined;
it("ZV10: A port has no public origin when its service's subdomain access is off, its scheme is not HTTP, or its project has no public subdomain", () => {
  const port = { port: 80, scheme: "http" };
  expect(servicePortOrigin(project, { ...service, subdomainAccess: false }, port)).toBeUndefined();
  expect(servicePortOrigin(project, service, { port: 3306, scheme: "mysql" })).toBeUndefined();
  expect(
    servicePortOrigin({ id: "p1", name: "z3-eval", status: "ACTIVE" as const }, service, port),
  ).toBeUndefined();
});

const user = {
  id: ZeropsUserId.make("user-1"),
  email: "a@b.c",
  clientUserList: [
    {
      id: "cu-1",
      clientId: "org-1",
      status: "ACTIVE" as const,
      roleCode: "OWNER",
      client: { id: "org-1", accountName: "Example Org" },
    },
    {
      id: "cu-2",
      clientId: "org-2",
      status: "ACTIVE" as const,
      roleCode: "NO_ACCESS",
      canCreateProjects: true,
      canViewFinances: false,
      client: { id: "org-2", accountName: "Second" },
    },
    { id: "cu-3", clientId: "org-3", status: "INACTIVE" as const },
    { id: "cu-4", clientId: "org-1", status: "ACTIVE" as const },
    {
      id: "cu-5",
      clientId: "org-4",
      status: "WAITING_AUTHORIZATION" as const,
      client: { id: "org-4", accountName: "Fourth" },
    },
  ],
};

// witness: packages/client-runtime/src/zerops/accountScope.ts | if (membership.status && membership.status !== "ACTIVE") continue; → if (membership.status === "INACTIVE") continue;
it("ZV11: An account's organizations are those it is an active member of, each once; an inactive membership or an invitation still waiting is not one of them", () => {
  expect(zeropsClientsFromUser(user).map((org) => org.id)).toEqual(["org-1", "org-2"]);
});

// witness: packages/client-runtime/src/zerops/accountScope.ts | membershipId: membership.id, → membershipId: id,
it("ZV12: Each of the account's organizations carries the account's own membership in it: that membership's id, its role and the rights it states", () => {
  const organizations = zeropsClientsFromUser(user);
  expect(organizations[0]).toEqual({
    id: "org-1",
    membershipId: "cu-1",
    name: "Example Org",
    roleCode: "OWNER",
  });
  expect(organizations[1]).toMatchObject({
    id: "org-2",
    membershipId: "cu-2",
    roleCode: "NO_ACCESS",
    canCreateProjects: true,
    canViewFinances: false,
  });
});

// witness: packages/client-runtime/src/zerops/api.ts | if (!id || joined.has(id) || seen.has(id)) continue; → if (!id || seen.has(id)) continue;
it("ZV13: An organization is offered as an invitation only while the account's membership in it waits for authorization and the account is not already an active member of it, each organization once", () => {
  const invitations = zeropsInvitationsFromUser({
    id: ZeropsUserId.make("user-1"),
    email: "a@b.c",
    clientUserList: [
      { id: "cu-1", clientId: "org-1", status: "ACTIVE" as const },
      {
        id: "cu-5",
        clientId: "org-4",
        status: "WAITING_AUTHORIZATION" as const,
        client: { id: "org-4", accountName: "Fourth" },
      },
      { id: "cu-6", clientId: "org-1", status: "WAITING_AUTHORIZATION" as const },
      { id: "cu-7", clientId: "org-4", status: "WAITING_AUTHORIZATION" as const },
    ],
  });
  expect(invitations).toEqual([{ id: "org-4", name: "Fourth" }]);
});

// witness: packages/client-runtime/src/zerops/api.ts | const normalized = value.trim().toLowerCase(); → const normalized = value.trim();
it("ZV14: A Mate flag typed into a service's variables reads as on for 1 or true in any letter case and with surrounding space, and as off for every other spelling", () => {
  for (const value of ["1", "true", "TRUE", " True "]) {
    expect(readsAsEnabled(value), value).toBe(true);
  }
  for (const value of ["0", "false", "yes", "on", ""]) {
    expect(readsAsEnabled(value), value).toBe(false);
  }
});

// witness: packages/client-runtime/src/zerops/api.ts | if (/^\d+$/u.test(value)) return Math.min(RETRY_AFTER_CAP_MS, Number(value) * 1000); → if (/^\d+$/u.test(value)) return Number(value) * 1000;
it("ZV15: A throttled Zerops answer tells its caller to wait as long as its Retry-After asks in seconds, never longer than ten minutes, and not at all when it asks nothing readable", async () => {
  async function expectRetryAfter(headers: Record<string, string>, retryAfterMs: number | null) {
    const client = new ZeropsApiClient({
      fetch: async () => new Response("{}", { status: 429, headers }),
    });
    client.restoreSession({
      accessToken: "access-1",
      refreshToken: "refresh-1",
      expiresAt: "2099-01-01T00:00:00.000Z",
      expiresIn: 432_000,
      userId: "user-1",
    });
    const result = await client.fetchUser().catch((error: unknown) => error);
    expect(result).toBeInstanceOf(ZeropsApiError);
    expect(result).toMatchObject({ retryAfterMs });
  }

  await expectRetryAfter({ "Retry-After": "12" }, 12_000);
  await expectRetryAfter({ "Retry-After": "86400" }, 600_000);
  await expectRetryAfter({ "Retry-After": "soon" }, null);
  await expectRetryAfter({}, null);
});

/** A request as the platform received it. */
interface Received {
  readonly method: string;
  readonly origin: string;
  /** The path under the public API prefix. */
  readonly path: string;
  readonly authorization: string | null;
  readonly body: unknown;
}

/** A Zerops platform answering each request with `answer`, keeping every request it received. */
function zeropsPlatform(answer: (request: Received) => Response | Promise<Response>) {
  const received: Received[] = [];
  const respond: FetchImplementation = async (url, init) => {
    const address = new URL(url);
    const request: Received = {
      method: init?.method ?? "GET",
      origin: address.origin,
      path: address.pathname.replace(/^\/api\/rest\/public/u, ""),
      authorization: new Headers(init?.headers).get("authorization"),
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null,
    };
    received.push(request);
    return answer(request);
  };
  return { received, respond };
}

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const session = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  expiresAt: "2099-01-01T00:00:00.000Z",
  expiresIn: 432_000,
  userId: "user-1",
};

function signedIn(respond: FetchImplementation): ZeropsApiClient {
  const client = new ZeropsApiClient({ fetch: respond });
  client.restoreSession(session);
  return client;
}

const writesOf = (received: ReadonlyArray<Received>) =>
  received.filter((request) => request.method === "PUT" || request.method === "DELETE");

/** What a call failed with; its answer where it did not fail, for the assertion to refuse. */
const failureOf = (call: Promise<unknown>): Promise<unknown> =>
  call.catch((error: unknown) => error);

// witness: packages/client-runtime/src/zerops/api.ts | this.#baseUrl = (options.baseUrl ?? DEFAULT_ZEROPS_API_BASE).replace(/\/+$/, ""); → this.#baseUrl = DEFAULT_ZEROPS_API_BASE;
it("ZV105: The Zerops token is sent only to the configured API base", async () => {
  const platform = zeropsPlatform(() =>
    reply(200, { id: "user-1", email: "a@b.c", clientUserList: [], list: [], total: 0 }),
  );
  const client = new ZeropsApiClient({
    fetch: platform.respond,
    baseUrl: "https://api.app-fra1.zerops.io/",
  });
  client.restoreSession(session);

  await client.fetchUser();
  await client.fetchProject("p1");

  expect(platform.received.map((request) => [request.origin, request.authorization])).toEqual([
    ["https://api.app-fra1.zerops.io", "Bearer access-1"],
    ["https://api.app-fra1.zerops.io", "Bearer access-1"],
  ]);
});

// witness: packages/client-runtime/src/zerops/api.ts | if (generation !== this.#generation) { → if (generation > this.#generation) {
it("ZV107: A login answer or read arriving after a local sign-out never signs in or signs out the next account", async () => {
  const answers: Array<(response: Response) => void> = [];
  const client = new ZeropsApiClient({
    fetch: () => new Promise<Response>((resolve) => answers.push(resolve)),
  });

  const login = client.login("a@b.c", "password");
  await client.signOutLocally();
  answers[0]!(reply(200, { auth: { accessToken: "access-late", refreshToken: "refresh-late" } }));
  expect(await failureOf(login)).toMatchObject({ kind: "expired-session" });
  expect(client.session).toBeNull();

  client.restoreSession(session);
  const read = client.fetchUser();
  await client.signOutLocally();
  client.restoreSession({ accessToken: "access-next", expiresAt: "2099-01-01T00:00:00.000Z" });
  answers[1]!(reply(401, { error: { code: "notAuthorized" } }));
  expect(await failureOf(read)).toMatchObject({ kind: "expired-session" });
  expect(client.session?.accessToken).toBe("access-next");
});

// witness: packages/client-runtime/src/zerops/api.ts | const mayHaveWritten = options.mayHaveWritten ?? operationKind !== "read"; → const mayHaveWritten = options.mayHaveWritten ?? false;
it("ZV108: A lost answer to a project write is uncertain and never resent, and a write given up during a token renewal is never sent", async () => {
  const lost = zeropsPlatform(() => Promise.reject(new TypeError("connection lost")));
  expect(await failureOf(restartService(signedIn(lost.respond).door, "service-1"))).toMatchObject({
    kind: "uncertain",
  });
  expect(lost.received.map((request) => [request.method, request.path])).toEqual([
    ["PUT", "/service-stack/service-1/restart"],
  ]);

  const renewal = Promise.withResolvers<Response>();
  const renewalAsked = Promise.withResolvers<void>();
  const renewing = zeropsPlatform(({ path }) => {
    if (path !== "/auth/refresh") return reply(200, {});
    renewalAsked.resolve();
    return renewal.promise;
  });
  const nowMs = Date.parse("2026-11-20T12:00:00Z");
  const client = new ZeropsApiClient({
    fetch: renewing.respond,
    renewAhead: { withinMs: 10 * 60_000, nowMs: () => nowMs },
  });
  client.restoreSession({ ...session, expiresAt: "2026-11-20T12:01:00Z" });
  const giveUp = new AbortController();
  const write = client.requestData({
    path: "/service-stack/s1/restart",
    method: "PUT",
    operationKind: "project-write",
    signal: giveUp.signal,
    background: false,
  });
  await renewalAsked.promise;
  giveUp.abort();
  expect(await failureOf(write)).toMatchObject({ name: "AbortError" });
  renewal.resolve(reply(200, { ...session, accessToken: "access-2", refreshToken: "refresh-2" }));
  await client.renewHeldSession();
  expect(writesOf(renewing.received)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/api.ts | const READ_BOUND_MS = 8_000; → const READ_BOUND_MS = 15_000;
it("ZV-READBOUND: A read whose caller sets no bound is ended by the door's 8 s bound, its failure naming the request and the bound, and is sent once; breaks: a person waits on a stalled Zerops in silence for 15 s", async () => {
  // The door's own bound running out, as fetch rejects it.
  const silent = zeropsPlatform(() =>
    Promise.reject(new DOMException("The operation timed out.", "TimeoutError")),
  );
  expect(await failureOf(signedIn(silent.respond).fetchProject("p1"))).toMatchObject({
    kind: "network",
    message: "Zerops did not answer GET /project/p1 within 8 s.",
  });
  expect(silent.received.map((request) => request.path)).toEqual(["/project/p1"]);
});

// witness: packages/client-runtime/src/zerops/api.ts | const mayHaveWritten = options.mayHaveWritten ?? operationKind !== "read"; → const mayHaveWritten = options.mayHaveWritten ?? mutatesProject;
it("ZV-ACCOUNTUNCERTAIN: A lost answer to an account write (a sign-in) is uncertain, never a plain network failure, and is never resent", async () => {
  const lost = zeropsPlatform(() => Promise.reject(new TypeError("connection lost")));
  const client = new ZeropsApiClient({ fetch: lost.respond });
  expect(await failureOf(client.login("a@b.c", "secret"))).toMatchObject({ kind: "uncertain" });
  expect(lost.received.map((request) => [request.method, request.path])).toEqual([
    ["POST", "/auth/login"],
  ]);
});

// witness: packages/client-runtime/src/zerops/api.ts | !operationTokenFresh(Date.parse(held.expiresAt), ask.operationAtMs) → false
it("ZV162: A press that hands HQ an operation's token renews a session with less than an hour left, and hands any other session's token as it is; breaks: an operation started late in a session stops within minutes and waits for Continue", async () => {
  const pressedAt = Date.parse("2026-11-20T12:00:00Z");
  const platform = zeropsPlatform(({ path }) =>
    path === "/auth/refresh"
      ? reply(200, {
          ...session,
          accessToken: "access-2",
          refreshToken: "refresh-2",
          expiresAt: "2026-11-20T18:00:00Z",
        })
      : reply(200, {}),
  );
  const client = new ZeropsApiClient({ fetch: platform.respond });

  // OPERATION_TOKEN_MIN_LIFE_MS's bound, one hour: 61 minutes left is handed as is, 59 renews.
  client.restoreSession({ ...session, expiresAt: "2026-11-20T13:01:00Z" });
  expect(await client.accessToken({ operationAtMs: pressedAt })).toEqual({
    token: "access-1",
    expiresAt: "2026-11-20T13:01:00Z",
  });
  expect(platform.received).toEqual([]);

  client.restoreSession({ ...session, expiresAt: "2026-11-20T12:59:00Z" });
  expect(await client.accessToken({ operationAtMs: pressedAt })).toEqual({
    token: "access-2",
    expiresAt: "2026-11-20T18:00:00Z",
  });
  expect(platform.received.map((request) => [request.method, request.path])).toEqual([
    ["POST", "/auth/refresh"],
  ]);

  // The take-over list and the door ask for no operation's token: one minute left is handed.
  client.restoreSession({ ...session, expiresAt: "2026-11-20T12:01:00Z" });
  expect(await client.accessToken()).toEqual({
    token: "access-1",
    expiresAt: "2026-11-20T12:01:00Z",
  });
  expect(platform.received).toHaveLength(1);
});

// witness: packages/client-runtime/src/zerops/api.ts | if (this.#refreshPromise) return this.#refreshPromise; →
it("ZV110: Parallel requests refused for an expired token share one refresh", async () => {
  // A refresh token renews once: the platform refuses it spent.
  const spent = new Set<string>();
  const platform = zeropsPlatform(({ path, authorization, body }) => {
    if (path === "/auth/refresh") {
      const { refreshTokenId } = body as { readonly refreshTokenId: string };
      if (spent.has(refreshTokenId)) return reply(400, { error: { code: "refreshTokenInvalid" } });
      spent.add(refreshTokenId);
      return reply(200, { ...session, accessToken: "access-2", refreshToken: "refresh-2" });
    }
    return authorization === "Bearer access-2"
      ? reply(200, { id: "user-1", email: "a@b.c", clientUserList: [] })
      : reply(401, { error: { code: "notAuthorized" } });
  });
  const client = signedIn(platform.respond);

  const reads = await Promise.allSettled([
    client.fetchUser(),
    client.fetchUser(),
    client.fetchUser(),
  ]);

  expect(reads.map((read) => read.status)).toEqual(["fulfilled", "fulfilled", "fulfilled"]);
  expect(platform.received.filter((request) => request.path === "/auth/refresh")).toHaveLength(1);
  expect(client.session?.accessToken).toBe("access-2");
});

// witness: packages/client-runtime/src/zerops/api.ts | held.accessToken !== this.#refusedToken → held.accessToken === ""
it("ZV-REPAIR-REFUSED: A background reader's repair leaves a session Zerops has not refused and renews one it has; breaks: a page opened after the session ran out renews twice, and the second revokes what the first gave", async () => {
  const live = { token: "access-2" };
  const platform = zeropsPlatform(({ path, authorization }) => {
    if (path === "/auth/refresh")
      return reply(200, { ...session, accessToken: "access-3", refreshToken: "refresh-3" });
    return authorization === `Bearer ${live.token}`
      ? reply(200, {})
      : reply(401, { error: { code: "notAuthorized" } });
  });
  const renewals = () => platform.received.filter(({ path }) => path === "/auth/refresh").length;
  const client = signedIn(platform.respond);

  // The refused read's session was replaced while it was out, which fails the read as expired.
  const read = failureOf(client.fetchProject("p1"));
  client.restoreSession({ ...session, accessToken: "access-2", refreshToken: "refresh-2" });
  expect(await read).toMatchObject({ kind: "expired-session" });
  await client.renewHeldSession();
  expect(renewals()).toBe(0);
  expect(client.session?.accessToken).toBe("access-2");

  live.token = "access-3";
  await client.exchangeWebSocketToken();
  expect(renewals()).toBe(1);
  expect(client.session?.accessToken).toBe("access-3");
});

// witness: packages/client-runtime/src/zerops/api.ts | this.#verified = { read, generation: this.#generation }; → await read; this.#verified = { read, generation: this.#generation };
it("ZV-USER-READ: The session's own read of its user is there to wait on from the moment it is asked, and gone with the session; breaks: whoever opens beside it asks Zerops for the same user again", async () => {
  const answer = Promise.withResolvers<Response>();
  const platform = zeropsPlatform(() => answer.promise);
  const client = signedIn(platform.respond);
  const read = client.fetchUser();
  const waited = client.verifiedUser();
  answer.resolve(reply(200, { id: "user-1", email: "a@b.c", clientUserList: [] }));
  expect((await waited)?.user).toEqual(await read);
  expect(platform.received).toHaveLength(1);
  await client.signOutLocally();
  expect(client.verifiedUser()).toBeNull();
});

/** The answers that decide nothing: no body Zerops' own refusal has, a proxy's page, or none in time. */
const page = (status: number) => new Response("<html>Bad gateway</html>", { status });
const UNDECIDED: ReadonlyArray<readonly [string, () => Response | Promise<Response>]> = [
  ["401 {}", () => reply(401, {})],
  ["401 page", () => page(401)],
  ["401 bare code", () => reply(401, { code: "notAuthorized" })],
  ["401 other code", () => reply(401, { error: { code: "somethingElse" } })],
  ["403 {}", () => reply(403, {})],
  ["403 page", () => page(403)],
  ["404 {}", () => reply(404, {})],
  ["404 page", () => page(404)],
  ["200 {}", () => reply(200, {})],
  ["200 page", () => page(200)],
  ["200 null", () => reply(200, null)],
  ["timeout", () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError"))],
];
const NAMED = () => reply(401, { error: { code: "notAuthorized" } });

// witness: packages/client-runtime/src/zerops/api.ts | if (status === 401) return named === "notAuthorized" ? "expired-session" : "unexpected"; → if (status === 401) return "expired-session";
it("ZV-REFUSAL-NAMED: Only Zerops' own notAuthorized ends a signed-in session: a 401, 403 or 404 without its code, a page, a body naming nobody or a timeout keeps the session and renews nothing; breaks: a proxy's error signs people out", async () => {
  for (const [name, answer] of UNDECIDED) {
    const platform = zeropsPlatform(answer);
    const client = signedIn(platform.respond);
    const failure = await failureOf(client.fetchUser());
    expect(failure, name).toBeInstanceOf(Error);
    expect(failure, name).not.toMatchObject({ kind: "expired-session" });
    expect(client.session?.accessToken, name).toBe("access-1");
    expect(
      platform.received.filter(({ path }) => path === "/auth/refresh"),
      name,
    ).toEqual([]);
  }
  const over = zeropsPlatform(({ path }) =>
    path === "/auth/refresh" ? reply(400, { error: { code: "refreshTokenInvalid" } }) : NAMED(),
  );
  const client = signedIn(over.respond);
  expect(await failureOf(client.fetchUser())).toMatchObject({ kind: "expired-session" });
  expect(client.session).toBeNull();
});

// witness: packages/client-runtime/src/zerops/data/zeropsSession.ts | cause.kind === "expired-session" → cause.status === 401
it("ZV-PROBE-NAMED: The start's question whose session it is hears signed out only from Zerops' own notAuthorized, and cannot tell from any answer that decides nothing; breaks: one unreadable answer at the start shows the sign-in page to a signed-in person", async () => {
  const verdict = async (answer: () => Response | Promise<Response>) =>
    (
      await probeZeropsPrincipal(
        { fetch: zeropsPlatform(answer).respond, baseUrl: "https://zerops.test" },
        session,
      )
    ).kind;
  for (const [name, answer] of UNDECIDED) expect(await verdict(answer), name).toBe("unavailable");
  expect(await verdict(NAMED)).toBe("unauthorized");
});

// witness: packages/client-runtime/src/zerops/api.ts | if (refusal !== null && unreadableRefusal(refusal) && operationKind === "read") { → if (false) {
it("ZV-REFUSAL-REPEAT: A read refused without a reason is asked once more under the same token within the read's one bound, and a project write so refused is uncertain and never resent; breaks: one bad answer stands as the answer, or a restart runs twice", async () => {
  let bad = 1;
  const once = zeropsPlatform(() => (bad-- > 0 ? page(401) : reply(200, { id: "p1" })));
  const bounds = new Set<unknown>();
  const watched: FetchImplementation = (url, init) => {
    bounds.add(init?.signal);
    return once.respond(url, init);
  };
  expect(await failureOf(signedIn(watched).fetchProject("p1"))).toMatchObject({ id: "p1" });
  expect(once.received.map(({ authorization }) => authorization)).toEqual([
    "Bearer access-1",
    "Bearer access-1",
  ]);
  expect(bounds.size).toBe(1);
  for (const status of [401, 403, 404]) {
    const refused = zeropsPlatform(() => page(status));
    expect(
      await failureOf(restartService(signedIn(refused.respond).door, "service-1")),
      String(status),
    ).toMatchObject({ kind: "uncertain" });
    expect(refused.received, String(status)).toHaveLength(1);
  }
});

// witness: packages/client-runtime/src/zerops/api.ts | throw new ZeropsApiError("Zerops returned an invalid refreshed session.", "unexpected"); → { await this.#setSession(null); throw new ZeropsApiError("", "expired-session"); }
it("ZV-RENEW-UNREADABLE: A renewal answered without a session, or refused without Zerops' code, keeps the held session for the next renewal, and a spent refresh token ends it; breaks: one cut answer to a renewal signs the person out", async () => {
  for (const answer of [
    () => reply(200, {}),
    () => page(200),
    () => reply(401, {}),
    () => page(403),
    () => page(502),
  ]) {
    const client = signedIn(
      zeropsPlatform(({ path }) => (path === "/auth/refresh" ? answer() : NAMED())).respond,
    );
    expect(await failureOf(client.fetchUser())).toBeInstanceOf(Error);
    expect(client.session?.accessToken).toBe("access-1");
  }
  const spent = signedIn(
    zeropsPlatform(({ path }) =>
      path === "/auth/refresh" ? reply(400, { error: { code: "refreshTokenInvalid" } }) : NAMED(),
    ).respond,
  );
  await failureOf(spent.fetchUser());
  expect(spent.session).toBeNull();
});
