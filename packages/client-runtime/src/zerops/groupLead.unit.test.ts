import { expect, it } from "vite-plus/test";

import { groupLead, leadReading, type LeadReading } from "./groupLead.ts";

// witness: packages/client-runtime/src/zerops/groupLead.ts | readings.find((reading) => reading.working) ?? → readings.find((reading) => reading.working && reading.runSince !== undefined) ??
it("ZV530: A project's faces lead with its working Mate while that Mate's run start is unknown, and with the latest run start where one is known; breaks: an idle Mate with newer words leads over one at work", () => {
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

// witness: packages/client-runtime/src/zerops/groupLead.ts | (activity !== undefined && asksPerson(activity.kind) && input.waitsOnViewer) || → (activity !== undefined && asksPerson(activity.kind)) ||
it("ZV531: A Mate's own question leads its project's faces only where it waits on the viewer, its crew's question always, and an automated Mate with no task never outranks another Mate's words; breaks: a colleague's Mate waiting on its person leads the reader's project, or a free automated Mate's last words lead", () => {
  const reading = (projectId: string, extra: Partial<Parameters<typeof leadReading>[0]> = {}) =>
    leadReading({
      projectId,
      activity: { kind: "idle", at: "2026-12-01T10:00:00.000Z" },
      waitsOnViewer: true,
      crewAsks: false,
      freeAutomated: false,
      ...extra,
    });
  const colleagues = reading("colleagues", {
    activity: { kind: "input", at: "2026-12-01T07:00:00.000Z" },
    waitsOnViewer: false,
  });
  const quiet = reading("quiet", { activity: { kind: "idle", at: "2026-12-01T08:00:00.000Z" } });
  expect(groupLead([quiet, colleagues]).lead).toBe("quiet");
  expect(groupLead([quiet, colleagues]).asks).toEqual([]);
  expect(groupLead([quiet, reading("crew", { crewAsks: true })]).lead).toBe("crew");
  const free = reading("free", {
    activity: { kind: "idle", at: "2026-12-01T11:00:00.000Z" },
    freeAutomated: true,
  });
  expect(groupLead([free, quiet]).lead).toBe("quiet");
});
