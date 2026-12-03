import { HqNavigationMate, type HqMateWork } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { composerStandingStates } from "./__fixtures__/mateStanding.ts";
import { mateStandingStrip } from "./mateNextStep.ts";
import {
  draftChatWorking,
  mateWorkRows,
  mateWorkStandingRows,
  type MateWorkRows,
} from "./mateWork.ts";
import { mateWorkLiterals as literal } from "./standingLiterals.ts";

const decodeMate = Schema.decodeUnknownSync(HqNavigationMate);
const [footer] = literal.footer.lines;
const [, rin] = literal.list.lines;
const [colours, search] = literal.twoBranchChanges;
const [joined] = literal.twoBranches.lines;
const secondCrewmate = {
  ...joined,
  branch: "crew/ada",
  holder: { crewmate: { handle: "ada", name: "Ada" } },
};
const thirdCrewmate = {
  ...joined,
  branch: "crew/sam",
  holder: { crewmate: { handle: "sam", name: "Sam" } },
};
const searchHelper = { ...joined, branch: "helper/search", kind: "helper" } as const;
const reader = { mateName: "Wren", person: () => undefined, clock: (at: string) => at };
const fromHq = (work?: HqMateWork) => {
  const reported = decodeMate({ ...literal.mate, ...(work === undefined ? {} : { work }) }).work;
  return reported != null && "lines" in reported ? reported : undefined;
};
const rowValues = ({
  branch,
  kind,
  phraseKey,
  unsaved,
  unpushed,
}: MateWorkRows["notDraftYet"][number]) => [branch, kind, phraseKey, unsaved, unpushed];

// witness: packages/client-runtime/src/zerops/mateWork.ts | beads: 0, → beads: 1,
it("ZV323: A Mate with no work report contributes zero inventory rows and beads", () => {
  expect(fromHq()).toBeUndefined();
  expect(mateWorkRows(fromHq(), [], false)).toEqual({
    notDraftYet: [],
    writersByChange: new Map(),
    beads: 0,
    lastSeen: null,
  });
});

// witness: packages/client-runtime/src/zerops/mateWork.ts | line.unsaved > 0 || line.unpushed > 0 → line.unsaved > 0 && line.unpushed > 0
it("ZV324: Unsaved files on a lease without a change add a row and a bead", () => {
  const work = mateWorkRows(fromHq(literal.footer), literal.twoBranchChanges, true);
  expect(work.notDraftYet.map(rowValues)).toEqual([["footer-fix", "lease", "workspace", 3, 0]]);
  expect(work.beads).toBe(1);
});

// witness: packages/client-runtime/src/zerops/mateWork.ts | line.change === undefined && → (line.change === undefined || line.kind === "lease") &&
it("ZV325: A lease joined to a change contributes no inventory row or extra bead", () => {
  const report = { at: literal.footer.at, lines: [{ ...footer, change: colours.number }] };
  const work = mateWorkRows(fromHq(report), literal.twoBranchChanges, true);
  expect(work.notDraftYet).toEqual([]);
  expect(work.beads).toBe(0);
});

// witness: packages/client-runtime/src/zerops/mateWork.ts | line.unsaved > 0 || line.unpushed > 0 → line.unsaved >= 0 || line.unpushed > 0
it("ZV326: An idle clean copy contributes no inventory row or bead", () => {
  const report = { at: literal.footer.at, lines: [{ ...footer, unsaved: 0 }] };
  const work = mateWorkRows(fromHq(report), literal.twoBranchChanges, true);
  expect(work.notDraftYet).toEqual([]);
  expect(work.beads).toBe(0);
});

// witness: packages/client-runtime/src/zerops/mateWork.ts | Number(right.writes !== undefined) - Number(left.writes !== undefined) || → Number(left.writes !== undefined) - Number(right.writes !== undefined) ||
it("ZV327: Copies and branches keep their kind and counts with writers first and ties by branch", () => {
  const report = {
    at: literal.list.at,
    lines: [
      { ...footer, kind: "branch", branch: "sidebar", unsaved: 0, unpushed: 1 },
      { ...literal.offline.lines[1], branch: "crew/idle" },
      { ...footer, kind: "worktree", branch: "colours", unsaved: 0, unpushed: 2 },
      { ...rin, unsaved: 0 },
      footer,
      { ...footer, kind: "helper", branch: "helper-a", writes: "search-box", unsaved: 1 },
    ],
  } satisfies HqMateWork;
  const work = mateWorkRows(fromHq(report), literal.listChanges, true);
  expect(work.notDraftYet.map(rowValues)).toEqual([
    ["helper-a", "helper", "helper", 1, 0],
    ["crew/rin", "crew-copy", "crew-copy", 0, 0],
    ["crew/idle", "crew-copy", "crew-copy", 4, 0],
    ["footer-fix", "lease", "workspace", 3, 0],
    ["colours", "worktree", "workspace", 0, 2],
    ["sidebar", "branch", "branch", 0, 1],
  ]);
  expect(work.notDraftYet[1]?.writer).toEqual({ name: "Rin", piece: "Search box" });
  expect(work.notDraftYet[2]?.writer).toBeUndefined();
  expect(work.beads).toBe(6);
});

// witness: packages/client-runtime/src/zerops/mateWork.ts | if (isUnattachedWork(line)) { → if ((linked || line.unpushed === 0) && isUnattachedWork(line)) {
it("ZV328: An offline Mate keeps rows with unsaved files or unpushed commits in unsaved-count and branch order without naming writers", () => {
  const report = {
    ...literal.offline,
    lines: [
      { ...literal.offline.lines[1], unsaved: 1 },
      { ...footer, kind: "worktree", branch: "titles", unsaved: 0, unpushed: 4 },
      { ...footer, kind: "branch", branch: "sidebar", unsaved: 0, unpushed: 2 },
      footer,
    ],
  } satisfies HqMateWork;
  const offline = mateWorkRows(fromHq(report), literal.listChanges, false);
  expect(offline.notDraftYet.map(rowValues)).toEqual([
    ["footer-fix", "lease", "workspace", 3, 0],
    ["crew/rin", "crew-copy", "crew-copy", 1, 0],
    ["sidebar", "branch", "branch", 0, 2],
    ["titles", "worktree", "workspace", 0, 4],
  ]);
  expect(offline.notDraftYet.every(({ writer }) => writer === undefined)).toBe(true);
  expect(offline).toMatchObject({ beads: 4, lastSeen: report.at });
});

// witness: packages/client-runtime/src/zerops/mateWork.ts | crewmates: line.kind === "crew-copy" ? [...writers.crewmates, name] : writers.crewmates, → crewmates: [...writers.crewmates, name],
it("ZV329: The strip names up to two active crewmates on the Draft they joined and counts any others, leaving another Draft ready for Review", () => {
  const report = {
    at: literal.twoBranches.at,
    lines: [
      joined,
      secondCrewmate,
      thirdCrewmate,
      searchHelper,
      { ...thirdCrewmate, repo: "styles" },
    ],
  } satisfies HqMateWork;
  const work = mateWorkRows(fromHq(report), literal.twoBranchChanges, true);
  expect(work.writersByChange.get("web")).toEqual(
    new Map([[search.number, { crewmates: ["Rin", "Ada", "Sam"], helpers: 1 }]]),
  );
  expect(work.writersByChange.get("styles")?.get(search.number)).toEqual({
    crewmates: ["Sam"],
    helpers: 0,
  });
  expect(work.notDraftYet).toEqual([]);
  const rows = mateWorkStandingRows(literal.twoBranchChanges, reader, work);
  const strip = mateStandingStrip(rows, reader.mateName);
  expect(strip?.rows.map(({ number, phraseKey, button }) => [number, phraseKey, button])).toEqual([
    [colours.number, "ready", "Review"],
    [search.number, "working", "View"],
  ]);
  const summary = strip?.rows[1]?.words.summary;
  expect(summary).toContain("Rin");
  expect(summary).toContain("Ada");
  expect(summary).not.toContain("Sam");
  expect(summary).toContain("+1");
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | return { title, detail, ...(surface === "strip" ? { summary: title } : {}) }; → return { title, detail };
it("ZV362: A strip row's words come from the standing's words whatever rows stand beside it, and only rows that ask are counted for you", () => {
  const firstVersion = composerStandingStates["S-first"]!.changes[0]!;
  const built = composerStandingStates["S-built"]!.changes[0]!;
  const noWork = mateWorkRows(undefined, [], false);

  for (const [ready, lines] of [
    [colours, [searchHelper]],
    [firstVersion, [joined]],
    [built, [joined, secondCrewmate]],
  ] as const) {
    const alone = mateWorkStandingRows([ready], reader, noWork)[0]!;
    expect(alone.words.summary).toBe(alone.words.title);

    const changes = [ready, search];
    const work = mateWorkRows(fromHq({ ...literal.twoBranches, lines }), changes, true);
    const strip = mateStandingStrip(mateWorkStandingRows(changes, reader, work), reader.mateName);
    expect(strip).toMatchObject({
      heading: { count: 1, asks: true },
      asking: [alone],
      lines: [
        alone,
        {
          number: search.number,
          asks: false,
          words: { detail: search.title },
        },
      ],
    });
  }

  const changes = [colours, { ...firstVersion, number: 3, title: "Layout" }, search];
  const work = mateWorkRows(fromHq(literal.twoBranches), changes, true);
  const strip = mateStandingStrip(mateWorkStandingRows(changes, reader, work), reader.mateName);
  expect(strip?.heading).toMatchObject({ count: 2, asks: true });
});

// witness: packages/client-runtime/src/zerops/mateWork.ts | line.repo === repo && line.change === number && → line.repo === repo && line.change !== undefined &&
it("ZV373: A Draft's chat works only while the conversation that holds that Draft's copy works; breaks: a ready Draft says its Mate is working when another chat is", () => {
  const held = { ...footer, change: 1, holder: { conversationId: "chat-1" } };
  const other = {
    ...footer,
    branch: "search-box",
    change: 2,
    holder: { conversationId: "chat-2" },
  };
  const writing = { ...held, writes: held.branch };
  const { holder: _holder, ...unheld } = held;
  const taskOnly = { ...rin, change: 1, holder: { taskId: "task-1" } };
  const crewmate = { ...joined, change: 1 };
  const helper = { ...searchHelper, change: 1, holder: { conversationId: "chat-1" } };
  const rows = [
    ["its chat works", [held], ["chat-1"], "web", 1, true],
    ["its chat is idle", [held], [], "web", 1, undefined],
    ["no report", undefined, ["chat-1"], "web", 1, undefined],
    ["no line for the change", [footer], ["chat-1"], "web", 1, undefined],
    ["no holder", [unheld], ["chat-1"], "web", 1, undefined],
    ["a crewmate holds it", [crewmate], ["chat-1"], "web", 1, undefined],
    ["a task holds it", [taskOnly], ["chat-1"], "web", 1, undefined],
    ["a helper's copy", [helper], ["chat-1"], "web", 1, undefined],
    ["two Drafts, the working chat's", [held, other], ["chat-2"], "web", 2, true],
    ["two Drafts, the idle chat's", [held, other], ["chat-2"], "web", 1, undefined],
    ["the same branch in another repository", [held], ["chat-1"], "api", 1, undefined],
    ["writes names it, its chat idle", [writing], ["chat-2"], "web", 1, undefined],
  ] as const;
  for (const [label, lines, working, repo, number, expected] of rows) {
    const chats: ReadonlyArray<string> = working;
    const answer = draftChatWorking(lines, repo, number, (id) => chats.includes(id));
    expect(answer, label).toBe(expected);
  }
});
