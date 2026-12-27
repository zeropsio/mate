import { createFileRoute } from "@tanstack/react-router";

import { OrganizationVoicePage } from "../components/voice/VoicePages";

export const Route = createFileRoute("/settings/voice")({
  component: OrganizationVoicePage,
});
