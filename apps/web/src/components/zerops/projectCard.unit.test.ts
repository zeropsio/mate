import {
  OPENCODE_KEY_PROVIDERS,
  openCodeKeyRefusedWords,
} from "@t3tools/shared/openCodeKeyProviders";
import { expect, it } from "vite-plus/test";

import {
  needsYouList,
  needsYouWords,
  projectWaitLabel,
  type NeedsYouEntry,
  type WaitingItem,
} from "~/zerops/waiting.logic";
import { fixRequest, needsYouRow } from "~/zerops/waitingKinds";

/** The one row Needs you draws of a single thing that waits. */
const entryOf = (item: WaitingItem): NeedsYouEntry => {
  const [entry] = needsYouList([item]).work;
  if (entry === undefined) throw new Error("no row");
  return entry;
};

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts |       admissionRefusalWords(error) !== null) →       error === "")
it("MN-KEYREFUSED: A Mate whose agent took no turn, its API key refused, its sign-in run out or its budget spent, opens to why; breaks: the card asks the Mate to fix it, which is refused the same way again", () => {
  const kit = (error: string) =>
    ({
      projectId: "kit",
      name: "Kit",
      tint: "olive",
      shape: "hexagon",
      face: "needs",
      kind: "failed",
      appName: "Tea",
      error,
    }) as const;
  const said = (error: string) => {
    const item: WaitingItem = { kind: "failed", key: "f:kit", mate: kit(error) };
    return { word: needsYouRow(item).word, label: projectWaitLabel(entryOf(item)) };
  };
  for (const refused of [
    openCodeKeyRefusedWords(OPENCODE_KEY_PROVIDERS[0]!, true),
    openCodeKeyRefusedWords(OPENCODE_KEY_PROVIDERS[0]!, false),
    "Claude could not authenticate. For subscription login, run `claude auth login` on this environment's machine, then start a new thread. For API-key authentication, check this instance's configured credentials.",
    "Payment Required: You have exhausted your budget. Please add funds to continue using the API.",
  ]) {
    expect(said(refused)).toEqual({ word: "See why", label: "See why Kit stopped in Tea" });
    expect(fixRequest(kit(refused))).toBeUndefined();
  }
  expect(said("The type check stopped")).toEqual({
    word: "Ask Kit to fix it",
    label: "Ask Kit to fix it in Tea",
  });
  expect(fixRequest(kit("The type check stopped"))?.error).toBe("The type check stopped");
});

// witness: apps/web/src/zerops/waitingKinds.ts |     whose: work.single ? `${name}'s ${work.words}` : `${work.words} from ${name}`, →     whose: work.single ? `${name}'s change` : `${work.words} from ${name}`,
it("MN442: The Overview card calls a Draft a draft", () => {
  const change = {
    groupId: "tea",
    appName: "Tea",
    repository: "shop",
    number: 7,
    title: "Gift cards at checkout",
  };
  for (const [reviewCounts, words] of [
    [{ drafts: 1, changes: 0 }, "Accept Raya's draft in Tea: Gift cards at checkout"],
    [{ drafts: 0, changes: 1 }, "Accept Raya's change in Tea: Gift cards at checkout"],
    [{ drafts: 2, changes: 0 }, "Accept 2 drafts from Raya in Tea"],
    [{ drafts: 1, changes: 1 }, "Accept 1 draft and 1 change from Raya in Tea"],
  ] as const) {
    expect(
      projectWaitLabel(
        entryOf({
          kind: "change",
          key: "m:raya",
          mate: {
            projectId: "raya",
            name: "Raya",
            tint: "olive",
            shape: "hexagon",
            face: "needs",
            kind: "change",
            reviewCounts,
            change,
          },
        }),
      ),
    ).toBe(words);
  }
});

// witness: apps/web/src/zerops/waiting.logic.ts |       items: group.items.map((held) => ({ item: held, row: { ...needsYouRow(held), word: null } })), →       items: group.items.map((held) => ({ item: held, row: needsYouRow(held) })),
it("MN-CARDHOLD: The Overview card says the hold one press frees across its changes once, counted, as Needs you does; breaks: the card repeats Reconnect GitHub on every held change", () => {
  const mate = (projectId: string, name: string, number: number) =>
    ({
      kind: "change",
      key: `m:${projectId}:${String(number)}`,
      mate: {
        projectId,
        name,
        tint: "olive",
        shape: "hexagon",
        face: "needs",
        kind: "change",
        change: {
          groupId: "tea",
          appName: "Tea",
          repository: "shop",
          number,
          title: `Change ${String(number)}`,
          need: "reconnect",
        },
      },
    }) as const;
  const { work, count } = needsYouList([
    {
      kind: "question",
      key: "q:juno",
      mate: {
        projectId: "juno",
        name: "Juno",
        tint: "olive",
        shape: "hexagon",
        face: "needs",
        kind: "question",
      },
    },
    mate("tess", "Tess", 21),
    mate("wren", "Wren", 22),
    mate("wren", "Wren", 23),
  ]);
  expect(
    work.map((entry) =>
      entry.kind === "hold" ? entry.items.map(({ row }) => row.word) : entry.kind,
    ),
  ).toEqual(["one", [null, null, null]]);
  expect(count).toBe(2);
});

// witness: apps/web/src/zerops/waiting.logic.ts |     .toSorted((a, b) => a.rank - b.rank || b.since - a.since || a.at - b.at) →     .toSorted((a, b) => b.since - a.since || a.at - b.at)
it("MN-CARDWAITS: Needs you holds whatever a person or a Mate wants of the reader, a release of theirs that failed first, then whoever cannot go on, then what people ask by name, then work to check, the newest first in each; breaks: a merge or a release a colleague asked for is counted and stands nowhere, or finished work hides a waiting question", () => {
  const face = { tint: "olive", shape: "hexagon", face: "needs" } as const;
  const kim = { called: "Kim", avatarUrl: null };
  const change = {
    groupId: "tea",
    appName: "Tea",
    repository: "shop",
    number: 18,
    title: "Faster search",
  };
  const items: ReadonlyArray<WaitingItem> = [
    {
      kind: "change",
      key: "c:21",
      since: "2026-12-20T10:00:00.000Z",
      mate: {
        ...face,
        projectId: "raya",
        name: "Raya",
        kind: "change",
        reviewCounts: { drafts: 1, changes: 0 },
        change: { ...change, number: 21, title: "Seasonal list" },
      },
    },
    {
      kind: "work",
      key: "c:18",
      since: "2026-12-20T07:00:00.000Z",
      change: { ...change, need: "merge", askedBy: kim },
    },
    {
      kind: "release-asked",
      key: "release",
      since: "2026-12-20T09:00:00.000Z",
      asked: {
        groupId: "tea",
        name: "Tea",
        by: [kim],
        requests: [],
        count: 1,
        title: "Gift cards",
      },
    },
    {
      kind: "question",
      key: "m:raya",
      since: "2026-12-20T08:00:00.000Z",
      mate: { ...face, projectId: "raya", name: "Raya", kind: "question", text: "Which tea?" },
    },
    {
      kind: "release-asked",
      key: "other",
      since: "2026-12-20T11:00:00.000Z",
      asked: { groupId: "coffee", name: "Coffee", by: [kim], requests: [], count: 3 },
    },
    {
      kind: "release",
      key: "failed",
      release: { outcome: "release-failed", groupId: "tea", name: "Tea", tag: "v4" },
    },
  ];
  const { work } = needsYouList(items);
  expect(work.map((entry) => (entry.kind === "one" ? entry.row.title : entry.title))).toEqual([
    "Release v4 failed",
    "Raya asks: Which tea?",
    "Kim asks you to release 3 changes",
    "Kim asks you to release: Gift cards",
    "Kim asks you to merge: Faster search",
    "Raya's draft: Seasonal list",
  ]);
  // One Mate's changes stand side by side, of several projects: each press names its own.
  expect(projectWaitLabel(work[5]!)).toBe("Accept Raya's draft in Tea: Seasonal list");
});

// witness: apps/web/src/zerops/waiting.logic.ts |   return (unasked ? said : undefined) ?? row.title; →   return row.title;
it("MN-CARDSAID: An answered question's row keeps the question until it goes, and a new question takes its place; breaks: the words change to Raya asks you under the press that answered them", () => {
  const asked = (
    text: string | undefined,
    held?: { readonly on: "origin"; readonly name: string },
  ) =>
    entryOf({
      kind: "question",
      key: "m:raya",
      mate: {
        projectId: "raya",
        name: "Raya",
        tint: "olive",
        shape: "hexagon",
        face: "needs",
        kind: "question",
        text,
        held,
      },
    });
  const said = needsYouWords(asked("Which tea?"), undefined);
  expect(said).toBe("Raya asks: Which tea?");
  expect(needsYouWords(asked(undefined), said)).toBe(said);
  expect(needsYouWords(asked("Which cup?"), said)).toBe("Raya asks: Which cup?");
  expect(needsYouWords(asked(undefined), undefined)).toBe("Raya asks you");
  expect(needsYouWords(asked(undefined, { on: "origin", name: "acme/shop" }), said)).toBe(
    "Raya waits for an Owner or Admin to bring in acme/shop",
  );
});
