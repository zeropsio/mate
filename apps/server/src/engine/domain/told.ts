/**
 * What the agent hears with a person's message that the person did not type: the changes merged
 * since it last spoke, the vault keys added or removed (names, never a value).
 *
 * A Mate is a live process whose beliefs are whatever was sent to it. A change that landed while
 * it was idle would leave it saying "two pull requests wait for review" an hour after both merged
 * (the owner, 2026-09-20). A fact placed in front of its next message cannot be skipped, arrives
 * at the moment it would have checked, and costs nothing when there is nothing to say.
 *
 * It goes to the agent only: the person's message in the record stays exactly what they typed,
 * because the conversation is their record too, and a line they did not write appearing as theirs
 * would be a lie in their own transcript. What the agent was told is the run's own text
 * (`RunQueued.text`), so the record still holds it.
 *
 * Pure: no clock, no network.
 *
 * @module engine/domain/told
 */
import type { ItemFrom } from "@t3tools/contracts";
import { isSlashCommand, PUT_ON_BOARD_NOTE } from "@t3tools/shared/userAsk";
import { messageAbout } from "./state.ts";

/** The tag around the block, so the agent can tell it from the person. */
const OPEN = "<zerops-update>";
const CLOSE = "</zerops-update>";

/** A slash command must reach the provider first, and maintenance carries no orientation. */
export const hearsWhere = (run: {
  readonly maintenance: boolean;
  readonly text: string;
}): boolean => !run.maintenance && !isSlashCommand(run.text);

/**
 * The Board task whose chapter a turn stands in, by its id: the agent names it on the Draft that
 * does the task's work and on no other, since only the agent knows which work is the task's.
 */
const chapterTaskLine = (task: { readonly id: string; readonly title: string | null }): string =>
  `You are working on Board task ${task.title === null ? "" : `"${task.title}" `}(id ${task.id}). ` +
  `When a Draft you open does this task's work, pass task=${task.id} to open-change; for any other work, leave it out.`;

/**
 * The language the person's app runs in: words that fit two languages ("udelej nadpis" reads as
 * Czech or Slovak) are theirs in it. The `<writing>` contract says to answer in the person's
 * language; this line settles which one.
 */
export const localeLine = (locale: string): string =>
  `The person's app runs in the language ${locale}: when their message reads as more than one language, it is in this one.`;

/**
 * The run's own read, the language of the person's app, and the task of its chapter precede its
 * message without changing the person's record.
 */
export const whereWith = (
  told: string,
  run: {
    readonly maintenance: boolean;
    readonly text: string;
    readonly where?: string;
    readonly locale?: string;
  },
  task: { readonly id: string; readonly title: string | null } | null,
): string => {
  if (!hearsWhere(run)) return told;
  const lines = [
    run.where,
    run.locale === undefined ? undefined : localeLine(run.locale),
    task === null ? undefined : chapterTaskLine(task),
  ].filter((line) => line !== undefined);
  if (lines.length === 0) return told;
  const block = `<zerops-where>\n${lines.join("\n")}\n</zerops-where>`;
  return told.trim().length === 0 ? block : `${block}\n\n${told}`;
};

/**
 * The gate's words on calls its driver refused without them (`UnheardRefusals`), in front of the
 * run's message: the agent learns why, once, instead of retrying blind. Run as `whereWith` is.
 */
export const refusedWith = (
  told: string,
  run: {
    readonly maintenance: boolean;
    readonly text: string;
    readonly refused?: ReadonlyArray<string>;
  },
): string => {
  if (run.refused === undefined || run.refused.length === 0 || !hearsWhere(run)) return told;
  const block = [
    "<zerops-refused>",
    "Calls of yours refused since your last message, and why:",
    ...run.refused.map((words) => `- ${words}`),
    "</zerops-refused>",
  ].join("\n");
  return told.trim().length === 0 ? block : `${block}\n\n${told}`;
};

/**
 * What the agent hears after a person's message that goes into its running turn. A driver
 * surfaces such a message beside its next tool result, and an agent may answer it in its
 * thinking alone, which the person never sees: a compaction's summary then counts it answered.
 * An answer written alone, with no tool call after it, ends a Claude turn: the work the person
 * steered stops at the answer. So the answer stands in the same reply as the next step. The
 * message is an addition, a question or another task (the owner, 2026-12-18); another task the
 * agent moves behind the turn by its `queue_after_this` verb, naming the message (`item`).
 */
export const steeredNote = (item?: string): string =>
  "<zerops-note>The person sent this while you work. Your thinking never reaches them: your very next reply starts with words to them, before any tool call. " +
  "If it adds to the current work, say in a line what you take in, and do it. If it is a question, answer it now, then go on working; where the answer needs looking up, say first in a line that you look it up. " +
  (item === undefined
    ? ""
    : `If it is another task, say in a line that you will do it after the current work, naming both, then call queue_after_this with message "${item}" and go on with the current work: it runs as a turn of its own when this one ends. `) +
  "Don't end your turn to answer; end it only when the work is done, or when they ask you to stop or to wait for them.</zerops-note>";

/** What the agent hears after its crew's words in its running turn: nobody waits in the chat for it. */
const CREW_STEERED_NOTE =
  "<zerops-note>Your crew sent this while you work, not the person. Do what it asks, then go on with what you were at; don't end your turn for it.</zerops-note>";

/**
 * The words a running turn takes from the person: the note after them, so the agent answers
 * where the person reads. A slash command goes alone, as `toldWith` keeps it.
 */
export function steeredWith(
  told: string,
  on: { readonly mate?: string; readonly item?: string; readonly crew?: boolean } = {},
): string {
  if (isSlashCommand(told)) return told;
  if (on.crew === true) return `${told}\n\n${CREW_STEERED_NOTE}`;
  const base = steeredNote(on.item);
  const note = on.mate === undefined ? base : `${base}\n${mateRunNote(on.mate)}`;
  return told.trim().length === 0 ? note : `${told}\n\n${note}`;
}

/**
 * After words the person said on a voice call, written down for them: what that changes for the
 * agent. They listen instead of reading, the words may be misheard, and speech is never consent to
 * what cannot be undone.
 */
const CALL_NOTE =
  "<zerops-note>They said this on a voice call and it was written down from speech: a name or a number may be misheard, so check it against the project and ask when it decides the result. " +
  "They are listening, not reading: open your final reply with two or three plain sentences made to be heard (what is done, where they see it, what you need from them), details after. " +
  "Speech is never their consent to what cannot be undone (deleting data or a service, a release to production, a payment, giving out a secret): ask them to write or press it.</zerops-note>";

/**
 * After words the person aimed at a Draft: which one. The composer shows the aim beside the field
 * instead of writing it into the words, so nothing else names the Draft to the agent.
 */
const aimNote = (number: number): string =>
  `<zerops-note>The person sent this about Draft #${number}. Unless their words name another, answer about that Draft and work on it, whichever one you worked on last. If it has merged or closed since, say so.</zerops-note>`;

/**
 * The words as the agent hears them, with what their sending adds after them: `CALL_NOTE` where
 * they came from a call, `aimNote` where they were aimed at a Draft. A slash command goes alone.
 */
export const calledWith = (told: string, from: ItemFrom): string => {
  if (from.kind !== "aimed" || isSlashCommand(told)) return told;
  const called = from.call === true ? saidOnCall(told) : told;
  const about = messageAbout({ from });
  return about === undefined ? called : `${called}\n\n${aimNote(about.number)}`;
};

/**
 * A message's words as the agent hears them when they go again in a turn of their own: with what
 * its kind asks (`PUT_ON_BOARD_NOTE`, `CALL_NOTE`, `aimNote`), since the context it was sent with is not kept.
 */
export const againWith = (text: string, from: ItemFrom): string =>
  calledWith(
    toldWith(text, from.kind === "aimed" && from.board === true ? [PUT_ON_BOARD_NOTE] : []),
    from,
  );

/** An answer given on a call, its note after it: once, on the last of several. */
export const saidOnCall = (words: string): string => `${words}\n\n${CALL_NOTE}`;

/**
 * What the agent hears with a message it moved behind its turn (`Requeue`), when that turn has
 * ended and the message's own begins.
 */
export const requeuedWith = (told: string): string =>
  `<zerops-note>The person sent this while you worked on something else; you moved it here, to do after that work, with queue_after_this. That work has ended: take this up now.</zerops-note>\n\n${told}`;

/**
 * What the agent hears with a message that goes again after a cut that may have let it arrive. A
 * slash command goes alone, as `toldWith` keeps it.
 */
export const resentWith = (told: string, after: string): string =>
  isSlashCommand(told)
    ? told
    : `(Sent again after ${after}; it may have reached you already.)\n\n${told}`;

/** What becomes of the work a message came into: a turn of its own, the message's turn, or nothing. */
export type WorkItCameInto = "goes-on" | "here" | "over";

const ITS_WORK: Readonly<Record<WorkItCameInto, string>> = {
  "goes-on":
    " Answer it here; the work it came into goes on after this turn, in a turn of its own.",
  here: " Answer it, then carry on with the work it came into unless it says otherwise or that work is done.",
  over: "",
};

/**
 * What the agent hears with a message sent into a turn whose session ended (`how`) before it gave a
 * sign of having read it, as that message goes again in a turn of its own.
 */
export const sentAgainWith = (told: string, how: string, work: WorkItCameInto): string =>
  isSlashCommand(told)
    ? told
    : `<zerops-note>The person sent this while you worked, and ${how} before you gave a sign of having read it: it is sent again and may have reached you already.${ITS_WORK[work]}</zerops-note>\n\n${told}`;

/**
 * What the agent also hears of the person's words steered into a run another Mate's message, or a
 * connected assistant's, started: they are the person's, answered here, while the turn's end still
 * goes back to that sender.
 */
const mateRunNote = (mate: string): string =>
  `<zerops-note>Your owner wrote this while you work on ${mate}'s message: answer them here. Your answer at the end of this turn still goes back to ${mate}, so finish with it written for ${mate}.</zerops-note>`;

/**
 * The person's words with the context in front of them, or the words exactly as they were when
 * there is none. A slash command goes alone: an agent runs one only when it opens the message, and
 * a block in front turns it into prose the model answers.
 */
export function toldWith(text: string, context: ReadonlyArray<string> | undefined): string {
  const lines = (context ?? []).map((line) => line.trim()).filter((line) => line.length > 0);
  if (lines.length === 0 || isSlashCommand(text)) return text;
  const block = [OPEN, ...lines, CLOSE].join("\n");
  // A message of pictures alone has no words: the block is then the whole of its text.
  return text.trim().length === 0 ? block : `${block}\n\n${text}`;
}
