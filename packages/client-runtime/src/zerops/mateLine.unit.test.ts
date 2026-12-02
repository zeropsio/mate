import { expect, it } from "vite-plus/test";

import { mateDot, mateLineWords, mostUrgentStanding } from "./mateLine.ts";
import {
  menuStandingLiterals,
  overviewStandingLiterals,
  standingLiterals as standing,
  navigationStandingLiteral,
} from "./standingLiterals.ts";
import { mateStandingRows } from "./mateNextStep.ts";

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "rebuilding" → standing?.change?.kind === "rebuild-failed"
it("ZV418: A change that is being rebuilt keeps a progress line in its Mate's menu", () => {
  const answer = mostUrgentStanding([standing.rebuilding]);
  expect(answer).toMatchObject({ key: "rebuilding", count: 1, asks: false });
  expect(mateLineWords(answer!)).toBe("On its way to the Preview");
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.draft?.kind === "failed" → standing?.draft?.kind === "working"
it("ZV288: A failed draft takes the Mate line before a ready draft", () => {
  const answer = { key: "failed", count: 1 };
  expect(mostUrgentStanding([standing.failed])).toMatchObject(answer);
  const wren = menuStandingLiterals.rows.find((mate) => mate.projectId === "wren")!;
  expect(mostUrgentStanding(wren.changes)).toMatchObject(answer);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.draft?.kind === "ready" && → standing?.draft?.kind === "working" &&
it("ZV289: A ready draft takes the Mate line before a change asking for a merge", () => {
  const answer = { key: "ready", count: 1 };
  expect(mostUrgentStanding([standing.ready])).toMatchObject(answer);
  expect(mostUrgentStanding([standing.mergeableAuthor, standing.ready])).toMatchObject(answer);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "mergeable" && asks === true → standing?.change?.kind === "mergeable" && asks === false
it("ZV290: A change asking for a merge takes the Mate line before a conflict", () => {
  const answer = { key: "mergeable", count: 1 };
  expect(mostUrgentStanding([standing.mergeableAuthor])).toMatchObject(answer);
  expect(mostUrgentStanding([standing.conflictReader, standing.mergeableAuthor])).toMatchObject(
    answer,
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "conflict" → standing?.change?.kind === "rebuild-failed"
it("ZV291: A conflict takes the Mate line before a blocked draft", () => {
  const answer = { key: "conflict", count: 1 };
  expect(mostUrgentStanding([standing.conflictReader])).toMatchObject(answer);
  expect(
    mostUrgentStanding([standing.blockedBaseNotAccepted, standing.conflictReader]),
  ).toMatchObject(answer);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.draft?.kind === "blocked" → standing?.draft?.kind === "accepting"
it("ZV292: A blocked draft takes the Mate line before newer work ready to accept", () => {
  const answer = { key: "blocked", count: 1 };
  expect(mostUrgentStanding([standing.blockedBaseNotAccepted])).toMatchObject(answer);
  expect(
    mostUrgentStanding([standing.newerWorkAuthor, standing.blockedBaseNotAccepted]),
  ).toMatchObject(answer);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | item.standing.draft?.kind === "ready" → item.standing.draft?.kind === "working"
it("ZV293: A described newer revision takes the Mate line before an accepting draft", () => {
  const answer = { key: "newer-work", count: 1 };
  expect(mostUrgentStanding([standing.newerWorkAuthor])).toMatchObject(answer);
  expect(mostUrgentStanding([standing.acceptingBuilding, standing.newerWorkAuthor])).toMatchObject(
    answer,
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.draft?.kind === "accepting" → standing?.draft?.kind === "working"
it("ZV294: An accepting draft takes the Mate line before a merging change", () => {
  const answer = { key: "accepting", count: 1 };
  expect(mostUrgentStanding([standing.acceptingBuilding])).toMatchObject(answer);
  expect(mostUrgentStanding([standing.mergingClaimed, standing.acceptingBuilding])).toMatchObject(
    answer,
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "merging" → standing?.change?.kind === "sending"
it("ZV295: A merging change takes the Mate line before one waiting on GitHub", () => {
  const answer = { key: "merging", count: 1 };
  expect(mostUrgentStanding([standing.mergingClaimed])).toMatchObject(answer);
  expect(mostUrgentStanding([standing.githubWaitChecks, standing.mergingClaimed])).toMatchObject(
    answer,
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | const who = next?.move === "merge" ? next.who : undefined; → const who = next?.move === "review" ? next.who : undefined;
it("ZV296: A quiet mergeable change names the merger HQ records, and a change waiting on checks names GitHub", () => {
  const heron = menuStandingLiterals.rows.find((mate) => mate.projectId === "heron")!;
  expect(mostUrgentStanding([...heron.changes, standing.githubWaitChecks])).toMatchObject({
    key: "waits-for-person",
    userId: "ada",
    count: 1,
  });
  expect(mostUrgentStanding([standing.githubWaitChecks])).toMatchObject({
    key: "waits-for-checks",
    count: 1,
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | count: selected.length, → count: 1,
it("ZV297: The Mate line counts each ready draft or mergeable change once in the selected standing", () => {
  expect(
    mostUrgentStanding([standing.ready, standing.readyFirstVersion, standing.acceptingBuilding]),
  ).toMatchObject({ key: "ready", count: 2 });
  expect(
    mostUrgentStanding([
      standing.mergeableAuthor,
      standing.conflictAuthor,
      standing.mergeableWithChecks,
    ]),
  ).toMatchObject({ key: "mergeable", count: 2 });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "mergeable" && may?.includes("merge") → standing?.change?.kind === "mergeable" && may?.includes("ask")
it("ZV366: HQ's quiet merger gets Ready to merge and Review while a reader sees who can merge and gets View", () => {
  const names = new Map([
    ["dana", "Dana"],
    ["ada", "Ada"],
  ]);
  const reader = {
    mateName: "Wren",
    userId: "sam",
    person: (id: string) => names.get(id),
    clock: (at: string) => at,
  };
  const change = {
    ...navigationStandingLiteral(1, "Colours", standing.mergeableOtherMerger),
    authorUserId: "dana",
    mergeCandidates: ["ada"],
  };
  const readOnly = {
    ...change,
    ...standing.mergeableReader,
    next: { who: ["ada"], move: "merge" },
  } as const;
  expect(mostUrgentStanding([change])).toEqual({ key: "mergeable", count: 1, asks: false });
  expect(mostUrgentStanding([readOnly])).toMatchObject({ key: "waits-for-person", userId: "ada" });
  expect(mateStandingRows([change], reader)[0]).toMatchObject({
    asks: false,
    button: "Review",
    words: { title: "Dana's change is ready to merge" },
  });
  expect(mateStandingRows([readOnly], reader)[0]).toMatchObject({
    asks: false,
    button: "View",
    words: { detail: "It is a change now · Ada can merge it" },
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (quiet) return undefined; → if (quiet && changes.length === 1) return undefined;
it("ZV298: An already listed wait leaves its Mate card quiet", () => {
  expect(mostUrgentStanding([standing.ready, standing.failed], true)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | item.standing.draft?.kind === "ready" → item.standing.draft?.kind === "ready" && item.asks === true
it("ZV300: A described newer Draft has the same Mate line for its author and a colleague", () => {
  const answer = { key: "newer-work", count: 1 };
  expect(mostUrgentStanding(overviewStandingLiterals.newerWork)).toMatchObject(answer);
  expect(mostUrgentStanding(overviewStandingLiterals.newerWorkColleague)).toMatchObject(answer);
  expect(mostUrgentStanding([standing.newerWorkReader])).toBeUndefined();
  expect(mostUrgentStanding([standing.newerWorkAuthorWorking])).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (standing?.key === "failed") return "failed"; → if (standing?.key === "failed" && standing.asks) return "failed";
it("ZV315: A failed Draft gives a red dot to the author and a colleague even with an unseen reply", () => {
  for (const answer of [standing.failed, menuStandingLiterals.colleague.failed]) {
    expect(mateDot(mostUrgentStanding([answer]), true)).toBe("failed");
  }
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | new Set(["ready", "mergeable", "conflict", "blocked", "newer-work"]) → new Set(["mergeable", "conflict", "blocked", "newer-work"])
it("ZV316: A ready Draft asking its author gives amber before an unseen reply", () => {
  expect(mateDot(mostUrgentStanding([standing.ready]), true)).toBe("attention");
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | new Set(["ready", "mergeable", "conflict", "blocked", "newer-work"]) → new Set(["ready", "conflict", "blocked", "newer-work"])
it("ZV317: A mergeable change gives amber to the merger HQ asks and stays quiet for a colleague", () => {
  expect(mateDot(mostUrgentStanding([standing.mergeableMergerAsked]), false)).toBe("attention");
  expect(mateDot(mostUrgentStanding([standing.mergeableOtherMerger]), false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | new Set(["ready", "mergeable", "conflict", "blocked", "newer-work"]) → new Set(["ready", "mergeable", "blocked", "newer-work"])
it("ZV318: A conflict gives amber to the author HQ asks and stays quiet for a colleague", () => {
  expect(mateDot(mostUrgentStanding([standing.conflictAuthor]), false)).toBe("attention");
  const colleague = mostUrgentStanding([standing.conflictReader]);
  expect(colleague?.key).toBe("conflict");
  expect(mateDot(colleague, false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | new Set(["ready", "mergeable", "conflict", "blocked", "newer-work"]) → new Set(["ready", "mergeable", "conflict", "newer-work"])
it("ZV319: A blocked Draft gives amber to the person HQ asks and stays quiet for a colleague", () => {
  expect(mateDot(mostUrgentStanding([standing.blockedBaseNotAccepted]), false)).toBe("attention");
  const colleague = mostUrgentStanding([menuStandingLiterals.colleague.blocked]);
  expect(colleague?.key).toBe("blocked");
  expect(mateDot(colleague, false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | new Set(["ready", "mergeable", "conflict", "blocked", "newer-work"]) → new Set(["ready", "mergeable", "conflict", "blocked"])
it("ZV320: Newer work gives amber to the author HQ asks and stays quiet for a colleague", () => {
  expect(mateDot(mostUrgentStanding([standing.newerWorkAuthor]), false)).toBe("attention");
  const colleague = mostUrgentStanding([menuStandingLiterals.colleague.newerWork]);
  expect(colleague?.key).toBe("newer-work");
  expect(mateLineWords(colleague!)).toBe("Has newer work");
  expect(mateDot(colleague, false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (standing.waitingWords !== undefined) return standing.waitingWords; → if (standing.waitingWords !== undefined && standing.count > 1) return standing.waitingWords;
it("ZV409: The Mate menu counts every draft and change HQ asks the reader to review; breaks: a ready draft hides an accepted change that also waits for them", () => {
  const line = mostUrgentStanding([
    standing.ready,
    standing.mergeableAuthor,
    standing.mergeableOtherMerger,
  ]);
  expect(mateLineWords(line!)).toBe("1 draft and 1 change wait for you");
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | const standing = line !== undefined && "dotStanding" in line ? line.dotStanding : line; → const standing = line;
it("ZV497: A failure on the Mate card keeps the attention mark of a ready draft", () => {
  const { ruleStoppedWithReady } = overviewStandingLiterals;
  for (const [changes, key] of [
    [ruleStoppedWithReady, "rule-stopped"],
    [[standing.ready, standing.notMergedAuthor], "not-merged"],
    [[standing.ready, standing.rebuildFailedAuthor], "rebuild-failed"],
  ] as const) {
    const line = mostUrgentStanding(changes);
    expect(line?.key).toBe(key);
    expect(mateDot(line, false)).toBe("attention");
  }
  expect(mateDot(mostUrgentStanding([standing.ruleStopped]), false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | return unseen ? "unread" : undefined; → return unseen && standing === undefined ? "unread" : undefined;
it("ZV321: Accepting, merging and waiting give blue for an unseen reply and otherwise no dot", () => {
  const heron = menuStandingLiterals.rows.find((mate) => mate.projectId === "heron")!;
  for (const changes of [
    [standing.acceptingBuilding],
    [standing.mergingClaimed],
    heron.changes,
    [standing.githubWaitChecks],
    [],
  ]) {
    const line = mostUrgentStanding(changes);
    expect([mateDot(line, true), mateDot(line, false)]).toEqual(["unread", undefined]);
  }
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | const answers = changes.filter((change) => standingRow(change) !== undefined); → const answers = changes.filter((change) => change.standing !== undefined);
it("ZV322: A Draft awaiting HQ’s reader answer leaves the Mate line without a standing", () => {
  const { asks: _asks, ...unanswered } = standing.ready;
  expect(mostUrgentStanding([unanswered])).toBeUndefined();
});
