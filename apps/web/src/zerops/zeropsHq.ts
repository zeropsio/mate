/**
 * Zerops HQ's shared session (`@zerops/session`), the web's way in. On an origin HQ's bridge
 * serves, the session is HQ's, shared with every Zerops app, and its refresh token never reaches
 * Mate. On any other origin the package keeps a session of Mate's own, signed in by a device login.
 *
 * The prompts are HQ's pages: its sign-in, in the landing's card, and its sudo prompt over the page for
 * a reveal or an invitation that needs one. In device-login mode they are a popup, so they start from a
 * click.
 */
import { BridgeUnavailable } from "@zerops/session/session.bridge-client";
import {
  SudoEnded,
  createSessionClient,
  type ZeropsSessionClient,
} from "@zerops/session/session.client";
import { DeviceLoginError, type DeviceLoginProgress } from "@zerops/session/session.device-login";
import type { SessionView } from "@zerops/session/session.model";
import type { FrameSizes } from "@zerops/session/session.protocol";
import type { ZeropsHostSession } from "@t3tools/client-runtime/zerops/account";

import { makeHqBridgeAsks, type HqBridgeAttempt } from "./hqBridgeAsks";
import { zeropsHqOrigin, zeropsLoginAppCode } from "./signInMode";

/** The device-login session's key, where HQ's bridge refuses this origin. */
const ZEROPS_HQ_LOCAL_KEY = "zerops-mate.zerops-hq-session.v1";

/** A client of the session package, which puts its bridge's frame into the page as it is made. */
function openHqBridge(apiBase: string, transport: typeof fetch): HqBridgeAttempt {
  const given = new AbortController();
  const client = createSessionClient({
    apiUrl: `${apiBase}/api/rest/public`,
    hqOrigin: zeropsHqOrigin(),
    appCode: zeropsLoginAppCode(),
    localKey: ZEROPS_HQ_LOCAL_KEY,
    fetch: (input, init) => transport(input, { signal: given.signal, ...init }),
  });
  const frame = [
    ...document.querySelectorAll<HTMLIFrameElement>('iframe[id^="zerops-session-bridge-"]'),
  ].at(-1);
  return {
    client,
    loaded: new Promise((resolve) =>
      frame?.addEventListener("load", () => resolve(), { once: true }),
    ),
    giveUp: () => {
      given.abort();
      frame?.remove();
    },
  };
}

export function makeZeropsHqClient(apiBase: string, transport: typeof fetch): ZeropsSessionClient {
  return makeHqBridgeAsks(
    () => openHqBridge(apiBase, transport),
    (delayMs, run) => void window.setTimeout(run, delayMs),
  );
}

/** What Mate's client holds of HQ's session. */
export function zeropsSessionOf(view: SessionView): ZeropsHostSession {
  return {
    accessToken: view.accessToken,
    expiresAt: view.expiresAt,
    expiresIn: view.expiresIn,
    userId: view.userId,
    tokenType: view.tokenType,
  };
}

/** HQ's login, which sends the tab back here and names Mate as the app signing in. */
export function zeropsHqLoginUrl(back: string): string {
  const url = new URL("/login", zeropsHqOrigin());
  url.searchParams.set("redirect", back);
  url.searchParams.set("app", zeropsLoginAppCode());
  return url.toString();
}

export type ZeropsHqPrompt =
  | { readonly kind: "closed" }
  | {
      readonly kind: "sign-in" | "sudo";
      /**
       * `framed` while HQ's page loads in `frame`, `shown` once it shows. `waiting` is a device
       * login's popup, with its `progress`.
       */
      readonly phase: "starting" | "framed" | "shown" | "waiting" | "unreachable" | "failed";
      /** HQ's page shows in a frame Mate draws (bridge mode), not in a device login's popup. */
      readonly embedded: boolean;
      readonly frame: string | null;
      /** What HQ's page in the frame says it needs, in CSS pixels; null until it says. */
      readonly frameHeight: number | null;
      /** HQ says closing now would lose something: a check that is out, a recovery code to save. */
      readonly busy: boolean;
      readonly progress: DeviceLoginProgress | null;
      readonly failure: string | null;
      readonly intent: "register" | null;
    };

const CLOSED: ZeropsHqPrompt = { kind: "closed" };

const DEVICE_LOGIN_FAILURES: Record<DeviceLoginError["reason"], string> = {
  "not-started": "Zerops didn't start the sign-in. Try again.",
  denied: "The sign-in was denied in Zerops.",
  expired: "The Zerops window timed out. Try again.",
  failed: "Zerops approved the sign-in, but no session came back. Try again.",
  cancelled: "The sign-in was cancelled.",
};

/**
 * How long a session must stay in sudo for a write HQ runs on it after the press: HQ sends it within
 * seconds of the start.
 */
const SUDO_AHEAD_MS = 5 * 60_000;

/**
 * Whether the session is known to stay in sudo past `nowMs` + `SUDO_AHEAD_MS`. `sudoUntil` only
 * understates it (the API extends sudo without telling), so false may still be in sudo: asking then
 * costs a confirmation, never a refusal.
 */
function knownInSudo(sudoUntil: string | null | undefined, nowMs: number): boolean {
  if (sudoUntil === null || sudoUntil === undefined) return false;
  const until = Date.parse(sudoUntil);
  return Number.isFinite(until) && until - nowMs > SUDO_AHEAD_MS;
}

/** Why a sudo prompt ended without sudo, as the reveal that asked for it says. */
function sudoFailure(cause: unknown): string {
  if (cause instanceof BridgeUnavailable) return "Can't reach Zerops HQ. Try again.";
  if (cause instanceof SudoEnded) return "Sign in to Zerops again.";
  if (cause instanceof DeviceLoginError)
    return cause.reason === "denied"
      ? "Zerops didn't confirm it."
      : "The Zerops window timed out. Try again.";
  return "Zerops didn't confirm it. Try again.";
}

export interface ZeropsHqPrompts {
  readonly state: () => ZeropsHqPrompt;
  readonly subscribe: (listener: () => void) => () => void;
  /** HQ's sign-in, in a frame the landing draws; in device-login mode, its popup, so call it from a click there. */
  readonly signIn: (intent?: "register") => void;
  /**
   * HQ's sudo prompt, for a reveal refused for it: `confirmed` once the session is in sudo,
   * `cancelled` when the person closed it. It rejects with the words to show when it can't be.
   */
  readonly sudo: () => Promise<"confirmed" | "cancelled">;
  /**
   * HQ's sudo prompt ahead of a write Zerops takes only in sudo, such as an invitation: `confirmed`
   * at once while the session is known to stay in it, else as `sudo`. Call it from the press.
   */
  readonly sudoAhead: () => Promise<"confirmed" | "cancelled">;
  readonly close: () => void;
  readonly retry: () => void;
  /** Device-login mode: brings the popup forward, or opens it again. Call it from a click. */
  readonly reopen: () => void;
  /** The least size HQ's pages need, as its bridge says; null in device-login mode. */
  readonly frameSizes: () => FrameSizes | null;
}

export function makeZeropsHqPrompts(
  client: ZeropsSessionClient,
  ports: {
    readonly scheme: () => "light" | "dark";
  },
): ZeropsHqPrompts {
  const listeners = new Set<() => void>();
  let state: ZeropsHqPrompt = CLOSED;
  /** The prompt shown now: an earlier one's late answers change nothing. */
  let run = 0;
  let abort: AbortController | null = null;

  const set = (next: ZeropsHqPrompt) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const step = (asked: number, change: Partial<Exclude<ZeropsHqPrompt, { kind: "closed" }>>) => {
    if (asked === run && state.kind !== "closed") set({ ...state, ...change });
  };
  const end = (asked: number) => {
    if (asked !== run) return;
    abort = null;
    set(CLOSED);
  };
  const close = () => {
    abort?.abort();
    abort = null;
    run += 1;
    set(CLOSED);
  };
  const begin = (kind: "sign-in" | "sudo", intent: "register" | null) => {
    abort?.abort();
    abort = new AbortController();
    const asked = ++run;
    set({
      kind,
      phase: "starting",
      embedded: client.mode() === "bridge",
      frame: null,
      frameHeight: null,
      busy: false,
      progress: null,
      failure: null,
      intent,
    });
    return { asked, signal: abort.signal };
  };
  const frameOptions = (kind: "sign-in" | "sudo", asked: number, signal: AbortSignal) => ({
    scheme: ports.scheme(),
    signal,
    onFrame: (frame: string) => step(asked, { phase: "framed", frame }),
    onFrameShown: () => {
      if (asked !== run || state.kind === "closed") return;
      // An HQ page that shows without saying its height gets the size HQ's bridge gave for it.
      const sizes = state.frameHeight === null ? client.frameSizes() : null;
      const size = sizes === null ? null : kind === "sudo" ? sizes.sudo : sizes.signIn;
      step(asked, { phase: "shown", ...(size === null ? {} : { frameHeight: size.height }) });
    },
    onFrameHeight: (frameHeight: number) => step(asked, { frameHeight }),
    onFrameBusy: (busy: boolean) => step(asked, { busy }),
    onProgress: (progress: DeviceLoginProgress) => step(asked, { phase: "waiting", progress }),
  });

  const signIn = (intent?: "register") => {
    // One already out is brought forward, as the package waits for the same one.
    if (state.kind === "sign-in" && state.phase !== "unreachable" && state.phase !== "failed") {
      client.reopenSignIn();
      return;
    }
    const { asked, signal } = begin("sign-in", intent ?? null);
    client
      .signIn({
        display: "overlay",
        ...(intent === undefined ? {} : { intent }),
        // The landing's sign-in has nothing to close to: Escape in HQ's page leaves it there.
        ...frameOptions("sign-in", asked, signal),
      })
      .then(
        () => end(asked),
        (cause: unknown) => {
          if (asked !== run || signal.aborted) return;
          if (cause instanceof BridgeUnavailable)
            step(asked, { phase: "unreachable", frame: null });
          else if (cause instanceof DeviceLoginError && cause.reason === "cancelled") end(asked);
          else
            step(asked, {
              phase: "failed",
              frame: null,
              failure:
                cause instanceof DeviceLoginError
                  ? DEVICE_LOGIN_FAILURES[cause.reason]
                  : "Signing in with Zerops didn't finish. Try again.",
            });
        },
      );
  };

  const sudo = () => {
    const { asked, signal } = begin("sudo", null);
    return client
      .sudo({
        ...frameOptions("sudo", asked, signal),
        // Escape in HQ's page, which Mate never sees, closes the prompt over the page.
        onFrameCancel: () => {
          if (asked === run) close();
        },
      })
      .then(
        () => {
          end(asked);
          return "confirmed" as const;
        },
        (cause: unknown) => {
          const cancelled = asked !== run || signal.aborted;
          end(asked);
          if (cancelled || (cause instanceof DeviceLoginError && cause.reason === "cancelled"))
            return "cancelled" as const;
          throw new Error(sudoFailure(cause));
        },
      );
  };

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    signIn,
    sudo,
    sudoAhead: () =>
      knownInSudo(client.current()?.sudoUntil, Date.now())
        ? Promise.resolve("confirmed" as const)
        : sudo(),
    close,
    retry: () => {
      if (state.kind !== "sign-in") return;
      // A sign-up that didn't finish may have made the account: Zerops's sign-in offers one to whoever has none.
      signIn(state.phase === "failed" ? undefined : (state.intent ?? undefined));
    },
    reopen: () => {
      if (state.kind === "sudo") client.reopenSudo();
      else client.reopenSignIn();
    },
    frameSizes: () => client.frameSizes(),
  };
}
