import {
  agentUsage,
  agentUsageOwner,
  computeSpend,
  dayIn,
  type AgentUsageRead,
  type ComputeSpendRead,
} from "@t3tools/client-runtime/data";
import { Link } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { ChevronRightIcon } from "lucide-react";
import { useMemo } from "react";

import { Row } from "~/components/ui/row";
import { useAccountOrgId, useDetailDemand, useProjection } from "~/zerops/accountData";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { formatUsd, projectSpendMonth, tokenSpendQuery } from "./projectSpend.logic";

const READING_COMPUTE = Atom.make<ComputeSpendRead>({ kind: "reading" });
const READING_TOKENS = Atom.make<AgentUsageRead>({ kind: "reading" });

/** The project's current month on the way to its Usage report. */
export function ProjectSpendRow({
  appId,
  projectIds,
}: {
  readonly appId: string;
  readonly projectIds: ReadonlyArray<string>;
}) {
  const orgId = useAccountOrgId();
  const now = useSecondsNowMs(false);
  const timeZone = useMemo(() => new Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const today = useMemo(() => dayIn(now, timeZone), [now, timeZone]);
  const owner = useMemo(
    () => agentUsageOwner(tokenSpendQuery(appId, today, timeZone)),
    [appId, today, timeZone],
  );
  useDetailDemand("projectSpend", undefined, orgId);
  useDetailDemand("agentUsage", undefined, owner);
  const compute = useProjection(
    computeSpend,
    orgId === null ? null : { orgId, projectIds },
    READING_COMPUTE,
  );
  const tokens = useProjection(
    agentUsage,
    orgId === null ? null : { orgId, owner },
    READING_TOKENS,
  );
  const amount = projectSpendMonth(compute, tokens, today);
  return (
    <Row
      control={<ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />}
      controlStays
      line={
        amount === undefined ? "View in Usage" : `${formatUsd(amount)} this month · View in Usage`
      }
      lineWraps
      pressable
      render={<Link search={{ app: appId }} to="/usage" />}
      setting
      size="sm"
      title="Spend"
    />
  );
}
