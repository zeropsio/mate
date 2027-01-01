import { ChangeFields } from "./hqChangeSaid.ts";
import { forwardCompatibleLiterals, MateHealth, ZeropsUserId } from "@t3tools/contracts";
import { MateAttention as HqAttentionValue } from "@t3tools/contracts";
import { HqActivityActor } from "./hqActivity.ts";
import { added, HqProblem, HqUnbuildable } from "./hqProblems.ts";
import { HqZeropsAnswer } from "./hqOperationFailure.ts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import { HqDirectGitTarget, HqEnvironmentIdentity } from "./hqEnvironment.ts";
import { openLiterals } from "./openLiterals.ts";
import { HqStage } from "./hqStage.ts";
import { GitDesignHand } from "./hqGitBrowse/designs.ts";
import { AgentUsageScope, AGENT_USAGE_REPORT_PROTOCOL } from "@t3tools/contracts";
import { usageCanonical } from "./agentUsage.ts";
import {
  HqMateAsks,
  MatePresence,
  MateSummaryIdentity,
  NavigationConversations,
} from "./hqMates.ts";
import { HqMergers } from "./hqMergers.ts";
import { HqApplicationModes } from "./hqModes.ts";
import {
  MateOverview,
  OverviewCrew,
  OverviewLogins,
  OverviewMain,
  OverviewThreads,
} from "./mateLink.ts";
import { RecipeTierResponse } from "./hqRecipe.ts";
import { HqDecision, HqMoveTo, HqMoveRefusals, HqMoveServices } from "./hqOffers.ts";
import { HqAppTask, HqSourceHealth, taskSourceFields } from "./hqIntake.ts";
import { HqConnecting, HqPullRequest } from "./hqGithub.ts";
import {
  CompareQuery,
  CompareResponse,
  HqAcceptedVersionNumber,
  HqChange,
  HqChangeLifecycleFields,
  HqChangeRepo,
  HqChangeStanding,
  HqRun,
  HqVersionSummary,
  HqFollowing,
  HqRemoteUrl,
  RepoListEntry,
  RepoName,
  Sha,
} from "./hqChanges.ts";
import { EnvironmentBirth, HqDeployOutcome, HqPushOutcome } from "./hqDeploys.ts";
import { Says } from "./says.ts";
import { Release, ReleaseRollout, HqReleaseTarget, TierStop } from "./hqRelease.ts";
import { HqWorkAsk, HqWorkRow } from "./hqWork.ts";

export { HqAttentionValue };

/** HQ ended this structure segment as planned; open the next segment with a fresh ticket. */
export const HQ_STREAM_SEGMENT_CLOSE = { code: 4410, reason: "segment over" } as const;

/** A definitive source refusal ends the attempt; segment rotation cannot retry it. */
const HQ_ZEROPS_REFUSED = { status: 403, code: "zerops_refused" } as const;
const HqZeropsRefusedResponse = Schema.Struct({
  code: Schema.Literal(HQ_ZEROPS_REFUSED.code),
  reason: Schema.optionalKey(Schema.String),
});
type HqZeropsRefusedResponse = typeof HqZeropsRefusedResponse.Type;
export const HQ_STREAM_REFUSED_CLOSE = { code: 4403, reason: "zerops refused" } as const;

/**
 * HQ serves no socket of this client's wire generation any more (`zeropsio/mate-hq:spec/live.md`
 * "Close codes"): the page must load the build HQ serves, never reconnect.
 */
export const HQ_STREAM_RELOAD_CLOSE = { code: 4426, reason: "reload required" } as const;

/** Client adapters handle session renewal separately; other transport endings preserve facts. */
export const hqStreamCloseFailure = (code: number) => {
  if (code === HQ_STREAM_RELOAD_CLOSE.code)
    return { code: "reload_required", disposition: "reload-required" } as const;
  if (code === HQ_STREAM_REFUSED_CLOSE.code)
    return { code: HQ_ZEROPS_REFUSED.code, disposition: "refused" } as const;
  if (code === 4401) return { code: "session_ended", disposition: "session-ended" } as const;
  return { code: `socket_${code}`, disposition: "transient" } as const;
};

/** A small navigation fact; status ticks do not replace organization or project values. */
export const HqNavigationStatus = Schema.Struct({
  parts: Schema.Record(Schema.String, Schema.Unknown),
});
export type HqNavigationStatus = typeof HqNavigationStatus.Type;

const NavigationScope = Schema.Struct({ kind: Schema.Literal("navigation") });
const AppDetailScope = Schema.Struct({ kind: Schema.Literal("app-detail"), appId: Schema.String });
const AppWorkScope = Schema.Struct({ kind: Schema.Literal("app-work"), appId: Schema.String });
/** Every application's repositories in brief, for a screen that lists them all: one `repos:<appId>` each. */
const RepositoriesScope = Schema.Struct({ kind: Schema.Literal("repositories") });
/** The states of the Mates' computers the reader may see, one `computer:<projectId>` each, read from Zerops as asked. */
const MateComputersScope = Schema.Struct({ kind: Schema.Literal("mate-computers") });
/** How much waits for the person in each of their other organizations, one `waits-in:<orgId>` each, read as asked. */
const OtherWaitsScope = Schema.Struct({ kind: Schema.Literal("other-waits") });
/** One application's `deploys:<appId>` whole: environments with their jobs, and its rollouts. */
const AppDeploysScope = Schema.Struct({
  kind: Schema.Literal("app-deploys"),
  appId: Schema.String,
});

/**
 * One Mate's `mate:<projectId>` whole: its runs, inventory, sign-ins and conversations. `appId`
 * names the application it is placed in, whose change writes move its runs; absent for a Mate
 * placed in none.
 */
const MateDetailScope = Schema.Struct({
  kind: Schema.Literal("mate-detail"),
  projectId: Schema.String,
  appId: Schema.optionalKey(Schema.String),
});

const DiscussionScope = Schema.Struct({
  kind: Schema.Literal("discussion"),
  appId: Schema.String,
  number: Schema.Int,
  version: Schema.optionalKey(HqAcceptedVersionNumber),
});
const AttentionScope = Schema.Struct({
  kind: Schema.Literal("attention"),
  projectId: Schema.String,
  /**
   * `apart`: the reader takes the Mate's health as its own value ({@link HQ_ATTENTION_HEALTH_KEY}),
   * so a health sample never resends the Mate's record. Without it health is inside the record;
   * the scope's key ({@link hqScopeKey}) is the same either way.
   */
  health: Schema.optionalKey(Schema.Literal("apart")),
});
/** One renderer opens one socket for its organization and registers only demanded scopes. */
export const HqScope = Schema.Union([
  AgentUsageScope,
  NavigationScope,
  AppDetailScope,
  AppWorkScope,
  AppDeploysScope,
  MateDetailScope,
  RepositoriesScope,
  MateComputersScope,
  OtherWaitsScope,
  DiscussionScope,
  AttentionScope,
]);
export type HqScope = typeof HqScope.Type;
/** An organisation's commit position, shared across HQ instances. */
const HqCommitCursor = Schema.String.check(Schema.isPattern(/^[1-9][0-9]{0,18}$/u));
export type HqCommitCursor = typeof HqCommitCursor.Type;
const HqCommitScope = Schema.Union([
  NavigationScope,
  AppDetailScope,
  AppWorkScope,
  AppDeploysScope,
  MateDetailScope,
  RepositoriesScope,
]);
export type HqCommitScope = typeof HqCommitScope.Type;
/** The scopes HQ records commit positions for: a subscription of one follows scope positions. */
export const hasScopePosition = (scope: HqScope): scope is HqCommitScope =>
  scope.kind === "navigation" ||
  scope.kind === "app-detail" ||
  scope.kind === "app-work" ||
  scope.kind === "app-deploys" ||
  scope.kind === "mate-detail" ||
  scope.kind === "repositories";

/**
 * A subscription's scope position (`zeropsio/mate-hq:spec/protocol.md` "Scope positions"): the
 * `commitCursor` of the last complete delivery the client applied, or `0` while it holds none of
 * the scope: HQ answers it with every key its change index moved since, the whole scope once any
 * change named the whole organisation.
 */
export const HQ_SCOPE_POSITION_NONE = "0";
const HqScopePosition = Schema.String.check(Schema.isPattern(/^(?:0|[1-9][0-9]{0,18})$/u));

/** The positions that include an accepted write, as named by HQ's answer. */
export const HqWriteCommit = Schema.Struct({
  committed: Schema.Array(Schema.Struct({ scope: HqCommitScope, cursor: HqCommitCursor })),
});
export type HqWriteCommit = typeof HqWriteCommit.Type;

export const HqPressSettlement = Schema.Struct({
  line: added(Schema.String),
  became: Schema.Literals(["done", "refused", "never_arrived"]),
  committed: Schema.optionalKey(HqWriteCommit.fields.committed),
  code: Schema.optionalKey(Schema.NonEmptyString),
  reason: Schema.optionalKey(Schema.NonEmptyString),
}).check(
  Schema.makeFilter(({ became, committed, code, reason }) => {
    if (became === "done") return code === undefined && reason === undefined;
    if (committed !== undefined) return false;
    return became === "refused"
      ? code !== undefined && code !== "never_arrived"
      : code === "never_arrived" && reason === "never_arrived";
  }),
);
export type HqPressSettlement = typeof HqPressSettlement.Type;

export const HqRemoval = Schema.Struct({
  key: Schema.String,
  reason: Schema.Literal("no-access"),
});
export type HqRemoval = typeof HqRemoval.Type;
export const HqValue = Schema.Struct({ key: Schema.String, value: Schema.Unknown });
export type HqValue = typeof HqValue.Type;
export const HqSubscription = Schema.Struct({
  scope: HqScope,
  position: Schema.optionalKey(HqScopePosition),
  /** Keys retained by the renderer: what HQ withdraws with `no-access` when the reader loses them. */
  knownKeys: Schema.optionalKey(Schema.Array(Schema.String).check(Schema.isMaxLength(10000))),
}).check(
  Schema.makeFilter((subscription) =>
    subscription.position !== undefined && subscription.knownKeys === undefined
      ? "A subscription naming a position needs the keys the renderer retains"
      : undefined,
  ),
);
export type HqSubscription = typeof HqSubscription.Type;
/**
 * The most scopes one `subscribe`, `unsubscribe` or `retry` frame names: HQ closes a socket
 * whose frame names more as malformed (`1007`), so a longer list is sent as several frames.
 */
export const HQ_STREAM_FRAME_SCOPES = 128;
/**
 * An opening the web timed (`opened`): a document's first load (`cold`) or reload (`warm`), and
 * in the document a page whose Mate (for a page that is no conversation, whose organization) it
 * never linked (`first`), linked before (`back`) or still holds linked (`held`).
 */
export const HqOpenKind = Schema.Literals(["cold", "warm", "first", "back", "held"]);

/**
 * A design room: the people who have one design of an application open (`zeropsio/mate-hq:
 * spec/live.md` "Design rooms"). `design` is the folder's name under `design/`. HQ relays what a
 * tab says of its person (`here`, the web's own members) and reads none of it.
 */
export const HQ_ROOMS_PROTOCOL = 1;
/**
 * HQ tells a tab that joins with `seats` of seats (`scope-ready.core.roomSeats`): a person at one
 * Mate, the same person at two Mates two, one's own other seat among them.
 */
export const HQ_ROOM_SEATS_PROTOCOL = 1;
/**
 * HQ carries a seat's drawing steps to the other seats' tabs (`scope-ready.core.roomSteps`), for
 * drawing only: 1 to 64 objects the web defines, at most 49,152 bytes, reaching a tab no later than
 * a `room-here` sent after them.
 */
export const HQ_ROOM_STEPS_PROTOCOL = 1;
const HqRoomSteps = Schema.Array(Schema.Record(Schema.String, Schema.Unknown)).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(64),
);
const HqRoomName = {
  appId: Schema.String,
  design: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(100)),
};
const HqRoomHere = Schema.Record(Schema.String, Schema.Unknown);
export const HqRoomPerson = Schema.Struct({
  userId: Schema.String,
  /** The seat's Mate; told of people, the project the person's last joining tab named; else null. */
  mate: Schema.NullOr(Schema.String),
  here: HqRoomHere,
});
/**
 * A Mate drawing in the design, with its hands as it said them last (`ToldHand`, read with
 * `readToldHands`); `[]` once none of it draws there.
 */
export const HqRoomMateHands = Schema.Struct({
  mate: Schema.String,
  hands: Schema.Array(Schema.Unknown),
});
export type HqRoomMateHands = typeof HqRoomMateHands.Type;
/** A seat that left, as a tab joined with seats is told it. */
const HqRoomSeatGone = Schema.Struct({ userId: Schema.String, mate: Schema.NullOr(Schema.String) });
export type HqRoomPerson = typeof HqRoomPerson.Type;
export type HqOpenKind = typeof HqOpenKind.Type;

/** HQ closes the socket (`1007`) on a frame outside these bounds. */
export const HqStreamRequest = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("retry"),
    /**
     * Omitted scopes retry every scope this socket holds. A scope with positions is asked again by
     * `retry` only to reconsider a refusal: HQ pushes its changes.
     */
    scopes: Schema.optionalKey(
      Schema.Array(HqScope).check(Schema.isMaxLength(HQ_STREAM_FRAME_SCOPES)),
    ),
  }),
  Schema.Struct({
    type: Schema.Literal("subscribe"),
    scopes: Schema.Array(HqSubscription).check(Schema.isMaxLength(HQ_STREAM_FRAME_SCOPES)),
  }),
  Schema.Struct({
    type: Schema.Literal("unsubscribe"),
    scopes: Schema.Array(HqScope).check(Schema.isMaxLength(HQ_STREAM_FRAME_SCOPES)),
  }),
  Schema.Struct({
    type: Schema.Literal("seen"),
    projectId: Schema.String,
    resultIds: Schema.Array(Schema.String).check(Schema.isMaxLength(50)),
  }),
  Schema.Struct({
    type: Schema.Literal("move-offers"),
    requestId: Schema.String,
    projectId: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("compare"),
    requestId: Schema.String,
    appId: Schema.String,
    repo: RepoName,
    ...CompareQuery.fields,
  }),
  Schema.Struct({
    type: Schema.Literal("opened"),
    /** Left out on a page that is no conversation, which names its `route`. */
    projectId: Schema.optionalKey(Schema.String),
    /** The route's pattern, never the address with its ids. */
    route: Schema.optionalKey(Schema.String),
    build: Schema.optionalKey(Schema.String),
    visit: Schema.optionalKey(Schema.Literals(["first", "updated", "returning"])),
    phone: Schema.optionalKey(Schema.Boolean),
    /** A program drives the browser: a test's. */
    automated: Schema.optionalKey(Schema.Boolean),
    kind: HqOpenKind,
    ms: Schema.Number,
    drawMs: Schema.optionalKey(Schema.Number),
    menuMs: Schema.optionalKey(Schema.Number),
    /** The part of the page that was on its way the longest, by its surface's name in the web. */
    last: Schema.optionalKey(Schema.String),
    hqAsks: Schema.optionalKey(Schema.Number),
    zeropsAsks: Schema.optionalKey(Schema.Number),
    mateAsks: Schema.optionalKey(Schema.Number),
    files: Schema.optionalKey(Schema.Number),
    ticketMs: Schema.optionalKey(Schema.Number),
    dialMs: Schema.optionalKey(Schema.Number),
    syncMs: Schema.optionalKey(Schema.Number),
  }),
  Schema.Struct({ type: Schema.Literal("pong") }),
  Schema.Struct({
    type: Schema.Literal("room-join"),
    ...HqRoomName,
    mate: Schema.optionalKey(Schema.String),
    /** Only where `roomSeats` is 1: told of seats, not of people. */
    seats: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({ type: Schema.Literal("room-leave"), ...HqRoomName }),
  /** Each member replaces the one HQ holds, null removes it; `{}` says the tab is still there. */
  Schema.Struct({ type: Schema.Literal("room-here"), ...HqRoomName, here: HqRoomHere }),
  /** Only where `roomSteps` is 1, from a tab joined at a Mate. */
  Schema.Struct({ type: Schema.Literal("room-steps"), ...HqRoomName, steps: HqRoomSteps }),
]);
export type HqStreamRequest = typeof HqStreamRequest.Type;

/**
 * Each message commits atomically. Missing or unreadable values never remove prior facts. A
 * complete delivery of a scope with positions carries `commitCursor`, the position it covers.
 */
export const HqScopeDelivery = Schema.Struct({
  type: Schema.Literals(["scope-reset", "scope-values"]),
  scope: HqScope,
  commitCursor: Schema.optionalKey(HqCommitCursor),
  values: Schema.Array(HqValue),
  removals: Schema.Array(HqRemoval),
});
export type HqScopeDelivery = typeof HqScopeDelivery.Type;
export const HqScopeFailure = Schema.Struct({
  type: Schema.Literal("scope-error"),
  scope: HqScope,
  code: Schema.String,
  reason: Schema.NullOr(Schema.String),
  disposition: Schema.Literals(["refused", "transient"]),
});
export type HqScopeFailure = typeof HqScopeFailure.Type;
/**
 * A change concerns a scope without positions the socket holds (HQ pushes the values of the others,
 * wire generation 2). It carries no data: the client's `retry` naming the
 * scope, with the person's token, is the read that answers it, and HQ signals it once until then.
 */
export const HqScopeChanged = Schema.Struct({
  type: Schema.Literal("scope-changed"),
  scope: Schema.Union([AgentUsageScope, DiscussionScope, AttentionScope, OtherWaitsScope]),
});
/** Raised when the client requires new navigation facts; independent of the build label. */
export const HQ_NAVIGATION_PROTOCOL = 2;
export const AUTO_UPDATE_POLICY_PROTOCOL = 1;
export const APP_WORK_PROTOCOL = 1;
export const MATE_COMPUTERS_PROTOCOL = 1;
export const WAITS_PROTOCOL = 1;
export const OTHER_WAITS_PROTOCOL = 1;
export const HqCoreProtocol = Schema.Struct({
  protocol: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  build: Schema.optionalKey(Schema.String),
  autoUpdatePolicy: Schema.Literal(AUTO_UPDATE_POLICY_PROTOCOL),
  agentUsage: Schema.Literal(AGENT_USAGE_REPORT_PROTOCOL),
  appWork: Schema.Literal(APP_WORK_PROTOCOL),
  /** Serves the `mate-computers` scope. */
  mateComputers: Schema.optionalKey(Schema.Literal(MATE_COMPUTERS_PROTOCOL)),
  /** Says what waits for the reader ({@link HqWait}). */
  waits: Schema.optionalKey(Schema.Literal(WAITS_PROTOCOL)),
  /** Serves the `other-waits` scope. */
  otherWaits: Schema.optionalKey(Schema.Literal(OTHER_WAITS_PROTOCOL)),
});
export type HqCoreProtocol = typeof HqCoreProtocol.Type;

export const HqScopeReady = Schema.Struct({
  /**
   * The Core's protocol and capability declarations ({@link HqCoreProtocol}), on every `scope-ready`.
   * The client reads each declaration on its own, so an unreadable `protocol` reads as absent (HQ
   * needs an update) rather than refusing the frame.
   */
  core: Schema.Record(Schema.String, Schema.Unknown),
  type: Schema.Literal("scope-ready"),
  scope: HqScope,
});
export const HqMoveOffersMessage = Schema.Struct({
  type: Schema.Literal("move-offers"),
  requestId: Schema.String,
  projectId: Schema.String,
  moveTo: HqMoveTo,
  refused: Schema.optionalKey(HqMoveRefusals),
  services: Schema.optionalKey(HqMoveServices),
});
export const HqMoveOffersError = Schema.Struct({
  type: Schema.Literal("move-offers-error"),
  requestId: Schema.String,
  projectId: Schema.String,
  code: Schema.String,
  reason: Schema.NullOr(Schema.String),
  disposition: Schema.Literals(["refused", "transient"]),
});
/** On-demand read; the result has the same shape as Changes.compare. Never broadcast. */
export const HqCompareMessage = Schema.Struct({
  type: Schema.Literal("compare"),
  requestId: Schema.String,
  appId: Schema.String,
  repo: RepoName,
  result: CompareResponse,
});
export const HqCompareError = Schema.Struct({
  type: Schema.Literal("compare-error"),
  requestId: Schema.String,
  appId: Schema.String,
  repo: RepoName,
  code: Schema.String,
  reason: Schema.NullOr(Schema.String),
  disposition: Schema.Literals(["refused", "transient"]),
});
/** The whole room, every person but the socket's own. */
export const HqRoomMessage = Schema.Struct({
  type: Schema.Literal("room"),
  ...HqRoomName,
  people: Schema.Array(HqRoomPerson),
  /** Every Mate drawing there now; absent from an HQ that tells no Mate's hands. */
  mates: Schema.optionalKey(Schema.Array(HqRoomMateHands)),
});
/** Who moved since the last frame, only their changed members (null: removed), and who left. */
export const HqRoomMovesMessage = Schema.Struct({
  type: Schema.Literal("room-moves"),
  ...HqRoomName,
  moves: Schema.Array(HqRoomPerson),
  /** People by user id; to a tab joined with seats, seats. */
  gone: Schema.Array(Schema.Union([Schema.String, HqRoomSeatGone])),
  /** Each Mate whose hands changed, with all of them now. */
  mates: Schema.optionalKey(Schema.Array(HqRoomMateHands)),
});
/** Steps a seat drew, to a tab joined with seats at another seat, as that seat sent them. */
export const HqRoomStepsMessage = Schema.Struct({
  type: Schema.Literal("room-steps"),
  ...HqRoomName,
  userId: Schema.String,
  mate: Schema.String,
  steps: Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
});
export type HqRoomStepsMessage = typeof HqRoomStepsMessage.Type;
export const HqRoomError = Schema.Struct({
  type: Schema.Literal("room-error"),
  ...HqRoomName,
  code: Schema.String,
  reason: Schema.NullOr(Schema.String),
  disposition: Schema.Literals(["refused", "transient"]),
});
export const HqStreamMessage = Schema.Union([
  HqScopeDelivery,
  HqScopeFailure,
  HqScopeChanged,
  HqScopeReady,
  HqMoveOffersMessage,
  HqMoveOffersError,
  HqCompareMessage,
  HqCompareError,
  HqRoomMessage,
  HqRoomMovesMessage,
  HqRoomStepsMessage,
  HqRoomError,
  Schema.Struct({ type: Schema.Literal("ping") }),
]);
export type HqStreamMessage = typeof HqStreamMessage.Type;

export const hqScopeKey = (scope: HqScope): string => {
  switch (scope.kind) {
    case "navigation":
    case "repositories":
    case "mate-computers":
    case "other-waits":
      return scope.kind;
    case "agentUsage":
      return usageCanonical([scope.kind, scope.query, scope.detail ?? null]);
    case "app-detail":
      return JSON.stringify([scope.kind, scope.appId]);
    case "app-work":
    case "app-deploys":
      return JSON.stringify([scope.kind, scope.appId]);
    case "mate-detail":
      return JSON.stringify([
        scope.kind,
        scope.projectId,
        ...(scope.appId === undefined ? [] : [scope.appId]),
      ]);
    case "discussion":
      return JSON.stringify([
        scope.kind,
        scope.appId,
        scope.number,
        ...(scope.version === undefined ? [] : [scope.version]),
      ]);
    case "attention":
      return JSON.stringify([scope.kind, scope.projectId]);
  }
};

export const HqMateEntry = Schema.Literals(["operates", "watches", "read_only", "none"]);
export type HqMateEntry = typeof HqMateEntry.Type;
/** An entry that can be given to a live Mate connection. */
export type HqMateAdmission = Extract<HqMateEntry, "operates" | "watches">;

export const HqPersonFacts = Schema.Struct({
  mine: Schema.Boolean,
  ownerUserId: Schema.NullOr(Schema.String),
  /** The viewer's own Chief, on Mates the viewer owns. */
  chiefProjectId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** What the viewer's ticket into a Mate on the project would meet, from their held standing. */
  entry: HqMateEntry,
  /**
   * The viewer's effective Zerops role on the project, from the same held standing as `entry`, as
   * the platform spells it (`asOrgRole` normalises it); absent with `entry: none`.
   */
  role: Schema.optionalKey(Schema.String),
  /** The project is a Chief: the viewer's own, or another person's. */
  chief: Schema.optionalKey(Schema.Literals(["mine", "another"])),
});
export type HqPersonFacts = typeof HqPersonFacts.Type;

/** The task an automated Mate is on, as its row names it. */
export const HqNavigationMateTask = Schema.Struct({
  id: Schema.String,
  /** A GitHub issue's repository and number; absent for a task from elsewhere. */
  repo: Schema.optionalKey(Schema.String),
  number: Schema.optionalKey(Schema.Int),
  title: Schema.String,
  /** Where it came from, linked; none for a schedule's. */
  url: Schema.NullOr(Schema.String),
  /** Where it came from in people's words ("acme/tea-shop#12", "#support on Slack"). */
  label: Schema.optionalKey(Schema.String),
  /** It waits for a person's answer (`MateTaskReport.question`); absent: it works or rests. */
  waiting: Schema.optionalKey(Schema.Literal(true)),
  /** The latest question's ISO timestamp while `waiting`. HQ omits it without the Board. */
  askedAt: Schema.optionalKey(Schema.String),
  /**
   * Who put it on the Board, for a task a person put, from a conversation or directly
   * (`ConversationSource.putBy`, `BoardSource.putBy`): its question waits on them. Absent for every
   * other source, and from an HQ without the Board.
   */
  putBy: Schema.optionalKey(Schema.String),
  /** HQ took a person's stop of it and its Mate has not stopped yet; absent: no stop asked. */
  stopping: Schema.optionalKey(Schema.Literal(true)),
  /**
   * Its Mate finished it and its change waits for review: the Mate holds it until the change is
   * merged or closed. Absent: at work, waiting, stopping, or ended (`ended`).
   */
  done: Schema.optionalKey(Schema.Literal(true)),
  /** The visible change’s Preview build and whether its checks need a person. */
  previewBuild: HqChange.fields.previewBuild,
  checksGivenUp: HqChange.fields.checksGivenUp,
  /** The pull request its change is mirrored to on GitHub; absent where none. */
  pullRequest: Schema.optionalKey(HqPullRequest),
  /**
   * How it ended, for the Mate's most recent task while no other is live: the Mate is free and
   * its row says so, while the task's own conversation still shows where it got to. Absent: live.
   */
  ended: Schema.optionalKey(Schema.Literals(["merged", "closed", "done", "failed", "stopped"])),
  /** When it ended — its change merged or closed, else it — for an ended task; absent while live. */
  endedAt: Schema.optionalKey(Schema.String),
  /**
   * Why HQ stopped it, for a stopped task: this month's budget spent, or its question unanswered
   * for three days. Absent: a person or its Mate stopped it.
   */
  why: Schema.optionalKey(Schema.Literals(["budget", "unanswered"])),
  /** The time its Mate accepted it. */
  startedAt: Schema.optionalKey(Schema.String),
  /** What it cost and how long it worked so far, as its Mate last reported. */
  spentUsd: Schema.optionalKey(Schema.Number),
  workedMs: Schema.optionalKey(Schema.Number),
});
export type HqNavigationMateTask = typeof HqNavigationMateTask.Type;

const WorkCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const HqMateWork = Schema.Struct({
  at: Schema.String,
  lines: Schema.Array(
    Schema.Struct({
      repo: RepoName,
      host: Schema.String,
      branch: Schema.String,
      head: Schema.String,
      kind: Schema.Literals(["lease", "worktree", "crew-copy", "helper", "branch"]),
      alias: Schema.optionalKey(Schema.String),
      path: Schema.optionalKey(Schema.String),
      unsaved: WorkCount,
      unpushed: WorkCount,
      address: Schema.optionalKey(Schema.String),
      holder: Schema.optionalKey(
        Schema.Struct({
          conversationId: Schema.optionalKey(Schema.String),
          crewmate: Schema.optionalKey(
            Schema.Struct({ handle: Schema.String, name: Schema.String }),
          ),
          taskId: Schema.optionalKey(Schema.String),
        }),
      ),
      writes: Schema.optionalKey(Schema.String),
      at: Schema.String,
      change: Schema.optionalKey(HqChange.fields.number),
    }),
  ),
});
export type HqMateWork = typeof HqMateWork.Type;

export const HqCurrentWork = Schema.Struct({
  key: Schema.String,
  state: Schema.String,
  ...ChangeFields,
  standing: Schema.NullOr(HqChangeStanding),
  title: Schema.String,
  liveTag: Schema.NullOr(Schema.String),
  busy: HqWorkRow.fields.busy,
  failed: HqWorkRow.fields.failed,
});
export type HqCurrentWork = typeof HqCurrentWork.Type;

/**
 * A Mate's open Work by stop (`project:<id>.mate.open`): the Work keys it has In progress
 * (`making`) and In review (`checked`), a task it has not started left out, each sorted by key.
 */
export const HqMateOpenWork = Schema.Struct({
  making: Schema.Array(Schema.String),
  checked: Schema.Array(Schema.String),
});
export type HqMateOpenWork = typeof HqMateOpenWork.Type;

/**
 * A Mate's stage, its main's preview, as navigation carries it while the Mate is placed in an
 * application (HQ spec/structure.md, Stage): whether it follows `main`, who held it and when, what
 * its state allows (`hold`, `follow`, `update`; HQ writes them only for whoever may edit the
 * Mate's record), and each repository's commit HQ names
 * (`target`: `main`'s head while following, an Update's commit or null while held) with `behind`,
 * HQ's one verdict that the held stage runs other than `main`'s head.
 */
export const HqMateStage = Schema.Struct({
  follows: Schema.Boolean,
  setBy: Schema.optionalKey(Schema.NullOr(Schema.String)),
  setAt: Schema.optionalKey(Schema.NullOr(Schema.String)),
  may: Schema.Array(Schema.String),
  repos: Schema.Array(
    Schema.Struct({
      repo: Schema.String,
      target: Schema.NullOr(Schema.String),
      behind: Schema.Boolean,
    }),
  ),
});
export type HqMateStage = typeof HqMateStage.Type;

/**
 * A Mate's stage as navigation names it: from wire 10 only what its menu presses read (`follows`,
 * `may`, `behind`: whether one of its repositories is behind main); its repositories and who set it
 * are in its `mate-detail`.
 */
export const HqNavigationMateStage = Schema.Struct({
  follows: Schema.Boolean,
  may: Schema.Array(Schema.String),
  behind: Schema.Boolean,
});
export type HqNavigationMateStage = typeof HqNavigationMateStage.Type;

export const HqProjectMay = Schema.Array(
  Schema.Struct({
    act: Schema.String,
    basis: Schema.optionalKey(Schema.String),
    not: Schema.optionalKey(Schema.String),
    line: Schema.optionalKey(Schema.String),
  }),
);
export type HqProjectMay = typeof HqProjectMay.Type;

export const HqOperationSays = Schema.Struct({
  word: Schema.String,
  label: Schema.String,
  line: Schema.String,
  tone: Schema.String,
  moving: Schema.Boolean,
  since: Schema.NullOr(Schema.String),
  seen: Schema.NullOr(Schema.String),
});

/** A service of a Mate's tier Zerops did not make or build; `code` is Zerops', "" where it gave none. */
export const HqMateFailedService = Schema.Struct({
  name: Schema.String,
  serviceId: Schema.String,
  processId: Schema.String,
  code: Schema.String,
});
export type HqMateFailedService = typeof HqMateFailedService.Type;

export const HqMateServiceAsk = Schema.Struct({
  id: Schema.String,
  hostname: Schema.String,
  type: Schema.String,
  answer: openLiterals(["asked", "create", "not_now"]),
  failed: Schema.optionalKey(Schema.String),
  change: Schema.optionalKey(Schema.Struct({ number: Schema.Number, title: Schema.String })),
});
export type HqMateServiceAsk = typeof HqMateServiceAsk.Type;

export const HqNavigationMate = Schema.Struct({
  may: Schema.optionalKey(HqProjectMay),
  face: Schema.String,
  madeBy: Schema.NullOr(Schema.String),
  standupRequestedBy: Schema.NullOr(Schema.String),
  /** The Zerops service HQ records for this Mate. */
  serviceId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  birthId: Schema.optionalKey(Schema.String),
  /** The accepted setup import, retained after its browser press ends. */
  importProcessId: Schema.optionalKey(Schema.String),
  /** An automated Mate (`LinkedMate.automated`); absent: not one. */
  automated: Schema.optionalKey(Schema.Boolean),
  /** Current Work is absent until HQ answers and null when it selects none. */
  work: Schema.optionalKey(Schema.NullOr(HqCurrentWork)),
  /** Its open Work by stop; absent until HQ answers, as `work` is. */
  open: Schema.optionalKey(HqMateOpenWork),
  /** Zerops refused the Mate's key and HQ has admitted none since. */
  keyRefused: Schema.optionalKey(Schema.Literal(true)),
  keyWithoutProject: Schema.optionalKey(Schema.Literal(true)),
  /**
   * When HQ first heard that another organization has the Mate's project now; UTC at millisecond
   * precision. Read first: `keyRefused` is absent while it stands.
   */
  elsewhereSince: Schema.optionalKey(Schema.String),
  /**
   * The services main needs and the Mate's project lacks, each asked of the Mate's owner before it
   * is created; the Mate runs main's last version until then. Absent: none.
   */
  serviceAsks: Schema.optionalKey(Schema.Array(HqMateServiceAsk)),
  /** The reader may answer them. Present only as `true`. */
  answersServices: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The services its tier brought beside its container that Zerops did not make or build, each with
   * the process that failed. One built since still stands here: the live service is asked first.
   */
  failedServices: Schema.optionalKey(Schema.Array(HqMateFailedService)),
  /** The task an automated Mate is on, or none: what its row names while it works. */
  task: Schema.optionalKey(Schema.NullOr(HqNavigationMateTask)),
  /**
   * When its birth began (its birth's `startedAt`), else when HQ recorded it; UTC at millisecond
   * precision. Its row's one clock: it does not move at the hello.
   */
  bornAt: Schema.String,
  /** Its stage (`HqMateStage`); absent for a Mate in no application. */
  stage: Schema.optionalKey(HqNavigationMateStage),
  /**
   * Who may ask it (`mate-hq spec/mate-link.md` Who may ask): `people`, any Mate of its organization
   * whose people all open its project, else after a person's Send; `owner`, its owner's Mates only.
   * Absent: `owner`. Read as a string so a value HQ adds later reads as `owner`.
   */
  asks: Schema.optionalKey(Schema.String),
});
export type HqNavigationMate = typeof HqNavigationMate.Type;
/** Bounded environment jobs, retaining the latest live job for each service too. */
export const HqNavigationJob = Schema.Struct({
  id: Schema.String,
  kind: HqDeployOutcome.fields.kind,
  /** The service it deploys, by its hostname; none for a delta. */
  service: HqDeployOutcome.fields.service,
  sha: HqDeployOutcome.fields.sha,
  /**
   * queued → submitting → building → live, failed (the build's own, final until a person asks
   * again), refused (what did not go through at its one try), skipped (what HQ chose not to
   * submit, and why), unresolved (a person must inspect the original handle), or superseded (a newer one came while it waited).
   */
  state: HqDeployOutcome.fields.state,
  /** The event that asked for it. */
  cause: forwardCompatibleLiterals([
    "merge",
    "release",
    "run_again",
    "add_service",
    "env_added",
    "key_kept",
    "import",
    "migrated",
    /** A Stage's Update, and a push to the branch a Stage builds from. */
    "update",
    "push",
  ]),
  /** What the event names: a merge's squash commit on main, a release's tag; none else. */
  ref: Schema.NullOr(Schema.String),
  /** HQ's words for how it ended. */
  reason: HqDeployOutcome.fields.reason,
  says: HqDeployOutcome.fields.says,
  turn: HqDeployOutcome.fields.turn,
  may: HqDeployOutcome.fields.may,
  /**
   * Why HQ would not use the environment's deploy key, on a job that ended on it: it keeps none
   * (`missing`), the one it keeps no longer answers (`dead`), or the key reaches more than the
   * environment's project (`widened`). Asking again changes nothing until the key is renewed. Absent
   * on every other job, and on one that ended before HQ said it.
   */
  deployKey: Schema.optionalKey(forwardCompatibleLiterals(["missing", "dead", "widened"])),
  /**
   * When the same code's deploy failed there before, on a job HQ skipped because of it; ISO 8601.
   * Absent on every other job.
   */
  failedAt: Schema.optionalKey(Schema.String),
  /**
   * On a Stage's deploy whose commit the Stage has left: it chose another commit of the same
   * repository, so HQ refuses to run this one again. Absent on every other job.
   */
  left: Schema.optionalKey(Schema.Boolean),
  /**
   * Zerops' own answer to one of the job's asks where Zerops gave a code (a refusal, a 429 or a
   * 5xx), from the moment HQ heard it: for a person and support to read, never to decide on.
   * Absent on every other job.
   */
  zerops: Schema.optionalKey(HqZeropsAnswer),
  sourceArchiveBytes: HqDeployOutcome.fields.sourceArchiveBytes,
  /** The platform's version and job it is followed by: its log. */
  appVersionId: Schema.NullOr(Schema.String),
  processId: HqDeployOutcome.fields.processId,
  /**
   * Its progress, carried only on its service's newest job in the environment and on a job not
   * ended; an older job is history and carries neither.
   */
  evidence: HqDeployOutcome.fields.evidence,
  steps: HqDeployOutcome.fields.steps,
  verifiedVersionId: HqDeployOutcome.fields.verifiedVersionId,
  /** Who asked for it, where a person did; none while only HQ asked. */
  requestedBy: Schema.NullOr(Schema.String),
  /** When it was asked for, and when it ended; ISO 8601. */
  at: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
  supersededBy: Schema.NullOr(Schema.String),
  /** A delta's: the services it creates, by hostname. Absent for a deploy. */
  services: HqDeployOutcome.fields.services,
  /** A delta's: the services its recipe declares and nobody can build, left out of it. */
  unbuildable: added(Schema.Array(HqUnbuildable)),
  /** A delta's: the recipe's commit it read. */
  recipe: added(Schema.NullOr(Schema.String)),
  /**
   * A merge's job: the change whose merge it deploys, read in the same snapshot. `null` for every
   * other cause and where HQ holds no change merged at `ref` (a push to main on GitHub); absent on
   * a direct-delivery job, and read as `null`.
   */
  change: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ number: HqChange.fields.number, title: Schema.String })),
  ),
});
export type HqNavigationJob = typeof HqNavigationJob.Type;
/** Direct-delivery readers opt into the push state contract; old Zerops readers are unchanged. */
export const HqPushNavigationJob = Schema.Struct({
  ...HqNavigationJob.fields,
  kind: HqPushOutcome.fields.kind,
  service: HqPushOutcome.fields.service,
  sha: HqPushOutcome.fields.sha,
  state: HqPushOutcome.fields.state,
  processId: HqPushOutcome.fields.processId,
  evidence: HqPushOutcome.fields.evidence,
  steps: HqPushOutcome.fields.steps,
  appVersionId: Schema.Null,
  verifiedVersionId: HqPushOutcome.fields.verifiedVersionId,
}).check(
  Schema.makeFilter((value) =>
    Schema.decodeUnknownExit(HqPushOutcome)({
      ...value,
      environment: "",
      job: value.id,
      behind: null,
    })._tag === "Success"
      ? undefined
      : "Expected a valid direct-delivery job",
  ),
);
export type HqPushNavigationJob = typeof HqPushNavigationJob.Type;
export const HqDeliveryNavigationJob = Schema.Union([HqNavigationJob, HqPushNavigationJob]);
export type HqDeliveryNavigationJob = typeof HqDeliveryNavigationJob.Type;

export const HqNavigationEnvironment = Schema.Struct({
  may: Schema.optionalKey(HqProjectMay),
  ...HqEnvironmentIdentity.fields,
  tier: Schema.Literals(["stage", "production"]),
  name: Schema.String,
  /** The branches it follows: a stage `main`, a production `release`. */
  sources: Schema.Array(Schema.String),
  /** Its place among the application's environments, in the order they were declared: from 1. */
  order: Schema.Number,
  /**
   * A Git environment's alone: each repository it delivers to by name, with its remote's address,
   * in name order.
   */
  remotes: Schema.optionalKey(
    Schema.Array(Schema.Struct({ repo: Schema.String, url: Schema.String })),
  ),
  /** Whether HQ holds its deploy token; the token itself is never answered. */
  keyHeld: Schema.Boolean,
  /** Whether the token held no longer answers, or reaches more than its project. */
  keyInvalid: Schema.Boolean,
  /**
   * When HQ first heard that another organization has its project now; UTC at millisecond
   * precision. Read first: `keyInvalid` is `false` while it stands.
   */
  elsewhereSince: Schema.optionalKey(Schema.String),
  /**
   * A production's or a Zerops Stage's removal also deletes its project: HQ created it; `false`
   * or absent: removal lets the project go untouched.
   */
  deleteProjectOnRemoval: Schema.optionalKey(Schema.Boolean),
  /**
   * A Zerops environment's own HQ row (`hq_environment`), which a Stage's removal names so HQ
   * removes the Stage the person reviewed; its `id` stays its project's. Absent for a production on Git.
   */
  environmentId: Schema.optionalKey(Schema.String),
  /** Its newest jobs, newest first, and each service's newest live one where it is older. */
  jobs: Schema.Array(HqNavigationJob),
  /** A production's: where its application's newest release stands there; none before one, and for a stage. */
  release: Schema.NullOr(ReleaseRollout),
  /** Whether HQ is still bringing it up; none where HQ did not. */
  birth: Schema.NullOr(EnvironmentBirth),
  /** The services HQ stopped because its tier no longer declares them (`TierStop`); absent: none known. */
  tierStops: Schema.optionalKey(Schema.Array(TierStop)),
  /** A Zerops Stage's own source, rule and selection (`hqStage`); absent on a production. */
  stage: Schema.optionalKey(HqStage),
});
export type HqNavigationEnvironment = typeof HqNavigationEnvironment.Type;
export const HqNavigationEnvironments = Schema.Array(HqNavigationEnvironment);
export type HqNavigationEnvironments = typeof HqNavigationEnvironments.Type;
/** An environment whose target is a Git repository; its jobs are pushes. */
export const HqGitNavigationEnvironment = Schema.Struct({
  ...HqNavigationEnvironment.fields,
  target: HqDirectGitTarget,
  jobs: Schema.Array(HqPushNavigationJob),
});
export type HqGitNavigationEnvironment = typeof HqGitNavigationEnvironment.Type;
/**
 * A service's newest job in an environment, and its newest one that went live (`null`: none did),
 * as navigation's environment summary carries them: without evidence, steps or Zerops' answer.
 */
export const HqNavigationServiceJobs = Schema.Struct({
  service: Schema.String,
  latest: HqNavigationJob,
  live: Schema.NullOr(HqNavigationJob),
});
export type HqNavigationServiceJobs = typeof HqNavigationServiceJobs.Type;
/** A release's creation of services that ended failed, refused or unresolved (`creationsFailed`). */
export const HqNavigationCreationFailed = Schema.Struct({
  tag: Schema.String,
  services: Schema.Array(Schema.String),
  endedAt: Schema.NullOr(Schema.String),
});
export type HqNavigationCreationFailed = typeof HqNavigationCreationFailed.Type;
/**
 * What navigation's `deploys:<appId>` says of a Zerops environment's jobs in brief (spec/live.md,
 * Environment `services`), which only the `app-deploys` scope carries whole: each service's newest
 * job and the deploy it runs, its newest creation, whether any job has not ended and its failed
 * release creations. A Git environment has none: navigation carries its push jobs.
 */
export const HqNavigationJobsSummary = Schema.Struct({
  services: Schema.Array(HqNavigationServiceJobs),
  /** Absent: it created none. */
  delta: Schema.optionalKey(HqNavigationJob),
  inFlight: Schema.Boolean,
  creationsFailed: Schema.Array(HqNavigationCreationFailed),
});
/** Only what the menu draws and orders; commit contents, history and Work belong to detail scopes. */
const NavigationChangeRecord = Schema.Struct({
  ...HqChangeLifecycleFields,
  acceptedVersion: Schema.optionalKey(HqVersionSummary),
  /**
   * What new work may stand on, on an open change (spec/mate-link.md, startPlace): its latest
   * Accepted version (`accepted`), nothing until a person Accepts its current revision
   * (`accept_first`), or nothing as it holds several code repositories. Absent on any other.
   */
  startPlace: Schema.optionalKey(Schema.Literals(["accepted", "accept_first", "multi_repository"])),
  number: HqChange.fields.number,
  /**
   * Each repository the change touches, in its merge order: whether the selected visible revision
   * holds a head there, its pull request there, and on an open change where it merges there.
   */
  repos: Schema.Array(
    Schema.Struct({
      repo: HqChangeRepo.fields.repo,
      hasHead: Schema.Boolean,
      pullRequest: HqChangeRepo.fields.pullRequest,
      mergeRoute: HqChangeRepo.fields.mergeRoute,
    }),
  ),
  mateProjectId: HqChange.fields.mateProjectId,
  mateGone: HqChange.fields.mateGone,
  title: HqChange.fields.title,
  state: HqChange.fields.state,
  updatedAt: HqChange.fields.updatedAt,
  /** The newest comment a person left on it; absent while it has none. */
  lastComment: HqChange.fields.lastComment,
  checksGivenUp: HqChange.fields.checksGivenUp,
});
/** One application's repositories as the `repositories` scope says them, in name order. */
export const HqAppRepositories = Schema.Struct({
  id: Schema.String,
  repos: Schema.Array(
    Schema.Struct({
      name: RepoName,
      updatedAt: RepoListEntry.fields.updatedAt,
      remote: Schema.NullOr(Schema.Struct({ url: HqRemoteUrl })),
      follows: RepoListEntry.fields.follows,
      usedBytes: RepoListEntry.fields.usedBytes,
    }),
  ),
});
export type HqAppRepositories = typeof HqAppRepositories.Type;
/**
 * One Mate's project and its Mate containers, each status in Zerops' own word. `offers` is what HQ
 * takes of a container as it stands (`restart`, `stop`); absent where HQ takes neither.
 */
export const HqMateComputer = Schema.Struct({
  id: Schema.String,
  project: Schema.String,
  containers: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      status: Schema.String,
      offers: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
  ),
});
export type HqMateComputer = typeof HqMateComputer.Type;
/**
 * How much waits for the person in one other organization they used Mate in, as its Needs you would
 * count it; without a count HQ has not counted it.
 */
export const HqOtherWaits = Schema.Struct({
  id: Schema.String,
  count: Schema.optionalKey(Schema.Number),
});
export type HqOtherWaits = typeof HqOtherWaits.Type;
/** An organization the person muted, the shown one too: it says nothing while they are in another. */
export const HqMutedOrganization = Schema.Struct({ id: Schema.String });
export type HqMutedOrganization = typeof HqMutedOrganization.Type;

export const HqNewBrowser = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.optionalKey(Schema.String),
  code: Schema.NonEmptyString,
  firstUsedAt: Schema.String,
});
export type HqNewBrowser = typeof HqNewBrowser.Type;

/** One of the person's browsers that has Mate open now, the reader's own among them. */
export const HqOpenBrowser = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.optionalKey(Schema.String),
  openedAt: Schema.String,
});
export type HqOpenBrowser = typeof HqOpenBrowser.Type;
export const HqNavigationChange = NavigationChangeRecord;
export type HqNavigationChange = typeof HqNavigationChange.Type;
export const HqNavigationChanges = Schema.Array(HqNavigationChange);
/**
 * A reader's ask as navigation lists it: the Work ask, and the title of the Work it asks about, so
 * every list of asks names its work without reading that Work's row. Absent where it has none.
 */
export const HqNavigationAsk = Schema.Struct({
  ...HqWorkAsk.fields,
  title: Schema.optionalKey(Schema.String),
  /** A `take` ask: the reader's Mate the task was put for, by project id. */
  mate: Schema.optionalKey(Schema.String),
  /**
   * Who asked the reader for it, by Zerops user id: who put a task for their Mate (`take`), who
   * asked them by name to merge (`merge`), or to put merged work live (`release`).
   */
  by: Schema.optionalKey(Schema.String),
  /** The task whose ask it is, by id, where it stands under a change's key: its question, its Take. */
  task: Schema.optionalKey(Schema.String),
  /** The task's own marks as this ask was listed (`HqAppTask`): its press says them back. */
  basis: Schema.optionalKey(Schema.String),
  wordsMark: Schema.optionalKey(Schema.String),
});
export type HqNavigationAsk = typeof HqNavigationAsk.Type;
const AskEntries = Schema.Record(Schema.String, Schema.Unknown);
const readAsk = Schema.decodeUnknownOption(HqNavigationAsk);
/**
 * The reader's asks by Work key: an ask this build cannot read (a kind HQ added later) is left out,
 * never the other asks with it.
 */
export const HqNavigationAsks = AskEntries.pipe(
  Schema.decodeTo(
    Schema.Record(Schema.String, HqNavigationAsk),
    SchemaTransformation.transform<
      Readonly<Record<string, typeof HqNavigationAsk.Encoded>>,
      Readonly<Record<string, unknown>>
    >({
      decode: (entries) =>
        Object.fromEntries(
          Object.entries(entries).flatMap(([key, raw]) => {
            const ask = readAsk(raw);
            return Option.isSome(ask) ? [[key, ask.value] as const] : [];
          }),
        ),
      encode: (asks) => asks,
    }),
  ),
);
/**
 * A person's request that somebody who may release puts an application's merged work live. It ends
 * once Production runs those changes, whoever released them; everyone who reads the offer reads it.
 */
export const HqReleaseRequest = Schema.Struct({
  /** Who asked, by Zerops user id. */
  by: Schema.String,
  at: Schema.String,
  /** The changes it asks for, by number. */
  changes: Schema.Array(Schema.Int),
  /**
   * Whom it went to, and when each was (last) asked. `declinedAt`: they said not now, for themselves
   * alone; asking them again clears it. `lost`: they may no longer release.
   */
  asked: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      at: Schema.String,
      declinedAt: Schema.optionalKey(Schema.String),
      lost: Schema.optionalKey(Schema.Boolean),
    }),
  ),
});
export type HqReleaseRequest = typeof HqReleaseRequest.Type;
export const HqReleaseNext = Schema.Struct({
  ...Says.fields,
  tag: Schema.optionalKey(Schema.String),
  /** The operation that makes production, and its maker, while the word is of the first release. */
  operationId: Schema.optionalKey(Schema.String),
  by: Schema.optionalKey(Schema.String),
  wentLive: Schema.optionalKey(Schema.Struct({ tag: Schema.String, at: Schema.String })),
  /** The next release, or the one in flight, is the first its Production takes; absent where it is not. */
  first: Schema.optionalKey(Schema.Literal(true)),
  untold: Schema.Array(Schema.String),
  changes: Schema.Int,
  commits: Schema.Int,
  repos: Schema.Array(Schema.String),
  halves: Schema.Array(Schema.String),
  people: Schema.NullOr(
    Schema.Array(
      Schema.Struct({
        id: Schema.String,
        released: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
  because: Schema.Array(Schema.Struct({})),
  summaryRead: Schema.optionalKey(Schema.Literal("pending")),
  inFlight: Schema.NullOr(Schema.String),
  may: Schema.Array(
    Schema.Struct({
      act: Schema.String,
      not: Schema.optionalKey(Schema.String),
      line: Schema.optionalKey(Schema.String),
    }),
  ),
});
export type HqReleaseNext = typeof HqReleaseNext.Type;

/** Compact navigation offer; review contents and service entries remain in detail. */
export const HqNavigationReleaseOffer = Schema.Struct({
  problems: Schema.optionalKey(Schema.Array(HqProblem)),
  head: Schema.NullOr(Schema.String),
  suggestion: Schema.String,
  summary: Schema.Struct({
    // Its titles are in the application's `app-detail` (`releaseSummary`).
    changeCount: Schema.Int,
    total: Schema.Int,
    atLeast: Schema.Boolean,
  }),
  /**
   * Present, as "pending", while `summary` is not known: the offer's inputs moved and HQ has not
   * read the candidate again, or Git could not read it. `summary` then counts nothing.
   */
  summaryRead: Schema.optionalKey(Schema.Literal("pending")),
  gate: HqDecision,
  /**
   * Whether this reader may release or roll back Production at all, whatever the offer holds; a
   * closed one's `reason` is the sentence a person reads.
   */
  releaser: HqDecision,
  /**
   * Who may release now, by Zerops user id, sorted, for a reader who may not; `[]` while nobody
   * may, absent where HQ could not read it.
   */
  releasers: Schema.optionalKey(Schema.Array(Schema.String)),
  /** When each of `releasers` last released to Production; left out for who never did. */
  releasedBy: Schema.optionalKey(
    Schema.Array(Schema.Struct({ id: Schema.String, at: Schema.String })),
  ),
  /** Who asked for this release (`HqReleaseRequest`); absent for none. */
  requests: Schema.optionalKey(Schema.Array(HqReleaseRequest)),
  /**
   * This reader may ask for the release: they can't make it, and something merged waits. With a
   * request of their own standing they add people to it. Absent from an HQ that takes no requests.
   */
  mayRequest: Schema.optionalKey(Schema.Boolean),
  releaseTarget: Schema.optionalKey(HqReleaseTarget),
  inFlight: Schema.NullOr(Schema.String),
  /**
   * With a `nothing-new` gate whose merged changes are only in repositories Production does not
   * run: what Production runs, by name, and those repositories, sorted; absent otherwise.
   */
  runs: Schema.optionalKey(Schema.Array(Schema.String)),
  elsewhere: Schema.optionalKey(Schema.Array(Schema.String)),
  /**
   * With a `nothing-new` gate whose merged recipe commits change only tiers other than Production's:
   * the next release takes them along; absent otherwise.
   */
  otherTiers: Schema.optionalKey(Schema.Boolean),
  /**
   * The application's repositories: whether Production runs each, and its changes the next release
   * carries, or, where Production does not run it, those merged there.
   */
  repos: Schema.Array(
    Schema.Struct({ repo: Schema.String, inProduction: Schema.Boolean, changeCount: Schema.Int }),
  ),
  /**
   * HQ records nothing some Production part runs (no deploy receipt or push there), so its
   * candidate counts that part from the root.
   */
  fromRoot: Schema.Boolean,
});
export type HqNavigationReleaseOffer = typeof HqNavigationReleaseOffer.Type;
export const HqNavigationRelease = Schema.NullOr(HqNavigationReleaseOffer);

/** An application's intake as its menu reads it: where its tasks come from, and how many wait. */
export const HqNavigationIntake = Schema.Struct({
  ...taskSourceFields,
  repo: Schema.String,
  label: Schema.String,
  waiting: Schema.Int,
  /** It takes a public repository's issues (`HqIntakeRequest.public`); absent: it does not. */
  public: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The GitHub issue source's health from HQ's last comment attempt on an issue of `repo`; null
   * before any attempt.
   */
  health: Schema.NullOr(HqSourceHealth),
});
export type HqNavigationIntake = typeof HqNavigationIntake.Type;

/**
 * One of an application's recent rollouts as its navigation carries it: whether HQ planned it, and
 * HQ's words for what it could not ask for — what a handed-over answer (`HqDeployAnswer.rollout`)
 * ends its wait with when the rollout was planned with no job.
 */
export const HqNavigationRollout = Schema.Struct({
  id: Schema.String,
  planned: Schema.Boolean,
  note: Schema.NullOr(Schema.String),
});
export type HqNavigationRollout = typeof HqNavigationRollout.Type;

/**
 * A stage or production of an application whose project Zerops does not list to the person, by its
 * project id and tier alone: the place they ask for read access to (spec/protocol.md,
 * `hiddenEnvironments`).
 */
export const HqHiddenEnvironment = Schema.Struct({
  id: Schema.String,
  tier: Schema.Literals(["stage", "production"]),
  /** Another organization has its project now, so there is no access to ask for here. */
  elsewhere: Schema.optionalKey(Schema.Literal(true)),
});
export type HqHiddenEnvironment = typeof HqHiddenEnvironment.Type;

/**
 * One place's newest creation (`environment`, `put_live`) as an application's structure carries it
 * (mate-hq `places`): by the HQ environment name it takes ("stage", "stage-2"), present while it
 * runs, or ended failed or with needs, gone once done. Its operation is read by the client's
 * navigation family.
 */
export const HqNavigationPlace = Schema.Struct({
  name: Schema.String,
  tier: Schema.Literals(["stage", "production"]),
  operation: Schema.Unknown,
});

/**
 * When HQ recorded a navigation birth — one of an application's `births`, or the `birth:<id>`
 * record of a birth in no application — UTC at millisecond precision; its Mate's `bornAt` is the
 * same value. The birth's other fields are read by the client's navigation family.
 */
export const HqNavigationBirthStart = Schema.Struct({ startedAt: Schema.String });

/**
 * One of an application's Mates as navigation lists it (`mates`, spec/protocol.md): HQ's one list
 * of them, each once, the reader's own Chief never among them (`HqNavigationUngroupedMate` lists it).
 */
export const HqNavigationAppMate = Schema.Struct({
  /** Its birth's id where it has one, else its project's: the key it is drawn under. */
  key: Schema.String,
  /** Its project; null until its birth binds one. */
  projectId: Schema.NullOr(Schema.String),
  /** Its open birth; absent once none is open. */
  birthId: Schema.optionalKey(Schema.String),
  /** Its Mate record's mark, or while it has none its birth's plan. */
  automated: Schema.Boolean,
  /** Its birth is still open. */
  coming: Schema.Boolean,
  /** Its Mate's `bornAt`, or its birth's `startedAt`: the list's order. */
  bornAt: Schema.String,
});
export type HqNavigationAppMate = typeof HqNavigationAppMate.Type;

/**
 * One of the reader's Mates no application's `mates` lists, as navigation's organization lists it
 * (`ungroupedMates`, spec/protocol.md): every Mate HQ holds or makes in no application, and the
 * reader's own Chief wherever it stands. With the applications' lists, every Mate the reader sees,
 * once.
 */
export const HqNavigationUngroupedMate = Schema.Struct({
  ...HqNavigationAppMate.fields,
  /** The reader's own Chief; absent on every other Mate. */
  chief: Schema.optionalKey(Schema.Boolean),
});
export type HqNavigationUngroupedMate = typeof HqNavigationUngroupedMate.Type;

/**
 * An application's structure as navigation's `structure:<appId>` carries it (spec/live.md), apart
 * from its `app:<appId>`: the application fields structure owns, read from one snapshot per
 * organisation version, served with its `app:<appId>` and withdrawn `no-access` with it.
 */
export const HqNavigationStructure = Schema.Struct({
  may: Schema.optionalKey(HqProjectMay),
  id: Schema.String,
  /** When HQ created it, UTC at millisecond precision: the menu's order of applications. */
  createdAt: Schema.String,
  contents: Schema.Struct({
    empty: Schema.Boolean,
    deletingProjectIds: Schema.Array(Schema.String),
  }),
  projectIds: Schema.Array(Schema.String),
  births: Schema.Array(Schema.Unknown),
  /** Its Mates, once each, oldest first: every Mate HQ places in it and every Mate being made. */
  mates: Schema.Array(HqNavigationAppMate),
  /**
   * Who merges its changes, present only where it limits that (`HqMergers`): the organization's
   * Owner and Admins, and the people it names. Absent, or null: whoever may push merges.
   */
  mergers: Schema.optionalKey(Schema.NullOr(HqMergers)),
  /**
   * The hostname of its front door, the service people open, as `front-door.yaml` on its recipe's
   * `main` names it (mate-hq `spec/structure.md`). Absent: it names none.
   */
  frontDoor: Schema.optionalKey(Schema.String),
  ...HqApplicationModes.fields,
  /** Its stages and productions the person's token does not reach; absent: none. */
  hiddenEnvironments: Schema.optionalKey(Schema.Array(HqHiddenEnvironment)),
  /** Each place's own creation, oldest accepted first (`HqNavigationPlace`); absent: none. */
  places: Schema.optionalKey(Schema.Array(HqNavigationPlace)),
});
export type HqNavigationStructure = typeof HqNavigationStructure.Type;

export const HqNavigationApp = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});
export type HqNavigationApp = typeof HqNavigationApp.Type;
/**
 * An application's environments and recent rollouts, as navigation's `deploys:<appId>` carries them
 * (spec/live.md), apart from its `app:<appId>`: served with it and withdrawn `no-access` with it.
 */
export const HqNavigationAppDeploys = Schema.Struct({
  id: Schema.String,
  environments: HqNavigationEnvironments,
  /**
   * Its recent rollouts, newest first, to whoever reads its environments. A rollout not listed: not
   * known, never planned.
   */
  rollouts: Schema.optionalKey(Schema.Array(HqNavigationRollout)),
});
export type HqNavigationAppDeploys = typeof HqNavigationAppDeploys.Type;
/**
 * An application's Board as its card shows it (mate-hq `spec/live.md`, `card`): how many of its
 * tasks stand in each of the card's two lanes, and the first of each in the Board's order, without
 * their brief, result, link and cost.
 */
export const HqBoardCard = Schema.Struct({
  making: Schema.Int,
  notStarted: Schema.Int,
  tasks: Schema.Array(HqAppTask),
});
export type HqBoardCard = typeof HqBoardCard.Type;
/**
 * An application's Board revision and task intake, as navigation's `tasks:<appId>` carries them
 * (spec/live.md), apart from its `app:<appId>`: served with it and withdrawn `no-access` with it.
 */
export const HqNavigationAppTasks = Schema.Struct({
  id: Schema.String,
  /**
   * Where the application's automated Mates take tasks from (`HqIntake`), and how many wait for
   * one of them to be free; null: nowhere.
   */
  intake: Schema.optionalKey(Schema.NullOr(HqNavigationIntake)),
  /**
   * The application's Board revision: a number HQ raises on every write to one of its tasks (a
   * put, a take, a release, a done, a stop, a hand-out, an end), so the Board and a conversation's
   * task rows read again when it moves, never on a timer. Absent before the first task move.
   */
  boardRevision: Schema.optionalKey(Schema.Int),
  /** Its Board's card; absent from an HQ that sends none, where the card reads the Board itself. */
  card: Schema.optionalKey(HqBoardCard),
});
export type HqNavigationAppTasks = typeof HqNavigationAppTasks.Type;
/**
 * One of an application's designs touched last, as HQ keeps it from the saves that reach it
 * (spec/live.md): what a project's page shows of it without reading its folder. `sha` is the
 * commit it is read at: its folder is read there, and a picture drawn of it is found again by it,
 * nothing read. Which page is its first is the web's to say (`designScreens`), never HQ's.
 */
export const HqNavigationDesign = Schema.Struct({
  /** Its folder's name under `design/`. */
  name: Schema.String,
  /** Its `design.json` name; null where it names none. */
  title: Schema.NullOr(Schema.String),
  /** When its last save that drew was made; null where none did. */
  at: Schema.NullOr(Schema.String),
  /** Who drew in that save. */
  by: Schema.Array(GitDesignHand),
  /** Only main holds it: its branch went in with a merge. */
  merged: Schema.Boolean,
  /** The commit it is read at: its branch's tip, or the last of main's that changed its folder. */
  sha: Sha,
});
export type HqNavigationDesign = typeof HqNavigationDesign.Type;
/**
 * An application's designs, as navigation's `designs:<appId>` carries them (spec/live.md), apart
 * from its `app:<appId>`: served with it and withdrawn `no-access` with it; absent until HQ has
 * derived them. `recent`: at most five, the last touched first, HQ's order.
 */
export const HqNavigationAppDesigns = Schema.Struct({
  id: Schema.String,
  /** How many designs the application holds. */
  count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  recent: Schema.Array(HqNavigationDesign),
});
export type HqNavigationAppDesigns = typeof HqNavigationAppDesigns.Type;
/**
 * An application's open changes and the reader's Work asks in it, as navigation's
 * `changes:<appId>` carries them (spec/live.md), apart from its `app:<appId>`: served with it and
 * withdrawn `no-access` with it.
 */
export const HqNavigationAppChanges = Schema.Struct({
  id: Schema.String,
  changes: HqNavigationChanges,
  /** The reader's asks by Work key, each naming its work (`HqNavigationAsk`); absent: none said. */
  asks: Schema.optionalKey(HqNavigationAsks),
});
export type HqNavigationAppChanges = typeof HqNavigationAppChanges.Type;
/**
 * An application's release offer, the reader's Put live verdict and the application's problems,
 * as navigation's `releases:<appId>` carries them (spec/live.md), apart from its `app:<appId>`:
 * served with it and withdrawn `no-access` with it.
 */
export const HqNavigationAppReleases = Schema.Struct({
  id: Schema.String,
  /** The reader's release offer; null where the reader reaches none of its projects. */
  releaseOffer: HqNavigationRelease,
  next: Schema.optionalKey(Schema.NullOr(HqReleaseNext)),
  /**
   * Whether this reader may start Put live, by the verdict its start is decided by: a closed
   * one's `reason` is the sentence a person reads (who can put it live, or that nothing is merged
   * yet) and its `code` the verdict's reason (`not_app_merger`, `nothing_merged`, …). Sent only
   * while the application has a release offer and no production; absent once a production stands.
   */
  putLive: Schema.optionalKey(HqDecision),
  /** The application's problems; empty when none. */
  problems: Schema.Array(HqProblem),
  /** What of its releases asks this reader, by key: `release`, merged work somebody asked live. */
  asks: Schema.optionalKey(HqNavigationAsks),
});
export type HqNavigationAppReleases = typeof HqNavigationAppReleases.Type;
const HqConnectionTarget = Schema.Struct({
  appId: Schema.NonEmptyString,
  repo: Schema.NonEmptyString,
  count: Schema.Int.check(Schema.isGreaterThan(0)),
  word: Schema.String,
});
export type HqConnectionTarget = typeof HqConnectionTarget.Type;

/**
 * One thing that waits for the reader (`zeropsio/mate-hq:spec/live.md` "What waits"): `kind`, `key`
 * and `need` name it within the value that carries it.
 */
export const HqWait = Schema.Struct({
  connection: Schema.optionalKey(HqConnectionTarget),
  kind: Schema.String,
  key: Schema.String,
  need: Schema.optionalKey(Schema.String),
  since: Schema.optionalKey(Schema.String),
  /** The project of the Mate that the answer is about. */
  mate: Schema.optionalKey(Schema.String),
  /** The repository whose one press frees every row of the application with the same `need` and `repo`. */
  repo: Schema.optionalKey(Schema.String),
  /** The reader first signs that Mate in. */
  signIn: Schema.optionalKey(Schema.Boolean),
  /** That Mate's project starts first. */
  stopped: Schema.optionalKey(Schema.Boolean),
  /** What it is called: a proposed schedule's name, the GitHub account Mate was added on. */
  name: Schema.optionalKey(Schema.String),
  /** Who asks for `read-access`, by user ID. */
  person: Schema.optionalKey(Schema.String),
  /** The project that `operation` acts on or that `read-access` asks to read. */
  project: Schema.optionalKey(Schema.String),
  /** The conversation of that Mate it stands in. */
  conversation: Schema.optionalKey(Schema.String),
  /** When a proposed schedule runs (`HqWaitRule`), read on its own: an odd one never drops its row. */
  rule: Schema.optionalKey(Schema.Unknown),
});
export type HqWait = typeof HqWait.Type;
/** When a proposed schedule runs, as far as its row says it. */
export const HqWaitRule = Schema.Struct({
  every: Schema.Literals(["day", "weekday", "week"]),
  /** For `week`: 0 Sunday … 6 Saturday. */
  day: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 }))),
  /** `HH:MM`, 24-hour. */
  at: Schema.String,
  /** Absent where the Mate named none: it runs in the zone of the person who makes it. */
  timeZone: Schema.optionalKey(Schema.String),
});
export type HqWaitRule = typeof HqWaitRule.Type;
/** What waits for the reader in an application (`waits:<appId>`), the sign-ins of its Mates included. */
export const HqNavigationAppWaits = Schema.Struct({
  id: Schema.String,
  rows: Schema.Array(HqWait),
});
/**
 * What waits in the organization itself (`waits`), sent to its Owners and Admins: a GitHub account
 * to accept (`installation`), a model provider's refused key (`model-key`), somebody who asks for a
 * media key for a use (`media-ask`, `<use>:<userId>`), the organisation's media key its provider
 * refuses or whose limit is reached (`media-key`, by provider);
 * and to its maker an operation that waits for their Continue (`operation`, by its id).
 */
export const HqNavigationOrgWaits = Schema.Struct({ rows: Schema.Array(HqWait) });
export const HqNavigationProject = Schema.Struct({
  may: Schema.optionalKey(HqProjectMay),
  projectId: Schema.String,
  appId: Schema.NullOr(Schema.String),
  /** The Mate's name where HQ holds one; absent otherwise, a blank name read as absent. */
  name: Schema.optionalKey(Schema.NonEmptyString),
  kind: Schema.String,
  mate: Schema.NullOr(HqNavigationMate),
  /** What HQ offers this reader on the project (`set_up_mate`); absent for none. */
  offers: Schema.optionalKey(Schema.Array(Schema.String)),
  /**
   * The variables a person said stay empty in the project, by name, never a value:
   * `<hostname>:<key>`, or the key alone in Shared, in any case; absent for none.
   */
  leftEmpty: Schema.optionalKey(Schema.Array(Schema.String)),
  person: HqPersonFacts,
});
export type HqNavigationProject = typeof HqNavigationProject.Type;
/**
 * The parts of a Mate a reader may see beside its summary, on navigation's `mate:<projectId>`
 * (HQ's `spec/live.md`): each present only where the reader may see it. Whatever changes one of
 * them moves this key.
 */
export const HqMateParts = Schema.Struct({
  /** A null act rules out an open act that still decides the Mate's state. */
  act: Schema.optionalKey(
    Schema.NullOr(
      Schema.Literals([
        "being_deleted",
        "being_made",
        "making_stopped",
        "stopping",
        "no_computer",
        "handing_over",
        "starting",
        "restarting",
      ]),
    ),
  ),
  link: Schema.optionalKey(
    Schema.Literals([
      "up",
      "never",
      "down",
      "key_refused",
      "update",
      "restart",
      "needs_update",
      "elsewhere",
    ]),
  ),
  failedUpdate: Schema.optionalKey(Schema.NonEmptyString),
  /**
   * The Mate's lifecycle state as HQ decides it: `elsewhere`, `handing_over`, `key_refused`, `update_failed`,
   * `being_born`, `online`, `offline`, `starting` or `no_container`; absent where the reader may not
   * operate the Mate. Read as a string, so a state that HQ adds later still decodes.
   */
  state: Schema.optionalKey(Schema.String),
  /** Its address, linked now or not; absent where the reader may not open it, and before its first link. */
  origin: Schema.optionalKey(Schema.String),
  /** What the Mate waits for waits on the reader. */
  waitsOnViewer: Schema.optionalKey(Schema.Boolean),
  /** What waits for the reader on the Mate alone; absent for nothing where `core.waits` is 1. */
  waits: Schema.optionalKey(Schema.Array(HqWait)),
  /** Its results that the reader has not seen; `null` while HQ has no evidence to count them. */
  unseen: Schema.optionalKey(Schema.NullOr(Schema.Int)),
  /**
   * Login ID to the person signed in with it now, API tokens excluded: HQ's one answer to who
   * signs the Mate's agents. Absent while the organisation view does not know the Mate's project.
   */
  signedInNow: Schema.optionalKey(Schema.Record(Schema.String, ZeropsUserId)),
  /** Login ID to its latest known person, including saved history after sign-out. */
  everSignedIn: Schema.optionalKey(Schema.Record(Schema.String, ZeropsUserId)),
  /** Its work inventory as the reader may see it; absent before its first report. */
  inventoryWork: Schema.optionalKey(HqMateWork),
  /**
   * What runs for the Mate's application, its latest runs report (HQ's protocol, Runs), each run of
   * a change carrying that change; absent until the Mate's first report.
   */
  runs: Schema.optionalKey(Schema.Struct({ at: Schema.String, runs: Schema.Array(HqRun) })),
  /** Who stopped it and when, from Zerops' history. Only its owner reads it, while it is stopped. */
  stoppedBy: Schema.optionalKey(Schema.Struct({ at: Schema.String, actor: HqActivityActor })),
  visits: Schema.optionalKey(Schema.Number),
});
export type HqMateParts = typeof HqMateParts.Type;
/** Independent app-detail record values keyed by the fields below. */
export const HqAppDetailFields = {
  problems: Schema.Array(HqProblem),
  releasePrepared: Schema.NullOr(
    Schema.Struct({ candidateKey: Schema.String, readAt: Schema.String }),
  ),
  releases: Schema.Array(Release),
  repos: Schema.Array(RepoListEntry),
  /** The repositories started follows name, each by its newest start; absent for none. */
  follows: Schema.Array(HqFollowing),
  /** The repositories started connections name, each by its newest start; absent for none. */
  connects: Schema.Array(HqConnecting),
  "recipe:mate": RecipeTierResponse,
  "recipe:stage": RecipeTierResponse,
  "recipe:production": RecipeTierResponse,
  changes: Schema.Array(HqChange),
  /**
   * The titles of what the application's release offer carries (wire 10), as navigation's
   * `releaseOffer.summary` carried them before: the first 20 and how many more.
   */
  releaseSummary: Schema.Struct({
    subjects: Schema.Array(Schema.String).check(Schema.isMaxLength(20)),
    more: Schema.Int,
  }),
  /** Every change a release would put live now; `pending` while HQ has not recorded them. */
  releaseChanges: Schema.Union([
    Schema.Struct({ state: Schema.Literal("pending") }),
    Schema.Struct({
      state: Schema.Literal("known"),
      changes: Schema.Array(Schema.Struct({ number: Schema.Int, title: Schema.String })),
    }),
  ]),
  /**
   * The commits a release would carry that no change landed: their number and the newest few.
   * `summaryRead: "pending"` while HQ has not read them (count 0, no commits).
   */
  releaseOutside: Schema.Struct({
    count: Schema.Int,
    commits: Schema.Array(
      Schema.Struct({
        repo: Schema.String,
        sha: Schema.String,
        subject: Schema.String,
        authorName: Schema.String,
        at: Schema.String,
      }),
    ),
    summaryRead: Schema.optionalKey(Schema.Literal("pending")),
  }),
};

export const HqAttentionScopeValue = Schema.Struct({
  health: Schema.optionalKey(Schema.NullOr(MateHealth)),
  healthState: Schema.optionalKey(Schema.Literals(["live", "stored", "none"])),
  presence: MatePresence,
  overview: Schema.NullOr(MateOverview),
  attention: Schema.NullOr(HqAttentionValue),
  attentionState: Schema.Literals(["live", "stored", "none"]),
});
export type HqAttentionScopeValue = typeof HqAttentionScopeValue.Type;
/** The navigation key of a Mate's summary: `mate:<projectId>`. */
export const HQ_MATE_SUMMARY_PREFIX = "mate";

/** HQ's own words in a Mate's summary: its presence, and whether it hears health and attention now. */
const HqMateSummaryWords = Schema.Struct({
  presence: MatePresence,
  healthState: Schema.Literals(["live", "stored", "none"]),
  attentionState: Schema.Literals(["live", "stored", "none"]),
});

/**
 * The sections of a Mate's summary that carry what the Mate sent: the sections of its report the
 * reader renders, its health and its attention, `null` where the Mate sent none.
 */
const HqMateSummarySections = {
  identity: MateSummaryIdentity,
  main: Schema.NullOr(OverviewMain),
  mainConversation: Schema.NullOr(Schema.String),
  threads: Schema.NullOr(OverviewThreads),
  conversations: Schema.NullOr(NavigationConversations),
  crew: Schema.NullOr(OverviewCrew),
  logins: Schema.NullOr(OverviewLogins),
  health: Schema.NullOr(MateHealth),
  attention: Schema.NullOr(HqAttentionValue),
  // What waits for the reader, HQ's own: unsaid where nothing does.
  asks: Schema.UndefinedOr(HqMateAsks),
};
export type HqMateSummarySection = keyof typeof HqMateSummarySections;
type HqMateSummarySectionValues = {
  readonly [K in HqMateSummarySection]: (typeof HqMateSummarySections)[K]["Type"];
};

/**
 * A Mate's summary as navigation carries it to a subscription following scope positions
 * (`mate:<projectId>`), read section by section: a section this build cannot read is in
 * `unread` and absent from `sections`, so it is neither its value nor the Mate's none
 * (`null`), and it never takes its neighbours with it.
 */
export type HqMateSummary = typeof HqMateSummaryWords.Type & {
  readonly sections: Partial<HqMateSummarySectionValues>;
  readonly unread: ReadonlyArray<HqMateSummarySection>;
};

const readSummaryWords = Schema.decodeUnknownOption(HqMateSummaryWords);
const sectionReaders = Object.entries(HqMateSummarySections).map(
  ([section, schema]) =>
    [
      section as HqMateSummarySection,
      Schema.decodeUnknownOption(schema as Schema.Codec<unknown>),
    ] as const,
);

/**
 * Whether a Mate's `mate:<projectId>` carries its summary: HQ sends it, `presence` among it, only to
 * a reader who may observe the Mate; a value without it says the reader holds none.
 */
export function hqMateSummarySaid(raw: unknown): boolean {
  return typeof raw === "object" && raw !== null && "presence" in raw;
}

/** A Mate's summary, each section read on its own; `null` when HQ's own words in it are unreadable. */
export function readHqMateSummary(raw: unknown): HqMateSummary | null {
  if (typeof raw !== "object" || raw === null) return null;
  const words = readSummaryWords(raw);
  if (Option.isNone(words)) return null;
  const sent = raw as Readonly<Record<string, unknown>>;
  const sections: Partial<Record<HqMateSummarySection, unknown>> = {};
  const unread: HqMateSummarySection[] = [];
  for (const [section, read] of sectionReaders) {
    if (section === "mainConversation" && !(section in sent)) continue;
    const value = read(sent[section]);
    if (Option.isSome(value)) sections[section] = value.value;
    else unread.push(section);
  }
  return {
    ...words.value,
    sections: sections as Partial<HqMateSummarySectionValues>,
    unread,
  };
}
/** The key of a Mate's health in its attention scope, for a reader that takes health apart. */
export const HQ_ATTENTION_HEALTH_KEY = "health";
/** A Mate's health as its own value: the sample, and whether HQ hears it from the Mate now. */
export const HqAttentionHealthValue = Schema.Struct({
  health: HqAttentionScopeValue.fields.health,
  healthState: HqAttentionScopeValue.fields.healthState,
});
export type HqAttentionHealthValue = typeof HqAttentionHealthValue.Type;
