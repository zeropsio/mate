import { expect, it } from "vite-plus/test";
import { browsersView } from "./hqBrowsers.ts";

const phone = {
  id: "phone",
  firstUsedAt: "2026-01-01",
  lastUsedAt: "2026-01-02",
  name: "Phone",
  code: "019067",
  key: "sample",
  number: "14",
  known: false,
};
const here = { ...phone, id: "here" };
const later = { ...phone, id: "later", firstUsedAt: "2026-02-01" };
const browsers = [phone, here, later];
const standing = { id: "here", known: false };
const list = { this: "here", known: true, browsers };

// witness: packages/client-runtime/src/data/projections/hqBrowsers.ts | id === list.this || known → known
it("PJ-BROWSERCLAIMS: Only a proved known browser asks about others, newest first, and a new one shows its own code", () => {
  const view = browsersView(list, browsers, standing);
  expect(view.claims).toBe("known");
  expect(view.questions.map((q) => q.id)).toEqual(["later", "phone"]);
  expect(view.rows.map((row) => row.own)).toEqual([false, true, false]);
  expect(view.own).toBeNull();
  const fresh = browsersView({ ...list, known: false }, browsers, standing);
  expect(fresh.claims).toBe("new");
  expect(fresh.own?.id === here.id && fresh.own.code === here.code).toBe(true);
  expect(fresh.questions).toHaveLength(0);
  expect(browsersView({ ...list, known: false }, [], standing).own).toBeNull();
  for (const unread of [
    browsersView(null, browsers, standing),
    browsersView(list, browsers, null),
    browsersView(list, null, standing),
    browsersView({ known: false, browsers }, browsers, standing),
    browsersView(list, browsers, { ...standing, id: "other" }),
  ]) {
    expect(unread.claims).toBe("unread");
    expect(unread.rows.some((row) => row.own)).toBe(false);
    expect(unread.own).toBeNull();
    expect(unread.questions).toHaveLength(0);
  }
  expect(browsersView(list, [], standing).questions).toHaveLength(0);
});

// witness: packages/client-runtime/src/data/projections/hqBrowsers.ts | if (signedOutSince(row)) → if (false)
it("PJ-BROWSERGONE: A signed out browser is not asked about until it is used again", () => {
  const asked = (signedOutAt: string) =>
    browsersView(
      { ...list, browsers: [{ ...phone, signedOutAt }, here, later] },
      browsers,
      standing,
    ).questions.map((q) => q.id);
  expect(asked("2026-01-03")).toEqual(["later"]);
  expect(asked("2026-01-01")).toEqual(["later", "phone"]);
});

// witness: packages/client-runtime/src/data/projections/hqBrowsers.ts | >= Date.parse(lastUsedAt) → > 0
it("PJ-BROWSERSIGNEDOUT: A signed out browser says so until it is used again", () => {
  const at = (signedOutAt?: string) =>
    browsersView(
      { ...list, browsers: [{ ...phone, ...(signedOutAt ? { signedOutAt } : {}) }] },
      browsers,
      standing,
    ).rows[0]?.signedOutAt;
  expect(at()).toBeUndefined();
  expect(at("2026-01-03")).toBe("2026-01-03");
  expect(at("2026-01-01")).toBeUndefined();
});
