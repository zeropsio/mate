import { createFileRoute } from "@tanstack/react-router";

import { HqSettings } from "../components/settings/HqSettings";

export const Route = createFileRoute("/settings/hq")({
  component: HqSettings,
});
