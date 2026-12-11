/**
 * ProjectionState - The row of the retired V1 projection table the shell snapshot still reads.
 *
 * @module ProjectionState
 */
import { IsoDateTime, NonNegativeInt } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

export const ProjectionState = Schema.Struct({
  projector: Schema.String,
  lastAppliedSequence: NonNegativeInt,
  updatedAt: IsoDateTime,
});
export type ProjectionState = typeof ProjectionState.Type;
