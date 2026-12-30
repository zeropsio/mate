import { oneOrMany } from "@t3tools/shared/listWords";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { FAILED_WORD, NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { personMark } from "./primitives/person.logic";
import { messagePreviewText } from "@t3tools/shared/messagePreview";
import { mateAwaySettling } from "../../zerops/lastKnownMate.logic";
import { pullRequestName } from "../../zerops/automatedMate.logic";
import type { AutomatedKeyState } from "../../zerops/automatedMate.logic";
import type { MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import type { WorkState } from "@t3tools/client-runtime/zerops";
import { taskStatusWords, type TaskStatus } from "../../zerops/taskStatus";
import {
  MATE_STOP_WORDS,
  mateFailureWords,
  mateStatusOf,
  mateStoppedLine,
  usageLimitWords,
} from "@t3tools/client-runtime/data/mateStatus";
/**
 * What a Mate's row in the left menu draws, read from what the row knows —
 * pure, so each rule has its table.
 */
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  matePose,
  type MateLineStanding,
  type MateLife,
  type MatePoseFacts,
  type ZeropsGroupPendingMember,
} from "@t3tools/client-runtime/zerops";
import type { MateMarkState } from "@t3tools/shared/brand";
import { shareEqual } from "@t3tools/shared/structuralSharing";

import {
  answerAwaitedWords,
  mateFaceOf,
  restingWhenFree,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import type { MateStopStanding } from "@t3tools/client-runtime/data/projections/mate";
import {
  mateDeletionWaitLine,
  operationFailureWords,
  type MateComing,
  type MateDeletion,
  type MateProjectChange,
  type HqOperationStanding,
  type MateHandOver,
  type ProjectMove,
} from "@t3tools/client-runtime/data";
import { MATE_DELETING_WORD } from "./ZeropsDeleteMateDialog.logic";
import { isMateStandUpAsk } from "@t3tools/shared/userAsk";
import { backgroundWorkWords, nowLineWords } from "../chat/runCard.logic";
import { STOPPING_WORDS } from "~/zerops/conversationStop.logic";

import { elapsedWords } from "@t3tools/shared/timeWords";

/**
 * Whether a memoised row may skip its redraw: every prop the same, the ones its tree builds anew on
 * each draw (`readAnew`) the same in what they say. A streaming Mate redraws the menu on every
 * event of its chat; only the rows whose own props changed redraw with it, and switching Mates
 * redraws the two whose `active` changed.
 */
function propsEqualReadingAnew(readAnew: ReadonlySet<string>) {
  return <P extends object>(previous: P, next: P): boolean => {
    const before = previous as Record<string, unknown>;
    const after = next as Record<string, unknown>;
    const keys = Object.keys(after);
    if (keys.length !== Object.keys(before).length) return false;
    return keys.every(
      (key) =>
        Object.hasOwn(before, key) &&
        (Object.is(before[key], after[key]) ||
          (readAnew.has(key) && shareEqual(before[key], after[key]) === before[key])),
    );
  };
}

/**
 * A Mate's row: whose it is and whether it is still coming up are read anew on each draw of the
 * menu, and so is its change. Every other prop is the same value or a change: the activity and the
 * verbs stand while they say the same (`matesActivityOf`).
 */
export const mateRowPropsEqual = propsEqualReadingAnew(new Set(["owner", "coming", "change"]));

/** A project's row: its faces, its lead and its Mates are gathered anew on each draw of the menu. */
export const projectRowPropsEqual = propsEqualReadingAnew(new Set(["faces", "lead", "mateIds"]));

/** Whose Mate it is, as the mark before its name draws it. */
export interface OwnerMark {
  /** One letter, on the person's own hue where there is no picture. */
  readonly initial: string;
  /** The person's hue, 0–359: one person, one colour, on every row. */
  readonly hue: number;
  readonly picture: string | null;
  /** What the mark says to somebody who cannot see it, and on hover. */
  readonly label: string;
}

/**
 * The person as a 16 px mark: their picture, or their letter on a colour of their own
 * (`personMark`), the same as every other surface draws them.
 */
export function ownerMark(owner: {
  readonly name: string;
  readonly initials: string;
  readonly avatarUrl: string | null;
}): OwnerMark {
  const mark = personMark({ name: owner.name, picture: owner.avatarUrl });
  return {
    initial: mark.letter || owner.initials.trim().charAt(0).toLocaleUpperCase(),
    hue: mark.hue,
    picture: mark.picture,
    label: `${owner.name}'s Mate`,
  };
}

/**
 * Whose Mate it is, as the seat before its name draws it:
 * - `person` — its owner, named by the member list: their picture or initial;
 * - `unnamed` — HQ has not said whose it is yet, or names somebody the member
 *   list has not named: not read yet, the read failed, or they are not in it.
 *   A neutral disc keeps the place, so nothing moves when they are read, and
 *   nothing is worth an error;
 * - `nobody` — HQ names no owner of it (`ownerUserId`). An empty seat, the
 *   "no assignee" convention, with the state in words: it is nobody's until
 *   somebody signs its agent in, which makes them its owner in HQ.
 */
export type OwnerSeat =
  | { readonly kind: "person"; readonly mark: OwnerMark }
  | { readonly kind: "unnamed" }
  | { readonly kind: "nobody"; readonly label: string };

const NOBODY_OWNS = "No owner yet. Whoever signs in its coding agent owns it.";

export function mateOwnerSeat(
  owner:
    | { readonly name: string; readonly initials: string; readonly avatarUrl: string | null }
    | undefined,
  owned: boolean | undefined,
): OwnerSeat {
  if (owner !== undefined) return { kind: "person", mark: ownerMark(owner) };
  return owned === false ? { kind: "nobody", label: NOBODY_OWNS } : { kind: "unnamed" };
}

/** What a Mate's face can wear on its corner: a person's picture, or nobody's empty seat. */
export type BadgeSeat = Exclude<OwnerSeat, { readonly kind: "unnamed" }>;

/**
 * What the corner of a Mate's face wears in the menu (the owner, 2026-09-30:
 * "(face) Cleo" before the name read as a person called Cleo): a colleague's
 * picture, or the empty seat of a Mate nobody has signed in; the viewer's own
 * Mate nothing, and one whose owner the member list has not named yet nothing
 * either — it may be the viewer's, and a badge only ever arrives.
 */
export function ownerBadge(seat: OwnerSeat, isViewer: boolean): BadgeSeat | null {
  if (seat.kind === "nobody") return seat;
  return seat.kind === "person" && !isViewer ? seat : null;
}

/**
 * The dot before the age in words: amber where the Mate needs you, blue where it finished
 * something you have not seen, red where it stopped on an error (S3). The row draws it, never the
 * word; a screen reader and the closed menu's card say it.
 */
export const mateDotLabel = (tone: "attention" | "unread" | "failed"): string =>
  tone === "unread" ? "Unseen reply" : tone === "failed" ? FAILED_WORD : NEEDS_YOU_WORD;

/**
 * What the row's dot says to a screen reader and the closed menu's card: a provider limit as such,
 * else the dot's own word. Never its Work's step: the row's line and count say what stands.
 */
export function mateRowDotLabel(input: {
  readonly dot: "attention" | "unread" | "failed" | undefined;
  readonly limit: boolean;
}): string | undefined {
  if (input.dot === undefined) return undefined;
  return input.limit ? "Provider limit" : mateDotLabel(input.dot);
}

/** A coming Mate HQ holds for its maker's Continue, which it does not offer the person reading. */
export const comingWaitsOnMaker = (coming: MateComing | undefined): boolean =>
  coming?.kind === "coming" && coming.birth?.waitsOnMaker === true;

/**
 * A Mate's row in one of its states (M7): no status word says it — the
 * face, a dot and the content itself do.
 */
export type MateRowState = "idle" | "working" | "needs" | "unread" | "failed" | "paused";

/** Its computer is off or out of reach, and that in words: its row's end says so (`mateLineOf`). */
export interface MateRowOff {
  readonly kind: "stopped" | "not-answering";
  readonly said: string;
  /** Who stopped it and when, where HQ names them. */
  readonly stoppedBy?: MateRowFacts["stoppedBy"];
}

/** That it is off in a sentence: "Stopped by Dispo". */
export function mateOffWords(off: MateRowOff): string {
  return off.stoppedBy === undefined ? off.said : `${off.said} by ${off.stoppedBy.by}`;
}

/**
 * The right of the name: when it last did something, the run's clock, when it picks up, or that it
 * is off.
 */
export type MateRowSlot =
  | { readonly kind: "age" }
  | { readonly kind: "off"; readonly off: MateRowOff }
  | { readonly kind: "clock"; readonly since: string }
  | { readonly kind: "paused"; readonly until: string }
  | { readonly kind: "none" };

/** The third line: the Mate's words in the state's ink, its live step, or the dots holding the line. */
export type MateRowReply =
  | {
      readonly kind: "words";
      readonly lastKnown?: true;
      readonly text: string;
      /** Muted at rest, the second ink unread, full ink as a question, red as an error. */
      readonly tone: "muted" | "ink-2" | "ink" | "failed" | "attention";
    }
  | {
      readonly kind: "live";
      readonly words: string;
      /**
       * The menu line says it, over the person's own ask: its turn over, what still runs for it
       * (`backgroundWorkWords`), or a Stop in force until what runs ends.
       */
      readonly runsOn?: true;
    }
  | { readonly kind: "pending" }
  /**
   * The line told as holding words still to come, drawn at rest: its place kept, so a socket
   * opening grows no row, and nothing in it — words on their way are only true now.
   */
  | { readonly kind: "held" }
  | undefined;

export interface MateRowView {
  readonly state: MateRowState;
  /** The face it wears: the one mapping's, but still where it stands stopped on an error. */
  readonly face: MateMarkState;
  readonly slot: MateRowSlot;
  /** The dot before the age: amber needs you, blue unread, red broken (S3). */
  readonly dot: "attention" | "unread" | "failed" | undefined;
  /**
   * Its latest result — finished or failed — not seen (`mateUnread`): the unread dot hangs by its
   * time. Never while it works, waits on its person or sleeps at a limit: the face says that.
   */
  readonly unseen: boolean;
  /** A result not seen: the name at 600. */
  readonly strongName: boolean;
  /** The second line: the person's last ask, whatever step the Mate is on. */
  readonly ask: string | undefined;
  /** The ask is another Mate's message, led by its name (`askedByMate`): nobody asks it as theirs. */
  readonly askedByMate?: true;
  /** The ask is a task's brief, named by the task's title (`askedByTask`): nobody typed it. */
  readonly askedByTask?: true;
  /** The ask is HQ's notice to the Mate (`askedByNotice`): nobody typed it. */
  readonly askedByNotice?: true;
  /** The ask is a connected assistant's, led by its name (`askedByAssistant`). */
  readonly askedByAssistant?: true;
  readonly reply: MateRowReply;
  /** Still coming up, or never came (`mateComing`): its one line says so, in its place. */
  readonly coming?: MateComing;
}

/**
 * What a Mate's row says, from what its conversation says (`activity`, the
 * one resolver's reading, R5) and the face it wears (`mateFaceFor`):
 *
 * | state              | face                     | right of the name    | third line                                                     |
 * | ------------------ | ------------------------ | -------------------- | -------------------------------------------------------------- |
 * | idle, seen         | still                    | age                  | its last words, muted                                          |
 * | working            | turns, glances           | the run's clock      | its live step, or dots                                         |
 * | needs you          | hops, waits with the "o" | age                  | its last words, in ink                                         |
 * | finished, not seen | pops, smiles             | blue dot + age       | its last words, 2nd ink                                        |
 * | its run broke off  | still                    | age, blue dot unseen | its card's stopped line (`mateStoppedLine`), red with an error |
 *
 * `dot` is its state's tone where a face alone stands for the Mate — the rail, a card, a
 * screen reader: amber needs you, blue unread, red stopped. The row draws only the blue one
 * (`unseen`); its face carries the rest.
 *
 * The second line is always the person's last ask. A row with no answer is
 * simply shorter; while words are coming — a run on, or a message sent and
 * its run not started — the third line keeps its place with the dots.
 */
export function mateRowView(
  activity: ZeropsAgentActivity | undefined,
  face: MateMarkState,
  name = "The Mate",
): MateRowView {
  if (activity === undefined) {
    const needs = face === "needs";
    return {
      state: needs ? "needs" : "idle",
      face,
      slot: { kind: "none" },
      dot: needs ? "attention" : undefined,
      unseen: false,
      strongName: false,
      ask: undefined,
      reply: undefined,
    };
  }
  const ask = activity.task ?? activity.subject;
  const words = activity.snippet;
  // Words still to come are only true now: from memory the line keeps its place, empty.
  const said = (tone: "muted" | "ink-2" | "ink" | "failed"): MateRowReply =>
    words === undefined
      ? activity.awaitingWords === true
        ? activity.remembered === true
          ? { kind: "held" }
          : { kind: "pending" }
        : undefined
      : { kind: "words", text: words, tone };
  // At rest on another Mate's answer: said in the state's ink, never as the person's to give.
  const awaited = (tone: "muted" | "ink-2"): MateRowReply => {
    const text = answerAwaitedWords(activity);
    return text === undefined ? undefined : { kind: "words", text, tone };
  };
  const state = mateRowState(activity, face);
  const runSince = activity.runSince;
  const clock: MateRowSlot =
    runSince === undefined ? { kind: "none" } : { kind: "clock", since: runSince };
  const age: MateRowSlot =
    ask === undefined || (state === "working" && clock.kind === "none")
      ? { kind: "none" }
      : { kind: "age" };
  const unseen = activity.unread && (state === "unread" || state === "failed");
  const view = (reply: MateRowReply, slot: MateRowSlot = age) => ({
    state,
    face: state === "failed" && face === "needs" ? ("idle" as const) : face,
    slot,
    dot:
      state === "needs" ||
      state === "paused" ||
      (state === "failed" && mateStatusOf(activity)?.severity === "attention")
        ? ("attention" as const)
        : state === "unread"
          ? ("unread" as const)
          : state === "failed"
            ? ("failed" as const)
            : undefined,
    unseen,
    strongName: unseen,
    ask,
    ...(ask !== undefined && activity.askedByMate === true ? { askedByMate: true as const } : {}),
    ...(ask !== undefined && activity.askedByTask === true ? { askedByTask: true as const } : {}),
    ...(ask !== undefined && activity.askedByNotice === true
      ? { askedByNotice: true as const }
      : {}),
    ...(ask !== undefined && activity.askedByAssistant === true
      ? { askedByAssistant: true as const }
      : {}),
    // A run that broke off is said though nobody asked it: a restart cuts a Mate's own run too.
    reply: ask === undefined && state !== "failed" ? undefined : reply,
  });
  // Out of reach: its last message, as the row's end says it is off (`MateRowOff`). What it did then,
  // and when, its page says (`lastKnownMateWords`).
  if (activity.remembered === true && activity.lastKnown !== undefined) {
    const text = words === undefined ? null : messagePreviewText(words);
    return {
      ...view(undefined),
      reply: text === null ? undefined : { kind: "words", text, tone: "muted", lastKnown: true },
    };
  }
  // A new Mate's first run is the stand-up its person's sign-in sent: while it works, and where
  // it stops, the row says so in the person's words — never the command sent on their behalf.
  // Waiting on them, or done, it is any Mate's row.
  if (activity.standUp === true || (ask !== undefined && isMateStandUpAsk(ask))) {
    if (state === "working") {
      return {
        ...view(SETTING_UP_DEVELOPMENT, clock),
        ask: undefined,
        reply: SETTING_UP_DEVELOPMENT,
      };
    }
    if (state === "failed") {
      return {
        ...view(SETTING_UP_STOPPED_REPLY, { kind: "age" }),
        ask: undefined,
        reply: SETTING_UP_STOPPED_REPLY,
      };
    }
  }
  switch (state) {
    case "working":
      // A person's Stop in force: that it is stopping, from the press on, never what still runs
      // (S21-02: "Finishing work it started" read on after the Stop).
      if (activity.stopping === true) {
        return view({ kind: "live", runsOn: true, words: STOPPING_WORDS }, clock);
      }
      // Its turn over, its work running on: what that work is, where its row names it (Eli,
      // 2026-10-14: "Waiting for its subagents" over its own jobs); else its card's own words. Its
      // clock is that work's (`runSince`).
      if (activity.waitsOnHelpers === true) {
        return view(
          {
            kind: "live",
            runsOn: true,
            words:
              activity.backgroundWork === undefined
                ? nowLineWords({ kind: "after" })
                : backgroundWorkWords(activity.backgroundWork),
          },
          clock,
        );
      }
      // No step relayed: its last words where they came after the latest ask (a run nobody asked
      // for, a crew's report, a wake, still has the Mate's word last), else words still to come.
      return view(
        activity.liveStep !== undefined
          ? { kind: "live", words: activity.liveStep.words }
          : words === undefined || activity.awaitingWords === true
            ? { kind: "pending" }
            : { kind: "words", text: words, tone: "muted" },
        clock,
      );
    case "needs":
      // Its last message, in ink: what it asks is its card's, its face's and Needs you's to say,
      // never this line's (a card's ask read "Put on board: …" here and its last words on the
      // conversation's own page).
      return view(said("ink"));
    case "failed":
      // Its card's words for the run that broke off (`mateStoppedLine`), never a raw error.
      return view({
        kind: "words",
        text: mateStoppedLine(activity, name),
        tone: activity.errorLine === undefined ? "muted" : "failed",
      });
    case "unread":
      return view(awaited("ink-2") ?? said("ink-2"));
    case "paused": {
      // A refusal in its own words; a raw error reads as the limit it is paused at.
      const words =
        activity.limitProvider !== undefined || activity.errorLine === undefined
          ? undefined
          : mateFailureWords(activity.errorLine, undefined, name);
      const text = words === activity.errorLine ? undefined : words;
      return view(
        {
          kind: "words",
          text: text ?? usageLimitWords(activity.limitProvider ?? "coding agent", undefined, name),
          tone: "muted",
        },
        activity.pausedUntil === undefined
          ? undefined
          : { kind: "paused", until: activity.pausedUntil },
      );
    }
    case "idle":
      return view(awaited("muted") ?? said("muted"));
  }
}

/**
 * A Mate on its way off Zerops (`mateGoing`): its row says *Deleting…* in
 * place of its last line — its words, else what was asked, else the sign-in
 * line — so it keeps its height, and nothing on it waits on anybody: asleep,
 * no time, no dot, its name at rest. What was asked stays above the line
 * where there was a line under it.
 */
function mateDeletingView(view: MateRowView): MateRowView {
  return {
    ...view,
    face: matePose(view.face, { life: "deleting" }),
    slot: { kind: "none" },
    dot: undefined,
    unseen: false,
    strongName: false,
    ask: view.reply === undefined ? undefined : view.ask,
    reply: undefined,
  };
}

/** A Mate's row's one line while its update restarts it (`mateRowReading`). */
const MATE_UPDATING_LINE = "Updating to the new version";

/**
 * A row's one reading of its Mate: the face and the words both from the activity it draws, so
 * the two never disagree (the owner, 2026-09-29: a new Mate at work read "Working on a reply"
 * under an asleep face — the words were this browser's memory of the row, drawn the moment its
 * candidate was not connected, and the face that moment's socket).
 *
 * | the activity drawn                                  | face                      | a line of words to come |
 * | --------------------------------------------------- | ------------------------- | ----------------------- |
 * | live (HQ holds it live, or its socket up, blinking) | the conversation's own    | the dots                |
 * | at rest (`restingActivity`)                         | asleep, idle if connected | held, empty             |
 * | none                                                | asleep, idle if connected | —                       |
 *
 * Its own change waiting on the person's review lifts every face but work's to needs-you
 * (`mateFaceAwaitingReview`), as the composer's top wears it for the same fact — on the viewer's
 * own Mate only: another's waits on its owner, and rests here.
 *
 * A live reading stands while the socket blinks — reconnecting, a listing re-read — because the
 * conversation it was read from still stands; a word at rest is only ever at rest.
 */
export function mateRowReading(input: {
  readonly name?: string | undefined;
  /** Its container is connected right now. */
  readonly connected: boolean;
  readonly offlineSince?: string | undefined;
  /** Now, for how long it has been away (`useMateAwayNow`); absent, it is said at once. */
  readonly nowMs?: number | undefined;
  readonly activity: ZeropsAgentActivity | undefined;
  /** Its own change waits on the person's review according to HQ: it needs them. */
  readonly reviewWaits?: boolean;
  /** The viewer's own Mate (HQ's `waitsOnViewer`): only then does what it waits on need them. */
  readonly mine: boolean;
  /** Where it is in its life (`mateFaceFor`): waking while it comes up and arrives. */
  readonly pose?: MatePoseFacts | undefined;
  /** Its update is restarting it, as its link says (`mateUpdating`). */
  readonly updating?: boolean | undefined;
  /**
   * An automated Mate free for its next task (`mateAutomation`): its face rests (`restingWhenFree`)
   * while its state — a dot, a result unseen — stays what its conversation says.
   */
  readonly free?: boolean | undefined;
}): MateRowView {
  const read = mateRowReadingOf(input);
  return input.free === true ? { ...read, face: restingWhenFree(read.face) } : read;
}

function mateRowReadingOf(input: Parameters<typeof mateRowReading>[0]): MateRowView {
  // Its update restarting it: its row says so, from the moment its link says it until it answers
  // again — never its last words held as if nothing happened, nor that it isn't answering.
  if (input.updating === true) {
    const activity = withoutLastKnown(input.activity);
    return {
      ...mateRowView(
        activity,
        mateFaceOf({
          connected: input.connected,
          activity,
          reviewWaits: input.reviewWaits === true,
          mine: input.mine,
          pose: input.pose,
        }),
        input.name,
      ),
      reply: { kind: "words", text: MATE_UPDATING_LINE, tone: "muted" },
    };
  }
  // Away for less than its grace — a blink, a restart nobody announced — it is at rest, not away.
  const settling =
    input.offlineSince !== undefined && mateAwaySettling(input.offlineSince, input.nowMs);
  const activity = settling ? withoutLastKnown(input.activity) : input.activity;
  return mateRowView(
    activity,
    mateFaceOf({
      connected: input.connected,
      activity,
      reviewWaits: input.reviewWaits === true,
      mine: input.mine,
      pose: input.pose,
    }),
    input.name,
  );
}

function withoutLastKnown(
  activity: ZeropsAgentActivity | undefined,
): ZeropsAgentActivity | undefined {
  if (activity?.lastKnown === undefined) return activity;
  const { lastKnown: _lastKnown, ...rest } = activity;
  return rest;
}

/**
 * The person's words — the last they sent, or the next waiting unsent in its composer — or why
 * none stand there. A row says them on its one line where they wrote last (`mateLineOf`):
 * otherwise the line is the Mate's answer.
 */
export type MateRowAskLine =
  /**
   * Led by whose words they are (`mateAsker`): nobody's while HQ has not named its owner. A task's
   * brief (`task`) is its task's title, led by the Board's mark and nobody's name: bare, it would
   * read as the Mate's own words.
   */
  | {
      readonly kind: "ask";
      readonly text: string;
      readonly by?: string | undefined;
      readonly task?: true | undefined;
      /** This browser just sent it, its conversation not caught up yet: it is the last word. */
      readonly sent?: true | undefined;
    }
  /**
   * Unsent, led by the unsent mark: the ask it stands over is kept under it, so clearing it is still. Its
   * words where the reader handed them; none where its line reads them itself as they are typed
   * (`drafting`), so that no words stand here that a key has since changed.
   */
  | {
      readonly kind: "draft";
      readonly text: string | undefined;
      readonly ask: string | undefined;
    }
  | { readonly kind: "sign-in"; readonly text: string; readonly waitsOnViewer: boolean }
  /** Its conversation read, and nobody has asked it anything: the fact, quietly. */
  | { readonly kind: "nothing-asked" }
  | undefined;

/**
 * What a row's second line says (the owner, 2026-09-30: an empty conversation "not showing draft
 * and has weird position of the name without the questions and response under it"):
 *
 * | the row                                | its second line                              |
 * | -------------------------------------- | -------------------------------------------- |
 * | coming up                              | — its born line says it                      |
 * | deleting                               | the ask, where there was one; no draft       |
 * | nobody signed in                       | the sign-in, whatever is typed               |
 * | a draft typed                          | the unsent mark and its words, over the ask  |
 * | just sent, its conversation behind     | what was sent, as You                        |
 * | asked                                  | the ask, as its person's (`mateAsker`)       |
 * | asked by another Mate                  | the ask, led by that Mate's name alone       |
 * | a task's brief                         | the task's title after the Board's mark      |
 * | never asked, its conversations read    | "Nothing asked yet"                          |
 * | never asked, not read, or a step below | nothing                                      |
 *
 * A draft never takes the line from the question the Mate waits on or its error. Nothing asked is
 * said only once its conversations are read — before that it is a socket still opening, and a
 * reload paints nothing it takes back. The row keeps its two lines' height whatever this says, so nothing moves
 * when the first message lands.
 */
export function mateRowAskLine(input: {
  readonly view: {
    readonly ask: string | undefined;
    readonly askedByMate?: true | undefined;
    readonly askedByTask?: true | undefined;
    readonly askedByNotice?: true | undefined;
    readonly askedByAssistant?: true | undefined;
    readonly reply: MateRowReply;
    readonly coming?: MateComing | undefined;
  };
  readonly signIn: { readonly text: string; readonly waitsOnViewer: boolean } | undefined;
  /** Its unsent message (`mateRowDraft`). */
  readonly draft: string | undefined;
  /**
   * An unsent message stands (`mateRowDraftQuote`) whose words the line reads itself: the line is
   * the draft's, with no words in it.
   */
  readonly drafting?: boolean | undefined;
  /** What this browser just sent it, its conversation not caught up yet (`mateRowSentAsk`). */
  readonly sent: string | undefined;
  readonly deleting: boolean;
  /** Its conversations are read: none there is a fact, not a socket still opening. */
  readonly read: boolean;
  /** Who asks it, as the row names them (`mateAsker`). */
  readonly asker: string | undefined;
}): MateRowAskLine {
  const { view } = input;
  if (view.coming !== undefined) return undefined;
  // Another Mate's message and a connected assistant's name their sender in their own words, a
  // task's brief is named by its task's title, and HQ's notice is nobody's words: nobody asks any
  // of them as the person's.
  const by =
    view.askedByMate === true || view.askedByTask === true || view.askedByNotice === true
      ? undefined
      : view.askedByAssistant === true
        ? undefined
        : input.asker;
  const task = view.askedByTask === true ? { task: true as const } : {};
  if (input.deleting) {
    return view.ask === undefined ? undefined : { kind: "ask", text: view.ask, by, ...task };
  }
  if (input.signIn !== undefined) return { kind: "sign-in", ...input.signIn };
  if (input.drafting === true) return { kind: "draft", text: undefined, ask: view.ask };
  // The person's words as the row quotes every message: plain words (Milo's stress run 6 kept a
  // just-sent message's raw backticks in the row).
  const draft = input.draft === undefined ? null : messagePreviewText(input.draft);
  if (draft !== null) return { kind: "draft", text: draft, ask: view.ask };
  const sent = input.sent === undefined ? null : messagePreviewText(input.sent);
  // This browser sent it: the viewer's words, whoever HQ says owns the Mate.
  if (sent !== null) return { kind: "ask", text: sent, by: YOU, sent: true };
  if (view.ask !== undefined) return { kind: "ask", text: view.ask, by, ...task };
  return view.reply === undefined && input.read ? { kind: "nothing-asked" } : undefined;
}

/** The reader, as a row names whoever asked: "You". */
export const YOU = "You";

/**
 * Who a row says asked its Mate (the owner, 2026-10-11, of a row reading "continue" over its
 * answer: the person's words with nobody's name on them read like a label). Only its owner talks
 * to a Mate (D5), so it is them: *You* on the viewer's own, what a colleague is called on theirs —
 * the messenger's "You:" before a message of yours — and nobody while HQ has not named its owner.
 */
export function mateAsker(
  owner: { readonly called: string; readonly isViewer: boolean } | undefined,
): string | undefined {
  if (owner === undefined) return undefined;
  if (owner.isViewer) return YOU;
  const called = owner.called.trim();
  return called.length === 0 ? undefined : called;
}

/** What `mateRowDraft` reads of the composer's store (`composerDraftStore.ts`). */
interface MateDraftSource {
  readonly draftsByThreadKey: Readonly<Record<string, { readonly prompt: string } | undefined>>;
  readonly draftThreadsByThreadKey: Readonly<
    Record<
      string,
      {
        readonly environmentId: string;
        readonly threadId: string;
        readonly createdAt: string;
        readonly promotedTo?: unknown;
      }
    >
  >;
}

/** The drafts whose Send was pressed, by their key (`useHeldSendsByDraft`). */
type PressedDrafts = Readonly<Record<string, unknown>>;

/** Whose draft: the Mate's environment and, once it has one, its conversation. */
export interface MateDraftOf {
  readonly environmentId?: string | undefined;
  readonly threadId?: string | undefined;
  readonly threadKey?: string | undefined;
}

/**
 * A Mate's unsent message as its row quotes it (`mateRowAskLine`): plain words, cut to a row's
 * length; nothing where it holds no words to quote. A row's draft line reads this as the words
 * are typed, so a key draws that line again and not its row.
 */
export function mateRowDraftQuote(
  source: MateDraftSource,
  mate: MateDraftOf,
  pressed: PressedDrafts,
): string | undefined {
  const draft = mateRowDraft(source, mate, pressed);
  if (draft === undefined) return undefined;
  const at = quotedDrafts.findIndex((quoted) => quoted.draft === draft);
  if (at >= 0) return quotedDrafts[at]!.quote;
  const quote = messagePreviewText(draft) ?? undefined;
  quotedDrafts.unshift({ draft, quote });
  if (quotedDrafts.length > QUOTED_DRAFTS_HELD) quotedDrafts.pop();
  return quote;
}

/**
 * The drafts last quoted, newest first. Every row holding a draft is asked for its quote on every
 * change of any draft, and its line again: reading a draft down to its quote goes over all of it
 * (a 20 KB log left unsent on one Mate cost each key typed into another two such readings), so a
 * draft is read once, when its words change, and the answer kept while they stand.
 */
const quotedDrafts: Array<{ readonly draft: string; readonly quote: string | undefined }> = [];
const QUOTED_DRAFTS_HELD = 8;

/**
 * A Mate's unsent message, where its composer keeps it: under its conversation's key, or under
 * the draft its conversation was made from; with no conversation yet, the newest new one's in its
 * environment not sent yet. Its words trimmed; nothing where only blanks are typed. Read from
 * this browser alone: a socket down or reconnecting, a Mate stopped, still shows its draft —
 * a reload paints it with the row, never after. Words whose Send was pressed are on their way
 * (`composerHeldSends`), no draft.
 */
export function mateRowDraft(
  source: MateDraftSource,
  mate: MateDraftOf,
  pressed: PressedDrafts,
): string | undefined {
  const words = (key: string) => {
    if (pressed[key] !== undefined) return undefined;
    const prompt = source.draftsByThreadKey[key]?.prompt.trim() ?? "";
    return prompt.length > 0 ? prompt : undefined;
  };
  // What this browser holds, socket or none: its conversation's key — remembered while its socket
  // is down — names its environment too.
  const own = mate.threadKey === undefined ? undefined : words(mate.threadKey);
  if (own !== undefined) return own;
  const environmentId =
    mate.environmentId ??
    (mate.threadKey === undefined
      ? undefined
      : parseScopedThreadKey(mate.threadKey)?.environmentId);
  if (environmentId === undefined) return undefined;
  let newest: { readonly at: string; readonly text: string } | undefined;
  for (const [key, session] of Object.entries(source.draftThreadsByThreadKey)) {
    if (session.environmentId !== environmentId) continue;
    const mine =
      mate.threadId === undefined
        ? session.promotedTo === undefined || session.promotedTo === null
        : session.threadId === mate.threadId;
    const text = mine ? words(key) : undefined;
    if (text !== undefined && (newest === undefined || session.createdAt > newest.at)) {
      newest = { at: session.createdAt, text };
    }
  }
  return newest?.text;
}

/** A new Mate's first run working: what it is doing, in the person's words. */
const SETTING_UP_DEVELOPMENT = {
  kind: "live",
  words: "Setting up development",
} as const satisfies MateRowReply;

/** Setting a new Mate up stopped — a step of its birth, or its first run. */
const SETTING_UP_STOPPED = "Setting up stopped";
const SETTING_UP_STOPPED_REPLY = {
  kind: "words",
  text: SETTING_UP_STOPPED,
  tone: "attention",
} as const satisfies MateRowReply;

/** A Mate being born, as its row's one line says it (`mateBornLine`). */
export interface MateBornLine {
  readonly words: string;
  /** When its clock started, wall ms: the line counts up from it. None where nothing is held. */
  readonly since: number | undefined;
  readonly tone: "muted" | "attention";
}

/**
 * A Mate being born, in its row's one line (board D1, 2026-09-30): "Coming up" on a clock that
 * counts from the press, and any step that stopped the one fact, in red. Where neither this
 * browser's press nor HQ's record of its birth gives a start there is no clock to count, and the
 * words stand alone. Why it stopped, and what to do, is its own view's to say.
 */
export function mateBornLine(coming: MateComing): MateBornLine {
  if (comingWaitsOnMaker(coming)) return WAITS_ON_MAKER_LINE;
  if (coming.kind === "failed") return BORN_STOPPED;
  // A birth that stopped says how far it got; one under way is on its clock like any other,
  // whichever of its steps runs: those are its own view's to list.
  if (coming.birth?.attention === true)
    return { words: coming.line, since: undefined, tone: "attention" };
  return { words: BORN_WORDS, since: coming.since, tone: "muted" };
}

/** A birth held for a Continue HQ does not offer the person reading: nothing here needs them. */
export const WAITS_ON_MAKER_LINE: MateBornLine = {
  words: "Waiting for its maker",
  since: undefined,
  tone: "muted",
};

const BORN_STOPPED: MateBornLine = {
  words: SETTING_UP_STOPPED,
  since: undefined,
  tone: "attention",
};

/** On its way: the clock beside it says for how long. */
const BORN_WORDS = "Coming up";

/** The line as it reads at `nowMs`: its words, then its clock — "Coming up · 0:42". */
export function mateBornLineText(line: MateBornLine, nowMs: number): string {
  return line.since === undefined
    ? line.words
    : `${line.words} · ${elapsedWords(nowMs - line.since, { style: "clock" })}`;
}

/**
 * A creation the listing does not hold yet (`ZeropsGroupPendingMember`), in its row's one line as
 * a listed Mate coming up says it: on its way since the platform took it — a New project's since
 * its press — or stopped.
 */
export function pendingBornLine(
  member: Pick<ZeropsGroupPendingMember, "startedAt" | "failed">,
): MateBornLine {
  if (member.failed === true) return BORN_STOPPED;
  return { words: BORN_WORDS, since: member.startedAt, tone: "muted" };
}

/**
 * A coming Mate stopped, as the menu draws it and the rail wears it: its birth row's verdict
 * where it has one (`getBirth`), else the member's own creation stopping in this tab.
 */
export function comingStopped(
  member: Pick<ZeropsGroupPendingMember, "failed">,
  birth: { readonly attention: boolean; readonly waitsOnMaker?: boolean } | undefined,
): boolean {
  if (birth?.waitsOnMaker === true) return false;
  return birth?.attention ?? member.failed === true;
}

/**
 * A Mate still coming up, or one that never came (`mateComing`), in its row: its face waking
 * (`matePose`), in the colours its person picked, its one line where it has got
 * (`mateBornLine`), and none of what only a Mate that is up has: no time, no ask, no words.
 * One that did not come sleeps, with the red dot of something broken (S3).
 */
export function mateComingRowView(view: MateRowView, coming: MateComing): MateRowView {
  const life = mateLifeOf(coming);
  const needs = life === "failed" && !comingWaitsOnMaker(coming);
  return {
    ...view,
    state: needs ? "needs" : "idle",
    face: matePose(view.face, { life }),
    slot: { kind: "none" },
    dot: needs ? "attention" : undefined,
    strongName: false,
    ask: undefined,
    reply: undefined,
    coming,
  };
}

/** Where a listed Mate is in its life, from its coming up (`mateComing`). */
function mateLifeOf(coming: MateComing | undefined): MateLife {
  if (coming === undefined) return "up";
  return coming.kind === "failed" || coming.birth?.attention === true ? "failed" : "coming";
}

/**
 * Where a listed Mate is in its life, the one answer its row, its find in the jump box and its
 * face on a folded group wear: on its way off Zerops (`mateRow.deleting`)
 * before anything of its coming up (`mateLifeOf`).
 */
export function mateRowLife(deleting: boolean, coming: MateComing | undefined): MateLife {
  return deleting ? "deleting" : mateLifeOf(coming);
}

/** What a row reads (`mateRowReading`) becomes in its life (`mateRowLife`). */
export function mateLifeRowView(
  read: MateRowView,
  life: MateLife,
  coming: MateComing | undefined,
): MateRowView {
  if (life === "deleting") return mateDeletingView(read);
  return coming === undefined ? read : mateComingRowView(read, coming);
}

/** Which of the table's states a row is in: what waits on the person first. */
function mateRowState(activity: ZeropsAgentActivity, face: MateMarkState): MateRowState {
  // Paused at a usage limit it sleeps, whatever its last turn said: a turn
  // that hits the limit ends failed — "Claude usage limit reached…" — with
  // the pause standing, and the resume picks the work up without anybody
  // (`mateMarkStateForThread`). What waits on a person still wakes it: its
  // face is not asleep then.
  if (face === "sleep" && (activity.usageLimited === true || activity.pausedUntil !== undefined))
    return "paused";
  if (activity.kind === "failed") return "failed";
  if (face === "needs") return "needs";
  if (
    activity.kind === "working" ||
    activity.kind === "connecting" ||
    activity.kind === "monitoring"
  )
    return "working";
  return activity.unread ? "unread" : "idle";
}

/**
 * The one line under a Mate's name (the owner, 2026-12-04): its main conversation's last message,
 * as a messenger's list previews a chat — never its Work, a step, a status or a cue to the reader;
 * the face, the dot and Needs you carry those. One exception (Karel 12-20, #1400): at rest, its own
 * change on its way (checking, merging, releasing) is the line, so a press is seen to have gone. What asks the viewer, and a result not seen, in ink,
 * an error of the viewer's own Mate in the fail colour, everything else muted.
 *
 * | the row                                    | its line                                    |
 * | ------------------------------------------ | ------------------------------------------- |
 * | coming up, deleting, outside, no container | that, in its own words                      |
 * | its deletion failed                        | that, with Zerops' code, in the fail colour |
 * | moved, restarted or handed over by HQ      | that, while it runs; at rest once it ended  |
 * | its key refused by Zerops                  | that, in the fail colour                    |
 * | waiting for its sign-in                    | the sign-in                                 |
 * | at its limit                               | that it is                                  |
 * | its run broke off                          | its card's line (`mateStoppedLine`)         |
 * | stopped, or not answering                  | its last message; its end says it is off    |
 * | an unsent draft                            | the unsent mark and its words               |
 * | at rest, its change on its way             | that motion, "#3 checking" (`mateMotionLine`) |
 * | the Mate wrote last                        | its words                                   |
 * | a crewmate wrote last, after the Mate      | their words, led by whose (`crewSaysLast`)  |
 * | the person wrote last                      | their words, led by whose (`mateAsker`)     |
 * | an automated Mate saying nothing           | its task's title                            |
 * | nobody asked it anything                   | "Nothing asked yet"                         |
 */
export type MateRowSecond = MateRowLine & {
  /** Its Work where that is broken or asks the reader (`mateDot`): the row's dot. */
  readonly dotStanding?: MateLineStanding | undefined;
  /** It is off (`MateRowOff`): the row's end says so, whatever its line says. */
  readonly off?: MateRowOff | undefined;
};

type MateRowLine =
  | { readonly kind: "coming" }
  /** Another organization has its project now (`MATE_MOVED_AWAY_LINE`). */
  | { readonly kind: "moved-away" }
  /**
   * On its way off Zerops (`mateDeletionLine`): deleting, or its deletion waiting for its maker.
   * `waitsOn`: the Zerops user id of the person someone else's stopped deletion waits for; the
   * surface names them (`mateDeletionWaitingText`) where `text` says only the fallback.
   */
  | { readonly kind: "deleting"; readonly text: string; readonly waitsOn?: string }
  /** HQ's deletion of it ended in a failure (`mateDeletionLine`): it stands, Delete again. */
  | { readonly kind: "deletion-failed"; readonly text: string }
  /** HQ moves its project (`mateMoveLine`). */
  | { readonly kind: "moving"; readonly text: string }
  /** Its move stopped and waits for its maker's Continue (`mateMoveLine`). */
  | { readonly kind: "move-stopped"; readonly text: string }
  /** HQ's move ended placed, and Zerops keeps a name someone gave it since (`mateMoveLine`). */
  | { readonly kind: "moved"; readonly text: string }
  /** HQ's move of its project placed it but did not rename it in Zerops (`mateMoveLine`). */
  | { readonly kind: "move-failed"; readonly text: string }
  /** HQ restarts the failed Mate, or its restart waits for its maker's Continue. */
  | { readonly kind: "restarting"; readonly text: string }
  /** Its own change on its way at rest (`mateMotionLine`): "#3 checking", "#3 merging". */
  | { readonly kind: "motion"; readonly text: string }
  /** Its release loader switches it to another version in place (`mateAwaySaid`). */
  | { readonly kind: "updating"; readonly text: string }
  /** HQ's restart of it failed: why, until the next restart. */
  | { readonly kind: "restart-failed"; readonly text: string }
  | { readonly kind: "mate-changing" | "mate-change-failed"; readonly text: string }
  /** HQ hands it over, or its hand-over waits for an Owner's or Admin's Continue (`mateHandOverLine`). */
  | { readonly kind: "handing-over"; readonly text: string }
  /** HQ's hand-over of it failed: why, until the next hand-over. */
  | { readonly kind: "handover-failed"; readonly text: string }
  /** Zerops stops its computer, holds it stopped or starts it again (`mateStopLine`). */
  | { readonly kind: "stop"; readonly text: string }
  | { readonly kind: "outside" }
  /** Its project holds no Mate container (`mateHasNoContainer`): said on its card in the same words. */
  | { readonly kind: "no-container" }
  /** Zerops refused its key: said on its card and its page in the same words (`mateKeyRefusedLine`). */
  | { readonly kind: "zerops-key-refused"; readonly keyWithoutProject?: true | undefined }
  | { readonly kind: "sign-in" }
  /**
   * The Mate's own line (`MateRowReply`), its words in `tone` where it says one — after the task
   * an automated Mate is on, while it works on it (`task`: "#12 Fix the checkout total").
   */
  | {
      readonly kind: "reply";
      readonly tone: "muted" | "ink" | "failed" | undefined;
      readonly task?: string;
    }
  | { readonly kind: "paused"; readonly until: string }
  /**
   * Its crewmates' newest finished message, newer than its own (`crewSaysLast`): led by the
   * crewmate's name as a project's row leads its Mate's words; its time is the row's age.
   */
  | { readonly kind: "crew"; readonly name: string; readonly words: string; readonly at: string }
  /**
   * An automated Mate's line where it says nothing of its own (`mateAutomatedLine`): the task it is
   * on, its change waiting for review, or what it waits for; in ink where `on`.
   */
  | { readonly kind: "task"; readonly text: string; readonly on: boolean }
  /**
   * The person's line (`MateRowAskLine`) where they wrote last or are writing: what was asked, a
   * draft, or that nothing was.
   */
  | { readonly kind: "ask" }
  | { readonly kind: "none" };

/**
 * Whether a row holds its one line under its name empty while a reload reads its Mate's
 * conversations: where nothing is known yet, so what is read lands in the line held for it and the
 * rows under it never move (they moved 12 px at 0.5–0.75 s). Once read, nothing is held: a Mate
 * never asked says so on its line. A row says its Mate's answer alone, never what was asked over
 * it (the owner, 2026-10-12: "rethinking showing both question and answer and just go with
 * answer").
 */
export function mateRowHeldLines(input: {
  readonly second: MateRowSecond;
  /** Its conversations are read. */
  readonly read: boolean;
}): 0 | 1 {
  return !input.read && input.second.kind === "none" ? 1 : 0;
}

/** What an automated Mate's line calls the task it is on (`HqNavigationMateTask`). */
export function mateTaskLine(task: {
  readonly number?: number | undefined;
  readonly title: string;
}): string {
  return task.number === undefined ? task.title : `#${String(task.number)} ${task.title}`;
}

/** A task's state after its title, in the words every surface says it in (`taskStatus`). */
const statusWords = (status: TaskStatus): string => taskStatusWords(status).toLowerCase();

const NO_TASKS_YET = "No tasks yet";
const WAITING_FOR_A_KEY = "Waiting for an API key";

/** Why HQ stopped a task, after "stopped:" (`HqNavigationMateTask.why`). */
const STOPPED_WHY: Readonly<Record<NonNullable<MateLastTask["why"]>, string>> = {
  budget: "budget spent",
  unanswered: "no answer",
};

/** An automated Mate's most recent task, once it ended (`HqNavigationMateTask.ended`). */
export interface MateLastTask {
  readonly number?: number | undefined;
  readonly title: string;
  readonly ended: "merged" | "closed" | "done" | "failed" | "stopped";
  readonly endedAt?: string | undefined;
  readonly why?: "budget" | "unanswered" | undefined;
}

/**
 * A free automated Mate's line: its last task and how it ended — "#4 Prices per 100 g · merged",
 * "… · stopped: budget spent". When it ended stands in the row's time slot (`mateRowTime`).
 */
function lastTaskLine(last: MateLastTask): string {
  const ended = statusWords(last.ended);
  const how = last.why === undefined ? ended : `${ended}: ${STOPPED_WHY[last.why]}`;
  return `${mateTaskLine(last)} · ${how}`;
}

/**
 * When a row dates its Mate, in its time slot: a free automated Mate (`task` null), when its last
 * task ended — none where it never had one; at work, a crew of it at work, paused, or any other
 * Mate, its own slot and its last word's time.
 */
export function mateRowTime(input: {
  readonly view: Pick<MateRowView, "state" | "slot">;
  readonly at: string | undefined;
  readonly automated: MateAutomationLine | undefined;
  readonly off?: MateRowOff | undefined;
}): { readonly slot: MateRowSlot; readonly at: string | undefined } {
  const { view, at, automated, off } = input;
  if (off !== undefined) return { slot: { kind: "off", off }, at };
  const { state, slot } = view;
  if (
    automated?.task !== null ||
    state === "working" ||
    slot.kind === "paused" ||
    slot.kind === "clock"
  )
    return { slot, at };
  if (automated.last === undefined) return { slot: { kind: "none" }, at: undefined };
  if (automated.last.endedAt === undefined) return { slot, at };
  return { slot: { kind: "age" }, at: automated.last.endedAt };
}

/** The pull request a task's change is mirrored to, as a line names it (`HqPullRequest`). */
export interface MateTaskPullRequest {
  readonly number: number;
  readonly state: "open" | "merged" | "closed";
  readonly checks?: "pending" | "passing" | "failing" | undefined;
}

/**
 * What a line says of a task's pull request after its title: at work, that it is open; at rest,
 * that its checks fail, which is its Mate's to fix; merged or closed once it ended.
 * `null` where it has none.
 */
function pullRequestWords(
  pullRequest: MateTaskPullRequest | undefined,
  working: boolean,
): string | null {
  if (pullRequest === undefined) return null;
  const pr = pullRequestName(pullRequest);
  if (pullRequest.state === "merged") return `${pr} merged`;
  if (pullRequest.state === "closed") return `${pr} closed`;
  return !working && pullRequest.checks === "failing" ? `${pr} checks failing` : `${pr} open`;
}

/**
 * An automated Mate's menu line where it has no words of its own (`mateLineOf`): the task it is
 * on, else the one it had last, by title alone; free with none, that it waits for the
 * organization's API key where it holds none, else that it never had a task. Never where the work
 * stands: its face, its count and Needs you say that.
 */
export function mateAutomatedTitle(
  automated: MateAutomationLine,
): Extract<MateRowSecond, { kind: "task" }> {
  const { task, last } = automated;
  const text =
    task !== null
      ? mateTaskLine(task)
      : automated.key === "missing"
        ? WAITING_FOR_A_KEY
        : last === undefined
          ? NO_TASKS_YET
          : mateTaskLine(last);
  return { kind: "task", text, on: false };
}

/** An automated Mate's input to `mateLineOf` (`mateAutomation`). */
export interface MateAutomationLine {
  /**
   * The task it is on; `number` only for a GitHub issue's ("#12 …"); `waiting` while it waits for
   * a person's answer (HQ's `task.waiting`); `pullRequest` once its change is one on GitHub.
   */
  readonly task: {
    readonly number?: number | undefined;
    readonly title: string;
    readonly waiting?: true | undefined;
    /** HQ took a person's stop of it; its Mate has not stopped yet. */
    readonly stopping?: true | undefined;
    /** Its Mate finished it; its change waits for review. */
    readonly done?: true | undefined;
    readonly linkedStanding?: WorkState | undefined;
    readonly checksGivenUp?: HqChange["checksGivenUp"];
    readonly pullRequest?: MateTaskPullRequest | undefined;
  } | null;
  /** Free (`task` null), the task it had last, once it ended; absent: it never had one. */
  readonly last?: MateLastTask | undefined;
  /**
   * Whether its organization holds the API key it runs on (`automatedKeyState`): HQ hands no task
   * while it holds none. Absent, or not read: nothing is said of it.
   */
  readonly key?: AutomatedKeyState | undefined;
}

/**
 * An automated Mate's line where it says nothing of its own: at work, the task it is on; at rest
 * on a task it asked a person about, that it waits for them — in ink, the question is theirs to
 * answer where the task came from; at rest on its newest task whose change is open (HQ's row names
 * the task it is on, else its newest, whatever became of older ones), that task waiting for review —
 * or, where several of its changes wait, how many; free, that it waits for the organization's API
 * key where it holds none, else its last task and how it ended (`lastTaskLine`), else that it never
 * had one. A task whose change is a pull request on
 * GitHub names the pull request (`pullRequestWords`): failing checks in ink, since they are its
 * Mate's to fix.
 */
export function mateAutomatedLine(
  automated: MateAutomationLine,
  state: MateRowState,
  /**
   * A row's: at work on a task it says so after the task — "#12 Fix the checkout total · working"
   * — the time it has worked standing in the row's clock.
   */
  options: { readonly saysWorking?: boolean } = {},
): Extract<MateRowSecond, { kind: "task" }> {
  const { task } = automated;
  if (task === null) {
    const text =
      automated.key === "missing"
        ? WAITING_FOR_A_KEY
        : automated.last === undefined
          ? NO_TASKS_YET
          : lastTaskLine(automated.last);
    return { kind: "task", text, on: false };
  }
  const working = state === "working";
  // A task its Mate finished says its pull request at rest, whatever the Mate does meanwhile.
  const pullRequest = pullRequestWords(task.pullRequest, working && task.done !== true);
  const standing = task.done === true ? taskStatusWords("review", task.linkedStanding) : null;
  const line = (words: string | null) =>
    words === null ? mateTaskLine(task) : `${mateTaskLine(task)} · ${words}`;
  if (task.stopping === true)
    return { kind: "task", text: line(statusWords("stopping")), on: false };
  const review = state === "needs" || state === "unread";
  if (task.checksGivenUp != null && task.waiting !== true && !(working && task.done !== true))
    return {
      kind: "task",
      text: line([pullRequest, "over to you"].filter((word) => word !== null).join(" · ")),
      on: true,
    };
  if (standing !== null)
    return {
      kind: "task",
      text: line(pullRequest === null ? standing : `${standing} · ${pullRequest}`),
      on: review || task.pullRequest?.checks === "failing",
    };
  if (working && task.done !== true) {
    const words =
      options.saysWorking === true ? [statusWords("working"), pullRequest] : [pullRequest];
    const said = words.filter((word) => word !== null).join(" · ");
    return { kind: "task", text: line(said === "" ? null : said), on: true };
  }
  if (task.waiting === true) return { kind: "task", text: line(statusWords("waiting")), on: true };
  return {
    kind: "task",
    text: line(pullRequest),
    on: task.pullRequest?.state === "open" && (review || task.pullRequest.checks === "failing"),
  };
}

/** Where an application's Mates are listed: how many tasks wait for one of them; none at 0. */
export function tasksWaitingWords(waiting: number): string | undefined {
  if (waiting <= 0) return undefined;
  return oneOrMany(waiting, "1 task waiting", `${String(waiting)} tasks waiting`);
}

/**
 * Whether a Mate is automated, and the task it is on, as its HQ record says them
 * (`HqMate.automated`, `HqMate.task`): what `mateLineOf` reads. Absent for an ordinary Mate.
 */
export function mateAutomation(
  mate:
    | {
        readonly automated?: boolean | undefined;
        readonly task?:
          | {
              readonly number?: number | undefined;
              readonly title: string;
              readonly waiting?: true | undefined;
              readonly stopping?: true | undefined;
              readonly done?: true | undefined;
              readonly checksGivenUp?: HqChange["checksGivenUp"];
              readonly pullRequest?: MateTaskPullRequest | undefined;
              readonly ended?: MateLastTask["ended"] | undefined;
              readonly endedAt?: string | undefined;
              readonly why?: MateLastTask["why"] | undefined;
            }
          | null
          | undefined;
      }
    | null
    | undefined,
  /** What is read of the organization's key (`useAutomatedKey`). */
  key?: AutomatedKeyState,
): MateAutomationLine | undefined {
  if (mate?.automated !== true) return undefined;
  // A task that ended is HQ's record of the Mate's last one: the Mate is free for the next.
  const task = mate.task?.ended === undefined ? (mate.task ?? null) : null;
  const ended = mate.task?.ended === undefined ? undefined : mate.task;
  return {
    task:
      task === null
        ? null
        : {
            ...(task.number === undefined ? {} : { number: task.number }),
            title: task.title,
            ...(task.waiting === true ? { waiting: true } : {}),
            ...(task.stopping === true ? { stopping: true } : {}),
            ...(task.done === true ? { done: true } : {}),
            ...(task.checksGivenUp == null ? {} : { checksGivenUp: task.checksGivenUp }),
            ...(task.pullRequest === undefined
              ? {}
              : {
                  pullRequest: {
                    number: task.pullRequest.number,
                    state: task.pullRequest.state,
                    ...(task.pullRequest.checks === undefined
                      ? {}
                      : { checks: task.pullRequest.checks }),
                  },
                }),
          },
    ...(ended?.ended === undefined
      ? {}
      : {
          last: {
            ...(ended.number === undefined ? {} : { number: ended.number }),
            title: ended.title,
            ended: ended.ended,
            ...(ended.endedAt === undefined ? {} : { endedAt: ended.endedAt }),
            ...(ended.why === undefined ? {} : { why: ended.why }),
          },
        }),
    ...(key === undefined ? {} : { key }),
  };
}

/**
 * What a Mate's row and card say of its deletion (`mateDeletionOf`), where it says anything; one
 * waiting for someone else's Continue carries whom (`waitsOn`), whose name only the surface reads,
 * so no row or card subscribes to the member list for a deletion that waits for nobody.
 */
export function mateDeletionLine(deletion: MateDeletion | undefined): MateRowSecond | undefined {
  switch (deletion?.kind) {
    case undefined:
    case "none":
      return undefined;
    case "deleting":
      return { kind: "deleting", text: MATE_DELETING_WORD };
    case "waiting":
      return { kind: "deleting", ...mateDeletionWaitLine(deletion) };
    case "failed":
      return {
        kind: "deletion-failed",
        text: `Deleting failed · ${operationFailureWords(deletion.failure, "mate_deletion")}`,
      };
  }
}

/**
 * What a Mate's row and card say of its project's move (`projectMoveOf`), where they say anything:
 * HQ moving it, its move waiting for its maker's Continue, the name Zerops keeps (`name`, its
 * project's name in the person's listing) where someone renamed it since, or why the rename stopped.
 */
export function mateMoveLine(
  move: ProjectMove | undefined,
  name: string,
): MateRowSecond | undefined {
  switch (move?.kind) {
    case undefined:
    case "none":
    case "needs":
      return undefined;
    case "going":
      return { kind: "moving", text: "Moving…" };
    case "waiting":
      return {
        kind: "move-stopped",
        text: move.yours
          ? `Moving stopped: ${move.why}`
          : "Moving stopped: waiting for the person who moved it",
      };
    case "renamed-since":
      return { kind: "moved", text: `Moved. Renamed since in Platform, it keeps ${name}` };
    case "failed":
      return {
        kind: "move-failed",
        text: `Moved, but not renamed in Platform · ${operationFailureWords(move.failure, "project_move")}`,
      };
  }
}

/**
 * What a Mate's row and card say of HQ's restart of it (`mateRestartOf`), where they say anything:
 * restarting, waiting for its maker's Continue, or why it failed.
 */
export function mateRestartLine(
  restart: HqOperationStanding | undefined,
): MateRowSecond | undefined {
  switch (restart?.kind) {
    case undefined:
    case "none":
    case "needs":
      return undefined;
    case "going":
      return { kind: "restarting", text: "Restarting…" };
    case "waiting":
      return {
        kind: "restarting",
        text: restart.yours
          ? `Restarting stopped: ${restart.why}`
          : "Restarting stopped: waiting for the person who restarted it",
      };
    case "failed":
      return {
        kind: "restart-failed",
        text: `Restart failed · ${operationFailureWords(restart.failure, "mate_restart")}`,
      };
  }
}

const MATE_CHANGE_WORDS = {
  mate_stop: { active: "Stopping", failed: "Stop failed", refused: "Not stopped" },
  mate_start: { active: "Starting", failed: "Start failed", refused: "Not started" },
  mate_rename: { active: "Renaming", failed: "Rename failed", refused: undefined },
} satisfies Record<
  MateProjectChange["kind"],
  { active: string; failed: string; refused: string | undefined }
>;

/** How long a press HQ refused with nothing written is said: longer than a service's restart takes. */
const REFUSED_SAID_MS = 5 * 60_000;

/**
 * Whether a stop or a start HQ refused before any write (`busy`) is over: nothing came of it, yet HQ
 * shows it until the next operation on the project, so its Mate would never read as it stands again.
 */
const refusedOver = (
  failure: { readonly code: string; readonly at: string | null },
  nowMs: number,
) =>
  failure.code === "busy" &&
  failure.at !== null &&
  nowMs - Date.parse(failure.at) >= REFUSED_SAID_MS;

/** What a Mate's row, card and page say of HQ's stop, start or rename of it, where they say anything. */
export function mateProjectChangeLine(change: MateProjectChange | undefined, nowMs: number) {
  if (change === undefined) return undefined;
  const words = MATE_CHANGE_WORDS[change.kind];
  const standing = change.standing;
  switch (standing.kind) {
    case "going":
      return {
        kind: "mate-changing" as const,
        label: `${words.active}…`,
        text: `${words.active}…`,
      };
    case "waiting":
      return {
        kind: "mate-changing" as const,
        label: "Waiting",
        text: `${words.active} paused · ${standing.yours ? standing.why : "waiting for the person who started it"}`,
      };
    case "failed": {
      if (refusedOver(standing.failure, nowMs)) return undefined;
      const why = operationFailureWords(standing.failure, change.kind);
      // HQ ends `busy` before any write: nothing failed, and its sentence says so whole.
      const refused = standing.failure.code === "busy" ? words.refused : undefined;
      return {
        kind: "mate-change-failed" as const,
        label: refused ?? words.failed,
        text: refused === undefined ? `${words.failed} · ${why}` : why,
      };
    }
    default:
      return undefined;
  }
}

/**
 * What a Mate's row and card say of HQ's hand-over of it (`mateHandOverOf`), where they say
 * anything: handing over, waiting for a Continue — the reader's, or an Owner's or Admin's — or
 * why it failed.
 */
export function mateHandOverLine(handOver: MateHandOver | undefined): MateRowSecond | undefined {
  switch (handOver?.kind) {
    case undefined:
    case "none":
    case "needs":
      return undefined;
    case "going":
      return { kind: "handing-over", text: "Handing over…" };
    case "waiting":
      return {
        kind: "handing-over",
        text: handOver.yours
          ? `Handing over stopped: ${handOver.why}`
          : "Handing over stopped: waiting for an organization owner or admin",
      };
    case "failed":
      return {
        kind: "handover-failed",
        text: `Hand-over failed · ${operationFailureWords(handOver.failure, "mate_handover")}`,
      };
  }
}

/** What a Mate's row and card say of its computer's stop and start, where it says anything. */
export function mateStopLine(stop: MateStopStanding | undefined): MateRowSecond | undefined {
  return stop === undefined ? undefined : { kind: "stop", text: MATE_STOP_WORDS[stop] };
}
