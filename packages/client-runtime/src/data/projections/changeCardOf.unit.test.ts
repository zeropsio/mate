import {
  handCheck,
  acceptingPreviewBuild,
} from "../../zerops/__fixtures__/acceptingPreviewBuild.ts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { automaticChangeRecords } from "../../zerops/__fixtures__/changeNotices.ts";
import { navigationStandingLiteral, standingLiterals } from "../../zerops/standingLiterals.ts";
import { changeCard } from "../../zerops/work/changeCard.ts";
import { ORG } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { makeAccountStore } from "../store.ts";
import { cardsAround, changeCardOf } from "./changeCardOf.ts";
import { handedReading } from "./work/__fixtures__/handedWork.ts";
import { changeMomentOf } from "./work/changeMoment.ts";
import { draftMark } from "./work/index.ts";

const WREN = "wren";
const appId = "shop";
const record = automaticChangeRecords.merged;

// witness: packages/client-runtime/src/data/projections/work/changeMoment.ts | merging: change.ending, →
it("PJ-CARDENDING: A change whose record HQ has ended before its row says so stands as merging, as its card says; breaks: whoever reads the change beside its card still waits for a Merge already pressed", () => {
  const reading = handedReading({
    rows: [navigationStandingLiteral(3, "Pay by card", standingLiterals.sendingPending)],
    mate: { id: WREN, name: "Wren", tint: "violet" },
  });
  const ending = reading.changes.map((change) => ({ ...change, ending: true as const }));
  expect(changeMomentOf(reading, 3)?.process).not.toHaveProperty("merging", true);
  expect(changeMomentOf({ ...reading, changes: ending }, 3)?.process).toHaveProperty(
    "merging",
    true,
  );
});

// witness: packages/client-runtime/src/data/projections/work/workKeyOfChange.ts | rows.find(same) ?? read.derived(hqAppDetail, { orgId, appId }).changes?.find(same) → rows.find(same)
it("PJ-CARDOF: By its number alone a change reads as its card says it, an open Draft with its mark's word, a merged one past its merge, and one HQ lists nowhere not at all; breaks: a call names a Draft's state in other words than its card, or knows nothing of the change once it is merged", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  seedHqNavigation(store, ORG, {
    structure: {
      apps: [
        {
          id: appId,
          name: "Shop",
          projects: [{ projectId: WREN, name: "Wren", kind: "mate", mate: { face: "" } }],
        },
      ],
      ungrouped: [],
    },
    changes: {
      [appId]: [
        {
          ...navigationStandingLiteral(3, "Pay by card", standingLiterals.failed),
          said: {
            ...standingLiterals.failed.said,
            now: { ...standingLiterals.failed.said.now, word: "failed-mate" },
          },
          mateProjectId: WREN,
        },
      ],
    },
  });
  const scope = hqAppDetailScope(ORG, appId);
  for (const event of [
    { kind: "demand", demanded: true },
    { kind: "attempt" },
    { kind: "handshake" },
  ] as const)
    store.dispatch({ kind: "stream", key: scope, event, now: 0 });
  store.dispatch({ kind: "baseline-begin", scope, generation: 1 });
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation: 1,
    via: "hq-stream",
    members: [`${appId}/changes`],
    rows: [
      {
        family: "hqAppDetail",
        id: `${appId}/changes`,
        revision: { kind: "hq", incarnation: "i", revision: 1 },
        value: {
          kind: "changes",
          value: [{ ...record, number: 9, appId, mateProjectId: WREN, open: null }],
          unread: 0,
        },
      },
    ],
  });
  store.dispatch({ kind: "stream", key: scope, event: { kind: "baseline-committed" }, now: 0 });
  const said = (number: number) => {
    const read = registry.get(
      store.data.project(changeCardOf, { orgId: ORG, appId, number, viewer: undefined }),
    );
    if (read === undefined) return undefined;
    const { process, person, facts, title } = read;
    const card = changeCard(process, { person, now: 0, clock: (iso) => iso }, facts);
    return { title, at: process.at, app: facts.app, status: card.status };
  };
  const mark = registry.get(store.data.project(draftMark, { orgId: ORG, appId, number: 3 }));
  const draft = said(3);
  expect(draft?.title).toBe("Pay by card");
  expect(draft?.app).toBe("Shop");
  expect([draft?.status?.wrong, draft?.status?.says].join(" ")).toContain(mark?.word);
  expect(said(9)?.at).toBe("merged");
  expect(said(40)).toBeUndefined();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/changeCardOf.ts | change.acceptWish === "merge" || change.acceptWish === "live" → change.acceptWish !== undefined
it("PJ-MERGESALONE: Only a change asked to merge or to go live merges by itself, never one that was accepted alone, and a passed check has a Preview only where a part of it runs; breaks: a call tells its person a repaired change merges by itself, and nobody presses its Merge", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const row = (number: number, acceptWish: string, previewBuild: object) => ({
    ...navigationStandingLiteral(number, `Change ${number}`, standingLiterals.failed),
    mateProjectId: WREN,
    acceptWish,
    previewBuild: { ...acceptingPreviewBuild, ...previewBuild },
  });
  const part = { repo: "web", part: "web", setup: "web", role: "changed", outcome: "ok" };
  seedHqNavigation(store, ORG, {
    structure: {
      apps: [
        {
          id: appId,
          name: "Shop",
          projects: [{ projectId: WREN, name: "Wren", kind: "mate", mate: { face: "" } }],
        },
      ],
      ungrouped: [],
    },
    changes: {
      [appId]: [
        row(3, "change", { check: handCheck("failed", "build"), state: "failed" }),
        row(4, "merge", { check: handCheck("passed", "passed"), state: "passed", parts: [] }),
        row(5, "live", { check: handCheck("passed", "passed"), state: "passed", parts: [part] }),
      ] as never,
    },
  });
  const read = (number: number) =>
    registry.get(
      store.data.project(changeCardOf, { orgId: ORG, appId, number, viewer: undefined }),
    );
  expect([3, 4, 5].map((number) => read(number)?.mergesAlone)).toEqual([undefined, true, true]);
  expect([3, 4, 5].map((number) => read(number)?.check?.passed)).toEqual([false, true, true]);
  expect([4, 5].map((number) => read(number)?.check?.runs)).toEqual([undefined, true]);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/changeCardOf.ts | number == null || own.includes(number) || → number == null ||
it("PJ-CARDSAROUND: Around a conversation stand its own changes as asked and the application's others where something goes on, whose step is the reader's first, the rest counted; breaks: a call tells the change made here a second time as somebody else's, or none that waits for its person", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const project = (projectId: string, name: string) =>
    ({ projectId, name, kind: "mate", mate: { face: "" } }) as const;
  const row = (number: number, standing: keyof typeof standingLiterals, mateProjectId: string) => ({
    ...navigationStandingLiteral(number, `Change ${number}`, standingLiterals[standing] as never),
    mateProjectId,
  });
  seedHqNavigation(store, ORG, {
    structure: {
      apps: [
        { id: appId, name: "Shop", projects: [project(WREN, "Wren"), project("lark", "Lark")] },
      ],
      ungrouped: [],
    },
    changes: {
      [appId]: [
        row(3, "ready", WREN),
        row(4, "acceptingBuildingReader", "lark"),
        row(5, "ready", "lark"),
        row(6, "acceptingBuildingReader", "lark"),
      ],
    },
  });
  const around = registry.get(
    store.data.project(cardsAround, { orgId: ORG, appId, viewer: undefined, own: [3], most: 2 }),
  );
  expect(around.own.map(({ number }) => number)).toEqual([3]);
  expect(around.others.map(({ number, mate }) => [number, mate.name])).toEqual([
    [5, "Lark"],
    [6, "Lark"],
  ]);
  expect(around.more).toBe(1);
  registry.dispose();
});
