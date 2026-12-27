import { createFileRoute } from "@tanstack/react-router";

import { YourVoicePage } from "../components/voice/VoicePages";

export const Route = createFileRoute("/settings/your-voice")({
  component: YourVoicePage,
});
