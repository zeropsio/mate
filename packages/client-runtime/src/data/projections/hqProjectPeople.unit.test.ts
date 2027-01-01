import { HqNavigationMate } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { seedMembers } from "../__fixtures__/hqProjectPeople.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import { emptyAccount, linkKeys, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { hqProjectPeople } from "./hqProjectPeople.ts";
import { hqNavigation } from "./hqNavigation.ts";
import { orgMateOwners } from "./mate/index.ts";

// witness: packages/client-runtime/src/data/projections/hqProjectPeople.ts | ownerOf(read, orgId, person?.ownerUserId) → ownerOf(read, orgId, undefined)
it("PJ12: A Mate a person owns names that person as its owner, with their name and picture from the organization's people", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  seedHqNavigation(store, "org", {
    mates: {},
    structure: {
      apps: [],
      ungrouped: [{ projectId: "jan-mate", name: "jan-mate", mate: { face: "" } }],
    },
    person: { mine: false, ownerUserId: "u-jan" },
  });
  seedMembers(store, "org", {
    "u-jan": { name: "Jan Novák", avatarUrl: "https://avatars.example/jan.png" },
  });
  expect(registry.get(store.data.project(hqProjectPeople, "org"))["jan-mate"]?.owner).toEqual({
    userId: "u-jan",
    name: "Jan Novák",
    called: "Jan",
    avatarUrl: "https://avatars.example/jan.png",
  });
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/hqProjectPeople.ts | mine: person?.mine, → mine: person?.ownerUserId != null,
it("PJ42: A Mate is the reader's own only where HQ names them its person", () => {
  const { people, read, next } = placements();
  expect(people(next).ada?.mine).toBe(true);
  expect(people(read).bob?.mine).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/hqProjectPeople.ts | ownerUserId: person?.ownerUserId, → ownerUserId: person?.ownerUserId ?? null,
it("PJ-OWNERID: HQ names a Mate’s owner even before the member list does and distinguishes no owner from an unread owner; breaks: the owner’s grant can be removed", () => {
  const { people, read } = placements();
  const rows = people(read);
  expect(rows.ghost).toMatchObject({ owner: null, ownerUserId: "u-ghost" });
  expect(rows.nobody).toMatchObject({ owner: null, ownerUserId: null });
  expect(rows.waiting).toMatchObject({ owner: null, ownerUserId: undefined });
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | mate || !complete ? people[projectId]?.ownerUserId : null, → people[projectId]?.ownerUserId,
it("PJ-OWNERS: Once HQ's placements are read, a project that is no Mate has no owner, and a Mate whose owner HQ did not say stays unread; breaks: nobody's access to a Stage can be changed, or an unread owner's can", () => {
  const { read, unread } = placements();
  const owners = (state: AccountState) => orgMateOwners.derive(readsOfState(state), "org");
  expect(owners(read)).toMatchObject({ ghost: "u-ghost", nobody: null, stage: null });
  expect(owners(read).waiting).toBeUndefined();
  expect(owners(unread).stage).toBeUndefined();
});

function placements() {
  const ORG = "org";
  const SCOPES: ReadonlyArray<ScopeKey> = [placementsScope(ORG)];
  const revision = { kind: "hq", incarnation: "i", revision: 1 } as const;
  const placement = (
    projectId: string,
    fields: { ownerUserId?: string | null; mine?: boolean },
    kind: "mate" | "stage" = "mate",
  ): Row => ({
    family: "placement",
    id: projectId,
    revision,
    value: {
      projectId,
      appId: null,
      name: projectId,
      kind,
      mate: kind === "mate" ? { face: "" } : null,
      person: { mine: false, ...fields },
      everSignedIn: {},
    } as never,
  });
  const stream = (
    key: ScopeKey | ReturnType<typeof linkKeys.hq>,
    event: StreamEvent,
  ): AccountInput => ({
    kind: "stream",
    key,
    now: 0,
    event,
  });
  const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
    inputs.reduce((next, input) => reduceAccount(next, input).state, state);
  const generations = SCOPES.map((scope) => ({ scope, generation: 1 }));
  const rows: ReadonlyArray<Row> = [
    placement("ada", { ownerUserId: "u-jan" }),
    placement("bob", { ownerUserId: "u-eva" }),
    placement("nobody", { ownerUserId: null }),
    placement("waiting", {}),
    placement("ghost", { ownerUserId: "u-ghost" }),
    placement("stage", {}, "stage"),
  ];
  const unread = apply(emptyAccount, [
    stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
    ...SCOPES.flatMap((scope) => [
      stream(scope, { kind: "demand", demanded: true }),
      stream(scope, { kind: "attempt" }),
      stream(scope, { kind: "handshake" }),
    ]),
    stream(linkKeys.hq(ORG), { kind: "handshake" }),
    stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
    { kind: "delivery", via: "hq-stream", scopes: generations, reset: true, rows, removals: [] },
  ]);
  const read = apply(unread, [
    { kind: "hq-ready", scopes: generations },
    ...SCOPES.map((scope) => stream(scope, { kind: "baseline-committed" })),
  ]);
  const people = (state: AccountState) => hqProjectPeople.derive(readsOfState(state), ORG);
  const next = apply(read, [
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: generations,
      reset: false,
      rows: [
        {
          ...placement("ada", { ownerUserId: "u-jan", mine: true }),
          revision: { ...revision, revision: 2 },
        },
      ],
      removals: [],
    },
  ]);
  return { people, unread, read, next };
}

// witness: packages/client-runtime/src/data/projections/hqProjectPeople.ts | placement.mate?.keyRefused && placement.mate.keyWithoutProject → placement.mate?.keyWithoutProject
it("PJ-KEYPROJECT: Navigation explains only the current refusal and clears the cause on readmission", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const read = (flags: { keyRefused?: true; keyWithoutProject?: true }) => {
    const mate = Schema.decodeSync(HqNavigationMate)({
      face: "",
      madeBy: null,
      standupRequestedBy: null,
      bornAt: "2026-12-30T16:00:00.000Z",
      ...flags,
    });
    seedHqNavigation(store, "org", {
      mates: {},
      structure: { apps: [], ungrouped: [{ projectId: "p", name: "p", mate }] },
    });
    const person = registry.get(store.data.project(hqProjectPeople, "org")).p;
    const placed = registry.get(store.data.project(hqNavigation, "org"));
    expect(placed.structure?.ungrouped[0]?.mate).toMatchObject(flags);
    return [person?.keyRefused, person?.keyWithoutProject];
  };
  expect(read({ keyRefused: true, keyWithoutProject: true })).toEqual([true, true]);
  expect(read({ keyRefused: true })).toEqual([true, undefined]);
  expect(read({ keyWithoutProject: true })).toEqual([undefined, undefined]);
  expect(read({})).toEqual([undefined, undefined]);
  registry.dispose();
});
