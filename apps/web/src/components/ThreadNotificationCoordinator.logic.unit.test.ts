import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  crewAsksWatched,
  watchMates,
  type MatesBaseline,
  type WatchedCrewAsk,
} from "./ThreadNotificationCoordinator.logic";

const ask = (key: string, silent = false): WatchedCrewAsk => ({
  key,
  title: `${key} asks you`,
  place: "Lark",
  silent,
});

// witness: apps/web/src/components/ThreadNotificationCoordinator.logic.ts |               if (crewHeld !== null) →               if (held !== undefined)
it("RPB-CREWRING: A crew's ask rings once when it comes, a finished piece once its crew stops working, and nothing from the look its crews become known in, after HQ's word of them broke included; breaks: a reconnect replays every crew ask that came meanwhile, or a piece rings while its crew still works", () => {
  const looks: ReadonlyArray<ReadonlyArray<WatchedCrewAsk> | null> = [
    [ask("pax"), ask("piece", true)],
    [ask("pax"), ask("piece", true), ask("bo")],
    [ask("pax"), ask("piece"), ask("bo")],
    null,
    [ask("pax"), ask("piece"), ask("bo"), ask("juno")],
  ];
  let baseline: MatesBaseline | null = null;
  const rung = looks.map((crew) => {
    const mate = {
      environmentId: EnvironmentId.make("lark"),
      mainThreadId: ThreadId.make("main"),
      threads: [],
      crew,
    };
    const { next, rings } = watchMates(baseline, new Map([["lark", mate]]), 0);
    baseline = next;
    return rings.flatMap((ring) => (ring.kind === "crew" ? [ring.key] : []));
  });
  expect(rung).toEqual([[], ["bo"], ["piece"], [], []]);
});

// witness: apps/web/src/components/ThreadNotificationCoordinator.logic.ts |   return mate.crew?.status === "applied" ? (asks ?? []) : []; →   return mate.crew?.status === "applied" && mate.crew.crews !== undefined ? (asks ?? []) : [];
it("RPB-CREWATREST: A crew's ask rings while none of its Mate's crews has a run on, as Needs you lists it; breaks: a stopped run's piece or a builder's question outside a run stays silent, then rings with every other old ask once a run starts", () => {
  const presence = { online: true, since: "2026-12-26T10:00:00Z", overview: "live" } as const;
  const atRest = {
    presence,
    crew: {
      status: "applied",
      crewmates: [],
      attention: [],
      readyTasks: [],
      personLands: false,
    },
  } as const;
  expect([
    crewAsksWatched(atRest, [ask("pax")]),
    crewAsksWatched({ ...atRest, presence: { ...presence, overview: "stored" } }, [ask("pax")]),
    crewAsksWatched({ presence, crew: { status: "none" } }, [ask("pax")]),
  ]).toEqual([[ask("pax")], null, []]);
});
