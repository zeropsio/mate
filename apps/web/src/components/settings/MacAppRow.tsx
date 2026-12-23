import { appBasePath } from "../../basePath";
import { useReadyAppUpdate } from "../../lib/appUpdate";
import { onMac } from "../../lib/onMac";
import { Button } from "../ui/button";
import { Text } from "../ui/text";
import { Version } from "../ui/version";
import { SettingsRow } from "./settingsLayout";

/**
 * The Mac app: in it, its version and the restart that brings a newer one; in a browser on a Mac,
 * the way to get it, in a tab of its own since that page stands outside the account.
 */
export function MacAppRow() {
  const ready = useReadyAppUpdate();
  const app = window.desktopBridge;
  if (!app) {
    if (!onMac()) return null;
    return (
      <SettingsRow
        control={
          <Button
            render={<a href={`${appBasePath()}/mac`} rel="noreferrer" target="_blank" />}
            size="sm"
            variant="secondary"
          >
            Get the app
          </Button>
        }
        description="Mate in a window of its own"
        title="Mac app"
      />
    );
  }
  return (
    <SettingsRow
      title={
        <span className="inline-flex items-baseline gap-2">
          Mac app
          <Text variant="meta">
            <Version>{app.version}</Version>
          </Text>
        </span>
      }
      description={
        ready === null
          ? "New versions download by themselves"
          : `Version ${ready} is ready: restart the app to use it`
      }
      control={
        ready === null ? null : (
          <Button onClick={() => app.restartToUpdate()} size="sm" variant="secondary">
            Restart
          </Button>
        )
      }
    />
  );
}
