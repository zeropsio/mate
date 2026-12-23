/** How long a piece of a crew's plan has taken, as every list of its pieces says it. */
import type { CrewTask } from "@t3tools/contracts";

/** Under way since then, or in after so long. */
export type CrewPieceTime = { readonly since: string } | { readonly tookMs: number };

/** Off the plan, or in: no attempt of it runs on. */
const OVER: ReadonlySet<CrewTask["state"]> = new Set(["landed", "reviewed", "discarded"]);

/**
 * From its first attempt's start, a send-back's new one included, until it went into the Mate's
 * code; a review, until its verdict. `null` for one nobody began, one that left the plan, one not in
 * while its run stands still (`runs`), and one whose Mate says no start.
 */
export function crewPieceTime(
  task: Pick<CrewTask, "state" | "begunAt" | "startedAt" | "landedAt" | "verdict">,
  runs: boolean,
): CrewPieceTime | null {
  const since = task.begunAt ?? task.startedAt;
  if (since === undefined) return null;
  if (!OVER.has(task.state)) return runs ? { since } : null;
  const end =
    task.state === "landed"
      ? task.landedAt
      : task.state === "reviewed"
        ? (task.verdict?.at ?? null)
        : null;
  const tookMs = end === null ? Number.NaN : Date.parse(end) - Date.parse(since);
  return tookMs >= 0 ? { tookMs } : null;
}
