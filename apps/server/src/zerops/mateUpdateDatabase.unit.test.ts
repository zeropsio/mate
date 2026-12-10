import { expect, it } from "@effect/vitest";

import { databaseStep } from "./mateUpdateDatabase.ts";

const known = { main: 66, engine: 14 };
const candidate = true;

// witness: apps/server/src/zerops/mateUpdateDatabase.ts | const own = snapshotKey(known); → const own = snapshotKey(applied);
it("RH28: A server meeting a database newer than itself restores the snapshot its own migration tuple names, or leaves it to the newer-state refusal; only a candidate snapshots a database it is about to migrate, at the database's tuple, replacing every other snapshot unless one from before a chain it already migrated is kept; any boot that is not a candidate and restores nothing drops every snapshot left; breaks: a rolled-back Mate refuses to start, or a restore brings back a stale or another version's shape", () => {
  expect(
    databaseStep({
      applied: { main: 67, engine: 14 },
      known,
      snapshots: ["66-14"],
      candidate: false,
    }),
  ).toEqual({ kind: "restore", from: "66-14" });
  expect(
    databaseStep({ applied: { main: 66, engine: 15 }, known, snapshots: ["60-12"], candidate }),
  ).toEqual({ kind: "none" });
  expect(
    databaseStep({ applied: { main: 65, engine: 14 }, known, snapshots: ["65-14"], candidate }),
  ).toEqual({ kind: "snapshot", at: "65-14", drop: [] });
  expect(
    databaseStep({ applied: { main: 65, engine: 14 }, known, snapshots: [], candidate: false }),
  ).toEqual({ kind: "none" });
  // A retry after the main chain migrated: the snapshot from before it stays the one kept.
  expect(
    databaseStep({ applied: { main: 66, engine: 13 }, known, snapshots: ["65-13"], candidate }),
  ).toEqual({ kind: "none" });
  expect(
    databaseStep({ applied: { main: 65, engine: 14 }, known, snapshots: ["66-15"], candidate }),
  ).toEqual({ kind: "snapshot", at: "65-14", drop: ["66-15"] });
  expect(databaseStep({ applied: known, known, snapshots: ["65-14"], candidate })).toEqual({
    kind: "none",
  });
  // A candidate that stopped before migrating left its snapshot: the next plain boot drops it.
  expect(databaseStep({ applied: known, known, snapshots: ["65-14"], candidate: false })).toEqual({
    kind: "drop",
    keys: ["65-14"],
  });
});
