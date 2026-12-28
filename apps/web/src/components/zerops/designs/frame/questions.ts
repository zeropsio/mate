/**
 * What a page's frame is asked (what is under a point, how things look, its page, a still), each
 * question by its own number. Every one ends: with the frame's answer, with its fallback once its
 * wait is over where it has one, and with its fallback the moment the frame goes, also one asked
 * after it went. So nobody who asks a frame waits for ever.
 */
export interface FrameQuestions {
  /**
   * Asks with `send(id)`; answers what `read` makes of the frame's answer, else `fallback` after
   * `waitMs`, or when the frame goes.
   */
  readonly ask: <T>(
    send: (id: number) => void,
    fallback: T,
    options?: { readonly waitMs?: number; readonly read?: (answer: unknown) => T },
  ) => Promise<T>;
  /** The frame's answer to question `id`; false where nobody waits for it any more. */
  readonly answer: (id: number, answer: unknown) => boolean;
  /** The frame's page began anew (its runtime said `ready` again): every question open is sent again. */
  readonly again: () => void;
  /** What waits for the page to lay the text the canvas shows: run at `caughtUp`, or as the frame goes. */
  readonly waits: (run: () => void) => void;
  /** The page has the canvas's text: what waited for it runs. */
  readonly caughtUp: () => void;
  /**
   * The frame goes: every question open is answered by its fallback, and every later one too, also
   * one that still waited for the page's text.
   */
  readonly end: () => void;
  readonly ended: () => boolean;
}

export function frameQuestions(): FrameQuestions {
  let nextId = 0;
  let gone = false;
  let waiting: ReadonlyArray<() => void> = [];
  const caughtUp = () => {
    const runs = waiting;
    waiting = [];
    for (const run of runs) run();
  };
  const open = new Map<
    number,
    {
      readonly answer: (value: unknown) => void;
      readonly end: () => void;
      readonly send: () => void;
    }
  >();
  return {
    ask: (send, fallback, options) =>
      new Promise((resolve) => {
        if (gone) {
          resolve(fallback);
          return;
        }
        const id = ++nextId;
        const timer =
          options?.waitMs === undefined
            ? undefined
            : setTimeout(() => {
                open.delete(id);
                resolve(fallback);
              }, options.waitMs);
        const read = options?.read;
        open.set(id, {
          answer: (value) => {
            clearTimeout(timer);
            resolve(read === undefined ? (value as typeof fallback) : read(value));
          },
          end: () => {
            clearTimeout(timer);
            resolve(fallback);
          },
          send: () => send(id),
        });
        send(id);
      }),
    answer: (id, value) => {
      const one = open.get(id);
      if (one === undefined) return false;
      open.delete(id);
      one.answer(value);
      return true;
    },
    again: () => {
      for (const one of open.values()) one.send();
    },
    waits: (run) => {
      waiting = [...waiting, run];
    },
    caughtUp,
    end: () => {
      gone = true;
      for (const one of open.values()) one.end();
      open.clear();
      caughtUp();
    },
    ended: () => gone,
  };
}
