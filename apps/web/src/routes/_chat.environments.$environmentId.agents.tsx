import { createFileRoute, Navigate } from "@tanstack/react-router";
import { EnvironmentId } from "@t3tools/contracts";

import { EnvironmentAgentsPage } from "~/components/settings/AgentSettings";
import {
  agentSettingsTarget,
  mateSettingsLocation,
  type AgentSettingsTarget,
} from "~/components/settings/agentSettingsLocation";
import { Failure } from "~/components/ui/failure";
import { useEnvironmentPresentation } from "~/state/presentation";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useKnownMate } from "~/zerops/useZeropsMates";

function EnvironmentAgentsRoute() {
  const environmentId = EnvironmentId.make(Route.useParams().environmentId);
  const target = Route.useSearch();
  const navigate = Route.useNavigate();
  const mate = useKnownMate(environmentId);
  const { isReady, presentation } = useEnvironmentPresentation(environmentId);
  useMateScreenLease(mate?.projectId ?? null);
  if (mate?.groupId !== undefined && mate.projectId !== undefined) {
    return <Navigate {...mateSettingsLocation(mate.groupId, mate.projectId, target)} replace />;
  }
  if (presentation === null && isReady && mate === undefined) {
    return <Failure cause="This environment is no longer available." />;
  }
  return (
    <EnvironmentAgentsPage
      environmentId={environmentId}
      environmentLabel={mate?.name ?? presentation?.entry.target.label ?? "Environment"}
      key={environmentId}
      mateLogins={mate !== undefined && mate.automated !== true}
      onNavigate={(search, options) => void navigate({ search, ...options })}
      target={target}
    />
  );
}

export const Route = createFileRoute("/_chat/environments/$environmentId/agents")({
  validateSearch: (raw: Record<string, unknown>): AgentSettingsTarget =>
    agentSettingsTarget(raw) ?? { agents: "providers" },
  component: EnvironmentAgentsRoute,
});
