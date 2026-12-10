/**
 * Where a Board task came from, in the reader's words: its source, or the person who put it and
 * the chat they put it from.
 */
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { BoardSource, ConversationSource, MateTaskSource } from "@t3tools/contracts";

/** Who and which Mates a Board names: the reader, a person by Zerops user id, a Mate by its project. */
export interface BoardNames {
  /** The reader's Zerops user id: a task they put or took says "you". */
  readonly viewerId?: string | undefined;
  /** What every surface calls a person, by their Zerops user id. */
  readonly personName?: (userId: string) => string | undefined;
  /** A Mate that opens for the reader, by its project: its name; `undefined` where none does. */
  readonly mateName?: (projectId: string) => string | undefined;
}

/** Where a task came from, as its row says it, and the way there where there is one. */
export interface BoardOrigin {
  /** What sent it to the Board: a person's put (a conversation's or the Board's own), else its source. */
  readonly kind: MateTaskSource["kind"] | null;
  readonly words: string;
  /** Who put it, for a person's Put on board or New task: "you", their name; `null` otherwise. */
  readonly putBy: string | null;
  /** Their Zerops user id, for their face; `null` where no person put it. */
  readonly putter: string | null;
  /** Whose chat it was put from, where the reader's list holds that Mate: its name; else `null`. */
  readonly chat: string | null;
  /** Said in full where there is room, and to a screen reader: whose chat a Put on board came from. */
  readonly full: string;
  /** Its address outside Mate (an issue, a webhook's page). */
  readonly url: string | null;
  /** The conversation it was put from, where the reader can open its Mate. */
  readonly conversation: {
    readonly mateProjectId: string;
    readonly conversationId: string;
  } | null;
}

const nobody = () => undefined;

/** "you", their name, or "someone" where the member list does not name them. */
export function personWords(userId: string, context: BoardNames): string {
  if (userId === context.viewerId) return "you";
  return (context.personName ?? nobody)(userId) ?? "someone";
}

/**
 * Where a task came from, in the reader's words: an issue, a channel, a schedule as its source
 * names it, linked out where it has an address; a person's Put on board by who put it, linked back
 * to the chat it came from (whose, said in full) only where the reader's list holds that Mate, and
 * a New task put on the Board itself by who put it, with no way back: it came from nowhere else.
 */
export function originOf(task: HqAppTask, context: BoardNames): BoardOrigin {
  const source = task.source;
  if (source?.kind !== "conversation" && source?.kind !== "board") {
    // Who asked, where the source names them (a Discord asker an approver judges).
    const author = source !== undefined && "author" in source ? source.author : null;
    return {
      kind: source?.kind ?? null,
      // An issue is said short on its row, with GitHub's mark; its repository is said in full.
      words: source?.kind === "github-issue" ? `issue #${String(source.number)}` : task.label,
      putBy: null,
      putter: null,
      chat: null,
      full: author === null ? task.label : `${task.label}, asked by ${author}`,
      url: task.url,
      conversation: null,
    };
  }
  return putOrigin(source, context);
}

/** A person's Put on board, as every surface says where the task came from (`originOf`). */
export function putOrigin(
  source: ConversationSource | BoardSource,
  context: BoardNames,
): BoardOrigin {
  const putBy = personWords(source.putBy, context);
  const words = `Put on board by ${putBy}`;
  const putter = source.putBy;
  if (source.kind === "board")
    return {
      kind: source.kind,
      words,
      putBy,
      putter,
      chat: null,
      full: words,
      url: null,
      conversation: null,
    };
  const mate = (context.mateName ?? nobody)(source.mateProjectId);
  return {
    kind: source.kind,
    words,
    putBy,
    putter,
    chat: mate ?? null,
    full: mate === undefined ? words : `${words} in ${mate}’s chat`,
    url: null,
    conversation:
      mate === undefined
        ? null
        : { mateProjectId: source.mateProjectId, conversationId: source.conversationId },
  };
}
