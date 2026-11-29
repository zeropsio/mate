import type { HqChange } from "@t3tools/shared/hqChanges";
import { mateSignInWait } from "@t3tools/client-runtime/zerops/mateAccess";
import { personMark } from "./primitives/person.logic";
import { messagePreviewText } from "@t3tools/shared/messagePreview";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import {
  lastKnownMateWords,
  mateAwaySettling,
  mateUnreachableWords,
} from "../../zerops/lastKnownMate.logic";
import { pullRequestName, type AutomatedKeyState } from "../../zerops/automatedMate.logic";
import { mateStatus } from "../../zerops/mateStatus.logic";
import { TASK_STATUS_WORDS, type TaskStatus } from "../../zerops/taskStatus";
import { mateFailureWords, usageLimitWords } from "../../zerops/noticeWords";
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
import { CREW_SET_UP_WORD } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewStatus } from "@t3tools/contracts";
import type { MateMarkState } from "@t3tools/shared/brand";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import type { ZeropsMenuEntry } from "./ZeropsProjectMenu";

import {
  answerAwaitedWords,
  mateFaceOf,
  restingWhenFree,
  type ZeropsAgentActivity,
} from "~/zerops/agentActivity";
import { mateDeleting, type MateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import {
  mateDeletionOfProject,
  mateGoing,
  operationFailureWords,
  type MateComing,
  type MateDeletion,
  type MateProjectChange,
  type HqOperationStanding,
  type MateHandOver,
  type ProjectMove,
} from "@t3tools/client-runtime/data";
import { MATE_DELETING_WORD } from "./ZeropsDeleteMateDialog.logic";
import { MATE_STAND_UP_MESSAGE } from "~/zerops/mateStandUp";
import { backgroundWorkWords, nowLineWords } from "../chat/runCard.logic";
import { STOPPING_WORDS } from "~/zerops/conversationStop.logic";

import { formatWorkingTime } from "~/timestampFormat";

/**
 * The props a Mate's row is handed read anew on each draw of the menu — whose it is, whether it
 * is still coming up — and compared by what they say. Every other prop is the same value or a
 * change: the activity, the menu and the verbs stand while they say the same (`matesActivityOf`).
 */
const READ_ANEW: ReadonlySet<string> = new Set([
  "owner",
  "coming",
  "crew",
  "change",
  // A project's row: its previews, and its changes and release, read anew from its flow.
  "apps",
  "review",
]);

/**
 * Whether a memoised Mate's row may skip its redraw: every prop the same, the ones read anew
 * (`READ_ANEW`) the same in what they say. A streaming Mate redraws the menu on every event of
 * its chat; only the rows whose own props changed redraw with it, and switching Mates redraws the
 * two whose `active` changed.
 */
export function mateRowPropsEqual<P extends object>(previous: P, next: P): boolean {
  const before = previous as Record<string, unknown>;
  const after = next as Record<string, unknown>;
  const keys = Object.keys(after);
  if (keys.length !== Object.keys(before).length) return false;
  return keys.every(
    (key) =>
      Object.hasOwn(before, key) &&
      (Object.is(before[key], after[key]) ||
        (READ_ANEW.has(key) && shareEqual(before[key], after[key]) === before[key])),
  );
}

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

interface MateOwnerView extends ReturnType<typeof mateSignInWait> {
  readonly seat: OwnerSeat;
}

const NOBODY_OWNS = "No owner yet. Whoever signs in its coding agent owns it.";

/**
 * Whose seat a Mate's row draws, and whether it says that nobody has signed
 * its agent in (the owner, 2026-09-29: "mate without auth / owner should have
 * the state specially handled"):
 *
 * | HQ                            | the member list | seat           | never asked                       |
 * | ----------------------------- | --------------- | -------------- | --------------------------------- |
 * | names no owner                | —               | the empty seat | the line                          |
 * | an owner, nobody signed in    | named           | their picture  | the line                          |
 * | an owner, nobody signed in    | not named yet   | a neutral disc | the line                          |
 * | an owner, somebody signed in  | named           | their picture  | nothing: a row as tall as it says |
 * | an owner, somebody signed in  | not named       | a neutral disc | nothing                           |
 *
 * The line takes the row's second line only where nothing was asked: a Mate
 * somebody has talked to says what was asked, and the seat alone says it is
 * nobody's. It is a fact with nothing to press on it: the row's own press
 * opens the Mate, whose conversation holds the sign-in (the owner,
 * 2026-09-29, of a *Sign in* on the row: it did nothing there, and stood on
 * the row's edge). The line, and whom it waits on, are `mateSignInWait`'s;
 * a Mate that runs on an agent that needs no sign-in says none of it, and
 * its owner HQ names holds its seat.
 */
export function mateOwnerView(
  input: Parameters<typeof mateSignInWait>[0] & {
    readonly owner:
      | { readonly name: string; readonly initials: string; readonly avatarUrl: string | null }
      | undefined;
  },
): MateOwnerView {
  const { owner, records } = input;
  const seat: OwnerSeat =
    owner !== undefined
      ? { kind: "person", mark: ownerMark(owner) }
      : records.named === false
        ? { kind: "nobody", label: NOBODY_OWNS }
        : { kind: "unnamed" };
  return { seat, ...mateSignInWait(input) };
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
 * Whether a Mate's row reads as not the viewer's — its face paler under its
 * owner's badge (the owner, 2026-09-30: "the not yours should have the avatar
 * bigger and maybe some other small visual diff also"): a colleague's, and
 * one HQ names no owner of. Before the member list names HQ's owner, HQ's own
 * word that the viewer is not it (`mine`) says so; a Mate that may be the
 * viewer's reads as theirs.
 */
export function mateNotYours(input: {
  readonly seat: OwnerSeat;
  readonly isViewer: boolean;
  /** HQ names the viewer its owner (`mine`); `undefined` where HQ does not say. */
  readonly mine: boolean | undefined;
}): boolean {
  switch (input.seat.kind) {
    case "nobody":
      return true;
    case "person":
      return !input.isViewer;
    case "unnamed":
      return input.mine === false;
  }
}

/** The crew's door in a Mate's own menu, and whether it sets a crew up. */
interface MateCrewItem {
  readonly label: string;
  /** *Set up a crew*: the Crew tab opens with its setup sheet. */
  readonly setUp: boolean;
}

/**
 * The crew's door in a Mate's own menu (the owner, 2026-09-29: "allow setting
 * up crew from more menu in the left col"): *Set up a crew* where the Mate has
 * none, *Crew* where it has one, each opening its conversation on the Crew
 * tab. Only where crew mode is on — its feed says `none` or `applied`, as the
 * tab's own availability reads it — and only on the viewer's own Mate: a
 * crew's turns run only as the person who signed its agent in (D6), so a
 * colleague's Mate, and one whose owner is not named yet, offer none. Where
 * its agent is signed in by somebody else, the viewer's own Mate still opens
 * its crew to read, and offers no setup (`crewAccess`).
 */
export function mateCrewItem(input: {
  readonly status: CrewStatus | null;
  readonly owner: { readonly isViewer: boolean } | undefined;
  /** The viewer may run the login a new crew runs on; absent, they may. */
  readonly mayChange?: boolean;
}): MateCrewItem | null {
  if (input.owner?.isViewer !== true) return null;
  switch (input.status) {
    case "none":
      return input.mayChange === false ? null : { label: CREW_SET_UP_WORD, setUp: true };
    case "applied":
      return { label: "Crew", setUp: false };
    case "off":
    case null:
      return null;
  }
}

/**
 * The dot before the age in words: amber where the Mate needs you, blue where it finished
 * something you have not seen, red where it stopped on an error (S3). The row draws it, never the
 * word; a screen reader and the closed menu's card say it.
 */
export const mateDotLabel = (tone: "attention" | "unread" | "failed"): string =>
  tone === "unread"
    ? "Unseen reply"
    : tone === "failed"
      ? "Stopped on an error"
      : "Waiting for you";

/** A coming Mate HQ holds for its maker's Continue, which it does not offer the person reading. */
export const comingWaitsOnMaker = (coming: MateComing | undefined): boolean =>
  coming?.kind === "coming" && coming.birth?.waitsOnMaker === true;

/**
 * A Mate's row in one of its states (M7): no status word says it — the
 * face, a dot and the content itself do.
 */
export type MateRowState = "idle" | "working" | "needs" | "unread" | "failed" | "paused";

/** The right of the name: when it last did something, the run's clock, or when it picks up. */
export type MateRowSlot =
  | { readonly kind: "age" }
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
  | { readonly kind: "live"; readonly words: string }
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
  readonly reply: MateRowReply;
  /** Still coming up, or never came (`mateComing`): its one line says so, in its place. */
  readonly coming?: MateComing;
}

/**
 * What a Mate's row says, from what its conversation says (`activity`, the
 * one resolver's reading, R5) and the face it wears (`mateFaceFor`):
 *
 * | state               | face                     | right of the name    | third line              |
 * | ------------------- | ------------------------ | -------------------- | ----------------------- |
 * | idle, seen          | still                    | age                  | its last words, muted   |
 * | working             | turns, glances           | the run's clock      | its live step, or dots  |
 * | needs you           | hops, waits with the "o" | age                  | the question, in ink    |
 * | finished, not seen  | pops, smiles             | blue dot + age       | its last words, 2nd ink |
 * | stopped on an error | still                    | age, blue dot unseen | the error's line, red   |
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
  offlineSince?: string,
  timestampFormat?: TimestampFormat,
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
  // A question waiting on somebody else — another's Mate asks its owner — is still its last
  // words: said at rest, in the state's ink, with no amber.
  const asked = (tone: "muted" | "ink-2"): MateRowReply =>
    activity.question === undefined ? said(tone) : { kind: "words", text: activity.question, tone };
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
      (state === "failed" && mateStatus(activity)?.severity === "attention")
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
    reply: ask === undefined ? undefined : reply,
  });
  const held = lastKnownMateWords(activity, name, timestampFormat);
  if (activity.remembered === true && held !== undefined)
    return {
      ...view(undefined),
      reply: {
        kind: "words",
        text:
          offlineSince === undefined
            ? held
            : `${mateUnreachableWords(name, offlineSince, timestampFormat)} ${held}`,
        tone: "muted",
        lastKnown: true,
      },
    };
  // A new Mate's first run is the stand-up its person's sign-in sent: while it works, and where
  // it stops, the row says so in the person's words — never the command sent on their behalf.
  // Waiting on them, or done, it is any Mate's row.
  if (activity.standUp === true || ask === MATE_STAND_UP_MESSAGE) {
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
        return view({ kind: "live", words: STOPPING_WORDS });
      }
      // Its turn over, its work running on: what that work is, where its row names it (Eli,
      // 2026-10-14: "Waiting for its helpers" over its own jobs); else its card's own words. Its
      // clock stopped with its turn.
      if (activity.waitsOnHelpers === true) {
        return view({
          kind: "live",
          words:
            activity.backgroundWork === undefined
              ? nowLineWords({ kind: "after" })
              : backgroundWorkWords(activity.backgroundWork),
        });
      }
      return view(
        activity.liveStep === undefined
          ? { kind: "pending" }
          : { kind: "live", words: activity.liveStep.words },
        clock,
      );
    case "needs":
      return view(
        activity.question === undefined
          ? said("ink")
          : { kind: "words", text: activity.question, tone: "ink" },
      );
    case "failed":
      return view(
        activity.errorLine === undefined
          ? said("muted")
          : {
              kind: "words",
              text: mateFailureWords(activity.errorLine, undefined, name),
              tone: "failed",
            },
      );
    case "unread":
      return view(awaited("ink-2") ?? asked("ink-2"));
    case "paused": {
      const text =
        activity.limitProvider !== undefined || activity.errorLine === undefined
          ? undefined
          : mateFailureWords(activity.errorLine, undefined, name);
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
      return view(awaited("muted") ?? asked("muted"));
  }
}

/**
 * A Mate on its way off Zerops (`mateGoing`): its row says *Deleting…* in
 * place of its last line — its words, else what was asked, else the sign-in
 * line — so it keeps its height, and nothing on it waits on anybody: asleep,
 * no time, no dot, its name at rest. What was asked stays above the line
 * where there was a line under it.
 */
export function mateDeletingView(view: MateRowView): MateRowView {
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
  readonly name?: string;
  /** Its container is connected right now. */
  readonly connected: boolean;
  readonly offlineSince?: string | undefined;
  /** Now, for how long it has been away (`useMateAwayNow`); absent, it is said at once. */
  readonly nowMs?: number | undefined;
  readonly timestampFormat?: TimestampFormat | undefined;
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
        undefined,
        input.timestampFormat,
      ),
      reply: { kind: "words", text: MATE_UPDATING_LINE, tone: "muted" },
    };
  }
  // Away for less than its grace — a blink, a restart nobody announced — its row says no outage
  // yet: its last words, at rest, without "isn't answering" or what was last known.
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
    settling ? undefined : input.offlineSince,
    input.timestampFormat,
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
 * none stand there. A row says them on its one line only where its Mate has no words of its own
 * yet (`mateRowSecond`): otherwise the line is the Mate's answer.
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
    }
  /**
   * Unsent, led by *Draft*: the ask it stands over is kept under it, so clearing it is still. Its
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
 * | a draft typed                          | *Draft* and its words, over the ask if any   |
 * | just sent, its conversation behind     | what was sent, as You                        |
 * | asked                                  | the ask, as its person's (`mateAsker`)       |
 * | asked by another Mate                  | the ask, led by that Mate's name alone       |
 * | a task's brief                         | the task's title after the Board's mark      |
 * | never asked, its conversations read    | "Nothing asked yet"                          |
 * | never asked, not read, or a step below | nothing                                      |
 *
 * A draft never takes the line from the Mate: the question it waits on, its error and its live
 * step keep it, and the draft says itself where the Mate is at rest. Nothing asked is said only
 * once its conversations are read — before that it is a socket still opening, and a reload paints
 * nothing it takes back. The row keeps its two lines' height whatever this says, so nothing moves
 * when the first message lands.
 */
export function mateRowAskLine(input: {
  readonly view: {
    readonly ask: string | undefined;
    readonly askedByMate?: true | undefined;
    readonly askedByTask?: true | undefined;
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
  // Another Mate's message names its sender in its own words, and a task's brief is named by its
  // task's title: nobody asks either as the person's.
  const by = view.askedByMate === true || view.askedByTask === true ? undefined : input.asker;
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
  if (sent !== null) return { kind: "ask", text: sent, by: YOU };
  if (view.ask !== undefined) return { kind: "ask", text: view.ask, by, ...task };
  return view.reply === undefined && input.read ? { kind: "nothing-asked" } : undefined;
}

const YOU = "You";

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
export function mateRowDraftQuote(source: MateDraftSource, mate: MateDraftOf): string | undefined {
  const draft = mateRowDraft(source, mate);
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
 * a reload paints it with the row, never after.
 */
export function mateRowDraft(source: MateDraftSource, mate: MateDraftOf): string | undefined {
  const words = (key: string) => {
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
    : `${line.words} · ${formatWorkingTime(nowMs - line.since)}`;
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

/** A departing Mate offers no menu. A setup menu stands only when it has an action. */
export function mateRowMenu<
  A extends { readonly setupOnly?: boolean; readonly entries: ReadonlyArray<unknown> },
>(input: { readonly deleting: boolean; readonly actions: A | undefined }): A | undefined {
  const { actions } = input;
  return input.deleting || (actions?.setupOnly === true && actions.entries.length === 0)
    ? undefined
    : actions;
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
 * face on a folded group wear: on its way off Zerops (`mateDeleting`, as `mateState` reads it)
 * before anything of its coming up (`mateLifeOf`).
 */
export function mateRowLife(
  project: Parameters<typeof mateDeletionOfProject>[0],
  coming: MateComing | undefined,
): MateLife {
  return mateDeleting(project.status, mateGoing(mateDeletionOfProject(project)))
    ? "deleting"
    : mateLifeOf(coming);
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
 * The one line under a Mate's name (round 5): what needs the viewer — and a result not seen — in ink, a failure of the
 * viewer's own Mate in the fail colour, everything else muted — never a status word, the face
 * carries the state.
 *
 * | the row                                  | its line                                   |
 * | ---------------------------------------- | ------------------------------------------ |
 * | coming up, deleting, outside, no container | that, in its own words                 |
 * | its deletion failed                      | that, with Zerops' code, in the fail colour |
 * | asks the viewer where to start           | the question, in ink                       |
 * | its Draft or change asks the viewer      | its standing, in ink                       |
 * | working                                  | its step, or what it is on and the dots    |
 * | what HQ last said of it, unreachable     | that                                       |
 * | a colleague's, waiting on its person     | "Waits on Alex"                           |
 * | a question or a plan for the viewer      | the question, in ink                       |
 * | stopped on an error                      | the error: red if the viewer's, else muted |
 * | at its limit                             | "Paused until 1:00 PM"                     |
 * | an automated Mate at rest                | its task line                             |
 * | nobody signed in                         | the sign-in                                |
 * | an unsent draft                          | *Draft* and its words                      |
 * | a change waits on someone else           | its standing, muted                        |
 * | finished, its result unseen               | its last words, in ink                     |
 * | otherwise                                | its last words, muted; else what was asked |
 */
export type MateRowSecond = MateRowLine & {
  /** The standing used for the dot. Undefined keeps the conversation dot. */
  readonly dotStanding?: MateLineStanding | undefined;
};

type MateRowLine =
  | { readonly kind: "coming" }
  /**
   * On its way off Zerops (`mateDeletionLine`): deleting, or its deletion waiting for its maker.
   * `waitsOn`: the Zerops user id of the person someone else's stopped deletion waits for; the
   * surface names them (`mateDeletionWaitingText`) where `text` says only the fallback.
   */
  | { readonly kind: "deleting"; readonly text: string; readonly waitsOn?: string }
  /** HQ's deletion of it ended in a failure (`mateDeletionLine`): it stands, Delete again. */
  | { readonly kind: "deletion-failed"; readonly text: string }
  /** HQ moves its project, or its move waits for its maker (`mateMoveLine`). */
  | { readonly kind: "moving"; readonly text: string }
  /** HQ's move ended placed, and Zerops keeps a name someone gave it since (`mateMoveLine`). */
  | { readonly kind: "moved"; readonly text: string }
  /** HQ's move of its project placed it but did not rename it in Zerops (`mateMoveLine`). */
  | { readonly kind: "move-failed"; readonly text: string }
  /** HQ restarts the failed Mate, or its restart waits for its maker's Continue. */
  | { readonly kind: "restarting"; readonly text: string }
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
  | { readonly kind: "waits-on"; readonly text: string }
  | { readonly kind: "paused"; readonly until: string }
  /** The standing selected for this Mate and reader. */
  | { readonly kind: "change"; readonly standing: MateLineStanding }
  /**
   * An automated Mate's line where it says nothing of its own (`mateAutomatedLine`): the task it is
   * on, its change waiting for review, or what it waits for; in ink where `on`.
   */
  | { readonly kind: "task"; readonly text: string; readonly on: boolean }
  /**
   * The person's line (`MateRowAskLine`) where the Mate has no words of its own yet: a draft, what
   * was asked — while its words are on their way, `pending` — or that nothing was.
   */
  | { readonly kind: "ask"; readonly pending: boolean }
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
function mateTaskLine(task: {
  readonly number?: number | undefined;
  readonly title: string;
}): string {
  return task.number === undefined ? task.title : `#${String(task.number)} ${task.title}`;
}

/** A task's state after its title, in the words every surface says it in (`taskStatus`). */
const statusWords = (status: TaskStatus): string => TASK_STATUS_WORDS[status].toLowerCase();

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
 * task ended — none where it never had one; at work, paused, or any other Mate, its own slot and
 * its last word's time.
 */
export function mateRowTime(input: {
  readonly view: Pick<MateRowView, "state" | "slot">;
  readonly at: string | undefined;
  readonly automated: MateAutomationLine | undefined;
}): { readonly slot: MateRowSlot; readonly at: string | undefined } {
  const { view, at, automated } = input;
  const { state, slot } = view;
  if (automated?.task !== null || state === "working" || slot.kind === "paused")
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
 * that it waits for review — or that its checks fail, which is its Mate's to fix — merged, or
 * closed. `null` where it has none.
 */
function pullRequestWords(
  pullRequest: MateTaskPullRequest | undefined,
  working: boolean,
): string | null {
  if (pullRequest === undefined) return null;
  const pr = pullRequestName(pullRequest);
  if (pullRequest.state === "merged") return `${pr} merged`;
  if (pullRequest.state === "closed") return `${pr} closed`;
  if (working) return `${pr} open`;
  return pullRequest.checks === "failing"
    ? `${pr} checks failing`
    : `${pr} ${statusWords("review")}`;
}

/** An automated Mate's input to `mateRowSecond` (`mateAutomation`). */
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
  /**
   * How many of its changes wait for review (`mateReviewCount`), where two or more do: each task
   * delivers to a change of its own. Absent: one at most.
   */
  readonly inReview?: number | undefined;
}

/**
 * "2 changes open": a Mate's open changes waiting at once — an automated Mate's, one per task
 * — where one says its title.
 */
export function changesInReview(count: number): string {
  return `${String(count)} changes open`;
}

/** The menu and the application overview say the same standing in the same words. */
export function mateLineWords(standing: MateLineStanding, person?: string): string {
  switch (standing.key) {
    case "failed":
      return "Did not pass on the Preview";
    case "rule-stopped":
      return "Automatic accept stopped";
    case "not-merged":
      return "Was not merged";
    case "rebuild-failed":
      return "Did not pass on the current main";
    case "ready":
      return standing.count === 1
        ? "Draft ready"
        : `${String(standing.count)} drafts ${standing.asks ? "for you" : "ready"}`;
    case "mergeable":
      return standing.count === 1
        ? "Ready to merge"
        : `${String(standing.count)} changes ready to merge`;
    case "conflict":
      return "Conflicts with main";
    case "blocked":
      return standing.asks ? "Needs you" : "Draft blocked";
    case "newer-work":
      return "New version ready";
    case "accepting":
      return "On its way to the Preview";
    case "merging":
      return "Merging";
    case "waits-for-person":
      return `Waits for ${person ?? "a merger"}`;
    case "waits-for-merge":
      return "Waits for a merger";
    case "waits-for-checks":
      return "Waits for GitHub’s checks";
    case "waits-for-github-review":
      return "Waits for a review on GitHub";
  }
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
    const inReview = automated.inReview ?? 0;
    const text =
      inReview > 1
        ? changesInReview(inReview)
        : automated.key === "missing"
          ? WAITING_FOR_A_KEY
          : automated.last === undefined
            ? NO_TASKS_YET
            : lastTaskLine(automated.last);
    return { kind: "task", text, on: false };
  }
  const working = state === "working";
  // A task its Mate finished says its pull request at rest, whatever the Mate does meanwhile.
  const pullRequest = pullRequestWords(task.pullRequest, working && task.done !== true);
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
  // Several of its changes wait for review, one per task: how many, at rest.
  const inReview = automated.inReview ?? 0;
  if (inReview > 1 && task.waiting !== true && !(working && task.done !== true))
    return { kind: "task", text: changesInReview(inReview), on: review };
  // HQ says its Mate finished it: its change waits for review, whatever the Mate does meanwhile.
  if (task.done === true && task.pullRequest === undefined)
    return { kind: "task", text: line(statusWords("review")), on: review };
  if (working && task.done !== true) {
    const words =
      options.saysWorking === true ? [statusWords("working"), pullRequest] : [pullRequest];
    const said = words.filter((word) => word !== null).join(" · ");
    return { kind: "task", text: line(said === "" ? null : said), on: true };
  }
  if (task.waiting === true) return { kind: "task", text: line(statusWords("waiting")), on: true };
  if (task.pullRequest === undefined)
    return { kind: "task", text: line(statusWords("review")), on: review };
  return {
    kind: "task",
    text: line(pullRequest),
    on: task.pullRequest.state === "open" && (review || task.pullRequest.checks === "failing"),
  };
}

/** Where an application's Mates are listed: how many tasks wait for one of them; none at 0. */
export function tasksWaitingWords(waiting: number): string | undefined {
  if (waiting <= 0) return undefined;
  return waiting === 1 ? "1 task waiting" : `${String(waiting)} tasks waiting`;
}

/**
 * Whether a Mate is automated, and the task it is on, as its HQ record says them
 * (`HqMate.automated`, `HqMate.task`): what `mateRowSecond` reads. Absent for an ordinary Mate.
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
  /** How many of its changes wait for review (`mateReviewCount`). */
  inReview?: number,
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
    ...(inReview === undefined || inReview < 2 ? {} : { inReview }),
  };
}

/**
 * A deletion stopped for someone else's Continue, in words: whom it waits for, as the member list
 * calls them, where known. The one wording of row and card.
 */
export function mateDeletionWaitingText(name: string | undefined): string {
  return `Deleting stopped: waiting for ${name ?? "the person who started it"}`;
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
      return deletion.yours
        ? { kind: "deleting", text: `Deleting stopped: ${deletion.why}` }
        : {
            kind: "deleting",
            text: mateDeletionWaitingText(undefined),
            waitsOn: deletion.continueBy,
          };
    case "failed":
      return {
        kind: "deletion-failed",
        text: `Deleting failed · ${operationFailureWords(deletion.failure)}`,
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
        kind: "moving",
        text: move.yours
          ? `Moving stopped: ${move.why}`
          : "Moving stopped: waiting for the person who moved it",
      };
    case "renamed-since":
      return { kind: "moved", text: `Moved. Renamed since in Platform, it keeps ${name}` };
    case "failed":
      return {
        kind: "move-failed",
        text: `Moved, but not renamed in Platform · ${operationFailureWords(move.failure)}`,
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
        text: `Restart failed · ${operationFailureWords(restart.failure)}`,
      };
  }
}

const MATE_CHANGE_WORDS = {
  mate_stop: { active: "Stopping", failed: "Stop failed" },
  mate_start: { active: "Starting", failed: "Start failed" },
  mate_rename: { active: "Renaming", failed: "Rename failed" },
} satisfies Record<MateProjectChange["kind"], { active: string; failed: string }>;

export function mateProjectChangeLine(change: MateProjectChange | undefined) {
  if (change === undefined) return undefined;
  const words = MATE_CHANGE_WORDS[change.kind];
  const standing = change.standing;
  switch (standing.kind) {
    case "going":
      return { kind: "mate-changing" as const, label: words.active, text: `${words.active}…` };
    case "waiting":
      return {
        kind: "mate-changing" as const,
        label: "Waiting",
        text: `${words.active} paused · ${standing.yours ? standing.why : "waiting for the person who started it"}`,
      };
    case "failed":
      return {
        kind: "mate-change-failed" as const,
        label: words.failed,
        text: `${words.failed} · ${operationFailureWords(standing.failure)}`,
      };
    default:
      return undefined;
  }
}

/**
 * What a Mate's row and card say of HQ's hand-over of it (`mateHandOverOf`), where they say
 * anything: handing over, waiting for a Continue — the reader's, an Owner's or Admin's, or an
 * Owner's alone — or why it failed.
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
          : handOver.ownerOnly === true
            ? "Handing over stopped: waiting for an organization owner"
            : "Handing over stopped: waiting for an organization owner or admin",
      };
    case "failed":
      return {
        kind: "handover-failed",
        text: `Hand-over failed · ${operationFailureWords(handOver.failure)}`,
      };
  }
}

/** What a Mate's row, card and projects-screen line say of its computer's stop and start. */
export const MATE_STOP_WORDS: Readonly<Record<MateStopStanding, string>> = {
  stopping: "Stopping…",
  stopped: "Stopped",
  starting: "Starting…",
};

/** What a Mate's row and card say of its computer's stop and start, where it says anything. */
export function mateStopLine(stop: MateStopStanding | undefined): MateRowSecond | undefined {
  return stop === undefined ? undefined : { kind: "stop", text: MATE_STOP_WORDS[stop] };
}

export function mateRowSecond(input: {
  readonly view: Pick<MateRowView, "state" | "reply" | "slot" | "coming">;
  readonly askLine: MateRowAskLine;
  /** How its deletion stands (`mateDeletionOf`); absent: nothing deletes it. */
  readonly deletion?: MateDeletion | undefined;
  /** How its project's move stands, with its project's name (`mateMoveLine`); absent: none. */
  readonly move?: { readonly standing: ProjectMove; readonly name: string } | undefined;
  /** How HQ's restart of it stands (`mateRestartOf`); absent: none. */
  readonly restart?: HqOperationStanding | undefined;
  readonly projectChange?: MateProjectChange | undefined;
  /** How HQ's hand-over of it stands (`mateHandOverOf`); absent: none. */
  readonly handOver?: MateHandOver | undefined;
  /** Its container is restarting (`mateRestartSaid`), whoever restarted it. */
  readonly restarting?: boolean | undefined;
  /** Where its computer stands in a stop and a start (`mateStopStanding`); absent: it runs. */
  readonly stop?: MateStopStanding | undefined;
  readonly outsideHq: boolean;
  /**
   * Its project holds no Mate container (`mateHasNoContainer`): nothing asked or said of it before
   * stands over that, on its menu row or its card.
   */
  readonly noContainer: boolean;
  /** The viewer's own Mate; `false` for a colleague's; `undefined` where nobody can say yet. */
  readonly mine: boolean | undefined;
  /** A colleague's Mate waits on its person: their first name. */
  readonly waitsOn: string | undefined;
  readonly startQuestion?: boolean;
  /** It asks something — a question, an approval, a plan — not only that its change waits. */
  readonly asks?: boolean;
  readonly change?: MateLineStanding | undefined;
  /**
   * An automated Mate, and the task HQ says it is on: at work, asking, stopped or at its limit it
   * reads as any Mate; where it says nothing of its own, and at rest, its line is the task's
   * (`mateAutomatedLine`) — never its brief's words, which nobody typed, nor a sign-in, which it
   * never takes. Absent: an ordinary Mate.
   */
  readonly automated?: MateAutomationLine | undefined;
}): MateRowSecond {
  const { view, askLine, change: standing, automated } = input;
  const change =
    standing !== undefined && "dotStanding" in standing ? standing.dotStanding : standing;
  // A row says an automated Mate at work works, its clock how long.
  const automatedRowLine = (line: MateAutomationLine, state: MateRowState) =>
    mateAutomatedLine(line, state, { saysWorking: true });
  if (view.coming !== undefined) return { kind: "coming" };
  const deletionLine = mateDeletionLine(input.deletion);
  if (deletionLine !== undefined) return deletionLine;
  const changeLine = mateProjectChangeLine(input.projectChange);
  if (changeLine !== undefined) return changeLine;
  // A project shows one HQ operation at a time: its hand-over, its restart or its move.
  const moveLine =
    mateHandOverLine(input.handOver) ??
    mateRestartLine(input.restart) ??
    mateMoveLine(input.move?.standing, input.move?.name ?? "");
  const moveEnded =
    moveLine?.kind === "moved" ||
    moveLine?.kind === "move-failed" ||
    moveLine?.kind === "restart-failed" ||
    moveLine?.kind === "handover-failed";
  if (moveLine !== undefined && !moveEnded) return moveLine;
  if (input.restarting === true) return { kind: "restarting", text: "Restarting…" };
  // Stopped, nothing it last said stands for it now: its computer's state is its line.
  const stopLine = mateStopLine(input.stop);
  if (stopLine !== undefined) return stopLine;
  // HQ keeps an ended move or restart on its project until the next start there: it is said only
  // at rest, where the Mate has nothing more urgent of its own.
  const restLine = moveEnded && view.state === "idle" ? moveLine : undefined;
  if (input.outsideHq) return { kind: "outside" };
  if (input.noContainer) return { kind: "no-container" };
  const reply = view.reply;
  const asked = automated === undefined && askLine !== undefined && askLine.kind !== "sign-in";
  const said = (tone: "muted" | "ink" | "failed" | undefined): MateRowSecond => {
    const line: MateRowSecond =
      reply === undefined
        ? asked
          ? { kind: "ask", pending: false }
          : { kind: "none" }
        : reply.kind === "pending" && asked
          ? { kind: "ask", pending: true }
          : reply.kind === "pending" && automated !== undefined
            ? { kind: "none" }
            : reply.kind === "live" && automated?.task != null && view.state === "working"
              ? // An automated Mate's step follows the task it is on: its row names the work.
                { kind: "reply", tone: undefined, task: mateTaskLine(automated.task) }
              : { kind: "reply", tone: reply.kind === "words" ? tone : undefined };
    return automated !== undefined && line.kind === "none"
      ? automatedRowLine(automated, view.state)
      : line;
  };
  const startQuestion = input.startQuestion === true && view.state !== "failed";
  const restingLine = (): MateRowSecond => {
    if (automated !== undefined)
      return automated.task === null && restLine !== undefined
        ? restLine
        : automatedRowLine(automated, view.state);
    if (change?.asks === true) return { kind: "change", standing: change, dotStanding: change };
    if (view.state === "needs") return said("ink");
    if (askLine?.kind === "sign-in") return { kind: "sign-in" };
    if (askLine?.kind === "draft") return { kind: "ask", pending: false };
    if (change !== undefined) return { kind: "change", standing: change, dotStanding: change };
    if (restLine !== undefined) return restLine;
    return said(view.state === "unread" ? "ink" : "muted");
  };
  const fallbackLine = (): MateRowSecond => {
    if (view.state === "working") return said(undefined);
    // A task waiting for a person's answer says so over its Mate's last words: the question is
    // asked where the task came from, and answered there.
    if (automated?.task?.waiting === true && view.state !== "failed" && view.state !== "paused")
      return automatedRowLine(automated, view.state);
    if (reply?.kind === "words" && reply.lastKnown === true && restLine === undefined)
      return said(reply.tone === "failed" ? "failed" : "muted");
    if (startQuestion) return said(input.mine === false ? "muted" : "ink");
    if (input.waitsOn !== undefined && view.state !== "failed") {
      return { kind: "waits-on", text: `Waits on ${input.waitsOn}` };
    }
    if (view.state === "needs" && input.asks === true) return said("ink");
    // A failed turn with nothing asked has no words; what its Mate waits for is the sign-in.
    if (view.state === "failed" && reply === undefined && askLine?.kind === "sign-in")
      return { kind: "sign-in" };
    if (view.state === "failed") {
      const own = reply?.kind === "words" && reply.tone === "failed" && input.mine !== false;
      return said(own ? "failed" : "muted");
    }
    if (view.state === "paused" && view.slot.kind === "paused") {
      return { kind: "paused", until: view.slot.until };
    }
    const second = restingLine();
    if (second.kind === "change") return second;
    // Keep the Draft's dot when a different line supplies the words.
    switch (change?.key) {
      case "failed":
      case "ready":
      case "blocked":
      case "newer-work":
      case "accepting":
        return { ...second, dotStanding: change };
      default:
        return second;
    }
  };
  const second = fallbackLine();
  const waiting = standing?.askedStanding ?? standing;
  const asksForChange = waiting?.asks === true;
  if (asksForChange && !startQuestion && second.kind !== "paused") {
    return {
      kind: "change",
      standing: waiting,
      dotStanding: second.dotStanding,
    };
  }
  return second;
}

/**
 * Whether a crew's need may take its Mate's line, in the menu's row and on its card alike:
 * where the Mate's own line is its words or its step, the person's ask, a move that ended, or
 * nothing — never over an error, a sign-in, a Mate coming up, going, moving, or outside HQ.
 */
export function crewMayTakeLine(second: MateRowSecond, view: MateRowView): boolean {
  if (second.kind === "ask" || second.kind === "none") return true;
  if (second.kind === "moved" || second.kind === "move-failed") return true;
  return second.kind === "reply" && second.tone !== "failed" && view.reply?.kind !== "held";
}

/** The shared verbs this menu carries, relabelled for a Mate's own menu. */
const SHARED_VERBS: Readonly<Record<string, string | null>> = {
  continue: null,
  "continue-restart": null,
  "end-restart": null,
  "continue-mate-change": null,
  "end-mate-change": null,
  "continue-move": null,
  "end-move": null,
  "continue-handover": null,
  "end-handover": null,
  start: null,
  stop: null,
  restart: null,
  assign: "Hand over…",
  access: null,
  move: "Move to project…",
  delete: null,
};

/** `useMateActions`' entries this menu offers, in its words; the rest are the projects screen's. */
export function sidebarMateVerbs(
  entries: ReadonlyArray<ZeropsMenuEntry>,
): ReadonlyArray<ZeropsMenuEntry> {
  return entries.flatMap((entry) => {
    if ("separator" in entry || !(entry.id in SHARED_VERBS)) return [];
    const label = SHARED_VERBS[entry.id];
    return [label === null || label === undefined ? entry : { ...entry, label }];
  });
}
