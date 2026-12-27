import { expect, it } from "vite-plus/test";

import { attemptRef, removeCopy, SAVE_LINE } from "./CrewWorkspace.ts";

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | `refs/t3/crew/${(input.run ?? "manual").replace(/[^A-Za-z0-9._-]/g, "-")}/ → `refs/t3/crew/${input.run ?? "manual"}/
it("CM66: The person's discard of a started task keeps its attempt under a ref name git accepts whatever the run's id, so the discard never fails on the name", () => {
  const ref = attemptRef({
    run: "crew-Press:1700000000000:123456789",
    assignment: "task-7-k2v9q1x",
    attempt: 1,
  });
  // git check-ref-format: no ':', '?', '*', '[', '\', '^', '~', space or control character, no '..' or '@{'.
  expect(ref).not.toMatch(/[:?*[\\^~\s\x00-\x1f\x7f]|\.\.|@\{/);
  expect(ref).toMatch(/^refs\/t3\/crew\/[^/]+\/task-7-k2v9q1x\/1$/);
  expect(attemptRef({ run: null, assignment: "task-7-k2v9q1x", attempt: 2 })).toBe(
    "refs/t3/crew/manual/task-7-k2v9q1x/2",
  );
});

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | tmp=$(mktemp "$save.XXXXXX") || exit 1 → tmp="$save.tmp"
it("CM-SAVETEMP: Two sweeps on one service that write the crew's save at once each write through a temp file of their own, so neither moves the other's away and fails", () => {
  expect(SAVE_LINE).toContain('tmp=$(mktemp "$save.XXXXXX") || exit 1');
  expect(SAVE_LINE).not.toContain('"$save.tmp"');
});

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | stopLaneProcesses(laneDirectory(seat)) + → "" +
it("CM-COPYGONE: What still runs in a copy is stopped before the copy goes, and the copy leaves its place in one step; breaks: a dev server left on writes files back, half the copy stays, and the next run gives its builder that half", () => {
  const removal = removeCopy({ crew: "crew1", handle: "ada" });
  const stopped = removal.indexOf("kill -s TERM $running");
  expect(removal).toContain('lane="$(pwd -P)/.crew/crew1-ada"');
  expect(stopped).toBeGreaterThan(0);
  const moved = removal.search(/mv \S*\.crew\/crew1-ada\S* \S*\.crew\/\.gone-crew1-ada/u);
  expect(moved).toBeGreaterThan(stopped);
  expect(removal).not.toMatch(/rm -rf \S*\.crew\/crew1-ada/u);
  expect(removal.indexOf("worktree prune")).toBeGreaterThan(moved);
});
