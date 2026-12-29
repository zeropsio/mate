import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import {
  liveScopes,
  liveZerops,
  ORG,
  processValue,
  zeropsVersion,
} from "../__fixtures__/account.ts";
import { historyScope, processScope, runningScope } from "../families/process.ts";
import { linkKeys } from "../model.ts";
import { pendingProcessReceipt } from "../operations/processEnd.ts";
import type { AccountInput } from "../reducer.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import type { ProcessValue } from "../../zerops/projectProcesses.ts";
import { restartsUnderway } from "./underway.ts";

const PRESSED = Date.parse("2026-12-22T01:00:00Z");
const project = { orgId: ORG, projectId: "p1" };

const restart = (id: string, serviceId: string, patch: Partial<ProcessValue> = {}) =>
  processValue({
    id,
    projectId: "p1",
    serviceStackIds: [serviceId],
    actionName: "stack.restart",
    created: "2026-12-22T01:00:01Z",
    ...patch,
  });

const press = (requestId: string, serviceId: string): AccountInput => ({
  kind: "operation-recorded",
  requestId,
  intent: { kind: "service-restart", ...project, serviceId },
  sentAt: PRESSED,
});

const answered = (
  requestId: string,
  handles: ReadonlyArray<string>,
  refused?: string,
): AccountInput => ({
  kind: "operation-receipt",
  receipt: {
    requestId,
    operationId: requestId,
    executor: "zerops",
    affected: [],
    handles,
    acceptance: refused === undefined ? { kind: "accepted" } : { kind: "refused", reason: refused },
    outcome: { kind: "pending" },
  },
});

/** One tab's account: what Zerops says runs now, and what the project's history lists as ended. */
const tab = (
  running: ReadonlyArray<ProcessValue>,
  inputs: ReadonlyArray<AccountInput> = [],
  ended: ReadonlyArray<ProcessValue> = [],
) => {
  const store = makeAccountStore(AtomRegistry.make());
  liveZerops({ running }).forEach(store.dispatch);
  liveScopes(linkKeys.zerops(ORG), [
    {
      scope: historyScope(ORG, "p1"),
      via: "zerops-realtime",
      members: ended.map((process) => process.id),
      rows: ended.map((process) => ({
        family: "process",
        id: process.id,
        value: process,
        revision: zeropsVersion(2),
      })),
    },
  ]).forEach(store.dispatch);
  inputs.forEach(store.dispatch);
  return Object.fromEntries(
    Object.entries(
      restartsUnderway.derive(readsOfState(store.state()), {
        ...project,
        serviceIds: ["app", "worker"],
      }),
    ).map(([serviceId, { id, state, failure }]) => [
      serviceId,
      [id, state, ...(failure === undefined ? [] : [failure])],
    ]),
  );
};

// witness: packages/client-runtime/src/data/projections/underway.ts |     if (running !== undefined) return running; →     if (running !== undefined) return null;
it("PJ-RESTARTSEEN: A restart that runs reads the same in the tab that pressed it and in one that did not, on its own service only; breaks: another person's tab offers a Restart while the service restarts", () => {
  const running = [restart("proc-1", "app")];
  const seen = { app: ["proc-1", "running"] };
  expect(tab(running, [press("r1", "app"), answered("r1", ["proc-1"])])).toEqual(seen);
  expect(tab(running)).toEqual(seen);
});

// witness: packages/client-runtime/src/data/projections/underway.ts |       return said("asking"); →       return undefined;
it("PJ-RESTARTASKED: A press holds its service from the press until its own process is read, however late that comes; breaks: Restart is free again between the press and the first word of Zerops", () => {
  const asked = { app: ["r1", "asking"] };
  expect(tab([], [press("r1", "app")])).toEqual(asked);
  expect(tab([], [press("r1", "app"), answered("r1", ["proc-1"])])).toEqual(asked);
  const before = restart("proc-0", "app", {
    status: "FINISHED",
    created: "2026-12-22T00:10:00Z",
  });
  expect(tab([], [press("r1", "app"), answered("r1", ["proc-1"])], [before])).toEqual(asked);
});

/** Zerops takes everything off its running work, saying no end. */
const leftRunningWork: ReadonlyArray<AccountInput> = [
  { kind: "stream", key: runningScope(ORG), now: 0, event: { kind: "parent-lost" } },
  { kind: "stream", key: runningScope(ORG), now: 0, event: { kind: "attempt" } },
  { kind: "baseline-begin", scope: runningScope(ORG), generation: 2 },
  {
    kind: "baseline-commit",
    scope: runningScope(ORG),
    generation: 2,
    via: "zerops-realtime",
    members: [],
    rows: [],
  },
];

// witness: packages/client-runtime/src/data/projections/underway.ts | if (ending !== undefined && processRunning(ending.status)) → if (ending === undefined && processRunning(""))
it("PJ-RESTARTENDING: A restart that left Zerops' running work holds its service until its end is read; breaks: Restart is offered in another person's tab for the seconds before the end arrives", () => {
  const proc = restart("proc-1", "app");
  expect(tab([proc], leftRunningWork)).toEqual({ app: ["proc-1", "running"] });
  const finished = { ...proc, status: "FINISHED" as const };
  expect(tab([proc], leftRunningWork, [finished])).toEqual({ app: ["proc-1", "done"] });
});

// witness: packages/client-runtime/src/data/projections/underway.ts |         (process.status === "FINISHED" && BOOTS.has(process.actionName)), →         false,
it("PJ-RESTARTFAILED: A restart that failed says why in every tab until the service boots again, and a refused press says why where it was pressed; breaks: a failed restart leaves no word, or its word outlives the boot that made it past", () => {
  const failed = restart("proc-1", "app", { status: "FAILED", failReason: "It did not start." });
  expect(tab([], [], [failed])).toEqual({ app: ["proc-1", "failed", "It did not start."] });
  const refused = [press("r1", "app"), answered("r1", [], "The service failed.")];
  expect(tab([], refused)).toEqual({ app: ["r1", "failed", "The service failed."] });
  const deployed = restart("proc-2", "app", {
    actionName: "stack.deploy",
    status: "FINISHED",
    created: "2026-12-22T01:05:00Z",
  });
  expect(tab([], [], [failed, deployed])).toEqual({});
  expect(tab([], refused, [deployed])).toEqual({});
});

// witness: packages/client-runtime/src/data/projections/underway.ts | if (read.derived(operationEnd, { orgId, requestId })?.stage === "unobserved") → if (progress.stage === "reflected" && read.derived(operationEnd, { orgId, requestId })?.stage === "unobserved")
it("PJ-RESTART-UNSEEN: If Zerops cannot find the restart by id before its first row arrives, the press stops waiting", () => {
  const inputs: AccountInput[] = [
    press("r1", "app"),
    { kind: "operation-receipt", receipt: pendingProcessReceipt("r1", "proc-1") },
  ];
  expect(tab([], inputs)).toEqual({ app: ["r1", "asking"] });
  inputs.push({
    kind: "stream",
    key: processScope(ORG, "proc-1"),
    now: PRESSED,
    event: {
      kind: "fault",
      fault: { outcome: "definitive-refusal", message: "Process not found.", final: true },
      jitter: 0,
    },
  });
  expect(tab([], inputs)).toMatchObject({ app: ["r1", "unknown", expect.any(String)] });
});

// witness: packages/client-runtime/src/data/projections/underway.ts | !unobservedFollow(read, orgId, process.id) → unobservedFollow(read, orgId, process.id)
it("PJ-RESTARTFOLLOWED: A followed restart nobody can say the end of frees the service with the reason; breaks: Restart is never offered again", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const key = { ...project, serviceIds: ["app", "worker"] };
  liveZerops({ running: [restart("proc-1", "app"), restart("proc-2", "other")] }).forEach(
    store.dispatch,
  );
  const scope = processScope(ORG, "proc-1");
  const tell = (event: StreamEvent) =>
    store.dispatch({ kind: "stream", key: scope, now: PRESSED, event });
  tell({ kind: "demand", demanded: true });
  tell({
    kind: "fault",
    fault: { outcome: "definitive-refusal", message: "Nobody said." },
    jitter: 0,
  });
  expect(restartsUnderway.derive(readsOfState(store.state()), key)).toMatchObject({
    app: { id: "proc-1", state: "unknown", failure: "Nobody said." },
  });
});

/** A save's restarts sent to HQ under `id`, its end waited for in this tab. */
const ordered = (requestId: string, id: string, serviceId: string): AccountInput => ({
  kind: "operation-recorded",
  requestId,
  intent: {
    kind: "start-vault-restarts",
    ...project,
    start: { id, serviceIds: [serviceId], writes: { serviceIds: [], shared: true }, keys: ["K"] },
    followed: true,
  },
  sentAt: PRESSED,
});

const taken = (requestId: string): AccountInput => ({
  kind: "operation-receipt",
  receipt: {
    requestId,
    operationId: requestId,
    executor: "hq",
    affected: [],
    handles: [],
    acceptance: { kind: "accepted" },
    outcome: { kind: "succeeded", evidence: "The request was answered." },
  },
});

// witness: packages/client-runtime/src/data/projections/underway.ts | if (ordered !== undefined) return ordered; → void ordered;
it("PJ-RESTARTORDERED: A service a save ordered restarted at HQ reads restarting until that restart's end is known, whatever restart ended before it; breaks: the Vault offers a Restart that is already on its way", () => {
  const asked = { app: ["o2", "asking"] };
  const first = restart("proc-1", "app", { status: "FINISHED" });
  const both = [ordered("o1", "first", "app"), taken("o1"), ordered("o2", "second", "app")];
  expect(tab([], both, [first])).toEqual(asked);
  expect(tab([], [...both, taken("o2")], [first])).toEqual(asked);
  const over: AccountInput = { kind: "operation-dismissed", requestId: "o1" };
  expect(tab([], [...both, taken("o2"), over], [first])).toEqual(asked);
  const ended: AccountInput = { kind: "operation-dismissed", requestId: "o2" };
  expect(tab([], [...both, taken("o2"), over, ended], [first])).toEqual({
    app: ["proc-1", "done"],
  });
});

// witness: packages/client-runtime/src/data/projections/underway.ts | intent.followed !== true || → false ||
it("PJ-RESTARTLETGO: A save whose values Zerops refused, a start HQ refused and one this tab does not wait for hold no service; breaks: Restart is never offered again", () => {
  const start = ordered("o1", "first", "app");
  const refused: AccountInput = {
    kind: "operation-recorded",
    requestId: "m1",
    intent: { kind: "mark-restarts-unwritten", ...project, id: "first" },
    sentAt: PRESSED,
  };
  expect(tab([], [start, taken("o1"), refused])).toEqual({});
  expect(tab([], [start, answered("o1", [], "Busy.")])).toEqual({});
  const alone = {
    ...start,
    intent: { ...(start as never as { intent: object }).intent, followed: undefined },
  };
  expect(tab([], [alone as never, taken("o1")])).toEqual({});
});
