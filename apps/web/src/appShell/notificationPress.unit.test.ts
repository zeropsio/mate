import { afterEach, expect, it } from "vite-plus/test";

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
function app(waiting: unknown) {
  let pressed = waiting;
  let heard = () => {};
  const bell = {
    takePressed: async () => {
      const taken = pressed;
      pressed = null;
      return taken;
    },
    onPressed: (listener: () => void) => {
      heard = listener;
      return () => {};
    },
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { mateShell: { bell } },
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
  followShellPresses((path) => opened.push(path));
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
  followShellPresses(() => order.push("opened"));
  await settled();
  end();
  expect(order).toEqual(["opened", "folded"]);
});
