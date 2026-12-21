import { expect, it } from "vite-plus/test";
import { agoWords } from "@t3tools/shared/timeWords";

import { draftRows, mainRows, whereRowWords } from "./whereItRuns.ts";

const now = Date.parse("2026-12-21T03:00:00.000Z");
const a = "a".repeat(40);
const b = "b".repeat(40);

// witness: packages/client-runtime/src/zerops/whereItRuns.ts |   if (by.kind === "change") return WHERE_IT_RUNS_WORDS.movedBy.change(by.number); →   if (by.kind === "change") return WHERE_IT_RUNS_WORDS.movedBy.push;
it("ZV-WIR-MAIN: Main's row in Where it runs names the GitHub branch main follows, its head and when and by which change it moved, and a repository with no commit yet says the first merge puts one there; breaks: a person whose default branch is trunk cannot tell where Mate merges or what moved it (Karel 12-21 GitHub)", () => {
  const movedAt = "2026-12-21T02:00:00.000Z";
  const rows = mainRows([
    {
      name: "app",
      role: "project",
      mainHead: a,
      mirror: { branch: "trunk" } as never,
      main: {
        branch: "trunk",
        head: b,
        movedAt,
        movedBy: { kind: "change", mateId: "m", number: 7 },
      },
    },
    { name: "api", role: "project", mainHead: null, mirror: null } as never,
    { name: "recipe", role: "recipe", mainHead: a, mirror: null } as never,
  ]);
  expect(rows.map((row) => ({ ...row, words: whereRowWords(row, now), moved: undefined }))).toEqual(
    [
      {
        key: "main:app",
        kind: "main",
        title: "GitHub main · app",
        words: [
          "follows trunk",
          "bbbbbbb",
          `moved ${agoWords(movedAt, now, { style: "sentence" })} by #7`,
        ],
        moved: undefined,
      },
      {
        key: "main:api",
        kind: "main",
        title: "Main · api",
        words: ["No commit yet: the first merge puts one here"],
        moved: undefined,
      },
    ],
  );
});

// witness: packages/client-runtime/src/zerops/whereItRuns.ts |   return merges.length - 1 - from; →   return 0;
it("ZV-WIR-DRAFT: A Draft Preview's row names the main commit it was built on and how many merges main took since, and leaves the count out where HQ's merges do not reach main's head; breaks: a Draft Preview looks current while main moved past it", () => {
  const merged = (number: number, sha: string, at: string) => ({
    number,
    mateProjectId: "mate",
    mergedAt: at,
    repos: [{ repo: "app", mergedSha: sha }],
  });
  const draft = (main: string) => ({
    number: 9,
    mateProjectId: "mate",
    mergedAt: null,
    repos: [{ repo: "app" }],
    previewBuild: { state: "passed", repos: [{ repo: "app", main }] },
  });
  const changes = [
    merged(5, a, "2026-12-20T10:00:00.000Z"),
    merged(6, b, "2026-12-20T11:00:00.000Z"),
  ];
  const open = new Set([9]);
  const repos = [{ name: "app", role: "project", mainHead: b, mirror: null } as never];
  expect(draftRows([...changes, draft(a)], open, repos)).toEqual([
    {
      key: "draft:9",
      kind: "draft",
      title: "Draft #9 preview",
      words: ["built on main aaaaaaa", "1 behind"],
    },
  ]);
  expect(draftRows([...changes, draft("c".repeat(40))], open, repos)[0]?.words).toEqual([
    "built on main ccccccc",
  ]);
  expect(draftRows([...changes, draft(a)], open, repos, "other")).toEqual([]);
  expect(draftRows([...changes, draft(a)], new Set(), repos)).toEqual([]);
});
