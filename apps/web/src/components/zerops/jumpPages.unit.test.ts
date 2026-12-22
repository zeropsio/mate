import { expect, it } from "vite-plus/test";

import { findJumpPages } from "./jumpPages.ts";

const owner = { withOrganization: true, administers: true };

// witness: apps/web/src/components/settings/settingsSearch.ts | return [...titled, ...remembered]; → return titled;
it("MN-JUMPWORDS: The box finds a setting by the words people use for it, and offers a page only to who may open it; breaks: a person typing dark, invite or credit is told nothing matches", () => {
  const firstFor = (text: string, viewer = owner) => {
    const [first] = findJumpPages(text, viewer);
    return first === undefined ? undefined : [first.title, first.to, first.where];
  };
  const appearance = ["Color scheme", "/settings/appearance", "Settings · Appearance"];
  expect(firstFor("dark")).toEqual(appearance);
  expect(firstFor("dark mode")).toEqual(appearance);
  expect(firstFor("theme")).toEqual(appearance);
  expect(firstFor("sound")).toEqual([
    "When another chat needs you or finishes",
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
  expect(firstFor("credit")).toEqual(["Billing & spend", "/settings/billing", "Settings"]);
  expect(firstFor("credit", { withOrganization: true, administers: false })).toBeUndefined();
  expect(firstFor("make the logo bigger")).toBeUndefined();
});
