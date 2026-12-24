import type { EnvironmentId } from "@t3tools/contracts";
import { use } from "react";

import { useRunningNow } from "~/zerops/activity/useRunningNow";
import { useZeropsTopology } from "~/zerops/useZeropsFeeds";

import { RunningLine } from "../zerops/system/RunningLine";
import { stepRunsNow } from "./stepRunsNow.logic";
import { TimelineRowCtx } from "./timelineContext";

/** Under a running Zerops call in the working row: what the platform runs now that it started. */
export function StepRunsNow({ since }: { readonly since: string }) {
  const ctx = use(TimelineRowCtx);
  return <CallRunsNow environmentId={ctx.activeThreadEnvironmentId} since={since} />;
}

/**
 * What the platform runs now that a call started, a line each, as the project's place says it.
 * The tray draws it under the set-up's line.
 */
export function CallRunsNow({
  environmentId,
  since,
}: {
  readonly environmentId: EnvironmentId | null;
  readonly since: string;
}) {
  const topology = useZeropsTopology(environmentId);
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
