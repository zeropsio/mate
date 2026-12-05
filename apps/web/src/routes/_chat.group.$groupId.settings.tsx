import { createFileRoute } from "@tanstack/react-router";

import { SettingsNext } from "~/components/settingsNext/SettingsNext";
import { settingsSearch } from "~/components/settingsNext/settingsNext.logic";
import { useGroupName } from "~/components/zerops/ZeropsGroupDetail";
import { useZeropsSession } from "~/zerops/sessionContext";

function GroupSettingsPage() {
  const { groupId } = Route.useParams();
  const { setup, place, domain } = Route.useSearch();
  const projectName = useGroupName(groupId);
  const { activeOrganization } = useZeropsSession();
  return (
    <SettingsNext
      domain={domain}
      groupId={groupId}
      organizationName={activeOrganization?.name}
      place={place}
      projectName={projectName}
      setup={setup}
    />
  );
}

export const Route = createFileRoute("/_chat/group/$groupId/settings")({
  validateSearch: settingsSearch,
  component: GroupSettingsPage,
});
