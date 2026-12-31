/**
 * A Mate's face and line, derived once for every surface that draws them — its menu row and its
 * group's, the cluster of faces on a folded group, the jump box, the rail and its Overview card:
 * from its row (`mateRow`: is it up, does what it waits for wait on the reader) and this tab's
 * facts of it — what it does (`mateActivityAtom`), a Stop pressed here (`useStopPress`), its
 * drafts and the clock. Its hooks (`mateFaceLine.ts`) read those inputs; this module is the rule.
 */
import type { MateRowFacts, MateStopStanding } from "@t3tools/client-runtime/data/projections/mate";
import {
  mateDot,
  matePoseOf,
  type MateLife,
  type MateLineStanding,
  type MatePoseFacts,
} from "@t3tools/client-runtime/zerops";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import type {
  HqOperationStanding,
  MateComing,
  MateDeletion,
  MateHandOver,
  ProjectMove,
  ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";

import { withStopPress, type StopPress } from "~/zerops/conversationStop.logic";
import type { CrewRowSaid } from "./crew/SidebarCrewMinis.logic";
import type { MateAwayWord } from "~/zerops/mateMoments.logic";

import {
  mateOffWords,
  mateAutomatedTitle,
  mateAutomation,
  mateDeletionLine,
  mateHandOverLine,
  mateLifeRowView,
  mateMoveLine,
  type mateProjectChangeLine,
  mateRestartLine,
  mateRowLife,
  mateRowReading,
  mateStopLine,
  mateTaskLine,
  type MateAutomationLine,
  type MateRowAskLine,
  type MateRowOff,
  type MateRowSecond,
  type MateRowView,
} from "./SidebarMateRow.logic";

/** The listing's row of a Mate, as far as its face reads it: its project's life and its task. */
export type MateFaceCandidate = Pick<ZeropsCandidate, "group" | "project">;

/** What a Mate's face is read from. */
export interface MateFaceInputs {
  /**
   * Its row (`mateRow`): up, on its way off Zerops, and whether what it waits for waits on the
   * reader.
   */
  readonly row: Pick<MateRowFacts, "up" | "deleting" | "actsForViewer">;
  /** What it does, as this tab reads it (`mateActivityAtom`). */
  readonly activity: ZeropsAgentActivity | undefined;
  /** A Stop pressed in this tab on its conversation: stopping at once, before its row says so. */
  readonly stopPress: StopPress | null;
  readonly candidate: MateFaceCandidate;
  /** The clock: whether it is still arriving (`matePoseOf`). */
  readonly nowMs: number;
  readonly coming: MateComing | undefined;
  /** Its own change waits on the reader's review. */
  readonly reviewWaits: boolean;
  readonly name?: string | undefined;
  /** Since when it has been away, for its grace (`mateRowReading`); the row's alone. */
  readonly away?:
    | {
        readonly offlineSince: string | undefined;
        readonly nowMs: number;
      }
    | undefined;
  /** Its update is restarting it, as its link says (`mateUpdating`). */
  readonly updating?: boolean | undefined;
  /** Its crews, as the menu reads them (`CrewRowFacts`); absent: it has none, or none is read. */
  readonly crew?: MateCrewsGlance | undefined;
}

/**
 * What a Mate's crews add to its face and its clock (`CrewRowFacts`): something of them asks the
 * reader, which only the reader's own Mate's do; and since when one of them works.
 */
export interface MateCrewsGlance {
  readonly asks: boolean;
  readonly works: string | undefined;
}

export interface MateFaceView {
  /** Its face and its words, in its life (`mateLifeRowView`). */
  readonly view: MateRowView;
  /** Its state is read, not a stand-in until it is: only then does it greet a change. */
  readonly known: boolean;
  readonly life: MateLife;
  readonly pose: MatePoseFacts;
}

/** What a surface asks of one Mate among many: its face (`useMateFaceViews`). */
export interface MateFaceAsk {
  readonly candidate: MateFaceCandidate;
  /** What it does, as this tab reads it (`mateActivityAtom`), as the surface holds it. */
  readonly activity: ZeropsAgentActivity | undefined;
  readonly coming: MateComing | undefined;
  /** Its own change waits on the reader's review. */
  readonly reviewWaits: boolean;
  /** Its crews, as the surface reads them (`CrewRowFacts`). */
  readonly crew?: MateCrewsGlance | undefined;
}

/**
 * A Mate's face and clock with its crews: what needs the reader, then what works, then as its own
 * conversation has it. Read only once its own state is (`known`), so a row never wears its crews'
 * answer first and its own a moment later, and only while it is up.
 *
 * | its own conversation | its crews          | face             | right of the name       |
 * | -------------------- | ------------------ | ---------------- | ----------------------- |
 * | asks the reader      | anything           | needs (its own)  | its own                 |
 * | works                | one asks           | needs            | its run's clock         |
 * | works                | one works or none  | working (its own)| its run's clock         |
 * | anything else        | one asks           | needs            | the crew's clock, else its own |
 * | anything else        | one works          | working          | the crew's clock        |
 * | paused at its limit  | one works          | working          | when it picks up        |
 * | anything             | none, or unread    | its own          | its own                 |
 */
export function mateWithCrews(
  view: MateRowView,
  crew: MateCrewsGlance | undefined,
  known: boolean,
  life: MateLife,
): MateRowView {
  if (crew === undefined || !known || life !== "up") return view;
  const own = view.state === "working";
  const face =
    view.face === "needs" || crew.asks
      ? "needs"
      : !own && crew.works !== undefined
        ? "working"
        : view.face;
  const slot =
    own || crew.works === undefined || view.slot.kind === "paused"
      ? view.slot
      : { kind: "clock" as const, since: crew.works };
  return face === view.face && slot === view.slot ? view : { ...view, face, slot };
}

/**
 * What a Mate is at, as its project's row picks its lead (`leadReading`): its own run, else a crew
 * of it at work since its pulse says, the rule its row's clock keeps (`mateWithCrews`).
 */
export function mateRunOf<
  A extends { readonly kind: ThreadStatusKind; readonly runSince?: string },
>(
  activity: A | undefined,
  crew: MateCrewsGlance | undefined,
): A | { readonly kind: "working"; readonly runSince: string } | undefined {
  if (activity?.kind === "working" || crew?.works === undefined) return activity;
  return { kind: "working", runSince: crew.works };
}

/** The face a Mate wears and the words its row reads of what it does. */
export function mateFaceView(facts: MateFaceInputs): MateFaceView {
  const { candidate, activity } = facts;
  const life = mateRowLife(facts.row.deleting, facts.coming);
  const pose = matePoseOf(candidate, facts.nowMs, life);
  const read = mateRowReading({
    name: facts.name,
    connected: facts.row.up,
    offlineSince: facts.away?.offlineSince,
    nowMs: facts.away?.nowMs,
    activity: withStopPress(activity, facts.stopPress),
    reviewWaits: facts.reviewWaits,
    mine: facts.row.actsForViewer,
    pose,
    updating: facts.updating,
    free: mateAutomation(candidate.project.hq?.mate)?.task === null,
  });
  const known = activity !== undefined && activity.remembered !== true;
  return {
    view: mateWithCrews(mateLifeRowView(read, life, facts.coming), facts.crew, known, life),
    known,
    life,
    pose,
  };
}

/**
 * Its selected change while HQ moves it on its own (its step's busy tone: checking, merging,
 * releasing): "#3 checking", in its card's own word, so the row and the card say one thing.
 */
export function mateMotionLine(change: MateLineStanding | undefined): MateRowSecond | undefined {
  if (change?.number === undefined || change.tone !== "busy" || change.word === "")
    return undefined;
  const name = change.word.startsWith("GitHub");
  const word = name ? change.word : change.word.charAt(0).toLowerCase() + change.word.slice(1);
  return { kind: "motion", text: `#${String(change.number)} ${word}` };
}

/** A Mate's line while it is away (`mateAwaySaid`): its update in place, or a restart. */
const MATE_AWAY_LINE = {
  restarting: { kind: "restarting", text: "Restarting…" },
  updating: { kind: "updating", text: "Updating…" },
} as const satisfies Record<MateAwayWord, MateRowSecond>;

/**
 * The one line under a Mate's name (`MateRowSecond`'s table): what the row and the card say of it,
 * ranked, its last message where nothing ranks over it.
 */
export function mateLineOf(input: {
  readonly view: Pick<MateRowView, "state" | "reply" | "slot" | "coming">;
  readonly askLine: MateRowAskLine;
  /** How its deletion stands (`mateDeletionOf`); absent: nothing deletes it. */
  readonly deletion?: MateDeletion | undefined;
  /** How its project's move stands, with its project's name (`mateMoveLine`); absent: none. */
  readonly move?: { readonly standing: ProjectMove; readonly name: string } | undefined;
  /** How HQ's restart of it stands (`mateRestartOf`); absent: none. */
  readonly restart?: HqOperationStanding | undefined;
  /** What HQ's stop, start or rename of it says (`mateProjectChangeLine`); absent: nothing. */
  readonly projectChange?: ReturnType<typeof mateProjectChangeLine>;
  /** How HQ's hand-over of it stands (`mateHandOverOf`); absent: none. */
  readonly handOver?: MateHandOver | undefined;
  /** Its container is away (`mateAwaySaid`): restarting, whoever restarted it, or updating. */
  readonly away?: MateAwayWord | undefined;
  /** Where its computer stands in a stop and a start (`mateRow.stop`); absent: it runs. */
  readonly stop?: MateStopStanding | undefined;
  /** Who stopped it (`mateRow.stoppedBy`); absent: nobody is named. */
  readonly stoppedBy?: MateRowFacts["stoppedBy"];
  /** Zerops refused its key (`HqProjectPeople.keyRefused`): it connects again once Zerops takes it or handed over. */
  readonly keyRefused?: boolean | undefined;
  /** HQ has not heard it for longer than a restart takes. */
  readonly notAnswering?: boolean | undefined;
  readonly outsideHq: boolean;
  /**
   * It has no computer (`mateRow.noContainer`, HQ's `no_container`, else `mateHasNoContainer`): no
   * restart, stop or absence of the computer that was, nor anything it said before, stands over
   * that on its menu row or its card.
   */
  readonly noContainer: boolean;
  /** The viewer's own Mate; `false` for a colleague's; `undefined` where nobody can say yet. */
  readonly mine: boolean | undefined;
  readonly startQuestion?: boolean;
  /** Another organization has its project now (`mateRow.elsewhereSince`). */
  readonly movedAway?: boolean;
  /** It asks something — a question, an approval, a plan — not only that its change waits. */
  readonly asks?: boolean;
  /**
   * The Work HQ selected for it (`currentWorkLine`): said on this line only at rest while HQ moves
   * it on (`mateMotionLine`); where it is broken
   * or asks the reader (`mateDot`), it marks the row's dot and names it in its accessible name.
   */
  readonly change?: MateLineStanding | undefined;
  /**
   * An automated Mate, and the task HQ says it is on: at work, asking, stopped or at its limit it
   * reads as any Mate; where it says nothing of its own, and at rest, its line is the task's
   * (`mateAutomatedTitle`) — never its brief's words, which nobody typed, nor a sign-in, which it
   * never takes. Absent: an ordinary Mate.
   */
  readonly automated?: MateAutomationLine | undefined;
  /**
   * Its crewmates' newest finished message (`CrewDigest.said`), once its own conversations are read:
   * it takes the line from the Mate's own words where it is newer (`mateLastMessage`).
   */
  readonly crewSaid?: CrewRowSaid | undefined;
  /** When the Mate itself last did something, wall ms (`mateRow.ownMoment`): its own words' time. */
  readonly ownAt?: number | undefined;
}): MateRowSecond {
  const { view, change, automated } = input;
  if (view.coming !== undefined) return { kind: "coming" };
  const deletionLine = mateDeletionLine(input.deletion);
  if (deletionLine !== undefined) return deletionLine;
  if (input.projectChange !== undefined) return input.projectChange;
  if (input.movedAway === true) return { kind: "moved-away" };
  // No computer: no restart, stop or absence of the one that was stands over that.
  if (input.noContainer) return { kind: "no-container" };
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
  // Its link stays closed until a hand-over gives it a new key, so that is said, or why the last
  // hand-over did not.
  if (input.keyRefused === true && input.stop === undefined)
    return moveLine?.kind === "handover-failed" ? moveLine : { kind: "zerops-key-refused" };
  // A stop closes its link like a restart does, and HQ reads that as restarting for a minute: where
  // its computer is said to stop, stand or start, that word is the true one.
  if (input.away !== undefined && input.stop === undefined) return MATE_AWAY_LINE[input.away];
  // Its computer stopping or starting is on its way; one that is off is not (`offLine`).
  const stopLine = input.stop === "stopped" ? undefined : mateStopLine(input.stop);
  if (stopLine !== undefined) return stopLine;
  if (input.outsideHq) return { kind: "outside" };
  const off = mateOff(input);
  // HQ keeps an ended move or restart on its project until the next start there: it is said only
  // at rest, where the Mate has nothing more urgent of its own.
  const restLine = moveEnded && view.state === "idle" ? moveLine : undefined;
  const said = {
    ...input,
    // Off, it takes no sign-in now.
    askLine: off !== undefined && input.askLine?.kind === "sign-in" ? undefined : input.askLine,
    restLine,
  };
  const line = offLine(
    off,
    automated === undefined
      ? mateLastMessage({ ...said, motion: mateMotionLine(change) })
      : mateAutomatedSecond({ ...said, automated }),
  );
  // Its Work never takes this line: where it is broken or asks the reader, the row's dot says so
  // (`mateDot`), and its accessible name (`mateRowDotLabel`).
  return change === undefined || mateDot(change, false) === undefined || line.kind === "paused"
    ? line
    : { ...line, dotStanding: change };
}

/**
 * The line of a Mate that is off: still its last message, since the row's end says it is off, and a
 * state in a message's place reads as one ("Stopped", two days ago). Its state's word stands only
 * where no message is known.
 */
function offLine(off: MateRowOff | undefined, line: MateRowSecond): MateRowSecond {
  if (off === undefined) return line;
  return line.kind === "none" || line.kind === "paused"
    ? { kind: "stop", text: mateOffWords(off), off }
    : { ...line, off };
}

/** Whether a Mate is off, and that in the words its card and its page say it in. */
function mateOff({
  stop,
  stoppedBy,
  notAnswering,
}: Pick<Parameters<typeof mateLineOf>[0], "stop" | "stoppedBy" | "notAnswering">):
  | MateRowOff
  | undefined {
  const stopped = stop === "stopped" ? mateStopLine(stop) : undefined;
  if (stopped?.kind === "stop")
    return {
      kind: "stopped",
      said: stopped.text,
      ...(stoppedBy === undefined ? {} : { stoppedBy }),
    };
  return notAnswering === true ? { kind: "not-answering", said: "Not answering" } : undefined;
}

/**
 * An ordinary Mate's line, as a messenger's list previews a chat: its main conversation's last
 * message — the Mate's own words plain, the person's led by whose they are (`mateAsker`), an unsent
 * draft led by the unsent mark — unless it cannot answer at all, when the line says that: its sign-in, or
 * its usage limit. Never its Work, a step, a status or a cue to the reader: the face, the dot and
 * Needs you say those. Its turn over and its helpers or jobs running on, it says what runs: its last
 * message is read, and nothing else on the menu names that work (R10: twelve minutes of a helper's work under
 * the person's own ask). A Stop in force is said the same way, or its press reads as nothing done.
 */
function mateLastMessage(input: {
  readonly view: Pick<MateRowView, "state" | "reply" | "slot">;
  readonly askLine: MateRowAskLine;
  readonly mine: boolean | undefined;
  readonly startQuestion?: boolean | undefined;
  readonly asks?: boolean | undefined;
  readonly restLine: MateRowSecond | undefined;
  readonly motion?: MateRowSecond | undefined;
  readonly crewSaid?: CrewRowSaid | undefined;
  readonly ownAt?: number | undefined;
}): MateRowSecond {
  const { view, askLine } = input;
  const reply = view.reply;
  if (askLine?.kind === "sign-in") return { kind: "sign-in" };
  if (view.state === "paused" && view.slot.kind === "paused")
    return { kind: "paused", until: view.slot.until };
  // An unsent draft leads the line, but never over the question it waits on or its error.
  if (askLine?.kind === "draft" && view.state !== "needs" && view.state !== "failed")
    return { kind: "ask" };
  if (input.restLine !== undefined) return input.restLine;
  // What this browser just sent is the last word, never the reply it answers.
  if (askLine?.kind === "ask" && askLine.sent === true) return { kind: "ask" };
  // At rest, its own change on its way (checked, merged, released): that motion, never a sentence
  // it said before the press, which reads as if nothing happened (Karel 12-20, #1400).
  if (input.motion !== undefined && (view.state === "idle" || view.state === "unread"))
    return input.motion;
  if (reply?.kind === "words") {
    const crew = crewSaysLast(input);
    if (crew !== undefined) return crew;
    const asksReader =
      input.mine !== false &&
      ((view.state === "needs" && input.asks === true) ||
        (input.startQuestion === true && view.state !== "failed"));
    const tone =
      reply.lastKnown === true || view.state === "failed"
        ? reply.tone === "failed" && input.mine !== false
          ? "failed"
          : "muted"
        : asksReader || view.state === "unread"
          ? "ink"
          : "muted";
    return { kind: "reply", tone };
  }
  if (reply?.kind === "held") return { kind: "reply", tone: undefined };
  if (reply?.kind === "live" && reply.runsOn === true) return { kind: "reply", tone: undefined };
  // The person wrote last, its answer still to come: their words.
  if (askLine !== undefined) return { kind: "ask" };
  // A new Mate setting up says so in the person's words: nobody asked it anything.
  return reply?.kind === "live" ? { kind: "reply", tone: undefined } : { kind: "none" };
}

/**
 * Its crewmates' newest words over the Mate's own, as one conversation of several people previews
 * its last message: only over the Mate's own finished words at rest, and only where they are newer
 * (its own win a tie). What asks the reader, a run that broke off, words last known of a Mate that
 * does not answer, a run of its own on, and every line that outranks its words keep their place.
 *
 * | its own line                         | the crew's words      | the line          |
 * | ------------------------------------ | --------------------- | ----------------- |
 * | its words, at rest or unread         | newer                 | the crew's, by whose |
 * | its words, at rest or unread         | as old, older or none | its own           |
 * | its words asking, failed, last known | anything              | its own           |
 * | at work                              | anything              | its own           |
 */
function crewSaysLast(input: {
  readonly view: Pick<MateRowView, "state" | "reply">;
  readonly crewSaid?: CrewRowSaid | undefined;
  readonly ownAt?: number | undefined;
}): MateRowSecond | undefined {
  const { view, crewSaid } = input;
  if (crewSaid === undefined || view.reply?.kind !== "words" || view.reply.lastKnown === true)
    return undefined;
  if (view.state !== "idle" && view.state !== "unread") return undefined;
  const at = Date.parse(crewSaid.at);
  if (!(at > (input.ownAt ?? Number.NEGATIVE_INFINITY))) return undefined;
  return { kind: "crew", name: crewSaid.name, words: crewSaid.words, at: crewSaid.at };
}

/**
 * An automated Mate's line: its last message as any Mate's (`mateLastMessage`), its sign-in aside,
 * which it never takes; where it has none, its task's title (`mateAutomatedTitle`); at work, its
 * step after that title.
 */
function mateAutomatedSecond(input: {
  readonly view: Pick<MateRowView, "state" | "reply" | "slot">;
  readonly askLine: MateRowAskLine;
  readonly mine: boolean | undefined;
  readonly startQuestion?: boolean | undefined;
  readonly asks?: boolean | undefined;
  readonly automated: MateAutomationLine;
  readonly restLine: MateRowSecond | undefined;
}): MateRowSecond {
  const { view, automated } = input;
  const reply = view.reply;
  if (view.state === "working") {
    if (reply === undefined || reply.kind === "pending") return mateAutomatedTitle(automated);
    // An automated Mate's step follows the task it is on: its row names the work.
    if (reply.kind === "live" && automated.task !== null)
      return { kind: "reply", tone: undefined, task: mateTaskLine(automated.task) };
  }
  const said = mateLastMessage({
    ...input,
    askLine: input.askLine?.kind === "sign-in" ? undefined : input.askLine,
    restLine: automated.task === null ? input.restLine : undefined,
  });
  return said.kind === "none" ? mateAutomatedTitle(automated) : said;
}

/**
 * What an asked Mate is on while its answer is awaited, as its menu row says it: its computer
 * stopped or on its way first, then its usage limit, then its work; "Idle" where the row has no
 * word for nothing going on. Undefined while the Mate is not read.
 */
export function askedMateWord(
  activity: Pick<ZeropsAgentActivity, "status" | "usageLimited" | "pausedUntil"> | undefined,
  stopWord: string | undefined,
  until: (iso: string) => string,
): string | undefined {
  if (stopWord !== undefined) return stopWord;
  if (activity === undefined) return undefined;
  if (activity.pausedUntil !== undefined) return `Paused until ${until(activity.pausedUntil)}`;
  if (activity.usageLimited === true) return "Paused";
  return activity.status?.label ?? "Idle";
}
