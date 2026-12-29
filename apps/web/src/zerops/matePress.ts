/**
 * A person's press on a Mate, from the press to the Mate: held while the link comes up, sent once.
 * Every such command goes this way (`MateCommand`), so no surface decides for itself whether the
 * Mate is connected.
 *
 * @module zerops/matePress
 */
import {
  indexDescriptors,
  isTerminalReachability,
  resolveEnvironment,
  type ContainerMachine,
  type EnvironmentMachine,
  type TargetKey,
} from "@t3tools/client-runtime/zerops/environments";
import type { EnvironmentId } from "@t3tools/contracts";

import { waitOfPress } from "~/lib/pressWait";

/**
 * How long a press waits for the Mate it holds to connect before it is sent anyway: twice the
 * p90 of an open as measured (15 s), the bound a command waits for its capability too.
 */
export const MATE_HOLD_WAIT_MS = 30_000;

/** The account's Mates as a press reaches them: held connected, and heard as they change. */
export interface PressedMates {
  readonly hold: (environmentId: EnvironmentId) => () => void;
  readonly links: () => {
    readonly machines: ReadonlyMap<TargetKey, EnvironmentMachine>;
    readonly containers: ReadonlyMap<TargetKey, ContainerMachine>;
  };
  /**
   * Whether a Mate may still appear for the environment: HQ names its project, or HQ has not said
   * its Mates yet, as in a page's first seconds.
   */
  readonly expected: (environmentId: EnvironmentId) => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  /** Runs `run` once `ms` pass; the returned call ends that. */
  readonly after: (ms: number, run: () => void) => () => void;
}

/**
 * Whether a press on `environmentId` can go: its Mate's link is up on that environment's
 * credential, or nothing would bring it up — no Mate is expected for it, or the one it has settled
 * on a verdict no wait changes.
 */
function readyToSend(mates: PressedMates, environmentId: EnvironmentId): boolean {
  const { machines, containers } = mates.links();
  const target = resolveEnvironment(
    machines,
    indexDescriptors(machines, containers),
    environmentId,
  );
  if (target === undefined) return !mates.expected(environmentId);
  const { credential, link } = target.machine;
  if (credential.kind === "held" && credential.environmentId === environmentId) {
    if (link.phase === "connected") return true;
  }
  return isTerminalReachability(target.reachability);
}

/** Resolves once a press on `environmentId` can go, or after `MATE_HOLD_WAIT_MS`. */
function untilReadyToSend(mates: PressedMates, environmentId: EnvironmentId): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      cancel();
      unsubscribe();
      resolve();
    };
    const cancel = mates.after(MATE_HOLD_WAIT_MS, done);
    const unsubscribe = mates.subscribe(() => {
      if (readyToSend(mates, environmentId)) done();
    });
  });
}

/** The last press that still waits for each Mate, and what it will answer. */
const waiting = new Map<
  EnvironmentId,
  { readonly press: string; readonly answer: Promise<unknown> }
>();

/**
 * Runs `work` with the Mate of `environmentId` held connected, and lets it go however it ends. A
 * send that reads its pictures first holds it so: its person may leave the page that held it.
 */
export async function whileMateHeld<T>(
  mates: Pick<PressedMates, "hold">,
  environmentId: EnvironmentId,
  work: () => Promise<T>,
): Promise<T> {
  const release = mates.hold(environmentId);
  try {
    return await work();
  } finally {
    release();
  }
}

/**
 * Runs `send` with the Mate of `environmentId` held connected — an action's lease (A9): a press
 * from outside the Mate's own view (a menu's Stop, a clone's Retry, a chat's rename) connects a
 * parked Mate, or one this browser never registered that HQ names, and is sent once its link is
 * up — a command on a link that is not fails at once — or once it waited `MATE_HOLD_WAIT_MS`, when
 * its failure says why. It lets the Mate go however the command ends.
 *
 * `press` is what was pressed, its command and input: the same press again while the first still
 * waits is that press, so it goes once. A press that waits says so on its button (`waitOfPress`).
 */
export function pressOnMate<T>(
  mates: PressedMates,
  environmentId: EnvironmentId,
  press: string,
  send: () => Promise<T>,
): Promise<T> {
  const held = (wait: Promise<void> | null): Promise<T> =>
    whileMateHeld(mates, environmentId, async () => {
      if (wait !== null) await wait;
      if (waiting.get(environmentId)?.answer === answer) waiting.delete(environmentId);
      return await send();
    });
  let answer: Promise<T> | undefined;
  if (readyToSend(mates, environmentId)) return held(null);
  const last = waiting.get(environmentId);
  if (last?.press === press) {
    waitOfPress(last.answer);
    return last.answer as Promise<T>;
  }
  answer = held(untilReadyToSend(mates, environmentId));
  waiting.set(environmentId, { press, answer });
  waitOfPress(answer);
  return answer;
}
