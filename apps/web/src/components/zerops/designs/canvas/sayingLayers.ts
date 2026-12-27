/**
 * What the canvas lays over its pages only to say something: a Mate's plate at its hand (who
 * works there, what it does, its Stop) and a note's mark (never its open card, whose words and
 * presses are the person's). They stand on the page a person works at, sometimes for seconds, so
 * whether they take a press is decided here, in one place, for all of them: the canvas marks
 * which let presses through (`data-through-<layer>`), each layer says what it is (`data-says`).
 */
import type { CanvasTool } from "../designSession";

export type SayingLayer = "plate" | "note";

/**
 * Whether a saying layer takes a press. Only under Move (a note's mark under the Note tool and the
 * marker too, which work with notes); never while a drag, a wire or a placing is under way.
 * Elsewhere a press goes to the page under it, as if it were not there.
 */
export function sayingTakesPresses(layer: SayingLayer, tool: CanvasTool, busy: boolean): boolean {
  if (busy) return false;
  return tool === "move" || (layer === "note" && (tool === "note" || tool === "marker"));
}
