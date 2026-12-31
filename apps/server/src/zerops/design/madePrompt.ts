/**
 * What a make asks the provider, and what it is called. HQ hands a make's `words` to the provider
 * as its prompt as they come (for a cutout it adds only a transparent ground), so what each act of
 * a picture does is said here: its instruction first, the person's words last and whole. What a
 * person reads (the file's name, History, the box) is said from their own words, never from the
 * instruction.
 */
import type { MadeKind } from "@t3tools/contracts";
import { wordsOfPicture } from "@t3tools/shared/design/pictures";

/** HQ's bound on a make's words: the instruction and the person's words together. */
export const MADE_WORDS_MOST = 4000;

/** A picture's act (`MadeAct`) that is more than its words, as the provider is told it. */
const INSTRUCTIONS: Readonly<Record<string, string>> = {
  cutout:
    "Remove the background of this picture. Keep the subject exactly as it is, with clean edges, and add nothing. Leave it on a transparent background.",
  wider:
    "Extend the scene at the left and right to fill the wider frame. Keep everything already in the picture unchanged.",
  another: "Make another take of this picture: the same subject in the same style, composed anew.",
  change: "Keep everything in this picture except what these words change:",
};

/** How the person's words follow an act's instruction. */
const WORDS_LEAD: Readonly<Record<string, string>> = {
  another: "What is different: ",
};

/** A make with no words of the person's, called by the picture it starts from and its act. */
const ACT_SAID: Readonly<Record<string, string>> = {
  cutout: "cutout",
  wider: "wider",
  another: "again",
  change: "changed",
};

/**
 * What the provider is asked: a new picture's or a video's words as they are; a picture's act its
 * instruction, then the person's words, if any. A change with no words asks nothing (""), as a new
 * picture with none does: HQ refuses it in its words.
 */
export function madePrompt(kind: MadeKind, act: string, words: string): string {
  const instruction = kind === "video" ? undefined : INSTRUCTIONS[act];
  if (instruction === undefined) return words;
  if (words.trim() === "") return act === "change" ? "" : instruction;
  return `${instruction}\n\n${WORDS_LEAD[act] ?? ""}${words}`;
}

/** Whether an act can be made with no words of the person's: its instruction says it all. */
export const wordsNeeded = (kind: MadeKind, act: string): boolean =>
  madePrompt(kind, act, "") === "";

/** The refusal where the instruction and the words together pass HQ's bound; null where they fit. */
export function promptTooLong(kind: MadeKind, act: string, words: string): string | null {
  const asked = madePrompt(kind, act, words);
  if (asked.length <= MADE_WORDS_MOST) return null;
  const most = MADE_WORDS_MOST - (asked.length - words.length);
  return `Say it in at most ${most.toLocaleString("en-US")} characters.`;
}

/**
 * What a make is called, for its file and whatever a person reads of it: their own words; with
 * none, the picture it starts from and what was done ("egret cutout"); "" where neither is known.
 */
export function madeSaid(act: string, words: string, from: string | undefined): string {
  if (words.trim() !== "") return words;
  const done = ACT_SAID[act];
  return from === undefined || done === undefined ? "" : `${wordsOfPicture(from)} ${done}`;
}
