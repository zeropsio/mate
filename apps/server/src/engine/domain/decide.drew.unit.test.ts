import { it } from "@effect/vitest";
import { expect } from "vite-plus/test";
import type { DrewHow, TurnHandle } from "@t3tools/contracts";

import type { Command, ProviderSignal } from "./command.ts";
import {
  T,
  T0,
  ended,
  opened,
  play,
  prepared,
  r,
  running,
  send,
  sent,
  signal,
} from "../testing/scene.ts";

const drew = (
  file: string,
  at: number,
  now: number,
  how: DrewHow = "changed",
  helper?: string,
) => ({
  command: {
    _tag: "AgentDrew",
    design: "checkout",
    file,
    how,
    at,
    ...(helper === undefined ? {} : { helper }),
  } as Command,
  by: { kind: "engine" } as const,
  at: now,
});

/** Seconds after the first message. */
const s = (seconds: number) => T0 + seconds * 1_000;
/** A file a helper wrote at a second, offered by the designs' service three seconds later. */
const wrote = (file: string, seconds: number, how: DrewHow, by?: string) =>
  drew(file, s(seconds), s(seconds + 3), how, by);
type Helper = Extract<ProviderSignal, { kind: "work-upserted" }>;
const helper = (work: string, status: Helper["status"], seconds: number, between = false) => ({
  command: signal({
    kind: "work-upserted",
    work,
    origin: T(1),
    workKind: "helper",
    status,
    title: work,
    ...(between ? { betweenTurns: true as const } : {}),
  }),
  at: s(seconds),
});
/** The agent opens a turn of its own, naming what ended before it, and ends it. */
const wakes = (turn: string, seconds: number, wokenBy?: ReadonlyArray<string>) => ({
  command: signal({
    kind: "turn-started",
    turn: turn as TurnHandle,
    origin: "self",
    providerTurnId: turn,
    ...(wokenBy === undefined ? {} : { wokenBy }),
  }),
  at: s(seconds),
});
const rests = (turn: string, seconds: number) => ({
  command: signal({
    kind: "turn-ended",
    turn: turn as TurnHandle,
    outcome: { kind: "completed" },
    source: "agent",
  }),
  at: s(seconds),
});
/** Claude's turn that puts three helpers in the background and ends after 17 seconds. */
const threeInBackground = [
  send("Give each page to its own subagent"),
  prepared(1),
  opened(1, { selfTurns: true }),
  sent(1),
  helper("raku", "running", 5),
  helper("oribe", "running", 6),
  helper("slip", "running", 7),
  { command: ended(1), at: s(17) },
];
/** What each run shows, by its number: `raku +` for an added page. */
const MARKS = { added: "+", changed: "~", removed: "-" } as const;
const shown = (scene: ReturnType<typeof play>) =>
  Object.fromEntries(
    Object.values(scene.state.runs).map((run) => [
      run.ordinal,
      (run.drew ?? []).map(({ file, how }) => `${file.replace(".html", "")} ${MARKS[how!]}`),
    ]),
  );

// witness: apps/server/src/engine/domain/decide.drew.ts | run.startedAt !== null && run.startedAt <= at && (run.endedAt === null || at <= run.endedAt); → run.startedAt !== null && run.startedAt <= at && run.endedAt === null;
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

// witness: apps/server/src/engine/domain/decide.drew.ts | first === undefined || first === null ? how : drewThen(first, how); → how;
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

// witness: apps/server/src/engine/domain/decide.drew.ts | (done && run === runs.at(-1)) || drawn.helpers.some((key) => told.get(key) === run), → drawn.helpers.some((key) => told.get(key) === run),
it("ED-HELPERSDREW: What a run's helpers draw after it ended shows in that run as it grows, moves to the turn that tells of its helper, and shows whole in the last one, a page made and drawn on over all of them still new; breaks: Claude's reply on the pages its helpers drew shows none of them", () => {
  const steps = [
    ...threeInBackground,
    wrote("raku.html", 30, "added", "raku"),
    wrote("oribe.html", 31, "added", "oribe"),
    wrote("raku.html", 36, "changed", "raku"),
    helper("raku", "completed", 40, true),
    wakes("bg1", 41, ["raku"]),
    // Another helper draws on while the turn on the first one runs.
    wrote("slip.html", 42, "added", "slip"),
    rests("bg1", 46),
    helper("oribe", "completed", 50, true),
    wakes("bg2", 51, ["oribe"]),
    rests("bg2", 55),
    wrote("slip.html", 57, "changed", "slip"),
    helper("slip", "completed", 60, true),
    wakes("bg3", 61, ["slip"]),
    rests("bg3", 70),
  ];
  const after = (step: number) => shown(play(steps.slice(0, step)));
  const from = threeInBackground.length;
  expect(after(from + 2)).toEqual({ 1: ["raku +", "oribe +"] });
  expect(after(from + 6)).toEqual({ 1: ["oribe +", "slip +"], 2: ["raku +"] });
  expect(after(from + 9)).toEqual({ 1: ["slip +"], 2: ["raku +"], 3: ["oribe +"] });
  expect(after(steps.length)).toEqual({
    1: [],
    2: ["raku +"],
    3: ["oribe +"],
    4: ["raku +", "oribe +", "slip +"],
  });
});

// witness: apps/server/src/engine/domain/decide.drew.ts | if (due.length > 0 || !again) return told(b, runId, due); → if (again) return;
it("ED-HELPERLATE: A helper that ends while the turn on another runs is told of by the turn after it, which names nothing, and a page the designs' service offers after that turn ended still reaches it; breaks: the last reply on the pages shows none, since nothing said what woke it", () => {
  const scene = play([
    ...threeInBackground,
    wrote("raku.html", 30, "added", "raku"),
    helper("slip", "stopped", 35, true),
    helper("raku", "completed", 40, true),
    wakes("bg1", 41, ["raku"]),
    helper("oribe", "completed", 43),
    rests("bg1", 46),
    wakes("bg2", 47),
    rests("bg2", 50),
    drew("oribe.html", s(42), s(55), "added", "oribe"),
  ]);
  expect(shown(scene)).toEqual({ 1: [], 2: ["raku +"], 3: ["raku +", "oribe +"] });
});

// witness: apps/server/src/engine/domain/decide.drew.ts | if (helper !== undefined && from !== undefined) { → if (helper !== undefined && from === undefined) {
it("ED-HELPERASIDE: A helper that draws on while a person's message runs draws for the run that started it, not for the message's; breaks: the answer to another question shows pages it never touched", () => {
  const scene = play([
    ...threeInBackground,
    { command: send("Which glaze is the oldest?"), at: s(25) },
    { command: prepared(2), at: s(25) },
    { command: sent(2), at: s(25) },
    wrote("raku.html", 30, "added", "raku"),
    { command: ended(2), at: s(35) },
  ]);
  expect(shown(scene)).toEqual({ 1: ["raku +"], 2: [] });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | resultsTaken(b); → void 0;
it("ED-HELPERFOLDED: A helper whose result went into the turn that ran as it ended is told of by that turn once the agent says it took every result; breaks: the answer that says a page is drawn does not show it", () => {
  const scene = play([
    ...threeInBackground,
    { command: send("How far are they?"), at: s(25) },
    { command: prepared(2), at: s(25) },
    { command: sent(2), at: s(25) },
    wrote("raku.html", 26, "added", "raku"),
    helper("raku", "completed", 30),
    { command: ended(2), at: s(35) },
    { command: signal({ kind: "agent-caught-up" }), at: s(35) },
  ]);
  expect(shown(scene)).toEqual({ 1: [], 2: ["raku +"] });
});
