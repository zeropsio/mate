/**
 * The run's card, as pure rules: what its foot says while the run goes on and
 * once it is over, and how its one scroll holds a long chat. Closed, the card
 * is its summary line; open — while the run goes on, or once the person asks
 * for the work — it is one scroll holding everything the run said and did
 * (the owner, 2026-09-29: "when open with scroll and all events and when
 * close just the summary"). Everything stays reachable (D4): the scroll
 * draws a long run's earlier lines as the person scrolls up to them.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import { nextTimelineFollow } from "@t3tools/client-runtime/zerops/timelineFollow";
import type { MateMarkState } from "@t3tools/shared/brand";
import { quoteWords } from "@t3tools/shared/messagePreview";
import { agentNameOf } from "@t3tools/shared/threadStatus";

import {
  checksStrip,
  devServerRunning,
  devServerTargetKey,
  formatWorkDuration,
  unrecoveredFailures,
} from "./conversation.logic";
import {
  liveCallsOf,
  type AfterWait,
  type EngineStart,
  type LiveCall,
  type TurnHeaderActivity,
} from "./liveCalls.logic";
import { forgetKeptOpens } from "./keptOpens";
import type { RecordItem, RunStatus } from "./timelineRows/row";
import type { BackgroundWork, RunRecord } from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";

import { workEntryDisplayIndicatesToolFailure } from "../../session-logic";
import { formatTimeRange, spokenUpcomingTimestamp } from "../../timestampFormat";
import type { ChatMessage } from "../../types";
import {
  operationNowWords,
  severalWords,
  stepNowWords,
  THINKING_WORDS,
  waitingWords,
  WRITING_WORDS,
} from "~/zerops/runSteps/nowWords";
import { stepPassed, type WorkStep } from "~/zerops/runSteps/steps";
import { STOPPING_WORDS } from "../../zerops/conversationStop.logic";

/** Meaningful streamed text changes structure; its bytes remain a leaf read. */
export function messageHasText(
  message: ChatMessage,
  liveLines?: ReadonlyMap<string, boolean>,
): boolean {
  return liveLines?.get(message.id) ?? message.text.trim().length > 0;
}

/**
 * A wordless thought or note has no line, in either the slot or the history: the working line
 * names what the Mate does until its words come, never its face beside an empty bubble.
 */
/**
 * An agent's thinking as the one quiet line it stands as in a run's work, its words behind it:
 * "Thinking · 12 s" once done, from its first part's start to its last part's last word; while it
 * still thinks, or under a second, `THINKING_WORDS`.
 */
export function thinkingLine(
  messages: ReadonlyArray<Pick<ChatMessage, "createdAt" | "updatedAt" | "streaming">>,
): string {
  if (messages.length === 0 || messages.some((message) => message.streaming)) {
    return THINKING_WORDS;
  }
  const from = Math.min(...messages.map((message) => Date.parse(message.createdAt)));
  const to = Math.max(...messages.map((message) => Date.parse(message.updatedAt)));
  const seconds = Math.floor((to - from) / 1000);
  if (!Number.isFinite(seconds) || seconds < 1) return THINKING_WORDS;
  const minutes = Math.floor(seconds / 60);
  return minutes === 0
    ? `Thinking · ${String(seconds)} s`
    : `Thinking · ${String(minutes)} m ${String(seconds % 60)} s`;
}

export function chatItemHasLine(
  item: RecordItem,
  liveLines?: ReadonlyMap<string, boolean>,
): boolean {
  if (item.kind === "note") {
    return messageHasText(item.message, liveLines) || (item.message.attachments?.length ?? 0) > 0;
  }
  return (
    item.kind !== "thought" || item.messages.some((message) => messageHasText(message, liveLines))
  );
}

/**
 * The log starts with the Mate's work, omitting leading person/answer entries, but for a message
 * sent into the run, which stands where it was sent.
 * The opener reads this sequence's length without constructing any bubbles.
 * An answer pairs with the preceding visible question, across wordless thoughts.
 */
export function selectChatItems(
  items: ReadonlyArray<RecordItem>,
  liveLines?: ReadonlyMap<string, boolean>,
): ReadonlyArray<{ readonly item: RecordItem; readonly pairs: boolean }> {
  const selected: { readonly item: RecordItem; readonly pairs: boolean }[] = [];
  for (const item of items) {
    if (!chatItemHasLine(item, liveLines)) continue;
    const theirs =
      item.kind === "person" || (item.kind === "call" && item.entry.questionAnswer !== undefined);
    // A message sent into the run is its own bubble even before the Mate's first line (R1).
    const sentInto = item.kind === "person" && item.into !== undefined;
    if (selected.length === 0 && theirs && !sentInto) continue;
    selected.push({ item, pairs: theirs && selected.at(-1)?.item.kind === "question" });
  }
  return selected;
}

// ---------------------------------------------------------------------------
// A long chat, in its one scroll
// ---------------------------------------------------------------------------

/**
 * How many of a long run's lines its scroll draws when it opens: the newest.
 * A two-hour run drew nine hundred bubbles at once and froze the page for
 * 0.7 s as it opened (Juno, 2026-09-27).
 */
const CHAT_OPENS_WITH = 40;

/**
 * How many earlier lines the scroll draws at a time as the person scrolls up
 * to them: about three screens of them. Two hundred at once held the frame
 * they were drawn in for a tenth of a second, in the middle of a scroll.
 */
const EARLIER_CHUNK = 40;

/** How near its top the scroll draws the earlier lines: before the person reaches them. */
const EARLIER_REACH_PX = 480;

/** Where a chat of `lines` lines opens: its newest `CHAT_OPENS_WITH`, the rest before them. */
export function chatOpensAt(lines: number): number {
  return Math.max(0, lines - CHAT_OPENS_WITH);
}

/**
 * What the scroll draws next when the chat starts at line `from`: the chunk
 * just before it — `shows` lines — and where the chat starts after.
 */
function earlierShown(from: number): { readonly shows: number; readonly next: number } {
  const next = Math.max(0, from - EARLIER_CHUNK);
  return { shows: from - next, next };
}

/**
 * The lines the log keeps drawn (the owner, 2026-11-10: a run at 299 steps "on
 * like 5 FPS"): what a frame of the card costs grew with every line it ever
 * drew, though seven of them are in view. Lines far above the view are set
 * aside — taken off the page, the room they took kept over the first line
 * drawn, to the pixel, so nothing that is drawn moves and the scroll's length
 * and its thumb stay as they were — and come back, a stretch at a time, as
 * the person scrolls up to them, like the earlier lines of a run opened late.
 */

/** How far above its view the log keeps its lines drawn. */
export const KEPT_ABOVE_PX = 1200;

/** How far past that its drawn lines reach before the furthest are set aside: never a line at a time. */
export const SET_ASIDE_PAST_PX = 1200;

/** How tall a stretch of lines set aside is, about: each comes back on its own, in one short draw. */
const ASIDE_STRETCH_PX = 600;

/** Lines set aside over the first one drawn: how many, and the room they took, the gap under them included. */
export interface AsideStretch {
  readonly lines: number;
  readonly height: number;
}

/**
 * The stretches to set aside, oldest first, of the rows drawn over the view:
 * each row by how many lines it holds and where the row after it starts, from
 * the first row's top. Every row that ends `KEPT_ABOVE_PX` or more over the
 * view goes, once the drawn rows reach `SET_ASIDE_PAST_PX` further; a last
 * stretch shorter than `ASIDE_STRETCH_PX` stays for the next time.
 */
export function stretchesAside(
  rows: ReadonlyArray<{ readonly lines: number; readonly nextTop: number }>,
  /** How far the view's top stands under the first row's. */
  above: number,
): ReadonlyArray<AsideStretch> {
  if (above < KEPT_ABOVE_PX + SET_ASIDE_PAST_PX) return [];
  const limit = above - KEPT_ABOVE_PX;
  const stretches: AsideStretch[] = [];
  let lines = 0;
  let from = 0;
  for (const row of rows) {
    if (row.nextTop > limit) break;
    lines += row.lines;
    if (row.nextTop - from >= ASIDE_STRETCH_PX) {
      stretches.push({ lines, height: row.nextTop - from });
      lines = 0;
      from = row.nextTop;
    }
  }
  return stretches;
}

/**
 * The stretches to bring back as the view's top stands `above` px under the
 * first drawn row's: the newest set aside, until `EARLIER_REACH_PX` of drawn
 * lines stand over the view again. Newest first, as they come off `aside`.
 */
function stretchesBack(
  aside: ReadonlyArray<AsideStretch>,
  above: number,
): ReadonlyArray<AsideStretch> {
  const back: AsideStretch[] = [];
  let reach = above;
  for (let index = aside.length - 1; index >= 0 && reach < EARLIER_REACH_PX; index -= 1) {
    back.push(aside[index]!);
    reach += aside[index]!.height;
  }
  return back;
}

const NO_STRETCHES: ReadonlyArray<AsideStretch> = [];

/**
 * What the log draws of its lines: from which one on, and the lines set aside
 * just over that one. Lines before those were never drawn (a run opened on
 * its newest ones). It holds by construction that the stretches set aside
 * are lines the log holds, standing right before the first one drawn: drawn
 * from its first line, nothing is set aside.
 */
export interface LogWindow {
  /** Where the first line drawn stands among the log's lines. */
  readonly from: number;
  /** That line's key while lines stand before it: what finds it again as lines join or leave before it. */
  readonly firstKey: string | null;
  /** The lines set aside right before it, newest last. */
  readonly aside: ReadonlyArray<AsideStretch>;
}

/** The room the lines set aside took. */
export function roomAside(aside: ReadonlyArray<AsideStretch>): number {
  let room = 0;
  for (const stretch of aside) room += stretch.height;
  return room;
}

/**
 * The log drawn from its line `from` with `aside` set aside before it: never
 * from past its last line, and of the stretches only the newest that are
 * lines standing before the first one drawn — an older one that is not is
 * dropped, its lines among the ones never drawn.
 */
export function logWindow(
  lines: ReadonlyArray<{ readonly key: string }>,
  from: number,
  aside: ReadonlyArray<AsideStretch>,
): LogWindow {
  const first = Math.max(0, Math.min(from, lines.length - 1));
  let keeps = aside.length;
  let held = 0;
  while (keeps > 0 && held + aside[keeps - 1]!.lines <= first) {
    keeps -= 1;
    held += aside[keeps]!.lines;
  }
  return {
    from: first,
    firstKey: first > 0 ? lines[first]!.key : null,
    aside: keeps === 0 ? aside : keeps === aside.length ? NO_STRETCHES : aside.slice(keeps),
  };
}

/**
 * The window over the log's lines as they are now: the same lines drawn
 * though lines joined before them (a page of earlier ones read in) or left
 * there. Its first drawn line gone from the log, nothing it set aside is
 * known to be there either: it draws from where it would open, nothing aside.
 */
export function windowOver(
  window: LogWindow,
  lines: ReadonlyArray<{ readonly key: string }>,
): LogWindow {
  if (window.from === 0 || lines[window.from]?.key === window.firstKey) return window;
  const at = lines.findIndex((line) => line.key === window.firstKey);
  if (at === -1) {
    return logWindow(lines, Math.min(window.from, chatOpensAt(lines.length)), NO_STRETCHES);
  }
  return logWindow(lines, at, window.aside);
}

/**
 * The window with earlier lines drawn, the view's top `above` px under its
 * first drawn row's: the lines set aside come back first (`stretchesBack`,
 * the newest of them at least), then the chunk never drawn before them.
 */
export function windowEarlier(
  window: LogWindow,
  lines: ReadonlyArray<{ readonly key: string }>,
  above: number,
): LogWindow {
  if (window.aside.length === 0) {
    return logWindow(lines, earlierShown(window.from).next, NO_STRETCHES);
  }
  const back = Math.max(1, stretchesBack(window.aside, above).length);
  const keeps = window.aside.length - back;
  let returned = 0;
  for (let index = keeps; index < window.aside.length; index += 1) {
    returned += window.aside[index]!.lines;
  }
  return logWindow(lines, window.from - returned, window.aside.slice(0, keeps));
}

/** The window with `stretches` of its first drawn lines set aside. */
export function windowAside(
  window: LogWindow,
  lines: ReadonlyArray<{ readonly key: string }>,
  stretches: ReadonlyArray<AsideStretch>,
): LogWindow {
  let gone = 0;
  for (const stretch of stretches) gone += stretch.lines;
  return logWindow(lines, window.from + gone, [...window.aside, ...stretches]);
}

/** Where the run's scroll stands. */
export interface RunScrollPosition {
  readonly scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
}

/** How near its foot the scroll may stand and still count as at it: it follows from there. */
export const FOLLOW_SLACK_PX = 4;

/**
 * How far a move must go to be one: a re-read of where it stood can settle a
 * fraction, and the browser snaps to sub-pixels.
 */
const MOVED_PX = 1.5;

/**
 * Whether the scroll stands at its foot, a few pixels' slack: there, it
 * follows what arrives; scrolled up, it stays where the person put it.
 */
export function standsAtFoot(scroll: RunScrollPosition): boolean {
  return fromFoot(scroll) <= FOLLOW_SLACK_PX;
}

function fromFoot(scroll: RunScrollPosition): number {
  return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight;
}

/** Nothing the person opened in a run's scroll. */
export const NOTHING_OPENED: ReadonlySet<string> = new Set();

/** Whether the run's scroll follows its foot, where its top last stood, and what the person opened in it. */
export interface RunScrollFollow {
  readonly follows: boolean;
  /** Where its top last stood: where a move left it, or where the page last put it. */
  readonly stood: number;
  /**
   * What the person opened in it since it last followed, still open: each by
   * its own switch's key, so a close of something they never opened (a
   * command that opened itself in the slot) is not theirs.
   */
  readonly opened: ReadonlySet<string>;
  /** Whether closing the last of them follows again: it followed as they opened the first, and they have not moved it up since. */
  readonly resumes: boolean;
  /**
   * The foot as the person's move down set out for it — End, a wheel run to
   * the bottom glides there — while that move lasts: lines arriving meanwhile
   * move the foot on under it, and reaching where it stood reaches it.
   */
  readonly reach: number | null;
  /** Its foot as it was last read: where a move down that starts now sets out for. */
  readonly foot: number | null;
}

/** What happened to the run's scroll, for whether it follows its foot. */
export type RunScrollEvent =
  /** It was read where it stands now: after a scroll, or as what it holds grew. */
  | { readonly kind: "scrolled"; readonly position: RunScrollPosition }
  /** The page put its top at `top` (read back as the browser took it). */
  | { readonly kind: "set"; readonly top: number }
  /** The person opened something in it, by its switch `key`: theirs to read. */
  | { readonly kind: "opened"; readonly key: string }
  /** The person closed something in it, by its switch `key`. */
  | { readonly kind: "closed"; readonly key: string }
  /** A move of the person's ended (the browser's `scrollend`). */
  | { readonly kind: "ended" }
  /** The person pressed their way back to its newest line; what they opened stays open. */
  | { readonly kind: "returned" };

/**
 * Whether the run's scroll follows its foot after `event`: every arrival
 * keeps its newest line in view while it does. A top that moved up from
 * where it last stood is the person's — a wheel, keys, a find, a
 * drag-select, focus moving into it, whatever made it, inside the foot's
 * slack too — and stops it, unless it landed on the foot exactly: that is
 * the browser clamping it (a row's travel ending, the card growing taller).
 * A top that moved down onto the foot is the person's too, and follows
 * again — onto the foot as it stood when that move began, too, so End
 * reaches it though a line arrived as it glided. Opening something in it stops it; closing the last thing they
 * opened follows again, if it followed as they opened it and they have not
 * moved it up since. Nothing else changes it: an arrival grows it under its
 * top, a card below its cap stands at its foot whatever happens, and the
 * page's own move is the page's.
 */
export function followAfter(state: RunScrollFollow, event: RunScrollEvent): RunScrollFollow {
  switch (event.kind) {
    case "opened": {
      if (state.opened.has(event.key)) return state;
      return {
        ...state,
        follows: false,
        opened: new Set(state.opened).add(event.key),
        resumes: state.opened.size === 0 ? state.follows : state.resumes,
        reach: null,
      };
    }
    case "closed": {
      // Closing what they never opened here counts for nothing.
      if (!state.opened.has(event.key)) return state;
      const opened = new Set(state.opened);
      opened.delete(event.key);
      const back = opened.size === 0 && state.resumes;
      return {
        ...state,
        follows: state.follows || back,
        opened,
        resumes: opened.size > 0 && state.resumes,
      };
    }
    case "set":
      return { ...state, stood: event.top, reach: null };
    case "ended":
      return state.reach === null ? state : { ...state, reach: null };
    case "returned":
      return { ...state, follows: true, resumes: false, reach: null };
    case "scrolled": {
      const { position } = event;
      const top = position.scrollTop;
      const foot = footTop(position);
      // Whether it follows is the conversation's one rule (`nextTimelineFollow`): a move of the
      // person's up leaves its foot, one down onto it follows again. Its foot is its own: up,
      // landed on it exactly (the browser clamping it there); down, within its slack.
      if (top < state.stood - MOVED_PX) {
        const atFoot = fromFoot(position) <= MOVED_PX;
        const follows = nextTimelineFollow(state.follows, {
          type: "position",
          atEnd: atFoot,
          byPerson: true,
          direction: "away",
        });
        if (atFoot) return { ...state, follows, stood: top, reach: null, foot };
        return { ...state, follows, stood: top, resumes: false, reach: null, foot };
      }
      if (top > state.stood + MOVED_PX) {
        // A line that landed since the move began is read with its first step.
        const reach = state.reach ?? state.foot ?? foot;
        const atFoot = standsAtFoot(position) || top >= reach - FOLLOW_SLACK_PX;
        const follows = nextTimelineFollow(state.follows, {
          type: "position",
          atEnd: atFoot,
          byPerson: true,
          direction: "toward-end",
        });
        if (atFoot) {
          return {
            follows,
            stood: top,
            opened: NOTHING_OPENED,
            resumes: false,
            reach: null,
            foot,
          };
        }
        return { ...state, follows, stood: top, reach, foot };
      }
      // Less than a move: kept from where it stood, so a slow drag adds up.
      return state.foot === foot ? state : { ...state, foot };
    }
  }
}

/**
 * Whether a move of the scroll's top, from where it last stood (`stood`, its
 * furthest top then `stoodMax`) to `top` (its furthest now `max`), is no more
 * than the browser clamping it as its box grew: such a move, while the live
 * slot beside it eases, is the card's. A move up past that — find in page,
 * Tab, a drag-select or a screen reader taking it, none an input on the
 * scroll — is the person's (the review of p43, 2026-10-06).
 */
export function movedByClamp({
  stood,
  top,
  stoodMax,
  max,
  linesResized = false,
  boxResized = false,
}: {
  readonly stood: number;
  readonly top: number;
  readonly stoodMax: number;
  readonly max: number;
  /**
   * What it holds re-measured since: the browser may move it a frame's speed
   * past what its clamp explains (run 12: lines 6 px taller, the top 14 px
   * up), never further.
   */
  readonly linesResized?: boolean;
  /**
   * Its box re-measured since, as it eases open or shut: the same frame's speed past the clamp
   * (a settled card a joined run makes live again: the box 11 px taller, the top 16 px up).
   */
  readonly boxResized?: boolean;
}): boolean {
  const slack = linesResized || boxResized ? LINES_RESIZE_SLACK_PX : 0;
  return stood - top <= Math.max(0, stoodMax - max) + MOVED_PX + slack;
}

/** A frame's speed of a run's card's eases (`MAX_SPEED_PX_PER_MS` over a frame and a fifth). */
const LINES_RESIZE_SLACK_PX = 32;

/**
 * The scroll as its lines are laid out: a row travelling into its place (a
 * plop from the live slot, a rise) paints past their foot for a moment, and
 * the browser counts that as more to scroll to. It is not: the foot is where
 * the lines end.
 */
export function laidOutPosition(
  scroll: RunScrollPosition & { readonly laidHeight: number },
): RunScrollPosition {
  return {
    scrollTop: scroll.scrollTop,
    scrollHeight: Math.min(scroll.scrollHeight, scroll.laidHeight),
    clientHeight: scroll.clientHeight,
  };
}

/** Where a scroll at its foot stands: its last line's end at its bottom edge. */
export function footTop(scroll: RunScrollPosition): number {
  return Math.max(0, scroll.scrollHeight - scroll.clientHeight);
}

/** The air a row brought into view keeps from the edges: past their fade. */
const SHOWN_AIR_PX = 20;

/**
 * Where a scroll stands to show a row the person opened: where it is while the row is in view, else
 * the least move that brings its end in, and never so far that its first line leaves.
 */
export function shownTop({
  top,
  bottom,
  scrollTop,
  viewHeight,
  foot,
}: {
  readonly top: number;
  readonly bottom: number;
  readonly scrollTop: number;
  /** The height it shows, or eases to. */
  readonly viewHeight: number;
  /** The furthest it goes. */
  readonly foot: number;
}): number {
  const ends = Math.max(scrollTop, bottom + SHOWN_AIR_PX - viewHeight);
  return Math.max(0, Math.min(ends, top - SHOWN_AIR_PX, Math.max(foot, scrollTop)));
}

/** The edges lines are cut past: a fade says so there, and only there. */
export function cutEdges(scroll: RunScrollPosition): {
  readonly above: boolean;
  readonly below: boolean;
} {
  const overflows = scroll.scrollHeight > scroll.clientHeight + 1;
  return {
    above: overflows && scroll.scrollTop > 1,
    below: overflows && !standsAtFoot(scroll),
  };
}

/** Whether the scroll nears its top with earlier lines still undrawn: then it draws them. */
export function reachesEarlier(
  scroll: Pick<RunScrollPosition, "scrollTop">,
  from: number,
): boolean {
  return from > 0 && scroll.scrollTop < EARLIER_REACH_PX;
}

// ---------------------------------------------------------------------------
// A thought, in one run of words
// ---------------------------------------------------------------------------

/**
 * A thought's words as one quiet run of text, for the two lines a thought
 * shows and the one the now line carries: its markdown's marks dropped, a
 * callout said as its word (`quoteWords`), its paragraphs run together.
 */
function thoughtRunText(text: string): string {
  return (
    quoteWords(text)
      .split(/\n\s*\n/u)
      .map((paragraph) => {
        // A title standing alone reads as a sentence of its own, not the start of the next.
        const title = /^\s*\*\*([^*\n]+)\*\*\s*$/u.exec(paragraph)?.[1]?.trim();
        return title === undefined ? paragraph : /[.!?:…]$/u.test(title) ? title : `${title}.`;
      })
      .join("\n\n")
      // A code block is code, not words: a closed one, and one still streaming
      // — a fence opening a line, never three backticks among words.
      .replace(/```[\s\S]*?```/gu, " ")
      .replace(/^\s{0,3}```[\s\S]*/mu, " ")
      .replace(/\*\*([^*\n]+)\*\*/gu, "$1")
      .replace(/__([^_\n]+)__/gu, "$1")
      .replace(/`([^`\n]+)`/gu, "$1")
      .replace(/^\s{0,3}(?:#{1,6}|[-*+]|\d+[.)])\s+/gmu, "")
      .replace(/\s+/gu, " ")
      .trim()
  );
}

/**
 * A note as the card says it: one that ends on a colon announced what its
 * next step shows — "Committing:", "Full error output:" — and said alone it
 * points at nothing, so the colon goes once the note is whole (Bodhi). A
 * colon inside, or closing a code block, stays.
 */
export function noteText(text: string, streaming: boolean): string {
  if (streaming) return text;
  const whole = text.trimEnd();
  return whole.endsWith(":") && !whole.endsWith("::") && !/```[^`]*$/u.test(whole)
    ? whole.slice(0, -1)
    : text;
}

/**
 * The latest of a thought the Mate is thinking, for the now line's one muted
 * line: the last sentence of its last paragraph, however far it got.
 */
function thoughtTicker(text: string): string | null {
  const last = text
    .split(/\n\s*\n/u)
    .map((paragraph) => paragraph.trim())
    .findLast((paragraph) => paragraph.length > 0);
  if (last === undefined) return null;
  const sentences = thoughtRunText(last)
    .split(/(?<=[.!?…])\s+/u)
    .filter((sentence) => sentence.length > 0);
  return sentences.at(-1) ?? null;
}

// ---------------------------------------------------------------------------
// The now line
// ---------------------------------------------------------------------------

/**
 * What the card's foot says (K10): while the run goes on, what the Mate is
 * doing this moment — the step itself, never "Nova is working" — and once it
 * is over, the worked line.
 */
export type NowLine =
  /** Thinking, and the latest of the thought as one muted line. */
  | { readonly kind: "thinking"; readonly thought: string | null }
  /** A step it runs: its words, a command's code after them. */
  | { readonly kind: "step"; readonly step: WorkStep }
  /** A platform operation it waits on: a deploy, a check in the browser. */
  | { readonly kind: "operation"; readonly operation: ZeropsOperation }
  /** Several calls at once, oldest first: how many, and a line each under it. */
  | { readonly kind: "several"; readonly calls: ReadonlyArray<LiveCall> }
  /** It waits on the person: their answer to its question, or their approval; `whose`, a colleague's. */
  | {
      readonly kind: "waiting";
      readonly on: "answer" | "approval";
      readonly whose?: string | undefined;
    }
  /** Its turns are over, and the helpers it launched work on — or what its engine names. */
  | { readonly kind: "after"; readonly on?: AfterWait }
  /** Its run is not started yet: what its engine does first. */
  | { readonly kind: "starting"; readonly on: EngineStart }
  | { readonly kind: "writing" }
  | { readonly kind: "condensing" }
  /** On the card's head while it works: what it does now stands in the card under it. */
  | { readonly kind: "working" }
  /** Its Mate is out of reach: what the Mate's notice says. */
  | { readonly kind: "away"; readonly words: string }
  /** Its agent said nothing for a while: since when, in words (`silentWords`). */
  | { readonly kind: "silent"; readonly words: string }
  /** A usage limit cut it and it waits in its card for the reset: whose limit (`pausedHeadWords`). */
  | { readonly kind: "paused"; readonly provider: string | null }
  /** A person's Stop is ending it, and what it started: said from the press on. */
  | { readonly kind: "stopping" }
  /** Over: who, what it did and for how long, and what the effort came to. */
  | {
      readonly kind: "worked";
      readonly words: string;
      readonly effort: string | null;
      /** Whose run it was, leading its line: absent where the line's words name it themselves. */
      readonly name?: string;
      /** After the name: what its time went to, and to whom it answered (`workedMeta`). */
      readonly meta: string;
      /** It broke off (`workedFailed`): its meta is said in the failed ink. */
      readonly failed?: true;
    };

/** How long a run took of the Mate's own time: its span, less what it waited on the person. */
export function workedMs(status: RunStatus): number {
  if (status.workedMs !== undefined) return status.workedMs;
  const start = Date.parse(status.startedAt);
  const end = status.endedAt === null ? Number.NaN : Date.parse(status.endedAt);
  return Number.isFinite(start) && Number.isFinite(end)
    ? Math.max(0, end - start - status.waitedMs)
    : 0;
}

/**
 * A live run's clock at `now`: the time its worked line will say (run 2: it read 0:31 at a Stop the
 * card then said took 28s). Its engine's runs where it has them — between runs it stands where the
 * last one ended — else the span since the send, less waits; it stands where a wait on the person
 * or on its helpers began. Each run counts from its admission, the moment it left its queue, so it
 * counts on while the Mate's session opens (it stood at 0:00 for 6.5 s there, 2026-11-10) and
 * stands at 0:00 while queued behind the usage limit: the queue is not its work (Theo's run read
 * "Working · 4:14:20" from its start on, 2026-11-13).
 */
export function runClockMs(status: RunStatus, now: number): number {
  const at = status.waitingSince === null ? now : Date.parse(status.waitingSince);
  const sinceSent = at - Date.parse(status.startedAt) - status.waitedMs;
  if (status.ran === undefined) return sinceSent;
  const { ms, since, personMs } = status.ran;
  if (since === null && ms === 0) return 0;
  return ms + (since === null ? 0 : Math.max(0, at - since)) - personMs;
}

/** Who pressed the Stop, as the person looking reads them (`useRecordedPerson`); null, no name known. */
type Stopper = "you" | string | null;

/**
 * A run that is over, in a line: "Nova worked 1m 20s", "Nova thought 12s and wrote nothing",
 * "Nova stopped by you after 45s", "Nova broke off after 2m", "Nova didn't start".
 */
function workedWords(speaker: string, status: RunStatus, stopper: Stopper): string {
  return `${speaker} ${workedHow(status, stopper)}`;
}

/**
 * A run that is over, on its Mate's line after the name: what its time went to ("worked 27s",
 * "wrote 4s"), so the line says what opens under it, else how it ended, told once ("stopped by
 * you after 45s", "broke off after 2m", "didn't start", "worked 1m · until your message"). A run
 * that answered another Mate says to whom ("answered Fia · worked 36s"), one that followed its
 * answer up later says so ("followed up Fia · wrote 1s"); the first turn a newly picked agent wrote
 * names it ("on Antigravity · worked 12s"). A Stop is its presser's (`stopper`), whoever reads.
 */
export function workedMeta(status: RunStatus, stopper: Stopper = null): string {
  const how = workedHow(status, stopper);
  const agent = status.agent === undefined ? "" : `on ${status.agent} · `;
  if (status.answerTo === undefined) return `${agent}${how}`;
  return `${agent}${status.followedUp === true ? "followed up" : "answered"} ${status.answerTo} · ${how}`;
}

function workedHow(status: RunStatus, stopper: Stopper): string {
  // Ended before it began: nothing ran to have stopped, and no time to name.
  if (status.face === "brokeOff" && status.brokeOff?.beforeStart === true) return "didn't start";
  // Its engine started none of its runs: nothing ran to have stopped (CS-STOPPED-FACE).
  if (status.neverStarted === true) return "didn't start";
  const took = formatWorkDuration(workedMs(status));
  // An error ended it, never a Stop: the line says so, and why stands under it.
  if (status.face === "brokeOff") return `broke off after ${took}`;
  if (status.face === "stopped") {
    return status.stoppedBy === undefined
      ? `stopped after ${took}`
      : `stopped by ${stopper ?? "a colleague"} after ${took}`;
  }
  // Its turn ended for the person's message, not by their Stop (run 11).
  if (status.face === "interrupted") return `${effortVerb(status)} ${took} · until your message`;
  if (status.face === "paused") return `paused at the limit · ${took}`;
  // It made no call and wrote nothing to the person: the line says so, never a head over nothing.
  if (saidNothing(status)) return `thought ${took} and wrote nothing`;
  return `${effortVerb(status)} ${took}`;
}

/** The presses a run that is over offers on the latest turn, and the message each makes. */
export const RUN_END_PRESSES = {
  /** A run that broke off: the person asks for it again, in one press. */
  tryAgain: { press: "Try again", message: "Try again." },
  /** A run that said nothing: the person's next message asks where it stands. */
  askWhere: { press: "Ask where it stands", message: "Where does this stand?" },
} as const;

/** What the run's time went on: work, words to the person, or thought alone. */
function effortVerb(status: RunStatus): string {
  return status.worked ? "worked" : status.wrote === true ? "wrote" : "thought";
}

/**
 * A run over that did nothing and said nothing: no call, no words to the person. Its line is
 * all there is of it, so it says so, and on the latest turn offers to ask where things stand.
 */
export function saidNothing(status: RunStatus): boolean {
  return !status.live && !status.worked && status.wrote !== true;
}

/** Its line is how it failed: only its ending's words take the failed ink, never its counts. */
function workedFailed(status: RunStatus): boolean {
  return (
    !status.live &&
    status.face === "brokeOff" &&
    status.brokeOff?.quiet !== true &&
    status.brokeOff?.beforeStart !== true
  );
}

/** What the now line says, from what the run is doing now. */
export function nowLineOf(input: {
  readonly status: RunStatus;
  readonly now: TurnHeaderActivity | null;
  /** Its answer streams under the card. */
  readonly answering: boolean;
  /** It condenses its context. */
  readonly compacting: boolean;
  /** Who works: the Mate's name. */
  readonly speaker: string;
  /** What a finished run's effort came to (`runEffortWords`). */
  readonly effort: string | null;
  /** A person's Stop is in force (`conversationStop`). */
  readonly stopping?: boolean;
  /** Whom the person's messages are headed with (`mateAsker`); absent, *you*. */
  readonly asker?: string | undefined;
  /** Who pressed the Stop that ended it (`status.stoppedBy`, by `useRecordedPerson`). */
  readonly stopper: Stopper;
  /** How a time of day reads on the card ("14:02", "yesterday 8:45 PM"). */
  readonly at: (iso: string) => string;
}): NowLine {
  const { status, now } = input;
  if (!status.live) {
    return {
      kind: "worked",
      words: workedWords(input.speaker, status, input.stopper),
      effort: input.effort,
      name: input.speaker,
      meta: workedMeta(status, input.stopper),
      ...(workedFailed(status) ? { failed: true as const } : {}),
    };
  }
  if (input.stopping === true) return { kind: "stopping" };
  if (status.paused !== undefined)
    return { kind: "paused", provider: status.paused.provider ?? null };
  if (status.away !== undefined) return { kind: "away", words: status.away };
  if (status.silent !== undefined)
    return { kind: "silent", words: silentWords(status.silent, input.at) };
  if (input.compacting) return { kind: "condensing" };
  if (input.answering && now?.kind !== "step" && now?.kind !== "operation") {
    return { kind: "writing" };
  }
  if (now === null) return { kind: "thinking", thought: null };
  switch (now.kind) {
    case "waiting":
      return { kind: "waiting", on: now.on, whose: input.asker };
    case "after":
      return now.on === undefined ? { kind: "after" } : { kind: "after", on: now.on };
    case "starting":
      return { kind: "starting", on: now.on };
    case "writing":
      return { kind: "writing" };
    case "thinking":
      return {
        kind: "thinking",
        thought: thoughtTicker(now.messages.map((message) => message.text).join("\n\n")),
      };
    case "step":
    case "operation": {
      const calls = liveCallsOf(now);
      if (calls.length > 1) return { kind: "several", calls };
      return now.kind === "step"
        ? { kind: "step", step: now.step }
        : { kind: "operation", operation: now.operation };
    }
    case "away":
      return { kind: "away", words: now.words };
    case "paused":
      return { kind: "paused", provider: null };
  }
}

/**
 * A card's run its engine marks as no longer answering (`unresponsiveSince`): the run still on,
 * since its agent's last word, and that agent by its product name. None once its agent spoke again
 * or the run ended: the engine clears the mark at the agent's next word.
 */
export function runSilence(runs: ReadonlyArray<RunRecord>): RunStatus["silent"] {
  const on = runs.findLast((run) => run.endedAt === null);
  if (on === undefined || on.unresponsiveSince === null) return undefined;
  return {
    since: new Date(on.unresponsiveSince).toISOString(),
    agent: on.agent === undefined ? null : agentNameOf(on.agent.driver),
  };
}

/**
 * A run its engine marked as no longer answering, in words: who said nothing since when. Its
 * engine's fact, never a failure: it may yet answer, and the person may stop it.
 */
export function silentWords(
  silent: NonNullable<RunStatus["silent"]>,
  at: (iso: string) => string,
): string {
  return `No word from ${silent.agent ?? "the agent"} since ${at(silent.since)}`;
}

/** Whose limit a waiting card's head names: "Codex limit", else "Usage limit". */
function limitVerb(provider: string | null | undefined): string {
  return provider == null || provider === "coding agent" ? "Usage limit" : `${provider} limit`;
}

/**
 * A card the usage limit cut, waiting for the reset, says it on its head as a live head says its
 * work (the owner's B5, 2026-10-12): whose limit, then when it goes on — or, where nothing goes on
 * by itself, when the limit resets.
 */
export function pausedHeadWords(input: {
  readonly provider: string | null | undefined;
  readonly resetsAt: string | null;
  /** It goes on by itself at the reset: the engine, or a server whose switch is on. */
  readonly automatic: boolean;
  readonly timestampFormat: TimestampFormat;
  readonly nowMs?: number;
}): { readonly verb: string; readonly meta: string } {
  const verb = limitVerb(input.provider);
  if (input.resetsAt === null) {
    return { verb, meta: input.automatic ? "goes on once it resets" : "waits for the reset" };
  }
  // Its reset passed and nothing went on yet: Continue tries it.
  if (Date.parse(input.resetsAt) <= (input.nowMs ?? Date.now())) {
    return { verb, meta: "the reset passed" };
  }
  const when = spokenUpcomingTimestamp(input.resetsAt, input.timestampFormat, input.nowMs);
  return { verb, meta: input.automatic ? `goes on ${when}` : `resets ${when}` };
}

/** After what the Mate went on by itself, and what it did: a brief a sign-in refused had never begun. */
export const resumedWords = (
  event: { readonly after?: "sign-in" },
  speaker: string,
): { readonly words: string; readonly detail: string } =>
  event.after === "sign-in"
    ? { words: "Signed in again", detail: `${speaker} started the task` }
    : { words: "The usage limit reset", detail: `${speaker} picked up where the work stopped` };

/** Where a card waited for the limit and went on, in its history: "Waited for the usage limit · 12:31 – 1:05 PM". */
export function waitedWords(from: string, to: string, timestampFormat: TimestampFormat): string {
  return `Waited for the usage limit · ${formatTimeRange(from, to, timestampFormat)}`;
}

// ---------------------------------------------------------------------------
// The live slot
// ---------------------------------------------------------------------------

/** What the live slot says when no item stands in it. */
export type SlotFiller =
  | { readonly kind: "thinking" }
  | { readonly kind: "writing" }
  | { readonly kind: "condensing" }
  | { readonly kind: "waiting"; readonly on: "answer" | "approval" }
  | { readonly kind: "after"; readonly on?: AfterWait }
  | { readonly kind: "starting"; readonly on: EngineStart }
  | { readonly kind: "away"; readonly words: string }
  | { readonly kind: "paused" };

/**
 * What the live slot holds (pass 35): what the Mate is doing this moment,
 * each thing as the record item it becomes — the same key, so it plops into
 * the history as itself — and what the slot says when nothing stands in it.
 * A thought with no words yet is `THINKING_WORDS`, never an empty bubble.
 */
interface SlotModel {
  readonly live: ReadonlyArray<RecordItem>;
  readonly filler: SlotFiller;
}

export function slotModelOf(input: {
  readonly now: TurnHeaderActivity | null;
  readonly answering: boolean;
  readonly compacting: boolean;
  readonly items: ReadonlyArray<RecordItem>;
  liveLines?: ReadonlyMap<string, boolean>;
}): SlotModel {
  const { now } = input;
  if (now?.kind === "away") return { live: [], filler: now };
  // Cut by the limit, its last words stay in its slot while it waits.
  if (now?.kind === "paused") {
    const held = now.key === null ? undefined : input.items.find((item) => item.key === now.key);
    return { live: held === undefined ? [] : [held], filler: { kind: "paused" } };
  }
  if (input.compacting) return { live: [], filler: { kind: "condensing" } };
  const thinking: SlotModel = { live: [], filler: { kind: "thinking" } };
  // Its words as they come stand in the slot as the note they become (D4).
  if (
    now?.kind === "writing" &&
    now.note !== undefined &&
    messageHasText(now.note.message, input.liveLines)
  ) {
    return {
      live: [
        {
          kind: "note",
          key: now.note.key,
          at: now.note.message.createdAt,
          message: now.note.message,
        },
      ],
      filler: thinking.filler,
    };
  }
  if (
    (input.answering && now?.kind !== "step" && now?.kind !== "operation") ||
    now?.kind === "writing"
  ) {
    return { live: [], filler: { kind: "writing" } };
  }
  if (now === null) return thinking;
  switch (now.kind) {
    case "after":
      return {
        live: [],
        filler: now.on === undefined ? { kind: "after" } : { kind: "after", on: now.on },
      };
    case "starting":
      return { live: [], filler: { kind: "starting", on: now.on } };
    case "thinking":
      return now.key !== null &&
        now.messages.some((message) => messageHasText(message, input.liveLines))
        ? {
            live: [
              {
                kind: "thought",
                key: now.key,
                at: now.messages[0]?.createdAt ?? "",
                messages: now.messages,
                durationMs: null,
              },
            ],
            filler: thinking.filler,
          }
        : thinking;
    case "waiting": {
      // An approval: what it asks stands in the slot, the controls in the composer.
      if (now.asked !== undefined && now.asked.length > 0) {
        return { live: now.asked.map(liveCallItem), filler: thinking.filler };
      }
      const question =
        now.key === undefined ? undefined : input.items.find((item) => item.key === now.key);
      return question === undefined
        ? { live: [], filler: { kind: "waiting", on: now.on } }
        : { live: [question], filler: thinking.filler };
    }
    case "step":
    case "operation":
      return { live: liveCallsOf(now).map(liveCallItem), filler: thinking.filler };
  }
}

/**
 * A call the Mate waits on, as the record item it becomes. A session's
 * follow-up call is a line of its own: the session's line stands in the
 * record where its first call returned, and stays there.
 */
function liveCallItem(call: LiveCall): RecordItem {
  if (call.kind === "step") {
    return { kind: "step", key: `step:${call.step.key}`, at: call.step.startedAt, step: call.step };
  }
  const op = call.operation;
  const followUp = op.returnedAt === undefined ? undefined : op.openedAt;
  const key = followUp === undefined ? `operation:${op.key}` : `operation:${op.key}#${followUp}`;
  const at = followUp ?? op.anchorAt;
  return op.kind === "browser"
    ? { kind: "strip", key, at, strip: checksStrip([op], true) }
    : { kind: "operation", key, at, operation: op };
}

/** Several calls at once, in words: by their kind when they are steps of one kind. */
export function severalCallsWords(calls: ReadonlyArray<LiveCall>): string {
  const steps = calls.flatMap((call) => (call.kind === "step" ? [call.step] : []));
  return steps.length === calls.length ? severalWords(steps) : `Running ${calls.length} steps`;
}

/** What a run whose turns are over waits on, in words: its helpers, the only work waited on. */
const AFTER_WORDS = "Waiting for its subagents";

/**
 * What a Mate whose turn is over waits on, in its menu row's words, where its row names the work
 * (`BackgroundWork`): its own job by its own title, its helpers as its helpers, both by what they
 * are; nothing left running, the work it started finishing — never "its subagents" over jobs that
 * are its own (Eli, 2026-10-14).
 */
export function backgroundWorkWords(work: BackgroundWork): string {
  const [first] = work.items;
  if (first === undefined || work.count === 0) return "Finishing work it started";
  const helpers = work.helpers ?? work.items.filter((item) => item.of === "helper").length;
  const jobs = work.count - helpers;
  if (jobs === 0) {
    if (work.count > 1) return "Waiting for its subagents";
    return first.title === null
      ? "Waiting for its subagent"
      : `Waiting for its subagent: ${first.title}`;
  }
  if (helpers === 0) {
    const firstJob = work.items.find((item) => item.of === "mate") ?? first;
    if (work.count === 1) return firstJob.title ?? "Running a background job";
    return `${firstJob.title ?? "A background job"} · and ${work.count - 1} more`;
  }
  const helperWords = oneOrMany(helpers, "its subagent", "its subagents");
  const jobWords = oneOrMany(jobs, "a background job", `${jobs} background jobs`);
  return `Waiting for ${helperWords} and ${jobWords}`;
}

/** What a run not started yet waits on, in words: its admission, then its session. */
function startingWords(on: EngineStart): string {
  return on === "admission" ? "Checking access" : "Starting its session";
}

/** The now line in words. */
export function nowLineWords(line: NowLine): string {
  switch (line.kind) {
    case "thinking":
      return THINKING_WORDS;
    case "step":
      return stepNowWords(line.step);
    case "operation":
      return operationNowWords(line.operation);
    case "several":
      return severalCallsWords(line.calls);
    case "waiting":
      return waitingWords(line.on, line.whose);
    case "after":
      return AFTER_WORDS;
    case "starting":
      return startingWords(line.on);
    case "writing":
      return WRITING_WORDS;
    case "condensing":
      return "Summarising the earlier conversation";
    case "working":
      return "Working";
    case "away":
    case "silent":
      return line.words;
    case "paused":
      return limitVerb(line.provider);
    case "stopping":
      return STOPPING_WORDS;
    case "worked":
      return line.words;
  }
}

/**
 * What the card's head says (the owner, 2026-10-11): the run at work, what it waits on, and what
 * it came to once over — never the step, which the card shows under it.
 */
export function cardHeadLine(line: NowLine): NowLine {
  switch (line.kind) {
    case "thinking":
    case "step":
    case "operation":
    case "several":
    case "writing":
    case "condensing":
    // Not started yet, it is at work from the send: a head that said "Starting its session" after
    // Working went back a phase (run 2). The card under it says how the start goes.
    case "starting":
      return { kind: "working" };
    default:
      return line;
  }
}

/**
 * Under a live card's head while its log is hidden (the board, 2026-11-10):
 * what happens now, in one line — a command by its title, any other call in
 * its own words, a thought by its first words (`thought`), so the folded card
 * still says what the working row would. Null where the head's own words say
 * it already: a wait on the person, a pause, a stop.
 */
export function underHeadWords(line: NowLine, thought: string | null): string | null {
  switch (line.kind) {
    case "step":
      // A command that described itself is named as one; one said plainly says so already.
      return line.step.kind === "command" && line.step.words !== null && line.step.phrase === null
        ? `Running a command: ${line.step.words}`
        : stepNowWords(line.step);
    case "operation":
      return operationNowWords(line.operation);
    case "several":
      return severalCallsWords(line.calls);
    case "thinking":
      return thought ?? THINKING_WORDS;
    case "writing":
      return WRITING_WORDS;
    case "condensing":
      return "Summarising the earlier conversation";
    default:
      return null;
  }
}

/** A thought's first words, as one line: its first paragraph, its marks dropped. */
export function thoughtOpening(text: string): string | null {
  const first = text
    .split(/\n\s*\n/u)
    .map((paragraph) => paragraph.trim())
    .find((paragraph) => paragraph.length > 0);
  return first === undefined ? null : thoughtRunText(first);
}

/**
 * What a screen reader hears of the live slot: the words of what its first
 * line shows, so they change when the slot does and never between (a probe
 * read them flip to `THINKING_WORDS` for 200 ms while a step still stood).
 */
export function slotWords(item: RecordItem | null, filler: SlotFiller, whose?: string): string {
  if (item === null) {
    switch (filler.kind) {
      case "waiting":
        return nowLineWords({ kind: "waiting", on: filler.on, whose });
      case "after":
      case "starting":
      case "away":
        return nowLineWords(filler);
      case "thinking":
        return nowLineWords({ kind: "thinking", thought: null });
      case "paused":
        return "Waiting for the usage limit";
      default:
        return nowLineWords({ kind: filler.kind });
    }
  }
  switch (item.kind) {
    case "step":
      return stepNowWords(item.step);
    case "operation":
      return operationNowWords(item.operation);
    case "strip": {
      // The check it runs now, else its newest: "Checking /status in the browser".
      const check =
        item.strip.checks.findLast((candidate) => candidate.phase === "running") ??
        item.strip.checks.at(-1);
      return check === undefined ? "Checking in the browser" : operationNowWords(check);
    }
    case "question":
      return nowLineWords({ kind: "waiting", on: "answer", whose });
    case "person":
      return whose === undefined ? "Your message reached it" : `${whose}'s message reached it`;
    case "crew":
      return "Its crew's message reached it";
    case "note":
      return WRITING_WORDS;
    case "thought":
      return THINKING_WORDS;
    case "helpers":
      return "Starting subagents";
    case "task":
      return `${item.entry.toolTitle ?? item.entry.label} reported back`;
    case "plan":
      return "Updating its plan";
    case "incident":
      return `${item.incident.hostname} needs attention`;
    case "event":
    case "crew-seam":
    case "error":
    case "warning":
    case "call":
      return "Working";
  }
}

/** A run that is over, as its face wears it. */
const SETTLED_FACE: Record<RunStatus["face"], MateMarkState> = {
  working: "working",
  idle: "idle",
  produced: "done",
  failed: "idle",
  paused: "sleep",
  stopped: "idle",
  interrupted: "idle",
  brokeOff: "idle",
};

/**
 * The face on the now line: at work it turns — looking up while it thinks,
 * down along its line while it writes; it waits with its "o" on the person;
 * once the run is over, the face the run left.
 */
export function nowLineFace(
  line: NowLine,
  status: RunStatus,
): { readonly state: MateMarkState; readonly gaze?: "up" | "down" } {
  switch (line.kind) {
    case "worked":
      return { state: SETTLED_FACE[status.face] };
    case "waiting":
      return { state: "needs" };
    case "thinking":
      return { state: "working", gaze: "up" };
    case "writing":
      return { state: "working", gaze: "down" };
    // Out of reach, or waiting for the limit to reset, it is not seen working: it sleeps.
    case "away":
    case "paused":
      return { state: "sleep" };
    default:
      return { state: "working" };
  }
}

/** A running clock: "0:31", "1:06", "1:05:09" — whole seconds, never below zero. */
export function formatClock(ms: number): string {
  const total = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

// ---------------------------------------------------------------------------
// A run you come back to
// ---------------------------------------------------------------------------

/**
 * How a run's card stands (K12): open while it runs; folded to its summary
 * line as it settles, the work easing shut into the line (the owner,
 * 2026-09-29: "why didn't this autocollapse at the end?"), scrolled up in it
 * too — unless something in it the person opened is still open, when it stays
 * as it was until they leave or it is drawn again — and open again, the scroll
 * under the line, once they ask for the work.
 */
export type RunFold = "watched" | "folding" | "folded" | "shown";

/**
 * Where a run's work stands and what its line offers: over the line while it
 * runs, and after, while the person reads it or it folds away; under the
 * line once they open it again; nowhere, folded. Only a record with work offers
 * a toggle. A settled run carries its
 * toggle in every fold — one the person watched to its end included, which
 * they hide as they would any other (the owner, 2026-09-30: "why is this
 * uncloseable? because I saw it finish live?").
 */
export function runCardShows(
  settled: boolean,
  fold: RunFold,
  hasWork: boolean,
): { readonly work: "above" | "below" | null; readonly toggle: "hide" | "show" | null } {
  const toggle = hasWork
    ? fold === "folded" || (settled && fold === "folding")
      ? "show"
      : "hide"
    : null;
  if (!settled) return { work: "above", toggle };
  switch (fold) {
    case "watched":
    case "folding":
      return { work: "above", toggle };
    case "folded":
      return { work: null, toggle };
    case "shown":
      return { work: "below", toggle };
  }
}

/** The runs of each conversation the person watched or opened, by the conversation's key. */
const runFolds = new Map<string, Map<string, RunFold>>();
const runFoldListeners = new Set<() => void>();

function runFoldsChanged(): void {
  for (const listener of runFoldListeners) listener();
}

/** Hears the folds change. */
export function subscribeRunFolds(listener: () => void): () => void {
  runFoldListeners.add(listener);
  return () => runFoldListeners.delete(listener);
}

/**
 * How a run stands in a conversation: folded unless it runs, folds this
 * moment, stayed open while the person read it, or they opened it.
 */
export function runFoldOf(conversation: string, run: string, unseen: RunFold = "folded"): RunFold {
  return runFolds.get(conversation)?.get(run) ?? unseen;
}

/** Marks how a run stands in a conversation. */
export function setRunFold(conversation: string, run: string, fold: RunFold): void {
  if (runFoldOf(conversation, run) === fold) return;
  const runs = runFolds.get(conversation) ?? new Map<string, RunFold>();
  // Explicitly hiding live work must survive its default changing on completion.
  runs.set(run, fold);
  runFolds.set(conversation, runs);
  runFoldsChanged();
}

/** The live runs a person hid, by the conversation's key: their choice outlives the run. */
const hiddenLive = new Map<string, Set<string>>();

/** The person shows or hides a live run's work: what it is drawn as now, and when a run goes on in it. */
export function chooseLiveRunFold(
  conversation: string,
  run: string,
  fold: "watched" | "folded",
): void {
  const hidden = hiddenLive.get(conversation) ?? new Set<string>();
  if (fold === "folded") hidden.add(run);
  else hidden.delete(run);
  if (hidden.size === 0) hiddenLive.delete(conversation);
  else hiddenLive.set(conversation, hidden);
  setRunFold(conversation, run, fold);
}

/**
 * How a card stands as a run goes on in it: watched, unless the person hid
 * it while it ran. A fold of its own as it settled is not their choice, so a
 * run that joins the card (an engine card draws each run that joins it) is
 * watched again.
 */
function liveRunFold(conversation: string, run: string): "watched" | "folded" {
  return hiddenLive.get(conversation)?.has(run) === true ? "folded" : "watched";
}

type RunFoldInput =
  | {
      readonly kind: "live";
      /** A run goes on in a card that had settled (an engine card draws each run that joins it). */
      readonly rejoined?: boolean;
      /** The run waits on the person: their answer or approval. */
      readonly asks?: boolean;
    }
  | {
      readonly kind: "settled";
      readonly wasLive: boolean;
      readonly reading: boolean;
      readonly measured: boolean;
    }
  | { readonly kind: "hide"; readonly measured: boolean }
  | { readonly kind: "finished" };

/** The existing fold's next state; geometry and motion permission come from its renderer. */
function nextRunFold(fold: RunFold, liveChoice: RunFold, input: RunFoldInput): RunFold {
  switch (input.kind) {
    case "live":
      // A run that goes on by itself in a card folded as it settled (the run a job's end woke) is
      // drawn in the folded card's line: it opened 532 px in one frame and scrolled the page 768
      // px (Milo's stress run). One that asks the person opens it, for its question.
      if (input.rejoined === true && input.asks !== true && fold === "folded") return "folded";
      return liveChoice;
    case "settled":
      if (fold !== "watched") return fold;
      if (!input.wasLive) return "folded";
      if (input.reading) return "watched";
      return input.measured ? "folding" : "folded";
    case "hide":
      return input.measured ? "folding" : "folded";
    case "finished":
      // A measured fold cannot close work the person showed, or a run that joined since.
      return fold === "folding" ? "folded" : fold;
  }
}

/** Observes a run, accepts Hide, or completes its measured fold in the same owning store. */
export function transitionRunFold(conversation: string, run: string, input: RunFoldInput): void {
  setRunFold(
    conversation,
    run,
    nextRunFold(runFoldOf(conversation, run), liveRunFold(conversation, run), input),
  );
}

/**
 * The person left a conversation: every run in it folds, and whatever else they opened in it shuts
 * (`forgetKeptOpens`), so when they come back it is folded from the first frame and nothing moves.
 */
export function forgetRunFolds(conversation: string): void {
  forgetKeptOpens(conversation);
  const hid = hiddenLive.delete(conversation);
  if (!runFolds.delete(conversation) && !hid) return;
  runFoldsChanged();
}

// ---------------------------------------------------------------------------
// A failure, and what undid it
// ---------------------------------------------------------------------------

/** What a step did, to know it again when the Mate retries it: its command, else its words. */
function stepSignatures(step: WorkStep): ReadonlyArray<string> {
  const said = (value: string | null) =>
    value === null ? [] : [`${step.kind}:${value.replace(/\s+/gu, " ").trim()}`];
  return [...said(step.script ?? step.code), ...said(step.words)];
}

/**
 * Whether a run is over and ended well, by the verdict its settled line and its face are drawn
 * from (`RunStatus.face`, `stretchFace`): it finished by itself with nothing of it left broken —
 * not failed, not stopped, not cut off by the person's message, not broken off, not cut by a
 * usage limit, and by its engine's record nothing but completed (`RunStatus.unfinished`). A run
 * still going, and one whose line nobody drew, did not: nothing says how it ended.
 */
export function runEndedWell(status: RunStatus | null): boolean {
  return (
    status !== null &&
    !status.live &&
    // A refused attempt wears a calm face, and is no finish all the same.
    status.brokeOff === undefined &&
    status.unfinished !== true &&
    (status.face === "idle" || status.face === "produced")
  );
}

/** How a run stands for its failures (`recoveredFailures`): at work, ended well, or neither. */
export type FailureStanding = "working" | "endedWell" | "ended";

/** A run's standing for its failures, from its line: at work first, then ended well. */
export function failureStanding(status: RunStatus | null): FailureStanding {
  return status?.atWork === true ? "working" : runEndedWell(status) ? "endedWell" : "ended";
}

/**
 * The failures that stand quiet (K9). While its run is at work, every failure of it stands quiet,
 * its mark saying it failed and no red: the Mate is on it, and a refusal it reads and acts on is
 * no alarm for the person; so does every notice of its agent's (an error it goes on past, a
 * warning). Once the run is over red always means still broken, so a failure turns
 * quiet once a later step undid it: a command or a call that failed and passed when the Mate ran it
 * again — the same command, or the same words — a platform operation that failed and then went
 * through on the same service, and a dev server found down and then found running. And once its
 * run `endedWell` (`runEndedWell`), every command, call and background job of it that failed and
 * nothing undid: a shell line whose last command found nothing, a job the Mate stopped itself, a
 * platform operation or a browser check that did not go through — the run went on past them and
 * finished, and no agent's word tells them from a real failure (what the person must act on is
 * its result's to say, `runResult`). A helper keeps its own rule. The rest stay red. One walk back from the run's end, whatever its length: a two-hour run's card redraws
 * on every word of a thought.
 */
export function recoveredFailures(
  items: ReadonlyArray<RecordItem>,
  standing: FailureStanding = "ended",
): ReadonlySet<string> {
  const endedWell = standing === "endedWell";
  // A background job reporting in that it failed, as its row reads it (`TaskBubble`); never a helper.
  const jobFailed = (item: (typeof items)[number]) =>
    item.kind === "task" &&
    item.entry.agentRole === undefined &&
    workEntryDisplayIndicatesToolFailure(item.entry);
  if (standing === "working")
    return new Set(
      items.flatMap((item) =>
        item.kind === "error" ||
        item.kind === "warning" ||
        (item.kind === "step" && item.step.state === "failed") ||
        (item.kind === "operation" && item.operation.phase === "failed") ||
        (item.kind === "strip" && item.strip.failures > 0) ||
        jobFailed(item)
          ? [item.key]
          : [],
      ),
    );
  const undone = new Set<string>();
  // Walking back from the end: what passed later, by what it did.
  const passedLater = new Set<string>();
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!;
    if (item.kind === "error" || item.kind === "warning") {
      if (endedWell) undone.add(item.key);
      continue;
    }
    // A background job reporting in that it failed, in a run that ended well.
    if (item.kind === "task") {
      if (endedWell && jobFailed(item)) undone.add(item.key);
      continue;
    }
    // A browser check whose page still failed, in a run that ended well.
    if (item.kind === "strip") {
      if (endedWell && item.strip.failures > 0) undone.add(item.key);
      continue;
    }
    if (item.kind !== "step") continue;
    const signatures = stepSignatures(item.step);
    if (item.step.state === "failed") {
      if (endedWell || signatures.some((signature) => passedLater.has(signature)))
        undone.add(item.key);
    } else if (stepPassed(item.step)) {
      for (const signature of signatures) passedLater.add(signature);
    }
  }
  // An operation as the platform's own reading has it: failed, then done on
  // the same target; any, once the run ended well.
  const operations = items.flatMap((item) => (item.kind === "operation" ? [item] : []));
  const unrecovered = new Set(unrecoveredFailures(operations.map((item) => item.operation)));
  for (const item of operations) {
    if (item.operation.phase === "failed" && (endedWell || !unrecovered.has(item.operation)))
      undone.add(item.key);
  }
  // A dev server found down, then found running on the same service: the
  // finding stands no more.
  const runningLater = new Set<string>();
  for (let index = operations.length - 1; index >= 0; index -= 1) {
    const { operation, key } = operations[index]!;
    const found = devServerRunning(operation);
    const host = devServerTargetKey(operation);
    if (found === true) runningLater.add(host);
    else if (found === false && operation.phase !== "failed" && runningLater.has(host))
      undone.add(key);
  }
  // In the run's order.
  return new Set(items.flatMap((item) => (undone.has(item.key) ? [item.key] : [])));
}
