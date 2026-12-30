import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { crewNeedSentence } from "@t3tools/client-runtime/zerops/crew/phrases";
import { expect, it } from "vite-plus/test";

import { taskNotStarted } from "@t3tools/client-runtime/zerops/work/taskWork";

import { crewDeliveryFix, crewNeedActions } from "./crew/CrewRows.logic";
import { crewSetupProcess } from "./crew/CrewSetupProcess.logic";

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

// witness: apps/web/src/components/zerops/crew/crewLimit.logic.ts | login.id !== limit.login && !held.has(login.id) && (mate.kind !== "lead" || login.tools), → !held.has(login.id) && (mate.kind !== "lead" || login.tools),
it("MN-USEDUP: A crewmate's usage-limit row continues its work first on another login it may run, a lead's only on one that hosts the crew tools, then on its own agent only once that plan has room again; at the run's own usage stop, where the plan still has room, going on past it comes first; breaks: Continue on Claude Code is offered for the lead whose Claude plan is used up for days, and pressing it meets the limit again", () => {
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
  // At the run's own stop its plan still has room: going on with it comes first.
  const stopped = { ...row, limit: { ...row.limit, stop: 80, percent: 83 } };
  const atStop = crewNeedActions(stopped, snapshot, "Fen", [claude, codex]);
  expect([
    logins([claude, codex]),
    logins([codex]),
    logins([noTools]),
    logins([claude]),
    logins([]),
    atStop.map((act) => (act.kind === "command" ? act.command._tag : act.kind)),
  ]).toEqual([
    ["codex", "claudeAgent"],
    ["codex"],
    [],
    ["claudeAgent"],
    [],
    ["passStop", "continueOn"],
  ]);
});

// witness: apps/web/src/components/zerops/crew/CrewRows.logic.ts | `${crew.crewId}/${id}` === deliveryId → `${handle}/${id}` === deliveryId
it("MN-DELIVERYFIX: Fix shows the selected failed delivery on an idle crew and retries only a delivery the crew can send again", () => {
  const first = {
    id: "crew/second/e/crew.deliver/1",
    kind: "delivery-failed" as const,
    handle: null,
    taskId: null,
    text: "The conversation did not wait.",
    paths: [],
    host: null,
    at: "2026-12-06T14:01:00.000Z",
  };
  const report = {
    ...first,
    id: "crew/second/e/crew.deliver/2",
    text: "The run's report didn't reach the conversation that started it.",
    retry: true as const,
  };
  const crew = crewSnapshotFixture({
    crewId: "second",
    crews: ["main", "second"],
    run: null,
    attention: [first, report],
  });
  const fix = (id: string) => {
    const delivery = crewDeliveryFix(crew, "lead", id, "the owner", "24-hour");
    return delivery === null
      ? null
      : [delivery.words, delivery.action?.label, delivery.action?.command];
  };
  const retry = [
    report.text,
    "Try again",
    { _tag: "operationContinue", handle: "lead", operationId: report.id },
  ];
  const ids = [first.id, report.id, `second/${report.id}`, `main/${report.id}`, "gone"];
  expect(ids.map(fix)).toEqual([
    [first.text, "Not now", { _tag: "operationDiscard", handle: "lead", operationId: first.id }],
    retry,
    retry,
    null,
    null,
  ]);
});

// witness: apps/web/src/components/zerops/crew/CrewRows.logic.ts | labelled(row.retry === true ? "readAgain" : "carryOn", mateName) → labelled("carryOn", mateName)
it("MN-UNREADCOPY: A crewmate's copy that can't be read says only what stands, and its one press reads it again; breaks: the row says Interrupted and Continue where no work was cut", () => {
  const fixture = crewSnapshotFixture();
  const snapshot = { ...fixture, revision: { epoch: 1, seq: 1 } };
  const row = {
    id: "copy-unread:backend",
    kind: "interrupted" as const,
    handle: "backend",
    taskId: null,
    text: "Its copy of the code can't be read: appdev isn't mounted.",
    paths: [],
    host: null,
    at: "2026-12-06T14:01:00.000Z",
    retry: true as const,
  };
  expect([
    crewNeedSentence(row, snapshot, "Fen", "24-hour"),
    crewNeedActions(row, snapshot, "Fen", []).map(({ label, line }) => [label, line]),
  ]).toEqual([row.text, [["Try again", "Reads its copy of the code again."]]]);
});
