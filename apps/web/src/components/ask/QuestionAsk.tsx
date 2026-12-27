/**
 * Where a question a Mate asked the person with its question tool stands, and its words once told:
 * the answer and who gave it, asked again, or left when its turn ended. The run's work draws the
 * question as its Mate's words with these under them (`RunQuestion`); it is answered above the
 * message field.
 */
import { YOU } from "../zerops/SidebarMateRow.logic";
import type { AskState } from "./ask.logic";

/** Where a question stands, as its run's request and the person's answer under it say. */
export type QuestionStanding =
  | { readonly kind: "waiting" }
  /** `by`: who answered (`useRecordedPerson`), `null` where no name is known. */
  | { readonly kind: "answered"; readonly answer: string; readonly by: "you" | string | null }
  /** The same question asked again after it (a lapsed request). */
  | { readonly kind: "asked-again" }
  /** Its turn ended (stopped, cut by a restart) with nobody answering. */
  | { readonly kind: "unanswered" };

function answeredWords(by: string | null): string {
  if (by === null) return "Answered";
  return `${by === "you" ? YOU : by} answered`;
}

/** A question's state on the ask card: its answer and who gave it once answered. */
export function questionAskState(standing: QuestionStanding): AskState {
  switch (standing.kind) {
    case "waiting":
      return { kind: "waiting" };
    case "answered":
      return {
        kind: "done",
        words: `${answeredWords(standing.by)}: ${standing.answer}`,
        told: null,
      };
    case "asked-again":
      return { kind: "replaced", words: "Asked again below" };
    case "unanswered":
      return { kind: "replaced", words: "Not answered: its turn ended" };
  }
}
