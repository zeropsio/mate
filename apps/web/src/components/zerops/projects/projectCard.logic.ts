import { namedWorkRow, workStep } from "@t3tools/client-runtime/zerops/work/workStep";
import { STAGE_BEING_REMOVED } from "~/zerops/useStageRemoval";
/**
 * What a project's card on the overview says: its Mates, what each was asked over its answer, and
 * its places — previews, stages, production — each what runs there, since when, or what went wrong.
 *
 * The card says what the menu says: a Mate's words and time are its menu row's
 * (`mateRowView`). Place wording comes from the client runtime.
 *
 * Pure: no React, no clock of its own.
 */
import { listWords } from "@t3tools/shared/listWords";
import {
  addressComing,
  STAGE_MADE_STEPS,
  STAGE_SETTING_UP,
  unnamedStandingReader,
  type FlowPullRequest,
  type GroupFlow,
  type GroupFlowMate,
  type GroupFlowStop,
} from "@t3tools/client-runtime/zerops";
import { UNREAD_ENVIRONMENT_LINE } from "@t3tools/client-runtime/zerops/hq";
import {
  placeStands,
  stageStanding,
  type CanonicalProjectFlow,
} from "@t3tools/client-runtime/data";
import {
  environmentTitle,
  placeStandingLine,
  productionStanding,
  type ProductionStanding,
} from "@t3tools/client-runtime/zerops/work/placeLine";

import type {
  PlaceLineRead,
  ProductionChip,
  AppAddress,
  PlaceVersionLine,
} from "@t3tools/client-runtime/data/projections/place";
import type { MateRowAskLine, MateRowReply, MateRowSecond } from "../SidebarMateRow.logic";
import { mateKeyRefusedLine } from "@t3tools/client-runtime/zerops/candidates";
import { MATE_MOVED_AWAY_LINE, MOVED_AWAY } from "@t3tools/client-runtime/zerops/movedAway";
import { WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { NOT_IN_HQ_LINE } from "../ZeropsProjectRow.logic";

/** At most this many Mates stand on a card; past it the quiet ones fold. */
const CARD_MATES_SHOWN = 4;

/** The stops Zerops can still be asked about here: a moved one has no read to run again. */
export const readableStops = <S extends { readonly movedAway?: true | undefined }>(
  stops: ReadonlyArray<S>,
): ReadonlyArray<S> => stops.filter((stop) => stop.movedAway !== true);

/** A place's dot: green running, amber failed or missing a value, red down, blue releasing, hollow when none. */
export type PlaceDot = "running" | "failed" | "lacking" | "down" | "releasing" | "none" | "unknown";

/** One line at a card's foot: a place the code runs, by its name, in plain words, and its door. */
export interface PlaceLine {
  readonly git?: import("@t3tools/client-runtime/zerops").GitDelivery;
  /** Its Zerops project, where it has one. */
  readonly projectId: string | undefined;
  /** Another organization has its project now: no Vault or address of it opens here. */
  readonly movedAway?: true | undefined;
  readonly kind: "production" | "stage";
  /** The Stage words and their offered check, from the shared place line. */
  readonly stageStanding?: ReturnType<typeof placeStandingLine> | undefined;
  /** A running Stage's words where a service runs another version than HQ last put there. */
  readonly byHand?: string | undefined;
  /** What its row calls it: a stage by its own name, production "prod", as the menu's road does. */
  readonly name: string;
  readonly dot: PlaceDot;
  /** Its chip's state, where the shared place line answers it: what its row offers goes by it. */
  readonly state?: ProductionChip["state"] | undefined;
  /** The values a Stage waits for, whatever word its chip takes: its row offers *Add value*. */
  readonly lacks?: ProductionChip["lacks"];
  /** Said one after the other, `·` between. */
  readonly words: ReadonlyArray<string>;
  readonly second?: string | undefined;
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
  "moved-away": "none",
  moving: "releasing",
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

export function placeLineStatus(chip: ProductionChip, name: string) {
  const { state, second } = placeStands(chip, name);
  const dot: PlaceDot =
    chip.state === "down"
      ? "down"
      : state.tone === "danger"
        ? "failed"
        : state.tone === "warning"
          ? "lacking"
          : state.tone === "info"
            ? "releasing"
            : state.tone === "success"
              ? "running"
              : chip.state === "empty" || chip.state === "stopped"
                ? "none"
                : "unknown";
  return {
    dot,
    state: chip.state,
    lacks: chip.lacks,
    words:
      second === undefined || (chip.state === "releasing" && chip.lacks !== undefined)
        ? [state.word]
        : [state.word, second],
    second: chip.state === "releasing" && chip.lacks !== undefined ? second : undefined,
    trouble: dot === "failed" || dot === "down",
    byHand: chip.state === "changed" ? second : undefined,
  };
}

/** What a Stage HQ still sets up reads as between two of its steps, before anything runs on it. */
const BRINGING_UP: ReadonlySet<ProductionChip["state"]> = new Set([
  "creating",
  "unverified",
  "empty",
  "missing-key",
]);

/** Project cards place the shared Stage words beside their existing dot and address door. */
function stagePlaceLine(
  stop: GroupFlowStop,
  addresses: ReadonlyArray<AppAddress>,
  lines: PlaceLineRead | undefined,
  read: CanonicalProjectFlow | undefined,
): PlaceLine {
  const facts = lines?.places[stop.id];
  const chip = facts?.chip;
  const pending = facts?.addressPending;
  const down = facts?.down ?? [];
  const base = {
    projectId: stop.id,
    kind: "stage" as const,
    name: stop.name,
    addresses: chip?.state === "hidden" ? [] : addresses,
  };
  if (chip?.state === "moved-away")
    return {
      ...base,
      addresses: [],
      dot: "none",
      state: chip.state,
      words: [MOVED_AWAY],
      trouble: false,
      nothingDeployed: true,
    };
  // Being made: it says so and how far, as its page does, from the press until it runs — never
  // "Checking what runs here…" with a grey dot (Karel, 12-20: "nevidím, že se něco děje").
  const target = read?.environmentInputs.find(({ id }) => id === stop.id)?.target;
  const creation = target?.kind === "zerops" ? read?.stageMaking?.[target.projectId] : undefined;
  const making = stop.beingMade ?? setupHolds(stop, creation?.going === true);
  if (making !== undefined && (chip === undefined || BRINGING_UP.has(chip.state)))
    return {
      ...base,
      dot: "releasing",
      // Its step of four with Production's meter and clock: the row has no room for the step's
      // words, which its modal and page say. The clock counts from HQ's acceptance of its set-up.
      ...stageMakingLine(making, creation),
      trouble: false,
      nothingDeployed: true,
    };
  if (chip !== undefined && (chip.state !== "ok" || chip.git !== undefined)) {
    const status = placeLineStatus(chip, environmentTitle("stage", stop.name));
    if (chip.state === "down" && down.length > 0) status.words.push(`${listWords(down)} failed`);
    return {
      ...base,
      ...status,
      ...(chip.git === undefined ? {} : { git: chip.git }),
      // A key gap says nothing of what runs: there the Stage itself says whether anything does.
      nothingDeployed:
        chip.state === "empty" || (keyGapOnLine(chip) && stop.state === "empty") ? true : undefined,
    };
  }
  const { standing, state } = stageStanding(read, undefined, { stop, lines });
  const line = placeStandingLine(
    { kind: "stage", name: stop.name, addresses, standing },
    { kind: "board", canAdd: false },
  );
  const dot: PlaceDot =
    chip !== undefined
      ? placeLineStatus(chip, stop.name).dot
      : state === "down"
        ? "down"
        : line?.tone === "failed"
          ? "failed"
          : line?.tone === "busy"
            ? "releasing"
            : state === "unknown" || state === "checking" || state === "git"
              ? "unknown"
              : state === "running"
                ? "running"
                : "none";

  const words = chip === undefined ? [] : [placeStands(chip).state.word];
  if (line !== undefined && !words.includes(line.text)) words.push(line.text);
  if (dot === "running" && addressComing({ addresses: stop.addresses.length, pending }))
    words.push("Turning its address on…");
  if (dot === "running" && pending === false && stop.addresses.length === 0)
    words.push("No public address yet");
  if (dot === "down" && down.length > 0) words.push(`${listWords(down)} failed`);
  return {
    ...base,
    ...(stop.git === undefined ? {} : { git: stop.git }),
    dot,
    state: chip?.state,
    words,
    stageStanding: line,
    byHand: dot === "running" && standing?.kind === "by-hand" ? line?.text : undefined,
    trouble: dot === "failed" || dot === "down",
    nothingDeployed: stop.state === "empty" && stop.git === undefined ? true : undefined,
  };
}

/**
 * Whether nothing was deployed to Production yet. Its chip says so where it is read; a key gap says
 * nothing of what runs, so there the version it runs decides.
 */
function productionHoldsNothing(
  chip: ProductionChip | undefined,
  standing: ProductionStanding["kind"],
  place: { readonly version?: string | undefined; readonly versionRead?: boolean } | undefined,
): boolean {
  if (chip === undefined) return standing === "none";
  if (chip.state === "empty") return true;
  // A version still unread is no answer: its addresses stand until it is told.
  return keyGapOnLine(chip) && place?.versionRead !== false && place?.version === undefined;
}

/** Whether a place's deploy key is missing or refused: what runs there still runs. */
export function keyGapOnLine(line: Pick<PlaceLine, "state">): boolean {
  return line.state === "missing-key" || line.state === "invalid-key";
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
  const staged: ReadonlyArray<PlaceLine> = [
    ...stages.map((stop) => ({
      ...stagePlaceLine(stop, addressesOf("stage", stop.id), input.lines, input.read),
      movedAway: stop.movedAway,
      addressVersion:
        input.lines?.places[stop.id]?.versionRead === false
          ? undefined
          : versionOf("stage", stop.id),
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
  const productionLine = productionStanding({
    ...input.read?.productionRelease,
    production,
    chip: input.lines?.production,
    rollsBackTo: input.read?.productionRelease?.rollsBackTo ?? input.lines?.rollsBackTo,
  });
  const addresses = productionLine.kind === "moved-away" ? [] : addressesOf("production", stop?.id);
  const git = stop?.git;
  const productionChip = input.lines?.production;
  const ran = stop && input.lines?.places[stop.id];
  const status = productionChip && placeLineStatus(productionChip, "Production");
  const dot: PlaceDot = status?.dot ?? PRODUCTION_DOT[productionLine.kind];
  const down = stop === undefined ? [] : (input.lines?.places[stop.id]?.down ?? []);
  // A release on its way draws the meter and clock its first one drew (Karel 12-20 15:53).
  const run = productionLine.kind === "releasing" ? input.read?.productionRun : undefined;
  const words = status?.words ?? [productionLine.text];
  if (
    status !== undefined &&
    productionLine.kind === "live" &&
    dot === "running" &&
    productionLine.tag !== undefined
  )
    words.push(productionLine.text);
  if (dot === "releasing" && productionLine.byline !== undefined) words.push(productionLine.byline);
  if (dot === "down")
    words.push(down.length === 0 ? "its services failed" : `${listWords(down)} failed`);
  return [
    ...staged,
    {
      kind: "production",
      name: "prod",
      projectId: stop?.id,
      movedAway: stop?.movedAway,
      ...(git === undefined ? {} : { git }),
      addresses: input.lines?.production?.state === "hidden" ? [] : addresses,
      addressVersion:
        stop !== undefined && input.lines?.places[stop.id]?.versionRead === false
          ? undefined
          : versionOf("production", stop?.id),
      dot,
      state: status?.state,
      words,
      trouble: dot === "failed" || dot === "down",
      nothingDeployed:
        productionHoldsNothing(productionChip, productionLine.kind, ran) ||
        productionLine.kind === "moved-away"
          ? true
          : undefined,
      ...(run === undefined ? {} : { run: run.meter }),
      ...(run?.since === undefined ? {} : { clock: { since: run.since } }),
    },
  ];
}

/** What a place is called on its card: production in full, a stage by its own name, capitalised. */
export function placeLabel(line: Pick<PlaceLine, "kind" | "name">): string {
  return environmentTitle(line.kind, line.name);
}

/**
 * A broken place as what waits on the viewer: down, or its release or deploy failed, in its own
 * words, and the one verb: their Mate asked to fix it, or, with no Mate of theirs there, the
 * place's page, which says why.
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
    ? {
        text,
        verb: WORK_PRESS_WORDS.seeWhy,
        label: `See why in ${project}'s ${place.toLowerCase()}`,
      }
    : {
        text,
        verb: WORK_PRESS_WORDS.fix(fixer),
        label: `Ask ${fixer} to fix ${place.toLowerCase()} in ${project}`,
      };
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

/** A Mate nobody has asked anything, its conversations read: the menu row's words for it. */
const NOTHING_ASKED_YET = "Nothing asked yet";

/** A Mate's second line on a card: the menu row's words. */
export interface CardMateReading {
  /** Its second line; `undefined` while words are on their way (the line keeps its place). */
  readonly text: string | undefined;
  readonly tone: "muted" | "ink" | "failed" | "attention";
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
    case "moved-away":
      return muted(MATE_MOVED_AWAY_LINE);
    case "no-container":
      return muted(second.text);
    case "zerops-key-refused":
      return { text: mateKeyRefusedLine(undefined, second.keyWithoutProject), tone: "failed" };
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
    const step = workStep(namedWorkRow(pull), unnamedStandingReader);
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
