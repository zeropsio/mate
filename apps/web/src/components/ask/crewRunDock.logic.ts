/**
 * The crew's current run above the composer: while something of it waits on the reader and its
 * card is not in view in the Mate's own conversation — scrolled away, or never there because the
 * run was started from the Crew tab or from another conversation — the run stands there compact,
 * as any ask out of view does (`dockAsk`), so one screen never says it twice. It says what waits
 * in the header's words (`crewRunWaitWords`), wears the face of the crewmate it is about, says how
 * long where the crew knows, and goes to its card only where the card stands in this conversation.
 *
 * What stands above the composer when more than this waits is the composer's decision
 * (`composerAsk`): the Mate's own approval, question and value come first, and this is one ask
 * among those its cards offered to dock.
 */
import type { CrewRun, CrewRunStarting } from "@t3tools/contracts";

import { crewRunWaitWords } from "../zerops/crew/CrewStrip.logic";
import { askKeyOf } from "./ask.logic";
import type { CrewRunCard, CrewRunFace } from "./crewRunCard.logic";

/**
 * A crew run's card as what reads whether it is in view names it; the run with no card is named
 * by its crew alone, so nothing ever says it is in view.
 */
export function crewRunCardId(key: string | null): string {
  return key === null ? "crew-run" : `crew-run:${key}`;
}

export interface CrewRunDock {
  /** What the composer reads whether its card is in view by (`crewRunCardId`). */
  readonly askId: string;
  /** What waits, as the header's press says it. */
  readonly words: string;
  /** How long it has waited; `null` where the crew does not say since when. */
  readonly waited: string | null;
  /** The crewmate it is about, else the lead; `null` with neither. */
  readonly face: CrewRunFace | null;
  /** The run's card in this conversation, by its key, which "Show in conversation" goes to. */
  readonly card: string | null;
}

/** The card that names the crew's current run, by its key: the start's, else the run's. */
export function crewRunCardKey(
  crew: {
    readonly run: Pick<CrewRun, "ask"> | null;
    readonly starting?: Pick<CrewRunStarting, "ask"> | undefined;
  } | null,
): string | null {
  return crew?.starting?.ask ?? crew?.run?.ask ?? null;
}

/**
 * Whether the crew's current run docks above the composer, and what it says there. `card`: the run
 * as its card draws it (`crewRunNow`). `crew`: what names the card — the start's, else the run's —
 * and the conversation the run reports to.
 */
export function crewRunDock(input: {
  readonly card: CrewRunCard | null;
  readonly crew: {
    readonly run: Pick<CrewRun, "ask" | "from"> | null;
    readonly starting?: Pick<CrewRunStarting, "ask"> | undefined;
  } | null;
  /** The conversation on screen. */
  readonly conversationId: string;
  /** The run's card is in view in it. */
  readonly cardOnScreen: boolean;
  /** The reader only reads along: nothing waits on them. */
  readonly watching: boolean;
  /** The conversation is a crewmate's chat, not the Mate's own. */
  readonly crewChat: boolean;
}): CrewRunDock | null {
  const waits = input.card?.waits ?? null;
  if (waits === null || input.watching || input.crewChat || input.cardOnScreen) return null;
  const run = input.crew?.run ?? null;
  const key = crewRunCardKey(input.crew);
  // Only the run itself says which conversation its card stands in.
  const here =
    key !== null && run?.ask === key && run.from?.conversationId === input.conversationId;
  return {
    askId: crewRunCardId(key),
    words: crewRunWaitWords(waits),
    waited: waits.waited,
    face: input.card?.roster.find((face) => face.handle === waits.face) ?? null,
    card: here ? key : null,
  };
}

/** A Mate's fence that may stand for a crew run's card. */
const CREW_FENCE = /^(`{3,}|~{3,})[ \t]*(crew-run|crew-ask)[ \t]*\n([\s\S]*?)\n[ \t]*\1[ \t]*$/gmu;

/**
 * Whether a message of the Mate's holds the card a crew run's key names: its `crew-run` or
 * `crew-ask` fence, named as its card names it (`askKeyOf`).
 */
export function crewCardIn(text: string, key: string): boolean {
  for (const match of text.matchAll(CREW_FENCE)) {
    if (askKeyOf((match[3] ?? "").trim()) === key) return true;
  }
  return false;
}
