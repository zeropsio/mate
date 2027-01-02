import type { MateLimit, EngineRunCard, EngineCardPaging } from "@t3tools/client-runtime/data";
import type { CrewRunHere } from "@t3tools/client-runtime/zerops/crew/crews";
import type { TurnId } from "@t3tools/contracts";
import type { BoardPutHere } from "~/zerops/composerTask";
import type { LiveJobs } from "~/zerops/runSteps/liveJobs";
import type { QueuedComposerMessage } from "../../../queuedMessageStore";
import type { TimelineEntry } from "../../../session-logic";
import type { ZeropsMateIdentity } from "../../../zerops/mateIdentities";
import type { StartAskPlace } from "../../ask/startAsk.logic";
import type { BoardAskPlace } from "../../zerops/board/boardAsk.logic";
import type { GithubSendAskPlace } from "../../zerops/githubSend/githubSendAsk.logic";
import type { MirrorAskPlace } from "../../zerops/mirror/mirrorAsk.logic";
import type { OriginAskPlace } from "../../zerops/origin/originAsk.logic";
import type { ThreadEndNotice } from "../threadErrorNotice.logic";
import type { MessagesTimelineRowsCache } from "./cache";
import type { MateAway, TimelineLatestTurn, UpNextTask } from "./row";

/** A helper's finish, as the helpers panel knows it: which one, and when. */
export interface HelperFinish {
  readonly id: string;
  readonly title: string;
  readonly finishedAt: string;
  readonly failed: boolean;
  /** Its session went before it reported (a restart): the note of it is what woke the Mate. */
  readonly lost?: true;
}

export interface TimelineRowsInput {
  readonly mate?: Pick<ZeropsMateIdentity, "name" | "projectId"> | undefined;
  /**
   * The application the conversation's Mate is in: what a call that names none (a push) left or
   * was refused on is a Draft of. None while it is unread.
   */
  readonly appId?: string | undefined;
  /**
   * A crewmate's conversation: an answer to its message to another Mate goes to its Mate's main
   * conversation (the crew is its only door), so it never waits on one here.
   */
  readonly crewmate?: boolean;
  readonly limit?: MateLimit;
  /** Since when the engine summarises the earlier conversation on its own (`engineCompacting`). */
  readonly compactingSince?: number | null;
  /** The Mate is out of reach: a live card says so and its clock stands (`MateAway`). */
  readonly away?: MateAway | null;
  /** The engine's cards of the conversation's runs, by run; none while its record has not come. */
  readonly runCards: Readonly<Record<string, EngineRunCard>>;
  timelineEntries: ReadonlyArray<TimelineEntry>;
  latestTurn?: TimelineLatestTurn | null;
  runningTurnId?: TurnId | null;
  isWorking: boolean;
  activeTurnStartedAt: string | null;
  /** Messages sent during the running turn, rendered after the live rows. */
  queuedMessages?: ReadonlyArray<QueuedComposerMessage>;
  /** The tasks taken into this Mate that wait their turn, in the order they start (`upNextOnMate`). */
  upNext?: ReadonlyArray<UpNextTask>;
  /** The crews' runs that report here as cards of their own (`crewRunsIn`). */
  crewRuns?: ReadonlyArray<CrewRunHere>;
  /** The tasks the person put from here as written (`boardPutsHere`), oldest first. */
  boardPuts?: ReadonlyArray<BoardPutHere>;
  /** What happened that still holds, by id: the conversation's last rows, in this order. */
  notices?: ReadonlyArray<string>;
  /** When the person last saw this conversation, if something came since. */
  newSince?: string | null;
  /** When the loaded turns begin, while earlier ones are not loaded (`windowFrom`). */
  earlierFrom?: string | null;
  /** The dock has helpers to show after the turn. */
  afterWorkHasRows?: boolean;
  /** A failure no run shows, at the conversation's end (`threadErrorNotice`). */
  endNotice?: ThreadEndNotice | null;
  /** The background jobs the server holds live (`~/zerops/runSteps/liveJobs`): one it does not never reports. */
  liveJobs?: LiveJobs | null;
  /** The clock a running turn's last words wait against (`LAST_WORDS_GRACE_MS`). */
  nowMs?: number;
  /** When each helper finished, as the helpers panel knows it (`helperFinishesOf`). */
  helperFinishes?: ReadonlyArray<HelperFinish>;
  /** Something runs alongside the live run: its panel draws a bar (`dockDraws`). */
  alongside?: boolean;
  /**
   * The thread's provider driver: whether its calls go stale by timing
   * (`batchesByTiming`); not known, nothing does.
   */
  provider?: string | null;
  /** Account coverage and summaries, keyed by rendered card identity. */
  cardPaging?: Readonly<Record<string, EngineCardPaging>>;
  isCompacting?: boolean;
  /** Structural visibility only; streamed bytes stay at the leaf. */
  liveLines?: ReadonlyMap<string, boolean>;
  /** The origins the engine asked of the person, each by the run card it was asked in. */
  originAsks?: ReadonlyArray<OriginAskPlace>;
  /** The repositories the engine asked the person to connect to GitHub, by run card. */
  mirrorAsks?: ReadonlyArray<MirrorAskPlace>;
  /** The changes the engine asked the person to send to GitHub once, by run card. */
  githubSendAsks?: ReadonlyArray<GithubSendAskPlace>;
  startAsks?: ReadonlyArray<StartAskPlace> | undefined;
  /** The work the engine proposed for the Board, by run card. */
  boardAsks?: ReadonlyArray<BoardAskPlace>;
  /** HQ reports the Mate's work in this conversation that no Draft holds yet (`chatDraftlessWork`). */
  draftlessWork?: boolean;
  /** A builder's own pieces in its own conversation, each by when the person's message opened it. */
  builderPieces?: ReadonlyArray<{ readonly id: string; readonly createdAt: string }>;
  /** The pieces a builder was handed, in its own conversation, each by its task's id. */
  handedPieces?: ReadonlyArray<{ readonly id: string; readonly createdAt: string }>;
  /**
   * What the last derive of this conversation read and drew
   * (`createMessagesTimelineRowsCache`): a run whose reads are the same draws
   * the same, and is not read again. The rows are the same with it or without.
   */
  cache?: MessagesTimelineRowsCache;
}
