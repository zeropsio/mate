import type { CrewHost, Crewmate } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewCopyAddress, type AddressCrew, type AddressInventory } from "./addressCopies.ts";
import { addressAt, appAddresses, offered, type AppAddressesInput } from "./appAddresses.ts";
import { crewTryPress } from "./crew/crewTry.ts";
import { crewSnapshotFixture } from "./crew/testing/fixtures.ts";
import { mateWorkRows } from "./mateWork.ts";

const at = "2026-12-01T08:03:00.000Z";
const identity = { projectId: "sprig-wren", name: "Wren" };
const mate = { ...identity, sites: [], deployments: new Map() };
const app = {
  places: [],
  services: {},
  addressTime: () => undefined,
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

// witness: packages/client-runtime/src/zerops/addressCopies.ts | report.linked && line.at === report.at → report.linked
it("ZV438: An unattached inventory address names its own branch and only a current report says it serves. A retained line would claim its server is still running.", () => {
  const kept = {
    ...worktree,
    at: "2026-12-01T07:51:00.000Z",
    branch: "search",
    address: "https://search.sprig.example",
  };
  const inventory = { work: { at, lines: [worktree, joined, kept] }, linked: true };
  const addresses = appAddresses({
    ...app,
    mates: [{ ...mate, inventory }],
  });
  expect(
    addresses.map(({ kind, place, line, answers, url }) => [kind, place, line[1], answers, url]),
  ).toEqual([
    ["copy", "draft", worktree.branch, "serves", worktree.address],
    ["copy", "draft", kept.branch, "unknown", kept.address],
  ]);
  const rows = mateWorkRows(inventory.work, [], inventory.linked, identity);
  expect(rows.notDraftYet.map(({ address }) => address)).toEqual(addresses);
});

// witness: packages/client-runtime/src/zerops/addressCopies.ts | crew.routes.filter(({ service }) => service === crewmate.host) → crew.routes
it("ZV439: A running crewmate address names its attached Draft and uses its own service's crew port. Matching another service's port opens the wrong app.", () => {
  const inventory = {
    work: { at, lines: [{ ...joined, branch: "crew/other", change: 2 }, joined] },
    linked: true,
  } satisfies AddressInventory;
  const list = appAddresses({ ...app, mates: [{ ...mate, crew, inventory }] });
  const copy = crewCopyAddress(identity, writer, crew, inventory);
  const address = addressAt(list, "web-crew.sprig.example");
  expect(address).toMatchObject({
    kind: "crew",
    place: "draft",
    answers: "serves",
    change: { repo: joined.repo, number: joined.change },
  });
  expect(address?.line.slice(1)).toEqual([
    writer.displayName,
    expect.stringContaining(`#${joined.change}`),
  ]);
  expect(copy && crewTryPress(copy.tries, false, copy.address)).toMatchObject({
    kind: "open",
    address: { url: routes[1]!.url },
  });
});

// witness: packages/client-runtime/src/zerops/addressCopies.ts | crew.current ? (running ? "serves" : "empty") : "unknown" → crew.current ? (running ? "serves" : "unknown") : "unknown"
it("ZV440: A stopped crew app can be started but its recorded address cannot be opened. Offering a known empty crew port opens a blank app.", () => {
  const stopped = { ...writer, app: { state: "stopped", port: 3001, url: null } } as const;
  const copy = crewCopyAddress(identity, stopped, crew, undefined);
  expect(copy?.address?.answers).toBe("empty");
  expect(copy?.address && offered(copy.address)).toBe(false);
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
  expect(other && crewTryPress(other.tries, false, other.address)).toBeNull();
  const own = crewCopyAddress(identity, sharing, reading(writer.handle), undefined);
  expect(own && crewTryPress(own.tries, false, own.address)).toMatchObject({
    kind: "open",
    address: { url: routes[2]!.url },
  });
});
