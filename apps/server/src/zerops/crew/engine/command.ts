/**
 * What enters the crew owner's actor, and what `decideCrew` makes of it.
 *
 * - **A person's press** (`zerops.crew.command`), judged at the door first: the actor asks
 *   admission for the logins {@link "./decide.home.ts".doorLogins} names and hands its answer in, so
 *   `decide` stays pure. A press that applies or saves the crew home carries the home as parsed.
 * - **A crewmate's tool** mid-turn (`crew_report`, `crew_review`, `crew_propose`, `crew_withdraw`,
 *   `crew_edit`, `crew_retry`, `crew_message`, `crew_finish`, `crew_show_on_dev`, `crew_take_landed`,
 *   `crew_memory`), under the
 *   run's principal; a refusal is an `isError` reply.
 * - **The engine**: a cursor's batch of an observed conversation's events, a redeploy the Mate's
 *   conversation showed, a usage gauge, a login's sign-in changing, a wake, an effect's settle,
 *   and boot.
 *
 * Every effect the crew asks for is replay-safe: its id doubles as the `Crew-Operation:` trailer a
 * handler adopts its own finished work by, and as the command id of a delivery, so the engine's
 * receipt dedupes a resend.
 *
 * @module crew/engine/command
 */
import { CommandId } from "@t3tools/contracts";
import type {
  BootId,
  ChatAttachment,
  ConversationId,
  CrewCard,
  CrewCommand,
  CrewRefusalAbout,
  CrewRefusalReason,
  CrewRunDraft,
  CrewTaskState,
  EffectId,
  EffectOutcome,
  KnownEngineEvent,
  Principal,
  RecordedCrewSeam,
  RotateSession,
  RunId,
  WakeId,
} from "@t3tools/contracts";
import type { CrewDefinition } from "@t3tools/shared/crewHome";
import type { HqTaskProgressState } from "@t3tools/shared/hqIntake";

import type { DevServerReading } from "../CrewRuntime.ts";
import type {
  MateCopyFollow,
  MateDraftChange,
  PlaceDraftAnswer,
  TreeHandBackAnswer,
} from "../crewDraft.ts";
import type {
  CrewEditInput,
  CrewMessageInput,
  CrewProposedTask,
  CrewReportInput,
  CrewReviewInput,
} from "../crewSeams.ts";
import type { CrewEventDraft } from "./events.ts";
import type { CrewTiming, UsageWindow } from "./state.ts";

/** A writer's service as Apply reads it. */
export interface HostRead {
  readonly crewPorts: ReadonlyArray<number>;
  readonly integration: { readonly branch: string | null; readonly head: string } | null;
}

/** A builder's dev service's tree, as a start in no Draft judges where it lands (`landsVerdict`). */
export interface LandTree {
  /** The branch it has checked out; `null`: none, its head detached. */
  readonly branch: string | null;
  /** It holds nothing the origin's main lacks, so the start moves it to main (`treeStart`). */
  readonly settled: boolean;
}

/**
 * The revision of a task a person edits from: its state and attempts as their board showed them
 * (`CrewTask.state`, `CrewTask.attempts`). An edit is refused once the task moved since.
 */
export interface TaskSeen {
  readonly state: CrewTaskState;
  readonly attempts: number;
}

/** The door's answer for the logins a press reaches: admission's words when it refused one. */
interface DoorAnswer {
  /** Pool writers being removed whose recorded copy no longer exists. */
  readonly endedCopies?: ReadonlyArray<string>;
  readonly refusal: string | null;
}

export type CrewToolCall =
  | {
      readonly tool: "report";
      readonly input: CrewReportInput;
      /** The pictures it names, read and kept as they were then. */
      readonly shown?: ReadonlyArray<ChatAttachment>;
    }
  | { readonly tool: "review"; readonly input: CrewReviewInput }
  | {
      readonly tool: "propose";
      readonly plan: ReadonlyArray<CrewProposedTask>;
      /** The pictures each piece names, in the plan's order, read and kept as they were then. */
      readonly shown?: ReadonlyArray<ReadonlyArray<ChatAttachment>>;
    }
  | { readonly tool: "withdraw"; readonly tasks: ReadonlyArray<number> }
  | { readonly tool: "edit"; readonly input: CrewEditInput }
  /** The lead's *Try again* on a piece, or with `afresh` its *Start afresh*. */
  | { readonly tool: "retry"; readonly piece: number; readonly afresh: boolean }
  | {
      readonly tool: "message";
      readonly input: CrewMessageInput;
      /** The pictures it names, read and kept as they were then. */
      readonly shown?: ReadonlyArray<ChatAttachment>;
    }
  /** `summary`: the lead's words of how the brief is met, or why nothing was needed. */
  | { readonly tool: "finish"; readonly summary: string }
  | { readonly tool: "show-on-dev"; readonly reason: string | null }
  | { readonly tool: "take-landed" }
  /** A call of the crewmate's the gate refused (`CrewRefusal`). */
  | { readonly tool: "refused"; readonly name: string; readonly said: string }
  | { readonly tool: "memory"; readonly op: unknown };

/** A host's branch and immutable head checked against that host's landing receipts. */
export interface CrewPieceHead {
  readonly draft: CrewRunDraft;
  readonly commits: ReadonlyArray<string>;
}

interface FinishRead {
  readonly runId: string | null;
  readonly integrations: ReadonlyArray<CrewPieceHead>;
}

/**
 * For a start in a Draft and a finish: this Mate's changes as HQ answered at the press, `null`
 * while HQ does not answer.
 */
export type MateChangesRead = ReadonlyArray<MateDraftChange> | null;

/** A conversation's record as a new crew finds it: its last event, and the Mate's run under way in it. */
export interface CrewRecordHead {
  readonly conversationId: ConversationId;
  readonly upTo: number;
  readonly mateRun: RunId | null;
}

export type CrewInput =
  | {
      readonly _tag: "ReturnCopy";
      readonly caller: ConversationId;
      readonly run: string;
      readonly handle: string;
      readonly ref: string;
    }
  | {
      readonly _tag: "Press";
      readonly press: CrewCommand;
      /** The page's own name for it (`CrewPressId`); none for the Mate's, or an older page's. */
      readonly pressId?: string;
      readonly door: DoorAnswer;
      /** The crew home as parsed now, for `apply`, `briefSave` and `jobSave`. */
      readonly home?: CrewDefinition;
      /** For `taskEdit`: the task as the person's board showed it when they edited. */
      readonly seen?: TaskSeen;
      /**
       * For `apply` and `start`: each writer's service as read now: the crew ports its
       * `zerops.yaml` declares that no other crew of the Mate holds there, and your tree's branch
       * and head there.
       */
      readonly hosts?: Readonly<Record<string, HostRead>>;
      readonly finishRead?: FinishRead;
      readonly changes?: MateChangesRead;
      /**
       * For a start in no Draft: each builder's dev service's tree as read now; a service that
       * could not be read is left out.
       */
      readonly trees?: Readonly<Record<string, LandTree>>;
      /** For a start, a new crew's first run too: another of the Mate's crews works, so it waits. */
      readonly otherAtWork?: true;
      /**
       * For `message`: the Mate's main conversation as read now, which opens a builder's Draft. For
       * `answer`: the Mate's conversation that answers, whose own words it is; none for a person's.
       */
      readonly mate?: ConversationId;
      /** For the Mate's own `tell` and `answer`: the pictures its words go with, read and kept. */
      readonly shown?: ReadonlyArray<ChatAttachment>;
    }
  | {
      readonly _tag: "Tool";
      readonly handle: string;
      readonly runId: RunId | null;
      readonly call: CrewToolCall;
      readonly finishRead?: FinishRead;
      readonly changes?: MateChangesRead;
    }
  /**
   * A range of an observed conversation's record, `from` (at most the crew's cursor + 1) to
   * `upTo`, and the events in it the crew reads (`crewReads`), in order.
   */
  | {
      readonly _tag: "Observed";
      readonly conversationId: ConversationId;
      readonly from: number;
      readonly upTo: number;
      readonly events: ReadonlyArray<KnownEngineEvent>;
    }
  /** The records the Mate held as this crew was made, each followed from where it stood then. */
  | { readonly _tag: "FollowFrom"; readonly records: ReadonlyArray<CrewRecordHead> }
  /**
   * A login's plan's usage windows still open, fullest first, from its instance's snapshot
   * (`planUsage.ts`): a gauge, never an outcome. None: the login reports no usage now.
   */
  | {
      readonly _tag: "Gauge";
      readonly login: string;
      readonly windows: ReadonlyArray<UsageWindow>;
    }
  /** These logins' sign-in or signer changed: a start admission refused may go now. */
  | { readonly _tag: "LoginsChanged"; readonly logins: ReadonlyArray<string> }
  | { readonly _tag: "WakeFired"; readonly wakeId: WakeId }
  | {
      readonly _tag: "EffectSettled";
      readonly effectId: EffectId;
      readonly outcome: EffectOutcome;
    }
  | { readonly _tag: "Recovered"; readonly bootId: BootId }
  /**
   * What the Mate read of landed tasks' landing commits on the copy's origin: whether each one's
   * patch is on one of its branches (`CrewReads.shipped`), and on which (`on`) where it is.
   */
  | {
      readonly _tag: "ShippedRead";
      readonly read: ReadonlyArray<{
        readonly taskId: string;
        readonly commit: string;
        readonly shipped: boolean;
        readonly on?: string;
      }>;
    }
  /** Zerops pushed a process of the project, or its socket (re)connected: frozen hosts read again. */
  | { readonly _tag: "ProcessesMoved" }
  /**
   * A pool of the Mate's may have a free copy: one was given back, or the Mate's lease list moved
   * (`ZeropsCli.roomMayBeMade`). Each writer waiting for a copy asks for it again.
   */
  | { readonly _tag: "RoomMade" }
  /**
   * A copy the crew couldn't read (`copyUnreadRowId`) reads again, or can't be read for another
   * reason than its row says (`copyLook`): it is swept now.
   */
  | { readonly _tag: "CopyReads"; readonly handle: string }
  /**
   * None of the Mate's other crews works any more: this crew's start up next goes now, with what
   * the Mate read for it as a start's press reads it.
   */
  | {
      readonly _tag: "YourTurn";
      readonly changes?: MateChangesRead;
      readonly trees?: Readonly<Record<string, LandTree>>;
      /** Each writer's service as read now: the crew ports left to this crew there. */
      readonly hosts?: Readonly<Record<string, HostRead>>;
    }
  /** HQ stopped this giving of a Board task, or put it back on the Board: the crew lets go of it. */
  | { readonly _tag: "BoardTaskStopped"; readonly task: string; readonly take?: number }
  /** The wiring's timing for the crew (tests shorten it). */
  | { readonly _tag: "Configure"; readonly timing: CrewTiming };

export interface CrewEnvelope {
  readonly commandId: CommandId;
  /** Who acts: the person pressing, a crewmate's run principal, or the engine. */
  readonly principal: Principal;
  readonly input: CrewInput;
}

/* ------------------------------------------------------------ effects */

type CrewEffectClass = "replay-safe";

/**
 * The effects the crew asks for and the lane each queues in: a crewmate's copy (`git/<h>`), its
 * check and app (`check/<h>`), its conversation (`deliver/<h>`), a dev service (`host/<host>`), the
 * Mate's own copies of the run's Draft (`host/draft`), a Board task HQ is told of (`hq/<task>`).
 * Lanes run side by side; each is FIFO.
 */
/**
 * Why a piece stopped when its code changed outside the crew, as its card tells the person: the
 * refs that moved go to the log, never to them.
 */
export const CHANGED_OUTSIDE_WORDS = {
  copy: "its copy of the code was changed outside the crew",
  /**
   * The copy no longer holds what the crew last saved there, so it is not taken as it stands:
   * *Start afresh* puts the copy aside as it stands and starts the piece again.
   */
  rewritten:
    "its copy of the code was changed outside the crew and no longer holds what the crew last saved there; Start afresh puts the copy aside and starts the piece again",
  target: "the code it goes into was changed outside the crew at the same time",
} as const;

export const CREW_EFFECT_KINDS = {
  "crew.deliver": "deliver",
  "crew.tree.start": "git",
  "crew.tree.handBack": "git",
  "crew.draft.copy": "host",
  "crew.copy.acquire": "git",
  "crew.copy.release": "git",
  "crew.lane.create": "git",
  "crew.lane.reset": "git",
  "crew.lane.keep": "git",
  "crew.lane.remove": "git",
  "crew.checkpoint": "git",
  "crew.mergeIn": "git",
  "crew.check": "check",
  "crew.land": "git",
  "crew.claim.read": "host",
  "crew.app.run": "check",
  "crew.app.stop": "check",
  "crew.app.probe": "check",
  "crew.deploy.poll": "host",
  "crew.recover": "host",
  "crew.sweep": "git",
  "crew.host.freeze": "host",
  "crew.taskProgress": "hq",
} as const;
export type CrewEffectKind = keyof typeof CREW_EFFECT_KINDS;

export interface CrewEffectDraft {
  readonly effectId: EffectId;
  readonly kind: CrewEffectKind;
  /** `git/<handle>`, `check/<handle>`, `deliver/<handle>`, `host/<host>` or `hq/<task>`. */
  readonly lane: string;
  readonly class: CrewEffectClass;
  readonly runId: null;
  readonly payload: CrewEffectPayload;
}

/** A question of the crew's in the words of a turn already going: what is drawn, and what else the agent hears. */
export interface CrewAskInto {
  readonly text: string;
  readonly context: string;
}

/** What a delivery tells a conversation, as the engine's internal API takes it. */
export type DeliverCommand =
  | {
      readonly _tag: "Send";
      /** The words the agent gets. */
      readonly text: string;
      /** The typed card the record draws in their place; absent for a person's own message. */
      readonly card: CrewCard | null;
      /** The run's principal: the person, or `crew{startedBy}`. */
      readonly principal: Principal;
      /** Pictures, by reference: a person's, the Mate's or a report's, kept before the crew is told. */
      readonly attachments?: ReadonlyArray<ChatAttachment>;
      /**
       * A person's message that took words the crew keeps along: what they wrote, alone. An engine
       * that gives a message back gives its author this; the crew says the rest again itself.
       */
      readonly own?: { readonly text: string; readonly attachments: ReadonlyArray<ChatAttachment> };
      /**
       * The crewmate's running run this joins (V1 steers a message into a running turn). A run
       * that no longer takes it refuses it, and the crew sends it again (`steerRefused`).
       */
      readonly steer?: RunId;
      /**
       * The number of the run's Draft a crew's card tells the Mate about: the turn that takes it
       * works on that Draft, which the delivery names in the Mate's application.
       */
      readonly about?: number;
      /**
       * A question a crewmate waits on its Mate with: the words that join the turn the Mate is at,
       * where it takes them (`askJoins`). Otherwise the card starts a turn of its own.
       */
      readonly into?: CrewAskInto;
    }
  /** `dropped`: its work was dropped, so what its agent had not read is its author's, not kept. */
  | { readonly _tag: "Stop"; readonly runId: RunId | null; readonly dropped?: true }
  | (RotateSession & {
      /** The packet's makings: the crewmate and its open task, composed by the handler. */
      readonly packet: { readonly handle: string; readonly taskId: string | null };
    })
  /** The crewmate's agent: its login (instance), model and effort; the handler resolves the driver. */
  | {
      readonly _tag: "AssignAgent";
      readonly instanceId: string;
      readonly model: string | null;
      readonly effort: string | null;
      readonly profile: { readonly kind: "crewmate"; readonly id: string; readonly name: string };
    }
  | { readonly _tag: "Archive" }
  /** The queue of the conversation that set the crew up waits while it starts (`held`), then goes on. */
  | { readonly _tag: "Hold"; readonly held: boolean }
  /**
   * A `crew.seam` marker on the crewmate's record: a landing, a close, a save. `words` are the
   * line's own when the decider has them (a save's); otherwise the wiring words the seam.
   */
  | { readonly _tag: "Seam"; readonly seam: RecordedCrewSeam; readonly words?: string };

/**
 * What an update that drains does with a delivery (`EffectHandler.underUpdate`). A new turn the
 * crew sends on its own (no steer into a running turn) waits it out: the crew goes on between
 * turns, and the update comes in the gap. A report to the Mate (no crewmate's `handle`) waits it
 * out also while the Mate itself works. A person's message goes, and lets go of the crew's turn
 * the update held before it for the same crewmate; its turn holds the update as any person's work
 * does. Anything else goes in its lane's order.
 */
export const deliveryUnderUpdate = (
  command: DeliverCommand,
  handle: string | null,
): "waits" | "report" | "lets-go" | undefined =>
  command._tag !== "Send"
    ? undefined
    : command.principal.kind === "person"
      ? "lets-go"
      : command.steer === undefined
        ? handle === null
          ? "report"
          : "waits"
        : undefined;

/**
 * What a report to the Mate says of the Mate's update it met: written before the update landed,
 * or held for one that has not landed. `null`: neither, and it says nothing.
 */
export const reportAfterUpdate = (report: {
  readonly writtenAt: number;
  readonly landedAt: number | undefined;
  readonly outlasted: boolean;
}): string | null =>
  report.landedAt !== undefined && report.writtenAt < report.landedAt
    ? "The Mate's update landed after this was written: the Mate restarted and runs its new version."
    : report.outlasted
      ? "This waited for the Mate's update, which has not landed yet: it needs a moment when nothing runs. Do what this asks, start nothing long beside it, and end your turn."
      : null;

/** What a crewmate's copy runs its setup, check and app with: its crew port and `env:`. */
export interface LaneEnvironment {
  readonly crewPort: number | null;
  readonly env: Readonly<Record<string, string>>;
}

/** A task as its refs name it: the engine writes its kept attempts and its landing anchor. */
export interface TaskRefs {
  /** The task's `Crew-Assignment:` key ({@link taskAssignment}). */
  readonly assignment: string;
  /** The crew run it was created in; `null` outside any. */
  readonly run: string | null;
  readonly attempt: number;
}

export type CrewEffectPayload =
  | {
      readonly kind: "crew.deliver";
      readonly conversationId: ConversationId;
      readonly handle: string | null;
      readonly command: DeliverCommand;
      /** Who the command acts for: the delivery's principal (a `Send`'s own, the presser, the engine). */
      readonly principal: Principal;
    }
  /**
   * A builder's tree brought to the code its run works on, before any task is sent there: its
   * Draft's, and again as the run goes where builders' pool trees share the Draft; or main's.
   */
  | {
      readonly kind: "crew.tree.start";
      readonly handle: string;
      readonly host: string;
      /** A leased copy's own tree; otherwise the Mate's checkout, which only `treeStart` switches. */
      readonly pool: boolean;
      readonly branch: string;
      /** `null`: the branch's head as its fetch brings it (main's, for a run on main). */
      readonly head: string | null;
      /** The last run's landings there, when it worked in the same Draft; none as the run goes. */
      readonly landed: ReadonlyArray<string>;
    }
  /**
   * A finishing run's verified head, or a landing in a Draft pool trees share, handed to its
   * Draft's branch.
   */
  | {
      readonly kind: "crew.tree.handBack";
      readonly handle: string;
      readonly host: string;
      readonly branch: string;
      readonly head: string;
      /**
       * A Draft that moved under it is followed once, its tree taking in the Draft's new head over
       * the run's landings there the Draft lacks (`landed`, the handed head's among them).
       */
      readonly follow?: { readonly landed: ReadonlyArray<string> };
    }
  /**
   * The Mate's own copies of a run's Draft (its leases of the Draft's branch) brought to a head the
   * crew handed the Draft, each dev server there restarted, so the Draft's address shows it.
   */
  | {
      readonly kind: "crew.draft.copy";
      readonly branch: string;
      readonly head: string;
    }
  /**
   * A pool writer's own copy: its lease, acquired as its crew starts to work, then its mount read
   * and its service's crew ports and tree. zcp reuses the pool's lease on the same branch, so a
   * re-run holds the same copy.
   */
  | {
      readonly kind: "crew.copy.acquire";
      readonly handle: string;
      readonly pool: string;
    }
  /**
   * A pool writer's copy given back once nothing needs it, as removal gives it back but never
   * discarding: a copy with work not landed, or work zcp holds nowhere else, stays held.
   */
  | {
      readonly kind: "crew.copy.release";
      readonly handle: string;
      readonly host: string;
      readonly lease?: { readonly id: string };
      /** A copy whose lease id was never recorded: its lease goes by the seat's branch. */
      readonly pool?: string;
    }
  | ({
      readonly kind: "crew.lane.create";
      readonly handle: string;
      readonly host: string;
      readonly setup: string | null;
    } & LaneEnvironment)
  | {
      readonly kind: "crew.lane.reset";
      readonly handle: string;
      readonly taskId: string;
      readonly attempt: number;
      /** The branch the copy starts from (`baseOf`); `null`: your tree as it stands. */
      readonly base?: string | null;
    }
  | ({
      readonly kind: "crew.lane.keep";
      readonly laneAssignments: ReadonlyArray<string>;
      readonly handle: string;
      readonly taskId: string;
      readonly attempt: number;
      /** *Start afresh* on a piece its copy's outside change stopped: the copy is kept as it stands. */
      readonly adopt?: true;
    } & Omit<TaskRefs, "attempt">)
  | {
      readonly kind: "crew.lane.remove";
      readonly handle: string;
      readonly discardUnlanded: boolean;
      /**
       * The files its person let go by name; `null`: told they couldn't be read, so none that a later read names.
       * Absent: nobody was asked, so a copy holding any stays.
       */
      readonly letGo?: ReadonlyArray<string> | null;
      /**
       * How many commits not landed a *Drop* named: a copy holding more stays, and one git can't count;
       * `null`: told they couldn't be counted. Absent: `discardUnlanded` alone decides.
       */
      readonly letGoCommits?: number | null;
      readonly lease?: { readonly id: string };
      readonly host?: string;
      /** A pool writer whose lease id was never recorded: its lease goes by the seat's branch. */
      readonly pool?: string;
    }
  | {
      readonly kind: "crew.checkpoint";
      readonly handle: string;
      readonly taskId: string;
      readonly attempt: number;
      /** `land-now`: the WIP commit a *Land now* lands from. */
      readonly purpose: "turn-end" | "land-now";
      readonly assignment: string;
      /** The turn's number within the attempt, for the WIP commit's subject; 0 for *Land now*. */
      readonly turn: number;
      /** The task passed its check: its copy is the tree that lands, never committed on. */
      readonly checked: boolean;
      /** Every started task: the refs the engine wrote, never blamed on the turn. */
      readonly refTasks: ReadonlyArray<TaskRefs>;
    }
  | {
      readonly kind: "crew.mergeIn";
      readonly handle: string;
      readonly taskId: string;
      readonly attempt: number;
      /** The branch the copy takes in (`baseOf`); `null`: your tree as it stands. */
      readonly base?: string | null;
    }
  | ({
      readonly kind: "crew.check";
      readonly handle: string;
      readonly taskId: string;
      readonly attempt: number;
      readonly command: string;
      /** Run the setup first: the merge changed the lockfile. */
      readonly setup: string | null;
      readonly host: string;
      /** The tree the check is for, as the merge left it: a copy at another tip is not checked. */
      readonly tip: string | null;
    } & LaneEnvironment)
  | {
      readonly kind: "crew.land";
      readonly handle: string;
      readonly taskId: string;
      readonly attempt: number;
      readonly title: string;
      readonly checkedTip: string | null;
      readonly assignment: string;
      /**
       * A null base lands on the checked-out branch. If the base is absent or gone, recovery
       * checks every local branch except the builders' copies.
       */
      readonly base?: string | null;
    }
  | {
      readonly kind: "crew.claim.read";
      readonly host: string;
      readonly handle: string;
      readonly requestId?: string;
      readonly purpose: "grant" | "after-start" | "after-release";
    }
  | ({
      readonly kind: "crew.app.run";
      readonly handle: string;
      readonly host: string;
      readonly command: string;
    } & LaneEnvironment)
  | {
      readonly kind: "crew.app.stop";
      readonly handle: string;
      readonly host: string;
      /** Its crew port: what listens there from its copy is stopped too. */
      readonly port: number | null;
    }
  | {
      readonly kind: "crew.app.probe";
      readonly handle: string;
      readonly host: string;
      /** Its crew port: what listens there from its copy is read. */
      readonly port: number | null;
    }
  | { readonly kind: "crew.deploy.poll"; readonly host: string }
  | {
      readonly kind: "crew.recover";
      readonly host: string;
      readonly handles: ReadonlyArray<string>;
      /** Each writer's copy on the host, as its setup runs again where the copy comes back. */
      readonly specs: ReadonlyArray<
        { readonly handle: string; readonly setup: string | null } & LaneEnvironment
      >;
      /** Every landing from the host's copies, which must still be there, on its base or your tree. */
      readonly landings: ReadonlyArray<{
        readonly assignment: string;
        readonly title: string;
        readonly base?: string | null;
      }>;
    }
  | {
      readonly kind: "crew.sweep";
      readonly handle: string;
      readonly host: string;
      /** Its open task passed its check: the copy's edits are never committed. */
      readonly checked: boolean;
    }
  /** A redeploy began: the host's copies freeze until it ends, so no write lands under it. */
  | { readonly kind: "crew.host.freeze"; readonly host: string }
  /** HQ told of the run's progress on the Board task it is for (`tellTaskProgress`). */
  | {
      readonly kind: "crew.taskProgress";
      readonly afterExhaustion?: true;
      readonly taskId: string;
      readonly seq: number;
      readonly state: HqTaskProgressState;
      readonly done: number;
      readonly total: number;
      /** On the run's first word: the conversation its card stands in, where its task started. */
      readonly startedIn?: string;
      /** The take number the run was begun with. */
      readonly take?: number;
    };

export type TaskProgressPayload = Extract<
  CrewEffectPayload,
  { readonly kind: "crew.taskProgress" }
>;

/* ------------------------------------------------------------ settled values */

/** Lane stats a git effect read after it ran, carried on its `ok` value. */
export interface LaneStatsValue {
  readonly ahead: number;
  readonly insertions: number;
  readonly deletions: number;
  readonly dirty: boolean;
}

/**
 * A pool writer's copy given back (its removal, or nothing needing it): `removed`, gone with its
 * lease; `lease-ended`, its lease was already lost; `unlanded-commits`, its copy holds work not
 * landed, so it stays.
 */
type CopyGivenBackValue =
  | { readonly _tag: "removed" | "lease-ended" }
  /** What stays: its commits not landed (`null`: git can't count them), and the files only it holds, where they were read. */
  | {
      readonly _tag: "unlanded-commits";
      readonly commits?: number | null;
      readonly files?: ReadonlyArray<string>;
    }
  /**
   * The copy, or its lease, stays: `copyStands` unless this side removed the copy; `unsaved`, the
   * work it holds that nothing else does, when that is why; `reason`, for diagnosis only.
   */
  | {
      readonly _tag: "lease-kept";
      readonly reason: string;
      readonly copyStands?: boolean;
      readonly unsaved?: {
        readonly files: number;
        readonly names?: ReadonlyArray<string>;
        readonly commits: number | null;
      };
    };

/**
 * The `ok` values `decideCrew` reads, per effect kind. A handler that could not reach a verdict
 * settles `failed`; one whose verdict is a refusal settles `ok` with the verdict's tag.
 */
export interface CrewEffectValues {
  readonly "crew.deliver": { readonly runId?: RunId };
  readonly "crew.tree.start": PlaceDraftAnswer;
  readonly "crew.tree.handBack": TreeHandBackAnswer;
  /** Each of the Mate's copies of the Draft's branch; none when the Mate holds no lease of it. */
  readonly "crew.draft.copy": { readonly copies: ReadonlyArray<MateCopyFollow> };
  readonly "crew.copy.acquire":
    | {
        readonly _tag: "acquired";
        readonly host: string;
        readonly leaseId: string;
        /** The leased container's private hostname. */
        readonly container: string;
        readonly read: HostRead;
      }
    /** `detail`, why in the person's words; `reason`, a failure's own words, for diagnosis only. */
    | { readonly _tag: "failed"; readonly detail: string; readonly reason?: string }
    /** The pool has no free copy: `detail`, who has its copies and what frees one, in zcp's words. */
    | { readonly _tag: "full"; readonly detail: string };
  readonly "crew.lane.create":
    | { readonly _tag: "ready" }
    | {
        readonly _tag: "failed";
        readonly detail: string;
        /** The copy stands, but its setup did not pass: its command and why (`setupCause`). */
        readonly setup?: { readonly command: string; readonly cause: string };
      };
  readonly "crew.lane.reset":
    | { readonly _tag: "ready"; readonly resetTo: string | null; readonly stats?: LaneStatsValue }
    /**
     * `rewritten`: the copy no longer holds what the crew last saved there; `moved`: it moved again
     * while its start read it.
     */
    | { readonly _tag: "frozen" | "lane-missing" | "moved" | "rewritten" };
  readonly "crew.lane.keep":
    | { readonly _tag: "kept" }
    /** `detail`, why in the person's words; `reason`, a failure's own words, for diagnosis only. */
    | { readonly _tag: "failed"; readonly detail: string; readonly reason?: string };
  readonly "crew.lane.remove": CopyGivenBackValue;
  readonly "crew.copy.release": CopyGivenBackValue;
  readonly "crew.checkpoint":
    /** `tip`: the copy's commit after the save; absent for a checked copy, which is never committed on. */
    | {
        readonly _tag: "committed" | "unchanged";
        readonly tip?: string;
        readonly stats?: LaneStatsValue;
      }
    | { readonly _tag: "lane-missing" | "frozen" }
    /** An open merge still carries conflict markers in `paths`; nothing was committed. */
    | { readonly _tag: "rework"; readonly paths: ReadonlyArray<string> }
    | { readonly _tag: "edited-after-check"; readonly stats?: LaneStatsValue }
    /**
     * A guard stopped the WIP commit, or a ref moved outside the engine: the task stops, its
     * copy read as it was left (dirty with what the guard held back).
     */
    | { readonly _tag: "park"; readonly detail: string; readonly stats?: LaneStatsValue };
  readonly "crew.mergeIn":
    | {
        readonly _tag: "merged" | "current";
        readonly head: string;
        /** The copy's tip after the merge: the tree its check is for. */
        readonly tip?: string;
        /** The copy's own commit a merge was made onto. */
        readonly onto?: string | null;
        readonly lockfileChanged?: boolean;
        readonly stats?: LaneStatsValue;
      }
    | { readonly _tag: "conflict"; readonly head: string; readonly paths: ReadonlyArray<string> }
    | { readonly _tag: "unrelated" | "frozen" | "lane-missing" | "uncommitted" | "unknown-tip" };
  readonly "crew.check":
    | { readonly _tag: "passed"; readonly tail: string }
    | { readonly _tag: "failed"; readonly tail: string }
    /** What the command printed before its timeout or a signal stopped it. */
    | { readonly _tag: "timed-out"; readonly tail: string }
    /** `oom`: the container ran out of memory, and the kernel killed it. */
    | {
        readonly _tag: "killed";
        readonly signal: number;
        readonly oom?: true;
        readonly tail: string;
      }
    /** Node's heap ran out; `heap` is the limit the check gave it and the service's RAM it follows. */
    | {
        readonly _tag: "out-of-heap";
        readonly heap: { readonly limitMb: number; readonly serviceGb: number } | null;
        readonly tail: string;
      }
    | { readonly _tag: "lane-missing" | "setup-failed" }
    /** The copy is no longer the tree the check was asked for: nothing was checked. */
    | { readonly _tag: "moved" };
  readonly "crew.land":
    | {
        readonly _tag: "landed" | "already-landed";
        readonly commit: string;
        readonly stats?: LaneStatsValue;
      }
    | {
        readonly _tag:
          | "nothing"
          | "head-moved"
          | "not-fast-forward"
          | "index-lock"
          | "missing-object"
          | "disk-full"
          | "uncommitted"
          | "unchecked"
          | "frozen"
          | "lane-missing"
          | "unknown-tip";
      }
    | { readonly _tag: "dirty-tree" | "untracked-in-way"; readonly paths: ReadonlyArray<string> }
    | { readonly _tag: "park"; readonly detail: string };
  readonly "crew.claim.read": DevServerReading & {
    /** Where the claimant's copy runs the dev server, in the repository. */
    readonly workDir: string;
  };
  readonly "crew.app.run": { readonly state: "running" | "stopped"; readonly failure?: string };
  readonly "crew.app.stop": { readonly state: "running" | "stopped" };
  readonly "crew.app.probe": { readonly state: "running" | "stopped" };
  readonly "crew.deploy.poll": { readonly phase: "running" | "ended" | "unreadable" };
  readonly "crew.recover": {
    readonly lost: ReadonlyArray<string>;
    /** What the recovery found gone, in the crew's words: a landing, a branch, saved work. */
    readonly losses?: ReadonlyArray<string>;
    /** Copies that came back without what their setup installs. */
    readonly setupsFailed?: ReadonlyArray<{
      readonly handle: string;
      readonly command: string;
      readonly cause: string;
    }>;
  };
  readonly "crew.host.freeze": unknown;
  /** HQ's answer, a refusal included: the crew reads nothing of it. */
  readonly "crew.taskProgress": unknown;
  readonly "crew.sweep": {
    readonly swept: boolean;
    readonly stats?: LaneStatsValue;
    /** The copy as the sweep found it: its saved work, edits on a checked copy, or gone. */
    readonly copy?:
      | {
          readonly _tag: "committed";
          readonly commit: string;
          readonly paths: ReadonlyArray<string>;
        }
      | { readonly _tag: "held" | "missing" | "clean" | "merging" | "parked" | "frozen" }
      /** What it holds is not known: its service is not mounted, or git can't read the copy. */
      | { readonly _tag: "unread"; readonly cause: "unmounted" | "git" };
  };
}

/* ------------------------------------------------------------ decisions */

/** A tool's answer to the agent: a refusal is an error the agent reads, never a rejection. */
export interface ToolReply {
  readonly text: string;
  readonly isError: boolean;
}

export interface CrewStep {
  readonly events: ReadonlyArray<CrewEventDraft>;
  readonly effects: ReadonlyArray<CrewEffectDraft>;
  readonly result: {
    readonly _tag: "Accepted";
    readonly seq: number;
    readonly reply?: ToolReply;
    /** Tasks the press created, in order. */
    readonly taskIds?: ReadonlyArray<string>;
  };
}

export interface CrewRejection {
  readonly reason: CrewRefusalReason;
  readonly detail: string | null;
  readonly about?: CrewRefusalAbout;
}

export type CrewDecision =
  | { readonly _tag: "Accept"; readonly step: CrewStep }
  | { readonly _tag: "Reject"; readonly rejection: CrewRejection };

/* ------------------------------------------------------------ tasks in git */

/**
 * A task's key in git: its landing's `Crew-Assignment:` trailer, its attempt refs and its WIP
 * commits' subjects. The number alone repeats once a crew's state starts over, and a landing found
 * by an older task's key would read as this one's, so its creation time goes with it.
 */
export const taskAssignment = (task: { readonly id: string; readonly createdAt: number }): string =>
  `${task.id}-${task.createdAt.toString(36)}`;

/* ------------------------------------------------------------ deliveries */

const DELIVERY_PREFIX = "crew-deliver:";

/** One delivery's command id: the same for every attempt of one effect, so its receipt dedupes. */
export const deliveryCommandId = (effect: EffectId): CommandId =>
  CommandId.make(`${DELIVERY_PREFIX}${effect}`);

/** The delivery a conversation's command came from, by its command id; none for another's. */
export const deliveryOfCommand = (commandId: string): EffectId | undefined =>
  commandId.startsWith(DELIVERY_PREFIX)
    ? (commandId.slice(DELIVERY_PREFIX.length) as EffectId)
    : undefined;
