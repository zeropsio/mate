import { STAGE_BEING_REMOVED } from "~/zerops/useStageRemoval";
import { mergedWorkPlace } from "@t3tools/client-runtime/data";
/**
 * What a project's card on the overview says: its Mates, what each was asked over its answer, what
 * waits on the viewer lifted with its buttons; a release ready to go, lifted; and at its foot its
 * places — previews, stages, production — each what runs there, since when, or what went wrong.
 *
 * The card says what the menu says: a Mate's words and time are its menu row's
 * (`mateRowView`). Place wording comes from the client runtime.
 *
 * Pure: no React, no clock of its own.
 */
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  addressComing,
  STAGE_MADE_STEPS,
  STAGE_SETTING_UP,
  flowStandingLine,
  flowWorkStep,
  mateStartQuestion,
  type ChangeStandingLine,
  type FlowPullRequest,
  type FlowReleaseRow,
  type GroupFlow,
  type GroupFlowMate,
  type GroupFlowStop,
  type RecipeReach,
} from "@t3tools/client-runtime/zerops";
import { UNREAD_ENVIRONMENT_LINE } from "@t3tools/client-runtime/zerops/hq";
import type { AppProduction } from "@t3tools/client-runtime/zerops/phaseWords";
import { stageStanding, type CanonicalProjectFlow } from "@t3tools/client-runtime/data";
import {
  environmentTitle,
  placeStandingLine,
  productionStanding,
  type ProductionStanding,
} from "@t3tools/client-runtime/zerops/work/placeLine";
import type { MateAttentionQuestion } from "@t3tools/contracts";

import type {
  PlaceLineRead,
  ProductionChip,
  AppAddress,
  PlaceVersionLine,
} from "@t3tools/client-runtime/data/projections/place";
import type {
  MateRowAskLine,
  MateRowReply,
  MateRowSecond,
  MateRowView,
} from "../SidebarMateRow.logic";
import { NO_CONTAINER_LINE } from "@t3tools/client-runtime/zerops/candidates";
import { NOT_IN_HQ_LINE } from "../ZeropsProjectRow.logic";
import {
  changeNeedPhrase,
  isMateWait,
  needsYouList,
  reviewWork,
  waitingKindOf,
  waitLabel,
  type WaitingChange,
  type WaitingItem,
  type WaitingMateItem,
  type WaitingKind,
  type WaitingMate,
} from "~/zerops/waiting.logic";
import { mergedChangeWords, type MergedChangeWhere } from "../system/ChangeRow.logic";
import { needsSignIn } from "@t3tools/client-runtime/zerops/signInWords";
import { organizationKeyRefused } from "@t3tools/shared/openCodeKeyProviders";

/**
 * One thing in a project that waits on the viewer, beside its release: a Mate of theirs that asks
 * (a question, a plan, a run stopped on an error, its agent's sign-in), its changes waiting for
 * their review, or the changes one press frees together (`SharedHold`), said once and counted.
 */
export type ProjectWait =
  | {
      readonly kind: "ask";
      readonly key: string;
      readonly ask: "question" | "plan" | "failed" | "sign-in" | "replied";
      readonly mate: WaitingMate;
    }
  | {
      readonly kind: "review";
      readonly key: string;
      readonly mate: WaitingMate;
      /** The change its Mate names, which *Review* opens. */
      readonly change: WaitingChange | undefined;
    }
  | {
      readonly kind: "hold";
      readonly key: string;
      /** Needs you's row of it: its hold, its press and the changes it holds. */
      readonly entry: Extract<
        ReturnType<typeof needsYouList>["work"][number],
        { readonly kind: "hold" }
      >;
    };

/**
 * What waits on the viewer in one project, read off Needs you's own list (`needsYouList`) so the
 * menu, the overview card and the project page say the same: its Mates' asks first, the most
 * urgent, then their changes to review, where the changes one press frees together stand as one
 * wait in the place of the first. Its release is an offer, said where production is.
 */
export function projectWaits(input: {
  readonly items: ReadonlyArray<WaitingItem>;
  /** The project's flow: its id and its Mates. */
  readonly flow: Pick<GroupFlow, "groupId"> & {
    readonly mates: ReadonlyArray<{ readonly projectId: string }>;
  };
}): ReadonlyArray<ProjectWait> {
  const mates = new Set(input.flow.mates.map((mate) => mate.projectId));
  const asks: Array<ProjectWait> = [];
  const reviews: Array<ProjectWait> = [];
  const list = needsYouList(input.items);
  const one = (item: (typeof input.items)[number]) => {
    // A project's card says what its Mates' conversations wait for; their crews say their own.
    if (!isMateWait(item) || !mates.has(item.mate.projectId)) return;
    if (item.kind === "change")
      reviews.push({ kind: "review", key: item.key, mate: item.mate, change: item.mate.change });
    else asks.push({ kind: "ask", key: item.key, ask: item.kind, mate: item.mate });
  };
  for (const entry of list.work) {
    if (entry.kind === "one") one(entry.item);
    else if (entry.groupId === input.flow.groupId)
      reviews.push({ kind: "hold", key: entry.key, entry });
  }
  for (const { item } of [...list.signIns.shown, ...list.signIns.folded]) one(item);
  return [...asks, ...reviews];
}

/**
 * Whether a Mate's sign-in stands among what waits on the viewer, so its project's card asks it in
 * Needs you with its press (`projectWaits`): its own, or a change of its whose press is its Sign in.
 * The Mate's own row then says nothing of it.
 */
export function signInAsked(items: ReadonlyArray<WaitingItem>, projectId: string): boolean {
  return items.some(
    (item) =>
      isMateWait(item) &&
      item.mate.projectId === projectId &&
      (item.kind === "sign-in" || item.mate.change?.signIn === true),
  );
}

/** A project wait as the one list's item, for its words (`waitingPhrase`, `waitLabel`). */
function waitingItemOf(wait: Exclude<ProjectWait, { readonly kind: "hold" }>): WaitingMateItem {
  return wait.kind === "review"
    ? { kind: "change", key: wait.key, mate: wait.mate }
    : { kind: wait.ask, key: wait.key, mate: wait.mate };
}

/**
 * A wait in words, beside its verb: what waits, said from the Mate — "Juno asks: …", "Tess has a
 * plan for you to accept". The menu leads with the verb ("Answer Juno") because its rows carry no
 * button; here the button says it (`waitLabel`, the one table), so the line does not repeat it.
 */
export function projectWaitWords(wait: ProjectWait): {
  readonly text: string;
  readonly verb: string;
} {
  // The card is the project: the hold says its cause and what it holds, its press frees them all.
  if (wait.kind === "hold")
    return {
      text: `${wait.entry.hold.cause} · ${String(wait.entry.items.length)} changes wait`,
      verb: wait.entry.word,
    };
  const item = waitingItemOf(wait);
  const { name, text } = wait.mate;
  const verb = waitLabel(item);
  if (wait.kind === "review") {
    if (wait.change?.line !== undefined) return { text: `${name}: ${wait.change.line}`, verb };
    const work = reviewWork(wait.mate.reviewCounts);
    return {
      text: !work.single
        ? `${work.words} from ${name} ready`
        : wait.change === undefined
          ? `A ${work.words} from ${name} ready`
          : `${name}'s ${work.words}: ${wait.change.title}`,
      verb,
    };
  }
  switch (wait.ask) {
    case "question":
      return {
        text:
          mateStartQuestion(wait.mate.startQuestion === true ? "start" : undefined, true, name)
            ?.title ?? (text === undefined ? `${name} asks you` : `${name} asks: ${text}`),
        verb,
      };
    case "plan":
      return { text: `${name} has a plan for you to accept`, verb };
    case "failed":
      return {
        text: organizationKeyRefused(wait.mate.error)
          ? `${name}'s API key was refused`
          : `${name} failed`,
        verb,
      };
    case "sign-in":
      return { text: needsSignIn(name), verb };
    case "replied":
      return { text: text === undefined ? `${name} replied` : `${name} replied · ${text}`, verb };
  }
}

/** A wait's verb named for a screen reader: whose, and in which project. */
export function projectWaitLabel(wait: ProjectWait, project: string): string {
  if (wait.kind === "hold") return wait.entry.phrase;
  const { name } = wait.mate;
  if (wait.kind === "review") {
    const work = reviewWork(wait.mate.reviewCounts);
    const who = work.single ? `${name}'s ${work.words}` : `${work.words} from ${name}`;
    return `${changeNeedPhrase(waitingItemOf(wait), who)} in ${project}`;
  }
  switch (wait.ask) {
    case "question":
      return `Answer ${name} in ${project}`;
    case "plan":
      return `See ${name}'s plan in ${project}`;
    case "failed":
      return organizationKeyRefused(wait.mate.error)
        ? `See why ${name} stopped in ${project}`
        : `Ask ${name} to fix it in ${project}`;
    case "sign-in":
      return `Sign ${name} in, in ${project}`;
    case "replied":
      return `Open ${name}'s reply in ${project}`;
  }
}

/**
 * A broken place as what waits on the viewer: production down, its release or deploy failed — in
 * its own words, and the one verb: their Mate asked to fix it, or, with no Mate of theirs there,
 * the place's page, which says why.
 */
export function placeFixWords(
  line: Pick<PlaceLine, "kind" | "name" | "dot" | "words">,
  fixer: string | undefined,
  project: string,
): { readonly text: string; readonly verb: string; readonly label: string } {
  const place = placeLabel(line);
  const what = line.words[0];
  const text = line.dot === "down" || what === undefined ? `${place} is down` : `${place}: ${what}`;
  return fixer === undefined
    ? { text, verb: "See why", label: `See why in ${project}'s ${place.toLowerCase()}` }
    : {
        text,
        verb: `Ask ${fixer} to fix it`,
        label: `Ask ${fixer} to fix ${place.toLowerCase()} in ${project}`,
      };
}

/** At most this many Mates stand on a card; past it the quiet ones fold. */
const CARD_MATES_SHOWN = 4;

/** A place's dot: green running, amber failed, red down, blue releasing, hollow when none. */
export type PlaceDot = "running" | "failed" | "down" | "releasing" | "none" | "unknown";

/** One line at a card's foot: a place the code runs, by its name, in plain words, and its door. */
export interface PlaceLine {
  readonly git?: import("@t3tools/client-runtime/zerops").GitDelivery;
  /** Its Zerops project, where it has one. */
  readonly projectId: string | undefined;
  readonly kind: "production" | "stage";
  /** The Stage words and their offered check, from the shared place line. */
  readonly stageStanding?: ReturnType<typeof placeStandingLine> | undefined;
  /** What its row calls it: a stage by its own name, production "prod", as the menu's road does. */
  readonly name: string;
  readonly dot: PlaceDot;
  /** Said one after the other, `·` between. */
  readonly words: ReadonlyArray<string>;
  /** Something is wrong there or on its way: its panel says what, and what to do. */
  readonly trouble: boolean;
  /** Its public addresses, one per service it serves, opened beside the page; none where none. */
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly addressVersion?: PlaceVersionLine | undefined;
  /** A run under way: its step of its steps, drawn with its meter and clock (`RunMeter`). */
  readonly run?: { readonly done: number; readonly total: number } | undefined;
  /** A wait it is in, whose clock counts from here (wall ms). */
  readonly clock?: { readonly since: number } | undefined;
  /**
   * It exists and nothing was deployed there yet, or it does not exist: its panel says its name and
   * its line alone — no services shown as up, no address doors (the live audit, 2026-10-28: an
   * empty production stood with green service dots and *Manage addresses*).
   */
  readonly nothingDeployed?: true | undefined;
}

const PRODUCTION_DOT: Record<ProductionStanding["kind"], PlaceDot> = {
  none: "none",
  offered: "none",
  live: "running",
  releasing: "releasing",
  failed: "failed",
  stalled: "failed",
  outside: "none",
  down: "down",
  stopped: "none",
  creating: "unknown",
  unknown: "unknown",
};

/**
 * A Stage being made, as its row says it with Production's run line: Being created, its step of
 * four on a meter, and its clock from HQ's acceptance of that Stage's own creation
 * (`stageMaking`; none before HQ says one). Stages created side by side each count their own.
 */
export function stageMakingLine(
  making: { readonly at: number | undefined },
  creation: { readonly acceptedAt: string } | undefined,
): Pick<PlaceLine, "words" | "run" | "clock"> {
  const since = creation === undefined ? Number.NaN : Date.parse(creation.acceptedAt);
  return {
    words: [STAGE_SETTING_UP],
    ...(making.at === undefined ? {} : { run: { done: making.at + 1, total: STAGE_MADE_STEPS } }),
    ...(Number.isFinite(since) ? { clock: { since } } : {}),
  };
}

/**
 * A Stage HQ still sets up while its birth has ended and its first deploy has not started: that
 * Stage's own creation (`stageMaking`, `going`) still runs, and the Stage has no
 * deploy yet — its key held or its deploy awaited. It stays Being created at the deploy's step, never
 * "awaits a deploy key" for those seconds (walk of 12-20: frames flipped Being created 2 of 4 ->
 * Not deployed yet, Stage awaits a deploy key -> Being created 3 of 4).
 */
export function setupHolds(
  stop: {
    readonly firstDeploy?: { readonly kind: string } | undefined;
    readonly birth?: { readonly ended: boolean } | null | undefined;
    readonly state?: string;
  },
  going: boolean,
): { readonly at: number } | undefined {
  const first = stop.firstDeploy?.kind;
  // Its row came before HQ's word of its birth: still its first step, never "Checking what runs
  // here…" between two Being created (frames of 12-20, Karel 14:07: the row from the press on).
  if (first === undefined && stop.birth == null && stop.state === "checking")
    return going ? { at: 0 } : undefined;
  if (first !== "held" && first !== "awaited" && first !== "on-its-way") return undefined;
  return going ? { at: 2 } : undefined;
}

/** Project cards place the shared Stage words beside their existing dot and address door. */
function stagePlaceLine(
  stop: GroupFlowStop,
  addresses: ReadonlyArray<AppAddress>,
  chip: ProductionChip | undefined,
  down: ReadonlyArray<string>,
  pending: boolean | undefined,
  read: CanonicalProjectFlow | undefined,
): PlaceLine {
  const base = { projectId: stop.id, kind: "stage" as const, name: stop.name, addresses };
  // Being made: it says so and how far, as its page does, from the press until it runs — never
  // "Checking what runs here…" with a grey dot (Karel, 12-20: "nevidím, že se něco děje").
  const creation = read?.stageMaking?.[stop.id];
  const making = stop.beingMade ?? setupHolds(stop, creation?.going === true);
  if (making !== undefined && chip?.state !== "down")
    return {
      ...base,
      dot: "releasing",
      // Its step of four with Production's meter and clock: the row has no room for the step's
      // words, which its modal and page say. The clock counts from HQ's acceptance of its set-up.
      ...stageMakingLine(making, creation),
      trouble: false,
      nothingDeployed: true,
    };
  const serviceState =
    chip?.state === "down" || chip?.state === "stopped" || chip?.state === "unverified"
      ? chip.state
      : undefined;
  const standing = stageStanding(read, undefined, { stop, serviceState, readLine: chip?.readLine });
  const line = placeStandingLine(
    { kind: "stage", name: stop.name, addresses, standing },
    { kind: "board", canAdd: false },
  );
  const dot: PlaceDot =
    serviceState === "down"
      ? "down"
      : line?.tone === "failed"
        ? "failed"
        : line?.tone === "busy"
          ? "releasing"
          : serviceState === "unverified" || stop.state === "checking"
            ? "unknown"
            : serviceState === "stopped" || stop.git !== undefined || stop.state === "empty"
              ? "none"
              : "running";
  if (dot === "running" && addressComing({ addresses: stop.addresses.length, pending }))
    return { ...base, dot: "unknown", words: ["Turning its address on…"], trouble: false };

  const words = line === undefined ? [] : [line.text];
  if (dot === "running" && pending === false && stop.addresses.length === 0)
    words.push("No public address yet");
  if (dot === "down" && down.length > 0) words.push(`${listWords(down)} failed`);
  return {
    ...base,
    ...(stop.git === undefined ? {} : { git: stop.git }),
    dot,
    words,
    stageStanding: line,
    trouble: dot === "failed" || dot === "down",
    nothingDeployed: stop.state === "empty" && stop.git === undefined ? true : undefined,
  };
}

/**
 * A card's places in the order the code travels: every stage by its name, then production — each
 * how it is and where it is (the owner, 2026-10-11: the overview showed production alone, and
 * everything else was a click or more away). Production is always said — "Not added" where there
 * is none, "Not released yet" where nothing runs in it — so every card ends on it.
 */
export function placeLines(input: {
  readonly flow: Pick<GroupFlow, "production" | "stages"> &
    Partial<Pick<GroupFlow, "unreadStages">>;
  readonly read?: CanonicalProjectFlow | undefined;
  readonly addresses?: ReadonlyArray<AppAddress> | undefined;
  readonly versions?: ReadonlyArray<PlaceVersionLine> | undefined;
  /** Each place's line (`placeLine`); `undefined` while unread. */
  readonly lines?: PlaceLineRead | undefined;
}): ReadonlyArray<PlaceLine> {
  const { production, stages } = input.flow;
  const addressesOf = (kind: PlaceLine["kind"], environmentId: string | undefined) =>
    input.addresses?.filter(
      (address) => address.kind === kind && address.environmentId === environmentId,
    ) ?? [];
  const versionOf = (kind: PlaceLine["kind"], environmentId: string | undefined) =>
    input.versions?.find(
      (version) => version.kind === kind && version.environmentId === environmentId,
    );
  const factsOf = (stopId: string | undefined) =>
    stopId === undefined ? undefined : input.lines?.places[stopId];
  const downOf = (stopId: string | undefined) => factsOf(stopId)?.down ?? [];
  const staged: ReadonlyArray<PlaceLine> = [
    ...stages.map((stop) => ({
      ...stagePlaceLine(
        stop,
        addressesOf("stage", stop.id),
        factsOf(stop.id)?.chip,
        downOf(stop.id),
        factsOf(stop.id)?.addressPending,
        input.read,
      ),
      addressVersion: versionOf("stage", stop.id),
    })),
    ...(input.flow.unreadStages ?? []).map((name): PlaceLine => ({
      kind: "stage",
      name,
      projectId: undefined,
      addresses: [],
      dot: "unknown",
      words: [UNREAD_ENVIRONMENT_LINE],
      trouble: false,
    })),
  ];
  const stop = "stop" in production ? production.stop : undefined;
  const addresses = addressesOf("production", stop?.id);
  const productionLine = productionStanding({
    ...input.read?.productionRelease,
    production,
    chip: input.lines?.production,
    rollsBackTo: input.read?.productionRelease?.rollsBackTo ?? input.lines?.rollsBackTo,
  });
  const git = stop?.git;
  const dot: PlaceDot =
    git === undefined
      ? PRODUCTION_DOT[productionLine.kind]
      : git.standing === "pushing"
        ? "releasing"
        : git.blocked || git.standing === "partly"
          ? "failed"
          : "none";
  const down = downOf(stop?.id);
  // A release on its way draws the meter and clock its first one drew (Karel 12-20 15:53).
  const run = productionLine.kind === "releasing" ? input.read?.productionRun : undefined;
  const words = [productionLine.text];
  if (productionLine.byline !== undefined) words.push(productionLine.byline);
  if (dot === "down")
    words.push(down.length === 0 ? "its services failed" : `${listWords(down)} failed`);
  return [
    ...staged,
    {
      kind: "production",
      name: "prod",
      projectId: stop?.id,
      ...(git === undefined ? {} : { git }),
      addresses,
      addressVersion: versionOf("production", stop?.id),
      dot,
      words,
      trouble: dot === "failed" || dot === "down",
      nothingDeployed: productionLine.kind === "none" ? true : undefined,
      ...(run === undefined ? {} : { run: run.meter }),
      ...(run?.since === undefined ? {} : { clock: { since: run.since } }),
    },
  ];
}

/** What a place is called on its card: production in full, a stage by its own name, capitalised. */
export function placeLabel(line: Pick<PlaceLine, "kind" | "name">): string {
  return environmentTitle(line.kind, line.name);
}

/** The release a card offers: how many changes, where they were tested, what production runs. */
export interface CardReady {
  readonly changeCount: number;
  readonly count: number;
  readonly atLeast: boolean;
  /** The stage they were tested on; `undefined` where the project has none. */
  readonly stage: string | undefined;
  /** What production runs now; `undefined` where nothing is released yet. */
  readonly from: string | undefined;
}

/**
 * A release ready to go, wherever the release gate offers one — beside a production whose last
 * release failed too (D28): releasing the fix is how it is mended. Never while one is on its way.
 */
export function cardReady(flow: Pick<GroupFlow, "production" | "mainStages" | "main">) {
  const { production } = flow;
  const { releaseSummary } = flow.main;
  const offered =
    production.kind === "ready-to-release" ||
    (production.kind === "deploy-failed" && production.candidate !== undefined);
  if (!offered || releaseSummary === undefined) return undefined;
  return {
    count: releaseSummary.total,
    changeCount: releaseSummary.changeCount,
    atLeast: releaseSummary.atLeast,
    stage: flow.mainStages?.[0]?.name,
    from: production.stop.version?.label,
  } satisfies CardReady;
}

/**
 * Whether production's panel offers its history: once production runs a release. Before, there is
 * no history to open, and a first release on its way gets it with the rest of its result — it came
 * 6 s into the run's first release and pushed the domain's door 72 px aside.
 */
export function historyOffered(input: {
  readonly releases: number;
  readonly runs: boolean;
}): boolean {
  return input.releases > 0 && input.runs;
}

/**
 * The tag of the release production runs: one that has landed. A release on its way (`inFlight`)
 * has not, even once production's services name its commit; a first release on its way names none
 * and a second keeps the first.
 */
export function releaseProductionRuns(
  releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "standing">>,
  inFlight: string | undefined,
): string | undefined {
  return releases.find((release) => release.standing === "live" && release.tag !== inFlight)?.tag;
}

/**
 * What a Mate waiting on the viewer is lifted onto a card with, and its buttons — one, by the
 * menu's order (`waitingKindOf`): its error, its plan, then its question. A change waiting for
 * the viewer's review stands in Needs you, never as a lift.
 */
type MateLift =
  /** Accept, and Ask <Mate> to change it */
  | { readonly kind: "plan" }
  /** Answer… */
  | { readonly kind: "question" }
  /** Ask <Mate> to fix it */
  | { readonly kind: "fix" };

/** A Mate nobody has asked anything, its conversations read: the menu row's words for it. */
const NOTHING_ASKED_YET = "Nothing asked yet";

/** A Mate's two lines on a card: the menu row's words, and what lifts it. */
export interface CardMateReading {
  /** Its second line; `undefined` while words are on their way (the line keeps its place). */
  readonly text: string | undefined;
  readonly tone: "muted" | "ink" | "failed";
  readonly lift: MateLift | undefined;
}

/**
 * What a Mate's card row says: the words its menu row says (`mateRowView`), the question in ink
 * and an error in red; lifted with its buttons only where it waits on the viewer — its error, its
 * plan or its question, in that order, the one the menu's waiting list ranks by (`waitingKindOf`).
 */
export function cardMateReading(input: {
  readonly view: Pick<MateRowView, "state" | "ask" | "reply">;
  readonly question: MateAttentionQuestion["kind"] | undefined;
  /** Its conversations are read: none asked is then a fact the line says, as the menu's does. */
  readonly read?: boolean | undefined;
  /** The menu row's line 2 for it (`cardSecondWords`): said wherever nothing lifts it. */
  readonly line?: { readonly text: string | undefined; readonly tone: CardMateReading["tone"] };
}): CardMateReading {
  const { view, question } = input;
  const reply = view.reply;
  const said =
    reply?.kind === "words"
      ? { text: reply.text, tone: reply.tone }
      : reply?.kind === "live"
        ? { text: reply.words, tone: "muted" as const }
        : reply === undefined
          ? { text: view.ask, tone: "muted" as const }
          : { text: undefined, tone: "muted" as const };
  const text =
    said.text === undefined && reply === undefined && view.ask === undefined && input.read === true
      ? NOTHING_ASKED_YET
      : said.text;
  const tone = said.tone === "failed" ? "failed" : said.tone === "ink" ? "ink" : "muted";
  // What waits is ranked by the menu's one order (`waitingKindOf`); `change` and `sign-in` it
  // never returns here.
  const liftOf = (kind: WaitingKind): MateLift | undefined => {
    switch (kind) {
      case "failed":
        return { kind: "fix" };
      case "plan":
        return { kind: "plan" };
      case "question":
        return { kind: "question" };
      case "change":
      case "sign-in":
        return undefined;
    }
  };
  const lift = question === undefined ? undefined : liftOf(waitingKindOf(question));
  if (lift === undefined && input.line !== undefined)
    return { text: input.line.text, tone: input.line.tone, lift };
  return {
    text,
    tone: lift !== undefined && tone === "muted" ? "ink" : tone,
    lift,
  };
}

/**
 * The menu row's line 2 (`mateLineOf`) in words, as a card draws it: the same words in the
 * same ink, so a Mate says the same in both places.
 */
export function cardSecondWords(input: {
  readonly second: MateRowSecond;
  readonly reply: MateRowReply;
  readonly askLine: MateRowAskLine;
  /** When a paused Mate picks up again, as the person reads a time. */
  readonly pausedUntil: (at: string) => string;
}): { readonly text: string | undefined; readonly tone: CardMateReading["tone"] } {
  const { second, reply, askLine } = input;
  const muted = (text: string | undefined) => ({ text, tone: "muted" as const });
  switch (second.kind) {
    case "coming":
    case "none":
      return muted(undefined);
    case "deleting":
      return muted(second.text);
    case "deletion-failed":
    case "move-failed":
    case "restart-failed":
    case "mate-change-failed":
    case "handover-failed":
      return { text: second.text, tone: "failed" };
    case "moving":
    case "move-stopped":
    case "moved":
    case "restarting":
    case "updating":
    case "motion":
    case "mate-changing":
    case "handing-over":
    case "stop":
      return muted(second.text);
    case "outside":
      return muted(NOT_IN_HQ_LINE);
    case "no-container":
      return muted(NO_CONTAINER_LINE);
    case "sign-in":
      // A sign-in the viewer owes stands in the card's Needs you with its press: the Mate's line
      // says its own last words, never the ask again.
      if (askLine?.kind !== "sign-in") return muted(undefined);
      return askLine.waitsOnViewer
        ? muted(replyText(reply))
        : { text: askLine.text, tone: "muted" };
    case "reply": {
      const text = replyText(reply);
      const tone = second.tone === "failed" ? "failed" : second.tone === "ink" ? "ink" : "muted";
      return {
        text: second.task === undefined || text === undefined ? text : `${second.task} · ${text}`,
        tone,
      };
    }
    case "crew":
      return muted(`${second.name}: ${second.words}`);
    case "paused":
      return muted(`Paused until ${input.pausedUntil(second.until)}`);
    case "task":
      return second.on ? { text: second.text, tone: "ink" } : muted(second.text);
    case "ask":
      if (askLine === undefined || askLine.kind === "sign-in") return muted(undefined);
      if (askLine.kind === "nothing-asked") return muted(NOTHING_ASKED_YET);
      if (askLine.kind === "draft") {
        return muted(askLine.text === undefined ? undefined : `Draft: ${askLine.text}`);
      }
      return muted(askLine.by === undefined ? askLine.text : `${askLine.by}: ${askLine.text}`);
  }
}

/** What the Mate said last, as its line quotes it. */
const replyText = (reply: MateRowReply): string | undefined =>
  reply?.kind === "words" ? reply.text : reply?.kind === "live" ? reply.words : undefined;

/** An open change the Mate's card can show. */
function mateOpenChange(
  flow: Pick<GroupFlow, "pullRequests">,
  mateProjectId: string,
): FlowPullRequest | undefined {
  return flow.pullRequests.find(({ pull }) => {
    const step = flowWorkStep(pull);
    return (
      pull.kind === "code" &&
      pull.mateProjectId === mateProjectId &&
      step.cell !== "unknown" &&
      step.state !== "ended" &&
      step.state !== "merged" &&
      step.state !== "live"
    );
  })?.pull;
}

/** A Mate with something to show stays out of the fold: at work, failed, asking, or a change. */
export function mateIsLoud(mate: GroupFlowMate, flow: Pick<GroupFlow, "pullRequests">): boolean {
  return (
    mate.working === true ||
    mate.failed === true ||
    mate.waiting ||
    mate.coming !== undefined ||
    mateOpenChange(flow, mate.projectId) !== undefined
  );
}

/** Keep the person's order; past `max`, the quiet ones fold. */
export function foldMates<M>(
  mates: ReadonlyArray<M>,
  loud: (mate: M) => boolean,
  max: number = CARD_MATES_SHOWN,
): { readonly shown: ReadonlyArray<M>; readonly folded: ReadonlyArray<M> } {
  if (mates.length <= max) return { shown: mates, folded: [] };
  const keep = new Set(mates.filter(loud));
  for (const mate of mates) {
    if (keep.size >= max) break;
    keep.add(mate);
  }
  return {
    shown: mates.filter((mate) => keep.has(mate)),
    folded: mates.filter((mate) => !keep.has(mate)),
  };
}

/** One of a card's latest changes: open, with what stops it; or merged, with where it went. */
export interface CardChange {
  readonly pull: FlowPullRequest;
  readonly open: boolean;
  /**
   * "Ready to merge", what stops it; "In v1.0.4", "On stage", "Deploying to stage…", "Not released
   * yet", "Merged"; where its application's Production takes it for a setup change (`setupMergedWhere`).
   */
  readonly words: string;
  /** Its words' tone: the change state's for an open one; quiet for a merged one. */
  readonly tone: ServiceStatusToneId;
  /** When it last moved: updated while open, merged once landed. */
  readonly at: string | undefined;
  /** Where a merged one went, which its `words` say (`mergedChangeWords`). */
  readonly where?: MergedChangeWhere | undefined;
  /**
   * A setup change waiting for a person: its row reads what it does from its review
   * (`setupChangeWords`), its `words` until then.
   */
  readonly setup?: true;
  readonly standing?: ChangeStandingLine | undefined;
}

const newestFirst = (left: string | undefined, right: string | undefined) =>
  (right ?? "").localeCompare(left ?? "");

/** A mergeable recipe change has a setup row of its own. */
function setupChangeWaits(pull: FlowPullRequest): boolean {
  return pull.kind === "recipe" && pull.standing?.change?.kind === "mergeable";
}

/**
 * What a waiting setup change does, by what its review reads of it (`recipeReach`, from the files
 * HQ recorded): "Changes how Stage is built". Never guessed from which environments exist: until its
 * files are read, or where it changes none of them, it changes the project's setup.
 */
function setupChangeWords(reach: RecipeReach | undefined): string {
  const stages = reach?.stages ?? 0;
  if (stages > 0 && reach?.production === true)
    return oneOrMany(
      stages,
      "Changes how Stage and Production are built",
      "Changes how the stages and Production are built",
    );
  if (stages > 0)
    return oneOrMany(stages, "Changes how Stage is built", "Changes how the stages are built");
  if (reach?.production === true) return "Changes how Production is built";
  return "Changes the project's setup";
}

/** Recent changes, with merged placement from the Work verdict for each change. */
export function cardChanges(input: {
  readonly open: ReadonlyArray<FlowPullRequest>;
  readonly merged: ReadonlyArray<FlowPullRequest>;
  readonly limit: number;
  /** The application's Production (`appProductionOf`), which says where a merged setup change goes. */
  readonly production: AppProduction | undefined;
}): ReadonlyArray<CardChange> {
  const open = input.open
    .toSorted((left, right) => newestFirst(left.updatedAt, right.updatedAt))
    .map((pull): CardChange => {
      const setup = setupChangeWaits(pull);
      const standing = flowStandingLine(pull);
      return {
        pull,
        open: true,
        words: setup ? setupChangeWords(undefined) : (standing?.words ?? "Open"),
        tone: standing?.ink ?? "off",
        at: pull.updatedAt,
        ...(setup ? { setup: true as const } : {}),
        standing,
      };
    });
  const merged = input.merged
    .filter((pull) => pull.mergedAt !== undefined)
    .toSorted((left, right) => newestFirst(left.mergedAt, right.mergedAt))
    .map((pull): CardChange => {
      // A setup change says where Production takes it until a release took it live.
      const placed = mergedWorkPlace(pull);
      const where: MergedChangeWhere =
        pull.kind === "recipe" && placed.kind !== "live" && placed.kind !== "released"
          ? {
              kind: "setup",
              production: input.production,
              merged: { setup: pull.work?.setup, reach: pull.work?.reach },
            }
          : placed;
      return {
        pull,
        open: false,
        words: mergedChangeWords(where),
        // Merged and not where it should run next: the one merged row that is not calm.
        tone: where.kind === "failed-on-stage" ? "failed" : "off",
        at: pull.mergedAt,
        where,
      };
    });
  return [...open, ...merged].slice(0, input.limit);
}

/**
 * Every Stage HQ removes now said so on its line (`stageRemovingLine`), keyed by its environment
 * as `stagesBeingRemoved` answers: the one place a surface's lines take it from, so the card, the
 * project page, the menu and the place's own page say the same at the same moment.
 */
export function withStagesRemoving(
  lines: ReadonlyArray<PlaceLine>,
  removing: Readonly<Record<string, number | null>>,
): ReadonlyArray<PlaceLine> {
  return lines.map((line) =>
    (line.kind === "stage" || line.kind === "production") &&
    line.projectId !== undefined &&
    line.projectId in removing
      ? stageRemovingLine(line, removing[line.projectId] ?? undefined)
      : line,
  );
}

/**
 * A place under way, being created or removed: its line is then what its own page says at its
 * head, in place of its state pill, its verdict and what Zerops runs (Karel, 12-20 11:52: the
 * Stage's page read "Unknown · project Deleting" and "Running now: Delete" while its row said
 * Being removed).
 */
export function placeUnderWay(line: Pick<PlaceLine, "kind" | "run" | "words">): boolean {
  // Production's run is a release into a place that runs meanwhile, never its making.
  return (
    (line.kind === "stage" && line.run !== undefined) ||
    line.words[0] === STAGE_BEING_REMOVED ||
    line.words[0] === STAGE_SETTING_UP
  );
}

/**
 * Lines under way keep how far they got and their clock: a Stage being created counts from HQ's
 * set-up, and when that set-up ends at 3 of 4 its clock stays until the Stage is up; its step never
 * goes back when HQ's evidence and the deploy's take turns (walk of 12-20 on web 1584: 1 of 4 0:38,
 * 3 of 4 0:42, 2 of 4 0:52, then 3 of 4 with no clock). `held` is the memory of every surface
 * that draws the line, by place and words; a place's id is never another place's, and a surface
 * with a thinner read (the menu's) that does not see it under way does not erase it.
 */
export function withHeldProgress(
  lines: ReadonlyArray<PlaceLine>,
  held: Map<string, HeldProgress>,
): ReadonlyArray<PlaceLine> {
  return lines.map((line) => {
    if (line.projectId === undefined || !placeUnderWay(line)) return line;
    const key = `${line.projectId}:${line.words[0] ?? ""}`;
    const was = held.get(key) ?? {};
    const now: HeldProgress = {
      since: was.since ?? line.clock?.since,
      run:
        line.run === undefined || (was.run !== undefined && was.run.done > line.run.done)
          ? was.run
          : line.run,
    };
    held.set(key, now);
    return {
      ...line,
      ...(now.run === undefined ? {} : { run: now.run }),
      ...(line.clock !== undefined || now.since === undefined
        ? {}
        : { clock: { since: now.since } }),
    };
  });
}

/** What a place under way once said of itself (`withHeldProgress`). */
export interface HeldProgress {
  readonly since?: number | undefined;
  readonly run?: PlaceLine["run"] | undefined;
}

/** A Stage's line while HQ removes it, on every device: busy, its words, its clock from HQ's `acceptedAt`. */
export function stageRemovingLine(line: PlaceLine, since: number | undefined): PlaceLine {
  return {
    ...line,
    dot: "releasing",
    words: [STAGE_BEING_REMOVED],
    trouble: false,
    // Being removed says itself and its clock: no version, moment or address beside it (walk of
    // 12-20: Production's head read "Being removed v0.1.1 · 11:08 AM 0:01 weather-….app").
    addressVersion: undefined,
    // Nor its address, which carries that line too (walk of 12-20 on web 1581).
    addresses: [] satisfies PlaceLine["addresses"],
    clock: since === undefined ? undefined : { since },
  };
}
