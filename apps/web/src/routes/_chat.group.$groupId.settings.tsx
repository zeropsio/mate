import { createFileRoute } from "@tanstack/react-router";

import { SettingsNext } from "~/components/settingsNext/SettingsNext";
import { settingsSearch } from "~/components/settingsNext/settingsNext.logic";

function GroupSettingsPage() {
  const { groupId } = Route.useParams();
  const search = Route.useSearch();
  return <SettingsNext groupId={groupId} key={groupId} search={search} />;
}

export const Route = createFileRoute("/_chat/group/$groupId/settings")({
  validateSearch: settingsSearch,
  component: GroupSettingsPage,
});
