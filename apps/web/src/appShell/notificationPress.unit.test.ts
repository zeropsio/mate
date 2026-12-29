import { afterEach, expect, it } from "vite-plus/test";

import { otherChatsNotice } from "../threadNotifications";
import { useInFront } from "../zerops/inFront";
import { followShellPresses } from "./notificationPress";

const original = Object.getOwnPropertyDescriptor(globalThis, "window");
afterEach(() => {
  if (original) Object.defineProperty(globalThis, "window", original);
  else Reflect.deleteProperty(globalThis, "window");
});

const settled = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};
const push = { title: "Finn", body: "", orgId: "org", environmentId: "env", threadId: "talk" };

/** The iPhone app around the page, started by a press of `waiting`. */
function app(waiting: unknown, onRinging?: (quiet: (conversation: string) => boolean) => void) {
  let pressed = waiting;
  let heard = () => {};
  const bell = {
    takePressed: async () => {
      const taken = pressed;
      pressed = null;
      return taken;
    },
    onRinging,
    onPressed: (listener: () => void) => {
      heard = listener;
      return () => {};
    },
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { mateShell: { bell }, location: { pathname: "/" } },
  });
  return (next: unknown) => {
    pressed = next;
    heard();
  };
}

// witness: apps/web/src/appShell/notificationPress.ts | void take(); →
it("SW-BELL-SHELL-PRESS: A press opens its conversation once, whether it started the app or came to an open one; breaks: a pressed notification opens Mate at the page left last.", async () => {
  const press = app(push);
  const opened: string[] = [];
  followShellPresses(
    (path) => opened.push(path),
    () => false,
  );
  await settled();
  expect(opened).toEqual(["/org/org/env/talk"]);
  press({ ...push, threadId: "next" });
  await settled();
  expect(opened).toEqual(["/org/org/env/talk", "/org/org/env/next"]);
});

// witness: apps/web/src/appShell/notificationPress.ts | askInFront(); →
it("SW-BELL-PRESS-OVER: A press closes the phone's menu lying over the page it opens; breaks: a person who left the menu open presses a notification and sees the menu, not the conversation.", async () => {
  app(push);
  const order: string[] = [];
  const end = useInFront.subscribe(() => order.push("folded"));
  followShellPresses(
    () => order.push("opened"),
    () => false,
  );
  await settled();
  end();
  expect(order).toEqual(["opened", "folded"]);
});

// witness: apps/web/src/appShell/notificationPress.ts | quiet() || → false ||
it("SW-BELL-NOTHING: Nothing chosen for while Mate is open keeps every banner off an open app, and a sound chosen lets them come; breaks: a person who chose Nothing gets a banner over the chat they write in.", () => {
  let asks = (_conversation: string) => false;
  app(null, (quiet) => (asks = quiet));
  let notificationMode: "off" | "sound" = "off";
  followShellPresses(
    () => {},
    () => otherChatsNotice({ inAppNotificationsEnabled: false, notificationMode }) === "off",
  );
  expect(asks("env/other")).toBe(true);
  notificationMode = "sound";
  expect(asks("env/other")).toBe(false);
});
