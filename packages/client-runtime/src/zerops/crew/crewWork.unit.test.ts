import type { CrewRun } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewsInDrafts } from "./crewWork.ts";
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

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |     const number = run?.draft?.number; →     const number = run?.draft?.number ?? 12;
it("CA41: A Draft the crew's last run worked in is built by that crew, its lead and builders, and any other Draft, or one no run named, by its Mate alone; breaks: a Draft the Mate built alone is credited to the crew, or the crew's own Draft names only the Mate", () => {
  const worked = run("finished", { draft: { number: 12, branch: "gift-wrap" } });
  const crewOf = (crewRun: CrewRun, draft: number) =>
    crewsInDrafts([crewSnapshotFixture({ crewmates: [lead, builder], run: crewRun })], "wren")
      .get(draft)
      ?.builders.map((seat) => seat.id) ?? null;
  expect([crewOf(worked, 12), crewOf(worked, 13), crewOf(run("finished"), 12)]).toEqual([
    [builder.handle],
    null,
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |   for (const snapshot of crews) { →   for (const snapshot of crews.slice(0, 1)) {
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
  expect(
    crewsInDrafts([first, second], "wren")
      .get(12)
      ?.builders.map((seat) => seat.id),
  ).toEqual(["otto"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |       crewRunActive(run) →       run.state !== "stopped"
it("CA-CREWHISTORY: A crew's run names the Draft it works in while it is on, and once it is finished or stopped it is the Draft's history, with the pieces it put in the Mate's code; breaks: a Draft the crew is done with keeps the crew as who works on it, after its Mate took it over", () => {
  const inDraft = (state: CrewRun["state"]) => {
    const crew = crewsInDrafts(
      [
        crewSnapshotFixture({
          run: { ...fixture.run!, state, draft: { number: 25, branch: "b" } },
        }),
      ],
      "wren",
    ).get(25);
    return { run: crew?.run, built: crew?.built };
  };
  expect([inDraft("paused"), inDraft("finished"), inDraft("stopped")]).toEqual([
    { run: { environmentId: "wren", crewId: "main" }, built: undefined },
    { run: undefined, built: { pieces: 2, environmentId: "wren", crewId: "main" } },
    { run: undefined, built: { pieces: 2, environmentId: "wren", crewId: "main" } },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |     const starting = snapshot.starting?.draft?.number ?? snapshot.upNext?.draft?.number; →     const starting = snapshot.upNext?.draft?.number;
it("CA-STARTINDRAFT: A crew whose start is under way in a Draft works in it from the press, before its run begins, while its last run's Draft stays its history; breaks: the Draft's card offers Accept while the crew is still being set up to land into it", () => {
  const crews = crewsInDrafts(
    [
      crewSnapshotFixture({
        run: run("finished", { draft: { number: 12, branch: "gift-wrap" } }),
        starting: { run: "run-2", draft: { number: 14 }, waiting: 2 },
      }),
    ],
    "wren",
  );
  expect([crews.get(14)?.run, crews.get(12)?.built?.crewId]).toEqual([
    { environmentId: "wren", crewId: "main" },
    "main",
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |     const starting = snapshot.starting?.draft?.number ?? snapshot.upNext?.draft?.number; →     const starting = snapshot.starting?.draft?.number;
it("CA-UPNEXTINDRAFT: A crew whose start waits up next behind another crew's turn works in its Draft from the press, as a start under way does; breaks: the Draft's card offers Accept while a crew waits its turn to land into it", () => {
  const crews = crewsInDrafts(
    [
      crewSnapshotFixture({
        run: null,
        upNext: { at: "2026-09-27T09:00:00.000Z", draft: { number: 14 } },
      }),
    ],
    "wren",
  );
  expect(crews.get(14)?.run).toEqual({ environmentId: "wren", crewId: "main" });
});
