/**
 * The menu row (`ConversationRow`): what the sidebar, the face and HQ's relayed row read of a
 * conversation, from its view. Its subject is the latest ask's first line (the person's, or another
 * Mate's message said as its), or, for a task's brief, which nobody typed, the task's title; its
 * snippet the agent's latest words, its state the run's — and a run a restart cut says why and
 * whether it carries on. Pure; texts masked and cut to what a row shows.
 *
 * @module engine/read/conversationRow
 */
import {
  STEP_ITEM_KINDS,
  isCardAsk,
  type ItemTaskSource,
  isRefusedAttempt,
  type BackgroundWork,
  type ConversationRow,
  type ConversationRowState,
  type MateMessageItem,
  type MateRowRef,
  mateMessageNoticeHeading,
  mateMessageSenderName,
  type RunEnd,
  type RunId,
} from "@t3tools/contracts";
import { askQuestion } from "@t3tools/shared/askWords";
import { maskSecrets, messagePreviewText, messageWords } from "@t3tools/shared/messagePreview";
import { attachmentsLabel, userAskOf, type UserAskSource } from "@t3tools/shared/userAsk";

import * as DateTime from "effect/DateTime";

import { runStatusOf, turnStateOf } from "./runState.ts";

import type { ConversationView, ViewRequest, ViewRun } from "./conversationView.ts";

/** The longest text a row carries (wire.md §2.3). */
export const ROW_TEXT_MAX = 280;

/** A text as a row carries it: its credentials masked, trimmed, cut; none where nothing is left. */
export const rowText = (value: string | null | undefined, max = ROW_TEXT_MAX): string | null => {
  const text = maskSecrets(value ?? "").trim();
  if (text.length === 0) return null;
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
};

/**
 * The first line of the person's ask that has words, quoted as V1's row quotes a message (`userAskPreviewText`):
 * a picture's label is no word they wrote, a message of pictures alone reads as their count.
 */
const subjectOf = (person: UserAskSource): string | null => {
  const ask = userAskOf(person);
  if (ask === null) return null;
  if (ask.kind === "attachments") return rowText(attachmentsLabel(ask));
  // The first line that still has words once its markdown is read: a rule or a fence has none.
  for (const line of ask.text.split("\n")) {
    const words = rowText(messagePreviewText(line));
    if (words !== null) return words;
  }
  return null;
};

/**
 * A run a restart cut, for the person: what the platform said happened, and whether the run
 * carries on by itself or waits for them.
 */
export const restartLine = (end: Extract<RunEnd, { readonly kind: "cut-by-restart" }>): string => {
  const words = end.words ?? "The Mate restarted.";
  return end.notContinued === undefined
    ? `${words} The run was cut and carries on where it stopped.`
    : words;
};

/** Why a run broke off, in the words a row shows; none for an end that is no failure. */
export const brokeOffLine = (end: RunEnd | null): string | null => {
  switch (end?.kind) {
    case "failed":
      return isRefusedAttempt(end) || end.reason === "" ? null : end.reason;
    case "crashed":
      return end.reason;
    case "cut-by-restart":
      return end.continuedBy === null && end.notContinued !== undefined ? restartLine(end) : null;
    default:
      return null;
  }
};

/** HQ's notice whose run ended last, while nothing was asked after it; none for any other run. */
export const lastEndedNotice = (
  view: Pick<ConversationView, "lastEnded" | "latestAsk">,
): Extract<MateMessageItem, { kind: "notice" }> | undefined => {
  const by = view.lastEnded?.principal;
  const message = view.latestAsk?.mateMessage;
  return by?.kind === "mate" && message?.kind === "notice" && message.id === by.messageId
    ? message
    : undefined;
};

/** Whether HQ's notice whose run ended last is settled: how that run broke stands for nothing then. */
export const lastEndedSettled = (
  view: Pick<ConversationView, "lastEnded" | "latestAsk">,
): boolean => lastEndedNotice(view)?.settled !== undefined;

/** What a request asks, in a row's words: its question, never the reason it is asked for. */
const askWords = (request: ViewRequest): string | null => rowText(askQuestion(request.ask));

const WAITS_ON = [
  "approval",
  "question",
  "vault",
  "origin",
  "mirror",
  "start",
  "board",
  "plan",
] as const;
type WaitsOn = (typeof WAITS_ON)[number];
const waitsOn = (kind: string): kind is WaitsOn =>
  (WAITS_ON as ReadonlyArray<string>).includes(kind);

/**
 * Asked of the person on a card (a value, an origin, a repository to connect): it outlives the turn that asked, so the
 * conversation waits on the person once nothing runs.
 */
const cardAsk = (view: ConversationView): ViewRequest | undefined =>
  view.openRequests.find((request) => isCardAsk(request.ask.kind));

/**
 * A helper's ask after the run that started it ended: the only approval or question the agent
 * waits on that outlives its run (one asked by message is answered by a message, never waited on).
 */
const helperWaitsOn = (request: ViewRequest): boolean =>
  request.answerable &&
  (request.ask.kind === "approval" ||
    (request.ask.kind === "question" && request.ask.dismissible !== true));

/**
 * How many pieces of each kind of background work a row names — the card lists five on rows of
 * their own, as the helpers panel does; the rest it counts.
 */
export const ROW_WORK_NAMED = 5;

/** A row's title of a piece of background work: shorter than a message's, it shares a line. */
const WORK_TITLE_MAX = 120;

/**
 * What the conversation waits on after its turn, by name: the first few of its helpers and the
 * first few of its own jobs, oldest first — the one it started first is what the others wait on —
 * how many in all, and how many of them are its helpers', so neither kind is read as the other
 * (Eli, 2026-10-14: three helpers and two jobs read as "and 4 more — Its helpers").
 */
const workOf = (view: ConversationView): BackgroundWork => {
  const work = view.work ?? [];
  const helpers = work.filter((item) => item.of === "helper");
  const jobs = work.filter((item) => item.of !== "helper");
  return {
    items: [...helpers.slice(0, ROW_WORK_NAMED), ...jobs.slice(0, ROW_WORK_NAMED)]
      .toSorted((left, right) => work.indexOf(left) - work.indexOf(right))
      .map((item) => ({ ...item, title: rowText(item.title, WORK_TITLE_MAX) })),
    count: work.length,
    helpers: helpers.length,
  };
};

/** What the runs at work are known to work on (`ConversationView.about`); none known, nothing said. */
const aboutOf = (view: ConversationView) => (view.about.length === 0 ? {} : { about: view.about });

/** The question a run's crash or restart cut off (`of`: that run's alone), asked until answered. */
export const reaskedOf = (view: ConversationView, of?: RunId): ViewRequest | undefined =>
  view.openRequests.find(
    (request) =>
      request.reasked && (of === undefined || request.runId === of) && request.answerable,
  );

/**
 * The word a row says a request's wait by. Older readers know no word of their own for a secret
 * (it waits on a key, as a vault ask does) or for a plan for the Board.
 */
const waitWordOf = (request: ViewRequest | undefined): string | undefined => {
  const kind = request?.ask.kind;
  if (kind === "secret") return "vault";
  return kind === "board-plan" ? "board" : kind;
};

/** The open request the conversation waits on its person for, and what its row says it waits on. */
export const waitedOn = (
  view: ConversationView,
): { readonly request: ViewRequest; readonly on: WaitsOn } | undefined => {
  const active = view.activeRun;
  const asked = view.openRequests.find(
    (request) =>
      (waitsOn(request.ask.kind) || request.ask.kind === "secret") &&
      (request.runId === active?.id || helperWaitsOn(request)),
  );
  const on = waitWordOf(asked);
  if (asked !== undefined && on !== undefined && waitsOn(on)) return { request: asked, on };
  if (active !== null && (active.state === "running" || active.state === "waiting"))
    return undefined;
  const card = cardAsk(view);
  const cardOn = waitWordOf(card);
  if (card !== undefined && cardOn !== undefined && waitsOn(cardOn))
    return { request: card, on: cardOn };
  if (active !== null) return undefined;
  const cut = reaskedOf(view);
  if (cut !== undefined) return { request: cut, on: "question" };
  const question = view.openRequests.find(
    ({ ask, answerable, reasked }) =>
      ask.kind === "question" && ask.dismissible && answerable && !reasked,
  );
  return question !== undefined && stateFor(view, undefined).kind === "idle"
    ? { request: question, on: "question" }
    : undefined;
};

/**
 * The row's state: a question first, then the run on, an ask on a card, the queue, a
 * pause, a failure, rest.
 */
export const rowStateOf = (view: ConversationView): ConversationRowState =>
  stateFor(view, waitedOn(view));

const stateFor = (
  view: ConversationView,
  waits: ReturnType<typeof waitedOn>,
): ConversationRowState => {
  const active = view.activeRun;
  if (waits !== undefined) {
    return { kind: "waiting", on: waits.on, words: askWords(waits.request), ...aboutOf(view) };
  }
  // A person's Stop in force says so on the row, whichever control or device sent it.
  const stopping = view.stopping === true ? { stopping: true as const } : {};
  if (active !== null && (active.state === "running" || active.state === "waiting")) {
    const since = active.startedAt ?? active.queuedAt;
    return {
      kind: "working",
      since,
      workedFrom: (active.admittedAt ?? since) + (active.waitedMs ?? 0),
      waitsOnHelpers: false,
      ...stopping,
      ...aboutOf(view),
    };
  }
  if (view.pausedUntil !== null) {
    return { kind: "paused", ...aboutOf(view) };
  }
  // A message an archive holds waits for a restore, not for the agent.
  const waiting = active ?? (view.archived ? undefined : view.queued[0]);
  if (waiting !== undefined) return { kind: "queued", since: waiting.queuedAt, ...aboutOf(view) };
  // A run due at once (an answered value's word to the agent, a crash's note): the commit that
  // ended what came before armed it, so the row goes on working into it, never through idle
  // (Milo's run 9). It reads as the turn a finished job is due, the one way every reader takes as
  // going on with no run on: one that read "not waiting" flashed idle for a frame (recheck).
  if (view.runDue === true) {
    return {
      kind: "working",
      since: view.updatedAt,
      waitsOnHelpers: true,
      turnDue: true,
      work: workOf(view),
      ...aboutOf(view),
    };
  }
  if (view.background === "working" || view.turnDue === true) {
    return {
      kind: "working",
      since: view.lastEnded?.endedAt ?? view.updatedAt,
      waitsOnHelpers: true,
      ...(view.background !== "working" ? { turnDue: true as const } : {}),
      ...stopping,
      work: workOf(view),
      ...aboutOf(view),
    };
  }
  // A notice's run that broke off, whose change was repaired, merged or closed since, left nothing
  // to do: its settled item says how the change ended.
  const brokeOff = lastEndedSettled(view) ? null : brokeOffLine(view.lastEnded?.end ?? null);
  if (brokeOff !== null) return { kind: "failed", errorLine: rowText(brokeOff) ?? "…" };
  return { kind: "idle" };
};

const latestOf = (view: ConversationView): ViewRun | null =>
  [view.activeRun, ...view.queued]
    .filter((run): run is ViewRun => run !== null)
    .reduce<ViewRun | null>(
      (latest, run) => (latest === null || run.ordinal > latest.ordinal ? run : latest),
      null,
    ) ?? view.lastEnded;

/**
 * The agent's words that answer the latest ask, the person's or another Mate's: none where they
 * came before it — a Stop before the Mate said anything left the row reading "now" over its answer
 * to the ask before.
 */
const answerOf = (view: ConversationView): ConversationView["lastAgent"] =>
  view.lastAgent !== null && view.latestAsk !== null && view.lastAgent.at < view.latestAsk.at
    ? null
    : view.lastAgent;

/**
 * A notice's line as this server can keep it true: a conflict or refusal notice names its change's standing
 * only once its receipt settled it (those words only move forward); before, it says what the notice
 * told, in the past, as the change's standing is HQ's and may have moved since.
 */
const noticeLineOf = (notice: Extract<MateMessageItem, { kind: "notice" }>): string =>
  notice.settled !== undefined
    ? mateMessageNoticeHeading(notice.about, undefined, notice.settled)
    : "conflict" in notice.about
      ? `#${notice.about.number} conflicted with main`
      : "refused" in notice.about
        ? `#${notice.about.number} needed a fix before merging`
        : mateMessageNoticeHeading(notice.about);

/**
 * An ask's line as whoever made it said it: the person's as they wrote it, another Mate's message
 * as "<Mate>: …", a connected assistant's as "<assistant>: …", an answer that woke the asker as
 * "<Mate> answered: …", and a follow-up to it as "<Mate> followed up: …".
 */
export const attributedLine = (line: string, from: MateMessageItem | undefined): string => {
  if (from === undefined) return line;
  if (from.kind === "notice") return noticeLineOf(from);
  const name = mateMessageSenderName(from);
  if (from.kind === "answer") return `${name} answered: ${line}`;
  return from.kind === "follow-up" ? `${name} followed up: ${line}` : `${name}: ${line}`;
};

/**
 * The task a brief is of, by its title, the way its conversation heads it; none for a source of a
 * kind this build cannot read, whose brief is then quoted as any message.
 */
export const taskTitleOf = (task: ItemTaskSource | undefined): string | null =>
  task !== undefined && "title" in task && typeof task.title === "string"
    ? rowText(task.title)
    : null;

const saidLineOf = (said: NonNullable<ConversationView["latestAsk"]>): string | null => {
  if (said.mateMessage?.kind === "notice") return noticeLineOf(said.mateMessage);
  const task = taskTitleOf(said.task);
  if (task !== null) return task;
  const line = subjectOf(said);
  return line === null ? null : rowText(attributedLine(line, said.mateMessage));
};

/** The Mate whose message a row's subject is, by its project and its own name. */
const saidByOf = (said: NonNullable<ConversationView["latestAsk"]>): MateRowRef | undefined =>
  said.mateMessage === undefined ||
  said.mateMessage.kind === "notice" ||
  "assistant" in said.mateMessage
    ? undefined
    : {
        projectId: said.mateMessage.from.projectId,
        mateName: mateMessageSenderName(said.mateMessage),
      };

/**
 * A row's pause (`ConversationRow.pause`), on every row while a usage limit pauses the
 * conversation: what the runs waiting it out are about, and when it resets.
 */
export const pauseOf = (view: ConversationView): ConversationRow["pause"] =>
  view.pausedUntil === null
    ? undefined
    : {
        about: view.pauseAbout ?? [],
        resetsAt: view.pausedUntil === "unknown" ? null : view.pausedUntil,
      };

/** How much of one fact of a call a row carries: its words are one short line. */
const STEP_FACT_MAX = 300;

/** How many files of a call a row names: its words name one, or how many. */
const STEP_FILES_MAX = 8;

/** What a call names as its target, under the keys a client phrases its step from (`ThreadLiveCall`). */
const STEP_INPUTS = ["description", "file_path", "path", "pattern", "glob", "url", "query"];

const stepFact = (value: unknown): string | undefined => {
  const text = typeof value === "string" ? maskSecrets(value).trim().slice(0, STEP_FACT_MAX) : "";
  return text === "" ? undefined : text;
};

const isFacts = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * What a crewmate does this moment (`ConversationRow.liveStep`), in the facts its card phrases a step
 * from. A person's conversation says it in its own run's card, which its reader has open.
 */
const liveStepOf = ({
  activeRun,
  agent,
  liveCall,
}: ConversationView): ConversationRow["liveStep"] => {
  if (agent?.profile.kind !== "crewmate" || activeRun?.state !== "running") return undefined;
  const iso = (at: number) => DateTime.formatIso(DateTime.makeUnsafe(at));
  if (liveCall === null)
    return { kind: "thinking", since: iso(activeRun.startedAt ?? activeRun.queuedAt) };
  const { shows = {}, step, tool, words, at } = liveCall;
  // An agent that wraps its call in an item (Codex) has the same facts one level down.
  const wrapped = isFacts(shows.item) ? shows.item : {};
  const given = [wrapped.input, shows.input].reduce(
    (facts: Readonly<Record<string, unknown>>, each) =>
      isFacts(each) ? { ...facts, ...each } : facts,
    {},
  );
  const input = Object.fromEntries(
    STEP_INPUTS.flatMap((key) => {
      const fact = stepFact(given[key]);
      return fact === undefined ? [] : [[key, fact] as const];
    }),
  );
  const command = stepFact(shows.command ?? wrapped.command);
  const changes = shows.changes ?? wrapped.changes;
  const files = (Array.isArray(changes) ? changes : []).flatMap((change: unknown) => {
    const file = isFacts(change) ? stepFact(change.path) : undefined;
    return file === undefined ? [] : [file];
  });
  return {
    kind: "calls",
    since: iso(at),
    calls: [
      {
        id: `${activeRun.id}.call`,
        activityKind: "tool.updated",
        itemType: STEP_ITEM_KINDS[step] ?? "dynamic_tool_call",
        title: stepFact(words) ?? tool,
        toolName: tool,
        ...(command === undefined ? {} : { command }),
        ...(Object.keys(input).length === 0 ? {} : { input }),
        ...(files.length === 0 ? {} : { files: files.slice(0, STEP_FILES_MAX) }),
        startedAt: iso(at),
      },
    ],
  };
};

/** The menu row of a conversation, at the revision its environment and epoch give it. */
export const conversationRowOf = (
  view: ConversationView,
  revision: { readonly environmentId: string; readonly epoch: number },
): ConversationRow => {
  const latest = latestOf(view);
  const settled = lastEndedSettled(view);
  const waits = waitedOn(view);
  const state = stateFor(view, waits);
  const pause = pauseOf(view);
  const said = view.latestAsk;
  const answer = answerOf(view);
  const end = latest?.end;
  const refusal =
    state.kind === "idle" &&
    latest !== null &&
    said?.heldBriefRunId === latest.id &&
    end?.kind === "failed" &&
    isRefusedAttempt(end)
      ? end.admission?.reason === "not-permitted"
        ? "The task did not start. Only the person signed in to this agent can run it."
        : end.reason
      : null;
  const saidBy = said === null ? undefined : saidByOf(said);
  const liveStep = liveStepOf(view);
  return {
    conversationId: view.conversationId,
    agent: view.agent,
    revision: { ...revision, seq: view.seq },
    state,
    runStatus: runStatusOf({ ...view, settled }),
    activeRunId: view.activeRun?.id ?? null,
    latestRun:
      latest === null
        ? null
        : {
            id: latest.id,
            end: latest.end,
            endedAt: latest.endedAt,
            turnState: turnStateOf(latest, settled),
            ...(latest.endedAt === null && latest.unresponsiveSince !== null
              ? { unresponsiveSince: latest.unresponsiveSince }
              : {}),
          },
    subject: said === null ? null : saidLineOf(said),
    ...(saidBy === undefined ? {} : { subjectFrom: saidBy }),
    ...(said !== null && taskTitleOf(said.task) !== null ? { subjectTask: true as const } : {}),
    ...(said?.mateMessage?.kind === "notice" ? { subjectNotice: true as const } : {}),
    ...(said?.mateMessage !== undefined && "assistant" in said.mateMessage
      ? { subjectAssistant: true as const }
      : {}),
    // Mask while quoted credentials are intact. Remove destinations before the row limit.
    snippet: rowText(refusal ?? (answer === null ? null : messageWords(maskSecrets(answer.text)))),
    at: view.updatedAt,
    askedAt: waits?.request.at ?? null,
    ...(view.awaits.length === 0
      ? {}
      : {
          awaits: view.awaits.map(({ projectId, mateName, at }) => ({
            projectId,
            mateName,
            since: at,
          })),
        }),
    ...(view.takenTasks === undefined ? {} : { takenTasks: [...view.takenTasks] }),
    ...(pause === undefined ? {} : { pause }),
    ...(view.runtimeMode == null ? {} : { runtimeMode: view.runtimeMode }),
    ...(view.leases.length === 0 ? {} : { leases: view.leases }),
    ...(view.archived ? { archived: true as const } : {}),
    ...(liveStep === undefined ? {} : { liveStep }),
  };
};
