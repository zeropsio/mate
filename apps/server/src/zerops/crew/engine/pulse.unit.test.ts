import { ConversationId, RunId, type CrewAttention } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";

import {
  CrewWorld,
  OPTIONS,
  OTHER,
  T0,
  home,
  lead,
  newTask,
  reader,
  writer,
} from "./testing/crewDecideFixture.ts";
import { crewPulseOf, crewTurnsOf } from "./pulse.ts";
import type {
  ActiveRun,
  CrewState,
  DeliveryRecord,
  MemberRecord,
  PendingEffect,
  RunRecord,
} from "./state.ts";

const at = (minutes: number) => T0 + minutes * 60_000;
const iso = (minutes: number) => DateTime.formatIso(DateTime.makeUnsafe(at(minutes)));

/** A crew of a lead, a builder and a reviewer, its run on since T0, the builder's piece on its board. */
const crew = (): CrewState => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  newTask(w, "backend", "Paginate");
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  return w.state;
};

const turn = (minutes: number): ActiveRun => ({
  runId: RunId.make(`r-${minutes}`),
  principal: OTHER,
  delivery: null,
  taskId: null,
  purpose: "task",
  admitted: true,
  reached: true,
  since: at(minutes),
});

const effect = (kind: string): PendingEffect => ({
  kind,
  handle: "backend",
  host: null,
  taskId: null,
  attempt: null,
  payload: { kind } as PendingEffect["payload"],
});

const delivery = (taskId: string): DeliveryRecord => ({
  handle: "backend",
  conversationId: ConversationId.make("crew-backend-1"),
  purpose: "task",
  taskId,
  principal: OTHER,
  text: null,
  card: null,
  runId: null,
});

const NEEDS: ReadonlyArray<CrewAttention> = [
  {
    id: "ready-to-land:t",
    kind: "ready-to-land",
    handle: "backend",
    taskId: null,
    text: null,
    paths: [],
    host: null,
    at: iso(0),
  },
];

interface Row {
  readonly members?: Readonly<Record<string, Partial<MemberRecord>>>;
  readonly effects?: ReadonlyArray<string>;
  readonly held?: ReadonlyArray<number>;
  /** A turn its effect sent, which waits in its conversation's queue. */
  readonly queued?: true;
  readonly run?: Partial<RunRecord> | null;
  readonly upNext?: number;
  readonly asksMate?: true;
  readonly limitRow?: true;
  readonly needs?: true;
}

/** The crew as a row of the table has it: nobody at work, nothing under way, unless it says. */
const stateOf = (base: CrewState, row: Row): CrewState => {
  const members = Object.fromEntries(
    Object.entries(base.members).map(([handle, member]) => [
      handle,
      { ...member, active: null, lastEnd: null, ...row.members?.[handle] },
    ]),
  );
  const piece = Object.values(base.tasks)[0]!;
  // A turn the crew sends is an effect and its delivery, both under the effect's id.
  const sent = (row.effects ?? []).flatMap((kind, n) =>
    kind === "crew.deliver" ? [[`e${n}`, delivery(piece.id)] as const] : [],
  );
  return {
    ...base,
    members,
    effects: Object.fromEntries((row.effects ?? []).map((kind, n) => [`e${n}`, effect(kind)])),
    deliveries: Object.fromEntries([...sent, ...(row.queued ? [["q", delivery(piece.id)]] : [])]),
    wakes: {},
    attention: row.limitRow
      ? [
          {
            id: "usage-limit:backend",
            handle: "backend",
            taskId: null,
            text: "",
            at: at(0),
            limit: { login: base.members.backend!.login, resetsAt: null, turn: null },
          },
        ]
      : [],
    tasks: row.asksMate
      ? {
          [piece.id]: {
            ...piece,
            state: "blocked",
            report: { status: "blocked", summary: "?", question: "Which port?", needs: "mate" },
          },
        }
      : base.tasks,
    run: row.run === null ? null : { ...base.run!, since: null, ...row.run },
    upNext:
      row.upNext === undefined
        ? null
        : { at: at(row.upNext), as: OTHER, press: { _tag: "start", ...OPTIONS } },
  };
};

const said = (state: CrewState, row: Row) => {
  const pulse = crewPulseOf(state, {
    needs: row.needs ? NEEDS : [],
    held: (row.held ?? []).map((n) => `e${n}`),
    behind: "Side",
  });
  if (pulse === undefined) return "none";
  const what = [pulse.kind, pulse.step ?? pulse.on, pulse.behind].filter(Boolean).join(" ");
  return `${what} [${pulse.who.join(",")}] since ${pulse.since}`;
};

// witness: apps/server/src/zerops/crew/engine/pulse.ts |     ([id, delivery]) => !held.has(id) && isTurnPurpose(delivery.purpose), →     ([, delivery]) => isTurnPurpose(delivery.purpose),
it("CD-PULSE: A crew's pulse works while a crewmate has a turn running, named in seat order, or one is on its way, or its own step runs (the landing before the check before the copies); else it waits for its update, a limit, the person's pause, the crew it is up next behind, the person or the Mate; else a running run stands still; and since when it is so is a time the crew recorded; breaks: a crew with builders at work reads as idle, one whose turn the update holds reads as stuck, or its clock restarts at every read", () => {
  const base = crew();
  const ended = { backend: { lastEnd: { at: at(3), completed: true } } };
  const rows: ReadonlyArray<Row> = [
    {
      members: { reviewer: { active: turn(2) }, backend: { active: turn(1) } },
      run: { since: at(1) },
    },
    { members: { lead: { active: turn(4) } } },
    { members: ended, effects: ["crew.check", "crew.land"] },
    { members: ended, effects: ["crew.lane.create", "crew.mergeIn"] },
    { members: ended, effects: ["crew.lane.create"] },
    { members: ended, effects: ["crew.sweep"] },
    { members: ended, effects: ["crew.deliver"], run: { since: at(4) } },
    { members: ended, effects: ["crew.deliver"], held: [0] },
    { members: ended, queued: true, effects: ["crew.deliver"], held: [0] },
    { members: ended, effects: ["crew.taskProgress"] },
    { members: ended, run: { state: "paused", reason: "person", pausedAt: at(5) } },
    { members: ended, run: { state: "paused", reason: "budget", pausedAt: at(6) } },
    { members: ended, limitRow: true, needs: true },
    { members: ended, needs: true, asksMate: true },
    { members: ended, asksMate: true },
    { members: ended },
    { run: null, upNext: 7 },
    { run: null },
  ];
  expect(rows.map((row) => said(stateOf(base, row), row))).toEqual([
    `works [backend,reviewer] since ${iso(1)}`,
    `works [lead] since ${iso(4)}`,
    `works landing [] since ${iso(3)}`,
    `works checking [] since ${iso(3)}`,
    `works starting [] since ${iso(3)}`,
    `works [] since ${iso(3)}`,
    `works [] since ${iso(4)}`,
    `waits update [] since ${iso(3)}`,
    `works [] since ${iso(3)}`,
    `still [] since ${iso(3)}`,
    `waits paused [] since ${iso(5)}`,
    `waits limit [] since ${iso(6)}`,
    `waits limit [] since ${iso(3)}`,
    `waits you [] since ${iso(3)}`,
    `waits mate [] since ${iso(3)}`,
    `still [] since ${iso(3)}`,
    `waits crew Side [] since ${iso(7)}`,
    "none",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/pulse.ts |   membersInOrder(state).filter((member) => member.active !== null); →   runAtWork(state) === null ? [] : membersInOrder(state).filter((member) => member.active !== null);
it("CD-TURNSET: A direct message names its active crewmate without a run, in seat order; a turn on its way, one the update holds or a check alone names nobody; breaks: a builder a person writes to between runs stands as at rest, or its face rings before its turn began", () => {
  const base = crew();
  const turns = (row: Row) =>
    crewTurnsOf(stateOf(base, { run: null, ...row })).map(({ handle }) => handle);
  expect([
    turns({ members: { reviewer: { active: turn(2) }, backend: { active: turn(1) } } }),
    turns({ effects: ["crew.deliver"] }),
    turns({ effects: ["crew.deliver"], held: [0] }),
    turns({ effects: ["crew.check"] }),
  ]).toEqual([["backend", "reviewer"], [], [], []]);
});
