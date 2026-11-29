import { expect, it } from "vite-plus/test";

import { mostUrgentStanding } from "./mateLine.ts";
import { overviewStandingLiterals, standingLiterals as standing } from "./standingLiterals.ts";

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.draft?.kind === "failed" → standing?.draft?.kind === "working"
it("ZV+1: A failed draft takes the Mate line before a ready draft", () => {
  const answer = { key: "failed", count: 1 };
  expect(mostUrgentStanding([standing.failed])).toEqual(answer);
  expect(mostUrgentStanding([standing.ready, standing.failed])).toEqual(answer);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.draft?.kind === "ready" && → standing?.draft?.kind === "working" &&
it("ZV+2: A ready draft takes the Mate line before a change asking for a merge", () => {
  const answer = { key: "ready", count: 1 };
  expect(mostUrgentStanding([standing.ready])).toEqual(answer);
  expect(mostUrgentStanding([standing.mergeableAuthor, standing.ready])).toEqual(answer);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "mergeable" && asks === true → standing?.change?.kind === "mergeable" && asks === false
it("ZV+3: A change asking for a merge takes the Mate line before a conflict", () => {
  const answer = { key: "mergeable", count: 1 };
  expect(mostUrgentStanding([standing.mergeableAuthor])).toEqual(answer);
  expect(mostUrgentStanding([standing.conflictReader, standing.mergeableAuthor])).toEqual(answer);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "conflict" → standing?.change?.kind === "rebuild-failed"
it("ZV+4: A conflict takes the Mate line before a blocked draft", () => {
  const answer = { key: "conflict", count: 1 };
  expect(mostUrgentStanding([standing.conflictReader])).toEqual(answer);
  expect(mostUrgentStanding([standing.blockedBaseNotAccepted, standing.conflictReader])).toEqual(
    answer,
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.draft?.kind === "blocked" → standing?.draft?.kind === "accepting"
it("ZV+5: A blocked draft takes the Mate line before newer work ready to accept", () => {
  const answer = { key: "blocked", count: 1 };
  expect(mostUrgentStanding([standing.blockedBaseNotAccepted])).toEqual(answer);
  expect(mostUrgentStanding([standing.newerWorkAuthor, standing.blockedBaseNotAccepted])).toEqual(
    answer,
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "newer-work" && asks === true → standing?.change?.kind === "newer-work" && asks === false
it("ZV+6: A described newer revision takes the Mate line before an accepting draft", () => {
  const answer = { key: "newer-work", count: 1 };
  expect(mostUrgentStanding([standing.newerWorkAuthor])).toEqual(answer);
  expect(mostUrgentStanding([standing.acceptingBuilding, standing.newerWorkAuthor])).toEqual(
    answer,
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.draft?.kind === "accepting" → standing?.draft?.kind === "working"
it("ZV+7: An accepting draft takes the Mate line before a merging change", () => {
  const answer = { key: "accepting", count: 1 };
  expect(mostUrgentStanding([standing.acceptingBuilding])).toEqual(answer);
  expect(mostUrgentStanding([standing.mergingClaimed, standing.acceptingBuilding])).toEqual(answer);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "merging" → standing?.change?.kind === "sending"
it("ZV+8: A merging change takes the Mate line before one waiting on GitHub", () => {
  const answer = { key: "merging", count: 1 };
  expect(mostUrgentStanding([standing.mergingClaimed])).toEqual(answer);
  expect(mostUrgentStanding([standing.githubWaitChecks, standing.mergingClaimed])).toEqual(answer);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | const userId = asked?.userId ?? (mergeCandidates?.length === 1 ? mergeCandidates[0] : undefined); → const userId = mergeCandidates?.length === 1 ? mergeCandidates[0] : undefined;
it("ZV+9: A quiet mergeable change names the merger HQ records, and a change waiting on checks names GitHub", () => {
  const [change] = overviewStandingLiterals.merger;
  expect(mostUrgentStanding([{ ...change, asks: false }])).toEqual({
    key: "waits-for-person",
    userId: "ada",
    count: 1,
  });
  expect(mostUrgentStanding([standing.githubWaitChecks])).toEqual({
    key: "waits-for-checks",
    count: 1,
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | const count = changes.filter(matches).length; → const count = Number(changes.some(matches));
it("ZV+10: The Mate line counts each ready draft once without counting a build still accepting", () => {
  expect(
    mostUrgentStanding([standing.ready, standing.readyFirstVersion, standing.acceptingBuilding]),
  ).toEqual({
    key: "ready",
    count: 2,
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (quiet) return undefined; → if (quiet && changes.length === 1) return undefined;
it("ZV+11: An already listed wait leaves its Mate card quiet", () => {
  expect(mostUrgentStanding([standing.ready, standing.failed], true)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "newer-work" && asks === true → standing?.change?.kind === "newer-work" && asks !== undefined
it("ZV+12: A colleague sees no draft line for newer work or a quiet Draft-free standing", () => {
  expect(mostUrgentStanding([standing.newerWorkReader])).toBeUndefined();
  expect(mostUrgentStanding([standing.newerWorkAuthorWorking])).toBeUndefined();
});
