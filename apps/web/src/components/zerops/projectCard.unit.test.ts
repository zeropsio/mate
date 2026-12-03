import { expect, it } from "vite-plus/test";

import { projectWaitWords } from "./projects/projectCard.logic";

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | : `${name}'s ${work.words}: ${wait.change.title}`, → : `${name}'s change: ${wait.change.title}`,
it("MN228: The Overview card calls a Draft a draft", () => {
  const change = { groupId: "tea", repository: "shop", number: 7, title: "Gift cards at checkout" };
  for (const [reviewCounts, words] of [
    [{ drafts: 1, changes: 0 }, "Raya's draft: Gift cards at checkout"],
    [{ drafts: 0, changes: 1 }, "Raya's change: Gift cards at checkout"],
    [{ drafts: 2, changes: 0 }, "2 drafts from Raya to review"],
    [{ drafts: 1, changes: 1 }, "1 draft and 1 change from Raya to review"],
  ] as const) {
    expect(
      projectWaitWords({
        kind: "review",
        key: "m:raya",
        act: { kind: "press", label: "Review" },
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
