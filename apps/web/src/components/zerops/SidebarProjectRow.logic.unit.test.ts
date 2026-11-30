import { expect, it } from "vite-plus/test";
import type { AddMateDoor } from "../../zerops/addMateDoor";
import { groupLead, projectMateOffers, type LeadReading } from "./SidebarProjectRow.logic";

// witness: apps/web/src/components/zerops/SidebarProjectRow.logic.ts | readings.find((reading) => reading.working) ?? → readings.find((reading) => reading.working && reading.runSince !== undefined) ??
it("MN222: A folded project leads with its working Mate while that Mate's run start is unknown", () => {
  const idle: LeadReading = {
    projectId: "idle",
    asksViewer: false,
    working: false,
    at: "2026-11-29T15:39:40.000Z",
    runSince: undefined,
  };
  const working: LeadReading = {
    ...idle,
    projectId: "working",
    working: true,
    at: "2026-11-21T15:24:00.000Z",
  };
  const timed = { ...working, projectId: "timed", runSince: "2026-11-29T15:40:09.000Z" };
  expect(groupLead([idle, working]).lead).toBe("working");
  expect(groupLead([idle, working, timed]).lead).toBe("timed");
});

// witness: apps/web/src/components/zerops/SidebarProjectRow.logic.ts | automatedMates: input.door.kind === "offered" && input.automatedMates, → automatedMates: input.door.kind === "offered" && true,
it("MN104: a project group offers New Mate and Automated Mates according to its Add door and whether HQ makes automated Mates; breaks: a project offers automation this HQ cannot make or hides an action the viewer may use", () => {
  const cases: ReadonlyArray<{
    door: AddMateDoor;
    automatedMates: boolean;
    expected: { newMate: boolean; automatedMates: boolean };
  }> = [
    {
      door: { kind: "offered" },
      automatedMates: true,
      expected: { newMate: true, automatedMates: true },
    },
    {
      door: { kind: "offered" },
      automatedMates: false,
      expected: { newMate: true, automatedMates: false },
    },
    {
      door: { kind: "off", why: "Ask an Owner" },
      automatedMates: true,
      expected: { newMate: true, automatedMates: false },
    },
    {
      door: { kind: "none" },
      automatedMates: true,
      expected: { newMate: false, automatedMates: false },
    },
    {
      door: { kind: "unknown" },
      automatedMates: true,
      expected: { newMate: false, automatedMates: false },
    },
  ];
  for (const { door, automatedMates, expected } of cases)
    expect(projectMateOffers({ door, automatedMates })).toEqual(expected);
});
