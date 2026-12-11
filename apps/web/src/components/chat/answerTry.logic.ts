/**
 * An answer's one *Try it* line: its last paragraph, one line that starts "Try it:" (the agent may
 * dress the mark in bold), which says how to try what the turn built. Read out of the words so the
 * answer draws it as a press that opens what was built, beside how to try it.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";

import { openSiteInPanel } from "~/zerops/openInMatePanel";

import type { OutcomeModel } from "./conversation.logic";

/** "Try it:", bare or dressed in markdown's bold or italics. */
const MARK = /^\s*(?:[*_]{1,2})?try it:(?:[*_]{1,2})?\s*/iu;
const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/u;
const LINKS = /\[([^\]]+)\]\([^)]*\)/gu;
const BARE = /https?:\/\/[^\s)>]+/u;

export interface AnswerTry {
  /** The words before it, as they were written. */
  readonly rest: string;
  /** How to try it, after its mark, links read as their words: "open the sign-up form." */
  readonly words: string;
  /** Opens what was built beside the conversation. */
  readonly open: () => void;
}

/**
 * The answer's *Try it* line and the words before it, its press opening the address the line names
 * (its first link, else a bare address), else the service its turn left running; `null` where its
 * last paragraph is no such line, where it opens nothing, or outside a conversation, so the line
 * stays in the words as written.
 */
export function answerTryOf(
  text: string,
  report: OutcomeModel | null,
  conversation: ScopedThreadRef | null,
): AnswerTry | null {
  const line = tryLineOf(text);
  if (line === null || conversation === null) return null;
  const url =
    line.url ??
    report?.live.find((service) => service.tone === "ok" && service.url !== null)?.url ??
    null;
  if (url === null) return null;
  return { rest: line.rest, words: line.words, open: () => openSiteInPanel(conversation, url) };
}

function tryLineOf(
  text: string,
): { readonly rest: string; readonly words: string; readonly url: string | null } | null {
  const paragraphs = text.trimEnd().split(/\n\s*\n/u);
  const last = paragraphs.at(-1) ?? "";
  if (paragraphs.length < 2 || last.includes("\n") || !MARK.test(last)) return null;
  const line = last.replace(MARK, "");
  const words = line.replace(LINKS, "$1").replace(/[*_`]/gu, "").trim();
  if (words === "") return null;
  const url = LINK.exec(line)?.[2] ?? BARE.exec(line)?.[0] ?? null;
  return { rest: paragraphs.slice(0, -1).join("\n\n").trim(), words, url };
}
