import {
  OPENCODE_KEY_PROVIDERS,
  openCodeKeyRefusedWords,
} from "@t3tools/shared/openCodeKeyProviders";
import { expect, it } from "vite-plus/test";

import {
  fixRequest,
  projectWaitLabel,
  projectWaits,
  projectWaitWords,
} from "~/zerops/projectWaits.logic";

// witness: apps/web/src/zerops/waiting.logic.ts |   kind === "failed" && organizationKeyRefused(error); →   kind === "failed" && error === undefined;
it("MN-KEYREFUSED: A Mate stopped by the organization's refused API key says so and opens to why; breaks: the card asks the Mate to fix it, which the same key refuses again", () => {
  const kit = (error: string) =>
    ({
      projectId: "kit",
      name: "Kit",
      tint: "olive",
      shape: "hexagon",
      face: "needs",
      kind: "failed",
      error,
    }) as const;
  const words = (error: string) =>
    projectWaitWords({
      kind: "one",
      key: "f:kit",
      item: { kind: "failed", key: "f:kit", mate: kit(error) },
    });
  const refused = openCodeKeyRefusedWords(OPENCODE_KEY_PROVIDERS[0]!, true);
  expect(words(refused)).toEqual({ text: "Kit's API key was refused", verb: "See why" });
  expect(fixRequest(kit(refused))).toBeUndefined();
  expect(words("The type check stopped")).toEqual({ text: "Kit failed", verb: "Ask to fix it" });
  expect(fixRequest(kit("The type check stopped"))?.error).toBe("The type check stopped");
});

// witness: apps/web/src/zerops/projectWaits.logic.ts | : `${work.whose}: ${change.title}`; → : `${item.mate.name}'s change: ${change.title}`;
it("MN442: The Overview card calls a Draft a draft", () => {
  const change = {
    groupId: "tea",
    appName: "Tea",
    repository: "shop",
    number: 7,
    title: "Gift cards at checkout",
  };
  for (const [reviewCounts, words] of [
    [{ drafts: 1, changes: 0 }, "Raya's draft: Gift cards at checkout"],
    [{ drafts: 0, changes: 1 }, "Raya's change: Gift cards at checkout"],
    [{ drafts: 2, changes: 0 }, "2 drafts from Raya ready"],
    [{ drafts: 1, changes: 1 }, "1 draft and 1 change from Raya ready"],
  ] as const) {
    expect(
      projectWaitWords({
        kind: "one",
        key: "m:raya",
        item: {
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
        },
      }).text,
    ).toBe(words);
  }
});

// witness: apps/web/src/zerops/projectWaits.logic.ts | : entry.groupId === groupId → : entry.groupId !== groupId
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
  const waits = projectWaits({
    items: [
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
    ],
    flow: {
      groupId: "tea",
      mates: [{ projectId: "juno" }, { projectId: "tess" }, { projectId: "wren" }],
    },
  });
  expect(
    waits.map((wait) => [wait.kind, wait.kind === "hold" ? wait.entry.items.length : null]),
  ).toEqual([
    ["one", null],
    ["hold", 3],
  ]);
});

// witness: apps/web/src/zerops/projectWaits.logic.ts | .toSorted((left, right) => waitRank(left) - waitRank(right)); → ;
it("MN-CARDWAITS: The card holds whatever a person or a Mate wants of the reader in the project, whoever cannot go on first, then what people ask by name, then work to check; breaks: a merge or a release a colleague asked for is counted and stands nowhere, or finished work hides a waiting question", () => {
  const face = { tint: "olive", shape: "hexagon", face: "needs" } as const;
  const kim = { called: "Kim", avatarUrl: null };
  const change = {
    groupId: "tea",
    appName: "Tea",
    repository: "shop",
    number: 18,
    title: "Faster search",
  };
  const items: Parameters<typeof projectWaits>[0]["items"] = [
    {
      kind: "change",
      key: "c:21",
      mate: {
        ...face,
        projectId: "raya",
        name: "Raya",
        kind: "change",
        reviewCounts: { drafts: 1, changes: 0 },
        change: { ...change, number: 21, title: "Seasonal list" },
      },
    },
    { kind: "work", key: "c:18", change: { ...change, need: "merge", askedBy: kim } },
    {
      kind: "release-asked",
      key: "release",
      asked: { groupId: "tea", name: "Tea", by: [kim], titles: ["Gift cards"] },
    },
    {
      kind: "question",
      key: "m:raya",
      mate: { ...face, projectId: "raya", name: "Raya", kind: "question", text: "Which tea?" },
    },
    {
      kind: "release-asked",
      key: "other",
      asked: { groupId: "coffee", name: "Coffee", by: [kim], titles: ["Beans"] },
    },
  ];
  const waits = projectWaits({ items, flow: { groupId: "tea", mates: [{ projectId: "raya" }] } });
  expect(waits.map((wait) => projectWaitWords(wait).text)).toEqual([
    "Raya asks: Which tea?",
    "Kim asks you to merge: Faster search",
    "Kim asks you to release: Gift cards",
    "Raya's draft: Seasonal list",
  ]);
  // One Mate's changes stand side by side: each press names its own.
  expect(projectWaitLabel(waits[3]!, "Tea")).toBe("Accept Raya's draft in Tea: Seasonal list");
});
