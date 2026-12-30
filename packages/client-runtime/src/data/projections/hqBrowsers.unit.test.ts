import { expect, it } from "vite-plus/test";
import { browserView } from "./hqBrowsers.ts";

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
  const view = browserView(list, browsers, standing);
  expect(view.claims).toBe("known");
  expect(view.questions.map((q) => q.id)).toEqual(["later", "phone"]);
  expect(view.rows.map((row) => row.own)).toEqual([false, true, false]);
  expect(view.own).toBeNull();
  const fresh = browserView({ ...list, known: false }, browsers, standing);
  expect(fresh.claims).toBe("new");
  expect(fresh.own?.id === here.id && fresh.own.code === here.code).toBe(true);
  expect(fresh.questions).toHaveLength(0);
  expect(browserView({ ...list, known: false }, [], standing).own).toBeNull();
  for (const unread of [
    browserView(null, browsers, standing),
    browserView(list, browsers, null),
    browserView(list, null, standing),
    browserView({ known: false, browsers }, browsers, standing),
    browserView(list, browsers, { ...standing, id: "other" }),
  ]) {
    expect(unread.claims).toBe("unread");
    expect(unread.rows.some((row) => row.own)).toBe(false);
    expect(unread.own).toBeNull();
    expect(unread.questions).toHaveLength(0);
  }
  expect(browserView(list, [], standing).questions).toHaveLength(0);
});
