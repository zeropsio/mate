import { createFileRoute } from "@tanstack/react-router";

import { ConnectedAppsSettings } from "../components/assistants/ConnectedAppsSettings";

export const Route = createFileRoute("/settings/connected-apps")({
  component: ConnectedAppsSettings,
});
