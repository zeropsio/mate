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
it("SW-BELL-OPENS: A push names the Mate and why it waits, and its press leads to the conversation in its own organization; breaks: the press opens in the organization the browser had last.", () => {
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

// witness: apps/web/src/appShell/bell.logic.ts | tag: `release-ask:${appId}` → tag: `release-ask:${appId}:${String(count)}`
it("SW-BELL-RELEASE: A person's release request says who asks and for how many changes, then the application, and its press leads to that application's request in its organization, one notification per application; breaks: a phone says a Mate is waiting, or keeps an older request beside the newer one.", () => {
  const asked = {
    kind: "releaseAsk",
    orgId: "org-2",
    appId: "app-1",
    asker: "Dana Hale",
    app: "Shop",
    count: 3,
  };
  const ring = ringOf(asked);
  expect(ring).toEqual({
    title: "Dana asks you to release 3 changes",
    body: "Shop",
    tag: "release-ask:app-1",
    path: "/org/org-2/release-ask/app-1",
  });
  expect(ringOf({ ...asked, count: 1 })).toMatchObject({
    title: "Dana asks you to release 1 change",
    tag: ring.tag,
  });
  expect(ringOf({ ...asked, asker: "", count: null }).title).toBe("Somebody asks you to release");
  expect(organizationInPath(ring.path)).toBe("org-2");
  expect(ringOf({ ...asked, appId: undefined }).path).toBe("/");
});

// witness: apps/web/src/appShell/bell.logic.ts | tag: `merge-ask:${appId}:${String(number)}`, → tag: `merge-ask:${appId}`,
it("SW-BELL-MERGE: An ask to merge says who asks and for which change by its number, then the application, and its press leads to that change in its organization, one notification per change; breaks: a phone says a Mate is waiting, or a second change's ask hides the first.", () => {
  const asked = {
    kind: "mergeAsk",
    orgId: "org-2",
    appId: "app-1",
    asker: "Dana Hale",
    app: "Shop",
    number: 12,
  };
  const ring = ringOf(asked);
  expect(ring).toEqual({
    title: "Dana asks you to merge #12",
    body: "Shop",
    tag: "merge-ask:app-1:12",
    path: "/org/org-2/merge-ask/app-1/12",
  });
  expect(ringOf({ ...asked, asker: "" }).title).toBe("Somebody asks you to merge #12");
  expect(organizationInPath(ring.path)).toBe("org-2");
  expect(ringOf({ ...asked, number: undefined }).path).toBe("/");
});

// witness: apps/web/src/appShell/bell.logic.ts | if (kind === "continue") return continueRing(said); →
it("SW-BELL-CONTINUE: An operation that waits for its person says which one it is and leads to its organization, one of a kind this build does not know included; breaks: a phone says a Mate is waiting, or its press opens another organization.", () => {
  const ring = ringOf({ kind: "continue", orgId: "org-2", operation: "mate_rename" });
  expect(ring).toEqual({
    title: "Renaming a Mate waits for you",
    body: "Open Mate to continue it",
    tag: "continue:org-2",
    path: "/org/org-2",
  });
  expect(ringOf({ kind: "continue", orgId: "org-2", operation: "later" })).toEqual({
    ...ring,
    title: "Something you started waits for you",
  });
});

// witness: apps/web/src/appShell/bell.logic.ts | const named = /^\/org\/([^/]+)(?:\/|$)/u.exec(pathname)?.[1]; → const named = /^\/org\/([^/]+)\//u.exec(pathname)?.[1];
it("SW-ORGADDRESS: An organization's own address names it with or without its trailing slash, as a conversation's address in it does, and no other address names one; breaks: a link to an organization opens the one the browser had last.", () => {
  expect(organizationInPath("/org/org-2")).toBe("org-2");
  expect(organizationInPath("/org/org-2/")).toBe("org-2");
  expect(organizationInPath("/org/org-2/env-1/thread-1")).toBe("org-2");
  expect(organizationInPath("/org/")).toBeNull();
  expect(organizationInPath("/organizations/org-2")).toBeNull();
});

// witness: apps/web/src/appShell/bell.logic.ts | ?? "Is waiting for you" → ?? ""
it("SW-BELL-UNREAD: A push this build cannot read still shows a notification that opens the app, and one of a kind it does not know still names the Mate; breaks: a browser takes the permission away for a push that shows nothing.", () => {
  expect(ringOf(undefined).path).toBe("/");
  expect(ringOf({ ...said, threadId: 7 }).path).toBe("/");
  expect(ringOf({ ...said, kind: "of-a-newer-hq" })).toMatchObject({
    title: "Basil",
    body: "Is waiting for you",
  });
});

// witness: apps/web/src/appShell/bell.logic.ts | return /^\/(?!\/)/u.test(path) ? path : null; → return path;
it("SW-BELL-OWN-PATH: The page follows a pressed notification only within the app; breaks: a message leads the person to another site.", () => {
  expect(pathToOpen(openMessage("//elsewhere.example/a"))).toBeNull();
  expect(pathToOpen(openMessage("https://elsewhere.example"))).toBeNull();
  expect(pathToOpen({ type: "app-shell-build", path: "/a" })).toBeNull();
});

// witness: apps/web/src/appShell/bell.logic.ts | held.every((byte, at) => byte === wanted[at]) → true
it("SW-BELL-KEY: A subscription made for another key of HQ's is told apart from one made for this one; breaks: the device stays silent after HQ's key changed.", () => {
  const key = "BPj_-w";
  expect(madeForKey(keyBytes(key).buffer, key)).toBe(true);
  expect(madeForKey(keyBytes("BPj_-g").buffer, key)).toBe(false);
  expect(madeForKey(null, key)).toBe(false);
});
