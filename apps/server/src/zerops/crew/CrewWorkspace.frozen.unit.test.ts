import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { CrewChecks } from "./CrewChecks.ts";
import { CrewShell } from "./CrewShell.ts";
import { CrewStore, type CrewLaneRow } from "./CrewStore.ts";
import { make } from "./CrewWorkspace.ts";

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | standing.filter((row) => row.crew === crew) → standing
it.effect(
  "CM-FROZENOWN: A crew that thaws a host leaves another crew's copies there frozen; breaks: the other crew's git writes go into a container still being replaced",
  () =>
    Effect.gen(function* () {
      const rows = new Map(
        ["one", "two"].map((crew) => [
          crew,
          { crew, lane: "backend", host: "appdev", frozenSince: null } as unknown as CrewLaneRow,
        ]),
      );
      const workspace = yield* make.pipe(
        Effect.provideService(CrewShell, {} as never),
        Effect.provideService(CrewChecks, {} as never),
        Effect.provideService(FileSystem.FileSystem, {} as never),
        Effect.provideService(CrewStore, {
          lanesOnHost: () => Effect.sync(() => [...rows.values()]),
          updateLane: (crew: string, _lane: string, next: (row: CrewLaneRow) => CrewLaneRow) =>
            Effect.sync(() => rows.set(crew, next(rows.get(crew)!))),
        } as never),
      );
      yield* workspace.freeze("appdev", "one");
      yield* workspace.freeze("appdev", "two");
      yield* workspace.unfreeze("appdev", "one");
      expect([...rows.values()].map((row) => row.frozenSince !== null)).toEqual([false, true]);
    }),
);

/** The workspace over one standing copy; its scripts are kept and each is answered with `stdout`. */
const overOneCopy = (stdout: string) => {
  const scripts: Array<string> = [];
  const row = { crew: "one", lane: "backend", host: "appdev", frozenSince: null, recordedTip: "t" };
  return make.pipe(
    Effect.provideService(CrewShell, {
      run: (_host: string, script: string) =>
        Effect.sync(() => {
          scripts.push(script);
          return { stdout, stderr: "", code: 0, timedOut: false };
        }),
    } as never),
    Effect.provideService(CrewChecks, {} as never),
    Effect.provideService(FileSystem.FileSystem, {} as never),
    Effect.provideService(CrewStore, {
      requireLane: () => Effect.succeed(row),
      lanesOnHost: () => Effect.succeed([row]),
      deleteLane: () => Effect.void,
      updateLane: () => Effect.void,
    } as never),
    Effect.map((workspace) => ({ workspace, scripts })),
  );
};

// witness: apps/server/src/zerops/crew/CrewShell.ts | $(${statusOf(at, untracked)}) || exit 1 → $(${statusOf(at, untracked)})
it.effect(
  "CM-UNREADCOPY: A copy is removed, and its edits are told, only after git answered what it holds, new files included; Discard removes it unread; breaks: a copy whose git status fails reads as clean and is deleted with somebody's work in it",
  () =>
    Effect.gen(function* () {
      const key = { crew: "one", handle: "backend" } as never;
      const { workspace, scripts } = yield* overOneCopy("status\tremoved\nedits\tno\n");
      yield* workspace.cleanup(key);
      yield* workspace.trackedEdits(key);
      yield* workspace.cleanup(key, { discard: true });
      const reads = scripts.map((script) =>
        script.split("\n").flatMap((line) => /status --porcelain.*$/.exec(line)?.[0] ?? []),
      );
      expect(reads).toEqual([
        ["status --porcelain --untracked-files=normal) || exit 1"],
        ["status --porcelain --untracked-files=no) || exit 1"],
        [],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | if (state.dirty === "unread" || state.tracked === "unread") { → if (state.dirty === "no" && state.tracked === "unread") {
it.effect(
  "CM-UNREADSWEEP: At a boot, a copy whose git status fails is parked as unread, checked or not, and stays as it stands; breaks: it is told clean, and its work is given up as if nothing were there",
  () =>
    Effect.gen(function* () {
      const { workspace } = yield* overOneCopy("lane\tbackend\tt\t0\tunread\tunread\n");
      const parked = {
        handle: "backend",
        _tag: "parked",
        reason: "unreadable-status",
        paths: [],
      };
      expect((yield* workspace.sweep("appdev", "one", new Set(["backend"]))).lanes).toEqual([
        parked,
      ]);
      expect((yield* workspace.sweep("appdev", "one")).lanes).toEqual([parked]);
    }),
);

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | specs.some((spec) => spec.handle === row.lane) → true
it.effect(
  "CM-RECOVERSEATS: Bringing a host's copies back asks only for the crewmates it is for, never for the record of a removed one's kept copy; breaks: that record's missing branch reads as lost work and the crewmate working there gets no copy back",
  () =>
    Effect.gen(function* () {
      const { workspace, scripts } = yield* overOneCopy("");
      yield* workspace.recover("appdev", "one", []);
      expect(scripts.join("\n")).not.toContain("backend");
    }),
);
