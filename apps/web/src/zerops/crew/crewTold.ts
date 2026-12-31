/**
 * What a crew's message to an agent is for whoever reads the conversation: a piece handed over,
 * somebody's words, work sent back, others' work that went in, or a note of the crew's own. What
 * the engine tells the agent to do about it is the agent's alone. Pure.
 */
import type { CrewCard } from "@t3tools/contracts";
import { crewCarriedWords, crewLandedTitles, crewNoteOf } from "@t3tools/shared/crewPieces";

/** Whose words they are: `null` where the message names nobody. */
type By = string | null;

/** A note of the crew's own: what happened to the piece, or what the crewmate was asked for. */
export type CrewToldNote =
  /** The lead took the piece as reported. */
  | { readonly is: "accepted"; readonly by: By }
  /** Code that went in meanwhile was merged into its copy, or there was none. */
  | { readonly is: "took" }
  | { readonly is: "took-nothing" }
  /** The same piece goes on: after a pause, a restart, for another look, or on somebody's words. */
  | { readonly is: "goes-on"; readonly words?: string }
  | { readonly is: "report" }
  | { readonly is: "app"; readonly by: string }
  | { readonly is: "show"; readonly host: string }
  | { readonly is: "give-back"; readonly host: string }
  | { readonly is: "check"; readonly output: string }
  | { readonly is: "clash"; readonly paths: ReadonlyArray<string> }
  /** To the lead: a crewmate's piece stopped, and why. */
  | { readonly is: "stopped"; readonly by: string; readonly why: string }
  | { readonly is: "describe" }
  | { readonly is: "draft" }
  /** The message's own heading says it all. */
  | { readonly is: "plain"; readonly text: string };

export type CrewTold =
  /** A piece handed over: its brief, and when it is done. */
  | { readonly kind: "piece"; readonly words: string; readonly doneWhen: string | null }
  /** The crew's new task, told to its lead. */
  | { readonly kind: "goal"; readonly words: string }
  /** Pieces that went into the Mate's code, by their titles. */
  | { readonly kind: "landed"; readonly titles: ReadonlyArray<string> }
  /**
   * Words to it, by the crewmate who wrote them; `by` is `null` where its Mate did (`byMate`), a
   * person (an answer), or the crew itself.
   */
  | {
      readonly kind: "said";
      readonly by: By;
      readonly byMate?: true;
      readonly did: "wrote" | "answered" | "asked" | "finished";
      readonly words: string;
    }
  /** Its work came back from a review, with what to change; `by` is `null` where a person did it. */
  | { readonly kind: "sent-back"; readonly by: By; readonly words: string }
  | { readonly kind: "note"; readonly note: CrewToldNote };

const note = (told: CrewToldNote): CrewTold => ({ kind: "note", note: told });

/** Words name the conversation they come from only where the crewmate's Mate wrote them. */
const mateWrote = ({ links }: CrewCard): { readonly byMate?: true } =>
  links.some((link) => link.kind === "conversation") ? { byMate: true } : {};

const goesOn = (words: string): CrewTold =>
  note(words === "" ? { is: "goes-on" } : { is: "goes-on", words });

export function crewToldOf(
  card: { readonly title: string; readonly text: string; readonly typed?: CrewCard | undefined },
  /** The conversation is the crew's lead's own. */
  leads = false,
): CrewTold {
  const { typed } = card;
  if (typed === undefined) {
    const titles = crewLandedTitles(card.text);
    return titles.length > 0
      ? { kind: "landed", titles }
      : { kind: "piece", words: card.text.trim(), doneWhen: null };
  }
  const why = typed.why.trim();
  const from = typed.links.find((link) => link.kind === "crewmate");
  const by = from?.kind === "crewmate" ? from.handle : null;
  const at = typed.links.find((link) => link.kind === "host");
  const host = at?.kind === "host" ? at.host : null;
  switch (typed.kind) {
    case "task":
      return { kind: "piece", words: why, doneWhen: typed.doneWhen };
    case "goal":
      return { kind: "goal", words: typed.title };
    case "rework":
      return { kind: "sent-back", by, words: why };
    case "review":
      return { kind: "said", by, did: "finished", words: why };
    case "question":
      return { kind: "said", by, did: "asked", words: why };
    case "answer":
      return host === null
        ? {
            kind: "said",
            by,
            ...mateWrote(typed),
            did: "answered",
            words: why,
          }
        : note({ is: "plain", text: typed.title });
    case "message":
      return messageTold(card.text, why, by, typed, leads);
    case "continue":
      return crewNoteOf(why) === null
        ? goesOn(crewCarriedWords(typed.why, card.text))
        : crewsNote(why, by);
    case "nudge":
      return note({ is: "report" });
    case "fix":
      return note({ is: "check", output: why });
    case "resolve":
      return note({
        is: "clash",
        paths: typed.links.flatMap((link) => (link.kind === "path" ? [link.path] : [])),
      });
    case "claim-start":
      return note(host === null ? { is: "plain", text: typed.title } : { is: "show", host });
    case "claim-release":
      return note(host === null ? { is: "plain", text: typed.title } : { is: "give-back", host });
    case "describe":
      return note({ is: "describe" });
    case "draft":
      return note({ is: "draft" });
    default:
      return note({ is: "plain", text: typed.title });
  }
}

/** One of the crew's own notes (`crewNoteOf`), as the reader is told it. */
function crewsNote(words: string, by: By): CrewTold {
  switch (crewNoteOf(words)) {
    case "accepted":
      return note({ is: "accepted", by });
    case "took":
      return note({ is: "took" });
    case "tookNothing":
      return note({ is: "took-nothing" });
    case "app":
      return by === null ? note({ is: "goes-on" }) : note({ is: "app", by });
    case null:
      return note({ is: "goes-on" });
  }
}

/** A message: the crew's own news first, else the words of whoever it names. */
function messageTold(text: string, why: string, by: By, typed: CrewCard, leads: boolean): CrewTold {
  const titles = crewLandedTitles(why === "" ? text : why);
  if (titles.length > 0) return { kind: "landed", titles };
  if (crewNoteOf(why) !== null) return crewsNote(why, by);
  // The crew's word to its lead about no piece: its heading is the news, the rest is the agent's.
  if (typed.taskId === null) return note({ is: "plain", text: typed.title });
  // Nobody writes to the lead but the crew: a message naming a crewmate says its piece stopped.
  if (leads && by !== null) return note({ is: "stopped", by, why });
  return {
    kind: "said",
    by,
    ...mateWrote(typed),
    did: "wrote",
    words: why === "" ? typed.title : why,
  };
}

/** Whether it holds words to read, or is one line of what happened: what follows keeps that room. */
export const crewToldHoldsWords = (told: CrewTold): boolean => {
  switch (told.kind) {
    case "piece":
    case "goal":
    case "said":
    case "sent-back":
      return told.words !== "";
    case "landed":
      return false;
    case "note":
      return (
        (told.note.is === "check" && told.note.output !== "") ||
        (told.note.is === "clash" && told.note.paths.length > 0) ||
        (told.note.is === "goes-on" && told.note.words !== undefined) ||
        (told.note.is === "stopped" && told.note.why !== "")
      );
  }
};
