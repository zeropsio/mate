/**
 * Asking Zerops HQ's bridge again. The session package opens one bridge frame per client and waits
 * on it for good: a page request that failed once (the computer's network changed under it, HQ was
 * out for a moment) leaves that frame silent for the life of the page. Here each ask of a bridge
 * that never answered is a new client with a frame of its own, behind the one client Mate holds.
 *
 * - The page's boot entry asks first and the app after it: who asks while an ask is out shares it.
 * - An ask fails after `ANSWER_MS`; when to ask again is the session machine's ladder.
 * - A frame that loaded and stays silent past `SILENT_FRAME_MS` holds no bridge: it is replaced
 *   once within the ask, so one lost request costs a second.
 * - An asked frame is listened to until the next ask replaces it: a slow answer still counts, and
 *   reaches `changes`.
 * - Once HQ answered, the package keeps its bridge alive itself and nothing here asks again.
 */
import { BridgeUnavailable } from "@zerops/session/session.bridge-client";
import type { ZeropsSessionClient } from "@zerops/session/session.client";
import type { SessionView } from "@zerops/session/session.model";

/** How long one ask waits for HQ. */
const ANSWER_MS = 5_000;
/** A loaded bridge answers its first message at once, from its own cookie. */
const SILENT_FRAME_MS = 1_000;

/** One client of the session package, on a bridge frame of its own. */
export interface HqBridgeAttempt {
  readonly client: ZeropsSessionClient;
  /** Resolves once its frame loaded, whatever it loaded. */
  readonly loaded: Promise<void>;
  /** Drops the frame and its requests; only for a bridge that never answered. */
  readonly giveUp: () => void;
}

export function makeHqBridgeAsks(
  open: () => HqBridgeAttempt,
  after: (delayMs: number, run: () => void) => void,
): ZeropsSessionClient {
  const listeners = new Set<(view: SessionView | null) => void>();
  let held!: HqBridgeAttempt;
  let asked = false;
  /** The ask that is out, and what everybody who asks meanwhile waits for. */
  let waiting: ((view: SessionView | null) => void) | null = null;
  let asking: Promise<SessionView | null> | null = null;

  const attempt = () => {
    const mine = open();
    held = mine;
    const hear = (view: SessionView | null) => {
      if (mine !== held) return;
      const answer = waiting;
      waiting = null;
      if (answer !== null) answer(view);
      else for (const listener of listeners) listener(view);
    };
    mine.client.changes(hear);
    mine.client.ready().then(hear, () => undefined);
  };
  const replace = () => {
    held.giveUp();
    attempt();
  };
  attempt();

  return {
    ready: () => {
      if (held.client.mode() !== null) return Promise.resolve(held.client.current());
      if (waiting !== null && asking !== null) return asking;
      if (asked) replace();
      asked = true;
      asking = new Promise((resolve, reject) => {
        const first = held;
        waiting = resolve;
        after(ANSWER_MS, () => {
          if (waiting === resolve) waiting = null;
          reject(new BridgeUnavailable());
        });
        void first.loaded.then(() =>
          after(SILENT_FRAME_MS, () => {
            if (waiting === resolve && first === held) replace();
          }),
        );
      });
      return asking;
    },
    changes: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    mode: () => held.client.mode(),
    current: () => held.client.current(),
    frameSizes: () => held.client.frameSizes(),
    rejected: (accessToken) => held.client.rejected(accessToken),
    signOut: () => held.client.signOut(),
    signIn: (options) => held.client.signIn(options),
    reopenSignIn: () => held.client.reopenSignIn(),
    sudo: (options) => held.client.sudo(options),
    reopenSudo: () => held.client.reopenSudo(),
    takeCarry: () => held.client.takeCarry(),
  };
}
