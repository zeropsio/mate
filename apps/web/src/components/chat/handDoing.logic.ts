/**
 * What a Mate's hand on the canvas says it does, in a person's words, from the working card's own
 * line (`nowLineOf`): one reader of the run's step for both. A command never shows as itself (its
 * code means nothing to the person looking): the Mate is drawing. Null where the run does nothing
 * a hand could say: it is over, stopped, paused or away.
 */
import type { nowLineOf } from "./runCard.logic";

export function handDoingWords(line: ReturnType<typeof nowLineOf>): string | null {
  switch (line.kind) {
    case "thinking":
    case "condensing":
      return "thinking";
    case "starting":
      return "starting";
    case "writing":
      return "writing to you";
    case "after":
      return "waiting for its subagents";
    case "waiting":
      if (line.whose !== undefined) {
        return line.on === "answer"
          ? `waiting for ${line.whose}'s answer`
          : `waiting for ${line.whose} to allow it`;
      }
      return line.on === "answer" ? "waiting for your answer" : "waiting for you to allow it";
    case "operation":
      return "checking the app";
    case "several":
      return "drawing";
    case "step":
      return stepDoingWords(line.step.kind);
    case "working":
    case "away":
    case "silent":
    case "paused":
    case "stopping":
    case "worked":
      return null;
  }
}

/**
 * What a hand says it does while one call of its runs, by the call's kind: a subagent's plate says
 * it from its own call, as its Mate's says it from the working card's line.
 */
export function stepDoingWords(kind: string): string {
  switch (kind) {
    case "read":
    case "search":
      return "reading your pages";
    case "look":
      return "looking at the page";
    case "web":
      return "looking something up";
    default:
      return "drawing";
  }
}
