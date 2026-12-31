/**
 * Who wrote a change to a screen that no person on this canvas made: the file on disk is the
 * truth of a write, whatever the agent wrote it with (a tool that names the file, a shell command,
 * a patch). Of the hands whose turns run, the writer is the one whose call writes that screen now,
 * then the one whose write of it ended last, then a subagent started for it ("Home · V2" for `home.v2.html`), then one that last touched it,
 * then the turn's own writer: the Mate itself, never nobody and never a guess at a subagent.
 */
import type { DesignSession } from "../designSession";
import type { DesignHand } from "../source";
import type { DesignText } from "@t3tools/shared/design/model";
import { names } from "./clashLines";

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

/**
 * The one page of `pages` a subagent's words name ("Draw Lumi Rooms page": `rooms.html`, never
 * `room.html`): it waits there for its first write, which is its own (`whoWrote`). Null for any
 * other hand, and where its words name no page or several.
 */
export function pageNamedBy(
  hand: Pick<DesignHand, "by" | "words">,
  pages: ReadonlyArray<string>,
): string | null {
  const words = hand.words;
  if (hand.by !== "subagent" || words === null) return null;
  const named = pages.filter((page) => wordsNameScreen(words, page));
  return named.length === 1 ? named[0]! : null;
}

/**
 * Who made a screen's last change that no person made here, by name (`seat`: as a surface names
 * a hand's seat): this Mate's agent's by its hand where one stands, else as the Mate names it;
 * null where nothing says.
 */
export function changedBy(
  state: Pick<DesignSession, "files" | "hands" | "writerOf">,
  screen: string,
  seat: <B extends NonNullable<DesignText["who"]>[number]>(one: B) => B = (one) => one,
): string | null {
  const file = state.files.get(screen);
  const writer =
    file?.by === undefined
      ? state.hands.find((hand) => hand.id === state.writerOf(screen))
      : undefined;
  if (writer !== undefined) return writer.name;
  return file?.who !== undefined && file.who.length > 0 ? names(file.who.map(seat)) : null;
}

/**
 * Of `hands`, the one whose call wrote `file` last, by the calls the conversation holds: one whose
 * write of it runs now, else the one whose write of it ended last. A hand whose last touch of the
 * page was a read or a look wrote nothing there.
 */
function lastWriteOf(hands: ReadonlyArray<DesignHand>, file: string): DesignHand | undefined {
  let found: DesignHand | undefined;
  for (const hand of hands) {
    if (hand.screen !== file || hand.wroteAt === undefined) continue;
    if (hand.wroteAt === null) return hand;
    if (found === undefined || hand.wroteAt > (found.wroteAt ?? 0)) found = hand;
  }
  return found;
}

/**
 * The hand whose write a text the Mate told is, as the Mate says it: of the conversation its copy's
 * take names (`DesignText.conversation`), the one whose call wrote that page last (`lastWriteOf`),
 * else the turn's own writer, else one of its subagents; none where that conversation has no hand
 * here. Only where the Mate names no conversation (one from before) is the writer guessed from the
 * calls (`whoWrote`).
 */
export function writerOfText(
  hands: ReadonlyArray<DesignHand>,
  file: string,
  conversation: string | undefined,
): DesignHand | null {
  if (conversation === undefined) return whoWrote(hands, file);
  const its = hands.filter(
    (hand) => hand.conversation === conversation && hand.mate === undefined && !hand.copy,
  );
  return lastWriteOf(its, file) ?? its.find((hand) => hand.by !== "subagent") ?? its[0] ?? null;
}

export function whoWrote(hands: ReadonlyArray<DesignHand>, file: string): DesignHand | null {
  const here = hands.filter((hand) => !hand.copy);
  return (
    here.find((hand) => hand.writing && hand.screen === file) ??
    lastWriteOf(here, file) ??
    here.find(
      (hand) => hand.by === "subagent" && hand.words !== null && wordsNameScreen(hand.words, file),
    ) ??
    here.find((hand) => hand.screen === file && !hand.looking) ??
    here.find((hand) => hand.by === "mate") ??
    here.find((hand) => hand.by === "crewmate") ??
    null
  );
}
