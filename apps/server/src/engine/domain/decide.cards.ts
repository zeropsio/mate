/**
 * The cards the agent draws in its answers (`agentCards`): one whose JSON does not read is drawn
 * nowhere, so the person sees the answer without it, and the agent is told why once its turn ends
 * and draws it again. The note waits as an MCP card's does (`decide.lostWork.ts`): it goes with a
 * message already waiting, else in a turn of its own. A card that fails twice more is given up for
 * words, so no answer is asked for without end.
 *
 * @module engine/domain/decide.cards
 */
import { wakeId as deriveWakeId } from "@t3tools/contracts";
import { type AgentCardKind, cardsDrawn } from "@t3tools/shared/agentCards";
import { listWords } from "@t3tools/shared/listWords";

import type { StepBuilder } from "./decide.step.ts";
import { CARD_UNDRAWN, HELD_FOR_SEND } from "./decide.lostWork.ts";
import { crewCarriesOn, type RunRecord } from "./state.ts";

/** How many times a card is asked for again before the agent says it in words. */
const REDRAWS = 2;

/** The note on the conversation's undrawn card: one, the latest answer's. */
const undrawnWakeId = (b: StepBuilder) =>
  deriveWakeId(b.state.conversationId, CARD_UNDRAWN, "note");

/** How many notes in a row led to this run: a message of the person's begins anew. */
const redrawsBefore = (b: StepBuilder, run: RunRecord): number => {
  let count = 0;
  let at: RunRecord | undefined = run;
  while (at?.trigger.kind === "wake" && at.trigger.cause === CARD_UNDRAWN) {
    count += 1;
    at = at.joins === null ? undefined : b.state.runs[at.joins];
  }
  return count;
};

const undrawnText = (
  undrawn: ReadonlyArray<{ readonly kind: AgentCardKind; readonly why: string }>,
  again: boolean,
): string => {
  const failed = listWords(
    undrawn.map(({ kind, why }) => `your ${kind} fence did not read (${why})`),
  );
  const told = `A card in your last answer was not drawn: ${failed}. The person sees that answer without it and was told nothing.`;
  return again
    ? `${told} Draw it again now: one short sentence, then the whole fence with one valid JSON object. Inside a string write a line break as \\n and a quotation mark as \\". Say nothing of the one that failed.`
    : `${told} It failed ${REDRAWS + 1} times, so draw no card: say in plain words what you propose and ask the person how to go on.`;
};

/** An answer of the agent's own is whole: a card in it that did not draw is told, one that did mends it. */
export const cardsAnswered = (b: StepBuilder, run: RunRecord, answer: string): void => {
  // A crewmate's chat is its crew's to carry on; after a person's Stop nothing goes on by itself.
  if (crewCarriesOn(b.state) || run.stopAsked !== null || run.end?.kind === "stopped") return;
  const cards = cardsDrawn(answer);
  if (cards.length === 0) return;
  const undrawn = cards.flatMap(({ kind, why }) => (why === null ? [] : [{ kind, why }]));
  if (undrawn.length === 0) return forgetUndrawn(b, "the card was drawn");
  const before = redrawsBefore(b, run);
  if (before > REDRAWS) return;
  b.emit({
    _tag: "WakeArmed",
    wakeId: undrawnWakeId(b),
    kind: CARD_UNDRAWN,
    dueAt: run.state === "ended" ? b.now : HELD_FOR_SEND,
    cron: null,
    principal: run.principal,
    joins: run.id,
    text: undrawnText(undrawn, before < REDRAWS),
  });
};

/** The card is drawn, or the person stopped the run that failed to: nothing is asked for. */
export const forgetUndrawn = (b: StepBuilder, reason: string): void => {
  const wakeId = undrawnWakeId(b);
  if (b.state.wakes[wakeId] !== undefined) b.emit({ _tag: "WakeCancelled", wakeId, reason });
};
