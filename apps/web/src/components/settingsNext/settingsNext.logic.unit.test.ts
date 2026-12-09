import { expect, it } from "vite-plus/test";

import { devMateLocation, settingsSearch } from "./settingsNext.logic";

// witness: apps/web/src/components/settingsNext/settingsNext.logic.ts | return { tab, place: raw.place, sub, ...(sub === "addresses" ? addressesKeys(raw) : {}) }; → return { tab, place: raw.place, sub, ...addressesKeys(raw) };
it("SNP1: The project address defaults to Overview, keeps detail keys on their tab and a sub-page only under its own Mate, place or repository, and routes a matching GitHub return to Code.", () => {
  const cases = [
    [{}, {}],
    [{ tab: "overview" }, {}],
    [{ tab: "places" }, { tab: "places" }],
    [{ tab: "mates" }, { tab: "mates" }],
    [{ tab: "access" }, { tab: "access" }],
    [{ tab: "code" }, { tab: "code" }],
    [{ tab: "unknown" }, {}],
    [
      { tab: "places", place: "stage", domain: "x" },
      { tab: "places", place: "stage" },
    ],
    [
      { tab: "places", place: "stage", sub: "addresses", domain: "x" },
      { tab: "places", place: "stage", sub: "addresses", domain: "x" },
    ],
    [
      { tab: "places", place: "stage", sub: "vault", domain: "x" },
      { tab: "places", place: "stage", sub: "vault" },
    ],
    [
      { tab: "places", place: "stage", sub: "persona" },
      { tab: "places", place: "stage" },
    ],
    [{ tab: "places", sub: "vault" }, { tab: "places" }],
    [{ tab: "code", place: "stage", domain: "x" }, { tab: "code" }],
    [{ tab: "places", domain: "x" }, { tab: "places" }],
    [
      { tab: "mates", mate: "theo" },
      { tab: "mates", mate: "theo" },
    ],
    [
      { tab: "mates", mate: "theo", sub: "tools", intent: "add-domain" },
      { tab: "mates", mate: "theo", sub: "tools" },
    ],
    [
      { tab: "mates", mate: "theo", sub: "addresses", intent: "add-domain" },
      { tab: "mates", mate: "theo", sub: "addresses", intent: "add-domain" },
    ],
    [{ tab: "mates", sub: "vault" }, { tab: "mates" }],
    [
      { tab: "code", repo: "web" },
      { tab: "code", repo: "web" },
    ],
    [
      { tab: "code", repo: "web", path: "src", place: "stage" },
      { tab: "code", repo: "web", path: "src" },
    ],
    [
      { tab: "places", place: "stage", mate: "theo" },
      { tab: "places", place: "stage" },
    ],
    [{ tab: "mates", mate: "" }, { tab: "mates" }],
    [{ ["setup"]: "mates", member: "theo", invite: true }, {}],
  ] as const;
  for (const [address, result] of cases) expect(settingsSearch(address)).toEqual(result);
  const returned = { mirror: "g1", repo: "web", "connect-seen": "10", github: "waiting" };
  expect(settingsSearch(returned, "g1")).toEqual({ tab: "code", ...returned });
  expect(settingsSearch(returned, "g2")).toEqual({});
  expect(settingsSearch({ ...returned, tab: "places", place: "stage" }, "g2")).toEqual({
    tab: "places",
    place: "stage",
  });
});

// witness: apps/web/src/components/settingsNext/settingsNext.logic.ts | search: { tab: "places" }, → search: { tab: "mates" },
it("SNP9: A Mate page's Services press opens Places, whose Dev card holds that Mate's card; breaks: the press lands on the Mates tab, or on a place page that is not there", () => {
  const press = devMateLocation("harbor");
  expect([press.to, press.params]).toEqual(["/group/$groupId/settings", { groupId: "harbor" }]);
  expect(settingsSearch(press.search, "harbor")).toEqual({ tab: "places" });
});
