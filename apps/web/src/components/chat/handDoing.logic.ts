/**
 * What a Mate's hand on the canvas says it does, in a person's words, from the working card's own
 * line (`nowLineOf`), where its hand has no call of its own to say it by (`handCallWords`): waiting
 * on a person, writing to them, starting. A command never shows as itself (its code means nothing
 * to the person looking). Null where the run does nothing a hand could say: it is over, stopped,
 * paused or away.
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
      return "working";
    case "step":
      return handCallWords({ step: line.step.kind, writing: false });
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
 * What a hand says it does by its own calls, one table for every plate and face of it (this Mate's,
 * a subagent's, another Mate's): drawing only while a call of it writes the design (`writing`);
 * reading, looking at the page and looking something up by the call's kind; any other call working;
 * no call, thinking.
 */
export function handCallWords(hand: {
  readonly step?: string | undefined;
  readonly writing: boolean;
}): string {
  if (hand.writing) return "drawing";
  switch (hand.step) {
    case undefined:
      return "thinking";
    case "read":
    case "search":
      return "reading your pages";
    case "look":
      return "looking at the page";
    case "web":
      return "looking something up";
    default:
      return "working";
  }
}
