import { knownCopies } from "@t3tools/client-runtime/zerops/__fixtures__/addressFacts";
import { expect, it } from "vite-plus/test";
import { appAddresses, type AppAddressesInput } from "@t3tools/client-runtime/zerops";
import type { AddressVersion } from "@t3tools/client-runtime/zerops/mateAddresses";
import { namedAddress } from "@t3tools/client-runtime/zerops/work/placeLine";
import { addressTime } from "./browserSites.logic";

const address = {
  url: "https://web.example.com",
  service: "web",
  state: "live",
  answers: "unknown",
} as const;
// The reader's clock on the day the versions below ran.
const formatMoment = addressTime("24-hour", new Date(2026, 10, 28, 12).getTime());

function addressVersionLine(version: AddressVersion) {
  const places =
    version.role === "production" || version.role === "stage"
      ? [
          {
            ...version,
            addresses: [address],
            name: undefined,
            projectId: "place",
            versionKey: undefined,
          },
        ]
      : [];
  const sites: AppAddressesInput["mates"][number]["sites"] =
    version.role === "draft"
      ? [{ ...address, kind: "draft", version, change: { repo: "web", number: 8 } }]
      : version.role === "preview"
        ? [{ ...address, kind: "preview", standing: version.standing, observation: undefined }]
        : [];
  return appAddresses({
    places,
    mates: [
      {
        projectId: "mate",
        name: "Wren",
        sites,
        deployments: new Map(),
        copies: knownCopies({
          devServices: [
            {
              hostname: "web",
              branch: "guestbook",
              devServers: [
                {
                  name: "web",
                  status: "running",
                  url: address.url,
                  readAt: "2026-11-28T08:15:00Z",
                },
              ],
            },
          ],
        }),
      },
    ],
    services: {},
    formatMoment,
  })
    .map(namedAddress)[0]
    ?.line.join(" · ");
}

// witness: packages/client-runtime/src/zerops/appAddresses.ts | answerLine(version, answers, versionLine(version, input.formatMoment)) → [address.tab]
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
    [{ role: "production", label: "v1.4.0", at }, "Production · v1.4.0 · 08:15"],
    [{ role: "production", outside: true }, "Production · outside Mate"],
  ];
  expect(cases.map(([version]) => addressVersionLine(version))).toEqual(
    cases.map(([, line]) => line),
  );
});
