import { expect, it } from "vite-plus/test";
import { mateAddresses, type AddressVersion } from "@t3tools/client-runtime/zerops/mateAddresses";
import { addressForSite, addressVersionLine, browserSiteGroups } from "./browserSites.logic";

// witness: apps/web/src/components/zerops/browserSites.logic.ts | URL.parse(address.url)?.origin === origin → address.url === url
it("MN302: Opening a path on a listed site gives the tab the same place as the Sites row", () => {
  const draft = "https://appdev.example.test";
  const preview = "https://appstage.example.test";
  const addresses = mateAddresses({
    services: [
      { hostname: "appdev", group: "runtimes", routes: [{ url: draft }] },
      { hostname: "appstage", group: "runtimes", routes: [{ url: preview }] },
    ],
  });
  expect(
    browserSiteGroups(addresses).map(({ key, rows }) => [
      key,
      rows.map(({ address }) => address.url),
    ]),
  ).toEqual([
    ["draft", [draft]],
    ["preview", [preview]],
  ]);
  expect(addressForSite(addresses, `${draft}/settings`)?.role).toBe("draft");
  expect(addressForSite(addresses, `${preview}/settings`)?.role).toBe("preview");
  expect(addressForSite(addresses, "https://unknown.example.test/settings")).toBeUndefined();
});

// witness: apps/web/src/components/zerops/browserSites.logic.ts | [addressRoleTitle[role], ...(version === undefined ? [] : addressVersionDetails(version))] → [addressRoleTitle[role]]
it("MN304: Each ladder address names its place and the version that runs there", () => {
  const at = new Date(2026, 10, 28, 8, 15).toISOString();
  const cases: ReadonlyArray<readonly [AddressVersion, string]> = [
    [
      { role: "draft", title: "An extra page", number: 8 },
      "Draft · An extra page · #8 · temporary",
    ],
    [
      {
        role: "preview",
        standing: {
          kind: "version",
          has: {
            phraseKey: "preview-version",
            title: "Colours",
            version: 3,
            at,
            change: {
              repo: "web",
              number: 8,
              disposition: "not-merged",
              mainMoved: false,
              earlierVersions: false,
              build: undefined,
            },
          },
        },
      },
      "Preview · Colours · version 3 · accepted 08:15",
    ],
    [
      { role: "preview", standing: { kind: "work", title: "Colours" } },
      "Preview · Colours · built while working · not accepted",
    ],
    [{ role: "preview", standing: { kind: "birth" } }, "Preview · nothing accepted yet"],
    [
      { role: "preview", standing: { kind: "unpassed", failed: true, at } },
      "Preview · did not pass · 08:15",
    ],
    [{ role: "preview", standing: { kind: "unknown" } }, "Preview"],
    [{ role: "stage", title: "Show notes by tag", at }, "Stage · Show notes by tag · merged 08:15"],
    [{ role: "production", release: "v1.4.0", at }, "Production · v1.4.0 · 08:15"],
    [{ role: "production", outside: true }, "Production · outside Mate"],
  ];
  expect(cases.map(([version]) => addressVersionLine(version))).toEqual(
    cases.map(([, line]) => line),
  );
});
