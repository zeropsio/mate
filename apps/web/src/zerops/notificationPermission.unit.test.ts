import { afterEach, expect, it, vi } from "vite-plus/test";

import { notificationPermission, onNotificationPermission } from "./notificationPermission";

afterEach(() => {
  vi.unstubAllGlobals();
});

// witness: apps/web/src/zerops/notificationPermission.ts | status.addEventListener("change", hear); →
it("RPB-BLOCKEDOPEN: Notifications refused while the page is open are known at once, without a reload; breaks: the page leaves a crew's question to a ring the browser no longer shows", async () => {
  const browser = { permission: "granted" };
  const status = new EventTarget();
  vi.stubGlobal("Notification", browser);
  vi.stubGlobal("navigator", { permissions: { query: async () => status } });
  const heard: NotificationPermission[] = [];
  const stop = onNotificationPermission(() => heard.push(notificationPermission()));
  await Promise.resolve();
  await Promise.resolve();
  browser.permission = "denied";
  status.dispatchEvent(new Event("change"));
  expect(heard).toEqual(["denied"]);
  stop();
  status.dispatchEvent(new Event("change"));
  expect(heard).toEqual(["denied"]);
});

it("RPB-NOPERMISSIONS: A browser that has no notifications counts as refusing them, and one that tells of no change breaks nothing", () => {
  vi.stubGlobal("Notification", undefined);
  vi.stubGlobal("navigator", {});
  expect(notificationPermission()).toBe("denied");
  onNotificationPermission(() => undefined)();
});
