/**
 * ProjectionThread - The row of the retired V1 projection table the shell snapshot still reads.
 *
 * @module ProjectionThreads
 */
import {
  CommandId,
  IsoDateTime,
  ModelSelection,
  NonNegativeInt,
  ProjectId,
  ProviderInteractionMode,
  RuntimeMode,
  ThreadLinkedPullRequest,
  ThreadMessagePreview,
  ThreadTitleState,
  ThreadCrewOrigin,
  ThreadId,
  ThreadUsagePauseState,
  TurnId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";

export const ProjectionThread = Schema.Struct({
  threadId: ThreadId,
  projectId: ProjectId,
  title: Schema.String,
  titleState: Schema.optional(Schema.NullOr(ThreadTitleState)),
  modelSelection: ModelSelection,
  runtimeMode: RuntimeMode,
  interactionMode: ProviderInteractionMode,
  branch: Schema.NullOr(Schema.String),
  worktreePath: Schema.NullOr(Schema.String),
  linkedPullRequest: Schema.optional(Schema.NullOr(ThreadLinkedPullRequest)),
  latestTurnId: Schema.NullOr(TurnId),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
  archivedAt: Schema.NullOr(IsoDateTime),
  settledOverride: Schema.NullOr(Schema.Literals(["settled", "active"])),
  settledAt: Schema.NullOr(IsoDateTime),
  unsettledAt: Schema.NullOr(IsoDateTime),
  snoozedUntil: Schema.NullOr(IsoDateTime),
  snoozedAt: Schema.NullOr(IsoDateTime),
  pinnedAt: Schema.NullOr(IsoDateTime),
  pinOrderKey: Schema.optional(Schema.NullOr(Schema.String)),
  activeOrderKey: Schema.optional(Schema.NullOr(Schema.String)),
  autoSettleDisabledAt: Schema.optional(Schema.NullOr(IsoDateTime)),
  titleRegenerationRequestId: Schema.optional(Schema.NullOr(CommandId)),
  titleRegenerationStartedAt: Schema.optional(Schema.NullOr(IsoDateTime)),
  latestUserMessageAt: Schema.NullOr(IsoDateTime),
  latestMessagePreview: Schema.optional(Schema.NullOr(ThreadMessagePreview)),
  latestUserMessagePreview: Schema.optional(Schema.NullOr(ThreadMessagePreview)),
  pendingApprovalCount: NonNegativeInt,
  pendingUserInputCount: NonNegativeInt,
  hasActionableProposedPlan: NonNegativeInt,
  usagePause: Schema.optional(Schema.NullOr(ThreadUsagePauseState)),
  usageAutoResumeDisabledAt: Schema.optional(Schema.NullOr(IsoDateTime)),
  crew: Schema.optional(Schema.NullOr(ThreadCrewOrigin)),
  deletedAt: Schema.NullOr(IsoDateTime),
});
export type ProjectionThread = typeof ProjectionThread.Type;
