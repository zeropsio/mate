import { expect, it } from "vite-plus/test";

import { putUntrackedBack, wayClear } from "./crewKeeps.ts";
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

// witness: apps/server/src/zerops/crew/crewKeeps.ts | how === "merge" → how === "move"
it("CM-MERGETREE: A merge checks the paths that Git puts in renamed directories before it can overwrite ignored files", () => {
  for (const at of ["integration", { lane: { crew: "one", handle: "writer" } }] as const) {
    const merge = wayClear(at, "incoming", "merge");
    const preview = merge.indexOf('git merge-tree --write-tree HEAD incoming > "$names"');
    const tree = merge.indexOf('read -r tree < "$names"');
    expect(preview).toBeGreaterThan(0);
    expect(tree).toBeGreaterThan(preview);
    expect(merge.indexOf('--diff-filter=A HEAD "$tree"')).toBeGreaterThan(tree);
    expect(wayClear(at, "incoming")).not.toContain("merge-tree");
  }
});

// witness: apps/server/src/zerops/crew/crewKeeps.ts | ! { ${KEEP_PATH}; } → ! stands "$p"
it("CM-CHECKOUTPUT: A check keeps output that took an untracked file's name and reports where it put it", () => {
  const kept = putUntrackedBack.indexOf('mv -- "$p" "$kept/$p"');
  expect(kept).toBeGreaterThan(0);
  expect(putUntrackedBack.indexOf('mv -n -- "$from" "$p"')).toBeGreaterThan(kept);
  expect(putUntrackedBack).toContain('"$kept"; cat "$log"; } > "$log.kept"');
});

// witness: apps/server/src/zerops/crew/crewKeeps.ts | --others --directory --no-empty-directory → --others --exclude-standard --directory --no-empty-directory
it("CM-LEFTFILES: If a copy loses its Git link, recreation keeps ignored files outside the copy even when the save matches its tip", () => {
  const removal = removeCopy({ crew: "one", handle: "writer" });
  const left = removal.indexOf("git ls-files -z --others --directory --no-empty-directory");
  const kept = removal.indexOf('mv -- "$p" "$kept/$p"');
  expect(left).toBeGreaterThan(removal.indexOf("add --ignore-removal ."));
  expect(removal.indexOf('"$directory"/crew-left-one-writer.XXXXXX')).toBeGreaterThan(left);
  expect(kept).toBeGreaterThan(left);
  expect(removal.indexOf('[ "$whole" !=')).toBeGreaterThan(kept);
  expect(removal.indexOf("mv .crew/one-writer .crew/.gone-one-writer")).toBeGreaterThan(kept);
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
