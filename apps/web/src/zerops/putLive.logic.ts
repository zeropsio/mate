/**
 * *Put live*: the one step from a Mate's first result to an app people can open. Two doors
 * offer it, production's row on the overview card and on the project page, each from one slot at
 * the row's end (`productionSlotOf`); its sheet is the release sheet's steps from ready to live
 * (`putLiveSheetOf`), with one other answer, that production already runs elsewhere. HQ makes
 * production and releases to it as its `put_live` operation, which every device reads alike.
 *
 * Pure: what each door's slot holds, what the sheet says and offers, and where HQ's run stands.
 */
import type { ReadTierFacts } from "@t3tools/shared/hqRecipe";
import { hqOperationOf, operationFailureWords } from "@t3tools/client-runtime/data";
import type { OnlineLine } from "./productionPlan.logic";
import type { PlaceAddresses } from "@t3tools/client-runtime/data/projections/place";
import type { RepositoryPressRead } from "@t3tools/client-runtime/data/projections/project";
import { problemSaid, type HqOperation } from "@t3tools/client-runtime/zerops/hq";
import type { GroupFlowProduction, ProductionOffer } from "@t3tools/client-runtime/zerops";
import type { RolloutStep } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { PROCESS_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { WaitingWords } from "@t3tools/client-runtime/data";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import type { HqOperationFailure } from "@t3tools/shared/hqOperationFailure";
import type { HqReleaseNext } from "@t3tools/shared/hqStream";
import { releaseAct } from "@t3tools/client-runtime/zerops/appOffers";
import type { ProcessPerson } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { PlanService, ServiceLimits } from "./productionPlan.logic";
import {
  recipeTierRunning,
  type ZeropsCorePackage,
  serviceKindWords,
} from "@t3tools/client-runtime/zerops";

/** Why a setup waits while another environment of the application is being set up. */
export const PUT_LIVE_AFTER_CREATION = "Production is already being created.";
// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

/**
 * Where an application's *Put live* stands for the person reading: HQ's word of its next release
 * (`next`, `first_*`) decides it on every device, and its `put_live` operation only fills in what
 * that word leaves out. Nothing of it runs or is remembered in a tab.
 *
 * - `none` — no first release stands in HQ's word; `unread` while HQ has not said it.
 * - `going` — HQ makes production, or, `releasing`, releases to it; started at `startedAt` by `by`.
 * - `review` — its release waits for a person's review: `may` where the reader decides it.
 * - `waiting` — it waits for its maker: their Continue (`id`) carries it on.
 * - `failed` — it stopped; Put live is offered again where HQ offers it.
 */
export type PutLiveStanding =
  | {
      readonly kind: "none";
      readonly unread?: true;
    }
  | {
      readonly kind: "going";
      readonly id: string | undefined;
      readonly releasing: boolean;
      readonly startedAt: number | undefined;
      /** Its maker's Zerops user id. */
      readonly by: string | undefined;
    }
  | {
      readonly kind: "review";
      readonly may: boolean;
      /** Whose turn it is, in HQ's words. */
      readonly label: string;
      /** What is decided, or who may decide it, in HQ's words. */
      readonly line: string;
    }
  | {
      readonly kind: "waiting";
      readonly id: string;
      readonly yours: boolean;
      /** Its maker's Zerops user id: whose Continue it waits for. */
      readonly by: string | undefined;
      readonly press: WaitingWords["press"];
      readonly line: string;
      /** HQ offers the person reading its End. */
      readonly endable?: true;
    }
  | {
      readonly kind: "failed";
      /** HQ's operation, by the id its start named. */
      readonly id?: string | undefined;
      /** Why it stopped, in HQ's words. */
      readonly line: string;
      /** HQ's failure, where its operation is read. */
      readonly failure?: HqOperationFailure | undefined;
      readonly unplacedProjectId?: string;
    };

const NOT_PUT_LIVE: PutLiveStanding = { kind: "none" };

/** HQ's phases of a `put_live` past production's own: the release. */
const RELEASING_PHASES: ReadonlySet<string> = new Set(["release_requested"]);

const instantOf = (at: string | null | undefined): number | undefined => {
  const ms = at == null ? Number.NaN : Date.parse(at);
  return Number.isNaN(ms) ? undefined : ms;
};

/** How the application's first release stands, for the person HQ read it for (`PutLiveStanding`). */
export function putLiveStandingOf(facts: {
  readonly next: HqReleaseNext | null | undefined;
  /** The newest operation that makes production, as HQ's navigation shows it. */
  readonly operation: HqOperation | undefined;
}): PutLiveStanding {
  const { next } = facts;
  if (next == null) return { kind: "none", unread: true };
  const operation = facts.operation?.id === next.operationId ? facts.operation : undefined;
  switch (next.word) {
    case "first_making":
      return {
        kind: "going",
        id: next.operationId,
        releasing:
          next.inFlight !== null ||
          (operation !== undefined && RELEASING_PHASES.has(operation.phase)),
        startedAt: instantOf(next.since),
        by: next.by,
      };
    case "first_review":
      return {
        kind: "review",
        may: releaseAct(next, "review_release").allowed,
        label: next.label,
        line: next.line,
      };
    case "first_stopped": {
      if (next.operationId === undefined) return NOT_PUT_LIVE;
      const held = operation === undefined ? undefined : hqOperationOf(operation, operation.kind);
      const waiting = held?.kind === "waiting" ? held : undefined;
      return {
        kind: "waiting",
        id: next.operationId,
        yours: releaseAct(next, "continue").allowed,
        by: next.by,
        press: waiting?.press ?? "Continue",
        line: next.line,
        ...(waiting?.endable === true ? { endable: true as const } : {}),
      };
    }
    case "first_failed":
      return {
        kind: "failed",
        line: next.line,
        id: next.operationId,
        failure: operation?.failure,
        ...(operation?.unplacedProjectId === undefined
          ? {}
          : { unplacedProjectId: operation.unplacedProjectId }),
      };
    default:
      return NOT_PUT_LIVE;
  }
}

/** HQ's words of an application whose first release may be put live, or says why not. */
const FIRST_OFFERED: ReadonlySet<string> = new Set(["first_ready", "first_waits"]);
/** HQ's words of a release it could not read: nothing is offered on them. */
const UNTOLD_WORDS: ReadonlySet<string> = new Set(["reading", "unreadable", "outside", "unknown"]);

/**
 * What the doors offer of the first release: production's offer, held until HQ's word of the
 * release is read and refused in that word's sentence where it is not the reader's to press.
 */
export function firstOfferOf(
  offer: ProductionOffer,
  next: HqReleaseNext | null | undefined,
): ProductionOffer {
  if (offer.kind !== "offered") return offer;
  if (next == null || UNTOLD_WORDS.has(next.word)) return { kind: "none" };
  if (!FIRST_OFFERED.has(next.word)) return offer;
  const act = releaseAct(next, "put_live");
  return act.allowed ? offer : { kind: "refused", reason: act.reason };
}

/**
 * What a run puts live, as its window lists it. HQ's offer is what a press would release now, so
 * from the press until HQ records the release it is no word on this run: a change merged meanwhile
 * is not in it. What was pressed stands on the device that pressed; another says nothing yet.
 */
export function putLiveChanges<Changes>(facts: {
  readonly standing: PutLiveStanding;
  /** Its start is on its way, or taken and not shown yet. */
  readonly starting: boolean;
  /** HQ holds the run's release. */
  readonly recorded: boolean;
  readonly offered: Changes | undefined;
  /** What the press here named, and the operation it started. */
  readonly pressed: { readonly id: string; readonly changes: Changes | undefined } | undefined;
}): Changes | undefined {
  const { standing, pressed } = facts;
  if (facts.recorded) return facts.offered;
  if (facts.starting) return pressed?.changes;
  if (standing.kind !== "going" && standing.kind !== "waiting") return facts.offered;
  return pressedRuns(standing, pressed) ? pressed.changes : undefined;
}

/** Whether the run HQ shows is the one pressed here, and no other: another names its own. */
export function pressedRuns<Pressed extends { readonly id: string }>(
  standing: PutLiveStanding,
  pressed: Pressed | undefined,
): pressed is Pressed {
  return (
    pressed !== undefined &&
    (standing.kind === "going" || standing.kind === "waiting") &&
    standing.id === pressed.id
  );
}

/**
 * How far a run is, as its row's meter counts it: the press and every step before production
 * answers (setting production up, then its release's build, deploy and check), how many are done.
 */
function putLiveMeter(
  standing: { readonly releasing: boolean },
  steps: ReadonlyArray<RolloutStep> | undefined,
): { readonly done: number; readonly total: number } {
  const own = (steps ?? []).filter((step) => step.name !== "live");
  const released = own.filter((step) => step.state === "done").length;
  return { done: 1 + (standing.releasing ? 1 + released : 0), total: 2 + Math.max(3, own.length) };
}

// ---------------------------------------------------------------------------
// The doors
// ---------------------------------------------------------------------------

/**
 * What production's row holds in its one slot, on the overview card and the project page alike:
 *
 * - `offer` — *Put live*, which opens the sheet; grey with its reason while something passing holds
 *   it (`held`);
 * - `who-can` — who may put it live, where HQ refuses the reader, in its verdict's words (`reason`),
 *   and where they stand with asking for it (`ask`, `releaseAskOf`);
 * - `nothing-yet` — nothing is merged to put live yet, in HQ's verdict's words (`reason`);
 * - `run` — the run's step, its meter and its clock; the row opens the sheet;
 * - `review` — its release waits for a review: one press to it for whoever HQ lets decide it, and
 *   whose turn it is and why (`label`, `line`) for anyone else;
 * - `waiting` — it waits for its maker, whose press is Continue; anyone else reads whose it is;
 * - `again` — it stopped: *Put live again*, where the reader may, opens the sheet at the step
 *   that stopped; else who can, where HQ refuses the reader, and the row opens the sheet;
 * - `place` — production's own line says the rest: live with its address, outside Mate (taken
 *   back into Mate from its *Change*, never put live beside it), made with nothing deployed, or not
 *   read yet; no offer stands in it.
 */
export type ProductionSlot =
  | {
      readonly kind: "offer";
      /** What holds the press now: it stands grey, this beside it. */
      readonly held?: string | undefined;
      /** Why the last press was not taken, beside the press offered again. */
      readonly refused?: string | undefined;
    }
  | {
      readonly kind: "who-can";
      readonly reason: string;
      readonly ask?: "asked" | "may" | undefined;
    }
  | { readonly kind: "nothing-yet"; readonly reason: string }
  | {
      readonly kind: "run";
      /** Setting production up, or releasing to it. */
      readonly step: "setting-up" | "releasing";
      readonly meter: { readonly done: number; readonly total: number };
      readonly since: number | undefined;
    }
  | {
      readonly kind: "review";
      readonly may: boolean;
      readonly label: string;
      readonly line: string;
    }
  | {
      readonly kind: "waiting";
      readonly press: string | undefined;
      /** Whose Continue it waits for, where the reader is not its maker and their name is known. */
      readonly maker?: string | undefined;
    }
  | {
      readonly kind: "again";
      readonly may: boolean;
      /** What holds the press now, where the reader may: it stands grey, this beside it. */
      readonly held?: string | undefined;
      /** Why the last press was not taken, beside the press offered again. */
      readonly refused?: string | undefined;
      /** Who can put it live again, in HQ's words, where its verdict refuses the reader. */
      readonly reason?: string | undefined;
    }
  | { readonly kind: "place" }
  /** HQ is removing Production (`production_removal`): the row says so in place of its line. */
  | { readonly kind: "removing" }
  /** HQ is deleting the project and no Production stands: the row says that, with no press. */
  | { readonly kind: "deleting" }
  /** It stands where the reader does not reach it: in another organization now, or without access. */
  | { readonly kind: "hidden"; readonly moved: boolean };

/**
 * Where a door to the next release goes (the menu's release mark, *Next release*): Put live while
 * the application's first release is still to be made and is not at a review the reader decides,
 * as the doors' words say ("waits for its first production"); else the release's sheet.
 */
export function nextReleaseDoor(release: {
  readonly firstProduction: boolean;
  readonly next?: HqReleaseNext | undefined;
}): "put-live" | "release" {
  if (release.firstProduction) return "put-live";
  const { next } = release;
  return next?.word.startsWith("first_") === true && !releaseAct(next, "review_release").allowed
    ? "put-live"
    : "release";
}

/** The slot's words, the same on both doors. */
export const PRODUCTION_SLOT_WORDS = {
  notLive: "Not live yet",
  /** The confirm's press: the first release, its own step since it creates Production (Put live). */
  putLive: "Put live",
  /** The row's press, which opens the confirm (`PutLiveConfirm`). */
  putLiveOpen: "Put live…",
  /** Whoever can't put it live asks for it: both open the release's card, where the ask stands. */
  askOpen: "Ask to put it live…",
  asked: "You asked to put it live",
  takeBackOpen: "Take back…",
  /**
   * The one thing to do where nothing is merged yet, beside "Not live yet": what putting it live
   * creates is said beside its press, once there is something to put live (Karel 12-21 17:41).
   */
  mergeFirst: "Merge a change first",
  /** The row's press after a stop: the window at what stopped it. */
  againOpen: "Put live again…",
  /** The run's one word on the row, from the press until its first release is live (F2). */
  settingUp: "Production being created",
  /** The same where the row already names Production. */
  settingUpNamed: "Being created",
  releasing: "Releasing",
  /** While HQ removes it, from its page's Remove on, on every device. */
  removing: "Production being removed",
  removingNamed: "Being removed",
  review: "Waits for your review",
  reviewPress: "Review release",
  onHold: "On hold",
  failed: "Didn't go live",
  again: "Put live again",
} as const;

/** Production's release as the application's flow says it, for its slot (`productionSlotOf`). */
export interface ProductionRelease {
  /** A release is on its way to it: HQ's release in flight, whatever its services read meanwhile. */
  readonly onItsWay: boolean;
  /** Its last release or deploy ended without landing. */
  readonly failed: boolean;
  /**
   * The release on its way is its first: the flow knows production serves nothing yet. Production
   * is still being created then, whatever HQ's ended Put live reads.
   */
  readonly first: boolean;
  /** When it began, in milliseconds, as HQ says it. */
  readonly since: number | undefined;
}

/** Its first release is on its way, however it was let go: production is still being created. */
export const firstOnItsWay = (
  production: ProductionRelease | undefined,
): production is ProductionRelease =>
  production?.onItsWay === true && production.first && !production.failed;

/**
 * Production's release from its flow (`groupFlow`'s production) and HQ's navigation of its release
 * (`projectRelease`: the tag in flight, the last one that failed),
 * never from the platform's state of its services, which a first release's services being created,
 * a cold load or a failed read leaves unknown or absent.
 */
export function productionReleaseOf(input: {
  readonly production: GroupFlowProduction;
  readonly inFlight: string | null | undefined;
  readonly failed: string | null | undefined;
  /** When what HQ says of the release now began. */
  readonly since: string | null | undefined;
  /** HQ says this release is the first Production takes (`HqReleaseNext.first`). */
  readonly first: true | undefined;
}): ProductionRelease {
  const { production } = input;
  return {
    onItsWay: production.kind === "releasing" || input.inFlight != null,
    failed: production.kind === "deploy-failed" || input.failed != null,
    since: instantOf(input.since),
    first:
      input.first === true &&
      (production.kind === "releasing" || production.kind === "deploying") &&
      production.stop.state !== "checking" &&
      production.stop.served === undefined,
  };
}

/**
 * Which of production's rows a door draws: production's own line, where one stands (placed, or
 * outside Mate), and the slot's row. Its own line alone where the slot holds nothing else; both
 * where a run stopped after production was placed, so the sheet's "carry on from its row" is true
 * on every door; else the slot's row alone.
 */
export function productionRowsOf(
  slot: ProductionSlot,
  /** Production's own line stands. */
  own: boolean,
): { readonly own: boolean; readonly slot: boolean } {
  if (!own) return { own: false, slot: true };
  if (slot.kind === "place") return { own: true, slot: false };
  return { own: slot.kind === "again", slot: true };
}

/** The row holds the reader's press to the release's review, which the card then offers nowhere else. */
export const slotHoldsReview = (slot: ProductionSlot): boolean =>
  slot.kind === "review" && slot.may;

/**
 * The one rule for production's slot (`ProductionSlot`), read by both doors: its removal first; then
 * its first release on its way, the run until it is live however it was let go; then where HQ says
 * the first release stands; then what HQ offers the reader; else production's own line.
 */
export function productionSlotOf(input: {
  readonly standing: PutLiveStanding;
  readonly offer: ProductionOffer;
  /** Where the reader stands with asking for the first release (`releaseAskOf`). */
  readonly ask?: "asked" | "may" | undefined;
  /** Production's release steps in production, while the run releases to it. */
  readonly steps?: ReadonlyArray<RolloutStep> | undefined;
  /** Production's release as its flow says it (`productionReleaseOf`). */
  readonly production?: ProductionRelease | undefined;
  /** Production is said to run outside Mate: its own line stands, with no Put live. */
  readonly outside?: boolean | undefined;
  /** The production the reader does not reach, as HQ names it (`hiddenEnvironments`). */
  readonly hidden?: { readonly elsewhere?: true | undefined } | undefined;
  /** People's names by Zerops user id, as the member list calls them. */
  readonly nameOf: (userId: string) => string | undefined;
  /** HQ removes Production now (its environment's `production_removal` under way). */
  readonly removing?: boolean | undefined;
  /** HQ is deleting the project and Production is gone, or never was. */
  readonly deleting?: boolean | undefined;
}): ProductionSlot {
  const { standing } = input;
  if (input.removing === true) return { kind: "removing" };
  if (input.deleting === true) return { kind: "deleting" };
  switch (standing.kind) {
    case "going":
      return {
        kind: "run",
        step: standing.releasing ? "releasing" : "setting-up",
        meter: putLiveMeter(standing, input.steps),
        since: standing.startedAt,
      };
    case "review":
      return {
        kind: "review",
        may: standing.may,
        label: standing.label,
        line: standing.line,
      };
    case "waiting":
      return standing.yours
        ? { kind: "waiting", press: standing.press }
        : {
            kind: "waiting",
            press: undefined,
            maker: standing.by === undefined ? undefined : input.nameOf(standing.by),
          };
    case "failed":
      return input.offer.kind === "offered" || input.offer.kind === "held"
        ? {
            kind: "again",
            may: true,
            ...(input.offer.kind === "held"
              ? { held: input.offer.reason }
              : input.offer.kind === "offered" && input.offer.refused !== undefined
                ? { refused: input.offer.refused }
                : {}),
          }
        : {
            kind: "again",
            may: false,
            ...(input.offer.kind === "refused" ? { reason: input.offer.reason } : {}),
          };
    case "none":
      if (input.hidden !== undefined)
        return { kind: "hidden", moved: input.hidden.elsewhere === true };
      // Its first release on its way is still the run: production is being created until it is
      // live, on the same line with its meter and clock (Karel, 12-20 10:55: nothing swaps in).
      if (firstOnItsWay(input.production))
        return {
          kind: "run",
          step: "releasing",
          meter: putLiveMeter({ releasing: true }, input.steps),
          since: input.production.since,
        };
      // A production outside Mate is its own line: it runs there, and its *Change* takes it back.
      if (input.outside === true) return { kind: "place" };
      switch (input.offer.kind) {
        case "offered":
          return {
            kind: "offer",
            ...(input.offer.refused === undefined ? {} : { refused: input.offer.refused }),
          };
        case "held":
          return { kind: "offer", held: input.offer.reason };
        case "refused":
          return {
            kind: "who-can",
            reason: input.offer.reason,
            ...(input.ask === undefined ? {} : { ask: input.ask }),
          };
        case "nothing-yet":
          return { kind: "nothing-yet", reason: input.offer.reason };
        case "none":
          return { kind: "place" };
      }
  }
}

// ---------------------------------------------------------------------------
// The sheet
// ---------------------------------------------------------------------------

/**
 * Where the sheet stands, from ready to live: its steps stay the same rows throughout, so nothing
 * moves; only their marks and the press's slot change.
 */
type PutLiveAt = "ready" | "running" | "review" | "waiting" | "failed" | "live";

export interface PutLiveSheetView {
  readonly lost?: string | undefined;
  readonly at: PutLiveAt;
  readonly title: string;
  /**
   * The press on the reader's step: Put live, or again; the review; the maker's Continue.
   * `held` while it waits (who it is for not answered, or `hold`). None where nothing is theirs.
   */
  readonly press:
    | {
        /**
         * `ask-to-fix`: the reader's Mate is asked to fix what HQ's review of the first release
         * found; `check-again`: HQ is asked that review again, after its request moved or after
         * whoever HQ names acted on what it found.
         */
        readonly act: "put-live" | "review" | "continue" | "ask-to-fix" | "check-again";
        readonly label: string;
        readonly held: boolean;
      }
    | undefined;
  /** Why the press waits, beyond who it is for, said once under the steps. */
  readonly hold: string | undefined;
  /** `hold` is a read still on its way: the press turns while it is held, and no line says it. */
  readonly reading: boolean;
  /** *Already live elsewhere…* stands beside the press: the sheet's one other answer. */
  readonly elsewhere: boolean;
  /** Who it is for may still be answered; once pressed, the answer stands as a fact. */
  readonly shapeOpen: boolean;
  /** Its first release reached Live: what it took went out (`releaseReached`). */
  readonly wentOut: boolean;
}

/** Zerops begins opening an app's address seconds after its first deploy (seen: up to 14 s). */
const ADDRESS_FOLLOWS_MS = 30_000;

/** No address yet, and one may come: a web port waits for it, or its first deploy is not on record. */
export const mayStillOpen = (
  address: Pick<PlaceAddresses, "addresses" | "webTargets" | "nothingDeployed">,
): boolean =>
  address.addresses.length === 0 && (address.webTargets.length > 0 || address.nothingDeployed);

/**
 * Production went live and its address is still on its way: Zerops opens it now, it is still read,
 * or it went live a moment ago (`liveAt`, wall ms) with a web port, or with Zerops' own record of it
 * still before the deploy HQ saw run, and nothing says yet that its address is being opened. Bounded:
 * an app whose setup opens none is not waited for.
 */
export function putLiveAddressFollows(
  address: Pick<
    PlaceAddresses,
    "state" | "opening" | "addresses" | "webTargets" | "nothingDeployed"
  >,
  liveAt: number | undefined,
  nowMs: number,
): boolean {
  return (
    address.opening === true ||
    address.state === "reading" ||
    (mayStillOpen(address) && liveAt !== undefined && nowMs - liveAt < ADDRESS_FOLLOWS_MS)
  );
}

/**
 * HQ's review of the first release before anything is set up (S18a with no production): `checking`
 * while HQ reads it, or while what it reviews (the candidate, the tag) is still read; `blocked`
 * where its findings stop the release and someone else acts (HQ's next step names who): the press
 * checks again; `blocked-mate` where their fix is the Mate's (`problemSaid`'s `asksMate`); `moved`
 * where what it reviewed moved meanwhile (`candidate_moved`, a start's `group_moved`), whatever
 * else rides along: the press checks again; `refused` where HQ refuses the reader the release
 * itself, in its words (who can put it live: `not_app_merger`); `clear` once it
 * passed, or where HQ could not be reached: its own start reviews it again and refuses before it
 * creates anything.
 */
export type FirstRelease =
  | "checking"
  | "clear"
  | "blocked"
  | "blocked-mate"
  | "moved"
  | { readonly refused: string };

/**
 * HQ's refusals of a review or a start whose request is out of date, not the application's fault:
 * the candidate it named moved, or the recipe's main moved after the review. Checked again.
 */
const MOVED: ReadonlySet<string> = new Set(["candidate_moved", "group_moved"]);

/** A refusal's reason code says what it reviewed moved meanwhile (`MOVED`). */
export const reviewMoved = (code: string | undefined): boolean =>
  code !== undefined && MOVED.has(code);

/**
 * Whether the first release is reviewed now: a sheet that could offer Put live, first or again —
 * no run or a stopped one, no production, HQ offering it, and nothing else holding the press.
 */
export function firstReviewWanted(input: {
  readonly standing: PutLiveStanding;
  readonly placed: boolean;
  readonly offered: boolean;
  readonly hold: string | undefined;
}): boolean {
  return (
    (input.standing.kind === "none" || input.standing.kind === "failed") &&
    !input.placed &&
    input.offered &&
    input.hold === undefined
  );
}

/**
 * Whether everything that could take the window's question back is read: what goes live and what
 * HQ offers, the limits its prices stand on, and, where Put live is offered, HQ's review of the
 * first release. What the review finds stands in the question's place, so it is never read as one.
 */
export function answersRead(input: {
  /** Each service type's limits (`useServiceTypeLimits`). */
  readonly limits: boolean;
  /** The setup files or what goes live are still read. */
  readonly reading: boolean;
  /** HQ said what it offers here. */
  readonly told: boolean;
  readonly offered: boolean;
  readonly wanted: boolean;
  readonly firstRelease: FirstRelease;
}): boolean {
  if (!input.limits || input.reading || !input.told) return false;
  if (!input.offered) return true;
  return input.wanted && (input.firstRelease === "clear" || typeof input.firstRelease === "object");
}

/** A finding HQ's review answers, as `problemSaid` reads it. */
type Finding = Parameters<typeof problemSaid>[0];

/** HQ's review as the sheet reads it: what it answered, and whether it was asked at all. */
type FirstReview =
  | { readonly kind: "pending" }
  | { readonly kind: "ready" }
  | {
      readonly kind: "failed";
      readonly reason: string;
      readonly problems?: ReadonlyArray<Finding> | undefined;
      readonly refused?: true | undefined;
      /** HQ's reason code for that no (`candidate_moved`), where it named one. */
      readonly refusal?: string | undefined;
    };

/**
 * The start's own refusal as the sheet keeps it: HQ's findings on its review, whether what that
 * review read moved meanwhile (`reviewMoved`), and the review it was refused over (its owner).
 */
interface FirstReleaseStart {
  readonly problems: ReadonlyArray<Finding> | undefined;
  readonly moved: boolean;
  readonly over: string | null;
}

/** HQ's review and the start's refusal, as the first release is read from them. */
export interface FirstReleaseInput {
  readonly wanted: boolean;
  /** The review asked now (its owner); `null` where nothing is asked. */
  readonly reviewing: string | null;
  readonly review: FirstReview;
  readonly start: FirstReleaseStart | undefined;
}

/** The start's refusal while it is the newer answer: no review answered since, over another request. */
const standingStart = (input: FirstReleaseInput) =>
  input.start !== undefined && input.start.over === input.reviewing ? input.start : undefined;

/** Whether what was reviewed moved meanwhile, by the start's refusal or the review's: checked again. */
const firstReleaseMoved = (input: FirstReleaseInput) =>
  standingStart(input)?.moved === true ||
  (input.review.kind === "failed" &&
    input.review.refused === true &&
    reviewMoved(input.review.refusal));

/**
 * What HQ found of the first release: the start's own findings while they stand (`standingStart`),
 * else the review's. None where what it read moved: what it found was of a request now gone.
 */
export function firstFindingsOf(input: FirstReleaseInput): ReadonlyArray<Finding> | undefined {
  if (firstReleaseMoved(input)) return undefined;
  const startProblems = standingStart(input)?.problems;
  const { review } = input;
  return (startProblems?.length ?? 0) > 0
    ? startProblems
    : review.kind === "failed" && (review.problems?.length ?? 0) > 0
      ? review.problems
      : undefined;
}

/**
 * Where the first release stands for the sheet (`FirstRelease`). A moved request comes first,
 * whatever it found; then what HQ found (`firstFindingsOf`); a start's refusal stands until a
 * review of another request answers, so the Mate's fix, once merged and reviewed clean, offers
 * Put live again. A review wanted but not asked yet, because what it reviews is still read, is
 * `checking`, never an unchecked Put live.
 */
export function firstReleaseOf(input: FirstReleaseInput): FirstRelease {
  const { review } = input;
  if (firstReleaseMoved(input)) return "moved";
  const findings = firstFindingsOf(input);
  if (findings !== undefined)
    return findings.some((problem) => problemSaid(problem).asksMate) ? "blocked-mate" : "blocked";
  if (review.kind === "failed" && review.refused === true) return { refused: review.reason };
  if (!input.wanted) return "clear";
  if (input.reviewing === null || review.kind === "pending") return "checking";
  return "clear";
}

/**
 * What Put live's press approves: the services HQ's review creates where it answered, else
 * those the setup files name. HQ ends at the release's review where the release creates more.
 */
export function putLiveApproves(
  plan:
    | { readonly operations: ReadonlyArray<{ readonly kind: string; readonly service: string }> }
    | undefined,
  creates: ReadonlyArray<{ readonly hostname: string }> | undefined,
): ReadonlyArray<string> | undefined {
  if (creates === undefined || creates.length === 0) return undefined;
  return plan !== undefined
    ? plan.operations.flatMap((operation) =>
        operation.kind === "create" ? [operation.service] : [],
      )
    : creates.map((service) => service.hostname);
}

const CHECK_AGAIN = "Check again";
const FIRST_RELEASE_CHECKING = "Checking that its first release can go out…";
const FIRST_RELEASE_MOVED = "Something new was merged since. Check it again.";

/** The sheet's titles, by where it stands; a live one names its version. */
const SHEET_TITLE: { readonly [At in Exclude<PutLiveAt, "live">]: string } = {
  ready: "Put live",
  running: "Releasing",
  review: PRODUCTION_SLOT_WORDS.review,
  waiting: PRODUCTION_SLOT_WORDS.onHold,
  failed: PRODUCTION_SLOT_WORDS.failed,
};

/**
 * What the sheet says and offers now, on any device: HQ's run first — under way (or pressed here,
 * before HQ shows it), at its review, waiting for its maker, stopped; with no run, live where HQ
 * holds production, else ready. The press is the reader's only where HQ offers them production
 * (`offered`); it waits for who it is for where the setup files ask it (`shapes`), and for `hold`.
 */
export function putLiveSheetOf(input: {
  readonly retry?: "unsent" | "uncertain" | undefined;
  readonly standing: PutLiveStanding;
  /** Pressed here, and HQ has not answered yet. */
  readonly pressedHere: boolean;
  /** HQ holds the application's production. */
  readonly placed: boolean;
  /** The version production runs, once live. */
  readonly version: string | undefined;
  /** HQ offers the reader production (`ProductionOffer` `offered`, or offered before a stop). */
  readonly offered: boolean;
  /** Who can put it live, in HQ's words, where its verdict refuses the reader (`ProductionOffer`). */
  readonly refusal: string | undefined;
  /** How many answers to who it is for the setup files give; `undefined` while read. */
  readonly shapes: number | undefined;
  readonly shape: ProductionShape | undefined;
  /**
   * Why the press waits, where it does beyond who it is for; where production is not offered, why
   * not (its setup files read, absent or unreadable) unless HQ refuses the reader.
   */
  readonly hold: string | undefined;
  /** `hold` is a read still on its way (the setup files, what goes live). */
  readonly reading?: boolean | undefined;
  /** The reader may say production runs elsewhere. */
  readonly elsewhereOffered: boolean;
  /** People's names by Zerops user id, as the member list calls them. */
  readonly nameOf: (userId: string) => string | undefined;
  /** The reader's Mate in the project, asked to fix what HQ found; none where they have none here. */
  readonly asker: string | undefined;
  /**
   * HQ's review of the first release, asked before anything is set up (`FirstRelease`): Put live
   * is offered only once it passed, so production is never set up for a release that can't go out.
   */
  readonly firstRelease: FirstRelease;
  /**
   * Production's newest release, by its tag and the steps the sheet draws for it
   * (`ReleaseRollout`); none where HQ holds none.
   */
  readonly release?:
    | { readonly tag: string | undefined; readonly steps: ReadonlyArray<RolloutStep> }
    | undefined;
}): PutLiveSheetView {
  const { standing } = input;
  // Once production is placed, the sheet says only as much as its release's steps do.
  const reached = releaseReached(input.release?.steps ?? []);
  const view = (at: PutLiveAt, rest: Partial<PutLiveSheetView> = {}): PutLiveSheetView => ({
    at,
    title:
      at !== "live"
        ? SHEET_TITLE[at]
        : reached === "live"
          ? liveTitle(input.version)
          : reached === "going"
            ? SHEET_TITLE.running
            : notLiveTitle(input.release?.tag),
    press: undefined,
    hold: undefined,
    reading: false,
    elsewhere: false,
    shapeOpen: false,
    wentOut: at === "live" && reached === "live",
    ...rest,
  });
  const putLive = (label: string): Partial<PutLiveSheetView> => {
    if (input.hold !== undefined) return { ...ready(label), reading: input.reading === true };
    const { firstRelease } = input;
    if (firstRelease === "checking")
      return { ...ready(label, FIRST_RELEASE_CHECKING), reading: true };
    // HQ's findings and their press say why it's blocked: nothing more is said under the steps.
    // The Mate's fix is the Mate's press; anyone else's (HQ's next step names who) is followed by
    // the reader's Check again, which claims nothing of when it passes.
    if (firstRelease === "blocked-mate")
      return {
        press:
          input.asker === undefined
            ? undefined
            : {
                act: "ask-to-fix",
                label: PROCESS_PRESS_WORDS.askToFix(input.asker).label,
                held: false,
              },
        elsewhere: input.elsewhereOffered,
        shapeOpen: true,
      };
    if (firstRelease === "blocked" || firstRelease === "moved")
      return {
        press: { act: "check-again", label: CHECK_AGAIN, held: false },
        hold: firstRelease === "moved" ? FIRST_RELEASE_MOVED : undefined,
        elsewhere: input.elsewhereOffered,
        shapeOpen: true,
      };
    if (typeof firstRelease === "object") return ready(label, firstRelease.refused);
    const lost =
      input.retry === "uncertain"
        ? "Mate couldn't confirm whether Put live started."
        : input.retry === "unsent"
          ? "Mate couldn't start Put live."
          : undefined;
    if (lost === undefined) return ready(label);
    return { ...ready("Try again"), lost, hold: standing.kind === "failed" ? lost : undefined };
  };
  const ready = (label: string, hold = input.hold): Partial<PutLiveSheetView> => ({
    press: {
      act: "put-live" as const,
      label,
      held:
        hold !== undefined ||
        input.shapes === undefined ||
        (input.shapes > 0 && input.shape === undefined),
    },
    hold,
    elsewhere: input.elsewhereOffered,
    shapeOpen: true,
  });
  // Not offered: who can, where HQ refuses the reader; else why the sheet can't offer it yet (its
  // setup files read, absent or unreadable), so no sheet stands empty.
  const unoffered = input.refusal ?? input.hold ?? PUT_LIVE_UNOFFERED;
  if (input.pressedHere || standing.kind === "going") return view("running");
  switch (standing.kind) {
    case "review":
      return standing.may
        ? view("review", {
            press: { act: "review", label: PRODUCTION_SLOT_WORDS.reviewPress, held: false },
            hold: standing.line,
          })
        : view("review", { title: standing.label, hold: standing.line });
    case "waiting":
      // Its Continue is its maker's alone (HQ's `continueBy`): anyone else reads whose, as a review.
      return standing.yours
        ? view("waiting", {
            press:
              standing.press === undefined
                ? undefined
                : { act: "continue", label: standing.press, held: false },
            hold: standing.line,
          })
        : view("waiting", {
            title: waitsToContinue(
              standing.by === undefined ? undefined : input.nameOf(standing.by),
            ),
          });
    case "failed":
      return view(
        "failed",
        input.offered
          ? putLive(PRODUCTION_SLOT_WORDS.again)
          : // Production stands after all: its own row carries on from here, never Put live.
            { hold: input.placed ? PRODUCTION_STANDS : unoffered },
      );
    case "none":
      if (input.placed) return view("live");
      return view(
        "ready",
        input.offered
          ? putLive(PRODUCTION_SLOT_WORDS.putLive)
          : // Put live waits (nothing merged yet): its other way, already live elsewhere, is open.
            {
              hold: unoffered,
              reading: input.reading === true && input.refusal === undefined,
              elsewhere: input.elsewhereOffered,
            },
      );
  }
}

/** Why a sheet offers no Put live where nothing else says why. */
const PUT_LIVE_UNOFFERED = "You can't put it live yet.";

/** A stopped run whose production stands: production's own row is where it goes on. */
const PRODUCTION_STANDS = "Production is there now: carry on from its row on the project.";

/**
 * Whether the start's refusal still stands: only while HQ's run stands as it did when the start
 * was refused. A colleague's run that started meanwhile and stopped again offers Put live
 * again, never held by a refusal over a run that has ended.
 */
export const startRefusalStands = (
  under: PutLiveStanding["kind"],
  standing: PutLiveStanding,
): boolean => under === standing.kind;

/**
 * A start pressed in this tab before the sheet was opened: on its way, or its answer lost. Nothing
 * is sent for it here, and a run HQ shows says how it went.
 */
export const startBefore = (
  held: RepositoryPressRead | null,
  standing: PutLiveStanding,
): "sending" | "uncertain" | "idle" =>
  standing.kind !== "none"
    ? "idle"
    : held?.stage === "sending"
      ? "sending"
      : held?.stage === "unconfirmed"
        ? "uncertain"
        : "idle";

/** The answer names the run that already stopped: it was lost then, and starts nothing now. */
export const answersTheStop = (standing: PutLiveStanding, requestId: string): boolean =>
  standing.kind === "failed" && standing.id === requestId;

const WAITS_FOR_MAKER = "It waits for the person who started it to continue it.";

/** Why a set-up that waits for its maker offers anyone else nothing: "Waits for Ada to continue it." */
export const waitsForMaker = (maker: string | undefined) =>
  maker === undefined ? WAITS_FOR_MAKER : `Waits for ${maker} to continue it.`;

/** "Waits for Ada to continue": whose Continue a run waits for, as the doors' row says it. */
export const waitsToContinue = (maker: string | undefined) =>
  maker === undefined ? "Waits for its maker to continue" : `Waits for ${maker} to continue`;

/** A maker HQ names whose name the organization's people do not give. */
const UNNAMED_MAKER = "Someone";

/**
 * Who started an operation (Put live, a Stage's set-up), as HQ names them (`madeBy`): the
 * reader where it is theirs, else that person by the names the organization knows; one HQ does
 * not name, or whose name is not read, is never taken for the reader.
 */
export function makerOf(
  madeBy: string | undefined,
  reader: ProcessPerson,
  personOf: (userId: string) => ProcessPerson | undefined,
): ProcessPerson {
  if (madeBy !== undefined && madeBy === reader.id) return reader;
  return (
    (madeBy === undefined ? undefined : personOf(madeBy)) ?? {
      id: madeBy ?? "unnamed-maker",
      name: UNNAMED_MAKER,
    }
  );
}

const liveTitle = (version: string | undefined) =>
  version === undefined ? "It's live" : `${version} is live`;

/** A placed production whose first release stopped on a failed step. */
const notLiveTitle = (tag: string | undefined) =>
  tag === undefined ? "It isn't live yet" : `${tag} isn't live yet`;

/**
 * How far a release got, by the steps its sheet draws (`ReleaseRollout.steps`): stopped once a
 * step failed, live once its Live step is done, else on its way. A release HQ draws no steps for
 * (a Git production's) is live once production stands.
 */
function releaseReached(steps: ReadonlyArray<RolloutStep>): "live" | "going" | "stopped" {
  if (steps.some((step) => step.state === "failed")) return "stopped";
  if (steps.length === 0) return "live";
  return steps.some((step) => step.name === "live" && step.state === "done") ? "live" : "going";
}

/** What stopped a run, on the step it stopped at: HQ's failure in plain words. */
export const putLiveCause = (stopped: {
  readonly line: string;
  readonly failure?: HqOperationFailure | undefined;
}): string =>
  stopped.failure === undefined ? stopped.line : operationFailureWords(stopped.failure, "put_live");

// ---------------------------------------------------------------------------
// Who it is for, and what the press approves
// ---------------------------------------------------------------------------

/**
 * One answer to who production is for: its name, what it costs, and what it means for the people who
 * use the app.
 */
export interface PutLiveShapeChoice {
  readonly shape: ProductionShape;
  readonly title: string;
  /** What a server's failure or Zerops' maintenance does to the app; the containers are the rows' to say. */
  readonly figures: string;
  /** What it costs a month at rest, in dollars (`shapesSaying`); none until every number is known. */
  readonly from?: number | undefined;
  /** What it costs a month, in whole dollars: "About $4–15 a month"; none until it is known. */
  readonly monthly?: string | undefined;
  /** Why that is a range: "$4 a month at rest, up to $15 at its busiest."; none where it is one sum. */
  readonly range?: string | undefined;
  /** Its picture: what stays online under it; `undefined` until every number is known. */
  readonly online?: ReadonlyArray<OnlineLine> | undefined;
  /** The only answer, and some part of it may be put on more servers by hand to stay online. */
  readonly grows?: boolean | undefined;
}

/** A service the press creates in production: its hostname, and what it runs in people's words. */
export interface PutLiveService {
  readonly hostname: string;
  /** "PostgreSQL 18", "Bun 1.4", "Object storage". */
  readonly kind: string;
}

/**
 * The services production's recipe creates, as the sheet names them before the press: each type in
 * the words the release's plan says it by ("PostgreSQL 18", "Valkey 9.0", "File storage"), a
 * runtime by its language and version ("Bun 1.4"), never its base image.
 */
export function putLiveServices(facts: ReadTierFacts): ReadonlyArray<PutLiveService> {
  return facts.services.map(({ hostname, type }) => ({
    hostname,
    kind: type === "" ? hostname : serviceKindWords(type),
  }));
}

/** Managed types with `:ha` and `:single` variants (zcp's schema versions, 2026-12-21). */
const HA_VARIANTS =
  /^(?:postgresql|mariadb|valkey|clickhouse|elasticsearch|kafka|nats|qdrant|typesense)\b/u;

/**
 * Each service production's first release creates, as its plan sets it (`productionPlan`): what
 * it is, whether it is managed, whether it is offered highly available, and the servers it then
 * runs on, within what the organization may set its type to. Object storage runs no container of
 * the project's: it is not among them.
 */
export function putLivePlanServices(
  facts: ReadTierFacts,
  limitsOf: (importType: string) => ServiceLimits,
): ReadonlyArray<PlanService> {
  return recipeTierRunning(facts).map((service) => ({
    hostname: service.hostname,
    kind: service.type === "" ? service.hostname : serviceKindWords(service.type),
    managed: !service.runtime,
    haOffered: service.runtime || HA_VARIANTS.test(service.type),
    servers: service.runtime ? undefined : highlyAvailableCopies(service.type),
    declared: service.runtime ? { least: service.copies, most: service.mostCopies } : undefined,
    containerLeast: service.least,
    variantMemory: service.runtime ? undefined : variantMemory(service.type),
    limits: limitsOf(service.type),
  }));
}

/**
 * The least GB Zerops takes a type on, by variant, where it is above what a container is taken at
 * rest (`PRICE_LIST.rest`): `verticalAutoscaling.minRam` of its import schema, read 2026-12-30.
 */
function variantMemory(type: string): PlanService["variantMemory"] {
  if (/^postgresql\b/u.test(type)) return { single: 0.25, ha: 1 };
  if (/^elasticsearch\b/u.test(type)) return { single: 0.75, ha: 0.75 };
  return undefined;
}

/**
 * The containers a highly available managed service runs on: three, a count its variant fixes (zcp's
 * platform knowledge, `themes/model.md`: `:single` = 1, `:ha` = 3; the published schema pins
 * Elasticsearch's at 3). Storage's highly available variants are left uncounted: what the sources
 * say of them disagrees, so the sheet claims no number for them.
 */
export function highlyAvailableCopies(type: string): number | undefined {
  return /^(?:seaweedfs|shared-storage)\b/u.test(type) ? undefined : 3;
}

/**
 * The two ways production runs, by what a server's failure or Zerops' maintenance does to the app:
 * one app either way, offline for it or not (the owner, 12-24: said for people who build and for people who
 * don't, and never as two copies of an app). What a plan can't keep online is said on the answer.
 */
export function putLiveShapes(facts: ReadTierFacts): ReadonlyArray<PutLiveShapeChoice> {
  if (recipeTierRunning(facts).length === 0) return [];
  return [
    {
      shape: "small",
      title: "Standard",
      figures:
        "Goes offline for 3 to 10 minutes when its server is updated, sometimes weekly. Longer if it fails.",
    },
    {
      shape: "available",
      title: "High availability",
      figures: "Stays online while servers are updated, and if one fails, wherever it can.",
    },
  ];
}

/** The core package production's project is born on, by who it is for. */
export const putLiveCorePackage = (shape: ProductionShape): ZeropsCorePackage =>
  shape === "available" ? "SERIOUS" : "LIGHT";
