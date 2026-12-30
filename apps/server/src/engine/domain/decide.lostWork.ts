/**
 * Background work a lost or stopped session took with it, an MCP server the person finished setting
 * up on the Mate's card, and a card the Mate drew that did not read: the notes that tell the Mate,
 * their wakes, and when they are spent.
 *
 * @module engine/domain/decide.lostWork
 */
import { wakeId as deriveWakeId, type SessionCloseReason, WORK_ALIVE } from "@t3tools/contracts";
import { listWords } from "@t3tools/shared/listWords";

import {
  HELD_FOR_SEND,
  activeRun,
  crewCarriesOn,
  type ConversationState,
  type RunRecord,
} from "./state.ts";
import { ENGINE, type StepBuilder, needsPrepare, type LostWork } from "./decide.step.ts";
import { hearsWhere } from "./told.ts";

/** How the note says a person's Stop ended the work: never a restart (Milo called it one). */
export const BY_THE_PERSON = "by the person";

/** How the note says the next message came from somebody on another login (`misfit`). */
const BY_ANOTHER_LOGIN = "by a move to another person's sign-in";

/** How the note says the work's session went, by why it closed; a close not listed tells nothing. */
export const LOST_HOW: Partial<Record<SessionCloseReason, string>> = {
  restart: "by a restart",
  exited: "when its session ended",
  model: "by a session change",
  settings: "by a session change",
  login: BY_ANOTHER_LOGIN,
  stop: BY_THE_PERSON,
};

/** The wake that tells the Mate its background work was lost: one per conversation. */
const lostWorkWakeId = (b: StepBuilder) =>
  deriveWakeId(b.state.conversationId, "lost-work", "note");

/**
 * The note that tells the Mate a person's Stop ended its background work: held for the next
 * message, never released to a run of its own — the person stopped the work on purpose.
 */
export const stoppedWorkWakeId = (b: StepBuilder) =>
  deriveWakeId(b.state.conversationId, "lost-work", "stopped");

/**
 * A finished MCP proposal card (`zerops/mcp/mcpReady.ts`): the Mate hears which of its agents have
 * the server, with the next message or, at rest, in a turn of its own. One per card.
 */
export const MCP_READY = "mcp-ready";

/** A card in the agent's answer that did not draw (`decide.cards.ts`): it hears why, and draws it again. */
export const CARD_UNDRAWN = "card-undrawn";

/** The notes on cards not yet told: finished MCP cards, and one the agent has to draw again. */
const cardNotes = (b: StepBuilder) =>
  Object.values(b.state.wakes).filter(
    (wake) => wake.kind === MCP_READY || wake.kind === CARD_UNDRAWN,
  );

/** The notes waiting for the next message: the person's Stop's first, then lost work's, then the cards'. */
const workNotes = (b: StepBuilder) =>
  [b.state.wakes[stoppedWorkWakeId(b)], b.state.wakes[lostWorkWakeId(b)], ...cardNotes(b)].filter(
    (wake): wake is NonNullable<typeof wake> => wake !== undefined && wake.text !== null,
  );

/** A person's Stop is in force: the close it asked, or the latest run it stopped. */
export const personStopped = (state: ConversationState): boolean =>
  state.closing?.reason === "stop" ||
  (state.latestRunId !== null && state.runs[state.latestRunId]?.stopAsked != null);

/** What the Mate is told of work its session lost, by the work's own titles. */
const lostWorkText = (titles: ReadonlyArray<string | null>, how: string): string => {
  const named = titles.map((title) => (title === null ? "untitled work" : `“${title}”`));
  const list = listWords(named);
  return named.length === 1
    ? `Your background work ${list} was stopped ${how} before it reported.`
    : `Your background work ${list} were stopped ${how} before they reported.`;
};

/** What the Mate is told of finished work whose result its closed session had not taken up. */
const untakenText = (how: string): string =>
  `Background work of yours finished, and your session was closed ${how} before you took its result: read what it left before you rely on it.`;

/** A run whose message has not reached the agent yet: queued, admitted, or its send in flight. */
export const runPending = (state: ConversationState): boolean => {
  if (state.queue.length > 0) return true;
  const run = activeRun(state);
  if (run !== undefined && ["queued", "admitted", "sending"].includes(run.state)) return true;
  return Object.values(state.wakes).some((wake) => wake.kind === "restart-continuation");
};

/**
 * Background work its session lost (a restart, the process dying, a session change) never
 * reports, and the agent re-invoked by its end — Claude Code's background tasks — is never woken:
 * the engine wakes the Mate once, on the conversation's own lane, with a note naming the work. A
 * message already waiting (a person's, a restart's continuation) carries the note instead of a
 * wake of its own (`dispatch`). Nothing after a person's Stop or an archive, or a close the engine
 * or the person chose (idle, signed out, a Stop's close).
 */
export const noteLostWork = (b: StepBuilder): void => {
  const all = b.lost.splice(0).filter((work) => work.how !== undefined);
  if (all.length === 0 || b.state.archived) return;
  noteStoppedWork(
    b,
    all.filter((work) => work.how === BY_THE_PERSON),
  );
  const lost = all.filter((work) => work.how !== BY_THE_PERSON);
  if (lost.length === 0) return;
  const latest = b.state.latestRunId === null ? undefined : b.state.runs[b.state.latestRunId];
  if (latest?.stopAsked != null) return;
  // A crewmate's chat is its crew's to carry on: no turn of the engine's.
  if (crewCarriesOn(b.state)) return;
  const hows = [...new Set(lost.map((work) => work.how!))];
  const text = hows
    .flatMap((how) => {
      const work = lost.filter((one) => one.how === how);
      const cut = work.filter((one) => one.finishedRuns === undefined).map((one) => one.title);
      return [
        ...(cut.length === 0 ? [] : [lostWorkText(cut, how)]),
        ...(cut.length === work.length ? [] : [untakenText(how)]),
      ];
    })
    .join(" ");
  const armed = b.state.wakes[lostWorkWakeId(b)];
  const previous = armed === undefined ? [] : (armed.lostRuns ?? [null]);
  const runs = lost.flatMap<LostWork["runId"]>((work) => work.finishedRuns ?? [work.runId]);
  const served = lost.findLast((work) => work.runId !== null)?.runId ?? null;
  b.emit({
    _tag: "WakeArmed",
    wakeId: lostWorkWakeId(b),
    lostRuns: [...new Set([...previous, ...runs])],
    kind: "lost-work",
    dueAt: runPending(b.state) ? HELD_FOR_SEND : b.now,
    cron: null,
    principal: latest?.principal ?? ENGINE,
    // Its answer draws on the card of the run the work served, while that run is the latest.
    joins: served !== null && served === b.state.latestRunId ? served : null,
    text: armed?.text == null ? text : `${armed.text} ${text}`,
  });
};

/** Work a person's Stop ended, told with the next message the agent gets. */
const noteStoppedWork = (b: StepBuilder, stopped: ReadonlyArray<LostWork>): void => {
  if (stopped.length === 0) return;
  const text = lostWorkText(
    stopped.map((work) => work.title),
    BY_THE_PERSON,
  );
  const armed = b.state.wakes[stoppedWorkWakeId(b)];
  const latest = b.state.latestRunId === null ? undefined : b.state.runs[b.state.latestRunId];
  b.emit({
    _tag: "WakeArmed",
    wakeId: stoppedWorkWakeId(b),
    kind: "lost-work",
    dueAt: HELD_FOR_SEND,
    cron: null,
    principal: latest?.principal ?? ENGINE,
    joins: null,
    text: armed?.text == null ? text : `${armed.text} ${text}`,
  });
};

/**
 * The send's words with the lost-work notes waiting for it, which go with them. A note stays held
 * until the run starts (`spendLostWorkNote`): a send cut or refused goes again with it.
 */
export const withLostWorkNote = (b: StepBuilder, run: RunRecord, words: string): string => {
  const notes = workNotes(b);
  if (notes.length === 0 || !hearsWhere(run)) return words;
  for (const wake of notes) {
    if (wake.dueAt !== HELD_FOR_SEND) rearmLostWork(b, wake, HELD_FOR_SEND);
  }
  return `${notes.map((wake) => wake.text).join(" ")}\n\n${words}`;
};

export const rearmLostWork = (
  b: StepBuilder,
  wake: ConversationState["wakes"][string],
  dueAt: number,
): void => {
  b.emit({
    _tag: "WakeArmed",
    wakeId: wake.id,
    kind: wake.kind,
    dueAt,
    cron: null,
    principal: wake.principal,
    joins: wake.joins,
    text: wake.text,
    ...(wake.lostRuns === undefined ? {} : { lostRuns: wake.lostRuns }),
  });
};

/** A run that carried the note started: the agent has it. A self turn carried nothing. */
export const spendLostWorkNote = (b: StepBuilder, run: RunRecord): void => {
  if (!hearsWhere(run) || !needsPrepare(run)) return;
  for (const wake of workNotes(b)) {
    b.emit({ _tag: "WakeCancelled", wakeId: wake.id, reason: "went with the run's message" });
  }
};

/**
 * A note held for a message that will not go any more fires on its own; a person's Stop's never
 * does.
 */
export const releaseLostWork = (b: StepBuilder): void => {
  if (runPending(b.state)) return;
  for (const wake of [b.state.wakes[lostWorkWakeId(b)], ...cardNotes(b)]) {
    if (wake !== undefined && wake.dueAt === HELD_FOR_SEND) rearmLostWork(b, wake, b.now);
  }
};

/**
 * The agent's background work lives in the session (`WORK_ALIVE`): a new session would end it. A
 * resting helper does not: it reported, and a close ends it completed (`workEndAtClose`).
 */
export const workLives = (state: ConversationState): boolean =>
  Object.values(state.items).some(
    (item) => item.body.kind === "work" && WORK_ALIVE.has(item.body.status),
  );

/** Closes the calls a helper that ended (`helper`), or every helper of a closed session, left open. */
export const closeHelperCalls = (
  b: StepBuilder,
  as: "stopped" | "unreturned",
  helper?: string,
): void => {
  for (const { id, runId, by, body } of Object.values(b.state.items)) {
    if (by.kind !== "helper" || body.kind !== "call") continue;
    if (helper !== undefined && by.helperId !== helper) continue;
    b.emit({
      _tag: "ItemClosed",
      runId,
      itemId: id,
      body: body.state === "running" ? { ...body, state: as } : body,
    });
  }
};
