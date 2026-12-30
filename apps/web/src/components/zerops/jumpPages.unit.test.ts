import { expect, it } from "vite-plus/test";

import { findJumpPages } from "./jumpPages.ts";

const owner = { withOrganization: true, administers: true };

// witness: apps/web/src/components/zerops/jumpPages.ts | offered(item.to) && (item.id !== "notify-me-here" || viewer.notifyHere === true) → offered(item.to)
it("MN-JUMPBELL: Search offers the device switch only when its row is visible; breaks: a phone opens Notifications at a missing switch", () => {
  for (const notifyHere of [false, true]) {
    const viewer = { ...owner, notifyHere };
    const hashes = (text: string) => findJumpPages(text, viewer).map((page) => page.hash);
    expect(hashes("iphone")).toEqual(notifyHere ? ["notify-me-here"] : []);
    expect(hashes("notification")).toEqual([
      undefined,
      ...(notifyHere ? ["notify-me-here"] : []),
      "mates-that-notify",
      "other-chats",
    ]);
  }
});

// witness: apps/web/src/components/settings/settingsSearch.ts | return [...titled, ...remembered]; → return titled;
it("MN-JUMPWORDS: The box finds a setting by the words people use for it, and offers a page only to who may open it; breaks: a person typing dark, invite or credit is told nothing matches", () => {
  const firstFor = (text: string, viewer = owner) => {
    const [first] = findJumpPages(text, viewer);
    return first === undefined ? undefined : [first.title, first.to, first.where];
  };
  const appearance = ["Light or dark", "/settings/appearance", "Settings · Appearance"];
  expect(firstFor("dark")).toEqual(appearance);
  expect(firstFor("dark mode")).toEqual(appearance);
  expect(firstFor("theme")).toEqual(appearance);
  expect(firstFor("sound")).toEqual([
    "While Mate is open",
    "/settings/notifications",
    "Settings · Notifications",
  ]);
  expect(firstFor("notifications")).toEqual([
    "Notifications",
    "/settings/notifications",
    "Settings",
  ]);
  expect(firstFor("sign in")).toEqual(["Coding agents", "/settings/providers", "Settings"]);
  expect(firstFor("invite")).toEqual(["Team", "/settings/team", "Settings"]);
  expect(firstFor("credit")).toEqual(["Billing", "/settings/billing", "Settings"]);
  expect(firstFor("credit", { withOrganization: true, administers: false })).toBeUndefined();
  expect(firstFor("make the logo bigger")).toBeUndefined();
});
