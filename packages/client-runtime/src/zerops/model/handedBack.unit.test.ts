import { expect, it } from "vite-plus/test";

import type { DeployBuildRead } from "../activity/deployBuild.ts";
import type { ProcessStatusWord } from "../platformStatus.ts";
import { NO_RESTARTS, readRestart, type RestartEvidence } from "../restart.ts";
import { reduceZeropsOperations } from "./operations.ts";
import type { ZeropsCall } from "./types.ts";

const process = (service: string, actionName: string, appVersionId?: string) => ({
  processId: `p-${service}`,
  actionName,
  status: "RUNNING",
  service,
  ...(appVersionId === undefined ? {} : { appVersionId }),
});

const handed = (
  toolName: string,
  input: Record<string, unknown>,
  ...processes: ReadonlyArray<ReturnType<typeof process>>
): ZeropsCall => ({
  id: "call",
  turnId: "turn",
  toolName,
  input,
  status: "completed",
  resultText: JSON.stringify({
    handedBack: true,
    processes,
    message:
      "The person wrote while this call ran. Started, not ended. zcp follows it on and does what the change needs after it.",
    nextActions: 'zerops_process action="wait" answers its end and this call\'s result.',
  }),
  truncated: false,
  startedAt: "2026-12-24T03:00:00.000Z",
  settledAt: "2026-12-24T03:00:20.000Z",
  anchorActivityId: "call",
  rowIds: new Set(["call"]),
  agentInternal: false,
});

const waited = (status: ProcessStatusWord): ZeropsCall => ({
  ...handed("zerops_process", { action: "wait", processIds: ["p-api"] }),
  id: "wait",
  anchorActivityId: "wait",
  startedAt: "2026-12-24T03:01:00.000Z",
  resultText: JSON.stringify({
    processes: [{ processId: "p-api", actionName: "stack.build", status }],
    settled: status !== "RUNNING",
    message: "All processes settled.",
  }),
});

const card = (
  call: ZeropsCall,
  read: {
    readonly wait?: ZeropsCall;
    readonly build?: DeployBuildRead;
    readonly evidence?: Partial<RestartEvidence>;
  },
) => {
  const [operation] = reduceZeropsOperations(
    [call, ...(read.wait === undefined ? [] : [read.wait])],
    {
      projectId: "project",
      builds: () => read.build ?? "unobservable",
      restarts: (source) => readRestart({ ...NO_RESTARTS, ...read.evidence }, source),
    },
  ).operations;
  return {
    phase: operation?.phase,
    word: operation?.statusWord,
    closing: operation?.closing,
    settledAt: operation?.settledAt,
    steps: operation?.steps.map((step) => step.state),
  };
};

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | return document?.handedBack === true ? document : undefined; → return document?.handedBack === false ? document : undefined;
it("ZM-HANDEDDEPLOY: A deploy zcp answered before its end reads as the build it named stands, by every way it was sent; breaks: a deploy's card says Finished while its build still runs", () => {
  const deploys = [
    handed("zerops_deploy", { targetService: "api" }, process("api", "stack.build", "av-api")),
    handed(
      "zerops_deploy",
      { targetService: "api", strategy: "git-push" },
      process("api", "stack.build", "av-api"),
    ),
    handed(
      "zerops_deploy_batch",
      { targets: [{ targetService: "api" }] },
      process("api", "stack.build", "av-api"),
    ),
  ];
  for (const deploy of deploys) {
    expect(card(deploy, { build: "running" })).toMatchObject({
      phase: "running",
      closing: undefined,
    });
    expect(card(deploy, { build: "finished" })).toMatchObject({ phase: "done", word: "Deployed" });
    expect(card(deploy, { build: "failed" })).toMatchObject({ phase: "failed", word: "Failed" });
  }
});

// witness: packages/client-runtime/src/zerops/model/operations.ts | (handed === undefined ? (call.settledAt ?? call.startedAt) : undefined) → (call.settledAt ?? call.startedAt)
it("ZM-HANDEDTIME: A deploy zcp answered before its end takes no time of its own from that answer; breaks: a deploy of five minutes reads Deployed, 20s", () => {
  const deploy = handed(
    "zerops_deploy",
    { targetService: "api" },
    process("api", "stack.build", "av-api"),
  );
  for (const build of ["finished", "failed"] as const) {
    expect(card(deploy, { build }).settledAt).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | if (phase === "running" || phase === "uncertain") { → if (phase === "uncertain") {
it("ZM-HANDEDWORK: Any other call zcp answered before its end reads as the processes it named stand, and says so where nothing can read them; breaks: an import's card says Imported while its services are still made", () => {
  const work = (status: ProcessStatusWord, failReason?: string) => ({
    processes: {
      "p-db": {
        id: "p-db",
        actionName: "stack.create",
        status,
        ...(failReason === undefined ? {} : { failReason }),
      },
    },
    running: status === "RUNNING" ? ["p-db"] : [],
  });
  const calls: ReadonlyArray<
    readonly [ZeropsCall, string, { readonly word: string; readonly closing: string }]
  > = [
    [
      handed(
        "zerops_import",
        { content: "services:\n  - hostname: db" },
        process("db", "stack.create"),
      ),
      "Importing",
      { word: "Imported", closing: "1 service created." },
    ],
    [
      handed("zerops_delete", { serviceHostname: "db" }, process("db", "stack.delete")),
      "Deleting",
      { word: "Deleted", closing: "Finished." },
    ],
    [
      handed(
        "zerops_subdomain",
        { serviceHostname: "db" },
        process("db", "stack.enableSubdomainAccess"),
      ),
      "Enabling",
      { word: "Enabled", closing: "Enabled." },
    ],
    [
      handed(
        "zerops_manage",
        { serviceHostname: "db", action: "restart" },
        process("db", "stack.restart"),
      ),
      "Restarting",
      { word: "Restarted", closing: "db restarted." },
    ],
    [
      handed(
        "zerops_deploy",
        { targetService: "db", appVersionId: "old" },
        process("db", "stack.deploy"),
      ),
      "Deploying",
      { word: "Deployed", closing: "db is live." },
    ],
  ];
  for (const [call, running, done] of calls) {
    expect(card(call, { evidence: work("RUNNING") })).toMatchObject({
      phase: "running",
      word: running,
    });
    expect(card(call, { evidence: work("FINISHED") })).toMatchObject({ phase: "done", ...done });
    expect(card(call, { evidence: work("FAILED", "no space left") }).phase).toBe("failed");
    expect(card(call, {}).phase).toBe("uncertain");
  }
  expect(card(calls[0]![0], {})).toEqual({
    phase: "uncertain",
    word: "Unconfirmed",
    closing: "No result yet. Check it in Platform.",
    steps: ["queued"],
  });
});

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | builds.get(appVersionId) ?? context.builds(appVersionId) → context.builds(appVersionId)
it("ZM-HANDEDWAIT: A handed-back call ends as the Mate's later wait answered, also once Zerops no longer lists the process; breaks: a week later the card of a deploy that went live reads Unconfirmed", () => {
  const build = handed(
    "zerops_deploy",
    { targetService: "api" },
    process("api", "stack.build", "av-api"),
  );
  const rollback = handed(
    "zerops_deploy",
    { targetService: "api", appVersionId: "old" },
    process("api", "stack.deploy"),
  );
  for (const deploy of [build, rollback]) {
    expect(card(deploy, { wait: waited("RUNNING") }).phase).toBe("uncertain");
    expect(card(deploy, { wait: waited("FINISHED") }).word).toBe("Deployed");
    expect(card(deploy, { wait: waited("FAILED") }).phase).toBe("failed");
  }
});

// witness: packages/client-runtime/src/zerops/model/builders/bootstrap.ts | if (latest === undefined || latest.call.status === "inProgress") { → if (latest === undefined) {
it("ZM-HANDEDSETUP: A project setup says what its import made once that ended, also where zcp answered the import before its end; breaks: a setup says its services are made while Zerops still makes them", () => {
  const start: ZeropsCall = {
    ...handed("zerops_workflow", { action: "start", workflow: "bootstrap", route: "classic" }),
    id: "start",
    anchorActivityId: "start",
    startedAt: "2026-12-24T02:59:00.000Z",
    resultText: JSON.stringify({
      kind: "session-active",
      sessionId: "s1",
      progress: { total: 1, completed: 0, steps: [{ name: "provision", status: "in_progress" }] },
    }),
  };
  const made = handed("zerops_import", {}, process("db", "stack.create"));
  const note = (status: ProcessStatusWord) =>
    reduceZeropsOperations([start, made], {
      projectId: "project",
      builds: () => "unobservable",
      restarts: (source) => readRestart(NO_RESTARTS, { ...source, status }),
    }).operations.map((operation) => operation.steps[0]?.note);
  expect(note("RUNNING")).toEqual([undefined]);
  expect(note("FINISHED")).toEqual(["db created"]);
});
