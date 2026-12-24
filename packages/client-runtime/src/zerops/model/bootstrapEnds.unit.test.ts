import { expect, it } from "vite-plus/test";

import { NO_RESTARTS, readRestart } from "../restart.ts";
import { reduceZeropsOperations } from "./operations.ts";
import type { ZeropsCall } from "./types.ts";

const call = (
  id: string,
  toolName: string,
  input: Record<string, unknown>,
  answer: object,
  minute: number,
  status: ZeropsCall["status"] = "completed",
): ZeropsCall => ({
  id,
  turnId: "turn-1",
  toolName,
  input,
  status,
  resultText: JSON.stringify(answer),
  truncated: false,
  startedAt: `2026-12-24T03:0${minute}:00.000Z`,
  settledAt: `2026-12-24T03:0${minute}:30.000Z`,
  anchorActivityId: id,
  rowIds: new Set([id]),
  agentInternal: false,
});

const setup = (completed: number, more: object) => ({
  kind: "session-active",
  sessionId: "s1",
  progress: {
    total: 2,
    completed,
    steps: [
      { name: "discover", status: "complete" },
      { name: "provision", status: completed === 2 ? "complete" : "in_progress" },
    ],
  },
  ...more,
});

const early = call(
  "start",
  "zerops_workflow",
  { action: "start", workflow: "bootstrap", route: "classic", intent: "A board for notes" },
  setup(1, { handedBack: true, processes: [], checkout: "/var/www/board-code" }),
  0,
);
const ended = setup(2, {
  message: "The plan's parts stand, verdict done.",
  parts: [{ hostname: "boardstage", role: "stage", state: "done", serves: "placeholder" }],
});
const stopped = {
  code: "BUILD_FAILED",
  error: "The container of boardpool did not start.",
  start: { sessionId: "s1", failed: true },
};

const acquire = { action: "acquire", pools: ["boardpool"] };
const wait = { action: "wait", processIds: ["p1"] };

// witness: packages/client-runtime/src/zerops/model/builders/bootstrap.ts |     const failed = start?.failed === true; →     const failed = false;
it("ZM-SETUPEND: A setup zcp answered before its containers stood keeps its one card running until a later call brings its end, whichever call that is, and then the card reads done with the stages that stand, or failed with the reason; the call that brought it keeps its own card; breaks: the setup of a new app says it runs for good, or one that stopped reads as done", () => {
  const card = (...later: ReadonlyArray<ZeropsCall>) => {
    const setups = reduceZeropsOperations([early, ...later], {
      projectId: undefined,
      builds: () => "unobservable",
      runningTurnId: "turn-1",
    }).operations.filter((operation) => operation.kind === "bootstrap");
    return setups.map(({ phase, settledAt, closing, stood, callIds }) => [
      phase,
      settledAt?.slice(14, 19),
      closing,
      stood?.map((stage) => stage.hostname),
      callIds,
    ]);
  };
  expect([
    card(),
    card(call("acquire", "zerops_lease", acquire, { leases: [], start: ended }, 5)),
    card(call("wait", "zerops_process", wait, { processes: [], results: [ended] }, 4)),
    card(call("acquire", "zerops_lease", acquire, stopped, 5, "failed")),
    card(call("wait", "zerops_process", wait, { processes: [], results: [stopped] }, 4)),
    card(call("other", "zerops_lease", acquire, { start: { ...ended, sessionId: "s2" } }, 5)),
  ]).toEqual([
    [["running", undefined, undefined, undefined, ["start"]]],
    [["done", "05:30", "The plan's parts stand, verdict done.", ["boardstage"], ["start"]]],
    [["done", "04:30", "The plan's parts stand, verdict done.", ["boardstage"], ["start"]]],
    [["failed", "05:30", "The container of boardpool did not start.", undefined, ["start"]]],
    [["failed", "04:30", "The container of boardpool did not start.", undefined, ["start"]]],
    [["running", undefined, undefined, undefined, ["start"]]],
  ]);
});

// witness: packages/client-runtime/src/zerops/model/operations.ts |   if (handed === undefined) return undefined; →   if (handed !== undefined) return undefined;
it("ZM-SETUPUNBROUGHT: A setup zcp answered early whose turn ended with no answer bringing its end reads by the processes it named: running while Zerops runs them, failed with Zerops' reason, and unconfirmed once they ended or cannot be read; its own running turn keeps it running, and an end brought later is its end; breaks: a stopped turn leaves the setup of a new app running for good, or one nobody confirmed reads as done", () => {
  const named = call(
    "start",
    "zerops_workflow",
    { action: "start", workflow: "bootstrap", route: "classic", intent: "A board for notes" },
    setup(1, {
      handedBack: true,
      processes: [{ processId: "p1", actionName: "stack.create", status: "PENDING", service: "a" }],
    }),
    0,
  );
  const card = (
    status: "PENDING" | "FINISHED" | "FAILED" | "unread",
    runningTurnId: string | null = null,
    later: ReadonlyArray<ZeropsCall> = [],
  ) => {
    const [operation] = reduceZeropsOperations([named, ...later], {
      projectId: undefined,
      builds: () => "unobservable",
      runningTurnId,
      restarts: (process) =>
        readRestart(
          status === "unread"
            ? NO_RESTARTS
            : {
                ...NO_RESTARTS,
                running: status === "PENDING" ? ["p1"] : [],
                processes: {
                  p1: {
                    ...process,
                    status,
                    ...(status === "FAILED" ? { failReason: "No room for it." } : {}),
                  },
                },
              },
          process,
        ),
    }).operations;
    return [
      operation?.phase,
      operation?.closing,
      operation?.steps.map((step) => step.state).join(),
      operation?.processIds,
      operation?.settledAt?.slice(14, 19),
    ];
  };
  const brought = call("acquire", "zerops_lease", acquire, { leases: [], start: ended }, 5);
  expect([
    card("PENDING"),
    card("FAILED"),
    card("FINISHED"),
    card("unread"),
    card("FINISHED", "turn-1"),
    card("FINISHED", "turn-2"),
    card("FINISHED", null, [brought]),
  ]).toEqual([
    ["running", undefined, "done,running", ["p1"], undefined],
    ["failed", "No room for it.", "done,failed", undefined, undefined],
    ["uncertain", "No result yet. Check it in Platform.", "done,queued", undefined, undefined],
    ["uncertain", "No result yet. Check it in Platform.", "done,queued", ["p1"], undefined],
    ["running", undefined, "done,running", undefined, undefined],
    ["uncertain", "No result yet. Check it in Platform.", "done,queued", undefined, undefined],
    ["done", "The plan's parts stand, verdict done.", "done,done", undefined, "05:30"],
  ]);
});
