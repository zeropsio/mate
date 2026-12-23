import { it } from "@effect/vitest";
import { expect } from "vite-plus/test";
import type { DrewHow } from "@t3tools/contracts";

import type { Command } from "./command.ts";
import { T0, ended, opened, play, prepared, r, running, send, sent } from "../testing/scene.ts";

const drew = (file: string, at: number, now: number, how: DrewHow = "changed") => ({
  command: { _tag: "AgentDrew", design: "checkout", file, how, at } as Command,
  by: { kind: "engine" } as const,
  at: now,
});

// witness: apps/server/src/engine/domain/decide.drew.ts | if (run.endedAt !== null && command.at > run.endedAt) continue; → if (run.endedAt !== null) continue;
it("ED-DREW: A design file the Mate's agent wrote belongs to each run at work when it was written, once, even when the designs' service offers it after the run ended, and never to a run that had ended or not started; breaks: a reply shows none of the screens its last seconds wrote, or another turn's", () => {
  const scene = play([
    ...running,
    drew("home.html", T0 + 1_000, T0 + 2_000),
    drew("home.html", T0 + 1_500, T0 + 2_500),
    { command: ended(1), at: T0 + 5_000 },
    // Read by the designs' service after the run ended, written while it worked.
    drew("cart.html", T0 + 4_000, T0 + 20_000),
    // Written after it ended, before the next run started.
    drew("pay.html", T0 + 6_000, T0 + 21_000),
    { command: send("again"), at: T0 + 30_000 },
    { command: prepared(2), at: T0 + 30_000 },
    { command: opened(2), at: T0 + 30_000 },
    { command: sent(2), at: T0 + 30_000 },
    drew("home.html", T0 + 31_000, T0 + 32_000),
  ]);
  expect(scene.state.runs[r(1)]?.drew).toEqual([
    { design: "checkout", file: "home.html", how: "changed" },
    { design: "checkout", file: "cart.html", how: "changed" },
  ]);
  expect(scene.state.runs[r(2)]?.drew).toEqual([
    { design: "checkout", file: "home.html", how: "changed" },
  ]);
});

// witness: apps/server/src/engine/domain/decide.drew.ts | const how = drawn?.how === undefined ? command.how : drewThen(drawn.how, command.how); → const how = command.how;
it("ED-DREWHOW: What became of a design's file is told over the whole run: a page it made stays new however often it is drawn on, one from before that it took away and made again is changed, one it made and took away again is not there at all, and the next run begins afresh; breaks: the reply offers a page that is gone as removed though nobody ever had it, or calls a page of this turn a changed one", () => {
  const over = (...hows: ReadonlyArray<DrewHow>) =>
    play([
      ...running,
      ...hows.map((how, n) => drew("home.html", T0 + n + 1, T0 + n + 1, how)),
    ]).state.runs[r(1)]?.drew?.map((drawn) => drawn.how);
  expect(over("added", "changed", "changed")).toEqual(["added"]);
  expect(over("changed", "changed")).toEqual(["changed"]);
  expect(over("changed", "removed")).toEqual(["removed"]);
  expect(over("removed", "added")).toEqual(["changed"]);
  expect(over("added", "removed")).toEqual([]);
  expect(over("added", "removed", "added")).toEqual(["added"]);
  const next = play([
    ...running,
    drew("home.html", T0 + 1_000, T0 + 1_000, "added"),
    { command: ended(1), at: T0 + 5_000 },
    { command: send("again"), at: T0 + 30_000 },
    { command: prepared(2), at: T0 + 30_000 },
    { command: opened(2), at: T0 + 30_000 },
    { command: sent(2), at: T0 + 30_000 },
    drew("home.html", T0 + 31_000, T0 + 31_000, "removed"),
  ]);
  expect(next.state.runs[r(1)]?.drew).toMatchObject([{ how: "added" }]);
  expect(next.state.runs[r(2)]?.drew).toMatchObject([{ how: "removed" }]);
});
