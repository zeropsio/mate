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
import { keptOrder, overviewOrder } from "~/components/zerops/projects/projectsView.logic";
import { workAsksOf } from "~/zerops/useNeedsYou";
import {
  crewDevAskOf,
  heldOpenList,
  needsYouList,
  needsYouOpensWord,
  needsYouPress,
  needsYouRow,
  reviewWork,
  waitingPhrase,
  type WaitingCrewNeed,
  type WaitingItem,
  type WaitingMateItem,
} from "~/zerops/waiting.logic";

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
          appName: "Shop",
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
  const key = changeWorkKey(change.number);
  const asks = {
    "t:restore": { kind: "answer", since: change.updatedAt },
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
    const answer = { "t:restore": asks["t:restore"] };
    const pending = observe({}, { asks: answer });
    expect(pending).toEqual({
      menu: undefined,
      review: false,
      count: 1,
      items: [["t:restore", "work"]],
    });
    expect(observe({ work }, { asks })).toEqual({
      menu: { number: 7, title: change.title, dot: "attention" },
      review: true,
      count: 2,
      items: [
        ["t:restore", "work"],
        [key, "work"],
      ],
    });
    expect(observe({ work: null }, { asks: answer })).toEqual(pending);
  });

  // witness: packages/client-runtime/src/data/projections/hqNavigation.ts | ...(told?.asks === undefined ? {} : { asks: told.asks }), → asks: told?.asks ?? Object.fromEntries((told?.changes ?? []).filter((change) => change.asks).map((change) => ["c:" + change.number, { kind: "review", since: change.updatedAt } as const])),
  it("MN466: Until HQ supplies application Work asks, the menu and Board show no ask from a change flag", () => {
    expect(observe({ work }, {})).toEqual({
      menu: { number: 7, title: work.title, dot: undefined },
      review: false,
      count: 0,
      items: [],
    });
  });

  // witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | const title = ask.title ?? rowTitle; → const title = rowTitle;
  it("MN-ASKTITLE: Needs you names an asked change or task by the title HQ's ask carries, with no Work row of its application read; breaks: an asked change reads only its number, beside its number", () => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    try {
      const titled = {
        "t:restore": { kind: "answer", since: change.updatedAt, title: "Restore saved carts" },
        [key]: { kind: "accept", since: change.updatedAt, title: "Save a search for later" },
      } as const;
      const evidence = projectEvidence({
        apps: [projectApp(appId, "Shop", { changes: [change], asks: titled })],
        placements: [placement],
      });
      for (const input of evidence.account!.commits) store.dispatch(input);
      const waits = registry.get(store.data.project(needsYou, projectFixtureOrg));
      expect(
        waits.items.map((item) => [item.sourceKey, item.kind === "work" ? item.title : null]),
      ).toEqual([
        ["t:restore", "Restore saved carts"],
        [key, "Save a search for later"],
      ]);
    } finally {
      store.close();
      registry.dispose();
    }
  });
});

/** A Mate's change waiting on the reader, in a project and repository, for one Work ask. */
const waitingChange = (
  key: string,
  [groupId, repository]: readonly [string, string],
  need: HqWorkAsk["kind"],
): WaitingItem => ({
  kind: "change",
  key,
  mate: {
    projectId: "fen",
    name: "Fen",
    tint: "olive",
    shape: "hexagon",
    face: "needs",
    kind: "change",
    change: { groupId, appName: groupId, repository, number: key.length, title: key, need },
  },
});

/** A Mate whose coding agent waits on the reader's sign-in. */
const waitingSignIn = (key: string, need: "sign-in-again" | "first-sign-in"): WaitingItem => ({
  kind: "sign-in",
  key,
  mate: {
    projectId: key,
    name: key,
    tint: "slate",
    shape: "squircle",
    face: "needs",
    kind: "sign-in",
    signInNeed: need,
  },
});

const listed = (items: ReadonlyArray<WaitingItem>) => {
  const list = needsYouList(items);
  return {
    work: list.work.map((entry) =>
      entry.kind === "one" ? entry.key : entry.items.map(({ item, row }) => [item.key, row.word]),
    ),
    shown: list.signIns.shown.map(({ item }) => item.key),
    folded: list.signIns.folded.map(({ item }) => item.key),
    count: list.count,
  };
};

// witness: apps/web/src/zerops/waiting.logic.ts |     if (group === undefined || group.items.length < 2) { →     if (group === undefined || group.items.length < 1) {
it("MN485: Needs you stands the changes of one project that one press frees together as one row in the place of the first, opening to them without their own need word, and counts that press once; a change alone, a change of another project or repository, and a change another press frees keep their own rows; breaks: four changes GitHub's lost connection holds say Reconnect GitHub four times and count four", () => {
  const stand = ["stand", "herbs"] as const;
  expect(
    listed([
      waitingChange("fix", stand, "fix"),
      waitingChange("box", stand, "reconnect"),
      waitingChange("again", ["stand", "herbs"], "accept"),
      waitingChange("pick", stand, "reconnect"),
      waitingChange("shop", ["shop", "herbs"], "reconnect"),
      waitingChange("site", ["stand", "site"], "reconnect"),
      waitingChange("pay", stand, "reconnect"),
    ]),
  ).toEqual({
    work: [
      "fix",
      [
        ["box", null],
        ["pick", null],
        ["pay", null],
      ],
      "again",
      "shop",
      "site",
    ],
    shown: [],
    folded: [],
    count: 5,
  });
});

// witness: apps/web/src/zerops/waiting.logic.ts |       (group) => group.change.groupId === change.groupId && sameHold(group.hold, hold), →       (group) => group.change.groupId === change.groupId && sameHold(group.hold, hold) && group.items.every((held) => held.stand?.state === item.stand?.state),
it("MN-HOLDSTOP: The changes of one project that one press frees stand as one Needs you row whatever stop each stands at, and whether or not that stop is read; breaks: GitHub's lost connection reads as a row per stop, and a change leaves and rejoins the row as its Work is read", () => {
  const stand = ["stand", "herbs"] as const;
  const at = (item: WaitingItem, state?: "making" | "checked"): WaitingItem =>
    state === undefined ? item : { ...item, stand: { state } };
  expect(
    listed([
      at(waitingChange("box", stand, "reconnect"), "making"),
      at(waitingChange("pick", stand, "reconnect"), "checked"),
      waitingChange("pay", stand, "reconnect"),
    ]).work,
  ).toEqual([
    [
      ["box", null],
      ["pick", null],
      ["pay", null],
    ],
  ]);
});

// witness: apps/web/src/zerops/waiting.logic.ts |     if (was.kind === "one") return is ?? { ...was, resolved: true }; →     if (was.kind === "one") return is ?? { ...was };
it("MN-HOLDOPEN: While Needs you stands open, a thing that no longer waits keeps its row in its place, resolved, what starts to wait comes after the rows that stood, and the count is the live one; breaks: a merge elsewhere moves every row up one under the pointer and a press opens the next change", () => {
  const stand = ["stand", "herbs"] as const;
  const shop = ["shop", "herbs"] as const;
  const before = needsYouList([
    waitingChange("fix", stand, "fix"),
    waitingChange("box", stand, "reconnect"),
    waitingChange("pick", stand, "reconnect"),
    waitingChange("shop", shop, "accept"),
  ]);
  const now = needsYouList([
    waitingChange("new", shop, "merge"),
    waitingChange("box", stand, "reconnect"),
    waitingChange("shop", shop, "accept"),
  ]);
  const held = heldOpenList(before, now);
  expect({
    work: held.work.map((entry) =>
      entry.kind === "one"
        ? [entry.key, entry.resolved === true]
        : entry.items.map(({ item, resolved }) => [item.key, resolved === true]),
    ),
    count: held.count,
  }).toEqual({
    work: [
      ["fix", true],
      [
        ["box", false],
        ["pick", true],
      ],
      ["shop", false],
      ["new", false],
    ],
    count: now.count,
  });
});

// witness: apps/web/src/zerops/waiting.logic.ts |   change?.signIn === true ? NEED_WORDS.signIn : workNeedWord(change?.need ?? "accept"); →   workNeedWord(change?.need ?? "accept");
it("MN-SIGNIN: A change whose Mate needs the reader's sign-in before it can fix it ends its Needs you row in Sign in, not Fix; breaks: the row offers Fix, a press its signed-out Mate cannot take", () => {
  const fix = waitingChange("fix", ["stand", "herbs"], "fix");
  if (fix.kind !== "change" || fix.mate.change === undefined) throw new Error("no change");
  const signedOut: WaitingItem = {
    ...fix,
    mate: { ...fix.mate, change: { ...fix.mate.change, signIn: true } },
  };
  expect([needsYouRow(fix).word, needsYouRow(signedOut).word]).toEqual(["Fix", "Sign in"]);
});

// witness: apps/web/src/zerops/waiting.logic.ts |   if (change === undefined || change.signIn === true) return undefined; →   if (change === undefined) return undefined;
it("MN-ROWACTS: A change's Needs you row makes the act its word names at once (Accept, Accept and merge, Merge, Update Preview), and every other row, a signed-out Mate's included, opens where its ask is answered with its word saying so; breaks: a row's Accept or Merge only opens the change and sends nothing, or a row that opens names an act it does not make", () => {
  const press = (need: HqWorkAsk["kind"], signIn = false) => {
    const item = waitingChange("draft", ["stand", "herbs"], need);
    if (item.kind !== "change" || item.mate.change === undefined) throw new Error("no change");
    const row: WaitingItem = signIn
      ? { ...item, mate: { ...item.mate, change: { ...item.mate.change, signIn: true } } }
      : item;
    const acts = needsYouPress(row);
    return [
      acts?.press ?? null,
      acts === undefined ? needsYouOpensWord(needsYouRow(row).word) : needsYouRow(row).word,
    ];
  };
  expect([
    press("accept"),
    press("try-again"),
    press("accept-merge"),
    press("merge"),
    press("rebuild"),
    press("merge", true),
    press("review"),
    press("fix"),
    press("reconnect"),
  ]).toEqual([
    ["accept", "Accept"],
    ["accept", "Accept"],
    ["accept-merge", "Accept and merge"],
    ["merge", "Merge"],
    ["rebuild", "Update Preview"],
    [null, "Sign in…"],
    [null, "Accept…"],
    [null, "Fix…"],
    [null, "Reconnect GitHub…"],
  ]);
  expect(needsYouOpensWord("See why")).toBe("See why");
});

// witness: apps/web/src/zerops/waiting.logic.ts |   item.kind === "sign-in" && item.mate.signInNeed === "sign-in-again"; →   item.kind === "sign-in";
it("MN486: Needs you stands every Mate to sign in again after the work rows, in their order, standing open where three or fewer and all folded behind their line where more, each counted as its own press, while a Mate's first sign-in keeps its place among the work rows; breaks: twelve stale sign-ins bury the work, or a Mate being set up waits folded behind them", () => {
  expect(
    listed([
      waitingSignIn("ada", "sign-in-again"),
      waitingChange("fix", ["stand", "herbs"], "fix"),
      waitingSignIn("bram", "sign-in-again"),
      waitingSignIn("nova", "first-sign-in"),
      waitingSignIn("cleo", "sign-in-again"),
      waitingSignIn("dax", "sign-in-again"),
      waitingChange("tips", ["stand", "herbs"], "accept"),
      waitingSignIn("eli", "sign-in-again"),
    ]),
  ).toEqual({
    work: ["fix", "nova", "tips"],
    shown: [],
    folded: ["ada", "bram", "cleo", "dax", "eli"],
    count: 8,
  });
  expect(
    listed([
      waitingSignIn("ada", "sign-in-again"),
      waitingChange("fix", ["stand", "herbs"], "fix"),
      waitingSignIn("bram", "sign-in-again"),
    ]),
  ).toEqual({ work: ["fix"], shown: ["ada", "bram"], folded: [], count: 3 });
});

// witness: apps/web/src/components/zerops/projects/projectsView.logic.ts |   const chores = (urgency: OverviewUrgency) => (show === "waiting" && !urgency.work ? 4 : 0); →   const chores = (urgency: OverviewUrgency) => (show === "waiting" && urgency.work ? 4 : 0);
it("MN487: The overview's Needs you tab leads with the projects where work waits on the viewer and follows them with those where only Mates to sign in again wait, each in the order the page gives them, while All and Mine keep their order; breaks: four projects whose only need is a stale sign-in lead the tab and the project with Accepts and Fixes waits off-screen", () => {
  const urgency = { broken: false, asks: false, reviews: false, work: false };
  const projects = {
    ferns: { ...urgency, asks: true },
    herbs: { ...urgency, reviews: true, work: true },
    teas: { ...urgency, asks: true },
    pots: { ...urgency, asks: true, work: true },
  };
  const order = (show: "waiting" | "mine" | undefined) =>
    overviewOrder(
      Object.keys(projects) as Array<keyof typeof projects>,
      (name) => projects[name],
      show,
    );
  expect({ waiting: order("waiting"), all: order(undefined), mine: order("mine") }).toEqual({
    waiting: ["pots", "herbs", "ferns", "teas"],
    all: ["ferns", "teas", "pots", "herbs"],
    mine: ["ferns", "teas", "pots", "herbs"],
  });
});

// witness: apps/web/src/zerops/waiting.logic.ts |         title: crewAskWords(item.crew.crewmate.name, item.crew.need, item.crew.title, question), →         title: crewAskWords(item.crew.crewmate.name, item.crew.need, undefined, question),
it("MN-CREWPLAN: A crewmate's need in Needs you names the crewmate and the piece it waits on, the Mate it is in on the line under, and leaves its act to its press; breaks: a lead's plan reads only the lead's name, with no piece, or says Accept twice", () => {
  const crewNeed = (title: string | undefined, need: WaitingCrewNeed): WaitingItem => ({
    kind: "crew",
    key: `crew:${need.kind}`,
    crew: {
      projectId: "opal",
      mateName: "Opal",
      crewmate: { handle: "lena", name: "Lena", tint: "coral", shape: "clover", threadId: null },
      need,
      ...(title === undefined ? {} : { title }),
    },
  });
  const rowOf = (item: WaitingItem) => {
    const [entry] = needsYouList([item]).work;
    if (entry?.kind !== "one") return null;
    const { title, place, word } = entry.row;
    return {
      lena: title.includes("Lena"),
      piece: ["Gift wrapping", "Pot size"].some((piece) => title.includes(piece)),
      act: word !== null && title.includes(word),
      place,
    };
  };
  expect([
    rowOf(crewNeed("Gift wrapping", { kind: "row", rowId: "plan:run-1", row: "plan" })),
    rowOf(crewNeed("Pot size", { kind: "ready", taskId: "t-2" })),
    rowOf(crewNeed(undefined, { kind: "chat" })),
  ]).toEqual([
    { lena: true, piece: true, act: false, place: "Opal" },
    { lena: true, piece: true, act: false, place: "Opal" },
    { lena: true, piece: false, act: false, place: "Opal" },
  ]);
});

// witness: apps/web/src/zerops/waiting.logic.ts |   if (need.kind !== "row" || need.row !== "show-on-dev") return null; →   if (need.kind !== "row") return null;
it("MN-DEVASK: A builder's ask for the shared dev site is answered on its own Needs you row, at the crew and dev service its Mate names, and no other crew need, nor one whose crew or service is not named, is; breaks: the row's Let it only opens the Mate's conversation and sends nothing", () => {
  const crewNeed = (need: WaitingCrewNeed, environmentId?: string): WaitingItem => ({
    kind: "crew",
    key: `crew:${need.kind}`,
    crew: {
      projectId: "opal",
      mateName: "Opal",
      ...(environmentId === undefined ? {} : { environmentId }),
      crewmate: { handle: "theo", name: "Theo", tint: "amber", shape: "clover", threadId: null },
      need,
    },
  });
  const ask = { kind: "row", rowId: "crew5/show-on-dev:appdev", row: "show-on-dev" } as const;
  expect([
    crewDevAskOf(crewNeed({ ...ask, crewId: "crew5", host: "appdev" }, "env-opal")),
    crewDevAskOf(crewNeed({ ...ask, crewId: "crew5" }, "env-opal")),
    crewDevAskOf(crewNeed({ ...ask, row: "stalled", crewId: "crew5", host: "appdev" }, "env-opal")),
    crewDevAskOf(crewNeed({ ...ask, crewId: "crew5", host: "appdev" })),
  ]).toEqual([{ environmentId: "env-opal", crewId: "crew5", host: "appdev" }, null, null, null]);
});

// witness: apps/web/src/components/zerops/projects/projectsView.logic.ts |   const kept = held.filter((id) => wanted.has(id)); →   const kept = desired.filter((id) => held.includes(id));
it("MN-KEPTORDER: The overview keeps its cards in the order they first stood while later reads would reorder them, drops a project gone and puts a new one where the order wants it among the rest; breaks: the overview reshuffles its cards for seconds after it opens as each read lands, and differs on every visit", () => {
  expect(keptOrder(["ferns", "teas", "pots"], ["pots", "herbs", "ferns"])).toEqual([
    "herbs",
    "ferns",
    "pots",
  ]);
  expect(keptOrder(undefined, ["pots", "ferns"])).toEqual(["pots", "ferns"]);
});

// witness: apps/web/src/zerops/waiting.logic.ts |         title: placeOf(`${item.mate.name} replied`, item.mate.text) ?? `${item.mate.name} replied`, →         title: item.mate.text ?? `${item.mate.name} replied`,
it("MN-REPLIED: A task the reader took whose Mate replied without a change stands in Needs you as that Mate's reply to it — its face, \"<Mate> replied · <task>\", its project under it — and opens the Mate's conversation, where the reply is and Mark done waits; breaks: HQ asks the reader to mark it done and Needs you says nothing, or names the task with no word of who answered it", () => {
  const replied: WaitingItem = {
    kind: "replied",
    key: "t:lark:cats",
    stand: { state: "making" },
    mate: {
      projectId: "lark",
      name: "Lark",
      tint: "olive",
      shape: "hexagon",
      face: "needs",
      kind: "replied",
      text: "Which plants are safe for cats?",
      appName: "Plant shop",
    },
  };
  const row = needsYouRow(replied);
  expect({
    title: row.title,
    place: row.place,
    word: row.word,
    opens: row.opens,
    lead: waitingPhrase(replied),
  }).toEqual({
    title: "Lark replied · Which plants are safe for cats?",
    place: "Plant shop",
    word: "Mark done",
    opens: "conversation",
    lead: "Lark replied",
  });
});
