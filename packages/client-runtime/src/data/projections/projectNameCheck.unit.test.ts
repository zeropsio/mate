import { expect, it } from "vite-plus/test";
import { projectNameCheck } from "./projectNameCheck.ts";

// witness: packages/client-runtime/src/data/projections/projectNameCheck.ts | app.name === name && app.id !== input.renaming → app.name === name
it("PJ175: A name is refused before the press exactly where HQ would refuse it: empty, over 100 characters, or held by another application HQ lists, which is named with whether the menu draws it; breaks: renaming a project to its own name is held, or a name only its case tells apart, or one HQ's unread list may hold, cannot be pressed", () => {
  const apps = [
    { id: "drawn", name: "Shop" },
    { id: "memberless", name: "Billing" },
  ];
  const check = (name: string, more: { readonly renaming?: string; readonly unread?: true } = {}) =>
    projectNameCheck({
      name,
      apps: more.unread ? undefined : apps,
      renaming: more.renaming,
      drawn: new Set(["drawn"]),
    });
  const free = { kind: "ok" };
  const shop = { kind: "taken", appId: "drawn", name: "Shop", drawn: true };
  expect([
    check("Docs"),
    check(" \t "),
    check("a".repeat(100)),
    check("a".repeat(101)),
    check("Shop"),
    check("Billing"),
    check("Shop", { renaming: "drawn" }),
    check("Billing", { renaming: "drawn" }),
    check("  Shop "),
    check("shop"),
    check("Shop", { unread: true }),
  ]).toEqual([
    free,
    { kind: "empty" },
    free,
    { kind: "too_long" },
    shop,
    { kind: "taken", appId: "memberless", name: "Billing", drawn: false },
    free,
    { kind: "taken", appId: "memberless", name: "Billing", drawn: false },
    shop,
    free,
    free,
  ]);
});
