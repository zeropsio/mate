/**
 * crewMateVerbs — which press a Mate's verb on its own crew is, and whom it acts for.
 *
 * A Mate tells its crew's lead, stops its crew's run or finishes it only when the person asks it
 * to in conversation; starting a run stays the person's press on the crew-run card. So a verb acts
 * for the person whose own message runs the calling turn, as that person's press: the same
 * command, judged at the same door and decided the same way as their press on the crew's card. A
 * turn nobody at the keyboard asked for (a crew's report, another Mate's message, a task, a wake)
 * never steers the crew, and neither does the crew's own work: a crewmate's thread has no verb.
 *
 * @module crewMateVerbs
 */
import type { CrewCommand } from "@t3tools/contracts";

import type { TurnPrincipal } from "../ZeropsTurnAdmission.ts";
import type { CrewMateVerb } from "./crewSeams.ts";

export type CrewMatePress =
  | {
      readonly kind: "press";
      readonly press: CrewCommand;
      readonly as: Extract<TurnPrincipal, { readonly kind: "session" }>;
      /** What the model reads back once the crew took the press. */
      readonly done: string;
    }
  | { readonly kind: "refused"; readonly text: string };

const NOBODY_ASKED =
  "Only the person's own message in this conversation can ask this of the crew, and this turn " +
  "is not one. Tell the person; they can do it on the crew's card.";

/** The person's words as the lead reads them: from the Mate, on the person's behalf. */
const relayed = (words: string): string =>
  `From your Mate, passing on what the person asked in its conversation:\n\n${words}`;

/**
 * The press `verb` is when `asker` runs the calling turn (`turnPrincipalOf` of its run, `null`
 * when nothing runs there) and `crewRun` is the run the crew is on or starting, if any.
 */
export const crewMatePress = (
  verb: CrewMateVerb,
  asker: TurnPrincipal | null,
  crewRun: string | null,
): CrewMatePress => {
  if (asker === null || asker.kind !== "session") return { kind: "refused", text: NOBODY_ASKED };
  switch (verb.verb) {
    case "tell":
      return {
        kind: "press",
        press: { _tag: "tell", text: relayed(verb.words), mentions: [] },
        as: asker,
        done: "The lead has the person's words. Its answer reaches the crew's card and its report.",
      };
    case "stop":
    case "finish":
      if (crewRun === null) {
        return {
          kind: "refused",
          text: "The crew has no run on, so there is nothing to " + verb.verb + ".",
        };
      }
      return {
        kind: "press",
        press: { _tag: verb.verb, runId: crewRun },
        as: asker,
        done:
          verb.verb === "stop"
            ? "The crew's run is stopping. Its report comes to the conversation that started it."
            : "The crew's run is finishing. Its report, with what landed, comes to the conversation that started it.",
      };
  }
};
