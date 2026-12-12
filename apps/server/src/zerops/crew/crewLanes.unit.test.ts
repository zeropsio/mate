import { expect, it } from "vite-plus/test";

import { appEntryName } from "./CrewApp.ts";
import {
  laneBranch,
  laneDirectory,
  leaseBranch,
  unlandedCount,
  unseatedLeases,
} from "./crewLanes.ts";
import { showEntryName } from "./crewShowOnDev.ts";

// witness: apps/server/src/zerops/crew/crewLanes.ts | export const laneName = (seat: CrewSeat): string => `${seat.crew}-${seat.handle}`; → export const laneName = (seat: CrewSeat): string => seat.handle;
it("CM79: A crewmate seated in two crews of a Mate has a copy per seat: its directory, branch, lease, app and show-on-dev entries differ by crew, and every entry fits zcp's 40 characters", () => {
  const names = (crew: string, handle: string) => {
    const seat = { crew, handle };
    return [
      laneDirectory(seat),
      laneBranch(seat),
      leaseBranch(seat),
      appEntryName(seat),
      showEntryName(seat),
    ];
  };
  const main = names("main", "lark");
  const fix = names("fix", "lark");
  const longest = names("abcdefghijkl", "abcdefghijklmnopqrst");
  expect([
    main.filter((name, index) => name === fix[index]),
    longest.slice(3).every((name) => name.length <= 40),
  ]).toEqual([[], true]);
});

// witness: apps/server/src/zerops/crew/crewLanes.ts |   "--remotes", →   "HEAD",
it("CM-UNLANDED: A copy's unlanded work is its commits on no branch but the crew's copies, so a landing a Draft's branch or the origin carries counts as landed; breaks: removing a crewmate whose landing moved into a Draft is refused as work not landed", () => {
  expect(unlandedCount({ crew: "crew3", handle: "backend" })).toEqual([
    "rev-list",
    "--count",
    "refs/heads/crew/crew3-backend",
    "--not",
    "--exclude=crew/*",
    "--branches",
    "--remotes",
  ]);
});

// witness: apps/server/src/zerops/crew/crewLanes.ts | !held.has(line.branch) && → true &&
it("CM-UNSEATED: a crew lease no seat holds now is let go with the pool its alias names, a seated writer's and every other lease kept", () => {
  const lines = [
    { kind: "lease", branch: "crewtree/crew2-bea", alias: "apppool-8" },
    { kind: "lease", branch: "crewtree/crew2-bo", alias: "apppool-7" },
    { kind: "lease", branch: "crewtree/crew2-bo", alias: "apppool-7" },
    { kind: "lease", branch: "crewtree/crew3-al" },
    { kind: "lease", branch: "task-comments", alias: "apppool-2" },
    { kind: "worktree", branch: "crewtree/crew9-old" },
  ];
  expect(unseatedLeases(lines, [{ crew: "crew2", handle: "bea" }])).toEqual([
    { pool: "apppool", branch: "crewtree/crew2-bo" },
  ]);
  expect(
    unseatedLeases(lines, [
      { crew: "crew2", handle: "bea" },
      { crew: "crew2", handle: "bo" },
    ]),
  ).toEqual([]);
});
