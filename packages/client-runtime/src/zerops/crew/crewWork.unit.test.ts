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

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |     worked.number !== draft.number → false
it("CA41: A Draft the crew's last run worked in is built by that crew, its lead and builders, and any other Draft, or one no run named, by its Mate alone; breaks: a Draft the Mate built alone is credited to the crew, or the crew's own Draft names only the Mate", () => {
  const worked = run("finished", { draft: { repo: "app", number: 12, branch: "gift-wrap" } });
  const crewOf = (crewRun: CrewRun, draft: { repo: string; number: number }) =>
    crewOfDraft(
      crewSnapshotFixture({ crewmates: [lead, builder], run: crewRun }),
      draft,
    )?.builders.map((seat) => seat.id) ?? null;
  expect([
    crewOf(worked, { repo: "app", number: 12 }),
    crewOf(worked, { repo: "app", number: 13 }),
    crewOf(worked, { repo: "api", number: 12 }),
    crewOf(run("finished"), { repo: "app", number: 12 }),
  ]).toEqual([[builder.handle], null, null, null]);
});
