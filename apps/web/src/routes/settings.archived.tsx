import { createFileRoute } from "@tanstack/react-router";

import { ArchiveSettingsPanel } from "../components/settings/ArchiveSettings";

export const Route = createFileRoute("/settings/archived")({
  component: ArchiveSettingsPanel,
});
