// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * The connector's hands in an app: one small program (`connector/app-hands.swift`) that is asked a step
 * at a time and stays between them, so the names a snapshot gave go on meaning the same things. Ended
 * by the person's Stop it lets go of every key at once, and the next step starts it anew.
 *
 * @module computer/host/hands
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeReadline from "node:readline";

/** What a step came to: `code` 0 where it did what was asked, and what there is to say of it. */
export interface Done {
  readonly code: number;
  readonly said: string;
  /** macOS keeps the app from the program. */
  readonly withheld?: boolean;
  /** It clicked, typed or changed something. */
  readonly sent?: boolean;
  /** It was not made, or not to its end, for want of the person's word. */
  readonly waits?: boolean;
  readonly window?: number;
  readonly width?: number;
  readonly height?: number;
}

const ENDED: Done = { code: 1, said: "It ended before it answered: nothing more was done." };
const LETS_GO_MS = 1_000;
/** How long what the person said may stay unanswered before the program is ended instead. */
const HEARS_MS = 5_000;
/** Each start names what it sees anew, so a name of an earlier one means nothing rather than another thing. */
const NAMES_EACH = 10_000;

/** `table`: what the person's word is now, which the program asks itself before every click and key. */
export const makeHands = (tool: string, table: () => object) => {
  let child: NodeChildProcess.ChildProcess | undefined;
  let asked = 0;
  let starts = 0;
  let told = 0;
  const hearing = new Map<number, () => void>();
  /** Those told to end, until each is gone. */
  let gone: Promise<void> = Promise.resolve();
  const waiting = new Map<number, (done: Done) => void>();
  /** One step at a time, in the order asked. */
  let last: Promise<unknown> = Promise.resolve();

  /** Answers once it is gone. */
  const end = (): Promise<void> => {
    const ending = child;
    child = undefined;
    for (const answer of waiting.values()) answer(ENDED);
    waiting.clear();
    for (const hears of hearing.values()) hears();
    if (ending?.pid === undefined || ending.exitCode !== null || ending.signalCode !== null) {
      return gone;
    }
    ending.kill("SIGTERM");
    const kill = setTimeout(() => ending.kill("SIGKILL"), LETS_GO_MS);
    const exits = new Promise<void>((resolve) =>
      ending.on("exit", () => {
        clearTimeout(kill);
        resolve();
      }),
    );
    gone = Promise.all([gone, exits]).then(() => undefined);
    return gone;
  };

  const start = () => {
    const started = NodeChildProcess.spawn(tool, [], { stdio: ["pipe", "pipe", "ignore"] });
    child = started;
    const over = () => {
      if (child === started) void end();
    };
    started.on("error", over);
    started.on("exit", over);
    started.stdin.on("error", () => {});
    NodeReadline.createInterface({ input: started.stdout }).on("line", (line) => {
      const { id, heard, ...done } = JSON.parse(line) as Done & {
        readonly id: number;
        readonly heard?: number;
      };
      if (heard !== undefined) return hearing.get(heard)?.();
      waiting.get(id)?.(done);
      waiting.delete(id);
    });
    // Before any step, so it never acts on what held for the one before.
    started.stdin.write(`${JSON.stringify({ ...table(), first: starts * NAMES_EACH, n: 0 })}\n`);
    starts += 1;
    return started;
  };

  return {
    /** Does one step, unless `may` says no once its turn comes, or `held` why it is not made then. */
    ask: (
      step: object,
      seconds: number,
      may: () => boolean = () => true,
      held?: () => Promise<Done | undefined>,
    ): Promise<Done> => {
      const mine = last.then(async () => {
        const no = may() ? await held?.() : ENDED;
        if (no !== undefined || !may()) return no ?? ENDED;
        return new Promise<Done>((resolve) => {
          asked += 1;
          const id = asked;
          const late = setTimeout(() => {
            // Its own answer first: ending the program answers whatever still waits.
            if (waiting.delete(id))
              resolve({
                code: 1,
                said: `The app did not answer in ${seconds} s. Look at a picture before you try again.`,
              });
            void end();
          }, seconds * 1_000);
          waiting.set(id, (done) => {
            clearTimeout(late);
            resolve(done);
          });
          (child ?? start()).stdin?.write(`${JSON.stringify({ ...step, id })}\n`);
        });
      });
      last = mine;
      return mine;
    },
    /** Hands it what the person's word is now; answers once nothing goes by the one before. */
    say: async (): Promise<void> => {
      const to = child;
      if (to !== undefined) {
        told += 1;
        const n = told;
        await new Promise<void>((resolve) => {
          const late = setTimeout(() => {
            if (child === to) void end();
            resolve();
          }, HEARS_MS);
          hearing.set(n, () => {
            clearTimeout(late);
            resolve();
          });
          to.stdin?.write(`${JSON.stringify({ ...table(), n })}\n`);
        });
        hearing.delete(n);
      }
      await gone;
    },
    end,
  };
};
