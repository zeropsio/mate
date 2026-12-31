import type { ProjectStatus, ServiceStatus } from "../../zerops/platformStatus.ts";
import { EnvironmentId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import type { ZeropsCandidateGroup } from "../../zerops/candidates.ts";
import { initialContainer, initialEnvironment } from "../../zerops/environments/index.ts";
import { liveZerops, ORG } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { mateLinkScope } from "../families/mateLink.ts";
import { mateAwaySince } from "./mateLinks.ts";
import { mateBackBeforeHq } from "./mateRestart.ts";
import { makeAccountStore } from "../store.ts";
import {
  matePage,
  mateAsksSetting,
  mateBells,
  mateRow,
  mateTakers,
  mentionableMates,
  mineMates,
  orgMateRows,
  projectMatesInOrder,
  readerReach,
} from "./mate/index.ts";
import { asksViewerToSignIn } from "./mate/mateSignInAsk.ts";
import { mateAwake } from "./mate/mateUp.ts";

// witness: packages/client-runtime/src/data/projections/mate/mateUp.ts | return (container !== undefined && candidateContainerRuns(container)) || hqLinked; → return container !== undefined ? candidateContainerRuns(container) : hqLinked;
it("PJ253: A Mate whose container runs is up, whichever of HQ, Zerops or this tab says so; breaks: a Mate HQ holds linked reads stopped because Zerops still lists its container as unavailable", () => {
  const rows: ReadonlyArray<
    readonly [{ readonly group: ZeropsCandidateGroup } | undefined, boolean, boolean]
  > = [
    [{ group: "connected" }, false, true],
    [{ group: "ready" }, false, true],
    [{ group: "unavailable" }, true, true],
    [undefined, true, true],
    [{ group: "unavailable" }, false, false],
    [undefined, false, false],
  ];
  for (const [container, hqLinked, up] of rows) {
    expect(mateAwake(container, hqLinked)).toBe(up);
  }
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | doors: mateDoors(person?.entry, person?.role), → doors: mateDoors(person?.entry, undefined),
it("PJ255: What the reader may do on a Mate is decided from HQ's entry and role, the standing the Mate's own gate reads, and nothing is decided while HQ has not said; breaks: a Basic-user colleague HQ lets watch loses the Restart Zerops gives them, or a watcher is offered the operator's verbs", () => {
  const cases = [
    ["operates", "BASIC_USER", { read: true, work: true, administer: true, operate: true }],
    ["watches", "BASIC_USER", { read: true, work: true, administer: true, operate: false }],
    ["watches", "READ_ONLY", { read: true, work: false, administer: false, operate: false }],
  ] as const;
  for (const [entry, role, doors] of cases) {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    seedHqNavigation(store, "org", {
      structure: { apps: [], ungrouped: [{ projectId: "m", name: "M", mate: { face: "" } }] },
      person: { mine: false, ownerUserId: null, waitsOnViewer: false, unseen: null, entry, role },
    });
    expect(registry.get(store.data.project(readerReach, { orgId: "org", projectId: "m" }))).toEqual(
      {
        said: true,
        doors,
        conversation: { read: true, live: true, write: entry === "operates" },
      },
    );
    expect(
      registry.get(store.data.project(readerReach, { orgId: "org", projectId: "elsewhere" })).said,
    ).toBe(false);
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | [...ids].map((projectId) => [projectId, read.derived(mateRow, { orgId, projectId })]), → [...ids].map((projectId) => [projectId, { ...read.derived(mateRow, { orgId, projectId }), up: false }]),
it("PJ256: The menu and the projects page read each Mate's up from its row, so the same Mate reads the same state on every surface; breaks: a Mate HQ holds linked reads up on its Mates row and stopped in the menu", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const presence = (online: boolean) =>
    ({ presence: { online, since: "2026-12-08T10:00:00Z", overview: "none" } }) as const;
  seedHqNavigation(store, "org", {
    structure: {
      apps: [],
      ungrouped: [
        { projectId: "linked", name: "Linked", mate: { face: "" } },
        { projectId: "away", name: "Away", mate: { face: "" } },
      ],
    },
    mates: { linked: presence(true), away: presence(false) },
  });
  const rows = registry.get(store.data.project(orgMateRows, "org"));
  expect(Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, row.up]))).toEqual({
    linked: true,
    away: false,
  });
  for (const projectId of ["linked", "away"]) {
    expect(rows[projectId]).toEqual(
      registry.get(store.data.project(mateRow, { orgId: "org", projectId })),
    );
  }
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | { rings: said ?? actsForViewer, → { rings: said ?? false,
it("PJ-BELLWORD: A Mate rings the reader as they said, or as it waits for them where they said nothing, and which do is unknown until HQ said; breaks: a Mate the reader silenced rings, or their own never does", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const bells = (waitsOnViewer: boolean, bell?: Readonly<Record<string, boolean>>) => {
    seedHqNavigation(store, "org", {
      structure: {
        apps: [],
        ungrouped: ["on", "off", "unsaid"].map((projectId) => ({
          projectId,
          name: projectId,
          mate: { face: "" },
        })),
      },
      person: { mine: waitsOnViewer, ownerUserId: null, waitsOnViewer, unseen: null },
      ...(bell === undefined ? {} : { bell }),
    });
    return registry.get(store.data.project(mateBells, "org"));
  };
  expect(bells(true)).toBeNull();
  expect(bells(true, { on: true, off: false })).toEqual({
    on: { rings: true, silenced: false },
    off: { rings: false, silenced: true },
    unsaid: { rings: true, silenced: false },
  });
  expect(bells(false, { on: true, off: false })).toEqual({
    on: { rings: true, silenced: false },
    off: { rings: false, silenced: false },
    unsaid: { rings: false, silenced: false },
  });
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | if (link?.watched === true) return { version: reading.descriptor.serverVersion }; → if (link?.watched === false) return { version: reading.descriptor.serverVersion };
it("PJ257: A Mate's page reads the version its own server answers while this tab reads it, its row the one HQ last heard; breaks: a Mate just updated reads its old version on its own page until HQ hears it", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const environmentId = EnvironmentId.make("wren-environment");
  seedHqNavigation(store, "org", {
    structure: { apps: [], ungrouped: [{ projectId: "wren", name: "Wren", mate: { face: "" } }] },
    mates: {
      wren: {
        presence: { online: true, since: "2026-12-08T10:00:00Z", overview: "live" },
        identity: {
          environmentId,
          serverVersion: "0.16.400",
          signIn: "not-needed",
          runsWithoutSignIn: true,
        },
        logins: {},
      },
    },
  });
  const link = (watched: boolean) =>
    store.dispatch({
      kind: "rows",
      scope: mateLinkScope("wren"),
      generation: 0,
      method: "read",
      via: "mate-direct",
      rows: [
        {
          family: "mateLink",
          id: "wren:zcp",
          revision: { kind: "mate-link", sequence: watched ? 2 : 1 },
          value: {
            key: "wren:zcp",
            orgId: "org",
            projectId: "wren",
            shown: true,
            watched,
            origin: "https://wren.test",
            environment: initialEnvironment({ record: environmentId }),
            container: {
              ...initialContainer(),
              reading: {
                reading: {
                  kind: "ready",
                  descriptor: {
                    environmentId,
                    serverVersion: "0.16.401",
                    update: { read: "pending" },
                    identity: "ok",
                    identityCheckedAt: null,
                  },
                  projectId: "wren",
                  initAt: null,
                },
                sentAt: { wall: 0, mono: 0 },
              },
            },
          },
        },
      ],
    });
  const key = { orgId: "org", projectId: "wren" };
  link(false);
  expect(registry.get(store.data.project(matePage, key)).version).toBe("0.16.400");
  link(true);
  expect(registry.get(store.data.project(matePage, key)).version).toBe("0.16.401");
  expect(registry.get(store.data.project(mateRow, key)).version).toBe("0.16.400");
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | automated: placement.value.mate?.automated === true, → automated: false,
it("PJ258: A Mate reads automated on its row by HQ's mark, so the menu, its card, its chat and Usage mark it alike; breaks: an automated Mate HQ places reads as a person's Mate that waits for a sign-in", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  seedHqNavigation(store, "org", {
    structure: {
      apps: [],
      ungrouped: [
        { projectId: "auto", name: "Auto", mate: { face: "", automated: true } },
        { projectId: "rw", name: "Rw", mate: { face: "" } },
      ],
    },
  });
  const rows = registry.get(store.data.project(orgMateRows, "org"));
  expect([rows.auto?.automated, rows.rw?.automated]).toEqual([true, false]);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | if (placement.value.mate.automated === true) return undefined; →
it("PJ-ASKSAUTOMATED: A person's Mate says who may ask it and an automated one says nothing, since HQ lets no Mate ask it; breaks: an automated Mate's page offers a setting that changes nothing", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  seedHqNavigation(store, "org", {
    structure: {
      apps: [],
      ungrouped: [
        { projectId: "auto", name: "Auto", mate: { face: "", automated: true } },
        { projectId: "rw", name: "Rw", mate: { face: "" } },
      ],
    },
  });
  const asks = (projectId: string) =>
    registry.get(store.data.project(mateAsksSetting, { orgId: "org", projectId }))?.asks;
  expect([asks("auto"), asks("rw")]).toEqual([undefined, "owner"]);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/mateSignInAsk.ts | return up || standing.need === "first-sign-in"; → return true;
it("PJ259: A Mate asks the reader to sign in again only while it is up, a first sign-in while it still comes up, and never one that waits on someone else; breaks: Add a Mate stays held on a sign-in to a Mate whose container is away", () => {
  const standing = (need: "first-sign-in" | "sign-in-again", waitsOnViewer = true) =>
    ({ kind: "needs-sign-in", need, canSignIn: true, waitsOnViewer, line: "Sign in" }) as const;
  const rows = [
    [standing("sign-in-again"), true, true],
    [standing("sign-in-again"), false, false],
    [standing("first-sign-in"), false, true],
    [standing("first-sign-in", false), true, false],
  ] as const;
  for (const [given, up, asks] of rows) expect(asksViewerToSignIn(given, up)).toBe(asks);
});

// witness: packages/client-runtime/src/zerops/mateWord.ts | export const MATE_WORD = "Mate"; → export const MATE_WORD = "";
it("PJ260: A Mate's row names it as its application shows it, and one HQ names nothing reads Mate, so every surface calls it the same; breaks: an unnamed Mate reads blank in Team and its configuration while the menu calls it Mate", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  seedHqNavigation(store, "org", {
    structure: {
      apps: [
        {
          id: "spn",
          name: "SPN",
          projects: [{ projectId: "rune", name: "SPN - Rune", kind: "mate", mate: { face: "" } }],
        },
      ],
      ungrouped: [{ projectId: "anon", name: "", mate: { face: "" } }],
    },
  });
  const rows = registry.get(store.data.project(orgMateRows, "org"));
  expect([rows.rune?.name, rows.rune?.mate, rows.anon?.name, rows.anon?.mate]).toEqual([
    "Rune",
    true,
    "Mate",
    true,
  ]);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | application: appId == null ? undefined : { id: appId, name: named?.app }, → application: appId == null ? undefined : { id: appId, name: undefined },
it("PJ274: A Mate's row holds the application HQ places it in, by its id and name, and none for a Mate HQ holds in no application; breaks: the jump box, the rename check and the move dialog lose a Mate's application, or a Mate in no application is drawn inside one", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  seedHqNavigation(store, "org", {
    structure: {
      apps: [
        {
          id: "spn",
          name: "SPN",
          projects: [{ projectId: "rune", name: "SPN - Rune", kind: "mate", mate: { face: "" } }],
        },
      ],
      ungrouped: [{ projectId: "anon", name: "Anon", mate: { face: "" } }],
    },
  });
  const rows = registry.get(store.data.project(orgMateRows, "org"));
  expect([rows.rune?.application, rows.anon?.application]).toEqual([
    { id: "spn", name: "SPN" },
    undefined,
  ]);
  registry.dispose();
});

const PERSON = { ownerUserId: null, waitsOnViewer: false, unseen: null } as const;

// witness: packages/client-runtime/src/data/projections/mate/index.ts | if (placed.coverage === "unknown") return undefined; → if (placed.coverage === "unknown") return [];
it("PJ261: The mine view is unread while HQ's person facts are, and once read lists only the Mates HQ says are the reader's; breaks: the Mine scope hides or shows a Mate before HQ has said whose it is", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  expect(registry.get(store.data.project(mineMates, "org"))).toBeUndefined();
  seedHqNavigation(store, "org", {
    structure: { apps: [], ungrouped: [{ projectId: "rw", name: "Rw", mate: { face: "" } }] },
    person: { ...PERSON, mine: true },
  });
  expect(registry.get(store.data.project(mineMates, "org"))).toEqual(["rw"]);
  seedHqNavigation(store, "org", {
    structure: { apps: [], ungrouped: [{ projectId: "rw", name: "Rw", mate: { face: "" } }] },
    person: { ...PERSON, mine: false },
  });
  expect(registry.get(store.data.project(mineMates, "org"))).toEqual([]);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | if (row.automated) return []; → if (false) return [];
it("PJ262: Whom a person may address is the mentionable view; who can be offered a task is the takers view; breaks: the composer offers an automated Mate or a colleague's Mate to mention, or the Board offers a task to a project that is not a Mate", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  seedHqNavigation(store, "org", {
    structure: {
      apps: [
        {
          id: "spn",
          name: "SPN",
          projects: [
            { projectId: "rune", name: "SPN - Rune", kind: "mate", mate: { face: "" } },
            {
              projectId: "bot",
              name: "SPN - Bot",
              kind: "mate",
              mate: { face: "", automated: true },
            },
            {
              projectId: "gone",
              name: "SPN - Gone",
              kind: "mate",
              mate: { face: "", elsewhereSince: "2026-12-30T10:00:00.000Z" },
            },
            { projectId: "site", name: "SPN - Site", kind: "stage", mate: null },
          ],
        },
      ],
      ungrouped: [],
    },
    person: { ...PERSON, mine: true },
  });
  const mentionable = registry.get(store.data.project(mentionableMates, "org"));
  expect(mentionable.map((mate) => mate.projectId)).toEqual(["rune"]);
  const takers = registry.get(store.data.project(mateTakers, { orgId: "org", appId: "spn" }));
  expect(takers.map((mate) => [mate.projectId, mate.automated])).toEqual([
    ["rune", false],
    ["bot", true],
  ]);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | return a === b ? 0 : a > b ? -1 : 1; → return a === b ? 0 : a > b ? 1 : -1;
it("PJ263: The menu orders Mates by the moment the row shows: an application's lists draw its Mates latest moment first, one that never did anything after them in HQ's order; breaks: the menu's group and its Mates tab list one application's Mates in two orders", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const automated = (projectId: string, endedAt: string | undefined) => ({
    projectId,
    name: `Shop - ${projectId}`,
    kind: "mate" as const,
    mate: {
      face: "",
      automated: true,
      ...(endedAt === undefined
        ? {}
        : {
            task: {
              id: `${projectId}-task`,
              title: "Fix the total",
              url: null,
              ended: "done" as const,
              endedAt,
            },
          }),
    },
  });
  seedHqNavigation(store, "org", {
    structure: {
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [
            automated("early", "2026-12-01T10:00:00.000Z"),
            automated("idle", undefined),
            automated("late", "2026-12-05T10:00:00.000Z"),
          ],
        },
      ],
      ungrouped: [],
    },
  });
  const order = registry.get(
    store.data.project(projectMatesInOrder, { orgId: "org", groupId: "shop" }),
  );
  expect(order?.map(({ projectId }) => projectId)).toEqual(["late", "early", "idle"]);
  expect(
    registry.get(store.data.project(mateRow, { orgId: "org", projectId: "late" })).moment,
  ).toBe(Date.parse("2026-12-05T10:00:00.000Z"));
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/mateMoment.ts |   const moment = [crew?.said?.at, working].reduce<number | undefined>((latest, at) => { →   const moment = [working].reduce<number | undefined>((latest, at) => {
it("PJ-CREWMOMENT: A Mate's lists order it by the latest of its own moment, its crewmates' newest words and the start of a crew at work while HQ's overview of it is live, and its row keeps its own moment for its own line; breaks: a Mate whose crew just reported or started work stays at the foot of its project in the menu", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const project = (projectId: string) => ({
    projectId,
    name: `Shop - ${projectId}`,
    kind: "mate" as const,
    mate: { face: "" },
  });
  const crew = (said: string | undefined, works: string | undefined) => ({
    status: "applied" as const,
    crewmates: [],
    attention: [],
    readyTasks: [],
    personLands: true,
    ...(said === undefined
      ? {}
      : { said: { handle: "ada", name: "Ada", words: "Done.", at: said } }),
    ...(works === undefined
      ? {}
      : {
          crews: [
            {
              crew: "main",
              name: "Checkout",
              pulse: { kind: "works" as const, since: works, who: ["ada"] },
            },
          ],
        }),
  });
  const presence = (overview: "live" | "stored") => ({
    online: overview === "live",
    since: "2026-12-01T00:00:00Z",
    overview,
  });
  seedHqNavigation(store, "org", {
    structure: {
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [project("plain"), project("asleep"), project("spoke"), project("busy")],
        },
      ],
      ungrouped: [],
    },
    mates: {
      asleep: { presence: presence("stored"), crew: crew(undefined, "2026-12-07T10:00:00.000Z") },
      spoke: { presence: presence("live"), crew: crew("2026-12-05T10:00:00.000Z", undefined) },
      busy: { presence: presence("live"), crew: crew(undefined, "2026-12-06T10:00:00.000Z") },
    },
  });
  const order = registry.get(
    store.data.project(projectMatesInOrder, { orgId: "org", groupId: "shop" }),
  );
  const row = registry.get(store.data.project(mateRow, { orgId: "org", projectId: "spoke" }));
  // The last two never did anything, in HQ's order.
  expect([order?.slice(0, 2).map(({ projectId }) => projectId), row.moment, row.ownMoment]).toEqual(
    [["busy", "spoke"], Date.parse("2026-12-05T10:00:00.000Z"), undefined],
  );
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | computerPower(container ?? {}, → computerPower({ project: container?.project },
it("PJ278: A Mate's row says its computer starts again only where its container ran before, and stopped where Zerops stopped its project, so its card, menu row and Add a Mate say it alike; breaks: a Mate starting again after a stop reads Coming up on its card beside a menu row that says Starting…", () => {
  const stop = (
    project: ProjectStatus,
    service: { readonly status: ServiceStatus; readonly activeAppVersion: { id: string } | null },
  ) => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    liveZerops({
      projects: [{ id: "m", status: project }],
      services: [{ id: "s", projectId: "m", base: "zcp@1", ...service }],
      running: [],
    }).forEach(store.dispatch);
    const row = registry.get(store.data.project(mateRow, { orgId: ORG, projectId: "m" }));
    registry.dispose();
    return row.stop;
  };
  expect(stop("ACTIVE", { status: "STARTING", activeAppVersion: { id: "v1" } })).toBe("starting");
  expect(stop("ACTIVE", { status: "STARTING", activeAppVersion: null })).toBeUndefined();
  expect(stop("ACTIVE", { status: "STOPPED", activeAppVersion: { id: "v1" } })).toBe("stopped");
  expect(stop("STOPPED", { status: "ACTIVE", activeAppVersion: { id: "v1" } })).toBe("stopped");
  expect(stop("ACTIVE", { status: "ACTIVE", activeAppVersion: { id: "v1" } })).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | deleting: deleting(placement.value.operation ?? undefined), → deleting: deleting(),
it("PJ279: A Mate's row reads deleting while HQ's deletion of it runs or Zerops lists its project DELETING, so its menu row, its find in the jump box, its card and its Set up say it alike; breaks: a Mate HQ is deleting wears its conversation's face in the jump box and a folded group", () => {
  const at = "2026-11-23T10:00:00.000Z";
  const deleting = (status: ProjectStatus, hqDeletes: boolean) => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    liveZerops({ projects: [{ id: "m", status }], running: [] }).forEach(store.dispatch);
    seedHqNavigation(store, ORG, {
      structure: {
        apps: [],
        ungrouped: [
          {
            projectId: "m",
            name: "M",
            mate: { face: "" },
            ...(hqDeletes
              ? {
                  operation: {
                    id: "op-1",
                    kind: "mate_deletion",
                    phase: "delete_requested",
                    at,
                    acceptedAt: at,
                  },
                }
              : {}),
          },
        ],
      },
    });
    const row = registry.get(store.data.project(mateRow, { orgId: ORG, projectId: "m" }));
    registry.dispose();
    return row.deleting;
  };
  expect(deleting("ACTIVE", true)).toBe(true);
  expect(deleting("DELETING", false)).toBe(true);
  expect(deleting("ACTIVE", false)).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts |   return overview?.presence.overview === "live" && overview.crew?.status === "applied" →   return overview?.crew?.status === "applied"
it("PJ-CREWWORKS: A Mate's row says one of its crews works only while that crew's pulse says it moves and HQ's word of the Mate is of now; breaks: a Mate asleep since its crew last worked keeps its project under the overview's Working for good", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const mate = (overview: "live" | "none", kind: "works" | "waits") =>
    ({
      presence: { online: overview === "live", since: "2026-12-21T20:00:00Z", overview },
      crew: {
        status: "applied",
        crewmates: [],
        attention: [],
        readyTasks: [],
        personLands: false,
        crews: [
          {
            crew: "main",
            name: "Harvest crew",
            pulse: { kind, since: "2026-12-21T20:00:00Z", who: [] },
          },
        ],
      },
    }) as const;
  seedHqNavigation(store, "org", {
    mates: {
      works: mate("live", "works"),
      asleep: mate("none", "works"),
      rests: mate("live", "waits"),
    },
  });
  const rows = registry.get(store.data.project(orgMateRows, "org"));
  expect(
    Object.fromEntries(["works", "asleep", "rests"].map((id) => [id, rows[id]?.crewWorks])),
  ).toEqual({ works: true, asleep: false, rests: false });
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mateLinks.ts | return back !== null && back.mono > lost.mono ? back : lost; → return lost;
it("PJ-AWAYSINCE: A tab counts a Mate's absence from HQ's word that it is back once that came after its socket was lost; breaks: a Mate started again after a long stop reads Not answering on its page in the seconds its address opens", () => {
  const at = (ms: number) => ({ wall: ms, mono: ms });
  const since = (lostAt: number | null, backAt: number | null) =>
    mateAwaySince({
      environment: {
        ...initialEnvironment({ record: null }),
        linkLostAt: lostAt === null ? null : at(lostAt),
      },
      container: { ...initialContainer(), hqBackAt: backAt === null ? null : at(backAt) },
    } as Parameters<typeof mateAwaySince>[0])?.wall;
  expect(since(100, null)).toBe(100);
  expect(since(100, 60_100)).toBe(60_100);
  expect(since(100, 50)).toBe(100);
  expect(since(null, 60_100)).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mateRestart.ts | return (backAt()?.wall ?? 0) > Date.parse(operation.acceptedAt); → return false;
it("PJ-RESTARTSAID: A restart or a start HQ still runs is not said of a Mate whose link came back since HQ took it, and a stop is; breaks: a Mate everybody already works in reads Restarting until HQ next looks at Zerops", () => {
  const taken = "2026-01-15T08:00:00.000Z";
  const back = (kind: string, backAfterMs: number | null, failed = false) =>
    mateBackBeforeHq(
      {
        id: "op",
        kind,
        phase: "waiting",
        at: taken,
        acceptedAt: taken,
        ...(failed ? { failure: { code: "process_failed" } } : {}),
      } as Parameters<typeof mateBackBeforeHq>[0],
      () => (backAfterMs === null ? null : { wall: Date.parse(taken) + backAfterMs, mono: 0 }),
    );
  expect(back("mate_restart", null)).toBe(false);
  expect(back("mate_restart", -60_000)).toBe(false);
  expect(back("mate_restart", 30_000)).toBe(true);
  expect(back("mate_start", 30_000)).toBe(true);
  expect(back("mate_restart", 30_000, true)).toBe(false);
  expect(back("mate_stop", 30_000)).toBe(false);
});
