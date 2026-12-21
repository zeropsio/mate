import {
  OPENCODE_KEY_PROVIDERS,
  openCodeKeyRefusedWords,
} from "@t3tools/shared/openCodeKeyProviders";
import { expect, it } from "vite-plus/test";

import { projectWaits, projectWaitWords } from "./projects/projectCard.logic";

// witness: apps/web/src/zerops/waiting.logic.ts |   kind === "failed" && organizationKeyRefused(error); →   kind === "failed" && error === undefined;
it("MN-KEYREFUSED: A Mate stopped by the organization's refused API key says so and opens to why; breaks: the card asks the Mate to fix it, which the same key refuses again", () => {
  const words = (error: string) =>
    projectWaitWords({
      kind: "ask",
      key: "f:kit",
      ask: "failed",
      mate: {
        projectId: "kit",
        name: "Kit",
        tint: "olive",
        shape: "hexagon",
        face: "needs",
        kind: "failed",
        error,
      },
    });
  expect(words(openCodeKeyRefusedWords(OPENCODE_KEY_PROVIDERS[0]!, true))).toEqual({
    text: "Kit's API key was refused",
    verb: "See why",
  });
  expect(words("The type check stopped")).toEqual({ text: "Kit failed", verb: "Ask to fix it" });
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | : `${name}'s ${work.words}: ${wait.change.title}`, → : `${name}'s change: ${wait.change.title}`,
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
        kind: "review",
        key: "m:raya",
        mate: {
          projectId: "raya",
          name: "Raya",
          tint: "olive",
          shape: "hexagon",
          face: "needs",
          kind: "change",
          reviewCounts,
        },
        change,
      }).text,
    ).toBe(words);
  }
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | else if (entry.groupId === input.flow.groupId) → else if (entry.groupId !== input.flow.groupId)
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
    ["ask", null],
    ["hold", 3],
  ]);
});
