import { expect, it } from "vite-plus/test";

import { composerStandingStates } from "./__fixtures__/mateStanding.ts";
import type { ChangeAct } from "./changeAct.ts";
import type { ChangeStanding, ChangeStandingRead } from "./changeStanding.ts";
import { mateNextStep, mateStandingRows, mateStandingStrip } from "./mateNextStep.ts";
import type { FlowPullRequest } from "./projectFlow.ts";
import { navigationStandingLiteral, navigationStandingLiterals } from "./standingLiterals.ts";
import { standingRow } from "./standingTable.ts";

const AT = "2026-11-01T08:00:00Z";

const change = (
  number: number,
  mergeability: FlowPullRequest["mergeability"],
): FlowPullRequest => ({
  repository: "webdev",
  number,
  title: `Change ${number}`,
  kind: "code",
  mateProjectId: "m1",
  url: undefined,
  mergeability,
  behind: false,
  merged: false,
  mergedAt: undefined,
  headSha: undefined,
  baseBranch: "main",
  line: "",
  updatedAt: AT,
  state: "open",
  ready: true,
});

const pullRequests = [
  change(1, "mergeable"),
  change(2, "mergeable"),
  change(3, "conflicting"),
  change(4, "mergeable"),
  change(5, "mergeable"),
];

/** #4 the person already asked for; #5 is being merged; the rest wait for the person's ask. */
const standingOf = (pull: FlowPullRequest): ChangeStandingRead => {
  const standing: ChangeStanding =
    pull.number === 4 ? { kind: "waiting", by: "me", at: AT, mine: true } : { kind: "to-ask" };
  const act: ChangeAct | undefined = pull.number === 5 ? { kind: "merging" } : undefined;
  return { standing, word: "", who: "", ...(act === undefined ? {} : { act }) };
};

const queueOf = (yours: boolean) => {
  const step = mateNextStep({
    pullRequests,
    mateProjectId: "m1",
    mateName: "Nova",
    yours,
    standingOf,
  });
  return step.kind === "review" ? step.queue?.map((pull) => pull.number) : undefined;
};

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | (entry) => merges(entry) && !busy(entry) && !asked.includes(entry) && !isTheirs(entry), → (entry) => merges(entry) && !asked.includes(entry) && !isTheirs(entry),
it("ZV141: Reviewing together takes every change waiting on the person, leaving out one that does not merge, one already asked for, one being merged and a colleague's Mate's", () => {
  expect(queueOf(true)).toEqual([2, 1]);
  expect(queueOf(false)).toEqual([]);
});

const reader = {
  mateName: "Theo",
  person: () => undefined,
  clock: (iso: string) => iso.slice(11, 16),
};

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | if (row === undefined || row.tone === "none" || row.phraseKey === null) return []; → if (row === undefined || row.phraseKey === null) return [];
it("ZV+5: The composer shows HQ's visible standing for each change and clears the strip when HQ gives no standing; breaks: a working draft or last account's row stays on screen", () => {
  for (const change of navigationStandingLiterals) {
    const hq = standingRow(change);
    const strip = mateStandingStrip(mateStandingRows([change], reader), reader.mateName, false);
    if (hq?.tone === "none") {
      expect(strip, change.title).toBeUndefined();
    } else {
      const mayDecide = hq?.presses.includes("merge") || hq?.presses.includes("ask");
      expect(
        strip?.rows.map((row) => [row.number, row.phraseKey, row.button]),
        change.title,
      ).toEqual([[change.number, hq?.phraseKey, change.asks || mayDecide ? "Review" : "View"]]);
      expect(strip?.asking.length, change.title).toBe(Number(change.asks));
      expect(strip?.reviewAll, change.title).toBe(false);
    }
    const unread = navigationStandingLiteral(change.number, change.title, {});
    expect(
      mateStandingStrip(mateStandingRows([unread], reader), reader.mateName, false),
    ).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | reviewAll: asking.length > 1, → reviewAll: asking.length > 0,
it("ZV+7: Theo's two drafts keep their own buttons and Review all appears only once both ask; breaks: one draft waiting for a stage produces Review all", () => {
  const waiting = mateStandingStrip(
    mateStandingRows(composerStandingStates["S-theo"]!.changes, reader),
    reader.mateName,
    false,
  );
  const settled = mateStandingStrip(
    mateStandingRows(composerStandingStates["S-theo-after"]!.changes, reader),
    reader.mateName,
    false,
  );
  expect(waiting?.lines.map((row) => [row.number, row.button])).toEqual([
    [2, "Review"],
    [1, "View"],
  ]);
  expect(waiting?.asking.map((row) => row.number)).toEqual([2]);
  expect(waiting?.reviewAll).toBe(false);
  expect(settled?.lines.map((row) => [row.number, row.button])).toEqual([
    [2, "Review"],
    [1, "Review"],
  ]);
  expect(settled?.asking.map((row) => row.number)).toEqual([2, 1]);
  expect(settled?.reviewAll).toBe(true);
});
