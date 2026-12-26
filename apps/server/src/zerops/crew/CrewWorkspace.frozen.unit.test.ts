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
