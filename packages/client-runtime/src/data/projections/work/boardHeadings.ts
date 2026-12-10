/**
 * The Board's phase headings (docs/architecture/project-board.md §3.7): the one line beside a
 * phase's name that says what its rows cannot, by its named state. Who takes the Backlog's top next
 * (`order`), whose Mates stand free while nothing is in progress (`free`), and a phase a project
 * blocker stops (`blocked`, whose rows then say nothing of it), and a phase where two or more Drafts
 * wait on the reader's Accept (`allOnYou`). Its words and press come from that name alone
 * (`boardHeadingView`).
 */
import type { AcceptChangeWish, ChangeLink } from "@t3tools/shared/hqChanges";

import type { FlowPullRequest } from "../../../zerops/projectFlow.ts";
import type { Lane } from "../../../zerops/work/boardLane.ts";
import type { RowState } from "../../../zerops/work/rowState.ts";

/** A phase heading's one named state, with the facts it carries. */
export type BoardHeading =
  /**
   * Who takes the Backlog's top next: the Mate its top task is named for (`named`), else its
   * automated Mates; none takes by itself; none while out of credit.
   */
  | {
      readonly h: "order";
      readonly takers: ReadonlyArray<string>;
      readonly named: string | null;
      readonly creditOut: boolean;
    }
  /** Nothing is in progress: these Mates stand free to take work, and these wait to be signed in. */
  | {
      readonly h: "free";
      readonly mates: ReadonlyArray<string>;
      readonly signedOut: ReadonlyArray<string>;
    }
  /** GitHub is disconnected: the phase's changes cannot merge (the blocker band says how to free it). */
  | { readonly h: "blocked" }
  /** Two or more of the phase's Drafts wait on the reader's Accept, each as HQ offers it now. */
  | { readonly h: "allOnYou"; readonly accepts: ReadonlyArray<HeadingAccept> };

/**
 * One Draft's Accept as HQ offers it to the reader now: its change, the revision HQ holds ready
 * (head and text, which HQ checks still stand), and HQ's first Accept, with merge or without.
 */
export interface HeadingAccept {
  readonly number: string;
  readonly title: string;
  readonly link: ChangeLink;
  readonly expectedHead: string;
  readonly expectedText: string;
  readonly wish: AcceptChangeWish;
}

/**
 * A change's Accept pinned to HQ's offer: where HQ offers the reader Accept or Accept and merge
 * (its first, in HQ's order) and holds a ready revision with a head; else none.
 */
export function headingAcceptOf(
  appId: string,
  pull: Pick<FlowPullRequest, "may" | "revision" | "repository" | "number" | "title">,
): HeadingAccept | null {
  const accept = pull.may?.find((offer) => offer === "accept" || offer === "accept-merge");
  const revision = pull.revision;
  if (accept === undefined || revision?.state !== "ready" || revision.head === null) return null;
  return {
    number: `#${String(pull.number)}`,
    title: pull.title,
    link: { appId, repo: pull.repository, number: pull.number },
    expectedHead: revision.head,
    expectedText: revision.text,
    wish: accept === "accept-merge" ? "merge" : "change",
  };
}

/** What the headings read: the phases' rows, the application's Mates, the organization's credit. */
export interface HeadingFacts {
  /** The Backlog's task rows. */
  readonly queued: number;
  /** In progress's rows, task and change rows alike. */
  readonly progress: number;
  /** The named states of the open change rows, by the phase they stand in. */
  readonly changes: Readonly<Partial<Record<Lane, ReadonlyArray<RowState | undefined>>>>;
  /** The application's automated Mates, by name: they take the Backlog's top by themselves. */
  readonly automated: ReadonlyArray<string>;
  /** The reader's own Mates of the application, by name. */
  readonly own: ReadonlyArray<string>;
  /** The organization is out of credit: Zerops stops every Mate. */
  readonly creditOut: boolean;
  /** The Mate the Backlog's top task is named for (HQ's `forMate`), by name; `null`: any Mate. */
  readonly topFor: string | null;
  /** Those of its Mates, by name, that take no work until someone signs them in. */
  readonly signedOut: ReadonlyArray<string>;
  /** The open phases' Drafts that wait on the reader's Accept, each pinned to HQ's offer. */
  readonly accepts: Readonly<Partial<Record<Lane, ReadonlyArray<HeadingAccept>>>>;
}

/** The phases an open change stands in. */
const OPEN_LANES: ReadonlyArray<Lane> = ["progress", "review"];

/**
 * Each phase's heading where one says something: the Backlog's order while it holds a task; In
 * progress free while it holds nothing and a Mate could take work (none while out of credit, which
 * stops them all); a phase where two or more Drafts wait on the reader's Accept, all on you; a
 * phase holding a change GitHub holds, blocked, since none of them could merge.
 */
export function boardHeadingsOf(facts: HeadingFacts): Partial<Record<Lane, BoardHeading>> {
  const headings: Partial<Record<Lane, BoardHeading>> = {};
  if (facts.queued > 0)
    headings.queued = {
      h: "order",
      takers: facts.automated,
      named: facts.topFor,
      creditOut: facts.creditOut,
    };
  const mates = facts.automated.length > 0 ? facts.automated : facts.own;
  if (facts.progress === 0 && !facts.creditOut && mates.length > 0)
    headings.progress = {
      h: "free",
      mates: mates.filter((name) => !facts.signedOut.includes(name)),
      signedOut: mates.filter((name) => facts.signedOut.includes(name)),
    };
  for (const lane of OPEN_LANES) {
    const accepts = facts.accepts[lane] ?? [];
    if (accepts.length >= 2) headings[lane] = { h: "allOnYou", accepts };
    if (facts.changes[lane]?.some((state) => state?.s === "blocked") === true)
      headings[lane] = { h: "blocked" };
  }
  return headings;
}

/** A heading's one quiet press, which the page acts on: add Mates, or accept every Draft it names. */
export type HeadingPress =
  | { readonly act: "addMates"; readonly label: string }
  | {
      readonly act: "acceptAll";
      readonly label: string;
      readonly accepts: ReadonlyArray<HeadingAccept>;
    };

/** A heading as the reader reads it: its words, their ink, its one quiet press, theirs only. */
export interface BoardHeadingView {
  /** `null`: the heading says itself only as its press. */
  readonly words: string | null;
  readonly tone: "neutral" | "danger";
  readonly press: HeadingPress | null;
  /** The phase stands with this heading though it holds no row. */
  readonly standsEmpty: boolean;
}

/** What the reader may do about the application's Mates (`useAddMateOffer`). */
export interface HeadingOffers {
  readonly addMates: boolean;
}

/** “A”, “A or B”, “A, B or C”. */
const either = (names: ReadonlyArray<string>) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1) ?? ""}`;
/** “A”, “A and B”, “A, B and C”. */
const both = (names: ReadonlyArray<string>) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;

/** A heading's words and press for a reader with `offers` (§3.7). */
export function boardHeadingView(heading: BoardHeading, offers: HeadingOffers): BoardHeadingView {
  switch (heading.h) {
    case "order":
      if (heading.named !== null)
        return {
          words: heading.creditOut
            ? "waits until there is credit again"
            : `${heading.named} takes it next`,
          tone: "neutral",
          press: null,
          standsEmpty: false,
        };
      if (heading.takers.length === 0)
        return {
          words: "Nobody takes these by themselves",
          tone: "neutral",
          press: offers.addMates ? { act: "addMates", label: "Add an automated Mate" } : null,
          standsEmpty: false,
        };
      return {
        words: heading.creditOut
          ? "waits until there is credit again"
          : heading.takers.length > 3
            ? `the ${String(heading.takers.length)} Mates take from the top`
            : `${either(heading.takers)} takes the top one next`,
        tone: "neutral",
        press: null,
        standsEmpty: false,
      };
    case "free":
      return {
        words: [
          "nothing",
          heading.mates.length === 0
            ? null
            : `${both(heading.mates)} ${heading.mates.length === 1 ? "is" : "are"} free`,
          heading.signedOut.length === 0
            ? null
            : `${both(heading.signedOut)} ${heading.signedOut.length === 1 ? "needs" : "need"} sign-in`,
        ]
          .filter((part) => part !== null)
          .join(" · "),
        tone: "neutral",
        press: null,
        standsEmpty: true,
      };
    case "blocked":
      return {
        words: "Can't merge until GitHub is reconnected",
        tone: "danger",
        press: null,
        standsEmpty: false,
      };
    // Each row says it waits on the reader, and Needs you counts them: the heading is its press.
    case "allOnYou":
      return {
        words: null,
        tone: "neutral",
        press: {
          act: "acceptAll",
          label: `Accept all ${String(heading.accepts.length)}…`,
          accepts: heading.accepts,
        },
        standsEmpty: false,
      };
  }
}
