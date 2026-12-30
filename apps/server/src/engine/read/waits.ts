/**
 * What each message its agent does not have yet waits for, by the engine's own order: the queue
 * holds runs the page's window may not, so only the engine can count those ahead.
 *
 * @module engine/read/waits
 */
import type { MessageWait, RunId } from "@t3tools/contracts";

import { newWorkWaits, queueOrder } from "../domain/decide.queue.ts";
import { opening, sameTurnRow } from "../domain/decide.runs.ts";
import { needsPrepare, paused } from "../domain/decide.step.ts";
import { RESTARTED } from "../domain/decide.restart.ts";
import { activeRun, type ConversationState, type RunRecord } from "../domain/state.ts";

/** A message of someone's, never a wake or the engine's own housekeeping. */
const isMessage = (run: RunRecord): boolean => run.trigger.kind === "person" && !run.maintenance;

const wait = (
  run: RunRecord,
  on: MessageWait["on"],
  more: Partial<Pick<MessageWait, "until" | "ahead">> = {},
): MessageWait => ({ runId: run.id, on, until: null, ...more });

/** The archive holds first, then a usage limit, then the crew's setup. */
const heldFor = (state: ConversationState, run: RunRecord): MessageWait | null => {
  if (state.archived) return wait(run, "restore");
  if (paused(state))
    return wait(run, "limit", {
      until: typeof state.pausedUntil === "number" ? state.pausedUntil : null,
    });
  return state.heldBy === null ? null : wait(run, "crew");
};

/** The message let in: only a session asked for and not answered is a reason the record holds. */
const admittedFor = (state: ConversationState): MessageWait | null => {
  const run = activeRun(state);
  if (run?.state !== "admitted" || !isMessage(run)) return null;
  if (run.resentAfter === RESTARTED) return wait(run, "restart");
  const ready =
    state.closing === null &&
    (!needsPrepare(run) ||
      (run.prepare === "done" && run.preparedFor === (state.agent?.instanceId ?? null)));
  return ready && opening(state, run.id) ? wait(run, "agent") : null;
};

export const waitsOf = (state: ConversationState): ReadonlyArray<MessageWait> => {
  const waits: Array<MessageWait> = [];
  const admitted = admittedFor(state);
  if (admitted !== null) waits.push(admitted);
  const order = queueOrder(state);
  /** The messages that go as one turn with the first of them wait for what it waits for. */
  let row: { readonly ids: ReadonlySet<RunId>; readonly ahead: number } | null = null;
  let ahead = 0;
  order.forEach((id, index) => {
    const run = state.runs[id];
    if (run === undefined) return;
    if (row === null || !row.ids.has(id))
      row = { ids: new Set(sameTurnRow(state, order.slice(index)).map((one) => one.id)), ahead };
    if (!isMessage(run)) return;
    ahead += 1;
    const held = heldFor(state, run);
    if (held !== null) waits.push(held);
    else if (run.resentAfter === RESTARTED) waits.push(wait(run, "restart"));
    else if (row.ahead > 0) waits.push(wait(run, "messages", { ahead: row.ahead }));
    else if (state.activeRunId !== null || index > 0 || newWorkWaits(state, id))
      waits.push(wait(run, "work"));
  });
  return waits;
};
