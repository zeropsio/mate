import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import { SettingsNext } from "~/components/settingsNext/SettingsNext";
import { settingsSearch } from "~/components/settingsNext/settingsNext.logic";

function GroupSettingsPage() {
  const { groupId } = Route.useParams();
  const rawSearch = Route.useSearch();
  const search = settingsSearch(rawSearch, groupId);
  const navigate = Route.useNavigate();
  useEffect(() => {
    if (rawSearch.mirror !== undefined && rawSearch.mirror !== groupId) {
      void navigate({ search: settingsSearch(rawSearch, groupId), replace: true });
    }
  }, [groupId, navigate, rawSearch]);
  return <SettingsNext groupId={groupId} key={groupId} search={search} />;
}

export const Route = createFileRoute("/_chat/group/$groupId/settings")({
  validateSearch: (raw: Record<string, unknown>) => settingsSearch(raw),
  component: GroupSettingsPage,
});
