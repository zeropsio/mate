import { applicationOffers, organizationOffers } from "@t3tools/shared/zeropsOffers";
import type { PermissionFacts } from "@t3tools/shared/zeropsPermissions";
import { expect, it } from "vite-plus/test";

import { projectPageHeader, settingsSearch } from "./settingsNext.logic";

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

// witness: apps/web/src/components/settingsNext/settingsNext.logic.ts | const menu = PROJECT_MENU.filter(({ verb }) => hqOffer(viewer.org, verb).kind === "allowed").map( → const menu = PROJECT_MENU.filter(({ verb }) => hqOffer(viewer.app, verb).kind === "allowed").map(
it("SNP2: The project tab row draws the viewer’s actions and read-only state.", () => {
  const roles = [
    ["OWNER", false, ["rename", "delete"]],
    ["ADMIN", false, ["rename", "delete"]],
    ["BASIC_USER", false, []],
    ["READ_ONLY", true, []],
  ] as const;
  for (const [roleCode, readOnlyTag, menu] of roles) {
    const permissions: PermissionFacts = {
      member: { roleCode, status: "ACTIVE", canCreateProjects: false },
      project: (id) => (id === "stage" ? {} : undefined),
    };
    const viewer = {
      app: applicationOffers(permissions, {
        projectIds: ["stage"],
        placements: [],
        production: null,
      }),
      org: organizationOffers(permissions),
    };
    expect(projectPageHeader(viewer)).toEqual({
      menu,
      readOnlyTag,
    });
  }
  expect(projectPageHeader({})).toEqual({ menu: [], readOnlyTag: false });
});
