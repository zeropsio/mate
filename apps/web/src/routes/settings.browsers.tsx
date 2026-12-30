import { createFileRoute } from "@tanstack/react-router";
import { STREAM_POLICY } from "@t3tools/client-runtime/data";
import { kind } from "@t3tools/client-runtime/zerops/browserKey";
import { SettingsPageContainer } from "~/components/settings/settingsLayout";
import { useBrowsers } from "~/zerops/browsers";
import { useHeldFor } from "~/zerops/useHeldFor";
import { BrowserList } from "~/components/zerops/browsers/BrowserList";

export const Route = createFileRoute("/settings/browsers")({ component: BrowserSettings });

function BrowserSettings() {
  const page = useBrowsers();
  const overdue = useHeldFor(
    page.reading && page.rows.length === 0,
    STREAM_POLICY.baselineTimeoutMs,
  );
  return (
    <SettingsPageContainer>
      <BrowserList page={page} windowOnly={kind() === "window"} overdue={overdue} />
    </SettingsPageContainer>
  );
}
