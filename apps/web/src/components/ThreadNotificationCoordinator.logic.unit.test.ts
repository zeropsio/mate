import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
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
