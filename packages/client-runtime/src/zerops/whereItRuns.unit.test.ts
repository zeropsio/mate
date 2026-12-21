import { expect, it } from "vite-plus/test";
import { agoWords } from "@t3tools/shared/timeWords";

import {
  draftRows,
  mainRows,
  whereAddress,
  whereRowWords,
  withDraftAddress,
  type WhereRow,
} from "./whereItRuns.ts";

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
      change: expect.objectContaining({ number: 9 }),
    },
  ]);
  expect(draftRows([...changes, draft("c".repeat(40))], open, repos)[0]?.words).toEqual([
    "built on main ccccccc",
  ]);
  expect(draftRows([...changes, draft(a)], open, repos, "other")).toEqual([]);
  expect(draftRows([...changes, draft(a)], new Set(), repos)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/whereItRuns.ts |   const address = links.kind === "none" ? undefined : whereAddress(links.parts); →   const address = undefined;
it("ZV-WIR-ADDRESS: A Draft Preview's row in Where it runs carries its front door's address, the first part that answers; with none it says why and what gives it one: the build passing, a Rebuild, or its Mate opening a part on the web; unread, the row stays as it is; breaks: Karel reads where each thing runs but has no address to open it (Karel 12-20 nemám adresy nikde)", () => {
  const row: WhereRow = {
    key: "draft:4",
    kind: "draft",
    title: "Draft #4 preview",
    words: ["built on main 0f317d2"],
  };
  const door = { url: "https://app-4.prg1.zerops.app", host: "app-4.prg1.zerops.app" };
  expect(whereAddress([{}, { address: { ...door, groupId: "g" } as never }])).toEqual(door);
  expect(withDraftAddress(row, { kind: "copy", parts: [{}, { address: door }] })).toEqual({
    ...row,
    address: door,
  });
  expect(withDraftAddress(row, { kind: "building", parts: [{}] }).words).toEqual([
    "built on main 0f317d2",
    "its address comes once the build passes",
  ]);
  expect(withDraftAddress(row, { kind: "failed", parts: [] }).words.at(-1)).toBe(
    "no address: its build failed, a Rebuild gives it one",
  );
  expect(withDraftAddress(row, { kind: "none" }).words.at(-1)).toBe(
    "no address: no part answers on the web, ask its Mate to open one",
  );
  expect(withDraftAddress(row, undefined)).toBe(row);
});
