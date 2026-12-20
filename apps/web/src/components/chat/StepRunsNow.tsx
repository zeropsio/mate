import { use } from "react";

import { useRunningNow } from "~/zerops/activity/useRunningNow";
import { useZeropsTopology } from "~/zerops/useZeropsFeeds";

import { RunningLine } from "../zerops/system/RunningLine";
import { stepRunsNow } from "./stepRunsNow.logic";
import { TimelineRowCtx } from "./timelineContext";

/**
 * Under a running Zerops call in the working row: what the platform runs now that the call
 * started, a line each, as the project's place says it ("Running now"). Nothing while the
 * platform reports nothing.
 */
export function StepRunsNow({ since }: { readonly since: string }) {
  const ctx = use(TimelineRowCtx);
  const topology = useZeropsTopology(ctx.activeThreadEnvironmentId);
  const lines = stepRunsNow(useRunningNow(topology?.project.id), since);
  if (lines.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-col gap-1 pt-1.5" data-step-runs-now="">
      {lines.map((line) => (
        <li className="min-w-0" key={line.id}>
          <RunningLine line={line} />
        </li>
      ))}
    </ul>
  );
}
