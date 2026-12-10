import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import { originOf } from "./boardOrigin.ts";

// witness: packages/client-runtime/src/zerops/work/boardOrigin.ts | ? `issue #${String(source.number)}` → ? task.label
it("WSA194: A task from a GitHub issue says it short on its row, issue and number, and its repository with who opened it in full; breaks: every issue row repeats the repository's whole name and the issue's number drowns in it", () => {
  const task = {
    label: "fernhill/plant-shop#31",
    url: "https://github.com/fernhill/plant-shop/issues/31",
    source: {
      kind: "github-issue",
      repo: "fernhill/plant-shop",
      number: 31,
      url: "https://github.com/fernhill/plant-shop/issues/31",
      title: "Sort plants by light needs",
      author: "rhea",
    },
  } as unknown as HqAppTask;
  const { kind, words, full } = originOf(task, {});
  expect({ kind, words, full }).toEqual({
    kind: "github-issue",
    words: "issue #31",
    full: "fernhill/plant-shop#31, asked by rhea",
  });
});
