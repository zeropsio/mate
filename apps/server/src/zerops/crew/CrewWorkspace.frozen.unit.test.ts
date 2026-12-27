import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";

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
      getLane: () => Effect.succeed(Option.some(row)),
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

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | || changes=changed → || changes=
it.effect(
  "CM-STOODAS: A copy whose person let go what it held goes only as it stood at that read, git-ignored files and all, also where its commits go; one told unread goes without a look at its files; breaks: a local database written while uploads are dropped goes with them",
  () =>
    Effect.gen(function* () {
      const key = { crew: "one", handle: "backend" } as never;
      const { workspace, scripts } = yield* overOneCopy("status\tstands\nmark\tm1\n");
      expect(Option.getOrThrow(yield* workspace.standsOn(key, { stop: true }))).toEqual({
        host: "appdev",
        stoodAs: "m1",
      });
      const mark = "status --porcelain --untracked-files=all --ignored=matching";
      expect(scripts[0]).toContain(mark);
      yield* workspace.cleanup(key, { stoodAs: "m1" });
      yield* workspace.cleanup(key, { stoodAs: "m1", discard: true });
      yield* workspace.cleanup(key, { stoodAs: null });
      const cleanups = scripts.slice(1);
      expect(cleanups.map((script) => script.includes(mark))).toEqual([true, true, false]);
      const changed = /\[ "\$mark" = '?m1'? \] \|\| changes=changed/;
      expect(cleanups.map((script) => changed.test(script))).toEqual([true, true, false]);
      // Told unread, it goes though git can't count its commits; those git counts keep it.
      expect(cleanups[2]).toMatch(/unlanded=\$\(.*\) \|\| unlanded=0/);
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
      // Moved, or mid-merge: what it holds isn't known all the same.
      const moved = yield* overOneCopy("lane\tbackend\tother\t1\tunread\tunread\n");
      expect((yield* moved.workspace.sweep("appdev", "one")).lanes).toEqual([parked]);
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

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | [ -n "$tip" ] || [ -z "$( → [ -n "$tip" ] || [ -n "$(
it.effect(
  "CM-UNREADTIP: A copy whose directory is gone and whose branch git can't read is not removed: what it holds isn't known; breaks: Drop says removed and the crewmate's saved work is forgotten",
  () =>
    Effect.gen(function* () {
      const { workspace, scripts } = yield* overOneCopy("status\tremoved\n");
      yield* workspace.cleanup({ crew: "one", handle: "backend" } as never);
      expect(scripts[0]).toContain('[ -n "$tip" ] || [ -z "$(');
      expect(scripts[0]).toMatch(
        /for-each-ref\W+refs\/heads\/crew\/one-backend\W+2>&1\)" \] \|\| exit 1/,
      );
    }),
);

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | shellVariable("H"), "--remotes=origin"])}) || exit 1\n` → shellVariable("H"), "--remotes=origin"])})\n`
it.effect(
  "CM-UNREADHISTORY: Following the tree to a new head stops where git can't tell a copy's own commits; breaks: a failed read says the copy has none, and the copy is reset over them",
  () =>
    Effect.gen(function* () {
      const { workspace, scripts } = yield* overOneCopy("head\th\ntip\th\n");
      yield* workspace.followTree("appdev");
      expect(scripts[0]).toMatch(/own=\$\(.*rev-list.*\) \|\| exit 1\n/);
    }),
);

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | printf 'unread\\t%s\\n' ${shellQuote(row.lane)} → printf 'missing\\t%s\\n' ${shellQuote(row.lane)}
it.effect(
  "CM-UNREADRECOVER: A branch git can't read is named as a host's copies are brought back and stops none of the others; breaks: one broken branch, and no other copy of the host comes back, or nobody hears of the broken one",
  () =>
    Effect.gen(function* () {
      const { workspace, scripts } = yield* overOneCopy("unread\tbackend\n");
      const recovered = yield* workspace.recover("appdev", "one", [{ handle: "backend" }] as never);
      expect(scripts[0]).toMatch(
        /elif \[ -n "\$\(.*for-each-ref.*2>&1\)" \]; then printf 'unread\\t/,
      );
      expect(recovered).toMatchObject({ _tag: "recovered", unread: ["backend"] });
    }),
);
