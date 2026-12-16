import { expect, it } from "vite-plus/test";

import {
  openAddresses,
  placeRowsOf,
  unnamedParts,
  type PlaceRowFacts,
  type PlaceRowsFacts,
} from "./place/placeRows.ts";

const site = (host: string, ownDomain = false) => ({
  url: `https://${host}`,
  open: true,
  ownDomain,
});

const place = (fields: Partial<PlaceRowFacts>): PlaceRowFacts => ({
  environmentId: "env",
  key: "project",
  projectId: undefined,
  name: "Production",
  chip: { label: "prod", state: "ok" },
  since: "2026-12-02T10:12:00Z",
  down: [],
  served: undefined,
  change: undefined,
  failure: undefined,
  open: [],
  shut: false,
  ...fields,
});

const facts = (fields: Partial<PlaceRowsFacts>): PlaceRowsFacts => ({
  told: true,
  production: { kind: "absent" },
  stages: [],
  hidden: [],
  asked: new Set(),
  offers: { addStage: false },
  ...fields,
});

const rowOf = (read: ReturnType<typeof placeRowsOf>, kind: "stage" | "production") =>
  read.rows.find((row) => row.kind === kind);

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | projectId: facts.projectId, → projectId: undefined,
it("PJ358: A Stage's or Production's row names its project on Zerops where the reader reads it there, so the row opens it on Platform; breaks: Settings gives no way from a place to its project on Zerops", () => {
  const read = placeRowsOf(
    facts({
      production: { kind: "place", place: place({ projectId: "prodProject" }) },
      stages: [place({ environmentId: "stage", name: "Stage", projectId: undefined })],
    }),
  );
  expect(rowOf(read, "production")?.projectId).toBe("prodProject");
  expect(rowOf(read, "stage")?.projectId).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | const version = production ? facts.served : undefined; → const version = facts.served;
it("PJ309: A running Stage's row names the merged change it runs, never its commit; breaks: a Stage reads as its commit hash", () => {
  const stage = rowOf(
    placeRowsOf(
      facts({
        stages: [
          place({
            name: "stage",
            chip: { label: "stage", state: "ok" },
            served: "a2870c8",
            change: { titles: ["Build a simple Bun Kanban board"], more: 0 },
          }),
        ],
      }),
    ),
    "stage",
  );
  expect(stage?.state?.word).toBe("Running");
  expect(stage?.version).toBeUndefined();
  expect(stage?.change).toEqual({ titles: ["Build a simple Bun Kanban board"], more: 0 });
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | when: facts.served === undefined ? undefined : facts.since, → when: facts.served === undefined ? facts.since : undefined,
it("PJ310: A live Production's row says its release, what that release brought and since when it runs there, as every surface naming what runs times it; breaks: Production reads live with no release or date", () => {
  const production = rowOf(
    placeRowsOf(
      facts({
        production: {
          kind: "place",
          place: place({
            served: "v0.1.0",
            change: { titles: ["Build a simple Bun Kanban board"], more: 0 },
          }),
        },
      }),
    ),
    "production",
  );
  expect(production?.state).toEqual({ word: "Live", tone: "success", moving: false });
  expect([production?.version, production?.change, production?.when]).toEqual([
    "v0.1.0",
    { titles: ["Build a simple Bun Kanban board"], more: 0 },
    "2026-12-02T10:12:00Z",
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts |   const back = production ? facts.release?.rolledBackTo : undefined; →   const back = undefined as string | undefined;
it("PJ-ROLLEDBACK-HEAD: A Production serving a roll back says the release it went back to, never the changes that release runs as if it brought them; breaks: the header lists an older release's changes while the history beneath it says it rolled back", () => {
  const production = rowOf(
    placeRowsOf(
      facts({
        production: {
          kind: "place",
          place: place({
            served: "v0.1.15",
            change: { titles: ["Show opening hours on the shop page"], more: 7 },
            release: { rolledBackTo: "v0.1.13" },
          }),
        },
      }),
    ),
    "production",
  );
  expect([production?.version, production?.change, production?.why]).toEqual([
    "v0.1.15",
    undefined,
    "Rolled back to v0.1.13",
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | !facts.told || facts.broughtUnread === true → !facts.told
it("PJ368: Places waits for what Production's release brought before it draws Production's row, so the row does not grow by its titles when they land; breaks: Production's card grows by a line of titles a moment after Places opens and pushes every place below it down", () => {
  const served = facts({ production: { kind: "place", place: place({ served: "v0.1.0" }) } });
  expect(placeRowsOf({ ...served, broughtUnread: true }).read).toBe("reading");
  expect(placeRowsOf(served).read).toBe("known");
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | failed: rows.some(({ state }) => state?.tone === "danger") → failed: rows.some(({ state }) => state?.tone === "warning")
it("PJ311: A failed release puts HQ's words for it in the row's cause, in danger, and the card that holds the rows is failed; breaks: a failed Production reads calm or its card stays calm", () => {
  const read = placeRowsOf(
    facts({
      production: {
        kind: "place",
        place: place({
          chip: { label: "prod", state: "failed" },
          served: "v1.0.7",
          failure: {
            tag: "v1.0.7",
            kind: "deploy-failed",
            at: undefined,
            error: "The app didn't answer on port 3000",
            services: ["app"],
          },
        }),
      },
    }),
  );
  const production = rowOf(read, "production");
  expect(production?.state?.tone).toBe("danger");
  expect(production?.cause).toBe("The app didn't answer on port 3000");
  expect(read.failed).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | action: asked.has(id) → action: !asked.has(id)
it("PJ312: A place the reader cannot reach says it has no access and offers Ask for read access until asked, then says it was asked; breaks: an asked place offers the ask again, or an unasked one offers nothing", () => {
  const hidden = [{ id: "zit-production", tier: "production" as const }];
  const ask = rowOf(placeRowsOf(facts({ hidden })), "production");
  expect(ask?.state?.word).toBe("No access");
  expect(ask?.action).toMatchObject({ kind: "askRead", offered: true });
  const asked = rowOf(
    placeRowsOf(facts({ hidden, asked: new Set(["zit-production"]) })),
    "production",
  );
  expect(asked?.action).toMatchObject({ kind: "askRead", offered: false });
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | ...open.filter(({ frontDoor }) => frontDoor === true), → ...open.filter(({ frontDoor }) => frontDoor === false),
it("PJ314: A place's row shows the address people open there first, the rest in the place's order, and counts all its open addresses, each host once; breaks: Places shows the API's domain as the place's address while its storefront is the front door, or the count leaves addresses out", () => {
  const open = openAddresses([
    site("api.example", true),
    site("api.example", true),
    { ...site("app-2ffd-3000.prg1.zerops.app"), frontDoor: true },
    site("www.api.example", true),
    { ...site("old.example", true), open: false },
  ]);
  const production = rowOf(
    placeRowsOf(facts({ production: { kind: "place", place: place({ served: "v2", open }) } })),
    "production",
  );
  expect(production?.addresses.map(({ host }) => host)).toEqual(["app-2ffd-3000.prg1.zerops.app"]);
  expect(production?.addressCount).toBe(3);
  expect(
    openAddresses([site("b.example"), site("a.example", true)]).map(({ host }) => host),
  ).toEqual(["b.example", "a.example"]);
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | ? facts.shut → ? false
it("PJ342: A running place whose addresses all stand unanswered says they are not reachable from outside yet, never that it has none, which only a place with no address says; breaks: Places says a Stage has no public address while its page lists one", () => {
  const said = (shut: boolean) =>
    rowOf(
      placeRowsOf(
        facts({
          stages: [place({ name: "stage", chip: { label: "stage", state: "ok" }, shut })],
        }),
      ),
      "stage",
    )?.noAddress;
  expect(said(true)).toBeDefined();
  expect(said(false)).toBeDefined();
  expect(said(true)).not.toBe(said(false));
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | return parts.length > 1 ? parts : undefined; → return parts.length > 0 ? parts : undefined;
it("PJ-UNNAMEDDOOR: A place where several parts answer and none is marked where people open it says which parts answer; one part, a marked front door, or a part whose address is off says nothing; breaks: a shop with an API beside it shows the API's address as the place's and nobody is told to name the front door", () => {
  const door = (service: string, state: "live" | "pending" | "off" = "live") => ({
    service,
    state,
  });
  expect(unnamedParts([door("app"), door("api", "pending"), door("app")])).toEqual(["app", "api"]);
  expect(
    unnamedParts(
      [door("app"), door("api")].map((d, i) => (i === 0 ? { ...d, frontDoor: true as const } : d)),
    ),
  ).toBeUndefined();
  expect(unnamedParts([door("app"), door("app")])).toBeUndefined();
  expect(unnamedParts([door("app"), door("mail", "off")])).toBeUndefined();
  const production = rowOf(
    placeRowsOf(
      facts({
        production: { kind: "place", place: place({ served: "v2", unnamed: ["app", "api"] }) },
      }),
    ),
    "production",
  );
  expect(production?.unnamedDoor?.parts).toEqual(["app", "api"]);
  expect(production?.unnamedDoor?.said).toContain("app, api");
  expect(
    rowOf(
      placeRowsOf(facts({ production: { kind: "place", place: place({ served: "v2" }) } })),
      "production",
    )?.unnamedDoor,
  ).toBeUndefined();
});
