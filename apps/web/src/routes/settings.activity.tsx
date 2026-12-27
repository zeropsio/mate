import { createFileRoute } from "@tanstack/react-router";

import { ActivitySettings } from "../components/settings/ActivitySettings";
import { activitySearch } from "../components/settings/activitySettings.logic";

function ActivityRouteView() {
  const { show = "people" } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ActivitySettings
      onShow={(next) =>
        void navigate({ replace: true, search: next === "people" ? {} : { show: next } })
      }
      show={show}
    />
  );
}

export const Route = createFileRoute("/settings/activity")({
  validateSearch: activitySearch,
  component: ActivityRouteView,
});
