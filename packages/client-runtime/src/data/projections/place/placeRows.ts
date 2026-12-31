/**
 * `place.rows`: each place of an application as one row in one grammar, the same on the project's
 * Overview and on Places: its name, its state as a word with its tone, what it runs (its
 * release), since when, why it stands where it does, its cause in red, its first
 * addresses with how many it has, its Git delivery, whether it has a page, and its one action with
 * whether HQ offers it. A calm place and a troubled one, a place outside Mate and one the reader
 * cannot reach, are all drawn from this one answer; no surface words a place's state itself.
 *
 * Pure: no network, no clock, no platform globals (rule R1). The projection (`placeRows`) reads
 * its inputs and calls `placeRowsOf`.
 *
 * @module data/projections/place/placeRows
 */
import type { ReadAccessAnswer } from "@t3tools/contracts";
import { dayWords } from "@t3tools/shared/dateWords";
import { stageFollowWords, stageSourceName, type HqStage } from "@t3tools/shared/hqStage";

import type { GroupFlowAddress, GroupFlowStop } from "../../../zerops/groupFlow.ts";
import type { UnmarkedDoor } from "../../../zerops/placeAddresses.ts";
import type { ReleaseFailure } from "../../../zerops/releaseFacts.ts";
import { rolledBackDescription } from "../../../zerops/releaseCarried.ts";
import { PLACE_STATE_WORDS } from "../../../zerops/phaseWords.ts";
import {
  STAGE_RESTARTING,
  stageLacksState,
  stageLacksWords,
  type StageLacks,
} from "../../../zerops/stageLacks.ts";
import { PROJECT_BEING_DELETED } from "../../../zerops/stopComing.ts";
import { RELEASE_STATUS_UNKNOWN } from "../../../zerops/release.ts";
import {
  MOVED_AWAY,
  PLACE_MOVED_AWAY_LINE,
  PLACE_NO_ACCESS,
  placeMovedAway,
} from "../../../zerops/movedAway.ts";
import { PRODUCTION_FAILED, environmentTitle } from "../../../zerops/work/placeLine.ts";
import { otherVersions, otherVersionWords, type OtherVersion } from "../../../zerops/serviceRun.ts";
import { knownStructure } from "../../families/hqNavigation.ts";
import type { ProjectionReads } from "../../store.ts";
import type { ApplicationFlowKey } from "../applicationFlow.ts";
import { hqNavigation } from "../hqNavigation.ts";
import { appBeingDeleted } from "../placeOperations.ts";
import { projectPlacesOf } from "../project/places.ts";
import { projectFlow } from "../projectFlow.ts";
import { platformCapabilities } from "../platformCapabilities.ts";
import { zeropsPeople } from "../zeropsPeople.ts";
import { orgReadAccessRequests, type ReadAccessRead } from "../readAccess.ts";
import { addressesOfPlace } from "./applicationPlaces.ts";
import {
  applicationPlaceRead,
  movingWord,
  unknownWords,
  type ProductionChip,
} from "./placeLine.ts";
import { placeAnswersOf } from "./placeAnswers.ts";
import { projectBeingDeleted, stagesBeingRemovedOf } from "../project/stagesBeingRemoved.ts";

/** A state's tone: its mark and its word always stand together. */
export type StateTone = "success" | "info" | "danger" | "warning" | "neutral";

/** A state as a row says it: its word, its tone, and whether work on it is under way. */
export interface PlaceStateWord {
  readonly word: string;
  /** The same state in one word, for a column too narrow for `word`; none where that is one already. */
  readonly brief?: string | undefined;
  readonly tone: StateTone;
  /** Work under way: the mark breathes. */
  readonly moving: boolean;
  /** The platform works on its service, so what it ran last answers nobody meanwhile. */
  readonly away?: true | undefined;
}

/** One address a row shows: its host, and its URL a press opens. */
export interface PlaceRowAddress {
  readonly host: string;
  readonly url: string;
}

/** The one action a place's row offers, and whether the reader may press it. */
export interface PlaceRowAction {
  readonly kind: "askRead" | "askFrontDoor" | "read-asks";
  readonly label: string;
  /**
   * The reader may press it now. An action HQ does not offer is absent, as is one the reader
   * asked already; the ask is held while HQ's list of their asks is read.
   */
  readonly offered: boolean;
  /** The place's own HQ id, where the action names one (Ask for read access). */
  readonly environmentId?: string | undefined;
  /** The Mate it asks and what it leaves in that Mate's composer (Ask ‹Mate› to pick the front door). */
  readonly ask?: { readonly mateProjectId: string; readonly prompt: string } | undefined;
}

export interface PlaceRowRead {
  /** The row's own key among the rows. */
  readonly id: string;
  readonly kind: "dev" | "stage" | "production";
  readonly name: string;
  /** `undefined` while what decides it is read: the row draws a skeleton line, never a guess. */
  readonly state: PlaceStateWord | undefined;
  /** What it runs: a release's tag. A Stage's commit is never a word for a person. */
  readonly version: string | undefined;
  /** When it took what it runs, as the platform or HQ recorded it (an ISO time). */
  readonly when: string | undefined;
  /** Why it stands where it does, where its state alone does not say. */
  readonly why: string | undefined;
  /** Another organization has its project now: its page and settings read nothing of it. */
  readonly movedAway?: true;
  /** What went wrong, said once in red. */
  readonly cause: string | undefined;
  /** HQ's own words for it, under Details. */
  readonly raw: string | undefined;
  /** Its first open addresses, its own domains first. */
  readonly addresses: ReadonlyArray<PlaceRowAddress>;
  /** How many open addresses it has: the rest are `+N more` on its page. */
  readonly addressCount: number;
  /** The words saying it runs, its addresses are read, and none of them is open; none otherwise. */
  readonly noAddress: string | undefined;
  /**
   * Why it stands at no address people open while its parts answer (`UnmarkedDoor`), said once;
   * `publish`, its link's words, where its front door's offered address turns it public, on its
   * Addresses page.
   */
  readonly unmarkedDoor: { readonly said: string; readonly publish?: string } | undefined;
  /** A Stage delivered to a Git branch: its branch and where it is pushed. */
  readonly git: { readonly branch: string; readonly line: string } | undefined;
  /**
   * The branch a Stage builds from (`main`, or one people push to) and whether it is behind that
   * branch's head, where HQ carries its source; none on Production.
   */
  readonly source?: PlaceSource | undefined;
  /** The values a Stage waits for, while that is its state. */
  readonly lacks?: StageLacks | undefined;
  /** A running Stage's services that run another version than HQ last put there, in words. */
  readonly byHand?: string | undefined;
  /** The key of its page (`placeAnswers`): Mate runs it and the reader reaches it. */
  readonly page: string | undefined;
  /** Its project on Zerops, where the reader reads it there: the row's way to Platform. */
  readonly projectId: string | undefined;
  readonly action: PlaceRowAction | undefined;
  /**
   * The Stage row that says the application has none: every surface draws that as the one card
   * that says so (`StageMissing`), never as a place's row.
   */
  readonly noStage?: true | undefined;
  /** Production that nothing runs yet: a place missing as `noStage` is, drawn as its quiet line. */
  readonly notLive?: true | undefined;
  /** Zerops hides it from the reader. */
  readonly hidden?: true | undefined;
}

/** What a Stage builds from, by name, and whether it is behind that branch's head. */
export interface PlaceSource {
  readonly branch: string;
  readonly behind: boolean;
}

export interface PlaceRowsRead {
  /** `reading` until HQ told the application and its places. */
  readonly read: "reading" | "known";
  /** Production, then the Stages, then Dev. */
  readonly rows: ReadonlyArray<PlaceRowRead>;
  /** A row's state is in danger: the card that holds them is drawn failed. */
  readonly failed: boolean;
}

/** How many addresses a row shows before `+N more`. */
const PLACE_ROW_ADDRESSES = 1;

/** The words a row says where its state alone does not. */
const PLACE_ROW_WORDS = {
  live: "Live",
  running: "Running",
  deploying: "Deploying",
  stageFailed: "Deploy failed",
  down: "Down",
  stopped: "Stopped",
  settingUp: "Setting up",
  /** A Stage being made, as every surface says it (`STAGE_SETTING_UP`). */
  beingCreated: "Being created",
  /** A Stage or Production being removed, as every surface says it (`STAGE_BEING_REMOVED`). */
  beingRemoved: "Being removed",
  checking: "Checking what runs",
  notDeployed: "Not deployed yet",
  notReleased: "Not released yet",
  notLive: PLACE_STATE_WORDS.notLive,
  noStage: "No Stage",
  noStageWhy: "A copy of Production to try changes on before they go live",
  outside: "Outside Mate",
  outsideWhy: "Mate puts nothing live here",
  noAccess: PLACE_NO_ACCESS,
  runsMerged: "Runs what is merged",
  noAddress: "No public address yet",
  notReachable: "Address not reachable from outside yet",
  askRead: "Ask for read access",
  pushing: "Pushing",
  pushed: "Pushed",
  pushFailed: "Push failed",
  notPushed: "Nothing pushed yet",
} as const;

/** A place that stands at no address people open while its parts answer (`UnmarkedDoor`). */
const FRONT_DOOR_WORDS = {
  unnamed: (parts: ReadonlyArray<string>) => `Several parts answer: ${parts.join(", ")}`,
  off: (part: string) => `The front door, ${part}, isn't public here`,
  absent: (part: string) => `The front door, ${part}, doesn't run here`,
  gone: (part: string) => `The front door, ${part}, runs in no place`,
  publish: "Publish it",
  ask: (mate: string) => `Ask ${mate} to pick the front door`,
  /** Where the reader has no Mate in the project: who names it, as HQ's findings say it. */
  noMate: "A Mate of this project picks the front door",
  /** Where the reader may not work in the place: who publishes its front door. */
  publisher: (place: string) => `Only someone who can work in ${place} can publish it`,
  /** What the ask leaves in its Mate's composer, by why the place stands at none. */
  prompt: (place: string, unmarked: Extract<UnmarkedDoor, { readonly parts: unknown }>) =>
    `${place} answers at several parts (${unmarked.parts.join(", ")}) and ${
      unmarked.kind === "gone"
        ? `the front door it names, ${unmarked.part}, runs in no place`
        : "none is named the one people open"
    }. Ask me which part people open, then name it as the front door.`,
} as const;

/**
 * The reader's own Mate in the project, the one a place's ask writes to (`PlaceRowsKey`): still
 * being read, none, or that Mate.
 */
export type PlaceAsker =
  | { readonly kind: "reading" }
  | { readonly kind: "none" }
  | { readonly kind: "mate"; readonly mateProjectId: string; readonly name: string };

/** An application's place rows, and the reader's own Mate there, which a row's ask writes to. */
export interface PlaceRowsKey extends ApplicationFlowKey {
  readonly asker: PlaceAsker;
}

/** A state in one word, at most 8 letters; a failure never reads as an act. */
const BRIEF: Readonly<Record<string, string>> = {
  [PLACE_ROW_WORDS.settingUp]: "Creating",
  [PLACE_ROW_WORDS.beingCreated]: "Creating",
  [PLACE_ROW_WORDS.beingRemoved]: "Removing",
  [MOVED_AWAY]: "Moved",
  [PLACE_ROW_WORDS.deploying]: "Building",
  [PLACE_ROW_WORDS.checking]: "Checking",
  [PLACE_ROW_WORDS.notDeployed]: "Empty",
  [PLACE_ROW_WORDS.notPushed]: "Empty",
  [PLACE_ROW_WORDS.notReleased]: "Not live",
  [PLACE_ROW_WORDS.notLive]: "Not live",
  [PROJECT_BEING_DELETED]: "Deleting",
  [PLACE_ROW_WORDS.outside]: "Outside",
  [PLACE_ROW_WORDS.stageFailed]: "Failed",
  [PLACE_ROW_WORDS.pushFailed]: "Failed",
  [PRODUCTION_FAILED]: "Failed",
};

const MISSING_BRIEF = "Missing";

const word = (text: string, tone: StateTone, moving = false): PlaceStateWord => ({
  word: text,
  ...(BRIEF[text] === undefined ? {} : { brief: BRIEF[text] }),
  tone,
  moving,
});

/** A Stage's or the Production's facts, as the projection read them. */
export interface PlaceRowFacts {
  /** HQ's environment id. */
  readonly environmentId: string;
  /** Its page's key (`placeAnswers`); none where HQ has not told it. */
  readonly key: string | undefined;
  /** Its project on Zerops, where the reader reads it there; none on a Git Stage. */
  readonly projectId: string | undefined;
  /** Its name under the application (`placeLine`). */
  readonly name: string;
  /** Its chip (`placeLine`); `undefined` while it is read. */
  readonly chip: ProductionChip | undefined;
  /** When it took what it serves (`placeLine`). */
  readonly since: string | undefined;
  /** The services the platform marks failed (`placeLine`). */
  readonly down: ReadonlyArray<string>;
  /** What it serves: a release's tag, a Stage's commit. */
  readonly served: string | undefined;
  /**
   * Production: the release a roll back went back to, where what it serves is one (`rolledBackTo`),
   * as its history's row says it.
   */
  readonly release?: { readonly rolledBackTo: string | undefined } | undefined;
  /** Production's release that did not land (`projectFlow.releaseFailure`). */
  readonly failure: ReleaseFailure | undefined;
  /** Its open addresses, own domains first; `undefined` while they are read. */
  readonly open: ReadonlyArray<PlaceRowAddress> | undefined;
  /** It has addresses and none of them answers from outside (its page lists them, not open). */
  readonly shut: boolean;
  /** Why none of its addresses is where people open it (`placePage`'s `unmarked`); none otherwise. */
  readonly unmarked?: UnmarkedDoor | undefined;
  /** Whether the reader may work in it (`platformCapabilities`' `operate`); none while unread. */
  readonly operates?: boolean | undefined;
  /**
   * A Stage's own source and rule as its row says them ("release · manually", `stageFollowWords`),
   * where HQ carries them: it then says those, not that it runs what is merged.
   */
  readonly follows?: string | undefined;
  /** A Stage's source, where HQ carries it (`PlaceRowRead.source`). */
  readonly source?: PlaceSource | undefined;
  /** A Stage's services that run another version than HQ last put there. */
  readonly byHand?: ReadonlyArray<OtherVersion> | undefined;
  /** HQ removes it, or Zerops still deletes its project (`placeBeingRemoved`). */
  readonly removing?: true | undefined;
}

export interface PlaceRowsFacts {
  /** HQ told the application and its places (`projectFlow`, `projectPlaces`). */
  readonly told: boolean;
  /** Production as the application's flow says it. */
  readonly production:
    | { readonly kind: "place"; readonly place: PlaceRowFacts }
    | { readonly kind: "absent" }
    | { readonly kind: "outside"; readonly open: ReadonlyArray<PlaceRowAddress> }
    | { readonly kind: "coming" };
  readonly stages: ReadonlyArray<PlaceRowFacts>;
  /** HQ is deleting the application: a Production already gone is no longer one not live yet. */
  readonly deleting?: boolean | undefined;
  /** The places Zerops does not show the reader, by HQ's id and tier (`hiddenEnvironments`). */
  readonly hidden: ReadonlyArray<{
    readonly id: string;
    readonly tier: "stage" | "production";
    readonly elsewhere?: true | undefined;
  }>;
  /**
   * The hidden places whose project Zerops deletes now (`projectBeingDeleted`): HQ lists one hidden
   * once its own key reads the project gone and before it drops it, and it says Being removed, not
   * No access (walk of 12-20 on web 1591).
   */
  readonly hiddenRemoving?: ReadonlySet<string> | undefined;
  /** The asks to read a place, and the answers to the reader's own. */
  readonly readAccess: ReadAccessRead;
  readonly nameOf: (userId: string) => string | undefined;
  /** The reader's own Mate in the project, which an ask writes to. */
  readonly asker: PlaceAsker;
}

/** A place's state from its chip: one word per state, its tone, and its cause where one is said. */
function stateOf(
  facts: PlaceRowFacts,
  production: boolean,
): { readonly state: PlaceStateWord; readonly cause?: string | undefined; readonly raw?: string } {
  const chip = facts.chip as ProductionChip;
  if (chip.git !== undefined) {
    const { standing, line } = chip.git;
    if (standing === "pushing") return { state: word(PLACE_ROW_WORDS.pushing, "info", true) };
    if (standing === "pushed") return { state: word(PLACE_ROW_WORDS.pushed, "success") };
    if (standing === "checking") return { state: word(PLACE_ROW_WORDS.checking, "neutral", true) };
    if (standing === "not-released") return { state: word(PLACE_ROW_WORDS.notPushed, "neutral") };
    return { state: word(PLACE_ROW_WORDS.pushFailed, "danger"), cause: line };
  }
  switch (chip.state) {
    case "moved-away":
      return { state: word(MOVED_AWAY, "neutral") };
    case "ok":
    case "waiting":
      return {
        state: word(production ? PLACE_ROW_WORDS.live : PLACE_ROW_WORDS.running, "success"),
      };
    case "lacking":
      return {
        state: {
          ...word(stageLacksState(chip.lacks ?? { missing: [], restarting: false }), "warning"),
          brief: MISSING_BRIEF,
        },
      };
    case "restarting":
      return { state: word(STAGE_RESTARTING, "info", true) };
    case "releasing":
      return { state: word(PLACE_ROW_WORDS.deploying, "info", true) };
    case "creating":
      return { state: word(PLACE_ROW_WORDS.beingCreated, "info", true) };
    case "unverified":
      return { state: word(PLACE_ROW_WORDS.checking, "neutral", true) };
    case "moving":
      return { state: { ...word(movingWord(chip.platform), "info", true), away: true } };
    case "unknown": {
      const said = unknownWords(chip.platform);
      return { state: word(`${said.charAt(0).toUpperCase()}${said.slice(1)}`, "neutral") };
    }
    case "stopped":
      return { state: word(PLACE_ROW_WORDS.stopped, "neutral") };
    case "empty":
      return {
        state: word(
          production ? PLACE_ROW_WORDS.notReleased : PLACE_ROW_WORDS.notDeployed,
          "neutral",
        ),
      };
    case "down":
      return {
        state: word(PLACE_ROW_WORDS.down, "danger"),
        cause:
          facts.down.length === 0 ? undefined : `${facts.down.join(", ")} failed on the platform`,
      };
    case "failed": {
      const failure = production ? facts.failure : undefined;
      const failed = failure?.kind === "not-known" ? RELEASE_STATUS_UNKNOWN : PRODUCTION_FAILED;
      return {
        state: word(production ? failed : PLACE_ROW_WORDS.stageFailed, "danger"),
        cause:
          failure?.error ??
          (production
            ? `Production couldn't deploy ${failure?.tag ?? "the release"}`
            : `${environmentTitle("stage", facts.name)} couldn't deploy`),
        ...(failure?.error === undefined ? {} : { raw: failure.error }),
      };
    }
  }
}

const followsOf = (stage: HqStage | undefined) =>
  stage === undefined
    ? {}
    : {
        follows: stageFollowWords(stage),
        source: {
          branch: stageSourceName(stage.source),
          behind: stage.selection.some(({ behind }) => behind),
        },
      };

/** One Stage's or the Production's row. */
function placeRow(
  facts: PlaceRowFacts,
  kind: "stage" | "production",
  asker: PlaceAsker,
): PlaceRowRead {
  if (facts.removing === true) {
    // It says itself alone, its page and project still reached: no address, version or action.
    const { key: page, projectId } = facts;
    return {
      ...emptyRow(facts.environmentId, kind),
      name: environmentTitle(kind, facts.name),
      state: word(PLACE_ROW_WORDS.beingRemoved, "info", true),
      page,
      projectId,
    };
  }
  if (facts.chip?.state === "moved-away")
    return {
      ...emptyRow(facts.environmentId, kind),
      name: environmentTitle(kind, facts.name),
      state: word(MOVED_AWAY, "neutral"),
      why: PLACE_MOVED_AWAY_LINE,
      movedAway: true,
      page: facts.key,
    };
  const production = kind === "production";
  const reading = facts.chip === undefined;
  const { state, cause, raw } = reading ? { state: undefined } : stateOf(facts, production);
  const calm = state?.tone === "success";
  // A Stage's commit is never a word: it names its merged change, else that it runs what is merged.
  const version = production ? facts.served : undefined;
  // A roll back brought nothing: it says what it went back to, as its row in the history does.
  const back = production ? facts.release?.rolledBackTo : undefined;
  const open = facts.open;
  const byHand =
    !production && calm && facts.byHand !== undefined && facts.byHand.length > 0
      ? otherVersionWords(facts.byHand)
      : undefined;
  const runs = state !== undefined && (calm || state.tone === "danger");
  return {
    id: facts.environmentId,
    kind,
    name: environmentTitle(kind, facts.name),
    state,
    version,
    // Since when it runs, as every surface that names what runs times it: when the platform put it
    // there (`placeLine`'s `since`), which is not when its release was made where a later deploy
    // put the release live.
    when: facts.served === undefined ? undefined : facts.since,
    why:
      back !== undefined
        ? rolledBackDescription(back)
        : facts.chip?.state === "lacking" && facts.chip.lacks !== undefined
          ? stageLacksWords(facts.chip.lacks)
          : !production && facts.follows !== undefined
            ? facts.follows
            : !production && calm && facts.chip?.git === undefined
              ? (byHand ?? PLACE_ROW_WORDS.runsMerged)
              : undefined,
    cause,
    raw,
    addresses: (open ?? []).slice(0, PLACE_ROW_ADDRESSES),
    addressCount: open?.length ?? 0,
    noAddress:
      runs &&
      open !== undefined &&
      open.length === 0 &&
      facts.chip?.git === undefined &&
      // An offered front door says so itself (`unmarkedDoor`): it is not reachable "yet".
      facts.unmarked?.kind !== "off"
        ? facts.shut
          ? PLACE_ROW_WORDS.notReachable
          : PLACE_ROW_WORDS.noAddress
        : undefined,
    unmarkedDoor:
      facts.chip?.git === undefined
        ? unmarkedSaid(facts, environmentTitle(kind, facts.name), asker)
        : undefined,
    git:
      facts.chip?.git === undefined
        ? undefined
        : { branch: facts.chip.git.version ?? "", line: facts.chip.git.line },
    ...(production || facts.source === undefined ? {} : { source: facts.source }),
    ...(facts.chip?.lacks === undefined ? {} : { lacks: facts.chip.lacks }),
    ...(byHand === undefined ? {} : { byHand }),
    page: facts.key,
    projectId: facts.projectId,
    action:
      (facts.unmarked?.kind === "unnamed" || facts.unmarked?.kind === "gone") &&
      asker.kind === "mate" &&
      facts.chip?.git === undefined
        ? {
            kind: "askFrontDoor",
            label: FRONT_DOOR_WORDS.ask(asker.name),
            offered: true,
            ask: {
              mateProjectId: asker.mateProjectId,
              prompt: FRONT_DOOR_WORDS.prompt(environmentTitle(kind, facts.name), facts.unmarked),
            },
          }
        : undefined,
  };
}

/**
 * What a row says of a place that stands at no address people open: several parts answer, or the
 * front door the application names runs in no place (and, where the reader has no Mate there to
 * ask, who picks the front door); the front door is not public here, which its Addresses page
 * publishes where the reader may work in it (and otherwise who publishes it); or the front door
 * runs only in another place. Nothing while what decides between its words is still read, so a
 * row never paints one and swaps to the other.
 */
function unmarkedSaid(
  { unmarked, operates }: PlaceRowFacts,
  place: string,
  asker: PlaceAsker,
): PlaceRowRead["unmarkedDoor"] {
  switch (unmarked?.kind) {
    case undefined:
      return undefined;
    case "unnamed":
    case "gone": {
      if (asker.kind === "reading") return undefined;
      const said =
        unmarked.kind === "gone"
          ? FRONT_DOOR_WORDS.gone(unmarked.part)
          : FRONT_DOOR_WORDS.unnamed(unmarked.parts);
      return { said: asker.kind === "none" ? `${said}. ${FRONT_DOOR_WORDS.noMate}` : said };
    }
    case "off": {
      if (operates === undefined) return undefined;
      const said = FRONT_DOOR_WORDS.off(unmarked.part);
      return operates
        ? { said, publish: FRONT_DOOR_WORDS.publish }
        : { said: `${said}. ${FRONT_DOOR_WORDS.publisher(place)}` };
    }
    case "absent":
      return { said: FRONT_DOOR_WORDS.absent(unmarked.part) };
  }
}

/**
 * A place the reader cannot reach. Their open ask comes before an earlier answer and offers no
 * press: its line says when they asked and who answers. A list not read offers no ask: they may
 * have asked already.
 */
function hiddenRow(
  id: string,
  kind: "stage" | "production",
  { hiddenRemoving, readAccess, nameOf }: PlaceRowsFacts,
  elsewhere: true | undefined,
): PlaceRowRead {
  const empty = { ...emptyRow(id, kind), hidden: true } as const;
  if (hiddenRemoving?.has(id) === true)
    return { ...empty, state: word(PLACE_ROW_WORDS.beingRemoved, "info", true) };
  if (elsewhere === true)
    return {
      ...empty,
      state: word(MOVED_AWAY, "neutral"),
      why: placeMovedAway(environmentTitle(kind)),
      movedAway: true,
    };
  const row = { ...empty, state: word(PLACE_ROW_WORDS.noAccess, "neutral") };
  const ask = { kind: "askRead", environmentId: id } as const;
  const open =
    readAccess.state === "known"
      ? readAccess.requests.find((request) => request.projectId === id)
      : undefined;
  if (open !== undefined)
    return {
      ...row,
      why: `Asked on ${dayWords(open.askedAt, "day")}, an Owner or Admin answers`,
    };
  if (readAccess.state === "failed")
    return {
      ...row,
      cause: readAccess.words,
      action: { kind: "read-asks", label: "Try again", offered: true },
    };
  if (readAccess.state === "known") {
    let latest: ReadAccessAnswer["notNow"] | undefined;
    for (const { projectId, notNow } of readAccess.answered)
      if (projectId === id && (!latest || Date.parse(notNow.at) > Date.parse(latest.at)))
        latest = notNow;
    if (latest)
      return {
        ...row,
        why: `${nameOf(latest.by) ?? "An admin"} said not now on ${dayWords(latest.at, "day")}`,
        action: { ...ask, label: "Ask again", offered: true },
      };
  }
  const offered = readAccess.state === "known" || readAccess.state === "withheld";
  return { ...row, action: { ...ask, label: PLACE_ROW_WORDS.askRead, offered } };
}

function emptyRow(id: string, kind: PlaceRowRead["kind"]): PlaceRowRead {
  return {
    id,
    kind,
    name: kind === "dev" ? "Dev" : environmentTitle(kind),
    state: undefined,
    version: undefined,
    when: undefined,
    why: undefined,
    cause: undefined,
    raw: undefined,
    addresses: [],
    addressCount: 0,
    noAddress: undefined,
    unmarkedDoor: undefined,
    git: undefined,
    page: undefined,
    projectId: undefined,
    action: undefined,
  };
}

/**
 * Every place of an application as one row: Production (live, failed, not live yet, outside Mate,
 * or out of the reader's reach with Ask for read access), each Stage (or the row that says there
 * is none, `noStage`), then Dev. Each action is offered only where HQ offers it. Put live is
 * production's own row's on the project's card and page, never offered here.
 */
export function placeRowsOf(facts: PlaceRowsFacts): PlaceRowsRead {
  // Production's line waits for what its release brought, so the row does not grow when it lands.
  if (!facts.told) return { read: "reading", rows: [], failed: false };
  // An action HQ does not offer is not drawn; one asked already is said in its line.
  const hiddenProduction = facts.hidden.find(({ tier }) => tier === "production");
  const production: ReadonlyArray<PlaceRowRead> =
    hiddenProduction !== undefined
      ? [hiddenRow(hiddenProduction.id, "production", facts, hiddenProduction.elsewhere)]
      : facts.production.kind === "place"
        ? [placeRow(facts.production.place, "production", facts.asker)]
        : facts.production.kind === "coming"
          ? [
              {
                ...emptyRow("production", "production"),
                state: word(PLACE_ROW_WORDS.settingUp, "info", true),
              },
            ]
          : facts.production.kind === "outside"
            ? [
                {
                  ...emptyRow("production", "production"),
                  state: word(PLACE_ROW_WORDS.outside, "neutral"),
                  why: PLACE_ROW_WORDS.outsideWhy,
                  addresses: facts.production.open.slice(0, PLACE_ROW_ADDRESSES),
                  addressCount: facts.production.open.length,
                },
              ]
            : [
                {
                  ...emptyRow("production", "production"),
                  notLive: true,
                  state: word(
                    facts.deleting === true ? PROJECT_BEING_DELETED : PLACE_ROW_WORDS.notLive,
                    "neutral",
                  ),
                },
              ];
  const hiddenStages = facts.hidden.filter(({ tier }) => tier === "stage");
  const stages: ReadonlyArray<PlaceRowRead> = [
    ...facts.stages.map((stage) => placeRow(stage, "stage", facts.asker)),
    ...hiddenStages.map(({ id, elsewhere }) => hiddenRow(id, "stage", facts, elsewhere)),
  ];
  const rows = [
    ...production,
    ...(stages.length > 0
      ? stages
      : [
          {
            ...emptyRow("stage", "stage"),
            noStage: true,
            state: word(PLACE_ROW_WORDS.noStage, "neutral"),
            why: PLACE_ROW_WORDS.noStageWhy,
          } satisfies PlaceRowRead,
        ]),
    emptyRow("dev", "dev"),
  ];
  return { read: "known", rows, failed: rows.some(({ state }) => state?.tone === "danger") };
}

/**
 * A place's open addresses as a row shows them: where people open it first
 * (`PublicAddress.frontDoor`), the rest in the projection's order, each host once.
 */
export function openAddresses(
  addresses: ReadonlyArray<Pick<GroupFlowAddress, "url" | "open" | "frontDoor">>,
): ReadonlyArray<PlaceRowAddress> {
  const open = addresses.filter(({ open }) => open);
  const ordered = [
    ...open.filter(({ frontDoor }) => frontDoor === true),
    ...open.filter(({ frontDoor }) => frontDoor !== true),
  ];
  const seen = new Set<string>();
  return ordered.flatMap(({ url }) => {
    const host = url.replace(/^https?:\/\//u, "").replace(/\/$/u, "");
    if (seen.has(host)) return [];
    seen.add(host);
    return [{ host, url }];
  });
}

/**
 * `place.rows` · the application's flow and each place's line (`placeLine`), HQ's places, offers,
 * hidden places, read requests and releases, and each place's addresses (`placePage`) ·
 * each place's row (`placeRowsOf`).
 */
export function placeRowsOfApplication(read: ProjectionReads, key: PlaceRowsKey): PlaceRowsRead {
  const orgId = key.organization.organizationId;
  const { appId, hqAddress, viewer } = key;
  const app = { orgId, appId };
  const { flow, projectOf, line, stageOf } = applicationPlaceRead(read, key);
  const releases = read.derived(projectFlow, { orgId, appId, hqAddress, viewer });
  const answers = placeAnswersOf(read, app);
  const readAccess = read.derived(orgReadAccessRequests, { orgId });
  const people =
    readAccess.state === "known" && readAccess.answered.length > 0
      ? zeropsPeople(read, orgId)
      : undefined;
  const hidden =
    read.derived(hqNavigation, orgId).structure?.apps.find(({ id }) => id === appId)
      ?.hiddenEnvironments ?? [];
  const removing = stagesBeingRemovedOf(read, app);
  const pageOf = (stop: GroupFlowStop) => {
    const projectId = projectOf(stop.id);
    return projectId === undefined
      ? undefined
      : read.derived(addressesOfPlace, { orgId, projectId });
  };
  const openOf = (stop: GroupFlowStop): ReadonlyArray<PlaceRowAddress> | undefined => {
    const page = pageOf(stop);
    if (page?.state === "ready") return openAddresses(page.open);
    const doors = openAddresses(stop.addresses);
    return doors.length > 0 || page?.state === "failed" ? doors : undefined;
  };
  // Why its page marks no address people open, once its page is read.
  const unmarkedOf = (stop: GroupFlowStop) => {
    const page = pageOf(stop);
    return page?.state === "ready" ? page.unmarked : undefined;
  };
  // Whether the reader may publish a front door its place offers off; asked only of such a place.
  const operatesIn = (projectId: string | undefined, unmarked: UnmarkedDoor | undefined) => {
    if (projectId === undefined || unmarked?.kind !== "off") return undefined;
    const may = read.derived(platformCapabilities, { orgId, projectId, viewer });
    return may.projectAccessKnown ? may.operate : undefined;
  };
  // The same answer its page lists: addresses it has, none of them open.
  const shutOf = (stop: GroupFlowStop): boolean => {
    const page = pageOf(stop);
    if (page?.state === "ready") return page.addresses.length > 0 && page.open.length === 0;
    return stop.addresses.length > 0 && stop.addresses.every(({ open }) => !open);
  };
  const servedRelease = (tag: string | undefined) => {
    const every = releases?.releases ?? [];
    const release = every.find((each) => each.tag === tag);
    return release === undefined ? undefined : { rolledBackTo: release.rollbackOf };
  };
  const byHandOf = (stop: GroupFlowStop) => {
    const stage = releases?.environmentInputs.find(({ id }) => id === stop.id);
    return stage === undefined ? undefined : otherVersions(stage.services);
  };
  const factsOf = (stop: GroupFlowStop, production: boolean): PlaceRowFacts => {
    const facts = line.places[stop.id];
    const served = stop.served?.label;
    return {
      environmentId: stop.id,
      key: production ? answers.production?.key : answers.stages[stop.id]?.key,
      projectId: projectOf(stop.id),
      name: facts?.name ?? stop.name,
      chip: production ? line.production : facts?.chip,
      since: facts?.since,
      down: facts?.down ?? [],
      served,
      failure: production ? releases?.releaseFailure : undefined,
      release: production ? servedRelease(served) : undefined,
      open: openOf(stop),
      shut: shutOf(stop),
      unmarked: unmarkedOf(stop),
      operates: operatesIn(projectOf(stop.id), unmarkedOf(stop)),
      ...followsOf(production ? undefined : stageOf(stop.id)),
      byHand: production ? undefined : byHandOf(stop),
      ...(stop.id in removing ? { removing: true as const } : {}),
    };
  };
  const production = flow.production;
  return placeRowsOf({
    // HQ can tell an application's environments before it lists the application: until it does, the
    // flow has no stop, which would read as places that are not there.
    told: releases !== undefined && projectPlacesOf(read, app).read === "answered",
    production:
      "stop" in production
        ? { kind: "place", place: factsOf(production.stop, true) }
        : production.kind === "outside"
          ? { kind: "outside", open: openAddresses(production.addresses) }
          : production.kind === "absent"
            ? { kind: "absent" }
            : { kind: "coming" },
    stages: flow.stages.map((stop) => factsOf(stop, false)),
    deleting: appBeingDeleted(knownStructure(read, appId)),
    hidden,
    // A hidden place's id is its Zerops project's (mate-hq `HiddenEnvironment`).
    hiddenRemoving: new Set(
      hidden.flatMap(({ id }) => (projectBeingDeleted(read, id) ? [id] : [])),
    ),
    readAccess,
    nameOf: (id) => people?.get(id)?.called,
    asker: key.asker,
  });
}
