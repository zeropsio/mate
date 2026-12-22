import { createFileRoute } from "@tanstack/react-router";

import { MatesSettings } from "../components/settings/MatesSettings";

export const Route = createFileRoute("/settings/mates")({
  component: MatesSettings,
});
