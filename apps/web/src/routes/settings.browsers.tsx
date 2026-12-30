import { createFileRoute } from "@tanstack/react-router";
import { kind } from "@t3tools/client-runtime/zerops/browserKey";
import { useEffect } from "react";
import { SettingsPageContainer } from "~/components/settings/settingsLayout";
import { useBrowsers, useBrowsersOverdue } from "~/zerops/browsers";
import { BrowserList } from "~/components/zerops/browsers/BrowserList";

export const Route = createFileRoute("/settings/browsers")({ component: BrowserSettings });

function BrowserSettings() {
  const page = useBrowsers();
  const overdue = useBrowsersOverdue(page);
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
