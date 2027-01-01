/**
 * The link between a Mate server and its HQ (SPEC §3.4): one outbound WebSocket the Mate server
 * keeps open to HQ, opened with its Mate credential. JSON, one message per frame, each side
 * validating what it reads with these schemas.
 *
 * - **Up**, the Mate's overview for every surface that draws a Mate it has not opened: its main
 *   chat as the shell fields a menu row reads, a digest of its other chats, its logins and its
 *   crew. The whole overview first in a server run, then only the sections that changed, at most
 *   one frame per {@link MATE_OVERVIEW_EVERY_MS}. Bounded: texts to {@link MATE_LINK_TEXT_MAX}
 *   characters, titles to {@link MATE_TITLE_MAX}, a frame to {@link MATE_LINK_FRAME_MAX} bytes.
 * - **Up**, in the overview of a Mate whose conversation runs on the engine, the engine's own rows
 *   (`conversations`, `ConversationRow` in `@t3tools/contracts`) beside the main chat's shell
 *   fields, and the protocol they speak (`identity.engine`). Both keys are optional: a V1 Mate sends
 *   neither, and an HQ from before them drops both and still takes the frame — a key a struct does
 *   not know is passed by.
 * - **Up**, beside the overview, what only HQ's operator reads (`operator`, {@link MateOperator}):
 *   the update line, zcp's stand-up state and failed services, and open connections by role with
 *   the Mate's refusals by code; one value, whole at each version.
 * - **Up deliveries**, each told again on each link until HQ's `delivery-ack` names its
 *   `delivery`: a sign-in (`signed-in`), and an attempt at one that ended (`sign-in-ended`).
 * - **Up**, beside the overview, the Mate's attention (`attention`, `MateAttention` in
 *   `@t3tools/contracts`): one value with its own revision, whole again at each new revision.
 * - **Up values** (`summary` the overview, `operator`, `health`, `attention`, `inventory`, `runs`
 *   what runs for the application as zcp composed it): each frame carries
 *   a `version` the Mate raises within its server run (`run`, in the hello); HQ's `acked` names, per
 *   kind, the version it holds of this run, and a new link sends only what HQ does not hold.
 * - **Down values** (`owner`, `chief`, `provider-keys`, `observe-credential`): the latest of each
 *   kind with its `version`; the hello's `acked` names the version the Mate holds
 *   of each, and HQ sends only another one.
 * - **Down deliveries**: an automated task's `task`, `task-message` and `task-stop` carry `delivery`,
 *   which the Mate answers `delivery-ack` once it worked the frame; a `task-stop` once the crews let
 *   go of the task, with its `task-stop-ack`. A Preview build (`build`), a merge (`merged`), a
 *   change leaving `open` (`change-ended`), a change's previews stopping (`preview-closed`) and a
 *   person opening a change's asleep previews (`wake`) are answered once zcp's state file names
 *   them.
 * - **Down**, the Mate's own state in HQ: its record, who asked for its stand-up,
 *   and its changes with their outcome (`hqChanges.ts`).
 *
 * HQ pings every 20 s and the Mate answers; either side reconnects or closes on silence. A frame
 * whose type this build does not know is passed by (`readLinkUp`), so a newer side never closes an
 * older one's link.
 *
 * @module mateLink
 */
import {
  ConversationId,
  ZeropsUserId,
  ConversationRow,
  CrewAttention,
  CrewId,
  CrewProgress,
  CrewPulse,
  CrewSaid,
  MateInterruption,
  CrewHandle,
  CrewTask,
  DesignOpStep,
  ExecErrorReason,
  ExecRunInput,
  ExecRunResult,
  ExecutionEnvironmentDescriptor,
  ExecutionEnvironmentUpdate,
  IsoDateTime,
  MateAttention,
  PositiveInt,
  MateHealth,
  MateMessage,
  MateMessageEnd,
  MateMessageNotAdmittedReason,
  MateMessagePicture,
  MatePersona,
  MateTask,
  MateTaskBrief,
  MateTaskLimits,
  MateTaskMessage,
  MateTaskReport,
  OrchestrationLatestTurn,
  OrchestrationSessionStatus,
  ProviderInteractionMode,
  TakeNumber,
  ThreadId,
  ThreadMessagePreviewRole,
  TrimmedNonEmptyString,
  ZeropsAgentId,
  ZeropsLoginState,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { UsageLinkUp, UsageLinkDown } from "./agentUsage.ts";
import { HqRun, MateChanges, RepoName, Sha } from "./hqChanges.ts";

/** A down value's version: HQ's, starting at 0. */
const DownVersion = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
/** An up value's version: raised by the Mate within its run, from 1. */
const LinkVersion = Schema.Int.check(Schema.isGreaterThan(0));
/** The version held of each value, by kind. */
export const LinkVersions = Schema.Record(Schema.String, DownVersion);
export type LinkVersions = typeof LinkVersions.Type;
/** A Mate server's run, one per process. */
export const LinkRun = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9._+-]{1,64}$/u));
/** The values HQ holds for the Mate and the Mate acknowledges by version. */
export const DOWN_VALUE_KINDS = ["owner", "chief", "provider-keys", "observe-credential"] as const;
export type DownValueKind = (typeof DOWN_VALUE_KINDS)[number];
/** The values the Mate holds for HQ, latest by kind. */
export type UpValueKind = "summary" | "operator" | "health" | "attention" | "inventory" | "runs";
/**
 * The protocols of the previews a Mate builds (`OverviewIdentity.previews`): from `build` its zcp
 * builds them; from `wake` it also relays HQ's `wake`, and its zcp puts unused previews to sleep and
 * wakes them on it (zcp `docs/spec-mate.md` §2.8e); from `pools` its zcp also puts unused dev pools
 * to sleep, waking a Draft's dev copies on a wake of its change, and the Mate says in its state
 * file whether a turn runs (§2.8f); from `handover` its zcp hands a Draft over only by an explicit
 * act and retries a failed build of a handover; from `stageHold` its zcp deploys each
 * main's preview the commit HQ names for it (`stageHead`) and the Mate relays HQ's `stage`, so
 * HQ lets a person hold the Mate's stage.
 */
export const MATE_PREVIEWS_PROTOCOL = {
  build: 1,
  wake: 2,
  pools: 3,
  handover: 5,
  stageHold: 7,
} as const;
/**
 * The changes protocols of the Mate's server and its zcp: `numbers` (1) while they name a change by its
 * application's number alone (zcp lists `change-numbers`), and HQ serves them every route of a change
 * touching one repository; `repos` (2) while they also read a change as touching several repositories,
 * each with its own head (zcp lists `change-repos`), and HQ also lets them join a second repository;
 * `next` (3) while its zcp also reads HQ's next move on a change (zcp lists `change-next`), so HQ may
 * name the Mate the one to repair a setup change Core refused; `newParts` (4) while its zcp also
 * writes a part a Draft adds into the recipe repository on the Draft's branch (zcp lists
 * `change-new-parts`), so HQ lets the recipe repository join its code change.
 */
export const MATE_CHANGES_PROTOCOL = { numbers: 1, repos: 2, next: 3, newParts: 4 } as const;
/** A delivery's id, a UUID: heard once, and acknowledged by `delivery-ack`. */
export const DeliveryId = Schema.String.check(Schema.isUUID());

export const MATE_LINK_TEXT_MAX = 280;
/** A frame's bound in UTF-8 bytes (`linkFrameBytes`), which the sender checks before it sends. */
export const MATE_LINK_FRAME_MAX = 64 * 1024;
export const MATE_OVERVIEW_EVERY_MS = 500;
export const MATE_TITLE_MAX = 120;
/** The chats an overview lists: every one that is not idle, then the newest. */
export const MATE_OVERVIEW_THREADS_MAX = 40;
/** The engine conversations an overview carries rows of: every one that is not idle, then the newest. */
export const MATE_OVERVIEW_CONVERSATIONS_MAX = 40;
export const MATE_STAND_UP_FAILED_MAX = 8;
export const MATE_CONNECTIONS_ROWS_MAX = 8;
export const MATE_LOGINS_MAX = 8;
/** What a live step carries of its calls (`ThreadLiveStep`), cut for a row. */
export const MATE_LIVE_STEP_BOUNDS = { calls: 4, command: 200, inputs: 4, input: 120, files: 3 };
export const MATE_CREW_BOUNDS = { crewmates: 12, attention: 8, readyTasks: 8, runs: 8, waits: 40 };

const Text = Schema.String.check(Schema.isMaxLength(MATE_LINK_TEXT_MAX));
const Count = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0));
const Title = TrimmedNonEmptyString.check(Schema.isMaxLength(MATE_TITLE_MAX));
const Line = TrimmedNonEmptyString.check(Schema.isMaxLength(MATE_LINK_TEXT_MAX));
const atMost = (max: number) => Schema.isMaxLength(max);

/**
 * A thread's kind as its Mate resolves it, without a visit: `resolveThreadStatus`'s kinds but
 * `done` and `woke`, which are the reader's (`viewerThreadKind`).
 */
export const MateThreadKind = Schema.Literals([
  "approval",
  "input",
  "failed",
  "connecting",
  "working",
  "planReady",
  "monitoring",
  "idle",
]);
export type MateThreadKind = typeof MateThreadKind.Type;

/** Who the Mate is, as its descriptor says it (spec-mate §2.9). */
export const OverviewIdentity = Schema.Struct({
  /** The Mate's sign-in verdict. Omitted while the Mate has no answer. */
  signIn: Schema.optionalKey(Schema.Literals(["needed", "not-needed"])),
  /** Whether a stand-in or verified project token can run turns. Omitted without an answer. */
  runsWithoutSignIn: Schema.optionalKey(Schema.Boolean),
  /**
   * Whether an ask another Mate sends now would run here as far as sign-ins go, by the admission
   * that would let it: on the main conversation's agent, or on any login where it has none. It says
   * nothing of a busy, asleep or limited Mate. Omitted while its owner or a sign-in is unread, and
   * by an older Mate.
   */
  answersMates: Schema.optionalKey(Schema.Boolean),
  environmentId: ExecutionEnvironmentDescriptor.fields.environmentId,
  serverVersion: ExecutionEnvironmentDescriptor.fields.serverVersion,
  /** The engine its conversation runs on, by the protocol its rows speak; absent on a V1 Mate. */
  engine: Schema.optionalKey(Schema.Struct({ protocol: Schema.Int })),
  /**
   * Whether its service holds the press's setup marker (`MATE_SETUP`), as the Mate reads it
   * locally: HQ keeps it on the Mate's record and asks Zerops nothing for it. Absent where the Mate
   * does not know (off Zerops, an older Mate).
   */
  setupMarker: Schema.optionalKey(Schema.Boolean),
  /** That it runs HQ's `command` frame, by the protocol of that frame; absent: HQ sends none. */
  command: Schema.optionalKey(Schema.Struct({ protocol: Schema.Int })),
  /**
   * That it takes its person's other Mates' messages (`message` frames), by their protocol
   * (`MATE_MESSAGES_PROTOCOL`); absent: HQ sends none.
   */
  messages: Schema.optionalKey(Schema.Struct({ protocol: Schema.Int })),
  /** The Board protocol this Mate reads (`MATE_BOARD_PROTOCOL`). Absent if it reads none. */
  board: Schema.optionalKey(Schema.Struct({ protocol: Schema.Int })),
  computers: Schema.optionalKey(Schema.Struct({ protocol: Schema.Int })),
  /**
   * That it builds previews (`MATE_PREVIEWS_PROTOCOL`): its zcp lists the `previews` capability,
   * and it relays `runs` and writes HQ's `change-ended` and `preview-closed` where zcp reads them;
   * at `wake` its zcp also lists `previews-wake` and it writes HQ's `wake` there too; at `pools` its
   * zcp also lists `pools-sleep` and it writes whether a turn runs there. Absent: HQ queues it no
   * Preview build.
   */
  previews: Schema.optionalKey(Schema.Struct({ protocol: Schema.Int })),
  /**
   * How it reads changes (`MATE_CHANGES_PROTOCOL`): 1 while its zcp lists `change-numbers`, 2 while it
   * lists `change-repos`, 3 while it lists `change-next` beside it, 4 while it lists
   * `change-new-parts` beside both. Absent: HQ refuses its change routes `mate_needs_update` and builds and wakes
   * none of its previews.
   */
  changes: Schema.optionalKey(Schema.Struct({ protocol: Schema.Int })),
});
export type OverviewIdentity = typeof OverviewIdentity.Type;

/** A call a running turn makes (`ThreadLiveCall`), cut to {@link MATE_LIVE_STEP_BOUNDS}. */
const LiveCall = Schema.Struct({
  id: TrimmedNonEmptyString,
  activityKind: TrimmedNonEmptyString,
  itemType: TrimmedNonEmptyString,
  title: Line,
  detail: Schema.optional(Line),
  toolName: Schema.optional(Line),
  command: Schema.optional(TrimmedNonEmptyString.check(atMost(MATE_LIVE_STEP_BOUNDS.command))),
  input: Schema.optional(
    Schema.Record(Schema.String, Schema.String.check(atMost(MATE_LIVE_STEP_BOUNDS.input))).check(
      Schema.isMaxProperties(MATE_LIVE_STEP_BOUNDS.inputs),
    ),
  ),
  imagePath: Schema.optional(Line),
  files: Schema.optional(Schema.Array(Line).check(atMost(MATE_LIVE_STEP_BOUNDS.files))),
  startedAt: IsoDateTime,
});

/** What the running turn is on (`ThreadLiveStep`): the row phrases it as the run's card does. */
const LiveStep = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("thinking"), since: IsoDateTime }),
  Schema.Struct({ kind: Schema.Literal("writing"), since: IsoDateTime }),
  Schema.Struct({
    kind: Schema.Literal("calls"),
    since: IsoDateTime,
    calls: Schema.Array(LiveCall).check(atMost(MATE_LIVE_STEP_BOUNDS.calls)),
  }),
]);

/**
 * The Mate's main chat (`resolvePrimaryConversation`) as the shell fields its menu row reads
 * (`threadAgentActivity`) and nothing more: the reader runs the same derivations over them,
 * finishing the status with its own visit. Texts masked and cut by the Mate.
 */
export const OverviewMain = Schema.Struct({
  id: ThreadId,
  title: Title,
  hasPendingApprovals: Schema.Boolean,
  hasPendingUserInput: Schema.Boolean,
  hasActionableProposedPlan: Schema.Boolean,
  interactionMode: ProviderInteractionMode,
  backgroundLiveness: Schema.NullOr(Schema.Literals(["working", "monitoring"])),
  session: Schema.NullOr(
    Schema.Struct({
      status: OrchestrationSessionStatus,
      lastError: Schema.NullOr(Text),
      interruption: Schema.optional(Schema.NullOr(MateInterruption)),
    }),
  ),
  latestTurn: Schema.NullOr(
    Schema.Struct({
      turnId: OrchestrationLatestTurn.fields.turnId,
      state: OrchestrationLatestTurn.fields.state,
      requestedAt: OrchestrationLatestTurn.fields.requestedAt,
      startedAt: OrchestrationLatestTurn.fields.startedAt,
      completedAt: OrchestrationLatestTurn.fields.completedAt,
    }),
  ),
  latestUserMessageAt: Schema.NullOr(IsoDateTime),
  updatedAt: IsoDateTime,
  latestUserMessagePreview: Schema.NullOr(Schema.Struct({ text: Text })),
  latestMessagePreview: Schema.NullOr(
    Schema.Struct({ role: ThreadMessagePreviewRole, text: Text }),
  ),
  planProgress: Schema.NullOr(Schema.Struct({ step: Text })),
  pendingQuestion: Schema.NullOr(Text),
  /** Refusal evidence, not a permanent admission verdict. Absent only on legacy frames. */
  refusal: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        turnId: Schema.NullOr(OrchestrationLatestTurn.fields.turnId),
        provider: Text,
        resetsAt: Schema.NullOr(IsoDateTime),
      }),
    ),
  ),
  usagePause: Schema.NullOr(Schema.Struct({ resetsAt: IsoDateTime })),
  liveStep: Schema.NullOr(LiveStep),
});
export type OverviewMain = typeof OverviewMain.Type;

/** One chat of the Mate's, a crewmate's never: what a notification and an unread dot read. */
export const ThreadDigest = Schema.Struct({
  id: ThreadId,
  title: Title,
  kind: MateThreadKind,
  turnId: Schema.NullOr(OrchestrationLatestTurn.fields.turnId),
  turnState: Schema.NullOr(OrchestrationLatestTurn.fields.state),
  completedAt: Schema.NullOr(IsoDateTime),
});
export type ThreadDigest = typeof ThreadDigest.Type;

export const OverviewThreads = Schema.Struct({
  list: Schema.Array(ThreadDigest).check(atMost(MATE_OVERVIEW_THREADS_MAX)),
  /** The chats past the list. */
  omitted: Count,
});
export type OverviewThreads = typeof OverviewThreads.Type;

/** An agent login (`claude-code`, `codex`, …): who signed it in, and what its lock reads. */
export const LoginDigest = Schema.Struct({
  /** A Zerops user id, or nobody yet. */
  signedInBy: Schema.NullOr(ZeropsUserId),
  /** Last recorded signer, kept through sign-out; never authority to spend a login. */
  lastSignedInBy: Schema.optionalKey(Schema.NullOr(ZeropsUserId)),
  /**
   * When `lastSignedInBy` signed it in, by the Mate's clock, where the Mate watched it; none for a
   * signer it only heard from HQ. A new time is a sign-in, which moves the Mate's owner in HQ.
   */
  lastSignedInAt: Schema.optionalKey(Schema.NullOr(IsoDateTime)),
  /** Its credential is there. */
  present: Schema.Boolean,
  /** An API key, not a person's sign-in. */
  token: Schema.Boolean,
  /**
   * Whether it can run a turn, as the Mate's own check classifies it (`classifyZeropsAgentAuth`):
   * a credential can be there and no longer work. Absent from a Mate older than it.
   */
  state: Schema.optionalKey(ZeropsLoginState),
});
export type LoginDigest = typeof LoginDigest.Type;

export const OverviewLogins = Schema.Record(Schema.String, LoginDigest).check(
  Schema.isMaxProperties(MATE_LOGINS_MAX),
);
export type OverviewLogins = typeof OverviewLogins.Type;

/** One row or conversation that waits for a person, in the order the Mate reports it. */
export const CrewDigestWait = Schema.Struct({
  /** A row's id or, for a chat, the handle. Crews other than the shown one prefix it with `<crew>/`. */
  id: Schema.String,
  /** Readers identify the crew by this field. */
  crew: CrewId,
  /** A newer kind still counts as a wait on older clients. */
  kind: Schema.String,
  /** If the row names no seated crewmate, the crew's lead answers for it. */
  handle: Schema.NullOr(CrewHandle),
  since: IsoDateTime,
  /** HQ identifies a finished piece by its `readyTasks` key. */
  task: Schema.optionalKey(Schema.String),
  title: Schema.optionalKey(Title),
  host: Schema.optionalKey(Schema.String),
  /** The builder's key in `OverviewLogins` for a finished piece. */
  login: Schema.optionalKey(Schema.String),
});
export type CrewDigestWait = typeof CrewDigestWait.Type;

/**
 * An applied crew as the sidebar draws it (`SidebarCrewMinis`). An open vocabulary — a tint, an
 * attention kind — travels as a string, so a newer crew never closes an older HQ's link.
 */
export const CrewDigest = Schema.Struct({
  crewmates: Schema.Array(
    Schema.Struct({
      handle: CrewHandle,
      displayName: TrimmedNonEmptyString,
      tint: TrimmedNonEmptyString,
      lead: Schema.Boolean,
      /** Its current stint's chat, and that chat's kind. */
      threadId: Schema.NullOr(ThreadId),
      threadKind: Schema.NullOr(MateThreadKind),
      /** The login its turns spend, resolved by the Mate. */
      loginKey: Schema.NullOr(TrimmedNonEmptyString),
      /** The current chat's latest turn. Absent before the first turn and on older Mates. */
      turnId: Schema.optionalKey(OrchestrationLatestTurn.fields.turnId),
    }),
  ).check(atMost(MATE_CREW_BOUNDS.crewmates)),
  attention: Schema.Array(
    Schema.Struct({
      id: CrewAttention.fields.id,
      kind: TrimmedNonEmptyString,
      handle: CrewAttention.fields.handle,
      /**
       * The work it waits on, by its title: its piece's, or for a plan the crew's task. Absent where
       * it names none, and from a Mate older than it.
       */
      title: Schema.optionalKey(Title),
      /**
       * The crew the row is of, and the dev service it is about (a builder's ask to show its work
       * there), so a list of what waits answers it in place. Absent from a Mate older than them.
       */
      crew: Schema.optionalKey(TrimmedNonEmptyString),
      host: Schema.optionalKey(TrimmedNonEmptyString),
    }),
  ).check(atMost(MATE_CREW_BOUNDS.attention)),
  readyTasks: Schema.Array(
    Schema.Struct({
      id: CrewTask.fields.id,
      owner: CrewTask.fields.owner,
      /** The piece's title; absent from a Mate older than it. */
      title: Schema.optionalKey(Title),
    }),
  ).check(atMost(MATE_CREW_BOUNDS.readyTasks)),
  /**
   * The shown crew comes first. Each crew lists its rows before its conversations.
   * Older readers use `attention` and `readyTasks` and accept at most eight entries in each.
   */
  waits: Schema.optionalKey(Schema.Array(CrewDigestWait).check(atMost(MATE_CREW_BOUNDS.waits))),
  /** The person lands ready work themselves (`crewPersonLands`). */
  personLands: Schema.Boolean,
  /**
   * The Mate's other crews' crewmates this crew does not seat, each once, in the order the crews
   * were made and each crew's seat order: the one mark of a Mate's crews draws them after this
   * crew's. Absent from a Mate older than it.
   */
  others: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        handle: CrewHandle,
        displayName: TrimmedNonEmptyString,
        tint: TrimmedNonEmptyString,
        lead: Schema.Boolean,
      }),
    ).check(atMost(MATE_CREW_BOUNDS.crewmates)),
  ),
  /**
   * Each of the Mate's crews whose run is on (running, paused or finishing) in a Draft, or whose
   * start is under way in one: the crew, its name and the Draft's number, which the run's next
   * landing changes. A reader that holds no
   * crew feed of the Mate reads the run here. Absent when none is, and from a Mate older than it.
   */
  runs: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        crew: TrimmedNonEmptyString,
        name: Title,
        draft: PositiveInt,
      }),
    ).check(atMost(MATE_CREW_BOUNDS.runs)),
  ),
  /**
   * Each of the Mate's crews that has a pulse (`CrewPulse`: its run on, starting or up next), the
   * crew at work first, then in the order they were made: what the menu, the overview and a
   * conversation of another Mate say of it. `who` names crewmates of `crewmates` or `others`. Absent
   * when none has one, and from a Mate older than it.
   */
  crews: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        crew: TrimmedNonEmptyString,
        name: Title,
        pulse: CrewPulse,
        progress: Schema.optionalKey(CrewProgress),
      }),
    ).check(atMost(MATE_CREW_BOUNDS.runs)),
  ),
  /**
   * The newest finished message of any of the Mate's crewmates, on one line: whose, by handle, and
   * when. Absent before one, and from a Mate older than it.
   */
  said: Schema.optionalKey(
    Schema.Struct({
      ...CrewSaid.fields,
      name: TrimmedNonEmptyString,
      words: Line,
    }),
  ),
});
export type CrewDigest = typeof CrewDigest.Type;

/**
 * A Mate's crew as its menu and its line read it (`CrewStatus`): crew mode off, on with no crew
 * yet — its menu offers to set one up — or a crew applied, its digest beside its status.
 */
export const OverviewCrew = Schema.Union([
  Schema.Struct({ status: Schema.Literals(["off", "none"]) }),
  Schema.Struct({ status: Schema.Literal("applied"), ...CrewDigest.fields }),
]);
export type OverviewCrew = typeof OverviewCrew.Type;

/**
 * An engine Mate's conversations as the engine rows them (`conversationRowOf`): the state, subject
 * and snippet a menu row reads, texts masked and cut by the Mate. Its literals are the engine's
 * forward-compatible sets, so a state a later engine adds reads as `unknown`, never a refusal.
 */
export const OverviewConversations = Schema.Array(ConversationRow).check(
  atMost(MATE_OVERVIEW_CONVERSATIONS_MAX),
);
export type OverviewConversations = typeof OverviewConversations.Type;

/** zcp's stand-up state and failed services, with source words safe to keep at HQ. */
export const OverviewStandUp = Schema.Struct({
  state: Schema.String.check(atMost(32)),
  at: Schema.String.check(atMost(40)),
  failed: Schema.Array(
    Schema.Struct({
      hostname: Text,
      step: Schema.String.check(atMost(32)),
      class: Schema.optionalKey(Schema.String.check(atMost(32))),
      cause: Text,
    }),
  ).check(atMost(MATE_STAND_UP_FAILED_MAX)),
  omitted: Count,
  error: Schema.optionalKey(Text),
});
export type OverviewStandUp = typeof OverviewStandUp.Type;

/** Open connections by role and entries the Mate refused, without identifying anyone. */
export const OverviewConnections = Schema.Struct({
  open: Schema.Array(Schema.Struct({ role: Schema.String.check(atMost(32)), count: Count })).check(
    atMost(MATE_CONNECTIONS_ROWS_MAX),
  ),
  refused: Schema.Array(
    Schema.Struct({
      code: Schema.String.check(atMost(32)),
      count: Count,
      lastAt: Schema.String.check(atMost(40)),
    }),
  ).check(atMost(MATE_CONNECTIONS_ROWS_MAX)),
});
export type OverviewConnections = typeof OverviewConnections.Type;

/** What only HQ's operator reads of a Mate: never relayed to a browser. */
export const MateOperator = Schema.Struct({
  computers: Schema.optionalKey(
    Schema.Struct({ days: Count, byKind: Schema.Record(Schema.String, Count) }),
  ),
  /** Its update line. */
  update: Schema.NullOr(ExecutionEnvironmentUpdate),
  /** zcp's stand-up, `null` when its status file could not be read; absent off Zerops. */
  standUp: Schema.optionalKey(Schema.NullOr(OverviewStandUp)),
  connections: Schema.optionalKey(OverviewConnections),
});
export type MateOperator = typeof MateOperator.Type;

/** What a Mate tells HQ of itself for every reader, by section: a section is always replaced whole. */
export const MateOverview = Schema.Struct({
  identity: OverviewIdentity,
  main: Schema.NullOr(OverviewMain),
  mainConversation: Schema.optionalKey(Schema.NullOr(Schema.String)),
  threads: OverviewThreads,
  logins: OverviewLogins,
  crew: OverviewCrew,
  /** An engine Mate's own rows; absent on a V1 Mate. */
  conversations: Schema.optionalKey(OverviewConversations),
});
export type MateOverview = typeof MateOverview.Type;

/** The sections of an overview that changed since the Mate's last frame on this link. */
export const MateOverviewSections = Schema.Struct({
  identity: Schema.optionalKey(MateOverview.fields.identity),
  main: Schema.optionalKey(MateOverview.fields.main),
  mainConversation: MateOverview.fields.mainConversation,
  threads: Schema.optionalKey(MateOverview.fields.threads),
  logins: Schema.optionalKey(MateOverview.fields.logins),
  crew: Schema.optionalKey(MateOverview.fields.crew),
  conversations: Schema.optionalKey(OverviewConversations),
});
export type MateOverviewSections = typeof MateOverviewSections.Type;

export const InventoryLine = Schema.Struct({
  repo: TrimmedNonEmptyString,
  host: TrimmedNonEmptyString,
  branch: TrimmedNonEmptyString,
  head: Schema.String,
  kind: Schema.Literals(["lease", "worktree", "branch", "crew-copy", "helper"]),
  alias: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  unsaved: Count,
  unpushed: Count,
  address: Schema.optionalKey(Schema.String),
  holder: Schema.optionalKey(
    Schema.Struct({
      conversationId: Schema.optionalKey(ConversationId),
      crewmate: Schema.optionalKey(Schema.Struct({ handle: Schema.String, name: Schema.String })),
      taskId: Schema.optionalKey(Schema.String),
    }),
  ),
  writes: Schema.optionalKey(TrimmedNonEmptyString),
});

/** The most inventory lines HQ admits, within the common link frame's byte limit. */
export const MATE_INVENTORY_LINES_MAX = 752;

/** The inventory as an up value. */
export const InventoryValue = Schema.Struct({
  version: Schema.optionalKey(LinkVersion),
  at: IsoDateTime,
  lines: Schema.Array(InventoryLine).check(Schema.isMaxLength(MATE_INVENTORY_LINES_MAX)),
  unobserved: Schema.Array(TrimmedNonEmptyString),
});
export type InventoryValue = typeof InventoryValue.Type;

/**
 * What runs for the Mate's application in its project, whole, as zcp composed it (HQ's protocol,
 * Runs): an up value, sent after the first overview and again whenever a run is added, changes or
 * ends; `at` is when the Mate composed it, later than any report before it.
 */
export const RunsValue = Schema.Struct({
  version: Schema.optionalKey(LinkVersion),
  at: IsoDateTime,
  runs: Schema.Array(HqRun),
});
export type RunsValue = typeof RunsValue.Type;

const TaskStopId = Schema.String.check(Schema.isUUID());

/** The Mate ended its hold for the stop HQ sent, or the hold was already gone. */
const TaskStopAckUp = Schema.Struct({
  type: Schema.Literal("task-stop-ack"),
  taskId: TrimmedNonEmptyString,
  stopId: TaskStopId,
});
export type TaskStopAckUp = typeof TaskStopAckUp.Type;

const WholeOverviewValue = Schema.Struct({
  full: Schema.Literal(true),
  overview: MateOverview,
  version: Schema.optionalKey(LinkVersion),
});
const PartOverviewValue = Schema.Struct({
  full: Schema.Literal(false),
  sections: MateOverviewSections,
  version: Schema.optionalKey(LinkVersion),
});
const HealthValue = Schema.Struct({ health: MateHealth, version: Schema.optionalKey(LinkVersion) });
const AttentionValue = Schema.Struct({
  attention: MateAttention,
  version: Schema.optionalKey(LinkVersion),
});
/** What only HQ's operator reads. */
const OperatorValue = Schema.Struct({
  operator: MateOperator,
  version: Schema.optionalKey(LinkVersion),
});

/**
 * The up values one event at the Mate produced (an overview read with its operator and runs, a
 * health sample, an attention, an inventory), at most one of each kind (mate-hq
 * `spec/mate-link.md`, "One frame for a burst"). HQ stores them in one transaction
 * and answers `acked`. Values that together do not fit a frame go as several.
 */
export const ValuesUp = Schema.Struct({
  type: Schema.Literal("values"),
  overview: Schema.optionalKey(Schema.Union([WholeOverviewValue, PartOverviewValue])),
  operator: Schema.optionalKey(OperatorValue),
  health: Schema.optionalKey(HealthValue),
  attention: Schema.optionalKey(AttentionValue),
  inventory: Schema.optionalKey(InventoryValue),
  runs: Schema.optionalKey(RunsValue),
});
export type ValuesUp = typeof ValuesUp.Type;

/** How far an attempt to sign an agent in got: its page could be opened, its code was entered. */
export const SignInReach = Schema.Literals(["started", "page", "code"]);
export type SignInReach = typeof SignInReach.Type;

/** How it ended: `expired` ran out of its time, `restarted` lost its server. */
export const SignInEnd = Schema.Literals([
  "signed-in",
  "failed",
  "cancelled",
  "expired",
  "restarted",
]);
export type SignInEnd = typeof SignInEnd.Type;

export const MateLinkUp = Schema.Union([
  UsageLinkUp,
  Schema.Struct({ type: Schema.Literal("pong") }),
  ValuesUp,
  /** The Mate worked HQ's delivery `id`. */
  Schema.Struct({ type: Schema.Literal("delivery-ack"), id: DeliveryId }),
  /** A person signed one of the Mate's logins in, at `at` on the Mate's clock: a delivery. */
  Schema.Struct({
    type: Schema.Literal("signed-in"),
    delivery: DeliveryId,
    login: Schema.String,
    userId: ZeropsUserId,
    at: Schema.String,
  }),
  /** One attempt to sign an agent in ended, for HQ's log: a delivery that names no person. */
  Schema.Struct({
    type: Schema.Literal("sign-in-ended"),
    delivery: DeliveryId,
    login: ZeropsAgentId,
    reached: SignInReach,
    ended: SignInEnd,
    ms: Schema.Int,
  }),
  /** How a task HQ handed it stands (`MateTaskReport`): once taken, then on each move. */
  Schema.Struct({ type: Schema.Literal("task-state"), report: MateTaskReport }),
  TaskStopAckUp,
]);
export type MateLinkUp = typeof MateLinkUp.Type;

/** The link's usage sender, as HQ names it: the Mate whose usage the link carries. */
export const LinkUsageSender = Schema.Struct({
  capture: Schema.Int,
  report: Schema.Int,
  mateId: TrimmedNonEmptyString,
  /** The org HQ holds the Mate in: what the Mate reports is that org's, and another one ends its sign-ins. */
  orgId: Schema.optionalKey(TrimmedNonEmptyString),
});
export type LinkUsageSender = typeof LinkUsageSender.Type;

/** What opens a link, in HQ's `welcome`: the ping period and the usage sender. */
const OpeningFields = {
  /** HQ's ping period on this link. */
  pingIntervalMs: Schema.Int.check(Schema.isGreaterThan(0)),
  /** The longest wait the Mate takes at random before it redials after this link's planned end or drop. */
  relinkSpreadMs: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  /** Absent while HQ names no usage sender for the link. */
  usage: Schema.optionalKey(LinkUsageSender),
  /** `1` while HQ relays design changes on this link: without it the Mate sends none. */
  rooms: Schema.optionalKey(Schema.Number),
  /** `1` where HQ says that a design's branch moved to a Mate that names its open designs. */
  moves: Schema.optionalKey(Schema.Number),
  /** `1` where HQ tells a Mate's hands to its design rooms: without it the Mate sends none. */
  hands: Schema.optionalKey(Schema.Number),
};

/**
 * One file of a design as a Mate's folder took it (mate-hq `spec/mate-link.md`, "Design changes").
 * Exactly one of: `content` text with its `blob`; `content` null, a removal; `blob` alone, for a file
 * read from git. `base` names the contents it replaced, absent for a new file.
 */
export const DesignChangeFile = Schema.Struct({
  path: Schema.String,
  content: Schema.optionalKey(Schema.NullOr(Schema.String)),
  blob: Schema.optionalKey(Schema.String),
  base: Schema.optionalKey(Schema.String),
  /** The person whose hand wrote it; absent for the Mate's agent. HQ passes it on unchecked. */
  by: Schema.optionalKey(Schema.Struct({ userId: Schema.String, name: Schema.String })),
  /**
   * The steps that made the write, each with the seat and counter it was made with (SAVES-OPS.md
   * §6): whoever hears it knows each step by that stamp, as the save that holds it names it.
   */
  ops: Schema.optionalKey(Schema.Array(DesignOpStep)),
});
export type DesignChangeFile = typeof DesignChangeFile.Type;

const DesignChange = {
  type: Schema.Literal("design-change"),
  design: Schema.String,
  /** Raised for each change of the design within the sending Mate's run. */
  seq: Schema.Int,
  files: Schema.Array(DesignChangeFile),
};
/** Every design the Mate has open now, the whole set each time. */
const DesignsOpenUp = Schema.Struct({
  type: Schema.Literal("designs-open"),
  designs: Schema.Array(Schema.String),
});
export type DesignsOpenUp = typeof DesignsOpenUp.Type;
/** One write of a design's files, for the project's other Mates that have it open. */
const DesignChangeUp = Schema.Struct(DesignChange);
export type DesignChangeUp = typeof DesignChangeUp.Type;
/**
 * Who of the Mate draws in a design now, the whole set each time, `[]` for none: the design's room
 * shows them (`ToldHand`, `@t3tools/shared/design/toldHands`; HQ reads none of their members).
 */
const DesignHandsUp = Schema.Struct({
  type: Schema.Literal("design-hands"),
  design: Schema.String,
  hands: Schema.Array(Schema.Unknown),
});
export type DesignHandsUp = typeof DesignHandsUp.Type;
/** Another Mate's write: its project and run as HQ holds them. Lost, late or doubled, git sets it right. */
const DesignChangeDown = Schema.Struct({
  ...DesignChange,
  mate: Schema.String,
  run: Schema.String,
});
export type DesignChangeDown = typeof DesignChangeDown.Type;
/**
 * `main` or a design's branch of the project's setup repository moved at HQ: fetch it. One that
 * names no branch: any of them may have.
 */
const DesignsMovedDown = Schema.Struct({
  type: Schema.Literal("designs-moved"),
  branch: Schema.optionalKey(Schema.String),
  head: Schema.optionalKey(Schema.String),
});
export type DesignsMovedDown = typeof DesignsMovedDown.Type;

/** A task for an automated Mate to work: told again until the Mate says it took it. */
const TaskDown = Schema.Struct({
  take: Schema.optionalKey(TakeNumber),
  type: Schema.Literal("task"),
  task: MateTask,
  taken: Schema.optionalKey(Schema.Never),
  delivery: Schema.optionalKey(DeliveryId),
});

/** The brief of a person's Take: told until the brief reaches the agent or the take ends. */
const TakenTaskDown = Schema.Struct({
  type: Schema.Literal("task"),
  taken: Schema.Literal(true),
  /** Absent from an HQ that does not number takes. */
  take: Schema.optionalKey(TakeNumber),
  task: MateTaskBrief,
  /**
   * The crew the take names (`HqTakeTaskRequest.crew`), which the Mate starts on the task itself
   * (Board protocol 6). Read as it comes: one the Mate cannot read is delivered as a take onto the
   * Mate, never left unheard.
   */
  crew: Schema.optionalKey(Schema.Unknown),
});

/** Something said about a task its Mate took (`MateTaskMessage`): heard in its conversation. */
const TaskMessageDown = Schema.Struct({
  take: Schema.optionalKey(TakeNumber),
  type: Schema.Literal("task-message"),
  taskId: TrimmedNonEmptyString,
  message: MateTaskMessage,
  /** An automated task's: answered `delivery-ack` once worked. */
  delivery: Schema.optionalKey(DeliveryId),
  /**
   * The task's change, where it opened one: its number in the application and its branch on HQ's git, the
   * branch a follow-up's working copy starts from.
   */
  change: Schema.optionalKey(
    Schema.Struct({
      number: Schema.Int,
      branch: TrimmedNonEmptyString,
    }),
  ),
  /** What the task may spend now, on a Try again: the limits may have moved since it was given. */
  limits: Schema.optionalKey(MateTaskLimits),
});

/** HQ ended a person's take or stopped an automated assignment. */
const TaskStopDown = Schema.Struct({
  take: Schema.optionalKey(TakeNumber),
  type: Schema.Literal("task-stop"),
  taskId: TrimmedNonEmptyString,
  reason: Schema.String,
  /** HQ put the task back in line. Absent if it stopped the task for good. */
  requeued: Schema.optionalKey(Schema.Literal(true)),
  /** The stop a person's take owes acknowledgment for. Automated stops omit it. */
  stopId: Schema.optionalKey(TaskStopId),
  /** Answered `delivery-ack` once the crews let go of the task, with the `task-stop-ack`. */
  delivery: Schema.optionalKey(DeliveryId),
});
export type TaskStopDown = typeof TaskStopDown.Type;

/**
 * A message from another Mate of the organisation, a connected assistant's ask for the Mate's owner,
 * or HQ's notice (`MateMessage`): sent once when it is sent, and again on each later link, after
 * `state`, until the Mate says `message-taken`. One this build cannot read is answered
 * `message-refused`.
 */
const MessageDown = Schema.Struct({ type: Schema.Literal("message"), message: MateMessage });

/** HQ recorded the Mate's `message-ended` or `message-follow-up` for `id`: the Mate stops telling it. */
const MessageAckDown = Schema.Struct({ type: Schema.Literal("message-ack"), id: Schema.String });

/**
 * The organization's API keys an automated Mate's agents run on, by the variable its provider
 * reads (`NEBIUS_API_KEY`, `OPENCODE_KEY_PROVIDERS`); sent on each link to an automated Mate only,
 * and again when one changes. An empty list: none set.
 */
const ProviderKeysDown = Schema.Struct({
  type: Schema.Literal("provider-keys"),
  keys: Schema.Array(Schema.Struct({ env: TrimmedNonEmptyString, value: Schema.String })),
  /**
   * The model the organization picked for its automated Mates, as an OpenCode slug
   * (`nebius/zai-org/GLM-5.3-Flash`, one of `automatedModels`), told again when it changes.
   * Absent: none picked — the Mate's default.
   */
  model: Schema.optionalKey(TrimmedNonEmptyString),
  version: Schema.optionalKey(DownVersion),
});

/*
 * The keys model's link (mate-hq `spec/protocol.md`, "Mate link"): the Mate dials
 * HQ with nothing in the URL and proves itself with its project key in the first frame; HQ sends
 * its state. No ticket rides on it: the Mate redeems each ticket a browser presents at HQ's
 * Mate door ({@link TicketRedeemed}). It tells HQ nothing of the organisation's
 * members.
 */

/**
 * The Mate as HQ records it: its record, its stand-up ask, its owner where HQ records one, and the
 * application it is in with its changes there; `chief` names the mark's project. A field this build
 * does not read is passed by.
 */
export const LinkedMate = Schema.Struct({
  projectId: Schema.String,
  name: Schema.String,
  face: Schema.String,
  /** The person who asked for the Mate's stand-up, or none yet. */
  standupRequestedBy: Schema.NullOr(ZeropsUserId),
  /**
   * The persona chosen when it was made, kept with its stand-up ask: its server takes it at its
   * stand-up when it holds none. Absent where none was chosen.
   */
  standupPersona: Schema.optionalKey(MatePersona),
  /**
   * The keys of the project variables its tier declares that its birth did not write, kept with its
   * stand-up ask, which names them. Absent where none.
   */
  standupUnset: Schema.optionalKey(Schema.Array(Schema.String)),
  /**
   * An automated Mate: it takes tasks from outside (`MateTask`) and runs only on the
   * organization's API keys, never on a person's subscription. Absent: not one.
   */
  automated: Schema.optionalKey(Schema.Boolean),
  ...MateChanges.fields,
  chief: Schema.NullOr(Schema.Struct({ projectId: Schema.String })),
  /** The Zerops user HQ records as the Mate's owner (`mateOwner`); absent while it has none. */
  ownerUserId: Schema.optionalKey(ZeropsUserId),
});
export type LinkedMate = typeof LinkedMate.Type;

const RepoOrigin = Schema.NullOr(
  Schema.Struct({ url: Schema.String, mode: Schema.String, main: Schema.String }),
);

/**
 * What the Mate reads of HQ's `GET /api/mate/state` answer: the application, its changes, each of
 * its repositories with `main`'s head (`repos`, `null` before a first commit), who asked for its
 * stand-up with the persona chosen then and the variables its birth did not set, and whether it is
 * automated. The rest of the answer is passed by.
 */
export const MateStateAnswer = Schema.Struct({
  mate: Schema.Struct({
    name: Schema.optionalKey(LinkedMate.fields.name),
    appId: LinkedMate.fields.appId,
    changes: LinkedMate.fields.changes,
    repos: Schema.Array(
      Schema.Struct({
        name: RepoName,
        mainHead: Schema.NullOr(Sha),
        origin: Schema.optionalKey(RepoOrigin),
        /**
         * The commit the Mate's main's preview of the repository runs as HQ names it: `mainHead`
         * while it follows main, the pinned commit while held, `null` held with none pinned or
         * waiting for a change to land in every repository; absent, it follows main.
         */
        stageHead: Schema.optionalKey(Schema.NullOr(Sha)),
        /** A change has landed here and not in every repository: HQ refuses an Update meanwhile. */
        landing: Schema.optionalKey(Schema.Boolean),
      }),
    ),
    standupRequestedBy: LinkedMate.fields.standupRequestedBy,
    standupPersona: LinkedMate.fields.standupPersona,
    standupUnset: LinkedMate.fields.standupUnset,
    automated: LinkedMate.fields.automated,
  }),
});
export type HqMateState = typeof MateStateAnswer.Type.mate;

/** The form of a ticket a browser presents: the Mate asks HQ about nothing else. */
export const PresentedTicket = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(128));
/**
 * A person's effective role on the Mate's project as HQ read it at Zerops when it issued their
 * ticket: the project's override, else the organisation role. HQ issues no ticket below Read only.
 */
export const MateProjectRole = Schema.Literals(["READ_ONLY", "BASIC_USER", "ADMIN", "OWNER"]);
export type MateProjectRole = typeof MateProjectRole.Type;
/** The role of an operating ticket: HQ lets nobody below Basic user operate a Mate. */
export const MateTicketRole = Schema.Literals(["BASIC_USER", "ADMIN", "OWNER"]);
export type MateTicketRole = typeof MateTicketRole.Type;
/**
 * The UUID of the admission of the project key a link runs under (`state.admission`), not a secret:
 * one that differs from the one the Mate last heard is a new admission, even of the same key.
 */
const Admission = Schema.String.check(Schema.isMinLength(1));
const CredentialFingerprint = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/u));

/** The protocol of the operator's `command` frame and its `command-result` this build speaks. */
export const LINK_COMMAND_PROTOCOL = 1;

/**
 * One command HQ's operator has the Mate run in its container, within `ExecRunInput`'s limits: an
 * executable and its argument list, never a shell string. Run at most once per `id` in a server
 * process, whatever the update phase and whether or not the Mate is automated.
 */
export const LinkCommandDown = Schema.Struct({
  type: Schema.Literal("command"),
  id: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  command: ExecRunInput.fields.command,
  args: Schema.Array(Schema.String),
  cwd: ExecRunInput.fields.cwd,
  timeoutMs: ExecRunInput.fields.timeoutMs,
  /**
   * `parts`: HQ takes the output as `command-output` frames before the result, each stream up to
   * {@link LINK_COMMAND_OUTPUT_MAX}. Absent: answered in the result frame alone.
   */
  output: Schema.optionalKey(Schema.Literal("parts")),
});
export type LinkCommandDown = typeof LinkCommandDown.Type;

/** The most UTF-8 bytes of one stream of a command's output in parts; a longer stream keeps its start. */
export const LINK_COMMAND_OUTPUT_MAX = 10 * 1024 * 1024;

/**
 * One part of a command's output, sent in `seq` order (from 0, both streams counted together) before
 * its `command-result`, each frame within {@link MATE_LINK_FRAME_MAX}; a stream is its parts' `data`.
 */
export const LinkCommandOutputUp = Schema.Struct({
  type: Schema.Literal("command-output"),
  id: Schema.String,
  seq: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  stream: Schema.Literals(["stdout", "stderr"]),
  data: Schema.String,
});
export type LinkCommandOutputUp = typeof LinkCommandOutputUp.Type;

/** Why a `command` did not run: `ExecErrorReason`, or an `id` this server process already ran. */
export const LinkCommandNotRun = Schema.Union([ExecErrorReason, Schema.Literal("duplicate")]);
export type LinkCommandNotRun = typeof LinkCommandNotRun.Type;

/**
 * How a `command` went, up the link the Mate holds when it ends (none: dropped). Asked for parts, its
 * output went before it as `command-output` frames, `parts` counts them and both streams here are
 * empty; else each stream keeps its end, both cut until the frame fits {@link MATE_LINK_FRAME_MAX}.
 * Its `…Truncated` says a stream was cut.
 */
export const LinkCommandResultUp = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("command-result"),
    id: Schema.String,
    ran: Schema.Literal(true),
    ...ExecRunResult.fields,
    parts: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  }),
  Schema.Struct({
    type: Schema.Literal("command-result"),
    id: Schema.String,
    ran: Schema.Literal(false),
    reason: LinkCommandNotRun,
  }),
]);
export type LinkCommandResultUp = typeof LinkCommandResultUp.Type;

export const LinkStore = Schema.String.check(Schema.isPattern(/^[0-9a-f]{16}$/u));

export const KeyLinkUp = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("hello"),
    key: Schema.String.check(Schema.isMinLength(1)),
    serviceId: Schema.String,
    /** The Mate's public origin, `https://host`: HQ hands it to a client that asks for a ticket. */
    origin: Schema.String.check(Schema.isMinLength(1)),
    /** The Mate server's run: one per server process; HQ's `acked` names what it holds of it. */
    run: LinkRun,
    store: Schema.optionalKey(LinkStore),
    /** The version of each down value the Mate holds (`DownValueKind`). */
    acked: LinkVersions,
    /** What the Observe credential the Mate holds is, never its secret: HQ mints none while it names a live one. */
    observeFingerprint: Schema.optionalKey(CredentialFingerprint),
  }),
  ...MateLinkUp.members,
  Schema.Struct({
    type: Schema.Literal("observe-credential-ack"),
    id: Schema.String,
    ok: Schema.Boolean,
  }),
  LinkCommandOutputUp,
  ...LinkCommandResultUp.members,
  DesignsOpenUp,
  DesignChangeUp,
  DesignHandsUp,
  Schema.Struct({ type: Schema.Literal("key-refused") }),
  /** The Mate durably recorded the message: HQ keeps the first, and stops sending it. */
  Schema.Struct({ type: Schema.Literal("message-taken"), id: Schema.String }),
  /**
   * The Mate could not read the message (an `about` this build does not know): HQ logs `about`, what the
   * Mate read there, and stops sending it until the Mate's messages protocol rises.
   */
  Schema.Struct({
    type: Schema.Literal("message-refused"),
    id: Schema.String,
    about: Schema.optionalKey(Schema.String),
  }),
  /**
   * The turn the message started ended, or the Mate will not work it (`declined`). An ask's carries
   * that turn's last answer, at most `MATE_MESSAGE_ANSWER_MAX` characters and "…"; the others none.
   * Background work the turn left running holds no end. Told again on each new link, from its
   * welcome, until HQ's `message-ack`.
   */
  Schema.Struct({
    type: Schema.Literal("message-ended"),
    id: Schema.String,
    end: MateMessageEnd,
    reason: Schema.optionalKey(MateMessageNotAdmittedReason),
    words: Schema.optionalKey(Schema.String),
    /** The kept pictures its words show, uploaded first. */
    pictures: Schema.optionalKey(Schema.Array(MateMessagePicture)),
  }),
  /**
   * What the agent wrote on work an answered ask's turn left running, once that work finished: a
   * second message to the asker on the same ask (`inReplyTo`), under an id the Mate made, cut as an
   * answer is. Told again on each new link, from its welcome, until HQ's `message-ack`.
   */
  Schema.Struct({
    type: Schema.Literal("message-follow-up"),
    id: Schema.String,
    inReplyTo: Schema.String,
    words: Schema.String,
    /** As an end's. */
    pictures: Schema.optionalKey(Schema.Array(MateMessagePicture)),
  }),
]);
export type KeyLinkUp = typeof KeyLinkUp.Type;

const RedeemedClaims = {
  userId: ZeropsUserId,
  sessionId: Schema.String,
  // How long a connection opened or extended with this ticket may stay open.
  grantSeconds: Schema.Number.check(Schema.isInt(), Schema.isGreaterThan(0)),
  // How long the person's HQ session still lasts; absent from an HQ before the field.
  sessionSeconds: Schema.optionalKey(Schema.Number.check(Schema.isInt(), Schema.isGreaterThan(0))),
};

/**
 * HQ's `200` to the Mate's redeem of a presented ticket (mate-hq `spec/protocol.md`, "Mate link",
 * Ticket redeem): whose ticket it was, the admission HQ read for them at Zerops and the grant.
 */
export const TicketRedeemed = Schema.Union([
  Schema.Struct({
    ...RedeemedClaims,
    entry: Schema.Literal("operates"),
    // The role the person enters at.
    role: MateTicketRole,
  }),
  Schema.Struct({
    ...RedeemedClaims,
    entry: Schema.Literal("watches"),
    // The role the person reads the Mate at: what of its project and container they reach.
    role: MateProjectRole,
  }),
]);
export type TicketRedeemed = typeof TicketRedeemed.Type;

export const KeyLinkDown = Schema.Union([
  ...UsageLinkDown.members,
  Schema.Struct({ type: Schema.Literal("ping") }),
  /** HQ's first frame on each link: the admission of the key it presented, and what opens the link. */
  Schema.Struct({
    type: Schema.Literal("welcome"),
    admission: Admission,
    ...OpeningFields,
  }),
  DesignChangeDown,
  DesignsMovedDown,
  Schema.Struct({ type: Schema.Literal("close-computers"), delivery: DeliveryId }),
  /**
   * A session HQ ended: a delivery, kept for the Mate's later links until it answers `delivery-ack`.
   */
  Schema.Struct({
    type: Schema.Literal("close-session"),
    sessionId: Schema.String,
    delivery: DeliveryId,
  }),
  /** A delivery: HQ queued the Preview build `id` for the Mate to take; the build is read from HQ. */
  Schema.Struct({
    type: Schema.Literal("build"),
    id: TrimmedNonEmptyString,
    delivery: DeliveryId,
  }),
  /**
   * A delivery: `main` of the application's repository `repo` moved to `sha`, the value zcp moves
   * its `main` to, with the commit the Mate's main's preview now runs (`stageHead`, absent
   * while it follows main).
   */
  Schema.Struct({
    type: Schema.Literal("merged"),
    repo: Schema.String,
    sha: Schema.String,
    stageHead: Schema.optionalKey(Schema.NullOr(Schema.String)),
    delivery: DeliveryId,
  }),
  /**
   * A delivery (previews protocol 7): a person held, followed or updated the Mate's main's preview
   * of `repo`; `stageHead` is the commit it runs now, `null` held with none pinned.
   */
  Schema.Struct({
    type: Schema.Literal("stage"),
    repo: Schema.String,
    stageHead: Schema.NullOr(Schema.String),
    delivery: DeliveryId,
  }),
  /**
   * A delivery: the Mate's change #`number` left `open` (`merged` or `closed`); zcp deletes
   * its previews and releases its dev copies.
   */
  Schema.Struct({
    type: Schema.Literal("change-ended"),
    number: Schema.Number,
    state: Schema.Literals(["merged", "closed"]),
    delivery: DeliveryId,
  }),
  /**
   * A delivery: the open change #`number` has newer work than its latest Accepted version
   * `version`; zcp stops that version's previews and keeps the change's dev copies.
   */
  Schema.Struct({
    type: Schema.Literal("preview-closed"),
    number: Schema.Number,
    version: Schema.Number,
    delivery: DeliveryId,
  }),
  /**
   * A delivery: a person opened the open change #`number`'s asleep previews; zcp starts every
   * stopped preview of the change. `previews` and `branch` are the change's previews word and
   * branch HQ read with the wake.
   */
  Schema.Struct({
    type: Schema.Literal("wake"),
    number: Schema.Number,
    previews: Schema.String,
    branch: Schema.String,
    delivery: DeliveryId,
  }),
  /**
   * HQ took a new release (`mate`, `zcp` or `loader`) into its catalog: the Mate starts its
   * loader's wake, so the loader asks HQ now rather than at its timer, which stays the floor. Sent
   * on the live link alone, spread over the fleet by HQ; no delivery, nothing answered.
   */
  Schema.Struct({
    type: Schema.Literal("release"),
    component: Schema.String,
    version: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("observe-credential"),
    id: Schema.String,
    credential: Schema.NullOr(Schema.String),
    version: Schema.optionalKey(DownVersion),
  }),
  /** Whom HQ records as the Mate's owner, `null` for none: a down value. */
  Schema.Struct({
    type: Schema.Literal("owner"),
    version: DownVersion,
    userId: Schema.NullOr(ZeropsUserId),
  }),
  /** The project HQ's Chief mark names, or none: a down value. */
  Schema.Struct({
    type: Schema.Literal("chief"),
    version: DownVersion,
    chief: LinkedMate.fields.chief,
  }),
  /** What HQ holds of this run's up values, by kind: the Mate sends again only the rest. */
  Schema.Struct({ type: Schema.Literal("acked"), run: Schema.String, values: LinkVersions }),
  /** HQ recorded the Mate's delivery `id`: the Mate stops telling it. */
  Schema.Struct({ type: Schema.Literal("delivery-ack"), id: DeliveryId }),
  /**
   * A delivery: the origin of the application's repository `repo` as HQ keeps it now, `null` for
   * none, replacing the one delivered before for that repository. `mode` is `github` (kept on
   * GitHub) or `follow` (kept in Mate, GitHub followed); `main` how GitHub's copy of main stands
   * (`copying`, `copied`, `paused`, `refused`, `stopped`). Readers treat other values as unknown.
   * The Mate answers its open origin and mirror asks of `repo` from it (mate-link.md).
   */
  Schema.Struct({
    type: Schema.Literal("origin"),
    repo: Schema.String,
    origin: RepoOrigin,
    delivery: DeliveryId,
  }),
  /**
   * A delivery: a vault change's restarts HQ ran for the person `by` (their `service_restarts`
   * operation) ended, in project `projectId` after the values `keys` were written. `ask` is the
   * restarts' `tell.ask` ({@link encodeVaultRestartAsk}: the conversation, its ask and the services'
   * names); `restarted` and `stopped` (skipped, they read the value at their next start) are
   * service ids, `failed` the service it reached, Zerops' or HQ's code and the services left.
   */
  Schema.Struct({
    type: Schema.Literal("vault-restarted"),
    ask: Schema.String,
    projectId: Schema.String,
    keys: Schema.Array(Schema.String),
    restarted: Schema.Array(Schema.String),
    stopped: Schema.Array(Schema.String),
    failed: Schema.NullOr(
      Schema.Struct({
        serviceId: Schema.optionalKey(Schema.String),
        code: Schema.String,
        left: Schema.Array(Schema.String),
      }),
    ),
    by: Schema.String,
    delivery: DeliveryId,
  }),
  /**
   * A delivery: a person put work on the Board from the Mate's conversation `conversationId`,
   * answering its board ask `ask` (the put's `from.ask`), in the put's or plan's own write:
   * `taskIds` the tasks it made in the order asked, `putBy` the person's Zerops user id. The Mate
   * answers that ask by it only when `putBy` may act in the conversation (mate-link.md).
   */
  Schema.Struct({
    type: Schema.Literal("board-put"),
    conversationId: Schema.String,
    ask: Schema.String,
    taskIds: Schema.Array(Schema.String),
    putBy: Schema.String,
    delivery: DeliveryId,
  }),
  /**
   * A delivery: a picture or video the Mate asked HQ for is made, its file waiting at
   * `GET /api/mate/made/{id}`, or failed, `why` HQ's reason (media.md, Makes). `delivery` is the
   * make's own id; acknowledging it says the Mate took the file. `design`, `file` and `place` are
   * the Mate's own words from its ask, handed back untouched.
   */
  Schema.Struct({
    type: Schema.Literal("made"),
    delivery: DeliveryId,
    id: Schema.String,
    state: Schema.Literals(["made", "failed"]),
    why: Schema.optionalKey(Schema.String),
    kind: Schema.Literals(["picture", "video"]),
    design: Schema.String,
    file: Schema.String,
    place: Schema.optionalKey(Schema.String),
    contentType: Schema.optionalKey(Schema.String),
    bytes: Schema.optionalKey(Schema.Number),
    costUsd: Schema.optionalKey(Schema.Number),
  }),
  TakenTaskDown,
  TaskDown,
  TaskMessageDown,
  TaskStopDown,
  MessageDown,
  MessageAckDown,
  ProviderKeysDown,
  LinkCommandDown,
]);
export type KeyLinkDown = typeof KeyLinkDown.Type;

/** A key HQ does not admit: the close reason of `4403`, and the code of the same refusal on a call. */
export const KeyNotAdmitted = Schema.Literals([
  "key_too_wide",
  "key_not_sensitive",
  "key_without_project",
  "not_a_mate",
]);
export type KeyNotAdmitted = typeof KeyNotAdmitted.Type;

/**
 * HQ's reason on `1011` when admission could not resolve the hello's key: Zerops gave no verdict on
 * it, or HQ could not read its own entry for it — the reason does not tell the two apart.
 */
export const KEY_UNRESOLVED = "the key could not be resolved";

/** How HQ closes a link: `4409` superseded, `4408` silence, `1001` going away, `1012` service restart, `1007` malformed, `1009` too big, `1011` unreadable ({@link KEY_UNRESOLVED} at admission). */
export const MateLinkClosed = Schema.Union([
  Schema.Struct({ code: Schema.Literal(4401), reason: Schema.Literal("key_refused") }),
  Schema.Struct({ code: Schema.Literal(4403), reason: KeyNotAdmitted }),
  Schema.Struct({ code: Schema.Literal(1011), reason: Schema.Literal(KEY_UNRESOLVED) }),
  Schema.Struct({ code: Schema.Literals([1001, 1007, 1009, 1011, 1012, 4408, 4409]) }),
]);
export type MateLinkClosed = typeof MateLinkClosed.Type;

/**
 * A frame up the link as this build reads it: a message it knows, one it passes by, or none at
 * all — not a JSON object with a type, or a type it knows whose body does not decode.
 */
export type LinkUpRead =
  | { readonly kind: "message"; readonly message: MateLinkUp }
  | { readonly kind: "unknown"; readonly type: string }
  | { readonly kind: "invalid" };

const INVALID: LinkUpRead = { kind: "invalid" };

const UP_TYPES: ReadonlySet<string> = new Set(
  MateLinkUp.members.map((member) => member.fields.type.literal),
);
const decodeLinkUp = Schema.decodeUnknownOption(MateLinkUp);

/** Reads one frame up the link. A type this build does not know is passed by, never refused. */
export function readLinkUp(frame: string): LinkUpRead {
  let parsed: unknown;
  try {
    parsed = JSON.parse(frame);
  } catch {
    return INVALID;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return INVALID;
  const { type } = parsed as { readonly type?: unknown };
  if (typeof type !== "string") return INVALID;
  if (!UP_TYPES.has(type)) return { kind: "unknown", type };
  return Option.match(decodeLinkUp(parsed), {
    onNone: () => INVALID,
    onSome: (message) => ({ kind: "message", message }),
  });
}

const utf8 = new TextEncoder();

/** A frame's size as the bound counts it: UTF-8 bytes, never a string's UTF-16 length. */
export function linkFrameBytes(frame: string): number {
  return utf8.encode(frame).byteLength;
}

/** The longest `tell.ask` HQ keeps with a vault change's restarts. */
export const VAULT_RESTART_ASK_MAX = 256;

/**
 * Which ask a vault change's restarts answer, as HQ carries it back to the Mate in
 * `vault-restarted`: the conversation, its request, and the restarted services' names by id
 * (`names`), which a long list leaves out, so the Mate then names services by id.
 */
export interface VaultRestartAsk {
  readonly conversationId: string;
  readonly requestId: string;
  readonly names: Readonly<Record<string, string>>;
}

/** The ask as `tell.ask`; `null` where even without names it is longer than HQ keeps. */
export const encodeVaultRestartAsk = (ask: VaultRestartAsk): string | null => {
  const named = JSON.stringify({ c: ask.conversationId, r: ask.requestId, n: ask.names });
  if (named.length <= VAULT_RESTART_ASK_MAX) return named;
  const bare = JSON.stringify({ c: ask.conversationId, r: ask.requestId });
  return bare.length <= VAULT_RESTART_ASK_MAX ? bare : null;
};

/** The ask a `tell.ask` names; `null` for one this Mate did not write. */
export const decodeVaultRestartAsk = (text: string): VaultRestartAsk | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const { c, r, n } = parsed as Record<string, unknown>;
  if (typeof c !== "string" || typeof r !== "string" || c === "" || r === "") return null;
  const names: Record<string, string> = {};
  if (typeof n === "object" && n !== null && !Array.isArray(n))
    for (const [id, name] of Object.entries(n)) if (typeof name === "string") names[id] = name;
  return { conversationId: c, requestId: r, names };
};
