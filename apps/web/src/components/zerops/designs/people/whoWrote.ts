/**
 * Who wrote a change to a screen that no person on this canvas made: the file on disk is the
 * truth of a write, whatever the agent wrote it with (a tool that names the file, a shell command,
 * a patch). Of the hands whose turns run, the writer is the one whose call writes that screen now,
 * then a subagent started for it ("Home · V2" for `home.v2.html`), then one that last touched it,
 * then the turn's own writer: the Mate itself, never nobody and never a guess at a subagent.
 */
import type { DesignHand } from "../source";

/**
 * Whether a subagent's words name a screen: its file, or its version ("V2", "version 2") when they
 * say one, else its name ("Cart" for `cart.html`).
 */
export function wordsNameScreen(words: string, file: string): boolean {
  const said = words.toLowerCase();
  const name = file.toLowerCase();
  if (said.includes(name)) return true;
  const saidVersion = /(?:^|[^\w])(?:v|version\s*)(\d+)(?:$|[^\w])/u.exec(said)?.[1];
  const fileVersion = /\.v(\d+)\.html?$/u.exec(name)?.[1];
  if (saidVersion !== undefined || fileVersion !== undefined) return saidVersion === fileVersion;
  const stem = name
    .replace(/\.html?$/u, "")
    .replace(/^.*\//u, "")
    .replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return stem.length > 2 && new RegExp(`(?:^|[^\\w.])${stem}(?:$|[^\\w.])`, "u").test(said);
}

export function whoWrote(hands: ReadonlyArray<DesignHand>, file: string): DesignHand | null {
  const here = hands.filter((hand) => !hand.copy);
  return (
    here.find((hand) => hand.writing && hand.screen === file) ??
    here.find(
      (hand) => hand.by === "subagent" && hand.words !== null && wordsNameScreen(hand.words, file),
    ) ??
    here.find((hand) => hand.screen === file && !hand.looking) ??
    here.find((hand) => hand.by === "mate") ??
    here.find((hand) => hand.by === "crewmate") ??
    null
  );
}
