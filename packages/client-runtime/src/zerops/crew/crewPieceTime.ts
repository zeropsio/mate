/** How long a piece of a crew's plan has taken, as every list of its pieces says it. */
import type { CrewAttention, CrewTask } from "@t3tools/contracts";

import { crewPieceRead } from "./crewPieceStands.ts";

/** Under way since then, or in after so long. */
export type CrewPieceTime = { readonly since: string } | { readonly tookMs: number };

/** Off the plan, or in: no attempt of it runs on. */
const OVER: ReadonlySet<CrewTask["state"]> = new Set(["landed", "reviewed", "discarded"]);

type Waiting = Pick<CrewAttention, "handle" | "limit">;

/** A used-up plan, or the run's stop on it, holds them: their piece stands as a paused run's does. */
const heldByPlan = (attention: ReadonlyArray<Waiting>, handle: string): boolean =>
  attention.some(
    (row) => row.limit !== undefined && (row.limit.handles ?? [row.handle]).includes(handle),
  );

/**
 * From its first attempt's start, a send-back's new one included, until it went into the Mate's
 * code; a review, until its verdict. `null` for one nobody began, one that left the plan, one not in
 * while its run stands still (`runs`), its plan holds its crewmate, another piece or its lead's word holds it, and one
 * whose Mate says no start.
 */
export function crewPieceTime(
  task: Pick<
    CrewTask,
    "owner" | "state" | "standing" | "begunAt" | "startedAt" | "landedAt" | "verdict"
  >,
  runs: boolean,
  /** What of the crew waits, whether its crewmate works all the same, and whether it waits for another piece or its lead's word. */
  crew: {
    readonly attention: ReadonlyArray<Waiting>;
    readonly works: boolean;
    readonly waits: boolean;
  } | null = null,
): CrewPieceTime | null {
  const since = task.begunAt ?? task.startedAt;
  if (since === undefined) return null;
  const stands =
    crew !== null && !crew.works && (crew.waits || heldByPlan(crew.attention, task.owner));
  const { stage, landed } = crewPieceRead(task);
  if (!OVER.has(stage)) return runs && !stands ? { since } : null;
  const end = landed ? task.landedAt : stage === "reviewed" ? (task.verdict?.at ?? null) : null;
  const tookMs = end === null ? Number.NaN : Date.parse(end) - Date.parse(since);
  return tookMs >= 0 ? { tookMs } : null;
}
