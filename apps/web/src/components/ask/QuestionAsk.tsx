/**
 * A question a Mate asked the person with its question tool, as the conversation's one card of an
 * ask: "Opal asks", the question on one line, its choices on one quiet line, and Answer, which takes
 * the person to where it is answered (the question above the composer, its choices and its field).
 * Answered, it is a line where it stood saying the answer and who gave it; asked again, or left
 * when its turn ended, a line saying so. Props only: the timeline reads the run's request and the
 * answer under it.
 */
import { AskCard, AskFooter } from "./AskCard";
import type { AskState } from "./ask.logic";

/** Where a question stands, as its run's request and the person's answer under it say. */
export type QuestionStanding =
  | { readonly kind: "waiting" }
  /** `by`: who answered, `null` for the reader (`You`). */
  | { readonly kind: "answered"; readonly answer: string; readonly by: string | null }
  /** The same question asked again after it (a lapsed request). */
  | { readonly kind: "asked-again" }
  /** Its turn ended (stopped, cut by a restart) with nobody answering. */
  | { readonly kind: "unanswered" };

/** A question's state on the ask card: its answer and who gave it once answered. */
export function questionAskState(standing: QuestionStanding): AskState {
  switch (standing.kind) {
    case "waiting":
      return { kind: "waiting" };
    case "answered":
      return {
        kind: "done",
        words: `${standing.by ?? "You"} answered: ${standing.answer}`,
        told: null,
      };
    case "asked-again":
      return { kind: "replaced", words: "Asked again below" };
    case "unanswered":
      return { kind: "replaced", words: "Not answered: its turn ended" };
  }
}

export function QuestionAskCard({
  askId,
  mateName,
  questions,
  options,
  standing,
  onAnswer,
}: {
  /** The run's request: what the question above the composer names. */
  readonly askId: string;
  readonly mateName: string;
  /** What it asks, in its words, in order; the first is the card's title. */
  readonly questions: ReadonlyArray<string>;
  /** The first question's choices, in order; none for a question answered in words. */
  readonly options: ReadonlyArray<string>;
  readonly standing: QuestionStanding;
  /** Goes to where it is answered: the question above the composer. */
  readonly onAnswer?: (() => void) | undefined;
}) {
  const state = questionAskState(standing);
  const [first = ""] = questions;
  const more = questions.length - 1;
  const line =
    options.length > 0
      ? options.join(" · ")
      : more > 0
        ? `and ${more === 1 ? "1 more question" : `${more} more questions`}`
        : null;
  return (
    <AskCard
      askId={askId}
      density="full"
      footer={
        <AskFooter
          density="full"
          main={onAnswer === undefined ? null : { label: "Answer", onPress: onAnswer }}
          state={state}
        />
      }
      kind="question"
      label={`${mateName} asks`}
      state={state.kind}
      // Told without an answer, its line names the question.
      subject={standing.kind === "answered" ? undefined : first}
      title={first}
      where={null}
      why={line === null ? null : { who: mateName, words: line }}
    />
  );
}
