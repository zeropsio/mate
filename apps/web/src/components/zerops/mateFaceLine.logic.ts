/**
 * A Mate's face and line, derived once for every surface that draws them — its menu row and its
 * group's, the cluster of faces on a folded group, the jump box, the rail and its Overview card:
 * from its row (`mateRow`: is it up, does what it waits for wait on the reader) and this tab's
 * facts of it — what it does (`mateActivityAtom`), a Stop pressed here (`useStopPress`), its
 * drafts and the clock. Its hooks (`mateFaceLine.ts`) read those inputs; this module is the rule.
 */
import type { mateStandingOf } from "@t3tools/client-runtime/data";
import type { MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import {
  mateDot,
  matePoseOf,
  type MateLife,
  type MateLineStanding,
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
import { mateFaceOf } from "@t3tools/client-runtime/data";

import { withStopPress, type StopPress } from "~/zerops/conversationStop.logic";
import type { CrewRowSaid } from "./crew/SidebarCrewMinis.logic";

import {
  mateOffWords,
  mateAutomatedLine,
  mateAutomatedTitle,
  mateAutomation,
  mateDeletionLine,
  mateHandOverLine,
  mateLifeRowView,
  mateMoveLine,
  type mateProjectChangeLine,
  mateRestartLine,
  mateRowLife,
  mateRowView,
  type MateRowState,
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

type MenuStanding = Pick<NonNullable<ReturnType<typeof mateStandingOf>>, "word" | "label" | "line">;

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
  readonly standing: MenuStanding | undefined;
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
  readonly free: boolean;
  readonly word: MenuStanding["word"] | undefined;
  /** Its face and its words, in its life (`mateLifeRowView`). */
  readonly view: MateRowView;
  /** Its state is read, not a stand-in until it is: only then does it greet a change. */
  readonly known: boolean;
  readonly label: string | undefined;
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

/** The run whose clock the row shows, including a crew working on its own. */
export function mateRunOf(view: MateRowView) {
  if (view.slot.kind === "clock") return { kind: "working" as const, runSince: view.slot.since };
  return view.state === "working" ? { kind: "working" as const } : undefined;
}

export function standingFace(word: MenuStanding["word"] | undefined, up: boolean) {
  switch (word) {
    case "needs_you":
      return "needs";
    case "working":
      return "working";
    case "starting":
    case "restarting":
    case "being_made":
    case "updating":
      return "waking";
    case "free":
    case "waits_on":
    case "work_stopped":
    case "signed_out":
    case "signing_in":
      return "idle";
    case "unknown":
    case undefined:
      return up ? "idle" : "sleep";
    default:
      return "sleep";
  }
}

export function mateFaceView(facts: MateFaceInputs): MateFaceView {
  const { candidate, standing } = facts;
  const word = standing?.word;
  const activity = withStopPress(facts.activity, facts.stopPress);
  const coming =
    standing && (word === "being_made" || word === "making_stopped")
      ? (facts.coming ?? {
          kind: "coming" as const,
          line: standing.line ?? standing.label,
          birth: { attention: word === "making_stopped" },
        })
      : standing === undefined
        ? facts.coming
        : undefined;
  const life = mateRowLife(word === "being_deleted" || facts.row.deleting, coming);
  const pose = matePoseOf(candidate, facts.nowMs, life);
  const rest = activity?.unread ? "unread" : "idle";
  const read = (state: MateRowState | undefined, face: MateRowView["face"]) =>
    mateRowView(activity, face, facts.name, state);
  const face = standingFace(word, facts.row.up);
  const own = (): MateRowView => {
    switch (word) {
      case "needs_you":
        return read("needs", face);
      case "waits_on":
        return read("needs", face);
      case "working":
        return read("working", face);
      case "paused":
        return read("paused", face);
      case "work_stopped": {
        const failed = read("failed", face);
        if (!standing?.line || activity?.standUp) return failed;
        return {
          ...failed,
          reply: {
            kind: "words",
            text: standing.line,
            tone: activity?.errorLine ? "failed" : "muted",
          },
        };
      }
      case "free":
      case undefined: {
        const at = mateFaceOf({
          connected: standing !== undefined || facts.row.up,
          activity:
            standing === undefined
              ? activity
              : {
                  face: activity?.face === "done" ? "done" : "idle",
                },
          reviewWaits: facts.reviewWaits,
          mine: facts.row.actsForViewer,
          pose,
          free: mateAutomation(candidate.project.hq?.mate)?.task === null,
        });
        // The dot and the clock read the state, so a waiting review and other work are in both.
        const state = at === "needs" || at === "working" ? at : rest;
        return read(standing ? state : undefined, at);
      }
      default:
        return read(rest, face);
    }
  };
  const known =
    standing === undefined
      ? activity !== undefined && activity.remembered !== true
      : word !== "unknown";
  const base = mateLifeRowView(own(), life, coming);
  const dot =
    word === "waits_on"
      ? undefined
      : word === "computer_failed" || word === "key_refused"
        ? "failed"
        : word === "needs_update"
          ? "attention"
          : base.dot;
  const crew =
    word === "free" ||
    word === "working" ||
    word === "paused" ||
    word === "needs_you" ||
    word === "waits_on" ||
    word === undefined
      ? facts.crew
      : undefined;
  const view = mateWithCrews({ ...base, dot }, crew, known, life);
  return {
    view,
    // A review that waits on the reader and a crew at work are in the face.
    free: word === "free" && (view.face === "idle" || view.face === "done"),
    word,
    known,
    label:
      word === "free" || word === "unknown"
        ? undefined
        : word === "paused"
          ? "Paused"
          : standing?.label,
  };
}

/**
 * Its selected change while HQ moves it on its own (its step's busy tone: checking, merging,
 * releasing): "#3 checking", in its card's own word, so the row and the card say one thing.
 */
export function mateMotionLine(change: MateLineStanding | undefined): MateRowSecond | undefined {
  if (
    change?.number === undefined ||
    !(change.display?.moving ?? change.tone === "busy") ||
    change.word === ""
  )
    return undefined;
  const name = change.display !== undefined || change.word.startsWith("GitHub");
  const word = name ? change.word : change.word.charAt(0).toLowerCase() + change.word.slice(1);
  return { kind: "motion", text: `#${String(change.number)} ${word}` };
}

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
  readonly renaming?: boolean | undefined;
  /** That change is a start that failed: why the Mate is still stopped. */
  readonly startFailed?: boolean | undefined;
  readonly projectChange?: ReturnType<typeof mateProjectChangeLine>;
  /** How HQ's hand-over of it stands (`mateHandOverOf`); absent: none. */
  readonly handOver?: MateHandOver | undefined;
  readonly standing?: MenuStanding | undefined;
  readonly stoppedBy?: MateRowFacts["stoppedBy"];
  readonly keyWithoutProject?: true | undefined;
  readonly outsideHq: boolean;
  /** In no application, so no card nor settings say why HQ's last operation on it failed. */
  readonly inNoApp?: boolean;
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
   * Its row stands where its project's tasks are (the project's Automation): its line is its task
   * and how that stands (`mateAutomatedLine`), not its own words.
   */
  readonly saysTask?: boolean | undefined;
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
  const { standing, stoppedBy } = input;
  if (
    standing?.word === "being_deleted" ||
    input.deletion?.kind === "deleting" ||
    input.deletion?.kind === "waiting"
  )
    return mateDeletionLine(
      input.deletion?.kind === "waiting" ? input.deletion : { kind: "deleting" },
    )!;
  if (standing?.word === "moved_away") return { kind: "moved-away" };
  if (standing) {
    const { word } = standing;
    if (word === "no_computer")
      return { kind: "no-container", text: standing.line ?? standing.label };
    if (word === "handing_over")
      return (
        (input.handOver?.kind === "waiting" ? mateHandOverLine(input.handOver) : undefined) ?? {
          kind: "handing-over",
          text: standing.label,
        }
      );
    if (word === "restarting")
      return (
        (input.restart?.kind === "waiting" ? mateRestartLine(input.restart) : undefined) ?? {
          kind: "restarting",
          text: standing.label,
        }
      );
    if (word === "starting" || word === "stopping")
      return input.projectChange?.kind === "mate-changing"
        ? input.projectChange
        : mateStopLine(word)!;
    if (word === "updating") return { kind: "updating", text: standing.label };
    if (word === "key_refused")
      return { kind: "zerops-key-refused", keyWithoutProject: input.keyWithoutProject };
  }
  if (input.projectChange?.kind === "mate-changing" && input.renaming) return input.projectChange;
  const move = mateMoveLine(input.move?.standing, input.move?.name ?? "");
  if (move?.kind === "moving" || move?.kind === "move-stopped") return move;
  if (input.outsideHq) return { kind: "outside" };
  if (input.inNoApp) {
    // Only a failed deletion outlasts what the Mate does now: the rest is said at rest.
    const rests = view.state === "idle" && standing?.word !== "stopped";
    const failed = [
      mateDeletionLine(input.deletion),
      ...(rests
        ? [
            mateRestartLine(input.restart),
            input.projectChange,
            mateHandOverLine(input.handOver),
            move,
          ]
        : []),
    ].find((line) => line?.kind.endsWith("-failed"));
    if (failed) return failed;
  }
  if (standing?.word === "stopped" && input.startFailed && input.projectChange)
    return input.projectChange;
  const off: MateRowOff | undefined =
    standing?.word === "stopped"
      ? { kind: "stopped", said: standing.label, ...(stoppedBy === undefined ? {} : { stoppedBy }) }
      : standing?.word === "computer_failed"
        ? { kind: "computer-failed", said: standing.label }
        : standing?.word === "not_answering"
          ? { kind: "not-answering", said: standing.label }
          : standing?.word === "needs_update"
            ? { kind: "needs-update", said: standing.label }
            : undefined;
  const said = {
    ...input,
    askLine:
      off !== undefined && off.kind !== "needs-update" && input.askLine?.kind === "nothing-asked"
        ? undefined
        : input.askLine,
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
  return off.kind !== "needs-update" && (line.kind === "none" || line.kind === "paused")
    ? { kind: "stop", text: mateOffWords(off), off }
    : { ...line, off };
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
  readonly saysTask?: boolean | undefined;
}): MateRowSecond {
  const { view, automated } = input;
  if (input.saysTask === true)
    return mateAutomatedLine(automated, view.state, { saysWorking: true });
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
  });
  return said.kind === "none" ? mateAutomatedTitle(automated) : said;
}

export function askedMateWord(standing: MenuStanding | undefined) {
  if (!standing || standing.word === "unknown") return undefined;
  return standing.word === "free" ? "Idle" : standing.label;
}
