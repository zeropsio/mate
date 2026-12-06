import {
  hqNavigation,
  inventoryPlacements,
  makeAccountStore,
  needsYou,
} from "@t3tools/client-runtime/data";
import { currentWorkLine, mateDot } from "@t3tools/client-runtime/zerops";
import {
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { changeWorkKey, type HqWorkAsk } from "@t3tools/shared/hqWork";
import { AtomRegistry } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import {
  matePlacement,
  projectApp,
  projectEvidence,
  projectFixtureOrg,
} from "~/design/project-page.fixtures";
import { workAsksOf } from "~/zerops/useNeedsYou";
import { reviewWork, waitingPhrase, type WaitingMateItem } from "~/zerops/waiting.logic";

// witness: apps/web/src/zerops/waiting.logic.ts | const work = reviewWork(reviewCounts); → const work = reviewWork(undefined);
it("MN445: A Mate's review wait names Drafts and accepted changes in Needs you, and treats absent counts as one change; breaks: a Draft waiting for Accept is called a change in the menu", () => {
  const title = "Save a search";
  for (const [reviewCounts, work, phrase] of [
    [{ drafts: 1, changes: 0 }, { words: "draft", single: true }, "Accept Wren's draft"],
    [{ drafts: 2, changes: 0 }, { words: "2 drafts", single: false }, "2 drafts from Wren"],
    [{ drafts: 0, changes: 1 }, { words: "change", single: true }, "Merge Wren's change"],
    [{ drafts: 0, changes: 3 }, { words: "3 changes", single: false }, "3 changes from Wren"],
    [
      { drafts: 1, changes: 2 },
      { words: "1 draft and 2 changes", single: false },
      "1 draft and 2 changes from Wren",
    ],
    [undefined, { words: "change", single: true }, "Merge Wren's change"],
  ] as const) {
    const item: WaitingMateItem = {
      kind: "change",
      key: "m:wren",
      mate: {
        projectId: "wren",
        name: "Wren",
        tint: "violet",
        shape: "squircle",
        face: "needs",
        kind: "change",
        reviewCounts,
        text: title,
        // HQ's Work ask: a Draft waits for its Accept, an accepted change for its Merge.
        change: {
          groupId: "shop",
          repository: "shop",
          number: 7,
          title,
          need: (reviewCounts?.drafts ?? 0) > 0 ? "accept" : "merge",
        },
      },
    };
    expect({ work: reviewWork(reviewCounts), phrase: waitingPhrase(item) }).toEqual({
      work,
      phrase,
    });
  }
});

describe("Navigation Work asks", () => {
  const projectId = "fen";
  const appId = "shop";
  const change = {
    ...navigationStandingLiteral(7, "Save a search", standingLiterals.ready),
    mateProjectId: projectId,
  };
  const question = { appId, taskId: "restore", title: "Restore tags", askedAt: change.updatedAt };
  const key = changeWorkKey(change.repo, change.number);
  const asks = {
    "t:restore": { kind: "answer", since: question.askedAt },
    [key]: { kind: "accept", since: change.updatedAt },
  } satisfies Record<string, HqWorkAsk>;
  const work = {
    key,
    state: "making",
    standing: change.standing,
    title: change.title,
    liveTag: null,
    busy: [],
    failed: [],
  };
  const placement = matePlacement(appId, projectId, "Fen");
  const observe = (
    mateFields: Partial<typeof placement.mate>,
    appFields: NonNullable<Parameters<typeof projectApp>[2]>,
  ) => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    try {
      const evidence = projectEvidence({
        apps: [projectApp(appId, "Shop", { changes: [change], ...appFields })],
        placements: [{ ...placement, mate: { ...placement.mate, ...mateFields } }],
      });
      for (const input of evidence.account!.commits) store.dispatch(input);
      const read = registry.get(store.data.project(hqNavigation, projectFixtureOrg));
      const app = read.structure?.apps[0];
      const placements = registry.get(store.data.project(inventoryPlacements, projectFixtureOrg));
      const standing = currentWorkLine(placements?.get(projectId)?.mate, [change], app?.asks);
      const waits = registry.get(store.data.project(needsYou, projectFixtureOrg));
      return {
        menu: standing && {
          number: standing.number,
          title: standing.title,
          dot: mateDot(standing, false),
        },
        review: workAsksOf(waits.items).has(key),
        count: waits.count,
        items: waits.items.map(({ sourceKey, kind }) => [sourceKey, kind]),
      };
    } finally {
      store.close();
      registry.dispose();
    }
  };
  // witness: packages/client-runtime/src/zerops/mateLine.ts | const ref = workReference(work.key); → const ref = workReference(Object.keys(asks ?? {})[0] ?? work.key);
  it("MN398: The Mate menu follows HQ's selected Work and Needs you counts its named change and Board task once each", () => {
    const pending = observe({}, { asksYou: [question] });
    expect(pending).toEqual({
      menu: undefined,
      review: false,
      count: 1,
      items: [["t:restore", "board"]],
    });
    expect(
      observe({ work }, { asks, asksYou: [{ ...question, askedAt: "2026-01-15T08:00:00.000Z" }] }),
    ).toEqual({
      menu: { number: 7, title: change.title, dot: "attention" },
      review: true,
      count: 2,
      items: [
        ["t:restore", "work"],
        [key, "work"],
      ],
    });
    expect(observe({ work: null }, { asks: {}, asksYou: [question] })).toEqual(pending);
  });

  // witness: packages/client-runtime/src/data/projections/hqNavigation.ts | ...(app.asks === undefined ? {} : { asks: app.asks }), → asks: app.asks ?? Object.fromEntries((app.changes ?? []).filter((change) => change.asks).map((change) => ["c:" + change.repo + ":" + change.number, { kind: "review", since: change.updatedAt } as const])),
  it("MN466: Until HQ supplies application Work asks, the menu and Board show no ask from a change flag", () => {
    expect(observe({ work }, { asksYou: [question] })).toEqual({
      menu: { number: 7, title: work.title, dot: undefined },
      review: false,
      count: 1,
      items: [["t:restore", "board"]],
    });
  });
});
