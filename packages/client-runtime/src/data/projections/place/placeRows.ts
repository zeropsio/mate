/**
 * `place.rows`: each place of an application as one row in one grammar, the same on the project's
 * Overview and on Places: its name, its state as a word with its tone, what it runs (its version
 * and the change it brought), since when, why it stands where it does, its cause in red, its first
 * addresses with how many it has, its Git delivery, whether it has a page, and its one action with
 * whether HQ offers it. A calm place and a troubled one, a place outside Mate and one the reader
 * cannot reach, are all drawn from this one answer; no surface words a place's state itself.
 *
 * Pure: no network, no clock, no platform globals (rule R1). The projection (`placeRows`) reads
 * its inputs and calls `placeRowsOf`.
 *
 * @module data/projections/place/placeRows
 */
import type { GroupFlowAddress, GroupFlowStop } from "../../../zerops/groupFlow.ts";
import type { UnmarkedDoor } from "../../../zerops/placeAddresses.ts";
import type { ReleaseFailure } from "../../../zerops/releaseFacts.ts";
import { rolledBackDescription } from "../../../zerops/releaseCarried.ts";
import { PRODUCTION_FAILED, environmentTitle } from "../../../zerops/work/placeLine.ts";
import type { ProjectionReads } from "../../store.ts";
import type { ApplicationFlowKey } from "../applicationFlow.ts";
import { appWork } from "../appWork.ts";
import { hqNavigation } from "../hqNavigation.ts";
import { offersOfProject } from "../project/projectOffers.ts";
import { projectPlacesOf } from "../project/places.ts";
import { projectFlow } from "../projectFlow.ts";
import { platformCapabilities } from "../platformCapabilities.ts";
import { orgReadAccessRequests } from "../readAccess.ts";
import { addressesOfPlace } from "./applicationPlaces.ts";
import { applicationPlaceRead, unknownWords, type ProductionChip } from "./placeLine.ts";
import { placeAnswersOf } from "./placeAnswers.ts";
import { placeVersion } from "./placeVersion.ts";

/** A state's tone: its mark and its word always stand together. */
export type StateTone = "success" | "info" | "danger" | "warning" | "neutral";

/** A state as a row says it: its word, its tone, and whether work on it is under way. */
export interface PlaceStateWord {
  readonly word: string;
  readonly tone: StateTone;
  /** Work under way: the mark breathes. */
  readonly moving: boolean;
}

/** One address a row shows: its host, and its URL a press opens. */
export interface PlaceRowAddress {
  readonly host: string;
  readonly url: string;
}

/** The one action a place's row offers, and whether the reader may press it. */
/** Changes by title, the first few, and how many more stand behind them. */
export interface PlaceRowChange {
  readonly titles: ReadonlyArray<string>;
  readonly more: number;
}

export interface PlaceRowAction {
  readonly kind: "addStage" | "askRead" | "askFrontDoor";
  readonly label: string;
  /**
   * The reader may press it now. An action HQ does not offer is absent; one the reader asked
   * already (Read access asked) stands unoffered.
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
  /**
   * The change it runs: a Stage's merged change, the changes Production's release brought, the
   * first of them by title and how many more.
   */
  readonly change: PlaceRowChange | undefined;
  /** When it took what it runs, as the platform or HQ recorded it (an ISO time). */
  readonly when: string | undefined;
  /** Why it stands where it does, where its state alone does not say. */
  readonly why: string | undefined;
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
  /** The key of its page (`placeAnswers`): Mate runs it and the reader reaches it. */
  readonly page: string | undefined;
  /** Its project on Zerops, where the reader reads it there: the row's way to Platform. */
  readonly projectId: string | undefined;
  readonly action: PlaceRowAction | undefined;
}

export interface PlaceRowsRead {
  /** `reading` until HQ told the application's places. */
  readonly read: "reading" | "known";
  /** Production, then the Stages, then Dev. */
  readonly rows: ReadonlyArray<PlaceRowRead>;
  /** A row's state is in danger: the card that holds them is drawn failed. */
  readonly failed: boolean;
}

/** How many addresses a row shows before `+N more`. */
export const PLACE_ROW_ADDRESSES = 1;

/** The words a row says where its state alone does not. */
const PLACE_ROW_WORDS = {
  live: "Live",
  running: "Running",
  deploying: "Deploying",
  stageFailed: "Deploy failed",
  down: "Down",
  stopped: "Stopped",
  settingUp: "Setting up",
  checking: "Checking what runs",
  notDeployed: "Not deployed yet",
  notReleased: "Not released yet",
  notLive: "Not live yet",
  noStage: "No Stage",
  noStageWhy: "A copy of Production to try changes on before they go live",
  outside: "Outside Mate",
  outsideWhy: "Mate puts nothing live here",
  noAccess: "No access",
  noAccessWhy: "You have no access to it",
  runsMerged: "Runs what is merged",
  noAddress: "No public address yet",
  notReachable: "Address not reachable from outside yet",
  addStage: "Add a Stage…",
  askRead: "Ask for read access",
  readAsked: "Read access asked",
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

const word = (text: string, tone: StateTone, moving = false): PlaceStateWord => ({
  word: text,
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
  /** A Stage: its merged change's title (`placeVersion`); Production: what its release brought. */
  readonly change: PlaceRowChange | undefined;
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
}

export interface PlaceRowsFacts {
  /** HQ told the application's places (`projectPlaces`). */
  readonly told: boolean;
  /** Production serves a release whose Work is not read yet, so what it brought is unknown. */
  readonly broughtUnread?: true;
  /** Production as the application's flow says it. */
  readonly production:
    | { readonly kind: "place"; readonly place: PlaceRowFacts }
    | { readonly kind: "absent" }
    | { readonly kind: "outside"; readonly open: ReadonlyArray<PlaceRowAddress> }
    | { readonly kind: "coming" };
  readonly stages: ReadonlyArray<PlaceRowFacts>;
  /** The places Zerops does not show the reader, by HQ's id and tier (`hiddenEnvironments`). */
  readonly hidden: ReadonlyArray<{ readonly id: string; readonly tier: "stage" | "production" }>;
  /** The places the reader asked to read, by HQ's id (`readAccess`). */
  readonly asked: ReadonlySet<string>;
  /** HQ's offers on the application (`projectOffers`). */
  readonly offers: { readonly addStage: boolean };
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
    case "ok":
    case "waiting":
      return {
        state: word(production ? PLACE_ROW_WORDS.live : PLACE_ROW_WORDS.running, "success"),
      };
    case "releasing":
      return { state: word(PLACE_ROW_WORDS.deploying, "info", true) };
    case "creating":
      return { state: word(PLACE_ROW_WORDS.settingUp, "info", true) };
    case "unverified":
      return { state: word(PLACE_ROW_WORDS.checking, "neutral", true) };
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
      return {
        state: word(production ? PRODUCTION_FAILED : PLACE_ROW_WORDS.stageFailed, "danger"),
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

/** One Stage's or the Production's row. */
function placeRow(
  facts: PlaceRowFacts,
  kind: "stage" | "production",
  asker: PlaceAsker,
): PlaceRowRead {
  const production = kind === "production";
  const reading = facts.chip === undefined;
  const { state, cause, raw } = reading ? { state: undefined } : stateOf(facts, production);
  const calm = state?.tone === "success";
  // A Stage's commit is never a word: it names its merged change, else that it runs what is merged.
  const version = production ? facts.served : undefined;
  // A roll back brought nothing: it says what it went back to, as its row in the history does.
  const back = production ? facts.release?.rolledBackTo : undefined;
  const change =
    back === undefined && (calm || state?.tone === "danger") ? facts.change : undefined;
  const open = facts.open;
  const runs = state !== undefined && (calm || state.tone === "danger");
  return {
    id: facts.environmentId,
    kind,
    name: environmentTitle(kind, facts.name),
    state,
    version,
    change,
    // Since when it runs, as every surface that names what runs times it: when the platform put it
    // there (`placeLine`'s `since`), which is not when its release was made where a later deploy
    // put the release live.
    when: facts.served === undefined ? undefined : facts.since,
    why:
      back !== undefined
        ? rolledBackDescription(back)
        : !production && calm && change === undefined && facts.chip?.git === undefined
          ? PLACE_ROW_WORDS.runsMerged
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

/** A place the reader cannot reach: it says so, with Ask for read access until asked. */
function hiddenRow(
  id: string,
  kind: "stage" | "production",
  asked: ReadonlySet<string>,
): PlaceRowRead {
  return {
    ...emptyRow(id, kind),
    state: word(PLACE_ROW_WORDS.noAccess, "neutral"),
    why: PLACE_ROW_WORDS.noAccessWhy,
    action: asked.has(id)
      ? { kind: "askRead", label: PLACE_ROW_WORDS.readAsked, offered: false, environmentId: id }
      : { kind: "askRead", label: PLACE_ROW_WORDS.askRead, offered: true, environmentId: id },
  };
}

function emptyRow(id: string, kind: PlaceRowRead["kind"]): PlaceRowRead {
  return {
    id,
    kind,
    name: kind === "dev" ? "Dev" : environmentTitle(kind),
    state: undefined,
    version: undefined,
    change: undefined,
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
 * or out of the reader's reach with Ask for read access), each Stage (or none, with Add a Stage),
 * then Dev. Each action is offered only where HQ offers it. Put it live is production's own row's
 * on the project's card and page, never offered here.
 */
export function placeRowsOf(facts: PlaceRowsFacts): PlaceRowsRead {
  // Production's line waits for what its release brought, so the row does not grow when it lands.
  if (!facts.told || facts.broughtUnread === true)
    return { read: "reading", rows: [], failed: false };
  // An action HQ does not offer is not drawn; one asked already is drawn as asked.
  const hiddenProduction = facts.hidden.find(({ tier }) => tier === "production");
  const production: ReadonlyArray<PlaceRowRead> =
    hiddenProduction !== undefined
      ? [hiddenRow(hiddenProduction.id, "production", facts.asked)]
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
                  state: word(PLACE_ROW_WORDS.notLive, "neutral"),
                },
              ];
  const hiddenStages = facts.hidden.filter(({ tier }) => tier === "stage");
  const stages: ReadonlyArray<PlaceRowRead> = [
    ...facts.stages.map((stage) => placeRow(stage, "stage", facts.asker)),
    ...hiddenStages.map(({ id }) => hiddenRow(id, "stage", facts.asked)),
  ];
  const rows = [
    ...production,
    ...(stages.length > 0
      ? stages
      : [
          {
            ...emptyRow("stage", "stage"),
            state: word(PLACE_ROW_WORDS.noStage, "neutral"),
            why: PLACE_ROW_WORDS.noStageWhy,
            action: facts.offers.addStage
              ? { kind: "addStage", label: PLACE_ROW_WORDS.addStage, offered: true }
              : undefined,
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

/** How many titles of what a release brought are named before `+N more`. */
const BROUGHT_SHOWN = 3;

/**
 * `place.rows` · the application's flow and each place's line (`placeLine`), HQ's places, offers,
 * hidden places, read requests, releases and Work, and each place's addresses (`placePage`) ·
 * each place's row (`placeRowsOf`).
 */
export function placeRowsOfApplication(read: ProjectionReads, key: PlaceRowsKey): PlaceRowsRead {
  const orgId = key.organization.organizationId;
  const { appId, hqAddress, viewer } = key;
  const app = { orgId, appId };
  const { flow, projectOf, line } = applicationPlaceRead(read, key);
  const releases = read.derived(projectFlow, { orgId, appId, hqAddress, viewer });
  const work = read.derived(appWork, app);
  const answers = placeAnswersOf(read, app);
  const offers = read.derived(offersOfProject, app);
  const requests = read.derived(orgReadAccessRequests, { orgId });
  const hidden =
    read.derived(hqNavigation, orgId).structure?.apps.find(({ id }) => id === appId)
      ?.hiddenEnvironments ?? [];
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
  const brought = (tag: string | undefined) => {
    const answer = work.answer;
    if (tag === undefined || answer?.live?.tag !== tag) return undefined;
    const titles = (answer.phases.live ?? []).flatMap((workKey) => {
      const row = work.rows.get(workKey);
      return row === undefined ? [] : [row.title];
    });
    if (titles.length === 0) return undefined;
    return {
      titles: titles.slice(0, BROUGHT_SHOWN),
      more: Math.max(0, titles.length - BROUGHT_SHOWN),
    };
  };
  const servedRelease = (tag: string | undefined) => {
    const every = releases?.releases ?? [];
    const release = every.find((each) => each.tag === tag);
    return release === undefined ? undefined : { rolledBackTo: release.rollbackOf };
  };
  const factsOf = (stop: GroupFlowStop, production: boolean): PlaceRowFacts => {
    const facts = line.places[stop.id];
    const served = stop.served?.label;
    const version = production
      ? undefined
      : placeVersion(stop, { role: "stage", merged: releases?.merged });
    return {
      environmentId: stop.id,
      key: production ? answers.production?.key : answers.stages[stop.id]?.key,
      projectId: projectOf(stop.id),
      name: facts?.name ?? stop.name,
      chip: production ? line.production : facts?.chip,
      since: facts?.since,
      down: facts?.down ?? [],
      served,
      change: production
        ? brought(served)
        : version?.role === "stage"
          ? version.title === undefined
            ? undefined
            : { titles: [version.title], more: 0 }
          : undefined,
      failure: production ? releases?.releaseFailure : undefined,
      release: production ? servedRelease(served) : undefined,
      open: openOf(stop),
      shut: shutOf(stop),
      unmarked: unmarkedOf(stop),
      operates: operatesIn(projectOf(stop.id), unmarkedOf(stop)),
    };
  };
  const production = flow.production;
  return placeRowsOf({
    told: projectPlacesOf(read, app).read === "answered",
    ...("stop" in production &&
    production.stop.served !== undefined &&
    work.answer === undefined &&
    !work.unavailable
      ? { broughtUnread: true as const }
      : {}),
    production:
      "stop" in production
        ? { kind: "place", place: factsOf(production.stop, true) }
        : production.kind === "outside"
          ? { kind: "outside", open: openAddresses(production.addresses) }
          : production.kind === "absent"
            ? { kind: "absent" }
            : { kind: "coming" },
    stages: flow.stages.map((stop) => factsOf(stop, false)),
    hidden,
    asked: new Set(
      requests.state === "known" ? requests.requests.map(({ projectId }) => projectId) : [],
    ),
    offers: { addStage: offers.addStage },
    asker: key.asker,
  });
}
