/**
 * Who a change is by, as a row of a Mate's work list says it: the person who asked for it (its
 * author), or its Mate where no person did, and the other people who accepted or merged it, only
 * where they differ from its author.
 */
import { PROCESS_STEP_WORDS } from "../phaseWords.ts";

/** A person by HQ's user id, as the reader's directory names them: the reader as "You". */
export interface BylinePerson {
  readonly userId: string;
  readonly name: string;
}

/** What another person did to it: accepted its Draft, or merged it. */
export type BylineAct = "accepted" | "merged";

export interface ChangeByline {
  /** Whom it was made for: its author, or its Mate where it has none (an automated Mate's own). */
  readonly by:
    | ({ readonly kind: "person" } & BylinePerson)
    | { readonly kind: "mate"; readonly name: string };
  /** The other people who took a step on it, in its order: never its author, each person once. */
  readonly others: ReadonlyArray<BylinePerson & { readonly act: BylineAct }>;
  /** The whole line, as its accessible name and hover say it: "Rhea · merged by You". */
  readonly words: string;
}

/** The person whose Merge landed a change: HQ's Merge once it merged, none before or by no one. */
export function mergedByOf(
  merge: { readonly state: string; readonly by: string } | undefined,
): string | undefined {
  return merge?.state === "merged" && merge.by !== "" ? merge.by : undefined;
}

/**
 * A change's byline, from HQ's facts alone: its author (`authorUserId`), the person HQ recorded for
 * its Accepted version's Accept (none for its rule's), and the person whose Merge landed it. One
 * who both accepted and merged is said once, as its merger.
 */
export function changeByline(
  change: {
    readonly authorUserId?: string | null | undefined;
    /** Its Accepted version's Accept: the person HQ recorded, none where its rule accepted it. */
    readonly acceptedVersion?:
      | { readonly acceptedBy?: string | undefined; readonly byRule?: boolean | undefined }
      | undefined;
    readonly mergedBy?: string | undefined;
  },
  reader: {
    /** The reader, said as "You". */
    readonly userId?: string | undefined;
    /** A person's name by user id, as the reader's directory has it. */
    readonly person: (userId: string) => string | undefined;
    /** The Mate a change no person asked for is by. */
    readonly mateName: string;
  },
): ChangeByline {
  const person = (userId: string): BylinePerson => ({
    userId,
    name:
      userId === reader.userId
        ? PROCESS_STEP_WORDS.you
        : (reader.person(userId) ?? PROCESS_STEP_WORDS.someone),
  });
  const author = typeof change.authorUserId === "string" ? change.authorUserId : undefined;
  const version = change.acceptedVersion;
  const acceptor = version?.byRule === true ? undefined : version?.acceptedBy;
  const steps: ReadonlyArray<readonly [BylineAct, string | undefined]> = [
    ["accepted", acceptor === change.mergedBy ? undefined : acceptor],
    ["merged", change.mergedBy],
  ];
  const others = steps.flatMap(([act, userId]) =>
    userId === undefined || userId === author ? [] : [{ act, ...person(userId) }],
  );
  const by: ChangeByline["by"] =
    author === undefined
      ? { kind: "mate", name: reader.mateName }
      : { kind: "person", ...person(author) };
  const words = [by.name, ...others.map(({ act, name }) => `${act} by ${name}`)].join(" · ");
  return { by, others, words };
}

/**
 * Who does or did a piece of work, as every Board row says it after its title: the Mate that builds
 * it, then each person who accepted or merged it (`changeByline`'s steps). The person who asked for
 * it stands in its sheet, never here, so a row never names a person where a Mate did the work.
 */
export function workByline(
  change: Omit<Parameters<typeof changeByline>[0], "authorUserId">,
  reader: Parameters<typeof changeByline>[1],
): ChangeByline {
  return changeByline({ ...change, authorUserId: undefined }, reader);
}
