/**
 * The browser's leave to show notifications, as it is now. A component reads it by the hook: read
 * straight from the global, React keeps the answer it had when the component was first drawn.
 */
import { useSyncExternalStore } from "react";

interface Browser {
  readonly Notification?: { readonly permission: NotificationPermission };
  readonly navigator: { readonly permissions?: Pick<Permissions, "query"> };
}

export const notificationPermission = (browser: Browser = globalThis): NotificationPermission =>
  browser.Notification?.permission ?? "denied";

/** Calls `hear` when the person changes it in the browser's own settings, until the result is called. */
export function onNotificationPermission(
  hear: () => void,
  browser: Browser = globalThis,
): () => void {
  let status: PermissionStatus | null = null;
  let stopped = false;
  browser.navigator.permissions?.query({ name: "notifications" }).then(
    (answer) => {
      if (stopped) return;
      status = answer;
      status.addEventListener("change", hear);
    },
    // A browser that cannot say so is read again at the next draw.
    () => undefined,
  );
  return () => {
    stopped = true;
    status?.removeEventListener("change", hear);
  };
}

export const useNotificationPermission = (): NotificationPermission =>
  useSyncExternalStore(
    onNotificationPermission,
    () => notificationPermission(),
    () => "default",
  );
