/**
 * `use_their_computer_now`: the agent hands on the person's word that it may click and type while they
 * use their computer. It is taken only where the words stand in what the person sent into this run,
 * typed by them: nothing the agent says of itself, reads on a page or hears from another Mate or the
 * voice of a call is one. Whether they mean it only the agent can tell, so the page shows the person
 * their own message for as long as it holds, with the press that ends it. Taking it back needs no quote.
 *
 * @module zerops/computer/goAheadVerb
 */
import * as Effect from "effect/Effect";

import type { ThreadTool } from "../../spi/threadToolPolicy.ts";
import { chooseComputer, reachable, type ComputerRecord, type KeptComputers } from "./record.ts";
import { RECORDS_UNREAD_WORDS, refusalWords, type Why } from "./wire.ts";
import type { GoAheadGiven } from "./goAheads.ts";

/** One thing the person said into the run, as the engine reads it. */
interface Said {
  readonly text: string;
  readonly at: number;
}

/** What the page shows of a message; the rest of a long one says nothing more of it. */
const SAID_MOST = 200;

/** Words alone, so that how the agent quotes them changes nothing. */
const plain = (text: string): string =>
  ` ${text
    .normalize("NFC")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

/** What of theirs has these words, the latest one: `said` is how the page shows it. */
export const saidByPerson = (
  all: ReadonlyArray<Said>,
  words: string,
): { readonly said: string; readonly at: number } | undefined => {
  const quote = plain(words);
  const found =
    quote.trim() === "" ? undefined : all.findLast(({ text }) => plain(text).includes(quote));
  if (found === undefined) return undefined;
  const { at, text } = found;
  const said = text.replaceAll(/\s+/gu, " ").trim();
  return {
    said: said.length > SAID_MOST ? `${said.slice(0, SAID_MOST - 1).trimEnd()}…` : said,
    at,
  };
};

const refused = (text: string) => ({ text, isError: true });

export const goAheadVerb = (options: {
  readonly conversation: string | undefined;
  /** The run the conversation is on and what the person said into it; none while nothing runs. */
  readonly run: (conversation: string) => Effect.Effect<
    | {
        readonly id: string;
        readonly askedBy: string | null;
        readonly why: Why;
        readonly helperFor?: string | null;
        readonly said: ReadonlyArray<Said>;
      }
    | "unreadable"
    | undefined
  >;
  /** Which of the Mate's computers is meant, and what it said to the word. */
  readonly computers: Effect.Effect<KeptComputers>;
  readonly give: (
    computer: ComputerRecord,
    given: Omit<GoAheadGiven, "computer">,
  ) => Effect.Effect<{ readonly text: string; readonly isError: boolean }>;
  /** The person took it back, on every computer of theirs: whether each heard that. */
  readonly takeBack: Effect.Effect<boolean>;
  /** Ends what was said for a run the conversation is on no more. */
  readonly settle: (conversation: string) => Effect.Effect<void>;
}): ThreadTool => ({
  name: "use_their_computer_now",
  description:
    "After the person clearly said yes to you using their computer right now, while they are at it: quote their own words, and clicking and typing in apps there (`computer device`) stops waiting for them to leave the keyboard. It holds until this turn ends; they see it in Your computers and can end it there. Ask them first. Looking never needs it. The moment they say you should not, or want the computer to themselves, call it with take_back true, before anything else.",
  inputSchema: {
    type: "object",
    properties: {
      words: {
        type: "string",
        description:
          "The person's words that say yes, exactly as they stand in their message or answer.",
      },
      computer: {
        type: "string",
        description: "Which computer, by its name, where they have more than one.",
      },
      take_back: {
        type: "boolean",
        description:
          "True once they took their yes back: clicking and typing waits for them again on all their computers. Then nothing else is needed.",
      },
    },
    additionalProperties: false,
  },
  run: (input) =>
    Effect.gen(function* () {
      const asked = (typeof input === "object" && input !== null ? input : {}) as {
        readonly words?: unknown;
        readonly computer?: unknown;
        readonly take_back?: unknown;
      };
      const { conversation } = options;
      if (conversation && asked.take_back === true) {
        const heard = yield* options.takeBack;
        return {
          text: heard
            ? "Taken back: clicking and typing on their computers waits again while they use them."
            : "Taken back here, but a computer of theirs did not answer, so it may go on for up to a minute and a half there. Tell them, and click and type nothing.",
          isError: !heard,
        };
      }
      const run = conversation === undefined ? undefined : yield* options.run(conversation);
      if (run === "unreadable")
        return refused("I could not read this turn just now. Try once more.");
      const { computers, unreadable } = yield* options.computers;
      const named = typeof asked.computer === "string" ? asked.computer : undefined;
      const meant = chooseComputer(computers, named);
      const targets = "refused" in meant ? reachable(computers) : [meant];
      const name = targets[0]?.computer.name ?? "Their computer";
      if (unreadable) return refused(RECORDS_UNREAD_WORDS);
      if ("refused" in meant && computers.length === 0) return refused(meant.refused);
      const unnamed = targets.find(({ person }) => !person?.trim());
      if (unnamed) return refused(refusalWords(unnamed.computer.name, "unnamed", false));
      if (!conversation || !run) return refused(refusalWords(name, "other", false));
      for (const { computer, person } of targets) {
        if (run.askedBy !== person) {
          const why = person === run.helperFor ? "helper" : run.why;
          return refused(refusalWords(computer.name, why, true));
        }
      }
      if (typeof asked.words !== "string") return refused("words: what the person said.");
      if ("refused" in meant) {
        const names = targets.map(({ computer }) => `"${computer.name}"`).join(", ");
        return refused(`Say which of their computers you mean: ${names}.`);
      }
      const found = saidByPerson(run.said, asked.words);
      if (found === undefined) {
        return refused(
          "These words stand in nothing the person wrote to you in this turn, so nothing changed. Ask them whether you may use their computer now, and quote their answer. What they say on a call is not in it: there they press Let it click now in Your computers.",
        );
      }
      const answer = yield* options.give(meant, { ...found, in: { conversation, run: run.id } });
      // The run may have ended while the word was on its way, before there was anything to end.
      yield* options.settle(conversation);
      return answer;
    }),
});
