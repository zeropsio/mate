/**
 * `dev.work`: what each Mate of an application works on in Dev, as one answer the Overview's Dev
 * row and a Mate's Work read: every open Draft once, under its own Mate, with where its work card
 * stands it and the pool address it runs on, or that it runs on none; each Mate's Previews with
 * their part and what they run; and what every Draft of the list shares, said once in its head.
 *
 * Two stages, because the addresses are composed outside the store (`appAddresses` over each
 * Mate's routes, leases and copies): the projection (`devWork`) reads HQ's Mates, open Drafts and
 * started tasks and whether the reader reads each Mate's project; `devWorkOf` joins the application's addresses
 * to them. No surface words a Draft's standing, host or the list's shared line itself.
 *
 * @module data/projections/work/devWork
 */
import { PHASE_WORDS, PLACE_WORDS } from "../../../zerops/phaseWords.ts";
import type { AppAddress } from "../../../zerops/placeAddresses.ts";
import { GITHUB_DISCONNECTED } from "../../../zerops/standingTable.ts";
import type { WorkStanding } from "../../../zerops/work/workCard.ts";
import type { MateRowFacts } from "../mate/index.ts";

/** A state as a row says it (`StatusMark`): its word, its tone, whether work on it is under way. */
export interface DevState {
  readonly word: string;
  readonly tone: "success" | "info" | "danger" | "warning" | "neutral";
  readonly moving: boolean;
}

/** The Mate whose work a row is: its project, its name and its face. */
export interface DevWorkMate {
  readonly projectId: string;
  readonly name: string;
  readonly face: MateRowFacts["face"];
}

/**
 * Where a Draft runs: its first open pool address; `none` once the addresses are read, the reader
 * reads its Mate's project and none of its Mate's addresses is still being asked; else `unknown`.
 */
export type DevHost =
  | { readonly kind: "open"; readonly host: string; readonly url: string }
  | { readonly kind: "none" }
  | { readonly kind: "unknown" };

export interface DevDraft {
  readonly key: string;
  readonly mate: DevWorkMate;
  readonly number: number;
  readonly title: string;
  /** Where its work card stands it; none where HQ has not stood it. */
  readonly state: DevState | undefined;
  readonly host: DevHost;
}

/**
 * A task its Mate started that HQ holds as its open Work with no Draft yet: a row of its app bar's
 * work list and of its menu row's count (`mate.open`), so its page lists it too.
 */
export interface DevStarted {
  readonly key: string;
  readonly mate: DevWorkMate;
  readonly title: string;
}

export interface DevPreview {
  readonly key: string;
  readonly mate: DevWorkMate;
  /** The part of a many-part application it previews. */
  readonly part: string | undefined;
  /** What it runs, past its phase word; none where its address says nothing more. */
  readonly runs: string | undefined;
  readonly host: string;
  readonly url: string;
}

export interface DevWorkRead {
  /** `N Mates · M Drafts open`; the Drafts' count only once HQ's Drafts are read. */
  readonly line: string;
  /** Every open Draft once, in the Mates' order, then HQ's. */
  readonly drafts: ReadonlyArray<DevDraft>;
  /** Every started task with no Draft yet, in the Mates' order. */
  readonly started: ReadonlyArray<DevStarted>;
  /**
   * Present while HQ's Drafts or started tasks are unread: `drafts` and `started` are then empty
   * for want of an answer, not of work.
   */
  readonly draftsUnread?: true;
  readonly previews: ReadonlyArray<DevPreview>;
  /** What every Draft shares, said once in the list's head and left out of the rows. */
  readonly together: {
    /** The standing every Draft of several shares, in its list words. */
    readonly state: DevState | undefined;
    /** Every Draft of several is known to run on no address. */
    readonly noAddress: boolean;
  };
}

const UNREAD_DRAFTS = { draftsUnread: true } as const;

/** The store's half (`devWork`): HQ's Mates in their order, and its open Drafts once read. */
export interface DevWorkFacts {
  readonly mates: ReadonlyArray<DevWorkMate & { readonly readable: boolean }>;
  /** Unread (undefined) until HQ's detail lists the application's open changes. */
  readonly drafts:
    | ReadonlyArray<{
        readonly mateProjectId: string;
        readonly number: number;
        readonly title: string;
        readonly standing: WorkStanding | undefined;
      }>
    | undefined;
  /**
   * Each Mate's started tasks with no Draft yet: the task keys of the open Work HQ holds for it In
   * progress and In review (`mate.open`), titled by HQ's Work rows. Unread (undefined) until HQ has
   * answered for every Mate and listed the application's Work.
   */
  readonly started:
    | ReadonlyArray<{
        readonly mateProjectId: string;
        readonly key: string;
        readonly title: string;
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
  draftNotRunning: "Not running on an address now",
  noneOnAddress: "none on an address now",
  tryIt: "Try it",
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

/** A standing every Draft shares, as a list's head says it once. */
function togetherWord(word: string) {
  if (word.endsWith(GITHUB_DISCONNECTED)) return `none can merge: ${GITHUB_DISCONNECTED}`;
  return `all ${word.charAt(0).toLowerCase()}${word.slice(1)}`;
}

const counted = (count: number, one: string) => `${String(count)} ${one}${count === 1 ? "" : "s"}`;

const sameChange = (address: AppAddress, number: number) => address.change?.number === number;

/** What a Preview runs, past the phase word, its place's word, its number and "temporary". */
function previewRuns(address: AppAddress) {
  const number = address.change?.number;
  const badge = number === undefined ? undefined : `#${String(number)}`;
  const runs = address.line
    .filter(
      (word, index) =>
        !(index === 0 && (word === PHASE_WORDS.draft || word === PHASE_WORDS.preview)) &&
        word !== PLACE_WORDS.preview &&
        word !== badge &&
        word !== "temporary",
    )
    .join(" · ");
  return runs === "" ? undefined : runs;
}

/**
 * Dev's work: each Mate's open Drafts as HQ lists them, each with its first open pool address of
 * its own change (an address routed but not answering is never offered), then its started tasks
 * with no Draft yet, then each Mate's open Previews; the line; what every Draft of several shares. Unread while HQ's Mates are. With
 * `onlyMate` (a Mate's project) it is that one Mate's work alone, as its page lists it.
 */
export function devWorkOf(
  facts: DevWorkFacts | undefined,
  addresses: DevAddresses,
  onlyMate?: string,
): DevWorkRead | undefined {
  if (facts === undefined) return undefined;
  const drafts: Array<DevDraft> = [];
  const started: Array<DevStarted> = [];
  const previews: Array<DevPreview> = [];
  const listed =
    onlyMate === undefined
      ? facts.mates
      : facts.mates.filter(({ projectId }) => projectId === onlyMate);
  for (const { readable, ...mate } of listed) {
    const own = addresses.list.filter((address) => address.mate?.projectId === mate.projectId);
    const asked = own.some(({ state, answers }) => state === "live" && answers === "unknown");
    const absentKnown = addresses.read === "ready" && readable && !asked;
    for (const draft of facts.drafts ?? []) {
      if (draft.mateProjectId !== mate.projectId) continue;
      const open = own.find(
        (address) => address.place === "draft" && address.open && sameChange(address, draft.number),
      );
      drafts.push({
        key: `#${String(draft.number)}`,
        mate,
        number: draft.number,
        title: draft.title,
        state: stateOf(draft.standing),
        host:
          open !== undefined
            ? { kind: "open", host: open.host, url: open.url }
            : absentKnown
              ? { kind: "none" }
              : { kind: "unknown" },
      });
    }
    for (const task of facts.started ?? []) {
      if (task.mateProjectId === mate.projectId)
        started.push({ key: task.key, mate, title: task.title });
    }
    for (const address of own) {
      if (address.place !== "preview" || !address.open) continue;
      previews.push({
        key: address.key,
        mate,
        part: address.part,
        runs: previewRuns(address),
        host: address.host,
        url: address.url,
      });
    }
  }
  const mates = listed.length;
  const line =
    mates === 0
      ? DEV_WORK_WORDS.noMates
      : [
          counted(mates, "Mate"),
          facts.drafts === undefined
            ? undefined
            : drafts.length === 0
              ? DEV_WORK_WORDS.noDraft
              : `${counted(drafts.length, PLACE_WORDS.draft)} open`,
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
    drafts,
    started,
    ...(facts.drafts !== undefined && facts.started !== undefined ? {} : UNREAD_DRAFTS),
    previews,
    together: {
      state: shared === undefined ? undefined : { ...shared, word: togetherWord(shared.word) },
      noAddress: several && drafts.every(({ host }) => host.kind === "none"),
    },
  };
}
