/**
 * ProjectionThreadSession - The row of the retired V1 projection table the shell snapshot still reads.
 *
 * @module ProjectionThreadSessions
 */
import {
  RuntimeMode,
  IsoDateTime,
  OrchestrationSessionStatus,
  MateInterruption,
  ProviderInstanceId,
  ThreadId,
  TurnId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";

export const ProjectionThreadSession = Schema.Struct({
  threadId: ThreadId,
  status: OrchestrationSessionStatus,
  providerName: Schema.NullOr(Schema.String),
  providerInstanceId: Schema.NullOr(ProviderInstanceId),
  runtimeMode: RuntimeMode,
  activeTurnId: Schema.NullOr(TurnId),
  lastError: Schema.NullOr(Schema.String),
  interruption: Schema.optional(Schema.NullOr(MateInterruption)),
  usageLimitResetAt: Schema.optional(Schema.NullOr(IsoDateTime)),
  updatedAt: IsoDateTime,
});
export type ProjectionThreadSession = typeof ProjectionThreadSession.Type;
