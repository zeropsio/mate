import { expect, it } from "vite-plus/test";

import {
  keyBytes,
  madeForKey,
  openMessage,
  organizationInPath,
  pathToOpen,
  ringOf,
} from "./bell.logic";

const said = {
  mate: "Basil",
  kind: "input",
  orgId: "org-2",
  projectId: "project-1",
  environmentId: "env-1",
  threadId: "thread-1",
};

// witness: apps/web/src/appShell/bell.logic.ts | path: conversationPath(orgId, environmentId, threadId) → path: `/${environmentId}/${threadId}`
it("BELL-OPENS: A push names the Mate and why it waits, and its press leads to the conversation in its own organization; breaks: the press opens in the organization the browser had last.", () => {
  const ring = ringOf(said);
  expect(ring).toMatchObject({
    title: "Basil",
    body: "Has a question for you",
    tag: "env-1:thread-1",
  });
  expect(pathToOpen(openMessage(ring.path))).toBe("/org/org-2/env-1/thread-1");
  expect(organizationInPath(ring.path)).toBe("org-2");
  expect(organizationInPath("/env-1/thread-1")).toBeNull();
});

// witness: apps/web/src/appShell/bell.logic.ts | if (typeof payload !== "object" || payload === null) return UNREAD; → if (payload === null) return UNREAD;
it("BELL-UNREAD: A push this build cannot read still shows a notification that opens the app, and one of a kind it does not know still names the Mate; breaks: a browser takes the permission away for a push that shows nothing.", () => {
  expect(ringOf(undefined).path).toBe("/");
  expect(ringOf({ ...said, threadId: 7 }).path).toBe("/");
  expect(ringOf({ ...said, kind: "of-a-newer-hq" })).toMatchObject({
    title: "Basil",
    body: "Is waiting for you",
  });
});

// witness: apps/web/src/appShell/bell.logic.ts | return /^\/(?!\/)/u.test(path) ? path : null; → return path;
it("BELL-OWN-PATH: The page follows a pressed notification only within the app; breaks: a message leads the person to another site.", () => {
  expect(pathToOpen(openMessage("//elsewhere.example/a"))).toBeNull();
  expect(pathToOpen(openMessage("https://elsewhere.example"))).toBeNull();
  expect(pathToOpen({ type: "app-shell-build", path: "/a" })).toBeNull();
});

// witness: apps/web/src/appShell/bell.logic.ts | held.every((byte, at) => byte === wanted[at]) → true
it("BELL-KEY: A subscription made for another key of HQ's is told apart from one made for this one; breaks: the device stays silent after HQ's key changed.", () => {
  const key = "BPj_-w";
  expect(madeForKey(keyBytes(key).buffer, key)).toBe(true);
  expect(madeForKey(keyBytes("BPj_-g").buffer, key)).toBe(false);
  expect(madeForKey(null, key)).toBe(false);
});
