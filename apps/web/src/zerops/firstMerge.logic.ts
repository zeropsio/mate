/**
 * What stands between a project with nothing merged and its first release, from its open work: the
 * change that waits for the reader's Merge, the one still being built, the one somebody else merges,
 * or nothing yet. The *Put live* window draws it as the steps ahead and offers the one press that
 * moves the first of them. Pure.
 */
import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { oneOrMany } from "@t3tools/shared/listWords";

/** The asks that a change's own review answers: merge it, or take it into review first. */
const REVIEWED: ReadonlySet<string> = new Set(["accept", "accept-merge", "merge", "review"]);

type OpenRow = Pick<
  AppWorkRow,
  | "title"
  | "change"
  | "ask"
  | "busy"
  | "holder"
  | "mate"
  | "holderName"
  | "holderIsMine"
  | "askedOfName"
>;

/** The reader's Mate in the project; `signIn`: its agent waits for their sign-in first. */
export interface ReaderMate {
  readonly name: string;
  readonly id: string;
  readonly signIn?: boolean;
}

export type FirstMerge =
  | {
      readonly kind: "ready";
      readonly changes: ReadonlyArray<{ readonly number: number; readonly title: string }>;
    }
  | {
      readonly kind: "making";
      readonly title: string;
      /** It is worked on right now; else it stands with its Mate. */
      readonly busy: boolean;
      readonly by: string | undefined;
      /** The Mate's project where the Mate is the reader's: its conversation is theirs to open. */
      readonly mate: string | undefined;
    }
  | { readonly kind: "waits"; readonly title: string; readonly on: string }
  | {
      readonly kind: "nothing";
      readonly mate: ReaderMate | undefined;
      /** Why the reader, who has no Mate here, may not add one. */
      readonly refused: string | undefined;
    };

/**
 * Whether the way to a first release is the open change, not the question: nothing is merged, or
 * only what Mate itself wrote is (a project's setup files go in before its app), HQ refuses to
 * release that, and the app stands in a change still open.
 */
export const appStillUnmerged = (held: {
  readonly nothingMerged: boolean;
  /** What would go out; `undefined` while it is read. */
  readonly changes: ReadonlyArray<unknown> | undefined;
  /** What HQ's review of it found. */
  readonly findings: ReadonlyArray<unknown> | undefined;
  readonly first: FirstMerge;
}): boolean =>
  held.nothingMerged ||
  (held.changes?.length === 0 &&
    held.findings !== undefined &&
    held.findings.length > 0 &&
    held.first.kind !== "nothing");

export function firstMergeOf(
  rows: ReadonlyArray<OpenRow>,
  mate: ReaderMate | undefined,
  refused?: string,
): FirstMerge {
  const ready = rows.flatMap(({ ask, change, title }) =>
    ask !== null && change !== null && REVIEWED.has(ask.kind) ? [{ number: change, title }] : [],
  );
  if (ready.length > 0) return { kind: "ready", changes: ready };
  // What the reader can move before what waits on somebody else.
  const open =
    rows.find(({ holderIsMine }) => holderIsMine === true) ??
    rows.find(({ askedOfName }) => askedOfName === undefined) ??
    rows[0];
  if (open === undefined) return { kind: "nothing", mate, refused };
  if (open.askedOfName !== undefined && open.holderIsMine !== true)
    return { kind: "waits", title: open.title, on: open.askedOfName };
  return {
    kind: "making",
    title: open.title,
    busy: open.busy.length > 0,
    by: open.holderName,
    mate: open.holderIsMine === true && open.holder?.kind === "mate" ? open.holder.id : undefined,
  };
}

export interface StepAhead {
  readonly title: string;
  /** Beside it: whose turn it is where it is not the reader's, how many wait. */
  readonly said?: string | undefined;
  /** The reader's to make, under way, or still to come. */
  readonly state: "yours" | "busy" | "ahead";
}

/** Merged code with nothing that says what it runs on: the setup first, a change like any other. */
export const setupStepsAhead = (
  project: string,
  mate: string | undefined,
): ReadonlyArray<StepAhead> => [
  { title: `${mate ?? "A Mate"} writes what ${project} runs on`, state: "yours" },
  { title: "Merge it", state: "ahead" },
  { title: "Put it live", state: "ahead" },
];

/** The steps still ahead of a first release, the first of them now. */
export function stepsAhead(first: FirstMerge): ReadonlyArray<StepAhead> {
  const live: StepAhead = { title: "Put it live", state: "ahead" };
  const merge: StepAhead = { title: "Merge it", state: "ahead" };
  switch (first.kind) {
    case "ready": {
      const [one, ...more] = first.changes;
      return [
        more.length === 0 && one !== undefined
          ? { title: `Merge \u201c${one.title}\u201d`, state: "yours" }
          : {
              title: "Merge a change",
              said: `${String(first.changes.length)} are ready`,
              state: "yours",
            },
        live,
      ];
    }
    case "making":
      return [
        first.busy
          ? {
              title: `${first.by ?? "A Mate"} is building \u201c${first.title}\u201d`,
              state: "busy",
            }
          : {
              title: `Finish \u201c${first.title}\u201d`,
              said: first.by === undefined ? undefined : `with ${first.by}`,
              state: first.mate === undefined ? "ahead" : "yours",
            },
        merge,
        live,
      ];
    case "waits":
      return [
        {
          title: `Merge \u201c${first.title}\u201d`,
          said: `waits for ${first.on}`,
          state: "ahead",
        },
        live,
      ];
    case "nothing":
      return [
        ...(first.mate?.signIn === true
          ? [
              { title: `Sign ${first.mate.name} in`, state: "yours" as const },
              { title: `Tell ${first.mate.name} what to build`, state: "ahead" as const },
            ]
          : [
              {
                title:
                  first.mate !== undefined
                    ? `Tell ${first.mate.name} what to build`
                    : (first.refused ?? "Add a Mate to build it"),
                state: "yours" as const,
              },
            ]),
        { title: "Merge its change", state: "ahead" },
        live,
      ];
  }
}

const countWords = (changes: ReadonlyArray<unknown>): string =>
  oneOrMany(changes.length, "change", `${String(changes.length)} changes`);

/** The one press, by the step it moves; none where the turn is somebody else's. */
export function firstMergePress(first: FirstMerge): string | undefined {
  switch (first.kind) {
    case "ready":
      return `Review ${countWords(first.changes)}`;
    case "making":
      return first.mate === undefined ? undefined : `Open ${first.by ?? "its Mate"}`;
    case "waits":
      return undefined;
    case "nothing":
      if (first.mate !== undefined) return `Open ${first.mate.name}`;
      return first.refused === undefined ? "Add a Mate" : undefined;
  }
}
