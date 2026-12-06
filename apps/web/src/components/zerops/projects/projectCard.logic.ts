import { changeWorkKey, mergedWorkPlace, type AppWorkRead } from "@t3tools/client-runtime/data";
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
import {
  addressComing,
  type AppAddress,
  type AppPlaceVersion,
  flowStandingLine,
  flowWorkStep,
  workChangeTone,
  mateStartQuestion,
  type ChangeStandingLine,
  type FlowPullRequest,
  type FlowReleaseRow,
  type GroupFlow,
  type GroupFlowMate,
  type GroupFlowProduction,
  type GroupFlowStop,
  type RecipeReach,
} from "@t3tools/client-runtime/zerops";
import { UNREAD_ENVIRONMENT_LINE } from "@t3tools/client-runtime/zerops/hq";
import { stageStandingAt, type CanonicalProjectFlow } from "@t3tools/client-runtime/data";
import {
  environmentTitle,
  placeLine,
  productionStanding,
  type ProductionStanding,
} from "@t3tools/client-runtime/zerops/work/placeLine";
import type { MateAttentionQuestion } from "@t3tools/contracts";

import type { ProductionChip } from "../SidebarProductionChip.logic";
import {
  type MateRowAskLine,
  type MateRowReply,
  type MateRowSecond,
  type MateRowView,
} from "../SidebarMateRow.logic";
import { NO_CONTAINER_LINE, NOT_IN_HQ_LINE } from "../ZeropsProjectRow.logic";
import {
  isMateWait,
  reviewWork,
  waitingKindOf,
  waitLabel,
  type WaitingChange,
  type WaitingItem,
  type WaitingKind,
  type WaitingMate,
  type WaitingRelease,
  type WaitLabel,
} from "~/zerops/waiting.logic";
import { mergedChangeWords, type MergedChangeWhere } from "../system/ChangeRow.logic";

/**
 * One thing in a project that waits on the viewer, beside its release: a Mate of theirs that asks
 * (a question, a plan, a run stopped on an error, its agent's sign-in), or its changes waiting for
 * their review.
 */
export type ProjectWait =
  | {
      readonly kind: "ask";
      readonly key: string;
      readonly ask: "question" | "plan" | "failed" | "sign-in";
      readonly mate: WaitingMate;
    }
  | {
      readonly kind: "review";
      readonly key: string;
      readonly mate: WaitingMate;
      /** The change its Mate names, which *Review* opens. */
      readonly change: WaitingChange | undefined;
    };

/**
 * What waits on the viewer in one project, read off the one list (`useViewerWaits`) so the menu,
 * the overview card and the project page say the same: its Mates' asks first, the most urgent,
 * then their changes to review. Its release is `projectReleaseWait`: production's next release,
 * said where production is.
 */
export function projectWaits(input: {
  readonly items: ReadonlyArray<WaitingItem>;
  /** The project's flow: its Mates. */
  readonly flow: Pick<GroupFlow, "mates">;
}): ReadonlyArray<ProjectWait> {
  const mates = new Set(input.flow.mates.map((mate) => mate.projectId));
  const asks: Array<ProjectWait> = [];
  const reviews: Array<ProjectWait> = [];
  for (const item of input.items) {
    // A project's card says what its Mates' conversations wait for; their crews say their own.
    if (!isMateWait(item) || !mates.has(item.mate.projectId)) continue;
    if (item.kind === "change")
      reviews.push({ kind: "review", key: item.key, mate: item.mate, change: item.mate.change });
    else asks.push({ kind: "ask", key: item.key, ask: item.kind, mate: item.mate });
  }
  return [...asks, ...reviews];
}

/** A project's release from Needs you. */
export function projectReleaseWait(
  items: ReadonlyArray<WaitingItem>,
  groupId: string,
  action?: WaitingRelease["action"],
): WaitingRelease | undefined {
  for (const item of items)
    if (
      item.kind === "release" &&
      item.release.groupId === groupId &&
      (action === undefined || item.release.action === action)
    )
      return item.release;
  return undefined;
}

/** A project wait as the one list's item, for its words (`waitingPhrase`, `waitLabel`). */
function waitingItemOf(wait: ProjectWait): WaitingItem {
  return wait.kind === "review"
    ? { kind: "change", key: wait.key, mate: wait.mate }
    : { kind: wait.ask, key: wait.key, mate: wait.mate };
}

/**
 * A wait in words, beside its verb: what waits, said from the Mate — "Juno asks: …", "Tess has a
 * plan for you to approve". The menu leads with the verb ("Answer Juno") because its rows carry no
 * button; here the button says it (`waitLabel`, the one table), so the line does not repeat it.
 */
export function projectWaitWords(wait: ProjectWait): {
  readonly text: string;
  readonly verb: WaitLabel;
} {
  const item = waitingItemOf(wait);
  const { name, text } = wait.mate;
  const verb = waitLabel(item);
  if (wait.kind === "review") {
    if (wait.change?.line !== undefined) return { text: `${name}: ${wait.change.line}`, verb };
    const work = reviewWork(wait.mate.reviewCounts);
    // To a person who cannot merge there it is ready for their ask, never theirs to review.
    const waits = wait.change?.ask === true ? "ready" : "to review";
    return {
      text: !work.single
        ? `${work.words} from ${name} ${waits}`
        : wait.change === undefined
          ? `A ${work.words} from ${name} ${waits}`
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
      return { text: `${name} has a plan for you to approve`, verb };
    case "failed":
      return { text: `${name} stopped on an error`, verb };
    case "sign-in":
      return { text: `${name} waits for your sign-in`, verb };
  }
}

/** A wait's verb named for a screen reader: whose, and in which project. */
export function projectWaitLabel(wait: ProjectWait, project: string): string {
  const { name } = wait.mate;
  if (wait.kind === "review") {
    const work = reviewWork(wait.mate.reviewCounts);
    const who = work.single ? `${name}'s ${work.words}` : `${work.words} from ${name}`;
    return `${waitLabel(waitingItemOf(wait))} ${who} in ${project}`;
  }
  switch (wait.ask) {
    case "question":
      return `Answer ${name} in ${project}`;
    case "plan":
      return `See ${name}'s plan in ${project}`;
    case "failed":
      return `Ask ${name} to fix it in ${project}`;
    case "sign-in":
      return `Sign ${name} in, in ${project}`;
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
  readonly stageStanding?: ReturnType<typeof placeLine> | undefined;
  /** What its row calls it: a stage by its own name, production "prod", as the menu's road does. */
  readonly name: string;
  readonly dot: PlaceDot;
  /** Said one after the other, `·` between. */
  readonly words: ReadonlyArray<string>;
  /** Something is wrong there or on its way: its panel says what, and what to do. */
  readonly trouble: boolean;
  /** Its public addresses, one per service it serves, opened beside the page; none where none. */
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly addressVersion?: AppPlaceVersion | undefined;
  /** A wait it is in, whose clock counts from here (wall ms). */
  readonly clock?: { readonly since: number } | undefined;
  /**
   * It exists and nothing was deployed there yet, or it does not exist: its panel says its name and
   * its line alone — no services shown as up, no address doors (the live audit, 2026-10-28: an
   * empty production stood with green service dots and *Manage addresses*).
   */
  readonly nothingDeployed?: true | undefined;
}

const joined = (names: ReadonlyArray<string>): string =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;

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
  const serviceState =
    chip?.state === "down" || chip?.state === "stopped" || chip?.state === "unverified"
      ? chip.state
      : undefined;
  const standing = serviceState === undefined ? stageStandingAt(read, stop.id) : undefined;
  const line = placeLine(
    {
      kind: "stage",
      name: stop.name,
      addresses,
      standing: standing ?? { kind: "runtime", stop, serviceState, readLine: chip?.readLine },
    },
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
  if (dot === "down" && down.length > 0) words.push(`${joined(down)} failed`);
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
  readonly versions?: ReadonlyArray<AppPlaceVersion> | undefined;
  /** Production's chip as the menu reads it; `undefined` where none was read. */
  readonly chip?: ProductionChip | undefined;
  /** Each stage's own chip, by its project. */
  readonly stageChips?: ReadonlyMap<string, ProductionChip | undefined> | undefined;
  /** The services the platform marks failed, by place. */
  readonly down?: ReadonlyMap<string, ReadonlyArray<string>> | undefined;
  /**
   * Whether each stage has a publication in progress (`publicAccess.pending`),
   * by its project; absent while public access is unread.
   */
  readonly addressPending?: ReadonlyMap<string, boolean> | undefined;
  /** The release on its way to production rolls it back to this one (`FlowRelease.rollbackOf`). */
  readonly rollsBackTo?: string | undefined;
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
  const downOf = (projectId: string | undefined) =>
    (projectId === undefined ? undefined : input.down?.get(projectId)) ?? [];
  const staged: ReadonlyArray<PlaceLine> = [
    ...stages.map((stop) => ({
      ...stagePlaceLine(
        stop,
        addressesOf("stage", stop.id),
        input.stageChips?.get(stop.id),
        downOf(stop.id),
        input.addressPending?.get(stop.id),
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
    chip: input.chip,
    rollsBackTo: input.read?.productionRelease?.rollsBackTo ?? input.rollsBackTo,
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
  const words = [productionLine.text];
  if (productionLine.byline !== undefined) words.push(productionLine.byline);
  if (dot === "down")
    words.push(down.length === 0 ? "its services failed" : `${joined(down)} failed`);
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
  /** Production's last release failed: it still runs `from`. */
  readonly failed: boolean;
  /**
   * What it carries by name, newest first, where HQ read it: its changes' titles, and how many
   * more than those. A release whose changes came by no task names them nowhere else on the Board.
   */
  readonly names?: { readonly subjects: ReadonlyArray<string>; readonly more: number } | undefined;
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
    failed: production.kind === "deploy-failed",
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
 * The platform's build as the card's chip reads it: only where the card's flow says production
 * deploys, so the chip's Releasing and the ready block's leaving are one answer, never a frame apart.
 */
export function productionBuilding<Building>(
  kind: GroupFlowProduction["kind"],
  building: Building | undefined,
): Building | undefined {
  return kind === "deploying" ? building : undefined;
}

/**
 * The tag of the release production runs: one that has landed. A release on its way (`inFlight`)
 * has not, even once production's services name its commit; a first release on its way names none
 * and a second keeps the first.
 */
export function releaseProductionRuns(
  releases: ReadonlyArray<Pick<PanelRelease, "tag" | "standing">>,
  inFlight: string | undefined,
): string | undefined {
  return releases.find((release) => release.standing === "live" && release.tag !== inFlight)?.tag;
}

/**
 * What a Mate waiting on the viewer is lifted onto a card with, and its buttons — one, by the
 * menu's order (`waitingKindOf`): its error, its plan, then its question. A change waiting for
 * the viewer's review stands in Waiting on you, never as a lift.
 */
export type MateLift =
  /** Approve plan, and Change it… */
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
 * The menu row's line 2 (`mateRowSecond`) in words, as a card draws it: the same words in the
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
    case "mate-changing":
    case "handing-over":
    case "stop":
      return muted(second.text);
    case "outside":
      return muted(NOT_IN_HQ_LINE);
    case "no-container":
      return muted(NO_CONTAINER_LINE);
    case "sign-in":
      return askLine?.kind === "sign-in"
        ? { text: askLine.text, tone: askLine.waitsOnViewer ? "ink" : "muted" }
        : muted(undefined);
    case "reply": {
      const text =
        reply?.kind === "words" ? reply.text : reply?.kind === "live" ? reply.words : undefined;
      const tone = second.tone === "failed" ? "failed" : second.tone === "ink" ? "ink" : "muted";
      return {
        text: second.task === undefined || text === undefined ? text : `${second.task} · ${text}`,
        tone,
      };
    }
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

/** An open change the Mate's card can show. */
export function mateOpenChange(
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
   * yet", "Merged"; "Setup files, not part of a release" for a Mate's recipe proposal.
   */
  readonly words: string;
  /** Its words' tone: the change state's for an open one; quiet for a merged one. */
  readonly tone: ReturnType<typeof workChangeTone>;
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
export function setupChangeWords(reach: RecipeReach | undefined): string {
  const stages = reach?.stages ?? 0;
  if (stages > 0 && reach?.production === true)
    return stages > 1
      ? "Changes how the stages and Production are built"
      : "Changes how Stage and Production are built";
  if (stages > 0)
    return stages > 1 ? "Changes how the stages are built" : "Changes how Stage is built";
  if (reach?.production === true) return "Changes how Production is built";
  return "Changes the project's setup";
}

/** Recent changes, with merged placement from the Work verdict for each change. */
export function cardChanges(input: {
  readonly open: ReadonlyArray<FlowPullRequest>;
  readonly merged: ReadonlyArray<FlowPullRequest>;
  readonly workRows: AppWorkRead["rows"];
  readonly limit: number;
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
        tone: workChangeTone(standing?.step),
        at: pull.updatedAt,
        ...(setup ? { setup: true as const } : {}),
        standing,
      };
    });
  const merged = input.merged
    .filter((pull) => pull.mergedAt !== undefined)
    .toSorted((left, right) => newestFirst(left.mergedAt, right.mergedAt))
    .map((pull): CardChange => {
      const row = input.workRows.get(changeWorkKey(pull.repository, pull.number));
      const where: MergedChangeWhere =
        pull.kind === "recipe" ? { kind: "setup" } : mergedWorkPlace(pull, row);
      return {
        pull: row === undefined ? pull : { ...pull, work: row },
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

/** A release as production's panel reads it: newest first, as the flow lists them. */
type PanelRelease = Pick<FlowReleaseRow, "tag" | "taggedAt" | "standing" | "rollBack">;

/**
 * The changes the release production runs brought: the app's own, merged after the one before it
 * was made. The group's setup (its import files) is no change a release ships.
 */
export function broughtBy(
  merged: ReadonlyArray<FlowPullRequest>,
  releases: ReadonlyArray<PanelRelease>,
): ReadonlyArray<FlowPullRequest> {
  const at = releases.findIndex((release) => release.standing === "live");
  const live = releases[at];
  if (live === undefined) return [];
  const before = releases[at + 1];
  return merged.filter(
    (pull) =>
      pull.kind === "code" &&
      pull.mergedAt !== undefined &&
      pull.mergedAt <= live.taggedAt &&
      (before === undefined || pull.mergedAt > before.taggedAt),
  );
}

/** The release production goes back to: the newest one before what it runs that may be rolled back to. */
export function rollBackTarget(releases: ReadonlyArray<PanelRelease>): string | undefined {
  const at = releases.findIndex((release) => release.standing === "live");
  if (at === -1) return undefined;
  return releases.slice(at + 1).find((release) => release.rollBack)?.tag;
}
