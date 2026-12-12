import type { CrewRun } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewOfDraft } from "./crewWork.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

const fixture = crewSnapshotFixture();
const lead = { ...fixture.crewmates[0]!, openTaskId: null, queuedTaskIds: [] };
const builder = { ...fixture.crewmates[1]!, openTaskId: null, queuedTaskIds: [] };
const run = (state: CrewRun["state"], patch: Partial<CrewRun> = {}): CrewRun => ({
  ...fixture.run!,
  state,
  reason: null,
  startedAt: "2026-01-08T09:00:00.000Z",
  ...patch,
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |     standing.find((snapshot) => snapshot.run?.draft?.number === draft.number) ?? →     standing.find((snapshot) => snapshot.run?.draft !== undefined) ??
it("CA41: A Draft the crew's last run worked in is built by that crew, its lead and builders, and any other Draft, or one no run named, by its Mate alone; breaks: a Draft the Mate built alone is credited to the crew, or the crew's own Draft names only the Mate", () => {
  const worked = run("finished", { draft: { number: 12, branch: "gift-wrap" } });
  const crewOf = (crewRun: CrewRun, draft: { number: number }) =>
    crewOfDraft(
      [crewSnapshotFixture({ crewmates: [lead, builder], run: crewRun })],
      draft,
    )?.builders.map((seat) => seat.id) ?? null;
  expect([
    crewOf(worked, { number: 12 }),
    crewOf(worked, { number: 13 }),
    crewOf(run("finished"), { number: 12 }),
  ]).toEqual([[builder.handle], null, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |   const standing = crews.filter((snapshot) => snapshot.crew !== null); →   const standing = crews.slice(0, 1).filter((snapshot) => snapshot.crew !== null);
it("CA-DRAFTCREWS: A Draft is built by whichever of the Mate's crews last ran in it, not only its first crew or the one at work; breaks: the Draft's card names the Mate alone, or another crew, for a Draft a second crew built", () => {
  const other = { ...builder, handle: "otto", displayName: "Otto" };
  const first = crewSnapshotFixture({
    crewId: "crew4",
    crewmates: [lead, builder],
    run: run("running", { draft: { number: 11, branch: "first" } }),
  });
  const second = crewSnapshotFixture({
    crewId: "crew5",
    crewmates: [lead, other],
    run: run("finished", { draft: { number: 12, branch: "credits" } }),
  });
  expect(crewOfDraft([first, second], { number: 12 })?.builders.map((seat) => seat.id)).toEqual([
    "otto",
  ]);
});
