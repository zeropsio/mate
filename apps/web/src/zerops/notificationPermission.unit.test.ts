import { expect, it } from "vite-plus/test";

import { notificationPermission, onNotificationPermission } from "./notificationPermission";

// witness: apps/web/src/zerops/notificationPermission.ts | status.addEventListener("change", hear); →
it("CDS-BLOCKEDOPEN: Notifications refused while the page is open are known at once, without a reload; breaks: the page leaves a crew's question to a ring the browser no longer shows", async () => {
  const said: { permission: NotificationPermission } = { permission: "granted" };
  const status = new EventTarget();
  const browser = {
    Notification: said,
    navigator: { permissions: { query: async () => status as PermissionStatus } },
  };
  const heard: NotificationPermission[] = [];
  const stop = onNotificationPermission(() => heard.push(notificationPermission(browser)), browser);
  await Promise.resolve();
  await Promise.resolve();
  said.permission = "denied";
  status.dispatchEvent(new Event("change"));
  expect(heard).toEqual(["denied"]);
  stop();
  status.dispatchEvent(new Event("change"));
  expect(heard).toEqual(["denied"]);
});

// witness: apps/web/src/zerops/notificationPermission.ts | ?? "denied" → ?? "default"
it("CDS-NOPERMISSIONS: A browser that has no notifications counts as refusing them, and one that tells of no change breaks nothing; breaks: the page waits for a browser that will never ring", () => {
  const browser = { navigator: {} };
  expect(notificationPermission(browser)).toBe("denied");
  onNotificationPermission(() => undefined, browser)();
});
