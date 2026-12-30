import { createFileRoute } from "@tanstack/react-router";
import { STREAM_POLICY } from "@t3tools/client-runtime/data";
import { kind } from "@t3tools/client-runtime/zerops/browserKey";
import { useEffect } from "react";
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
  // HQ announces new browsers only: one taken out elsewhere is gone from here when the person comes back.
  const { again, opened } = page;
  useEffect(() => {
    opened?.();
  }, [opened]);
  useEffect(() => {
    if (!again) return;
    const returned = () => {
      if (document.visibilityState === "visible") again();
    };
    window.addEventListener("focus", returned);
    document.addEventListener("visibilitychange", returned);
    return () => {
      window.removeEventListener("focus", returned);
      document.removeEventListener("visibilitychange", returned);
    };
  }, [again]);
  return (
    <SettingsPageContainer>
      <BrowserList page={page} windowOnly={kind() === "window"} overdue={overdue} />
    </SettingsPageContainer>
  );
}
