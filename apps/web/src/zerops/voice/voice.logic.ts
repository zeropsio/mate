/**
 * Voice's words and its one reading of an answer: what of the Mate's reply is said aloud. Claude
 * writes every word; the voice reads the first paragraph of its answer exactly, never more.
 */
import type { VoiceCallEndReason, VoiceRefusal } from "@t3tools/contracts";

/** Told to the agent with a spoken message, so its answer starts with what can be read aloud. */
export const SPOKEN_TURN_NOTE =
  "The person said this aloud on a voice call, so a word may be misheard. Begin your answer with one to three short sentences that make sense read aloud: no code, paths, links or lists in them.";

/** The longest a read-aloud part grows: a voice reading a page loses its listener. */
const SPOKEN_LIMIT = 420;

/**
 * The first paragraph of an answer as a voice reads it, once it is whole: a later paragraph has
 * begun, or the answer is complete. Markdown is read as its words; a paragraph that is code, a list
 * or a table is not read at all. Undefined while it may still grow, or when nothing is readable.
 */
export function firstSpokenPart(text: string, complete: boolean): string | undefined {
  const trimmed = text.replace(/^\s+/, "");
  const end = trimmed.search(/\n\s*\n/);
  if (end === -1 && !complete) return undefined;
  const paragraph = (end === -1 ? trimmed : trimmed.slice(0, end)).trim();
  if (paragraph.length === 0 || /^(```|\s*[-*+] |\s*\d+\. |\|)/.test(paragraph)) return undefined;
  const words = paragraph
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|\*|_)(\S[^*_]*?)\1/g, "$2")
    .replace(/^#+\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (words.length <= SPOKEN_LIMIT) return words;
  const cut = words.slice(0, SPOKEN_LIMIT);
  const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return sentenceEnd > 0 ? cut.slice(0, sentenceEnd + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** Why voice cannot run now, from the person's side, with the one way on. */
export function voiceRefusalWords(refusal: VoiceRefusal, mateName: string): string {
  switch (refusal) {
    case "no-key":
      return `Add an OpenAI key to talk with ${mateName}.`;
    case "not-yours":
      return `${mateName}'s voice runs on another person's OpenAI key, so only they can talk with it.`;
    case "key-refused":
      return "OpenAI no longer accepts this key. Replace it to talk again.";
    case "no-credit":
      return "The OpenAI account behind this key is out of credit.";
    case "openai-failed":
      return "OpenAI did not answer. Try again.";
    case "storage-failed":
      return `The key could not be saved on ${mateName}'s computer. Try again.`;
  }
}

/** Why a call ended, said once where the call was. */
export function callEndedWords(reason: VoiceCallEndReason, mateName: string): string {
  switch (reason) {
    case "time-limit":
      return "The call reached its 30 minutes. Press the face to talk again.";
    case "moved":
      return `The call with ${mateName} moved to another tab or device.`;
    case "key-gone":
      return "The OpenAI key was removed, so the call ended.";
    case "access-gone":
      return `You no longer run ${mateName}, so the call ended.`;
  }
}

/** The browser's refusal of the microphone, with what lets it through. */
export const MIC_BLOCKED =
  "The browser blocked the microphone. Allow it for this site, then press again.";
