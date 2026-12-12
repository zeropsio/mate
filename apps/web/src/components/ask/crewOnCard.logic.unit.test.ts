import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { CrewRun, CrewRunEndReceipt } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewAtRest, crewCardSheet, crewOnCard } from "./crewOnCard.logic";
import { crewRunCard } from "./crewRunCard.logic";

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   if (appId !== null && chapterTask !== null) →   if (appId !== null && chapterTask !== null && draft === null)
it("AK-CARDHEAD: A task's card's head opens, in a taken Board task's chapter, that task's sheet, Draft or none; elsewhere, once a Draft holds the work, that change's sheet; else the crew task's own sheet, which it also opens while the Mate's application is unread; breaks: the head of a crew task's card opens the Crew tab, or a chapter's card opens the change's sheet in place of its task's", () => {
  const head = (chapterTask: string | null, draft: number | null, appId: string | null = "shop") =>
    crewCardSheet({ appId, chapterTask, draft, row: false });
  expect([
    head("t-hours", 12),
    head(null, 12),
    head(null, null),
    head("t-hours", 12, null),
  ]).toEqual([
    { kind: "task", groupId: "shop", taskId: "t-hours" },
    { kind: "change", groupId: "shop", number: 12 },
    { kind: "crew" },
    { kind: "crew" },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   if (appId !== null && draft !== null && input.row) →   if (appId !== null && draft !== null && input.row && chapterTask === null)
it("AK-DRAFTROW: The ended row a task's card becomes once a Draft holds its work brings that Draft's card into view, in a Board task's chapter too, never a second card or a sheet in its place; breaks: the row at the proposal opens the task's sheet while the Draft's card waits for Accept further down", () => {
  expect([
    crewCardSheet({ appId: "shop", chapterTask: "t-hours", draft: 12, row: true }),
    crewCardSheet({ appId: "shop", chapterTask: null, draft: 12, row: true }),
  ]).toEqual([
    { kind: "draft", groupId: "shop", number: 12 },
    { kind: "draft", groupId: "shop", number: 12 },
  ]);
});

/** A card's run, read off the fixture crew as its host reads it, with its end report. */
const runOf = (run: Partial<CrewRun>, report: CrewRunEndReceipt | null) =>
  crewRunCard({
    key: "card-a",
    proposal: null,
    // Nothing of it waits on the reader: no piece to review, nothing asked.
    crew: crewSnapshotFixture({
      attention: [],
      board: { ...crewSnapshotFixture().board, tasks: [] },
      run: { ...crewSnapshotFixture().run!, ask: "card-a", ...run },
    }),
    report,
    working: new Set(),
    mateName: "Fen",
    viewer: { kind: "runs" },
    ready: true,
    stops: true,
    draftClosed: false,
    meter: "plan",
    plan: "your Claude plan",
    nowMs: Date.parse("2026-09-27T10:00:00.000Z"),
    opensChanges: true,
    openLogins: [],
  });

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |     draft: run.row && over ? run.draft : null, →     draft: null,
it("AK-DRAFTCARD: A task's card whose run is over with its work in a Draft is that work's row, numbered as the Draft, where it was proposed; while the run works in that Draft it stays the task's card, and a run over with no Draft is an ended row with no number; breaks: the proposal and the Draft draw two full cards of one piece of work", () => {
  const report: CrewRunEndReceipt = {
    run: crewSnapshotFixture().run!.id,
    ask: "card-a",
    end: {
      kind: "draft",
      drafts: [{ host: "webdev", branch: "crew/catalogue", head: "abc123", number: 12 }],
      holding: [],
    },
    landed: ["Catalogue grid"],
  };
  const drawn = (run: Partial<CrewRun>, ended: CrewRunEndReceipt | null) => {
    const card = crewOnCard({
      proposal: null,
      pressed: false,
      copies: null,
      run: runOf(run, ended),
      short: null,
      removed: false,
      endedWhen: "11:42 AM",
      mateName: "Fen",
    });
    return { row: card?.ended !== null, draft: card?.draft ?? null };
  };
  expect([
    drawn({ state: "finished" }, report),
    drawn({ state: "running", draft: { number: 12, branch: "crew/catalogue" } }, null),
    drawn({ state: "finished" }, { ...report, end: { kind: "no-draft" } }),
  ]).toEqual([
    { row: true, draft: 12 },
    { row: false, draft: null },
    { row: true, draft: null },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   return { ...base(crew.name), leads: false, seats }; →   return { ...base(crew.name), seats };
it("AK-ATREST: The Draft's own card draws the crew that built it on the crew's line at rest: its lead, then its builders, every face idle, with nothing to say or press and the change leading the card; breaks: the Draft's card names the crew after its title, or draws its finished crew as still leading the card", () => {
  const line = crewAtRest({
    name: "Catalogue crew",
    lead: { id: "nell", name: "Nell", tint: "violet" },
    builders: [
      { id: "theo", name: "Theo", tint: "sky" },
      { id: "pax", name: "Pax", tint: "coral" },
    ],
  });
  expect({
    name: line.name,
    leads: line.leads,
    seats: line.seats.map((seat) => [
      seat.kind,
      seat.faces.map((face) => `${face.name}:${String(face.corner)}`),
    ]),
    presses: line.presses.length,
  }).toEqual({
    name: "Catalogue crew",
    leads: false,
    seats: [
      ["lead", ["Nell:null"]],
      ["writer", ["Theo:null", "Pax:null"]],
    ],
    presses: 0,
  });
});
