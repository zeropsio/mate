import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { deriveCrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type { CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { readCrewThread } from "~/zerops/crew/useCrew";
import { taskNotStarted } from "@t3tools/client-runtime/zerops/work/taskWork";

import {
  crewNeedsByHandle,
  crewSetupSeat,
  crewSetupStanding,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_ROW_NO_THREAD, crewNeedActions, crewRowModel } from "./crew/CrewRows.logic";
import { crewSetupProcess } from "./crew/CrewSetupProcess.logic";

/** Each crewmate's row as the line reads it, nobody's turn running. */
function modelsOf(snapshot: CrewSnapshot) {
  const view = deriveCrewView(snapshot, [], readCrewThread);
  const needs = crewNeedsByHandle(snapshot.attention, snapshot.crewmates);
  return new Map(
    view.crewmates.map((row) => [
      row.crewmate.handle,
      crewRowModel({
        row,
        snapshot,
        view,
        thread: CREW_ROW_NO_THREAD,
        attention: needs.get(row.crewmate.handle) ?? [],
        mateName: "Fen",
        openLogins: [],
        clock: "24-hour",
      }),
    ]),
  );
}

// witness: apps/web/src/components/zerops/crew/CrewRows.logic.ts | ? { text: readying, tone: "muted" } → ? { text: "Getting its copy ready…", tone: "muted" }
it("MN470: Crew setup, the Crew tab and the conversation's Crew ask agree while a builder runs copy setup, and setup stays open until the copy is ready", () => {
  const [lead, builder] = crewSnapshotFixture().crewmates;
  const lane = { ...builder!.lane!, state: "setting-up" as const, detail: "pnpm install" };
  const crewmate = { ...builder!, lane, openTaskId: null };
  const snapshot = crewSnapshotFixture({ crewmates: [lead!, crewmate] });
  const setup = crewSetupStanding(snapshot.crewmates, "Fen");
  const ask = crewSetupSeat(crewmate, { mateName: "Fen", working: false, tasks: [] });
  const tab = modelsOf(snapshot).get(crewmate.handle);

  expect(ask).toMatchObject({ tone: "working", readying: true });
  expect(setup.copies.get(crewmate.handle)?.readying).toBe(ask.words);
  expect(tab?.line3?.text).toBe(ask.words);
  expect(setup.ready).toBe(false);
  expect(
    crewSetupStanding(
      [lead!, { ...crewmate, lane: { ...lane, state: "ready", detail: null } }],
      "Fen",
    ).ready,
  ).toBe(true);
});

// witness: apps/web/src/components/zerops/crew/CrewSetupProcess.logic.ts | Date.parse(lane.stoodAt) - Date.parse(lane.startedAt) → Date.parse(lane.startedAt) - Date.parse(lane.stoodAt)
it("MN477: A crew's set-up says when the crew was created and how long each copy took, from when its making started to when it stood, as its Mate recorded them; a copy still being made, or a crew created before its Mate recorded times, has none; breaks: Crew created and Set up show no time, or a copy still being made reads as done in no time", () => {
  const [lead, backend, frontend] = crewSnapshotFixture().crewmates;
  const timed = (row: typeof backend, startedAt: string, stoodAt?: string) => ({
    ...row!,
    lane: {
      ...row!.lane!,
      state: stoodAt === undefined ? ("creating" as const) : ("ready" as const),
      startedAt,
      ...(stoodAt === undefined ? {} : { stoodAt }),
    },
  });
  const setUp = (createdAt: string | undefined, crewmates: ReadonlyArray<typeof backend>) =>
    crewSetupProcess({
      name: "Feature crew",
      createdAt,
      crewmates: crewmates.map((row) => row!),
      mate: { id: "env-1", name: "Lark", tint: "violet" },
      by: undefined,
      next: "task",
    });
  const making = setUp("2026-12-06T14:01:00.000Z", [
    lead,
    timed(backend, "2026-12-06T14:01:00.000Z", "2026-12-06T14:01:38.000Z"),
    timed(frontend, "2026-12-06T14:01:00.000Z"),
  ]);
  const stood = setUp("2026-12-06T14:01:00.000Z", [
    lead,
    timed(backend, "2026-12-06T14:01:00.000Z", "2026-12-06T14:01:38.000Z"),
    timed(frontend, "2026-12-06T14:01:00.000Z", "2026-12-06T14:02:35.000Z"),
  ]);
  const old = setUp(undefined, [lead, backend, frontend]);
  expect([
    making.builders.map(({ state, tookMs }) => [state, tookMs]),
    stood.created.at,
    stood.builders.map(({ tookMs }) => tookMs),
    old.created.at,
    old.builders.map(({ tookMs }) => tookMs),
  ]).toEqual([
    [
      ["done", 38_000],
      ["running", undefined],
    ],
    "2026-12-06T14:01:00.000Z",
    [38_000, 95_000],
    undefined,
    [undefined, undefined],
  ]);
});

// witness: apps/web/src/components/zerops/crew/CrewSetupProcess.logic.ts |   if (row.lane?.state === "missing") return crewBrokenCopyWord(row.lane, mateName) ?? undefined; →   if (row.lane?.state === "missing") return undefined;
it("MN478: A builder's failed copy says why in its set-up: the engine's words for a copy that could not be made, and for a copy made before and gone since, that it is missing; breaks: Theo's failed copy opens an empty red box with only Ask to fix it", () => {
  const [lead, backend, frontend] = crewSnapshotFixture().crewmates;
  const lane = (row: typeof backend, state: "failed" | "missing", detail: string | null) => ({
    ...row!,
    lane: { ...row!.lane!, state, detail },
  });
  const setup = crewSetupProcess({
    name: "Feature crew",
    createdAt: undefined,
    crewmates: [lead!, lane(backend, "failed", "npm ci exited 1"), lane(frontend, "missing", null)],
    mate: { id: "env-1", name: "Lark", tint: "violet" },
    by: undefined,
    next: "task",
  });
  expect(setup.builders.map(({ state, reason }) => [state, reason])).toEqual([
    ["failed", "npm ci exited 1"],
    ["failed", "Its copy of Lark's code is missing"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/taskWork.ts |   return taskWorkStep(recordStatus(task), task.work?.state).state === "notStarted"; →   return taskWorkStep(recordStatus(task)).state === "notStarted";
it("MN488: Give it a task offers a crew only the Board's tasks nobody has started, as the Board files them (HQ's verdict on a task's work, else its own record), whatever HQ still offers to take; breaks: a task whose change is already live in production stands in the crew's menu under Backlog", () => {
  expect(
    (["queued", "held", "assigned", "working", "merged", "done"] as const).filter((state) =>
      taskNotStarted({ state }),
    ),
  ).toEqual(["queued", "held"]);
  // Never taken by its record, yet HQ says its linked change is live.
  expect(taskNotStarted({ state: "queued", work: { state: "live" } })).toBe(false);
});

// witness: apps/web/src/components/zerops/crew/crewLimit.logic.ts | open.find((login) => login.id !== limit.login && (mate.kind !== "lead" || login.tools)) ?? → open.find((login) => mate.kind !== "lead" || login.tools) ??
it("MN-USEDUP: A crewmate's usage-limit row continues its work on another login it may run, a lead's only on one that hosts the crew tools, and on its own agent only once that plan has room again; breaks: Continue on Claude Code is offered for the lead whose Claude plan is used up for days, and pressing it meets the limit again", () => {
  const snapshot = crewSnapshotFixture();
  const lead = snapshot.crewmates.find((crewmate) => crewmate.kind === "lead")!;
  const row = {
    id: `usage-limit:${lead.handle}`,
    kind: "usage-limit" as const,
    handle: lead.handle,
    taskId: null,
    text: null,
    paths: [],
    host: null,
    limit: { login: "claudeAgent", resetsAt: "2026-12-16T02:00:00.000Z" },
    at: "2026-12-12T17:17:27.000Z",
  };
  const claude = { id: "claudeAgent", label: "Claude Code", tools: true };
  const codex = { id: "codex", label: "Codex", tools: true };
  const noTools = { id: "opencode", label: "OpenCode", tools: false };
  const logins = (open: ReadonlyArray<typeof codex>) =>
    crewNeedActions(row, snapshot, "Fen", open).map((act) =>
      act.kind === "command" && act.command._tag === "continueOn" ? act.command.login : act.kind,
    );
  expect([
    logins([claude, codex]),
    logins([codex]),
    logins([noTools]),
    logins([claude]),
    logins([]),
  ]).toEqual([["claudeAgent", "codex"], ["codex"], [], ["claudeAgent"], []]);
});
