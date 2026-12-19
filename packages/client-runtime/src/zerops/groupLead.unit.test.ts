import { expect, it } from "vite-plus/test";

import { groupLead, leadReading, type LeadReading } from "./groupLead.ts";

// witness: packages/client-runtime/src/zerops/groupLead.ts | readings.find((reading) => reading.working) ?? → readings.find((reading) => reading.working && reading.runSince !== undefined) ??
it("ZV530: A project's faces lead with its working Mate while that Mate's run start is unknown, and with the latest run start where one is known; breaks: an idle Mate with newer words leads over one at work", () => {
  const idle: LeadReading = {
    projectId: "idle",
    asksViewer: false,
    working: false,
    moment: Date.parse("2026-11-29T15:39:40.000Z"),
    runSince: undefined,
  };
  const working: LeadReading = {
    ...idle,
    projectId: "working",
    working: true,
    moment: Date.parse("2026-11-21T15:24:00.000Z"),
  };
  const timed = { ...working, projectId: "timed", runSince: "2026-11-29T15:40:09.000Z" };
  expect(groupLead([idle, working]).lead).toBe("working");
  expect(groupLead([idle, working, timed]).lead).toBe("timed");
});

// witness: packages/client-runtime/src/zerops/groupLead.ts | asksViewer: input.waits > 0, → asksViewer: input.waits >= 0,
it("ZV531: A Mate leads its project's faces only while Needs you holds something of it for the reader (its question, its crew's, its work's), the oldest first, and an automated Mate with no task never outranks another Mate's words; breaks: a colleague's Mate waiting on its person leads the reader's project, or a free automated Mate's last words lead", () => {
  const reading = (projectId: string, extra: Partial<Parameters<typeof leadReading>[0]> = {}) =>
    leadReading({
      projectId,
      activity: { kind: "idle" },
      moment: Date.parse("2026-12-01T10:00:00.000Z"),
      waits: 0,
      freeAutomated: false,
      ...extra,
    });
  const colleagues = reading("colleagues", {
    activity: { kind: "input" },
    moment: Date.parse("2026-12-01T07:00:00.000Z"),
  });
  const quiet = reading("quiet", { moment: Date.parse("2026-12-01T08:00:00.000Z") });
  expect(groupLead([quiet, colleagues])).toEqual({ lead: "quiet" });
  const crew = reading("crew", { waits: 1 });
  const older = reading("older", { waits: 2, moment: Date.parse("2026-12-01T06:00:00.000Z") });
  expect(groupLead([quiet, crew])).toEqual({ lead: "crew" });
  expect(groupLead([quiet, crew, older]).lead).toBe("older");
  const free = reading("free", {
    moment: Date.parse("2026-12-01T11:00:00.000Z"),
    freeAutomated: true,
  });
  expect(groupLead([free, quiet]).lead).toBe("quiet");
});
