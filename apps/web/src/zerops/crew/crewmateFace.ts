/** A crewmate as a line names it: its face in its tint, wearing its thread's state. */
import type { CrewmateView } from "@t3tools/client-runtime/zerops/projections/crew";
import type { CrewTint } from "@t3tools/contracts";
import type { MateMarkState } from "@t3tools/shared/brand";
import { mateMarkStateForThreadStatus } from "@t3tools/shared/threadStatus";

export interface CrewmateFace {
  readonly handle: string;
  readonly name: string;
  /** `null` for someone no longer on the crew, who has no face to draw. */
  readonly tint: CrewTint | null;
  readonly face: MateMarkState;
}

/** Someone the crew no longer has, as a line names them: never by a handle. */
const GONE_NAME = "Someone who left the crew";

export function crewmateFace(handle: string, owner: CrewmateView | null): CrewmateFace {
  if (owner === null) return { handle, name: GONE_NAME, tint: null, face: "idle" };
  return {
    handle,
    name: owner.crewmate.displayName,
    tint: owner.crewmate.tint,
    face: owner.status === null ? "idle" : mateMarkStateForThreadStatus(owner.status.kind),
  };
}
