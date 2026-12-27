import { HqMateParts } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import type { CrewHost, Crewmate } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewCopyAddress, crewCopyAddresses, type AddressCrew } from "./addressCopies.ts";
import { addressAt } from "./addressFirst.ts";
import { isOpen } from "../data/projections/place/addressAnswers.ts";
import {
  appAddresses,
  mateAddressSites,
  placeAddressLines,
  type AppAddressesInput,
} from "../data/projections/place/appAddresses.ts";
import { crewTryPress } from "./crew/crewTry.ts";
import { crewSnapshotFixture } from "./crew/testing/fixtures.ts";
import { PHASE_WORDS } from "./phaseWords.ts";
import { servicesDown, type ServiceStatusWord } from "./platformStatus.ts";
import {
  classicDevRead,
  knownCopies,
  previewStageRead,
  runtimeRead,
} from "./__fixtures__/addressFacts.ts";
import {
  changeRepoLiteral,
  mateWorkLiterals,
  sitesAcceptedVersion,
  sitesDraftLiterals,
} from "./standingLiterals.ts";

const at = "2026-12-01T08:03:00.000Z";
const identity = { projectId: "sprig-wren", name: "Wren" };
const mate = { ...identity, sites: [], deployments: new Map() };
const app = {
  places: [],
  services: {},
  formatMoment: () => undefined,
} satisfies Omit<AppAddressesInput, "mates">;
const worktree = {
  repo: "web",
  host: "webdev",
  branch: "guestbook",
  head: "8cf3e7d",
  kind: "worktree",
  unsaved: 1,
  unpushed: 0,
  at,
  address: "https://guestbook.sprig.example",
} as const;
const writer: Crewmate = {
  ...crewSnapshotFixture().crewmates[1]!,
  handle: "rin",
  displayName: "Rin",
  host: "webdev",
  lane: { ...crewSnapshotFixture().crewmates[1]!.lane!, branch: "crew/rin" },
  app: { state: "running", port: 3001, url: null },
};
const dev: CrewHost = {
  host: "webdev",
  integration: null,
  claim: { state: "none", handle: null, grantWaiting: false },
  crewPorts: [{ port: 3001, routed: true }],
  served: { by: "tree" },
};
const routes = [
  { service: "api", port: 3001, url: "https://api-crew.sprig.example" },
  { service: "webdev", port: 3001, url: "https://web-crew.sprig.example" },
  { service: "webdev", port: 3000, url: "https://webdev.sprig.example" },
];
const crew = { snapshot: { hosts: [dev], crewmates: [writer] }, current: true, routes };
const joined = {
  ...worktree,
  branch: "crew/rin",
  kind: "crew-copy",
  change: 8,
  holder: { crewmate: { handle: "rin", name: "Rin" } },
} as const;

// witness: packages/client-runtime/src/zerops/mateAddresses.ts | draftDisposition(change) === "open"; → draftDisposition(change) !== "unread";
it("ZV438: Retained unattached work stays in the work pill while the address list requires an open serving Draft.", () => {
  const dev = classicDevRead.routes[0]!;
  const preview = { ...previewStageRead.route, service: "webstage" };
  const branch = classicDevRead.value.branch;
  const kept = {
    ...mateWorkLiterals.footer.lines[0],
    repo: dev.service,
    host: dev.service,
    branch,
    unsaved: 0,
    unpushed: 1,
    address: dev.url,
  };
  const { inventoryWork } = Schema.decodeUnknownSync(HqMateParts)({
    inventoryWork: { at, lines: [kept] },
  });
  const open = {
    ...sitesDraftLiterals.change,
    repos: [changeRepoLiteral(dev.service, null)],
    mateProjectId: identity.projectId,
    branch,
  };
  const accepted = {
    ...open,
    standing: { draft: null, change: { kind: "newer-work" } } as const,
    acceptedVersion: sitesAcceptedVersion,
  };
  const stopped = {
    ...open,
    standing: { ...open.standing, draft: { kind: "ready", note: "stopped" } } as const,
  };
  const copies = knownCopies({ devServices: [classicDevRead.value] });
  const places = (["stage", "production"] as const).map((role) => ({
    role,
    projectId: runtimeRead[role].project.id,
    addresses: runtimeRead[role].routes.map((route) => ({
      ...route,
      state: "live" as const,
      answers: "serves" as const,
      open: true,
    })),
    name: undefined,
    versionKey: undefined,
  }));
  const placesOf = (history: Parameters<typeof mateAddressSites>[0]["yourApp"]) => {
    const read = mateAddressSites({
      projectId: identity.projectId,
      routes: [dev, preview],
      hostnames: [dev.service, preview.service],
      controlPlane: undefined,
      pools: [],
      leases: [],
      poolPairs: [],
      copies,
      yourApp: history,
    });
    return appAddresses({
      ...app,
      places,
      mates: [
        {
          ...mate,
          ...read,
          copies,
          crewCopies: crewCopyAddresses(identity, crew, inventoryWork),
        },
      ],
    }).map(({ place }) => place);
  };
  // The stage half is the part's main's preview, as the Mate's runs name it.
  const runs = [
    {
      slot: "main",
      repo: dev.service,
      part: preview.service,
      host: preview.service,
      commit: null,
      address: preview.url,
      state: "running",
    } as const,
  ];
  for (const history of [[], [accepted], [stopped]]) {
    expect(placesOf({ history, runs, changes: undefined })).toEqual([
      "main",
      "stage",
      "production",
    ]);
  }
  expect(placesOf({ history: [open], runs, changes: undefined })).toEqual([
    "draft",
    "main",
    "stage",
    "production",
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | browserAddresses: browserAddressList(addresses, input), → browserAddresses: addresses,
it("ZV-DEVSITE: A conversation's browser lists its Mate's own dev copy at an address no Draft claims, named by its dev service and open while its dev server serves, while the application's list keeps to Drafts; breaks: a turn's part tile opens beside the chat onto a browser that does not know the Mate's dev site", () => {
  const dev = classicDevRead.routes.find(({ port }) => port === 3000)!;
  const { sites, drafts, devs } = mateAddressSites({
    projectId: identity.projectId,
    routes: classicDevRead.routes,
    hostnames: [dev.service],
    controlPlane: undefined,
    pools: [],
    leases: [],
    poolPairs: [],
    copies: knownCopies({ devServices: [classicDevRead.value] }),
    yourApp: { history: [], runs: undefined, changes: undefined },
  });
  const { addresses, browserAddresses } = placeAddressLines({
    ...app,
    mates: [
      {
        ...mate,
        sites,
        drafts,
        devs,
        copies: knownCopies({ devServices: [classicDevRead.value] }),
      },
    ],
  });
  const host = new URL(dev.url).hostname;
  expect(addressAt(addresses, host)).toBeUndefined();
  expect(addressAt(browserAddresses, host)).toMatchObject({
    kind: "dev",
    place: "draft",
    mate: identity,
    tab: `Dev · ${dev.service}`,
    open: true,
  });
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | keys.has(address.key) → keys.has(address.host)
it("ZV-COPY-ROUTES: The browser offers the crew and dev ports once each when a domain routes to both.", () => {
  const site = "https://shop.example";
  for (const [own, tree] of [
    [site, site + "/api"],
    [site + "/api", site],
  ] as const) {
    const crewCopies = crewCopyAddresses(
      identity,
      { ...crew, routes: [{ service: "webdev", port: 3001, url: own }] },
      undefined,
    );
    const devs = [own, tree].map((url) => ({ key: url, service: "webdev", url }));
    const { browserAddresses } = placeAddressLines({
      ...app,
      mates: [{ ...mate, crewCopies, devs }],
    });
    expect(browserAddresses.map(({ kind, url }) => [kind, url])).toEqual([
      ["crew", own],
      ["dev", tree],
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/addressCopies.ts | crew.routes.filter(({ service }) => service === crewmate.host) → crew.routes
it("ZV439: A running crewmate address names its attached Draft and uses its own service's crew port. Matching another service's port opens the wrong app.", () => {
  const work = { at, lines: [{ ...joined, branch: "crew/other", change: 2 }, joined] };
  const crewCopies = crewCopyAddresses(identity, crew, work);
  const drafts = [{ repos: [changeRepoLiteral(joined.repo, null)], number: joined.change }];
  const list = appAddresses({ ...app, mates: [{ ...mate, crewCopies, drafts }] });
  expect(appAddresses({ ...app, mates: [{ ...mate, crewCopies, drafts: [] }] })).toEqual([]);
  const copy = crewCopyAddress(identity, writer, crew, work);
  const address = addressAt(list, "web-crew.sprig.example");
  expect(address).toMatchObject({
    kind: "crew",
    place: "draft",
    answers: "serves",
    tab: `${PHASE_WORDS.draft} · ${writer.displayName}`,
    change: { repo: joined.repo, number: joined.change },
  });
  expect(address?.line).toEqual([
    PHASE_WORDS.draft,
    writer.displayName,
    expect.stringContaining(`#${joined.change}`),
  ]);
  expect(copy && crewTryPress(copy.tries, false, copy.address)).toMatchObject({
    kind: "open",
    address: { url: routes[1]!.url },
  });
});

// witness: packages/client-runtime/src/zerops/addressCopies.ts | crew.current ? (running ? "serves" : "empty") : "unknown" → crew.current ? "serves" : "unknown"
it("ZV440: A stopped crew app can be started but its recorded address cannot be opened. Offering a known empty crew port opens a blank app.", () => {
  const stopped = { ...writer, app: { state: "stopped", port: 3001, url: null } } as const;
  const copy = crewCopyAddress(identity, stopped, crew, undefined);
  expect(copy?.address?.answers).toBe("empty");
  expect(copy?.address && isOpen(copy.address)).toBe(false);
  expect(copy && crewTryPress(copy.tries, false, copy.address)).toEqual({ kind: "run" });
});

// witness: packages/client-runtime/src/zerops/addressCopies.ts | served?.by === "crewmate" && served.handle === crewmate.handle → served?.by === "crewmate"
it("ZV441: A crewmate can open the shared dev route once its own copy is confirmed there. Trusting only the claim can open someone else's work.", () => {
  const sharing = { ...writer, app: null };
  const reading = (handle: string): AddressCrew => ({
    ...crew,
    snapshot: {
      hosts: [
        {
          ...dev,
          claim: { state: "held", handle: writer.handle, grantWaiting: false },
          served: { by: "crewmate", handle },
        },
      ],
      crewmates: [sharing],
    },
  });
  const other = crewCopyAddress(identity, sharing, reading("another"), undefined);
  expect(other && crewTryPress(other.tries, false, other.address)).toEqual({
    kind: "off",
    why: "no-address",
  });
  const own = crewCopyAddress(identity, sharing, reading(writer.handle), undefined);
  expect(own && crewTryPress(own.tries, false, own.address)).toMatchObject({
    kind: "open",
    address: { url: routes[2]!.url },
  });
});

// witness: packages/client-runtime/src/zerops/addressCopies.ts | if (crewmate.host !== null && copyServiceDown(crewmate.host, crew.down ?? [])) running = false; →
it("ZV-CREW-DOWN: A crewmate's copy in a pool that stops offers no address, though its app last read running; breaks: Open its site leads to a container that is going", () => {
  const leased = { ...writer, host: "webpool-9" };
  const at = (status: ServiceStatusWord): AddressCrew => ({
    snapshot: { hosts: [{ ...dev, host: leased.host }], crewmates: [leased] },
    current: true,
    routes: [{ service: leased.host, port: 3001, url: "https://web-crew.sprig.example" }],
    down: servicesDown([{ name: "webpool", status }]),
  });
  expect(crewCopyAddresses(identity, at("ACTIVE"), undefined)).toHaveLength(1);
  expect(crewCopyAddresses(identity, at("STOPPING"), undefined)).toEqual([]);
});
