import { createFileRoute } from "@tanstack/react-router";

import { ActivitySettings } from "../components/settings/ActivitySettings";

function ActivityPage() {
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
  // `?show=everything`: what Mates, GitHub, HQ and operators did too; without it what people did.
  validateSearch: (raw: Record<string, unknown>): { show?: "everything" } =>
    raw.show === "everything" ? { show: raw.show } : {},
  component: ActivityPage,
});
