import { expect, it } from "vite-plus/test";

import { type DeployBuildRead, readDeployBuild } from "../activity/deployBuild.ts";
import { operationLineWords } from "../operations/phrases.ts";
import { NO_RESTARTS, type RestartProcess, readRestart } from "../restart.ts";
import { splitBatchDeploy } from "./builders/deploy.ts";
import { reduceZeropsOperations } from "./operations.ts";
import type { ZeropsCall } from "./types.ts";

const returned = (
  toolName: string,
  input: Record<string, unknown>,
  document: unknown,
): ZeropsCall => ({
  id: "call",
  turnId: "turn",
  toolName,
  input,
  status: "completed",
  resultText: JSON.stringify(document),
  truncated: false,
  startedAt: "2026-12-26T23:00:00.000Z",
  settledAt: "2026-12-26T23:15:00.000Z",
  anchorActivityId: "call",
  rowIds: new Set(["call"]),
  agentInternal: false,
});

const deploy = (document: Record<string, unknown>) =>
  returned("zerops_deploy", { targetService: "api" }, { targetService: "api", ...document });

const push = (document: Record<string, unknown>) =>
  returned(
    "zerops_deploy",
    { targetService: "apidev", strategy: "git-push" },
    { status: "PUSHED", branch: "main", message: "Pushed main.", ...document },
  );

const batch = (entries: Record<string, Record<string, unknown>>, summary = "zcp's own count") =>
  returned(
    "zerops_deploy_batch",
    { targets: Object.keys(entries).map((targetService) => ({ targetService })) },
    {
      entries: Object.entries(entries).map(([targetService, entry]) => ({
        target: { targetService },
        ...entry,
      })),
      summary,
    },
  );

const batchResult = (targetService: string, end: Record<string, unknown>) => ({
  result: { targetService, appVersionId: end.version, end: { service: targetService, ...end } },
});

const card = (
  call: ZeropsCall,
  read: {
    readonly build?: DeployBuildRead;
    readonly processes?: ReadonlyArray<RestartProcess>;
  } = {},
) => {
  const [operation] = reduceZeropsOperations([call], {
    projectId: "project",
    builds: () => read.build ?? "unobservable",
    restarts: (source) => {
      const process = read.processes?.find(({ id }) => id === source.id) ?? source;
      return readRestart({ ...NO_RESTARTS, running: [] }, process);
    },
  }).operations;
  return {
    phase: operation?.phase,
    word: operation?.statusWord,
    closing: operation?.closing,
    reason: operation?.explanation?.reason,
    log: operation?.explanation?.logTail,
    steps: operation?.steps.map((step) => step.state),
    target: operation?.target?.hostname,
    version: operation?.version?.id,
    follows: operation?.processIds ?? operation?.appVersionIds,
    line: operation === undefined ? undefined : operationLineWords(operation),
  };
};

const BUILD_FAILED = "Its build failed, so nothing new was deployed.";
const DONE = ["done", "done", "done", "done", "done"];
const FAILED = ["failed", "failed", "failed", "failed", "failed"];

// witness: packages/client-runtime/src/zerops/model/deployEnd.ts | cancelled: { phase: "failed" → cancelled: { phase: "done"
it("ZM-DEPLOYEND: A deploy's card says the end zcp gave it, whatever else its result says; breaks: the person reads that a deploy failed while its build still runs", () => {
  const says = (end: Record<string, unknown>) =>
    card(deploy({ status: "SOMETHING", message: "Started.", end: { service: "api", ...end } }));
  expect(says({ word: "deployed" })).toMatchObject({ phase: "done", word: "Deployed" });
  expect(says({ word: "not-known", refused: true, why: "Zerops did not answer." })).toMatchObject({
    phase: "uncertain",
    word: "Unconfirmed",
    reason: "Zerops did not answer.",
  });
  expect(says({ word: "not-known", why: "no build of it showed" }).reason).toBeUndefined();
  expect(says({ word: "failed-by-change", phase: "build", class: "build" })).toMatchObject({
    phase: "failed",
    word: "Failed",
    reason: BUILD_FAILED,
  });
  expect(says({ word: "failed-by-change", class: "config", why: "No setup." })).toMatchObject({
    phase: "failed",
    reason: "Its deploy settings were rejected, so it never ran.",
  });
  expect(says({ word: "failed-by-zerops", why: "internal" })).toMatchObject({
    phase: "failed",
    reason: "Zerops itself failed, so nothing new was deployed.",
  });
  expect(says({ word: "failed-unclear", why: "It ended.\nMore." })).toMatchObject({
    phase: "failed",
    reason: "It ended.",
  });
  expect(says({ word: "cancelled" })).toMatchObject({
    phase: "failed",
    closing: "The deploy was cancelled.",
  });
});

// witness: packages/client-runtime/src/zerops/model/deployEnd.ts | isWord(sent) ? sent : "not-known" → isWord(sent) ? sent : "deployed"
it("ZM-DEPLOYENDNEW: A word for a deploy's end this build does not know reads as unconfirmed; breaks: a newer zcp's end shows as Deployed over an app that never changed", () => {
  expect(card(deploy({ status: "DEPLOYED", end: { word: "paused" } })).phase).toBe("uncertain");
});

// witness: packages/client-runtime/src/zerops/activity/pipelineState.ts | if (Object.values(pipeline).includes("failed")) return "failed"; →
it("ZM-BUILDENDREAD: A build Zerops failed reads as failed and one somebody cancelled as cancelled; breaks: a build that failed after zcp's wait is told as cancelled, with no word of the failure", () => {
  const read = (status: string, build: Record<string, string>, process = "FAILED") =>
    readDeployBuild(
      {
        processes: [
          {
            id: "p",
            projectId: "project",
            actionName: "stack.build",
            status: process,
            created: "2026-12-26T23:00:00.000Z",
            serviceStackIds: ["s"],
            appVersion: { id: "av", status, build },
          },
        ],
        processHistory: "read",
      } as unknown as Parameters<typeof readDeployBuild>[0],
      "project",
      "av",
    );
  const started = {
    pipelineStart: "2026-12-26T23:00:01.000Z",
    startDate: "2026-12-26T23:00:20.000Z",
  };
  expect(read("BUILD_FAILED", {})).toBe("failed");
  expect(read("BUILD_FAILED", started)).toBe("failed");
  expect(read("PREPARING_RUNTIME_FAILED", started)).toBe("failed");
  expect(read("DEPLOY_FAILED", started)).toBe("failed");
  expect(read("CANCELLED", started)).toBe("cancelled");
  expect(read("BUILDING", started, "CANCELED")).toBe("cancelled");
});

// witness: packages/client-runtime/src/zerops/model/builders/deploy.ts | completed: "not-known", → completed: "running",
it("ZM-BATCHUNREPORTED: A batch with no target reports shows work in progress only while the call runs and leaves every target unconfirmed when it ends, unless zcp refused the batch, which gives each its reason", () => {
  const { resultText: _, settledAt, ...call } = batch({ web: {}, api: {} });
  for (const [status, resultText, phase, state, target] of [
    ["inProgress", undefined, "running", "running", "running"],
    ["stopped", undefined, "stopped", "queued", "uncertain"],
    ["declined", undefined, "declined", "queued", "uncertain"],
    ["interrupted", undefined, "interrupted", "queued", "uncertain"],
    ["completed", undefined, "uncertain", "queued", "uncertain"],
    ["failed", "MCP error -32001", "uncertain", "queued", "uncertain"],
    ["failed", "No such service.", "failed", "failed", "failed"],
  ] as const) {
    const [operation] = reduceZeropsOperations(
      [
        {
          ...call,
          status,
          truncated: status === "completed",
          ...(status === "interrupted" || status === "inProgress" ? {} : { settledAt: settledAt! }),
          ...(resultText === undefined ? {} : { resultText }),
        },
      ],
      { projectId: undefined, builds: () => "unobservable" },
    ).operations;
    expect(operation!.phase).toBe(phase);
    expect(operation!.steps.map((step) => step.state)).toEqual([state, state]);
    const split = splitBatchDeploy(operation!);
    expect(split.map((each) => each.phase)).toEqual([target, target]);
    expect(split.map((each) => each.explanation?.reason)).toEqual(
      target === "failed" ? [resultText, resultText] : [undefined, undefined],
    );
  }
});

// witness: packages/client-runtime/src/zerops/model/builders/deploy.ts | ends.every(({ word }) => word === "cancelled") → ends.some(({ word }) => word === "cancelled")
it("ZM-BATCHCANCELLED: A batch reads as cancelled only where all its deploys were; breaks: its line says both services were cancelled over one that went live", () => {
  const cancelled = { word: "cancelled", version: "av-api" };
  const api = batchResult("api", cancelled);
  expect(card(batch({ api, web: batchResult("web", cancelled) })).word).toBe("Cancelled");
  expect(card(batch({ api, web: batchResult("web", { word: "deployed" }) }))).toMatchObject({
    word: "Failed",
    line: "Deploy to api, web failed",
  });
});

// witness: packages/client-runtime/src/zerops/operations/phrases.ts | const service = operation.target?.hostname ?? subject; → const service = subject;
it("ZM-PUSHBUILT: The line of a push that built names the service it built; breaks: the person reads that the service the push came from was deployed", () => {
  const ends = [{ service: "apistage", word: "deployed", version: "av" }];
  expect(card(push({ ends })).line).toBe("Deployed apistage");
  expect(card(push({})).line).toBe("Pushed apidev");
});

// witness: packages/client-runtime/src/zerops/model/builders/gitPush.ts | runtimeLogs: readStringArray(document.runtimeLogs) → runtimeLogs: []
it("ZM-PUSHSTARTLOG: A push whose build did not start shows the start's own log; breaks: the person reads that it failed and not the line that says why", () => {
  const ends = [{ service: "api", word: "failed-by-change", phase: "init", class: "start" }];
  expect(card(push({ ends, runtimeLogs: ["port taken"] })).log).toEqual(["port taken"]);
});

// witness: packages/client-runtime/src/zerops/model/deployEnd.ts | finished: "deployed", → finished: "not-known",
it("ZM-DEPLOYOUTLASTS: A deploy whose build outlasts zcp's wait reads as its build stands, alone, pushed and in a batch; breaks: the card of a deploy that went live says for good that nobody knows", () => {
  const end = { service: "api", word: "running", version: "av", why: "It still builds." };
  for (const call of [
    deploy({ status: "BUILD_TRIGGERED", appVersionId: "av", end }),
    push({ buildStatus: "BUILDING", ends: [end] }),
    batch({ api: batchResult("api", end) }),
  ]) {
    expect(card(call, { build: "unread" })).toMatchObject({ phase: "running", closing: undefined });
    expect(card(call, { build: "finished" })).toMatchObject({ phase: "done", word: "Deployed" });
    expect(card(call, { build: "failed" })).toMatchObject({ phase: "failed", reason: undefined });
    expect(card(call, { build: "cancelled" })).toMatchObject({
      phase: "failed",
      word: "Cancelled",
      reason: undefined,
    });
    expect(card(call, { build: "unobservable" })).toMatchObject({ phase: "uncertain" });
  }
});

// witness: packages/client-runtime/src/zerops/model/builders/deploy.ts | : `${ends.length} deployed` → : batch?.summary
it("ZM-BATCHCOUNT: A batch whose builds all went up counts them all as deployed, also those zcp left running; breaks: a card with every service live says one of them still builds", () => {
  const call = batch(
    {
      api: batchResult("api", { word: "deployed", version: "av-api" }),
      web: batchResult("web", { word: "running", version: "av-web" }),
    },
    "1 deployed, 1 still building",
  );
  expect(card(call, { build: "finished" })).toMatchObject({ phase: "done", closing: "2 deployed" });
});

// witness: packages/client-runtime/src/zerops/model/deployEnd.ts | LEADS[one.word] - LEADS[other.word] → 0
it("ZM-DEPLOYLEADS: Of the builds one push started, one that runs speaks for its card, then one that failed; breaks: a push whose build failed reads as unconfirmed", () => {
  const failed = { service: "api", word: "failed-by-change", phase: "build", class: "build" };
  const unseen = { service: "web", word: "not-known" };
  const runs = { service: "web", word: "running", version: "av-web" };
  for (const ends of [
    [failed, unseen],
    [unseen, failed],
  ]) {
    expect(card(push({ ends }))).toMatchObject({
      phase: "failed",
      target: "api",
      reason: BUILD_FAILED,
    });
  }
  expect(card(push({ ends: [runs, failed] }), { build: "failed" }).reason).toBe(BUILD_FAILED);
  expect(card(push({ ends: [failed, runs] }), { build: "running" })).toMatchObject({
    phase: "running",
    word: "Build triggered",
    target: "web",
    version: "av-web",
  });
});

// witness: packages/client-runtime/src/zerops/model/deployEnd.ts | end.process !== undefined → end.process === ""
it("ZM-DEPLOYAGAIN: An older version put up again reads as the process that puts it up stands; breaks: its card says Deployed at once, by the build the version had last week", () => {
  const call = deploy({
    appVersionId: "av",
    end: { service: "api", word: "running", version: "av", process: "p" },
  });
  const process = (status: RestartProcess["status"]) => ({
    build: "finished" as const,
    processes: [{ id: "p", actionName: "stack.deploy", status }],
  });
  expect(card(call, process("RUNNING"))).toMatchObject({ phase: "uncertain", follows: ["p"] });
  expect(card(call, process("FINISHED")).phase).toBe("done");
  expect(card(call, process("FAILED")).phase).toBe("failed");
  expect(card(call, process("CANCELED")).word).toBe("Cancelled");
});

// witness: packages/client-runtime/src/zerops/model/deployEnd.ts | if (status === "DEPLOYED" || → if (status === "LIVE" ||
it("ZM-DEPLOYOLD: The card of a deploy from before zcp gave its end reads as it did; breaks: an old conversation's cards turn to Unconfirmed", () => {
  const old = {
    targetServiceId: "s",
    message: "zcp's message.\nIts second line.",
    buildLogs: ["build line"],
    runtimeLogs: ["start line"],
  };
  const classified = (category: string, signal: string) => ({
    failureClassification: { category, likelyCause: "for the agent", signals: [signal] },
  });
  expect(card(deploy({ ...old, status: "BACKUP" })).phase).toBe("done");
  expect(card(deploy({ ...old, status: "DEPLOYED" }))).toMatchObject({
    phase: "done",
    word: "Deployed",
    closing: "api is live.",
    reason: undefined,
    steps: DONE,
  });
  const gaveUp = deploy({ ...old, status: "BUILD_TRIGGERED", timedOut: true, appVersionId: "av" });
  expect(card(gaveUp, { build: "running" })).toMatchObject({
    phase: "running",
    word: "Build triggered",
    reason: "zcp's message.",
  });
  expect(card(gaveUp, { build: "finished" })).toMatchObject({ phase: "done", reason: undefined });
  expect(card(deploy({ ...old, status: "BUILD_TRIGGERED" }))).toMatchObject({
    phase: "uncertain",
  });
  expect(card(deploy({ ...old, status: "PUSH_FAILED", failedPhase: "push" }))).toMatchObject({
    phase: "failed",
    closing: "zcp's message.",
    steps: FAILED,
  });
  expect(
    card(
      deploy({
        ...old,
        status: "BUILD_FAILED",
        failedPhase: "build",
        ...classified("build", "phase:build"),
      }),
    ),
  ).toMatchObject({
    phase: "failed",
    closing: "zcp's message.",
    reason: BUILD_FAILED,
    log: ["build line"],
    steps: ["done", "failed", "queued", "queued", "queued"],
  });
  expect(
    card(
      deploy({
        ...old,
        status: "PREPARING_RUNTIME_FAILED",
        failedPhase: "prepare",
        ...classified("start", "phase:prepare"),
      }),
    ).reason,
  ).toBe("Preparing its runtime failed, so the new version didn't go live.");
  expect(
    card(
      deploy({
        ...old,
        status: "DEPLOY_FAILED",
        failedPhase: "init",
        ...classified("start", "phase:init"),
      }),
    ),
  ).toMatchObject({
    reason: "Its start-up command failed, so the new version didn't go live.",
    log: ["start line"],
  });
  expect(card(deploy({ ...old, status: "CANCELED" }))).toMatchObject({
    phase: "failed",
    closing: "The deploy was cancelled.",
  });
});

// witness: packages/client-runtime/src/zerops/model/deployEnd.ts | document.status === "DELIVERED" ? "DEPLOYED" → document.status === "DELIVERED" ? "WAITING"
it("ZM-PUSHOLD: The card of a push from before zcp gave its builds' ends reads as it did; breaks: an old push that went live turns to Unconfirmed", () => {
  const built = { buildTarget: "apistage" };
  expect(
    card(push({ ...built, status: "DELIVERED", buildStatus: "ACTIVE", verifyTarget: "apistage" })),
  ).toMatchObject({
    phase: "done",
    word: "Deployed",
    closing: "apistage is live.",
    target: "apistage",
    steps: DONE,
  });
  expect(card(push({ ...built, buildStatus: "NOT_OBSERVED" }))).toMatchObject({
    phase: "uncertain",
    steps: ["done"],
    target: "apistage",
  });
  expect(
    card(
      push({
        ...built,
        buildStatus: "BUILD_FAILED",
        failureClassification: { category: "build" },
        buildLogs: ["build line"],
      }),
    ),
  ).toMatchObject({ phase: "failed", closing: BUILD_FAILED, log: ["build line"] });
  expect(card(push({}))).toMatchObject({ phase: "done", word: "Pushed", target: "apidev" });
  expect(card(push({ status: "NOTHING_TO_PUSH" }))).toMatchObject({ word: "Up to date" });
  expect(card(push({ status: "GIT_TOKEN_MISSING", message: "No token.\nSet it." }))).toMatchObject({
    phase: "failed",
    closing: "No token.",
  });
});

// witness: packages/client-runtime/src/zerops/model/deployEnd.ts | why: readString(entry.error) → why: undefined
it("ZM-NOTSENT: A service of a batch whose deploy never began says zcp's reason in its own row; breaks: the card says Failed and not which service or why", () => {
  const call = batch({
    api: { result: { targetService: "api", status: "DEPLOYED" } },
    web: { error: "No such service.\nRun discover." },
  });
  expect(card(call)).toMatchObject({
    phase: "failed",
    reason: "No such service.",
    steps: ["done", "failed"],
  });
});
