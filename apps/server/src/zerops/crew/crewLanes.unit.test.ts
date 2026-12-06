import { expect, it } from "vite-plus/test";

import { appEntryName } from "./CrewApp.ts";
import { laneBranch, laneDirectory, leaseBranch } from "./crewLanes.ts";
import { showEntryName } from "./crewShowOnDev.ts";

// witness: apps/server/src/zerops/crew/crewLanes.ts | export const laneName = (seat: CrewSeat): string => `${seat.crew}-${seat.handle}`; → export const laneName = (seat: CrewSeat): string => seat.handle;
it("CM+2: A crewmate seated in two crews of a Mate has a copy per seat: its directory, branch, lease, app and show-on-dev entries differ by crew, and every entry fits zcp's 40 characters", () => {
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
