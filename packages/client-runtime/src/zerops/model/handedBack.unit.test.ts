import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { DeployBuildRead } from "../activity/deployBuild.ts";
import type { ProcessStatusWord } from "../platformStatus.ts";
import { NO_RESTARTS, readRestart, type RestartEvidence } from "../restart.ts";
import { deriveZeropsThreadModel } from "./deriveThreadModel.ts";
import { operationLineWords } from "../operations/phrases.ts";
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

const waited = (
  status: ProcessStatusWord,
  results?: ReadonlyArray<Record<string, unknown>>,
): ZeropsCall => ({
  ...handed("zerops_process", { action: "wait", processIds: ["p-api"] }),
  id: "wait",
  anchorActivityId: "wait",
  startedAt: "2026-12-24T03:01:00.000Z",
  resultText: JSON.stringify({
    processes: [{ processId: "p-api", actionName: "stack.build", status }],
    settled: status !== "RUNNING",
    message: "All processes settled.",
    results,
  }),
});

interface Read {
  readonly wait?: ZeropsCall;
  readonly build?: DeployBuildRead | ((appVersionId: string) => DeployBuildRead);
  readonly evidence?: Partial<RestartEvidence>;
  readonly turnRuns?: boolean;
}

const operations = (calls: ReadonlyArray<ZeropsCall>, read: Read) =>
  reduceZeropsOperations([...calls, ...(read.wait === undefined ? [] : [read.wait])], {
    projectId: "project",
    builds: (appVersionId) =>
      typeof read.build === "function" ? read.build(appVersionId) : (read.build ?? "unobservable"),
    runningTurnId: read.turnRuns === true ? "turn" : null,
    restarts: (source) => readRestart({ ...NO_RESTARTS, ...read.evidence }, source),
  }).operations.filter((operation) => operation.kind !== "process");

const card = (call: ZeropsCall, read: Read) => {
  const [operation] = operations([call], read);
  return {
    phase: operation?.phase,
    word: operation?.statusWord,
    closing: operation?.closing,
    settledAt: operation?.settledAt,
    steps: operation?.steps.map((step) => step.state),
    links: operation?.links.map((link) => link.label),
    versions: operation?.appVersionIds ?? [operation?.version?.id],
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
    // The page reads the project's history only for a build it can name.
    expect(card(deploy, { build: "unread" })).toMatchObject({
      phase: "running",
      versions: ["av-api"],
    });
    expect(card(deploy, { build: "running" })).toMatchObject({
      phase: "running",
      closing: undefined,
    });
    expect(card(deploy, { build: "finished" })).toMatchObject({ phase: "done", word: "Deployed" });
    expect(card(deploy, { build: "failed" })).toMatchObject({ phase: "failed", word: "Failed" });
  }
});

// witness: packages/client-runtime/src/zerops/model/deployEnd.ts | if (status === "CANCELED") return "cancelled"; → if (status === "STOPPED") return "cancelled";
it("ZM-DEPLOYCANCELLED: A deploy cancelled in Zerops reads as not deployed and says it was cancelled, alone and in a batch; breaks: its card turns from Failed to Deployed, and the person opens an app that never changed", () => {
  const result = {
    status: "CANCELED",
    targetService: "api",
    message: "Build triggered for api.",
  };
  const returned = (toolName: string, input: Record<string, unknown>, document: unknown) => ({
    ...handed(toolName, input),
    resultText: JSON.stringify(document),
  });
  const alone = returned("zerops_deploy", { targetService: "api" }, result);
  const batch = returned(
    "zerops_deploy_batch",
    { targets: [{ targetService: "api" }] },
    { entries: [{ target: { targetService: "api" }, result }] },
  );
  for (const deploy of [alone, batch]) {
    expect(card(deploy, {})).toMatchObject({
      phase: "failed",
      closing: "The deploy was cancelled.",
    });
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
  expect(card(calls[0]![0], {})).toMatchObject({
    phase: "uncertain",
    word: "Unconfirmed",
    closing: "No result yet. Check it in Platform.",
    settledAt: undefined,
    steps: ["queued"],
    links: ["Open in Platform"],
  });
});

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | UNREPORTED_STEP_STATUS[readings[index]?.phase ?? "uncertain"] → UNREPORTED_STEP_STATUS.done
it("ZM-HANDEDIMPORT: An import zcp answered before its end runs until each of its services has ended, and a service whose end nothing says is not called made; breaks: one service fails and the card calls the one Zerops still makes done", () => {
  const made = handed(
    "zerops_import",
    { content: "services:\n  - hostname: db\n  - hostname: cache" },
    process("db", "stack.create"),
    process("cache", "stack.create"),
  );
  const cache = (status?: ProcessStatusWord) => {
    const read = { actionName: "stack.create" };
    return card(made, {
      evidence: {
        processes: {
          "p-db": { ...read, id: "p-db", status: "FAILED" },
          ...(status === undefined ? {} : { "p-cache": { ...read, id: "p-cache", status } }),
        },
        running: status === "RUNNING" ? ["p-cache"] : [],
      },
    });
  };
  expect(cache("RUNNING").phase).toBe("running");
  expect(cache("FINISHED")).toMatchObject({ phase: "failed", steps: ["failed", "done"] });
  expect(cache()).toMatchObject({ phase: "failed", steps: ["failed", "queued"] });
});

// witness: packages/client-runtime/src/zerops/model/builders/deploy.ts | const standing = phaseOfEnd(end); → const standing: string = "running";
it("ZM-HANDEDBATCH: Each service of a batch zcp answered before its end reads as its own build stands, and the batch runs until all of them ended; one whose build zcp named none for stays unconfirmed until the Mate's wait brings the batch's own result; breaks: a service that is live reads failed because another one's build failed", () => {
  const targets = (...services: ReadonlyArray<string>) => ({
    targets: services.map((targetService) => ({ targetService })),
  });
  const both = handed(
    "zerops_deploy_batch",
    targets("api", "web"),
    process("api", "stack.build", "av-api"),
    process("web", "stack.build", "av-web"),
  );
  const reads = (web: DeployBuildRead) =>
    card(both, { build: (appVersionId) => (appVersionId === "av-api" ? "finished" : web) });
  expect(reads("running")).toMatchObject({ phase: "running", steps: ["done", "running"] });
  expect(reads("failed")).toMatchObject({ phase: "failed", steps: ["done", "failed"] });
  expect(reads("finished")).toMatchObject({ phase: "done", steps: ["done", "done"] });
  expect(
    card(both, { build: (appVersionId) => (appVersionId === "av-api" ? "failed" : "running") }),
  ).toMatchObject({ phase: "running", steps: ["failed", "running"] });

  const one = handed(
    "zerops_deploy_batch",
    targets("api", "web"),
    process("api", "stack.build", "av-api"),
  );
  expect(card(one, { build: "finished" })).toMatchObject({
    phase: "uncertain",
    steps: ["done", "queued"],
    links: ["Open in Platform"],
  });
  const result = {
    entries: [
      { target: { targetService: "api" }, result: { targetService: "api", status: "DEPLOYED" } },
      { target: { targetService: "web" }, error: "git: no such commit" },
    ],
    summary: "1 succeeded, 1 failed",
  };
  expect(card(one, { build: "finished", wait: waited("FINISHED", [result]) })).toMatchObject({
    phase: "failed",
    closing: "git: no such commit",
    steps: ["done", "failed"],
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

// witness: packages/client-runtime/src/zerops/model/deriveThreadModel.ts | phase === "running" || (phase === "uncertain" && processIds !== undefined) → phase === "running"
it("ZM-HANDEDFOLLOW: The conversation goes on asking for the processes of a handed-back call whose end it has not read; breaks: after the page is loaded again an import that ended well stays Unconfirmed", () => {
  const { toolName, input, resultText } = handed(
    "zerops_import",
    { content: "services:\n  - hostname: db" },
    process("db", "stack.create"),
  );
  const { followed } = deriveZeropsThreadModel({
    activities: [
      {
        id: "import",
        tone: "tool",
        kind: "tool.completed",
        summary: "Tool call",
        turnId: "turn",
        createdAt: "2026-12-24T03:00:20.000Z",
        payload: {
          toolCallId: "call",
          status: "completed",
          data: { toolName, input, zerops: { toolName, resultText } },
        },
      },
    ] as unknown as ReadonlyArray<OrchestrationThreadActivity>,
  });
  expect(followed).toMatchObject({ phase: "uncertain", processIds: ["p-db"] });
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

/** A stand-up's own report, as the wait brings it. */
const stood = (role: "dev" | "stage", ...states: ReadonlyArray<readonly [string, string]>) => ({
  ...(role === "dev" ? { standUp: "development" } : {}),
  services: states.map(([hostname, status]) => ({ hostname, role, deploy: { status } })),
});

const line = (calls: ReadonlyArray<ZeropsCall>, read: Read) =>
  operations(calls, read).map((operation) => [operation.phase, operationLineWords(operation)]);

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | if (call.toolName === "zerops_standup" && phase === "done") { → if (call.toolName === "zerops_standup" && phase === "failed") {
it("ZM-HANDEDSTANDUP: A stand-up zcp answered before its end is over only by its own report, which the Mate's wait brings, never because the first builds it named ended; breaks: the card says Stood up while the other parts still build or failed", () => {
  const call = handed("zerops_standup", {}, process("api", "stack.build", "av-api"));
  const own = (...states: ReadonlyArray<readonly [string, string]>) =>
    line([call], { wait: waited("FINISHED", [stood("dev", ...states)]), turnRuns: true });

  expect(line([call], { wait: waited("FINISHED"), turnRuns: true })).toEqual([
    ["running", "Standing development up"],
  ]);
  expect(line([call], { wait: waited("FINISHED") })).toEqual([
    ["uncertain", "Standing development up unconfirmed"],
  ]);
  expect(line([call], { wait: waited("FAILED") })).toEqual([
    ["failed", "Standing development up failed"],
  ]);
  expect(own(["api", "deployed"], ["web", "deployed"])).toEqual([["done", "Stood development up"]]);
  expect(own(["api", "deployed"], ["web", "still building"])).toEqual([
    ["done", "Stood development up · web still building"],
  ]);
  expect(own(["api", "deployed"], ["web", "failed"])).toEqual([
    ["failed", "Stood up 1 of 2 · web failed"],
  ]);
});

// witness: packages/client-runtime/src/zerops/model/operations.ts | ? [readHandedBack(standalone.call, context)?.call ?? standalone.call] → ? [standalone.call]
it("ZM-HANDEDSTAGE: The stand-up after a development one zcp answered early is the stage's, and stays it where zcp answers it early too; breaks: the preview's stand-up reads as development standing up again", () => {
  const first = handed("zerops_standup", {}, process("api", "stack.build", "av-api"));
  const stage: ZeropsCall = {
    ...handed("zerops_standup", {}, process("web", "stack.build", "av-web")),
    id: "stage",
    anchorActivityId: "stage",
    startedAt: "2026-12-24T03:02:00.000Z",
  };
  expect(
    line([first, stage], { wait: waited("FINISHED", [stood("dev", ["api", "deployed"])]) }),
  ).toEqual([
    ["done", "Stood development up"],
    ["uncertain", "Standing stage up unconfirmed"],
  ]);
});

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | if (answered.size !== answers.length) return []; → if (answered.size === answers.length) return [];
it("ZM-HANDEDRESULTS: Each call of a wait takes its own result, by the order zcp gives them in, and none is guessed where they do not match; breaks: a failed deploy reads Deployed off the call beside it", () => {
  const deploys = ["api", "web"].map((service, index) => ({
    ...handed(
      "zerops_deploy",
      { targetService: service },
      process(service, "stack.build", `av-${service}`),
    ),
    id: service,
    anchorActivityId: service,
    startedAt: `2026-12-24T03:00:0${index}.000Z`,
  }));
  const both = (ended: Record<string, unknown>) => {
    const wait = {
      ...waited("FINISHED"),
      resultText: JSON.stringify({
        processes: ["p-web", "p-api"].map((processId) => ({
          processId,
          actionName: "stack.build",
          status: "FINISHED",
        })),
        ...ended,
      }),
    };
    return line(deploys, { wait });
  };
  const refused = { code: "DEPLOY_FAILED", error: "web did not start" };
  const live = { targetService: "api", status: "DEPLOYED" };
  const eachItsOwn = [
    ["done", "Deployed api"],
    ["failed", "Deploy to web failed"],
  ];
  expect(both({ results: [refused, live] })).toEqual(eachItsOwn);
  expect(both({ results: [refused, "Deployed."] })).toEqual(eachItsOwn);
  expect(both({ results: [refused], pending: ["p-api"], settled: false })).toEqual(eachItsOwn);
  expect(both({ results: [refused] })).toEqual([
    ["done", "Deployed api"],
    ["done", "Deployed web"],
  ]);
});

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | if (waited.some((id) => !handed.some((ids) => ids.includes(id)))) return []; → if (waited.length < 0) return [];
it("ZM-HANDEDSTRANGER: A wait's one result is not taken by a cancelled deploy when the wait also saw a process of a call that is not loaded; breaks: the cancelled deploy reads Deployed with the other one's version", () => {
  const deploy = handed(
    "zerops_deploy",
    { targetService: "api" },
    process("api", "stack.build", "av-api"),
  );
  const wait = {
    ...waited("CANCELED"),
    resultText: JSON.stringify({
      processes: [
        { processId: "p-api", actionName: "stack.build", status: "CANCELED" },
        { processId: "p-earlier", actionName: "stack.build", status: "FINISHED" },
      ],
      results: [{ targetService: "web", status: "DEPLOYED" }],
    }),
  };
  expect(line([deploy], { wait })).toMatchObject([["failed", expect.any(String)]]);
});

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | document.processes === undefined ? [document] : → document.processes === undefined ? [] :
it("ZM-HANDEDSTATUS: A call zcp answered early ends as a look at its one process answered too; breaks: the Mate saw the deploy fail and its card stays Unconfirmed", () => {
  const deploy = handed(
    "zerops_deploy",
    { targetService: "api" },
    process("api", "stack.build", "av-api"),
  );
  const status = (word: ProcessStatusWord): ZeropsCall => ({
    ...waited(word),
    input: { action: "status", processId: "p-api" },
    resultText: JSON.stringify({ processId: "p-api", actionName: "stack.build", status: word }),
  });
  expect(card(deploy, { wait: status("RUNNING") }).phase).toBe("uncertain");
  expect(card(deploy, { wait: status("FINISHED") }).word).toBe("Deployed");
  expect(card(deploy, { wait: status("FAILED") }).phase).toBe("failed");
});

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | call: { ...(standing ?? unanswered), status: "inProgress" }, → call: { ...unanswered, status: "inProgress" },
it("ZM-HANDEDFILE: An import read from a file names the services it makes while they are made; breaks: its card runs for minutes with no service on it", () => {
  const [operation] = operations(
    [
      handed(
        "zerops_import",
        { filePath: "import.yaml" },
        process("db", "stack.create"),
        process("cache", "stack.create"),
      ),
    ],
    {
      evidence: {
        processes: {
          "p-db": { id: "p-db", actionName: "stack.create", status: "FINISHED" },
          "p-cache": { id: "p-cache", actionName: "stack.create", status: "RUNNING" },
        },
        running: ["p-cache"],
      },
    },
  );
  expect(operation?.phase).toBe("running");
  expect(operation?.steps.map((step) => [step.label, step.state])).toEqual([
    ["db", "done"],
    ["cache", "running"],
  ]);
});

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | if (own !== undefined && GOES_PAST_ITS_PROCESSES.has(call.toolName)) { → if (own !== undefined) {
it("ZM-HANDEDENDS: An import, a restart or a delete zcp answered early ends as its processes did, whatever its own result says beside it; breaks: a cancelled import reads Imported, and a failed restart has no Try again", () => {
  const import_ = handed(
    "zerops_import",
    { content: "services:\n  - hostname: api" },
    process("api", "stack.create"),
  );
  const imported = (status: string, more?: Record<string, unknown>) => ({
    processes: [{ processId: "p-api", actionName: "stack.create", status, service: "api" }],
    ...more,
  });
  for (const status of ["CANCELED", "RUNNING"]) {
    expect(card(import_, { wait: waited("CANCELED", [imported(status)]) })).toMatchObject({
      phase: "failed",
      steps: ["failed"],
    });
  }
  const refused = imported("FINISHED", {
    serviceErrors: [{ service: "db", code: "INVALID", message: "db: unknown type" }],
  });
  const two = { ...import_, input: { content: "services:\n  - hostname: api\n  - hostname: db" } };
  expect(card(two, { wait: waited("FINISHED", [refused]) }).steps).toEqual(["done", "failed"]);

  const restart = handed(
    "zerops_manage",
    { serviceHostname: "api", action: "restart" },
    process("api", "stack.restart"),
  );
  const [failed] = operations([restart], {
    wait: waited("FAILED", [{ code: "PROCESS_FAILED", error: "the start command failed" }]),
  });
  expect([failed?.phase, failed?.restartReading?.phase]).toEqual(["failed", "failed"]);

  const gone = handed("zerops_delete", { serviceHostname: "api" }, process("api", "stack.delete"));
  const timedOut = { process: { id: "p-api", status: "RUNNING" }, timedOut: true };
  expect(card(gone, { wait: waited("FAILED", [timedOut]) }).phase).toBe("failed");
});

// witness: packages/client-runtime/src/zerops/model/handedBack.ts | results.set(key, { result, at: call.settledAt ?? call.startedAt }); → results.set(key, { result, at: call.startedAt });
it("ZM-HANDEDREPORT: A stand-up zcp answered early tells when its own report came, so a build it started after that answer counts as its own; breaks: a stand-up's last build ends and its line goes on building", () => {
  const call = handed("zerops_standup", {}, process("api", "stack.build", "av-api"));
  const [operation] = operations([call], {
    wait: {
      ...waited("FINISHED", [stood("dev", ["api", "deployed"], ["web", "still building"])]),
      settledAt: "2026-12-24T03:09:00.000Z",
    },
  });
  expect(operation).toMatchObject({
    returnedAt: "2026-12-24T03:00:20.000Z",
    reportedAt: "2026-12-24T03:09:00.000Z",
  });
});
