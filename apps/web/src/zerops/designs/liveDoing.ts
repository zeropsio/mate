/**
 * What each conversation's running turn does now, in a person's words (`handDoingWords`), as its
 * working card says it: the design beside the conversation puts it on its Mate's plate. Told by the
 * card that is live, taken away as it ends. Only what is on the screen: nothing is kept.
 */
import { create } from "zustand";

interface LiveDoing {
  readonly doing: ReadonlyMap<string, string>;
  readonly tell: (thread: string, words: string | null) => void;
}

export const useLiveDoing = create<LiveDoing>()((set) => ({
  doing: new Map(),
  tell: (thread, words) =>
    set((state) => {
      if ((state.doing.get(thread) ?? null) === words) return state;
      const doing = new Map(state.doing);
      if (words === null) doing.delete(thread);
      else doing.set(thread, words);
      return { doing };
    }),
}));

/** A conversation's key in it: its environment and its thread. */
export const liveDoingKey = (thread: {
  readonly environmentId: string;
  readonly threadId: string;
}) => `${thread.environmentId}\u0000${thread.threadId}`;
