import * as DateTime from "effect/DateTime";
import {
  type ConversationStands,
  type May,
  type Principal,
  type RunAbout,
  type RunId,
  type Says,
  MATE_ANSWER_WAIT_MS,
  WORK_ALIVE,
  DRAFT_MERGED_WAKE,
  wakeId,
} from "@t3tools/contracts";
import { openCodeKeyRefused } from "@t3tools/shared/openCodeKeyProviders";
import { mateOutOfCredit } from "@t3tools/client-runtime/data/mateStatus";
import { wasCut } from "../domain/decide.carried.ts";
import { asleep } from "../domain/decide.asleep.ts";
import { CARD_UNDRAWN, MCP_READY, runPending } from "../domain/decide.lostWork.ts";
import { continuesCut, usageWakeResumes } from "../domain/decide.queue.ts";
import {
  answerSaid,
  answeringTurn,
  hasCardChoice,
  dismissible,
} from "../domain/decide.questions.ts";
import { admissible, runAtWork, isAutoCompaction } from "../domain/decide.runs.ts";
import { continuable, lastAdmitted, stopOffer, withdrawal } from "../domain/decide.send.ts";
import { unreadWords } from "../domain/decide.steer.ts";
import { goesOnIn } from "./goesOn.ts";
import { refuseOverWork } from "../domain/decide.settings.ts";
import { Rejected, paused } from "../domain/decide.step.ts";
import { isUsageWake } from "../domain/evolve.ts";
import {
  activeRun,
  crewCarriesOn,
  noticeOf,
  returnedWords,
  runAbout,
  takenBackRun,
  withAbout,
  type ConversationState,
  type OpenRequest,
  type RunRecord,
} from "../domain/state.ts";
import { rowText } from "../domain/rowText.ts";

const iso = (at: number | null | undefined) =>
  at == null ? null : DateTime.formatIso(DateTime.makeUnsafe(at));
const working = { now: true, until: null };
const permits = (check: () => unknown) => {
  try {
    check();
    return true;
  } catch (error) {
    if (error instanceof Rejected) return false;
    throw error;
  }
};

const priority = (request: OpenRequest) =>
  request.kind === "approval" ? 0 : request.kind === "question" ? (wasCut(request) ? 2 : 1) : 3;

const requestOffers = (state: ConversationState, request: OpenRequest): May[] => {
  if (!request.answerable) return [];
  const basis = request.id + (request.reopenedAt === undefined ? "" : "@" + request.reopenedAt);
  const may: May[] = [];
  const offer = (act: string) => may.push({ act, basis });
  if (request.kind === "approval") {
    const allowed = (decision: string) =>
      permits(() =>
        answerSaid(request, {
          _tag: "Answer",
          requestId: request.id,
          answer: { decision },
          summary: "",
        }),
      );
    if (allowed("accept")) offer("approve");
    if (allowed("decline")) offer("decline");
    if (request.options !== undefined && allowed("acceptAlways")) offer("always");
  } else if (request.kind === "question") {
    if (
      !request.dismissible ||
      (request.questions?.length &&
        (answeringTurn(state, request) || permits(() => refuseOverWork({ state }))))
    )
      offer("answer");
  } else if (hasCardChoice(request)) offer("card");
  if (dismissible(request)) offer("dismiss");
  return may;
};

const nextWork = new Set([
  "vault-answer",
  "vault-restart",
  "origin-answer",
  "mirror-answer",
  "github-send-answer",
  "start-answer",
  DRAFT_MERGED_WAKE,
  "standup",
]);

function workDue(state: ConversationState, now: number) {
  return Object.values(state.wakes).filter((wake) => {
    if (wake.dueAt > now) return false;
    if (wake.kind === "agent-schedule") {
      const session = wake.joins === null ? null : state.runs[wake.joins]?.sessionId;
      return session == null || session !== state.session?.id;
    }
    if (wake.kind === "lost-work" || wake.kind === MCP_READY || wake.kind === CARD_UNDRAWN)
      return (
        !crewCarriesOn(state) &&
        !runPending(state) &&
        wake.id !== wakeId(state.conversationId, "lost-work", "stopped") &&
        (wake.kind === "lost-work" || state.activeRunId === null)
      );
    return nextWork.has(wake.kind);
  });
}

/** The held view and a direct header use the same fold, which knows how an earlier record was left. */
export function standsOf(
  state: ConversationState,
  now = state.observedAt ?? 0,
): ConversationStands {
  const active = runAtWork(state) ? activeRun(state) : undefined;
  const ended = state.endedRuns
    .map((id) => state.runs[id])
    .filter(
      (run): run is RunRecord => run !== undefined && !(run.maintenance && isAutoCompaction(run)),
    );
  const last =
    ended.findLast((run) => !takenBackRun(run)) ?? state.importedEnd?.run ?? ended.at(-1);
  // A notice whose change was repaired, merged or closed since left nothing to repair.
  const settled =
    last?.principal.kind === "mate" &&
    noticeOf(state, last.principal.messageId)?.item.settled !== undefined;
  const end = last?.end;
  const subjects = new Set<RunId>();
  const personal: May[] = [];
  if (!state.archived) {
    for (const run of ended)
      if (run.trigger.kind === "person" && run.principal.kind === "person" && returnedWords(run))
        personal.push({ act: "take-back", basis: run.trigger.itemId });
    for (const item of Object.values(state.items))
      if (item.by.kind === "person" && unreadWords(item))
        personal.push({ act: "take-back", basis: item.id });
  }
  const due = state.archived ? [] : workDue(state, now);
  const answer = (
    word: string,
    label: string,
    line: string,
    turn: ConversationStands["turn"],
    runsOn: ConversationStands["runsOn"],
    may: May[] = [],
    by: Principal | null = null,
    since?: number | null,
    tone: Says["tone"] = "neutral",
    seen?: number | null,
  ): ConversationStands => {
    let about: RunAbout = [];
    for (const run of Array.from(subjects)
      .flatMap((id) => state.runs[id] ?? [])
      .sort((a, b) => a.ordinal - b.ordinal))
      about = withAbout(about, runAbout(run));
    for (const wake of due) if (wake.about) about = withAbout(about, [wake.about]);
    return {
      says: {
        word,
        label,
        line: rowText(line)?.replace(/[\uD800-\uDBFF](?=…?$)/u, "") ?? "",
        tone,
        moving: runsOn?.now === true,
        since: iso(since),
        seen: iso(seen ?? since),
      },
      by,
      turn,
      runsOn,
      may: [...may, ...personal],
      about,
    };
  };
  if (state.archived)
    return answer(
      "archived",
      "Archived",
      "Archived. Restore it to go on.",
      "nobody",
      null,
      [{ act: "restore" }],
      state.archive?.by,
      state.archive?.at,
    );

  const asks = Object.values(state.requests)
    .filter((request) => request.answerable)
    .sort((a, b) => priority(a) - priority(b) || (a.opened?.seq ?? 0) - (b.opened?.seq ?? 0));
  const asking = asks
    .map((request) => ({ request, may: requestOffers(state, request) }))
    .filter(({ may }) => may.length > 0);
  for (const { request } of asking) subjects.add(request.runId);
  const question = asking[0];
  const stopping =
    active?.stopAsked != null ||
    (state.closing?.reason === "stop" && (!active || active.sessionId === state.closing.sessionId));
  const helpers = Object.values(state.items).flatMap((item) => {
    const { body } = item;
    return body.kind === "work" &&
      WORK_ALIVE.has(body.status) &&
      (body.workKind === "helper" || item.by.kind === "helper") &&
      (!stopping || (state.closing === null && item.runId !== active?.id))
      ? [{ item, title: body.title }]
      : [];
  });
  for (const { item } of helpers) if (item.runId) subjects.add(item.runId);
  const helper = helpers[0];
  const wakes = Object.values(state.wakes);
  const restartWake = wakes.find((wake) => continuesCut(state, wake));
  const reports =
    state.session !== null &&
    state.closing === null &&
    state.reportsDue.length > 0 &&
    wakes.some((wake) => wake.kind === "agent-turn-due" && wake.dueAt > now);
  if (reports) for (const id of state.reportsDue) subjects.add(id);
  for (const wake of due) if (wake.joins) subjects.add(wake.joins);
  const queue = state.queue.flatMap((id) => state.runs[id] ?? []).filter((run) => !run.maintenance);
  const eligible = state.activeRunId === null ? admissible({ state }) : undefined;
  const next = queue.find((run) => run.id === eligible);
  const queued = next ?? queue[0];
  const retry =
    active?.trigger.kind === "wake" &&
    isUsageWake(active.trigger.cause) &&
    active.state === "admitted";
  const restart =
    restartWake ||
    (active?.trigger.kind === "wake" &&
      active.trigger.cause === "restart-continuation" &&
      active.state === "admitted");
  const usage = wakes.find((wake) => isUsageWake(wake.kind) && usageWakeResumes(state, wake));
  const later =
    paused(state) && (usage || queued)
      ? { now: false, until: iso(typeof state.pausedUntil === "number" ? state.pausedUntil : null) }
      : null;
  if (active) subjects.add(active.id);
  if (next) subjects.add(next.id);
  if (restartWake?.joins) subjects.add(restartWake.joins);
  const parked =
    active &&
    asks.some(
      (request) =>
        request.parks !== undefined &&
        state.runs[request.runId]?.sessionId === active.sessionId &&
        (request.parks === active.turn || active.state === "sending"),
    );
  const live =
    active && active.state !== "waiting" && !parked && !asleep(state, active) && !stopping;
  const independent = live || restart || reports || due.length > 0 || next !== undefined;
  const progress = helper || independent ? working : later;
  const workTarget =
    active?.id ??
    restartWake?.joins ??
    // Work that outlived its turn is stopped by the session's latest one, as the Stop checks it.
    (helper || reports ? lastAdmitted(state)?.id : undefined);
  const stop: May[] = [];
  if (workTarget) {
    const act = stopOffer(state, workTarget);
    if (act) stop.push({ act, basis: workTarget });
  }
  if (question) {
    const { request, may } = question;
    const words = request.opened?.words || (request.start ? "Where should the work start?" : "");
    const approval = request.kind === "approval";
    const card = request.kind !== "question" && !approval;
    return answer(
      approval ? "approval" : card ? "ask" : "question",
      approval ? "Needs approval" : card ? "Needs a value" : "Needs an answer",
      approval ? "The agent asks before it goes on: " + words : words,
      "person",
      progress,
      [...may, ...stop],
      request.principal,
      request.opened?.at,
      "warning",
    );
  }
  if (stopping)
    return answer(
      "stopping",
      "Stopping…",
      "Waiting for the agent to stop.",
      "nobody",
      helper ? working : null,
      stop,
      active?.stopAsked?.by,
      active?.stopAsked?.at,
      "info",
      active?.lastActivityAt,
    );
  if (restart)
    return answer(
      "resuming",
      "Going on",
      "The server restarted and picks this up by itself.",
      "mate",
      working,
      stop,
      restartWake?.principal ?? active?.principal,
      restartWake?.dueAt ?? active?.admittedAt,
      "info",
    );
  if (live && active && active.state !== "admitted") {
    const silent = active.unresponsiveSince;
    if (silent !== null)
      return answer(
        "silent",
        "No word for a while",
        "No word from the agent since " + iso(silent) + ". It may still be working.",
        "mate",
        working,
        stop,
        active.principal,
        silent,
        "warning",
        active.lastActivityAt,
      );
    return answer(
      "working",
      "Working",
      "The agent is working.",
      "mate",
      working,
      stop,
      active.principal,
      active.startedAt ?? active.admittedAt,
      "info",
      active.lastActivityAt,
    );
  }
  if (later || retry) {
    const until = later?.until;
    const passed = typeof state.pausedUntil === "number" && state.pausedUntil <= now;
    return answer(
      "paused",
      retry ? "Trying again" : until && !passed ? "Paused until " + until : "Paused",
      retry
        ? "The limit should be over. Trying again."
        : passed
          ? "The reset time has passed."
          : until
            ? "The agent is at its limit. It goes on at " + until + "."
            : "The agent is at its limit and gave no time. It tries again by itself.",
      retry ? "mate" : "nobody",
      progress,
      retry ? [] : [{ act: "continue" }],
      usage?.principal ?? active?.principal,
      retry ? active?.admittedAt : last?.endedAt,
      "warning",
    );
  }
  const withdraw = (run: RunRecord): May[] =>
    withdrawal(run) ? [{ act: "withdraw", basis: run.id }] : [];
  if (active?.state === "admitted") {
    const back = withdraw(active);
    return answer(
      "starting",
      "Starting…",
      "Starting the agent.",
      "mate",
      working,
      // Words that are nobody's to take back, a brief's or another Mate's, are only stopped.
      back.length > 0 ? back : stop,
      active.principal,
      active.admittedAt,
      "info",
    );
  }
  if (queued)
    return answer(
      "queued",
      "Queued",
      state.heldBy ? "Waiting for the crew to be ready." : "Waiting for the next turn.",
      next ? "mate" : "nobody",
      progress,
      withdraw(queued),
      queued.principal,
      queued.queuedAt,
    );
  if (reports || due.length)
    return answer(
      "taking-up",
      "Working",
      "The agent takes up what finished.",
      "mate",
      working,
      stop,
      due[0]?.principal,
      due[0]?.dueAt ?? last?.endedAt,
      "info",
    );
  if (helper)
    return answer(
      "helpers",
      "Working",
      "Still working: " + helper.title,
      "mate",
      working,
      stop,
      helper.item.runId ? state.runs[helper.item.runId]?.principal : null,
      helper.item.at,
      "info",
    );
  const by = last?.principal;
  const at = last?.endedAt;
  const carrier =
    end &&
    goesOnIn(
      end,
      Object.entries(state.answering).flatMap(([id, request]) =>
        request.runId === last?.id && request.dismissible && state.runs[id]
          ? [{ state: "answered", bySend: state.runs[id].id }]
          : [],
      ),
    );
  const again = (act: string): May[] =>
    last &&
    !carrier &&
    permits(() => {
      refuseOverWork({ state });
      continuable(state, last.id);
    })
      ? [{ act, basis: last.id }]
      : [];
  if (!settled && end?.kind === "cut-by-restart")
    return answer(
      "cut",
      "Work stopped",
      "The server restarted. Send a message to pick up where it left off.",
      "person",
      null,
      again("continue"),
      by,
      at,
      "warning",
    );
  if (!settled && (end?.kind === "failed" || end?.kind === "crashed")) {
    const reason = end.kind === "failed" ? end.admission?.reason : undefined;
    if (reason === "not-permitted")
      return answer(
        "not-yours",
        "Sign-in restricted",
        "Only the person who signed this agent in can run it.",
        "person",
        null,
        [],
        by,
        at,
        "warning",
      );
    if (reason === "missing-sign-in" || reason === "expired-login" || reason === "unrecorded")
      return answer(
        "signed-out",
        "Agent signed out",
        "Sign the agent in again, then send your message.",
        "person",
        null,
        [],
        by,
        at,
        "warning",
      );
    if (openCodeKeyRefused(end.reason))
      return answer(
        "key-refused",
        "API key refused",
        end.reason,
        "person",
        null,
        [],
        by,
        at,
        "danger",
      );
    if (mateOutOfCredit(end.reason))
      return answer(
        "out-of-credit",
        "Out of credit",
        end.reason,
        "person",
        null,
        [],
        by,
        at,
        "danger",
      );
    return answer(
      "failed",
      "Work stopped",
      "The agent stopped unexpectedly. Send a message to pick up where it left off.",
      "person",
      null,
      again("retry"),
      by,
      at,
      "danger",
    );
  }
  if (end?.kind === "stopped")
    return answer(
      "stopped",
      "Stopped",
      (last && state.runs[last.id]?.endSource) === "stop-unanswered"
        ? "The agent did not answer the Stop, so its session was closed."
        : "Work stopped.",
      "nobody",
      null,
      [],
      end.by,
      at,
    );
  const peer = state.awaits.find((wait) => now - wait.at < MATE_ANSWER_WAIT_MS);
  if (peer && end?.kind === "completed")
    return answer(
      "waits-mate",
      "Waits on another Mate",
      "Asked at " + iso(peer.at),
      "nobody",
      null,
      [],
      by,
      peer.at,
    );
  if (last || state.importedEnd || state.answerLine || asks.length) {
    const said = [state.answerLine, state.importedEnd?.answer].find(
      (words) => words && words.runId === (last?.id ?? null),
    );
    return answer("done", "Done", said?.text ?? "", "nobody", null, [], by, at, "success");
  }
  return answer("new", "Ready", "Nothing asked yet", "person", null);
}
