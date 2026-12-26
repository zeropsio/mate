import { mateRecovery, type MateRecovery } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useClientSettings } from "../hooks/useSettings";
import { spokenPastTimestamp } from "../timestampFormat";
import { useAccountOrgId, useDetailDemand, useProjection } from "./ZeropsAccountData";

const NONE = Atom.make<MateRecovery>({
  standing: { kind: "unknown" },
  status: undefined,
  process: undefined,
});

export function useMateRecovery(
  projectId: string | null,
  serviceId: string | undefined,
): MateRecovery {
  const orgId = useAccountOrgId();
  const recovery = useProjection(
    mateRecovery,
    orgId === null || projectId === null ? null : { orgId, projectId, serviceId },
    NONE,
  );
  // A route opened before the roster knows its project, or beyond its page cap, needs the owner's
  // verdict by its id; a placed Mate's own row the account holds (`data/placedRows.ts`).
  useDetailDemand(
    "project",
    "project",
    orgId !== null && recovery.standing.kind === "unknown" ? projectId : null,
  );
  // Its disk and its restart are said from what the page holds (the Mate's health, HQ's link, the
  // running work); only a failure HQ's link does not outrank reads the history that names its cause.
  useDetailDemand("process", "history", recovery.lifecycle?.state === "failed" ? projectId : null);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return useMemo(() => {
    const { stoppedBy } = recovery;
    if (stoppedBy === undefined) return recovery;
    const when = spokenPastTimestamp(stoppedBy.at, timestampFormat);
    return { ...recovery, stoppedBy: { ...stoppedBy, when } };
  }, [recovery, timestampFormat]);
}
