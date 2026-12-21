import { expect, it } from "vite-plus/test";

import { diffChoices, type DiffRepositoryRead } from "./DiffPanel.logic";

type Status = Exclude<DiffRepositoryRead["status"], string | null>;

// witness: apps/web/src/components/DiffPanel.logic.ts | clean: committed, → clean: true,
it("RPB-DIFFCLEAN: What changed may say everything is committed or merged only where git's status finds no changed file and no commit ahead; breaks: with whitespace hidden, a file whose only change is indentation reads as committed", () => {
  const repository = { name: "app", label: "app", cwd: "/var/www/app" };
  const clean = (files: number, ahead: number) => {
    const status = {
      isRepo: true,
      isDefaultRef: false,
      hasUpstream: true,
      workingTree: {
        files: Array.from({ length: files }, () => ({ path: "a", insertions: 1, deletions: 1 })),
        insertions: files,
        deletions: files,
      },
      aheadCount: ahead,
      aheadOfDefaultCount: ahead,
    } as unknown as Status;
    return diffChoices([{ repository, status }]).map((choice) => choice.clean);
  };
  expect(clean(1, 0)).toEqual([false, false]);
  expect(clean(0, 1)).toEqual([true, false]);
  expect(clean(0, 0)).toEqual([true, true]);
});
