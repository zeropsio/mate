import { appBasePath } from "../../basePath";
import { useReadyAppUpdate } from "../../lib/appUpdate";
import { Button } from "../ui/button";
import { SettingsRow } from "./settingsLayout";

/** A Mac with a mouse: an iPad names itself a Mac too, and the app is not for it. */
const onMac = () => /^mac/iu.test(navigator.platform) && navigator.maxTouchPoints === 0;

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
        description="Mate in a window of its own."
        title="Mac app"
      />
    );
  }
  return (
    <SettingsRow
      title={
        <span className="inline-flex items-baseline gap-2">
          <span>Mac app</span>
          <code className="text-2xs font-medium text-muted-foreground">{app.version}</code>
        </span>
      }
      description={
        ready === null
          ? "New versions download by themselves."
          : `Version ${ready} is ready. Restart the app to use it.`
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
