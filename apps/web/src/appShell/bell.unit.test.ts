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
  title: "Basil",
  body: "Has a question for you",
  mate: "Basil",
  kind: "input",
  orgId: "org-2",
  projectId: "project-1",
  environmentId: "env-1",
  threadId: "thread-1",
};

// witness: apps/web/src/appShell/bell.logic.ts | path: conversationPath(orgId, environmentId, threadId) → path: `/${environmentId}/${threadId}`
it("SW-BELL-OPENS: A push says what HQ worded, and its press leads to the conversation in its own organization; breaks: the press opens in the organization the browser had last.", () => {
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

// witness: apps/web/src/appShell/bell.logic.ts | tag: `release-ask:${appId}` → tag: "release-ask"
it("SW-BELL-RELEASE: A person's release request leads to that application's request in its organization, one notification per application; breaks: a browser says a Mate is waiting, or keeps an older request beside the newer one.", () => {
  const asked = {
    title: "Dana asks you to release 3 changes",
    body: "Shop",
    kind: "releaseAsk",
    orgId: "org-2",
    appId: "app-1",
    count: 3,
  };
  const ring = ringOf(asked);
  expect(ring).toEqual({
    title: "Dana asks you to release 3 changes",
    body: "Shop",
    tag: "release-ask:app-1",
    path: "/org/org-2/release-ask/app-1",
  });
  expect(ringOf({ ...asked, count: 1 }).tag).toBe(ring.tag);
  expect(organizationInPath(ring.path)).toBe("org-2");
  expect(ringOf({ ...asked, appId: undefined }).path).toBe("/");
});

// witness: apps/web/src/appShell/bell.logic.ts | tag: `merge-ask:${appId}:${String(number)}`, → tag: `merge-ask:${appId}`,
it("SW-BELL-MERGE: An ask to merge leads to that change in its organization, one notification per change; breaks: a browser says a Mate is waiting, or a second change's ask hides the first.", () => {
  const asked = {
    title: "Dana asks you to merge #12",
    body: "Shop",
    kind: "mergeAsk",
    orgId: "org-2",
    appId: "app-1",
    number: 12,
  };
  const ring = ringOf(asked);
  expect(ring).toEqual({
    title: "Dana asks you to merge #12",
    body: "Shop",
    tag: "merge-ask:app-1:12",
    path: "/org/org-2/merge-ask/app-1/12",
  });
  expect(organizationInPath(ring.path)).toBe("org-2");
  expect(ringOf({ ...asked, number: undefined }).path).toBe("/");
});

// witness: apps/web/src/appShell/bell.logic.ts | if (kind === "computerClosed") → if (kind === "computer")
it("SW-BELL-COMPUTER: A computer that closed leads to the person's computers in its own Mate and organization, one notification per Mate; breaks: a browser says a Mate is waiting, and its press shows nothing to let in.", () => {
  const closed = {
    title: "Basil can't use your computer",
    body: "Somebody connected to its server",
    kind: "computerClosed",
    orgId: "org-2",
    projectId: "project-1",
    mate: "Basil",
    reason: "mate_entered",
  };
  const ring = ringOf(closed);
  expect(ring).toEqual({
    title: "Basil can't use your computer",
    body: "Somebody connected to its server",
    tag: "computers:project-1",
    path: "/org/org-2/computers/project-1",
  });
  expect(organizationInPath(ring.path)).toBe("org-2");
  expect(ringOf({ ...closed, projectId: undefined }).path).toBe("/");
});

// witness: apps/web/src/appShell/bell.logic.ts | if (kind === "continue") → if (kind === "goOn")
it("SW-BELL-CONTINUE: An operation that waits for its person leads to what waits in its organization; breaks: its press opens another organization, or a page that does not show it.", () => {
  expect(
    ringOf({
      title: "Renaming a Mate waits for you",
      body: "Open Mate to continue it",
      kind: "continue",
      orgId: "org-2",
    }),
  ).toEqual({
    title: "Renaming a Mate waits for you",
    body: "Open Mate to continue it",
    tag: "continue:org-2",
    path: "/org/org-2/needs-you",
  });
});

// witness: apps/web/src/appShell/bell.logic.ts | typeof tag !== "string" ? null : { tag, path: needsYouPath(orgId) } → { tag, path: needsYouPath(orgId) }
it("SW-BELL-WAIT: A push about anything else that waits leads to what waits in its organization, under the tag HQ gave it; breaks: HQ's new kind opens the app's start, or one wait's notification hides another's.", () => {
  const waits = { title: "Eva wants to talk", body: "Acme", kind: "wait", orgId: "org-2" };
  expect(ringOf({ ...waits, tag: "wait:voice-ask:u-1" })).toEqual({
    title: "Eva wants to talk",
    body: "Acme",
    tag: "wait:voice-ask:u-1",
    path: "/org/org-2/needs-you",
  });
  expect(ringOf(waits).path).toBe("/");
});

// witness: apps/web/src/appShell/bell.logic.ts | const named = /^\/org\/([^/]+)(?:\/|$)/u.exec(pathname)?.[1]; → const named = /^\/org\/([^/]+)\//u.exec(pathname)?.[1];
it("SW-ORGADDRESS: An organization's own address names it with or without its trailing slash, as a conversation's address in it does, and no other address names one; breaks: a link to an organization opens the one the browser had last.", () => {
  expect(organizationInPath("/org/org-2")).toBe("org-2");
  expect(organizationInPath("/org/org-2/")).toBe("org-2");
  expect(organizationInPath("/org/org-2/env-1/thread-1")).toBe("org-2");
  expect(organizationInPath("/org/org-2/needs-you")).toBe("org-2");
  expect(organizationInPath("/org/")).toBeNull();
  expect(organizationInPath("/organizations/org-2")).toBeNull();
});

// witness: apps/web/src/appShell/bell.logic.ts | return { ...UNREAD, ...leads }; → return UNREAD;
it("SW-BELL-UNREAD: A push this build cannot read still shows a notification that opens the app, and one an older HQ sent without words still leads to its conversation; breaks: a browser takes the permission away for a push that shows nothing.", () => {
  expect(ringOf(undefined).path).toBe("/");
  expect(ringOf({ ...said, threadId: 7 }).path).toBe("/");
  expect(ringOf({ ...said, title: undefined, body: undefined })).toMatchObject({
    title: "Zerops Mate",
    body: "A Mate is waiting for you",
    path: "/org/org-2/env-1/thread-1",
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

// witness: apps/web/src/appShell/bell.logic.ts | kind === "browserConfirmed" → kind === "confirmed"
it("SW-BELL-BROWSER: A confirmation replaces the new browser notification and both open Browsers with HQ's words", () => {
  for (const kind of ["newBrowser", "browserConfirmed"]) {
    const words = { title: kind, body: "Safari" };
    const push = { ...words, kind, orgId: "org" };
    expect(ringOf({ ...push, browser: "phone" })).toEqual({
      ...words,
      tag: "browser:phone",
      path: "/settings/browsers",
    });
    expect(ringOf(push)).toEqual(ringOf(undefined));
    expect(ringOf({ ...push, browser: "" })).toEqual(ringOf(undefined));
  }
});
