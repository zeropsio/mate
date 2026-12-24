/**
 * The few conversations read before the person opens them, one at a time, so a press finds its
 * words in memory: which ones, and when each is read again. A read goes the way a press does — HQ's
 * yes, the Mate's own socket — and lets the Mate go once the words are here; nothing of it is kept
 * on the device.
 */

export interface AheadConversation {
  /** The conversation's thread key. */
  readonly key: string;
  readonly projectId: string;
  /** The person's own Mate. */
  readonly mine: boolean;
  /** It asks the person, or answered and they have not seen it. */
  readonly waits: boolean;
  /** What it last said to the person: another one is read again. */
  readonly said: string;
}

/** How many conversations are read ahead. */
export const AHEAD_AT_MOST = 3;

/** One Mate that answers often is read again no sooner. */
export const AHEAD_AGAIN_AFTER_MS = 30_000;

/** One that could not be read is tried again after this long. */
export const AHEAD_RETRY_AFTER_MS = 5 * 60_000;

/**
 * The conversations the person most likely opens next: those of their own Mates and of the ones
 * they opened lately that wait on them, then the ones opened last, then their other Mates.
 */
export function likelyConversations(
  mates: ReadonlyArray<AheadConversation>,
  opened: ReadonlyArray<string>,
): ReadonlyArray<AheadConversation> {
  const place = (projectId: string) => {
    const at = opened.indexOf(projectId);
    return at === -1 ? opened.length : at;
  };
  return mates
    .filter(({ mine, projectId }) => mine || opened.includes(projectId))
    .toSorted(
      (a, b) => Number(b.waits) - Number(a.waits) || place(a.projectId) - place(b.projectId),
    )
    .slice(0, AHEAD_AT_MOST);
}

/** A read under way: whether it brought the words, and the way to end it. */
export interface AheadRead {
  readonly done: Promise<boolean>;
  readonly stop: () => void;
}

/**
 * The first round's reads, once the page first stood quiet: each conversation it reads, and how
 * that read ended. Before it, none is named yet; a round that reads nothing names none.
 */
export type AheadStart =
  | { readonly kind: "naming" }
  | {
      readonly kind: "named";
      readonly reads: ReadonlyMap<string, "reading" | "brought" | "failed">;
    };

export function makeConversationsAhead(options: {
  readonly now: () => number;
  /** Whether the tab holds the conversation's words. */
  readonly held: (key: string) => boolean;
  readonly read: (key: string) => AheadRead;
  /** The first round as it stands, each time it changes. */
  readonly started?: (start: AheadStart) => void;
}) {
  /** What each conversation had said when it was last read or on screen, and when that was. */
  const last = new Map<string, { said: string; at: number; failed: boolean }>();
  let likely: ReadonlyArray<AheadConversation> = [];
  let quiet = false;
  /** The conversation the person is about to open: read at once, before the likely ones. */
  let intended: string | null = null;
  let current: { readonly key: string; readonly read: AheadRead } | null = null;
  let closed = false;
  let start: Map<string, "reading" | "brought" | "failed"> | null = null;
  const told = () => {
    if (start !== null) options.started?.({ kind: "named", reads: new Map(start) });
  };

  const due = ({ key, said }: AheadConversation): boolean => {
    const before = last.get(key);
    const since = before === undefined ? Infinity : options.now() - before.at;
    if (before?.failed === true) return since >= AHEAD_RETRY_AFTER_MS;
    if (!options.held(key)) return since >= AHEAD_AGAIN_AFTER_MS;
    // Held by an earlier visit: read again only once the Mate says something new.
    if (before === undefined) {
      last.set(key, { said, at: options.now(), failed: false });
      return false;
    }
    return before.said !== said && since >= AHEAD_AGAIN_AFTER_MS;
  };

  const step = () => {
    if (closed || current !== null) return;
    const key =
      intended !== null && !options.held(intended)
        ? intended
        : quiet
          ? likely.find(due)?.key
          : undefined;
    intended = null;
    if (key === undefined) return;
    const said = likely.find((one) => one.key === key)?.said ?? "";
    const read = options.read(key);
    const mine = { key, read };
    current = mine;
    void read.done.then((brought) => {
      if (start?.get(key) === "reading") {
        start.set(key, brought ? "brought" : "failed");
        told();
      }
      if (current !== mine) return;
      current = null;
      last.set(key, { said, at: options.now(), failed: !brought });
      step();
    });
  };
  const end = () => {
    const ended = current;
    current = null;
    ended?.read.stop();
  };
  /** The first quiet moment names what this round reads: the likely ones that are due. */
  const name = () => {
    if (start !== null || !quiet) return;
    start = new Map(likely.filter(due).map(({ key }) => [key, "reading" as const]));
    told();
  };

  return {
    /** The likely conversations as they stand, and whether the page is quiet enough to read them. */
    see: (next: ReadonlyArray<AheadConversation>, isQuiet: boolean) => {
      likely = next;
      quiet = isQuiet;
      name();
      step();
    },
    /** The person rests on a conversation's row: it is read before any other. */
    intend: (key: string) => {
      if (closed || current?.key === key || options.held(key)) return;
      end();
      intended = key;
      step();
    },
    /** The conversation on screen: what it says there needs no reading ahead. */
    onScreen: (key: string, said: string) => {
      last.set(key, { said, at: options.now(), failed: false });
    },
    close: () => {
      closed = true;
      end();
    },
  };
}
