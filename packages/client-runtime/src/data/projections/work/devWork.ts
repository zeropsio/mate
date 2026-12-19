/**
 * `dev.work`: what the Mates of an application work on in Dev, as one line the Overview's Dev row
 * reads: how many Mates and open Drafts, then what every Draft shares (where their work cards stand
 * them, or that none runs on an address), said once.
 *
 * Two stages, because the addresses are composed outside the store (`appAddresses` over each
 * Mate's routes, leases and copies): the projection (`devWork`) reads HQ's Mates, open Drafts and
 * whether the reader reads each Mate's project; `devWorkOf` joins the application's addresses to
 * them. No surface words the line or what the Drafts share itself.
 *
 * @module data/projections/work/devWork
 */
import { countWords } from "@t3tools/shared/listWords";
import { PLACE_WORDS } from "../../../zerops/phaseWords.ts";
import type { AppAddress } from "../../../zerops/placeAddresses.ts";
import { GITHUB_DISCONNECTED } from "../../../zerops/standingTable.ts";
import type { WorkStanding } from "../../../zerops/work/workCard.ts";
import type { MateRowFacts } from "../mate/index.ts";
import type { DraftMark } from "./index.ts";

/** A state as a row says it (`StatusMark`): its word, its tone, whether work on it is under way. */
export interface DevState {
  readonly word: string;
  readonly tone: "success" | "info" | "danger" | "warning" | "neutral";
  readonly moving: boolean;
}

/**
 * An open Draft as Dev's line weighs it: where its work card stands it, and whether it is known to
 * run on no address (no open pool address of its own change, once the addresses are read, the
 * reader reads its Mate's project and none of its Mate's addresses is still being asked).
 */
interface DevDraft {
  readonly state: DevState | undefined;
  readonly noAddress: boolean;
}

export interface DevWorkRead {
  /** `N Mates · M Drafts open`; the Drafts' count only once HQ's Drafts are read. */
  readonly line: string;
  /** What every Draft shares, said once in the list's head and left out of the rows. */
  readonly together: {
    /** The standing every Draft of several shares, in its list words. */
    readonly state: DevState | undefined;
    /** Every Draft of several is known to run on no address. */
    readonly noAddress: boolean;
  };
}

/** The store's half (`devWork`): HQ's Mates in their order, and its open Drafts once read. */
export interface DevWorkFacts {
  /** HQ's Mates of the application, each by its project, and whether the reader reads it. */
  readonly mates: ReadonlyArray<{ readonly projectId: string; readonly readable: boolean }>;
  /** Unread (undefined) until HQ's detail lists the application's open changes. */
  readonly drafts:
    | ReadonlyArray<{
        readonly mateProjectId: string;
        readonly number: number;
        readonly standing: WorkStanding | undefined;
      }>
    | undefined;
}

/** The application's addresses (`appAddresses`) and whether they are read. */
export interface DevAddresses {
  readonly read: "reading" | "ready" | "unavailable";
  readonly list: ReadonlyArray<AppAddress>;
}

export interface DevWorkKey {
  readonly orgId: string;
  readonly groupId: string;
}

/** The words Dev's work says beyond a Draft's own. */
export const DEV_WORK_WORDS = {
  noMates: "No Mates yet",
  noDraft: `No ${PLACE_WORDS.draft} open`,
  noneOnAddress: "none on an address now",
} as const;

const TONE: Readonly<Record<WorkStanding["tone"], DevState["tone"]>> = {
  busy: "info",
  attention: "warning",
  ok: "success",
  failed: "danger",
};

const stateOf = (standing: WorkStanding | undefined): DevState | undefined =>
  standing === undefined
    ? undefined
    : { word: standing.word, tone: TONE[standing.tone], moving: standing.pulse };

/**
 * A Draft's standing in the word its card wears (`DraftMark.word`): "Waits for <Mate>" where no
 * turn of its Mate is at work on it, never HQ's step word for a Draft nobody builds; breathing only
 * while its Mate is at work on it. HQ's step stands where the card says it with a press alone.
 */
export function draftStandingOf(
  standing: WorkStanding | undefined,
  mark: Pick<DraftMark, "word" | "tone" | "atWork"> | undefined,
): WorkStanding | undefined {
  if (standing === undefined || mark?.word === undefined) return standing;
  return { ...standing, word: mark.word, tone: mark.tone, pulse: mark.atWork === true };
}

/** A standing every Draft shares, as a list's head says it once. */
function togetherWord(word: string) {
  if (word.endsWith(GITHUB_DISCONNECTED)) return `none can merge: ${GITHUB_DISCONNECTED}`;
  return `all ${word.charAt(0).toLowerCase()}${word.slice(1)}`;
}

const sameChange = (address: AppAddress, number: number) => address.change?.number === number;

/**
 * Dev's work: its line, from each Mate's open Drafts as HQ lists them, and what every Draft of
 * several shares, each weighed with its first open pool address of its own change (an address
 * routed but not answering is never offered). Unread while HQ's Mates are.
 */
export function devWorkOf(
  facts: DevWorkFacts | undefined,
  addresses: DevAddresses,
): DevWorkRead | undefined {
  if (facts === undefined) return undefined;
  const drafts: Array<DevDraft> = [];
  for (const { readable, projectId } of facts.mates) {
    const own = addresses.list.filter((address) => address.mate?.projectId === projectId);
    const asked = own.some(({ state, answers }) => state === "live" && answers === "unknown");
    const absentKnown = addresses.read === "ready" && readable && !asked;
    for (const draft of facts.drafts ?? []) {
      if (draft.mateProjectId !== projectId) continue;
      const open = own.find(
        (address) => address.place === "draft" && address.open && sameChange(address, draft.number),
      );
      drafts.push({ state: stateOf(draft.standing), noAddress: open === undefined && absentKnown });
    }
  }
  const mates = facts.mates.length;
  const line =
    mates === 0
      ? DEV_WORK_WORDS.noMates
      : [
          countWords(mates, "Mate"),
          facts.drafts === undefined
            ? undefined
            : drafts.length === 0
              ? DEV_WORK_WORDS.noDraft
              : `${countWords(drafts.length, PLACE_WORDS.draft)} open`,
        ]
          .filter((part) => part !== undefined)
          .join(" · ");
  const [first] = drafts;
  const several = first !== undefined && drafts.length > 1;
  const shared =
    several &&
    first.state !== undefined &&
    drafts.every(({ state }) => state?.word === first.state?.word)
      ? first.state
      : undefined;
  return {
    line,
    together: {
      state: shared === undefined ? undefined : { ...shared, word: togetherWord(shared.word) },
      noAddress: several && drafts.every(({ noAddress }) => noAddress),
    },
  };
}
