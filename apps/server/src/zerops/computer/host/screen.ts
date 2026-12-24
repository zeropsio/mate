// @effect-diagnostics nodeBuiltinImport:off globalDate:off
/**
 * A Mac's screen among the Mates that use it: one at a time. The keeper lends it (`keeper.ts`) for as
 * long as a Mate's commands follow one another; a project that runs without the keeper has it alone.
 *
 * What the two sides say to each other is read by programs of other versions, since each project
 * updates on its own: add to it, never change it.
 *
 * @module computer/host/screen
 */
import type * as NodeChildProcess from "node:child_process";

/** How long a Mate keeps the screen after a command, thinking about its next one. */
const BETWEEN_COMMANDS_MS = 60_000;

/** When a Mate last pressed or typed something, in seconds: input that is not the person's. */
interface Driven {
  readonly driving: boolean;
  readonly at: number;
}

/** What a project's program says to the keeper. */
export type Asks = { readonly take: number } | { readonly done: { readonly pressed: boolean } };
/** What the keeper says back: to the one that asked, and to all. */
type Says = { readonly take: number; readonly lent: boolean } | { readonly driven: Driven };

export const makeScreen = (now: () => number = Date.now) => {
  let holder: string | undefined;
  let running = 0;
  let last = 0;
  let pressedAt = 0;
  return {
    take: (project: string): boolean => {
      if (holder !== project) {
        if (holder !== undefined && (running > 0 || now() - last < BETWEEN_COMMANDS_MS))
          return false;
        holder = project;
        running = 0;
      }
      running += 1;
      return true;
    },
    done: (project: string, pressed: boolean): void => {
      if (holder !== project || running === 0) return;
      running -= 1;
      last = now();
      if (pressed) pressedAt = last;
    },
    /** The project's program ended, whatever it was doing. */
    gone: (project: string): void => {
      if (holder !== project) return;
      if (running > 0) pressedAt = now();
      holder = undefined;
      running = 0;
    },
    driven: (): Driven => ({ driving: running > 0, at: Math.floor(pressedAt / 1000) }),
  };
};

/** The screen as one project's program has it. */
export interface Screen {
  /** Whether the project may use it now; `done` follows each yes, and says whether input was made. */
  readonly take: () => Promise<boolean>;
  readonly done: (pressed: boolean) => void;
  /** Seconds of the clock when a Mate last made input; now, while one uses the screen. */
  readonly driven: () => number;
}

const seconds = ({ driving, at }: Driven): number => (driving ? Math.floor(Date.now() / 1000) : at);

export const screenOf = (project: string): Screen => {
  if (process.send === undefined) {
    const own = makeScreen();
    return {
      take: async () => own.take(project),
      done: (pressed) => own.done(project, pressed),
      driven: () => seconds(own.driven()),
    };
  }
  let driven: Driven = { driving: false, at: 0 };
  let asked = 0;
  const waiting = new Map<number, (lent: boolean) => void>();
  const ask = (asks: Asks) => process.send?.(asks, undefined, undefined, () => {});
  process.on("message", (says: Says) => {
    if ("driven" in says) driven = says.driven;
    if (!("take" in says)) return;
    waiting.get(says.take)?.(says.lent);
    waiting.delete(says.take);
  });
  return {
    take: () =>
      new Promise((resolve) => {
        asked += 1;
        waiting.set(asked, resolve);
        ask({ take: asked });
      }),
    done: (pressed) => void ask({ done: { pressed } }),
    driven: () => seconds(driven),
  };
};

/** Lends the screen to the programs in `kept`, by their projects. */
export const lendScreen = (kept: ReadonlyMap<string, NodeChildProcess.ChildProcess>) => {
  const screen = makeScreen();
  const say = (to: NodeChildProcess.ChildProcess | undefined, says: Says) => {
    if (to?.connected === true) to.send(says, () => {});
  };
  const tellAll = () => {
    for (const child of kept.values()) say(child, { driven: screen.driven() });
  };
  return {
    asked: (project: string, asks: Asks): void => {
      if ("take" in asks) {
        const lent = screen.take(project);
        say(kept.get(project), { take: asks.take, lent });
        if (!lent) return;
      } else if ("done" in asks) {
        screen.done(project, asks.done.pressed);
      } else {
        // What a newer program asks and this keeper does not know.
        return;
      }
      tellAll();
    },
    gone: (project: string): void => {
      screen.gone(project);
      tellAll();
    },
    /** What a program that starts now has to know. */
    greet: (project: string): void => say(kept.get(project), { driven: screen.driven() }),
  };
};
