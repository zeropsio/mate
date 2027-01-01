import { dayWords } from "@t3tools/shared/dateWords";
import { deployedVersion } from "../../zerops/groupRows.ts";
import { applicationPlaceFacts } from "./place/placeLine.ts";
import { stopKeyGap } from "../../zerops/flow/stopDetail.ts";
import type { GroupEnvironmentRowInput } from "../../zerops/groupDeploys.ts";
import { expect, it } from "vite-plus/test";

import {
  openAddresses,
  placeRowsOf,
  type PlaceRowFacts,
  type PlaceRowsFacts,
} from "./place/placeRows.ts";
import { frontDoorAt } from "./place/applicationPlaces.ts";
import { MATE_BAR_WORDS } from "../../zerops/mateBar.ts";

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
  readAccess: { state: "known", requests: [], answered: [] },
  nameOf: () => undefined,
  asker: { kind: "none" },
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
it("PJ309: A running Stage's row never names its commit; breaks: a Stage reads as its commit hash", () => {
  const stage = rowOf(
    placeRowsOf(
      facts({
        stages: [
          place({
            name: "stage",
            chip: { label: "stage", state: "ok" },
            served: "a2870c8",
          }),
        ],
      }),
    ),
    "stage",
  );
  expect(stage?.state?.word).toBe("Running");
  expect(stage?.version).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | when: facts.served === undefined ? undefined : facts.since, → when: facts.served === undefined ? facts.since : undefined,
it("PJ310: A live Production's row says its release and since when it runs there, as every surface naming what runs times it; breaks: Production reads live with no release or date", () => {
  const production = rowOf(
    placeRowsOf(
      facts({
        production: {
          kind: "place",
          place: place({ served: "v0.1.0" }),
        },
      }),
    ),
    "production",
  );
  expect(production?.state).toEqual({ word: "Live", tone: "success", moving: false });
  expect([production?.version, production?.when]).toEqual(["v0.1.0", "2026-12-02T10:12:00Z"]);
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts |   const back = production ? facts.release?.rolledBackTo : undefined; →   const back = undefined as string | undefined;
it("PJ-ROLLEDBACK-HEAD: A Production serving a roll back says the release it went back to; breaks: the row reads as if the release it went back to went out anew while the history beneath it says it rolled back", () => {
  const production = rowOf(
    placeRowsOf(
      facts({
        production: {
          kind: "place",
          place: place({
            served: "v0.1.15",
            release: { rolledBackTo: "v0.1.13" },
          }),
        },
      }),
    ),
    "production",
  );
  expect([production?.version, production?.why]).toEqual(["v0.1.15", "Rolled back to v0.1.13"]);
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

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | request.projectId === id → request.projectId !== id
it("PJ312: A place the reader cannot reach says it has no access and offers Ask for read access until asked, then says when they asked and who answers; breaks: an asked place draws a press that does nothing or says nothing of the ask, or an unasked one offers nothing", () => {
  const hidden = [{ id: "wiki-production", tier: "production" as const }];
  const ask = rowOf(placeRowsOf(facts({ hidden })), "production");
  expect(ask?.state?.word).toBe("No access");
  expect(ask?.why).toBeUndefined();
  expect(ask?.action).toMatchObject({ kind: "askRead", offered: true });
  const asked = rowOf(
    placeRowsOf(
      facts({
        hidden,
        readAccess: {
          state: "known",
          requests: [
            {
              id: "ask",
              projectId: "wiki-production",
              userId: "me",
              askedAt: "2026-12-01T10:00:00Z",
              may: { grant: false, decline: false },
            },
          ],
          answered: [],
        },
      }),
    ),
    "production",
  );
  expect(asked?.action).toBeUndefined();
  expect(asked?.why).toBe(
    `Asked on ${dayWords("2026-12-01T10:00:00Z", "day")}, an Owner or Admin answers`,
  );
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | ...hiddenRow(facts.projectId ?? facts.environmentId, kind, all, undefined), → ...emptyRow(facts.environmentId, kind),
it("PJ-ROW-HIDDEN-NAMED: A named place whose own read HQ refuses keeps its name and offers the same ask as an unnamed one; breaks: the row says No access with no way to ask for it", () => {
  const stage = place({
    environmentId: "wiki-stage",
    name: "Preview",
    chip: { label: "stage", state: "hidden" },
  });
  const ask = {
    id: "ask",
    projectId: "wiki-stage",
    userId: "me",
    askedAt: "2026-12-01T10:00:00Z",
    may: { grant: false, decline: false },
  };
  const row = (requests: ReadonlyArray<typeof ask>) =>
    rowOf(
      placeRowsOf(
        facts({ stages: [stage], readAccess: { state: "known", requests, answered: [] } }),
      ),
      "stage",
    );
  expect(row([])).toMatchObject({
    name: "Preview",
    state: { word: "No access" },
    action: { kind: "askRead", offered: true },
  });
  expect(row([ask])?.action).toBeUndefined();
  expect(row([ask])?.why).toContain("Asked on");
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | ...open.filter(({ frontDoor }) => frontDoor === true), → ...open.filter(({ frontDoor }) => frontDoor === false),
it("PJ314: A place's row shows the address people open there first, the rest in the place's order, and counts all its open addresses, each host once; breaks: Places shows the API's domain as the place's address while its storefront is the front door, or the count leaves addresses out", () => {
  const open = openAddresses([
    site("api.example", true),
    site("api.example", true),
    { ...site("app-44f8-3000.prg1.zerops.app"), frontDoor: true },
    site("www.api.example", true),
    { ...site("old.example", true), open: false },
  ]);
  const production = rowOf(
    placeRowsOf(facts({ production: { kind: "place", place: place({ served: "v2", open }) } })),
    "production",
  );
  expect(production?.addresses.map(({ host }) => host)).toEqual(["app-44f8-3000.prg1.zerops.app"]);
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

/** An address of `service` standing `state`, open where it is live. */
const door = (service: string, state: "live" | "pending" | "off" = "live") => ({
  service,
  state,
  open: state === "live",
});

/** Why a place holding `addresses` marks none of them, the application naming `frontDoor`. */
const unmarkedOf = (addresses: ReadonlyArray<ReturnType<typeof door>>, frontDoor?: string) =>
  frontDoorAt(addresses, frontDoor).unmarked;

/** Production's row for a place whose page says `unmarked`, read by `asker`, the reader `operates`. */
const productionRow = (
  unmarked: ReturnType<typeof unmarkedOf>,
  asker: PlaceRowsFacts["asker"] = { kind: "none" },
  operates?: boolean,
) =>
  rowOf(
    placeRowsOf(
      facts({
        production: {
          kind: "place",
          place: place({ served: "v2", unmarked, ...(operates === undefined ? {} : { operates }) }),
        },
        asker,
      }),
    ),
    "production",
  );

const nova = { kind: "mate", mateProjectId: "nova-mate", name: "Nova" } as const;

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts |       if (asker.kind === "reading") return undefined; →       if (false) return undefined;
it("PJ-DOORUNNAMED: A place where several parts answer and the application names no front door says which parts answer and offers the reader's own Mate the ask that picks it, or says who picks it to a reader with none, and says nothing while the reader's Mates are read; one part, or a marked address, says nothing; breaks: a shop with an API beside it shows the API's address as the place's and nobody is told to name the front door, or the row paints who picks it and swaps to the ask", () => {
  const unnamed = unmarkedOf([door("app"), door("api", "pending"), door("app")]);
  expect(unnamed).toEqual({ kind: "unnamed", parts: ["app", "api"] });
  expect(unmarkedOf([door("app"), door("app", "pending")])).toBeUndefined();
  expect(unmarkedOf([door("app"), door("api")], "app")).toBeUndefined();
  const asked = productionRow(unnamed, nova);
  expect(asked?.unmarkedDoor?.said).toContain("app, api");
  expect(asked?.action).toMatchObject({ kind: "askFrontDoor", offered: true });
  expect(asked?.action?.label).toContain(nova.name);
  expect(asked?.action?.ask?.mateProjectId).toBe(nova.mateProjectId);
  expect(asked?.action?.ask?.prompt).toContain("app, api");
  const alone = productionRow(unnamed);
  expect(alone?.action).toBeUndefined();
  expect(alone?.unmarkedDoor?.said.startsWith(asked?.unmarkedDoor?.said ?? "-")).toBe(true);
  expect(alone?.unmarkedDoor?.said.length).toBeGreaterThan(asked?.unmarkedDoor?.said.length ?? 0);
  const reading = productionRow(unnamed, { kind: "reading" });
  expect(reading?.unmarkedDoor).toBeUndefined();
  expect(reading?.action).toBeUndefined();
  expect(productionRow(undefined, nova)?.unmarkedDoor).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts |       facts.unmarked?.kind !== "off" →       true
it("PJ-DOORUNPUBLISHED: A place that runs the named front door only at an address turned off says the front door is not public here, never offering to pick another, and says nothing of an address not reachable yet; breaks: Stage shows several answering parts and asks the Mate to pick one, and the Mate renames the front door everywhere, or a one-part place says its address is not reachable yet beside saying it is not public", () => {
  const off = unmarkedOf([door("app", "off"), door("admin"), door("api")], "app");
  expect(off).toEqual({ kind: "off", part: "app" });
  const alone = unmarkedOf([door("app", "off")], "app");
  expect(alone).toEqual({ kind: "off", part: "app" });
  const row = productionRow(off, nova, true);
  expect(row?.unmarkedDoor?.said).toContain("app");
  expect(row?.action).toBeUndefined();
  const shut = rowOf(
    placeRowsOf(
      facts({
        production: {
          kind: "place",
          place: place({ served: "v2", unmarked: alone, operates: true, shut: true }),
        },
      }),
    ),
    "production",
  );
  expect(shut?.unmarkedDoor?.said).toContain("app");
  expect(shut?.noAddress).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts |       return operates →       return true
it("PJ-DOORPUBLISHER: A place whose front door is offered off leads a reader who may work in it to its Addresses page to publish it, tells any other reader who publishes it, and says nothing while the reader's access is read; breaks: a reader who may only read the place is offered a Publish it that fails, or the row paints one line and swaps to the other", () => {
  const off = unmarkedOf([door("app", "off"), door("api")], "app");
  const works = productionRow(off, nova, true);
  expect(works?.unmarkedDoor?.publish).toBeDefined();
  const reads = productionRow(off, nova, false);
  expect(reads?.unmarkedDoor?.publish).toBeUndefined();
  expect(reads?.unmarkedDoor?.said.startsWith(works?.unmarkedDoor?.said ?? "-")).toBe(true);
  expect(reads?.unmarkedDoor?.said.length).toBeGreaterThan(works?.unmarkedDoor?.said.length ?? 0);
  expect(productionRow(off, nova)?.unmarkedDoor).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts |     unmarked: gone ? { kind: "gone", part: frontDoor, parts } : { kind: "absent", part: frontDoor }, →     unmarked: { kind: "unnamed", parts },
it("PJ-DOORELSEWHERE: A place that does not run the named front door while several other parts answer says the front door does not run here, with nothing to publish and no ask; breaks: the place offers to pick a front door the application already names", () => {
  const absent = unmarkedOf([door("admin"), door("api")], "app");
  expect(absent).toEqual({ kind: "absent", part: "app" });
  expect(unmarkedOf([], "app")).toBeUndefined();
  const row = productionRow(absent, nova);
  expect(row?.unmarkedDoor?.said).toContain("app");
  expect(row?.unmarkedDoor?.publish).toBeUndefined();
  expect(row?.action).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts |   if (door === undefined && runsDoor) return {}; →   if (door === undefined && runsDoor && gone) return {};
it("PJ-DOORNOTUP: A place that runs its named front door with no address yet, its first deploy failed, is marked at no part, never at the one other part that answers, while a place that does not run the front door still opens at its one part; breaks: a failed first release says Live at the API's address instead of the landing page's", () => {
  expect(frontDoorAt([door("api")], "app", false, true)).toEqual({});
  expect(frontDoorAt([door("api")], "app").opened?.service).toBe("api");
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts |       (facts.unmarked?.kind === "unnamed" || facts.unmarked?.kind === "gone") && →       facts.unmarked?.kind === "unnamed" &&
it("PJ-DOORGONEASK: A place whose front door runs in no place says so and offers the reader's own Mate the same ask that picks the front door, naming the part gone and the parts that answer; breaks: a renamed storefront leaves every place saying it does not run there, with no way to pick another", () => {
  const gone = frontDoorAt([door("app"), door("api")], "shop", true).unmarked;
  expect(gone).toEqual({ kind: "gone", part: "shop", parts: ["app", "api"] });
  const row = productionRow(gone, nova);
  expect(row?.unmarkedDoor?.said).toContain("shop");
  expect(row?.unmarkedDoor?.said).not.toBe(
    productionRow(unmarkedOf([door("app"), door("api")], "shop"), nova)?.unmarkedDoor?.said,
  );
  expect(row?.action).toMatchObject({ kind: "askFrontDoor", offered: true });
  expect(row?.action?.ask?.prompt).toContain("shop");
  expect(row?.action?.ask?.prompt).toContain("app, api");
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts |   if (hiddenRemoving?.has(id) === true) →   if (false)
it("PJ-ROW-REMOVING: A place being removed says Being removed on Places, its own row and the one HQ lists hidden once its key reads the project gone; breaks: Places reads the Stage as Running, then Stage · No access · Ask for read access until Zerops ends its delete (walk of 12-20 on web 1591)", () => {
  const read = placeRowsOf(
    facts({
      stages: [
        place({
          environmentId: "s3",
          name: "Stage 3",
          projectId: "s3",
          chip: { label: "stage", state: "removing" },
        }),
      ],
      hidden: [{ id: "s4", tier: "stage" }],
      hiddenRemoving: new Set(["s4"]),
    }),
  );
  expect(
    read.rows
      .filter(({ kind }) => kind === "stage")
      .map((row) => [row.id, row.state?.word, row.action]),
  ).toEqual([
    ["s3", "Being removed", undefined],
    ["s4", "Being removed", undefined],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | facts.deleting === true ? PROJECT_BEING_DELETED : → false ? PROJECT_BEING_DELETED :
it("PJ-ROW-DELETING: Where Production is gone while HQ deletes the project, Places says the project is being deleted; breaks: the last second of a deletion reads Production · Not live yet", () => {
  const said = (deleting: boolean) =>
    rowOf(placeRowsOf(facts({ deleting })), "production")?.state?.word;
  expect([said(true), said(false)]).toEqual(["The project is being deleted.", "Not live yet"]);
});

const lacking = (restarting: boolean) => ({
  missing: [
    { id: "shared:SMTP_KEY", key: "SMTP_KEY", scope: "shared", holder: null, readers: ["web"] },
  ],
  restarting,
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | facts.chip?.lacks !== undefined && !facts.chip.lacks.restarting → facts.chip?.state === "lacking" && facts.chip.lacks !== undefined
it("PJ-STAGELACKS: A Stage missing a value says so in amber and names the value with what reads it, and says Restarting once it was given, never that it runs the merged code; breaks: a Stage whose app answers 503 for want of a key reads Running", () => {
  const row = (state: "lacking" | "restarting" | "invalid-key") => {
    const read = rowOf(
      placeRowsOf(
        facts({
          stages: [
            place({
              name: "Stage",
              chip: { label: "stage", state, lacks: lacking(state === "restarting") },
            }),
          ],
        }),
      ),
      "stage",
    );
    return [read?.state?.word, read?.state?.tone, read?.why, read?.lacks?.missing.length];
  };
  expect(row("lacking")).toEqual([
    "Missing a value",
    "warning",
    "Missing SMTP_KEY, read by web",
    1,
  ]);
  expect(row("restarting")).toEqual(["Restarting", "info", undefined, 1]);
  expect(row("invalid-key").slice(2)).toEqual(["Missing SMTP_KEY, read by web", 1]);
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | !production && chip?.state === "changed" → chip?.state === "changed"
it("PJ-STAGEBYHAND: A running Stage whose service runs a version put there by hand says so on its row and at its step of the Board's drawing, and Production's row does not; breaks: the Board says the Stage runs the merged code while Zerops runs another version", () => {
  const row = (kind: "stage" | "production") => {
    const read = place({
      name: "Stage",
      chip: {
        label: kind === "stage" ? "stage" : "prod",
        state: "changed",
        readLine: "web runs v41, not v42, the last version recorded as live",
      },
    });
    return rowOf(
      placeRowsOf(
        facts(
          kind === "stage" ? { stages: [read] } : { production: { kind: "place", place: read } },
        ),
      ),
      kind,
    );
  };
  const said = row("stage")?.byHand;
  expect(said).toBe("web runs v41, not v42, the last version recorded as live");
  expect(row("stage")?.why).toBe(said);
  expect(MATE_BAR_WORDS.way.stage("Stage", "main", undefined, said)).toBe(`${said ?? ""}.`);
  expect(row("production")?.byHand).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | Date.parse(notNow.at) > Date.parse(latest.at) → Date.parse(notNow.at) < Date.parse(latest.at)
it("PJ-NOTNOW: A hidden Stage shows the latest answer until I ask again or gain access; breaks: an old decline hides my new request", () => {
  const projectId = "stage";
  const hidden = [{ id: projectId, tier: "stage" }] as const;
  const request = { id: "ask", projectId, userId: "me", askedAt: "2026-12-01T10:00:00Z" };
  const answered = [
    { ...request, notNow: { by: "dana", at: "2026-12-30T10:00:00Z" } },
    { ...request, id: "older", notNow: { by: "other", at: "2026-12-02T10:00:00Z" } },
    {
      ...request,
      id: "elsewhere",
      projectId: "prod",
      notNow: { by: "other", at: "2026-12-31T10:00:00Z" },
    },
  ];
  const readAccess = { state: "known", requests: [], answered } as const;
  const stage = (extra: Partial<PlaceRowsFacts>) =>
    rowOf(
      placeRowsOf(
        facts({
          hidden,
          nameOf: (id) => (id === "dana" ? "Dana" : undefined),
          readAccess,
          ...extra,
        }),
      ),
      "stage",
    );
  expect(stage({})).toMatchObject({
    why: `Dana said not now on ${dayWords(answered[0]!.notNow.at, "day")}`,
    action: { kind: "askRead", label: "Ask again", offered: true },
  });
  expect(stage({ nameOf: () => undefined })?.why).toContain("An admin said not now");
  const open = stage({
    readAccess: {
      ...readAccess,
      requests: [{ ...request, id: "again", may: { grant: false, decline: false } }],
    },
  });
  expect(open?.action).toBeUndefined();
  expect(open?.why).toContain("an Owner or Admin answers");
  const visible = stage({ hidden: [], stages: [place({ environmentId: projectId })] });
  expect(visible?.action).toBeUndefined();
  expect(visible?.why).not.toContain("not now");
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | cause: readAccess.words → cause: PLACE_ROW_WORDS.noAccess
it("PJ-ASKFAILED: An unread list holds the ask and a failed list offers a retry with its cause; breaks: a reader asks twice while the list is unavailable", () => {
  const production = (readAccess: PlaceRowsFacts["readAccess"]) =>
    rowOf(
      placeRowsOf(facts({ hidden: [{ id: "prod", tier: "production" }], readAccess })),
      "production",
    );
  for (const state of ["unread", "reading"] as const)
    expect(production({ state })?.action).toMatchObject({
      kind: "askRead",
      label: "Ask for read access",
      offered: false,
    });
  expect(production({ state: "failed", words: "HQ did not answer" })).toMatchObject({
    cause: "HQ did not answer",
    action: { kind: "read-asks", label: "Try again", offered: true },
  });
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts |   if (elsewhere === true) →   if (elsewhere === undefined)
it("PJ-MOVEDPLACE: A Production or Stage another organization has says Moved away, on a place the reader reaches and on one never shown, and offers no read access; breaks: the old organization asks for access to a project nobody there can grant", () => {
  const read = placeRowsOf(
    facts({
      production: {
        kind: "place",
        place: place({ chip: { label: "prod", state: "moved-away" }, served: "v1.0.0" }),
      },
      hidden: [{ id: "h-stage", tier: "stage", elsewhere: true }],
    }),
  );
  const production = rowOf(read, "production");
  const stage = rowOf(read, "stage");
  expect([production?.state?.word, production?.movedAway, production?.version]).toEqual([
    "Moved away",
    true,
    undefined,
  ]);
  expect([stage?.state?.word, stage?.movedAway, stage?.action]).toEqual([
    "Moved away",
    true,
    undefined,
  ]);
  expect(read.failed).toBe(false);
});

function stageRow(
  over: Partial<GroupEnvironmentRowInput>,
  deployment?: ReturnType<Parameters<typeof applicationPlaceFacts>[0]["deploymentOf"]>,
) {
  const version = deployedVersion("v1");
  const chip = applicationPlaceFacts({
    flow: {
      production: { kind: "absent" },
      stages: [
        {
          id: "env",
          name: "Stage",
          state: "deployed",
          version,
          served: version,
          addresses: [],
          source: "main",
        },
      ],
      creatingStages: [],
      main: { head: undefined, hasCode: true, notLive: 0, notLiveAtLeast: false },
    },
    itemOf: () => ({ status: "ACTIVE", services: { statuses: [], deployedAt: undefined } }),
    nameOf: (stop) => stop.name,
    deploymentOf: () => deployment,
    releases: {
      releasesRead: "answered",
      environmentInputs: [{ id: "env", keyHeld: true, keyInvalid: false, services: [], ...over }],
    },
    releaseFailed: false,
    untold: [],
  }).stages;
  return rowOf(placeRowsOf(facts({ stages: [place({ chip })] })), "stage");
}

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | if (!input.keyHeld) → if (!input.keyHeld && "mayKeep" in input && input.mayKeep === false)
it("PJ-PLACE-KEY: Both readers see the same missing or refused deploy key regardless of who may renew it", () => {
  for (const mayKeep of [true, false, undefined]) {
    const key = { keyHeld: false, keyInvalid: false, project: "qa", mayKeep };
    expect(stopKeyGap(key)?.kind).toBe("missing");
  }
  expect(stageRow({ keyHeld: false })?.state?.word).toBe("No deploy key");
  expect(stageRow({ keyInvalid: true })?.state?.word).toBe("Deploy key refused");
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (others.length > 0) → if (others.length > 1)
it("PJ-PLACE-HAND: A manual restore makes the row name the version change", () => {
  const live = { appVersionId: "v2", sha: "aaaaaaa", state: "live", ref: "main" };
  const services = [
    { hostname: "web", activeVersionId: "v1", deploy: { latest: live, live } },
  ] as unknown as GroupEnvironmentRowInput["services"];
  expect(stageRow({ services })?.state?.word).toBe("Changed by hand");
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (source?.behind) → if (source !== undefined)
it("PJ-PLACE-BEHIND: A Stage follows HQ’s selection after its source changes even when the local head has not changed", () => {
  const said = (behind: boolean) =>
    stageRow({
      stage: {
        source: { kind: "branch", branch: "demo" },
        selection: [{ repo: "app", sha: "aaaaaaa", behind, cause: "push", by: null, at: null }],
        follow: { afterMerge: "manual", may: [] },
        may: [],
      },
    })?.state?.word;
  expect([said(true), said(false)]).toEqual(["Behind demo", "Running"]);
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | deployment.coverage !== "complete" → false
it("PJ-PLACE-ORDER: A place with unread, withdrawn, stale or incomplete evidence cannot claim to be running or being created", () => {
  const unread = applicationPlaceFacts({
    flow: {
      production: { kind: "unread", line: "Unread environment" },
      stages: [],
      creatingStages: [],
      main: { head: undefined, hasCode: undefined, notLive: 0, notLiveAtLeast: false },
    },
    itemOf: () => undefined,
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: undefined,
    releaseFailed: false,
    untold: undefined,
  });
  const rows = placeRowsOf(facts({ production: { kind: "unlisted", chip: unread.production } }));
  expect(rowOf(rows, "production")?.state?.word).toBe("Checking what runs");
  const read = {
    state: "known",
    value: { kind: "running", activatedAt: null, version: deployedVersion("v1") },
    coverage: "complete",
    asOf: { ordinal: 1, atMs: 0 },
    freshness: { kind: "live" },
  } as const;
  expect(stageRow({}, read)?.state?.word).toBe("Running");
  expect(stageRow({}, { ...read, coverage: "partial" })?.state?.word).toBe("Checking what runs");
  expect(
    stageRow(
      {},
      { ...read, freshness: { kind: "stale", reason: { kind: "invalidated" }, sinceMs: 1 } },
    )?.state?.word,
  ).toBe("Checking what runs");
  expect(
    stageRow({}, { state: "withheld", reason: "access-denied", cause: null })?.state?.word,
  ).toBe("No access");
});
