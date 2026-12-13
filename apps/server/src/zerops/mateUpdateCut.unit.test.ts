import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { expect, it } from "@effect/vitest";

import { ExitInput } from "./mateUpdateHttp.ts";

const decodeExit = Schema.decodeUnknownOption(ExitInput);
/** The candidate module under its own id: a fresh instance, evaluated when imported. */
const FRESH_CANDIDATE = "../update/UpdateCandidate.ts?cut";

// witness: apps/server/src/zerops/mateUpdateHttp.ts |   protocol: Schema.Literals([LOADER_PROTOCOL]), →   protocol: Schema.Literals([2, LOADER_PROTOCOL]),
it("RH-CUTEXIT: Since the cut the fenced exit takes only the loader's protocol 3 body; zcp's old protocol 2 exit is a bare 400, with or without an attempt; breaks: an uncrossed container's old updater still stops a cut Mate to swap it outside the loader", () => {
  expect(
    Option.isSome(decodeExit({ protocol: 3, bootId: "boot-b", attempt: "12.ab12cd34.a" })),
  ).toBe(true);
  expect(Option.isNone(decodeExit({ protocol: 2, bootId: "boot-b" }))).toBe(true);
  expect(
    Option.isNone(decodeExit({ protocol: 2, bootId: "boot-b", attempt: "12.ab12cd34.a" })),
  ).toBe(true);
});

// witness: apps/server/src/update/UpdateCandidate.ts | let candidate = false; → let candidate = process.env.ZCP_UPDATE_CANDIDATE === "1";
it("RH-CUTCANDIDATE: Since the cut a server zcp's old updater started with ZCP_UPDATE_CANDIDATE=1 is no candidate: only a loader attempt makes one, so nothing but the loader's commit is waited on; breaks: a cut Mate started by an old updater stays closed forever, since no cancel commits it any more", async () => {
  const before = process.env.ZCP_UPDATE_CANDIDATE;
  process.env.ZCP_UPDATE_CANDIDATE = "1";
  try {
    // A fresh instance of the module (its own id), evaluated while the flag is set.
    const fresh: typeof import("../update/UpdateCandidate.ts") = await import(FRESH_CANDIDATE);
    expect(fresh.isUpdateCandidate()).toBe(false);
    expect(fresh.isDarkCandidate()).toBe(false);
  } finally {
    if (before === undefined) delete process.env.ZCP_UPDATE_CANDIDATE;
    else process.env.ZCP_UPDATE_CANDIDATE = before;
  }
});

/** Another fresh instance, for the snapshot fact. */
const FRESH_SNAPSHOT = "../update/UpdateCandidate.ts?snapshot";

// witness: apps/server/src/update/UpdateCandidate.ts | export const keepsDatabaseSnapshot = (): boolean => candidate || startedByZcpUpdater; → export const keepsDatabaseSnapshot = (): boolean => candidate;
it("RH-CUTSNAPSHOT: A cut server zcp's old updater started with ZCP_UPDATE_CANDIDATE=1 still snapshots its database before migrating and prunes no snapshot, though it is no candidate; breaks: the old updater's rollback restarts the old Mate on a database migrated past it with no snapshot to restore, and that Mate refuses to open", async () => {
  const before = process.env.ZCP_UPDATE_CANDIDATE;
  process.env.ZCP_UPDATE_CANDIDATE = "1";
  try {
    const fresh: typeof import("../update/UpdateCandidate.ts") = await import(FRESH_SNAPSHOT);
    expect(fresh.keepsDatabaseSnapshot()).toBe(true);
    expect(fresh.isUpdateCandidate()).toBe(false);
  } finally {
    if (before === undefined) delete process.env.ZCP_UPDATE_CANDIDATE;
    else process.env.ZCP_UPDATE_CANDIDATE = before;
  }
});
