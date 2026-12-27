// @effect-diagnostics nodeBuiltinImport:off - reads the cases file beside it, whose bytes are pinned.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";

import { mateRestartIntent, restartWay } from "../data/operations/mateRestart.ts";
import { expect, it } from "vite-plus/test";

import { buildCancelable } from "../data/projections/pipeline.ts";
import { readPipeline } from "./activity/pipelineReadout.ts";
import { processStep } from "./operations/phrases.ts";
import {
  appVersionRunning,
  appVersionStatusOf,
  platformLabel,
  platformTone,
  platformWord,
  processEnded,
  processRunning,
  processStatusOf,
  projectStatusOf,
  serviceRunsCode,
  serviceStands,
  serviceStatusOf,
} from "./platformStatus.ts";
import { serviceVersionOf } from "./serviceVersion.ts";

// The SDK's lists at zerops-go v1.0.29, typed from its enum files, plus a near miss and a new word.
const SDK_SERVICE =
  "NEW CREATING ACTIVE STOPPING STOPPED STARTING RESTARTING RELOADING DELETING DELETED FAILED ACTION_FAILED UPGRADING READY_TO_DEPLOY SERVICE_CREATING SERVICE_ACTIVE SERVICE_STOPPING SERVICE_STOPPED SERVICE_STARTING SERVICE_RESTARTING SERVICE_RELOADING SERVICE_DELETING SERVICE_DELETED SERVICE_FAILED SERVICE_ACTION_FAILED SERVICE_REPAIRING SERVICE_CONTAINER_FAILED SERVICE_MOVING_CONTAINER SERVICE_UPGRADING SERVICE_SCALING SERVICE_REPAIR_FAILED REPAIRING CONTAINER_FAILED MOVING_CONTAINER SCALING REPAIR_FAILED".split(
    " ",
  );

// witness: packages/client-runtime/src/zerops/platformStatus.ts |   "SCALING", →   "SCALED",
it("ZV-STATUSWORDS: Every service status the platform's SDK lists reads as its own word, and a near miss or a word it adds reads unknown with the word kept; breaks: a service the platform is scaling reads unknown, or a misspelt word passes as a known one", () => {
  expect(SDK_SERVICE.map((word) => serviceStatusOf(word))).toEqual(SDK_SERVICE);
  expect([serviceStatusOf("ACTIVATED"), serviceStatusOf("HIBERNATING")]).toEqual([
    { unknown: "ACTIVATED" },
    { unknown: "HIBERNATING" },
  ]);
  expect([projectStatusOf("FAILED"), projectStatusOf("DELETED")]).toEqual([
    "FAILED",
    { unknown: "DELETED" },
  ]);
});

// witness: packages/client-runtime/src/zerops/platformStatus.ts |   REPAIR_FAILED: "failed", →   REPAIR_FAILED: "changing",
it("ZV-STATUSVIEW: A status shows the platform's word without its SERVICE_ prefix, red for each failure word, blue while the platform works on it, green while active, grey at rest and for a word Mate does not know; breaks: a failed repair spins as if the platform were still working on it", () => {
  const view = (word: string) => {
    const status = serviceStatusOf(word);
    return [platformLabel(status), platformTone(status)];
  };
  expect(
    ["SERVICE_REPAIR_FAILED", "UPGRADING", "SERVICE_ACTIVE", "READY_TO_DEPLOY", "HIBERNATING"].map(
      view,
    ),
  ).toEqual([
    ["Repair failed", "failed"],
    ["Upgrading", "busy"],
    ["Active", "ok"],
    ["Ready to deploy", "off"],
    ["HIBERNATING", "off"],
  ]);
});

const RUNS_CASES = NodeFS.readFileSync(
  new URL("./__fixtures__/runs-cases.json", import.meta.url),
  "utf8",
);

// witness: packages/client-runtime/src/zerops/platformStatus.ts |   SCALING: "running", →   SCALING: "changing",
it("ZV-RUNSCASES: Whether a service runs is one table, held to the recorded cases zcp and HQ hold theirs to, the same bytes in each: a scaling service runs, one with no version live never does, and a word or a version nobody read is not known; breaks: a Mate that only scales is told it isn't running while HQ says it runs", () => {
  expect(NodeCrypto.createHash("sha256").update(RUNS_CASES).digest("hex")).toBe(
    "c80b60cf5e7c07412c4853597cbcdf18ef8160dea4854772409389b11d7c11ef",
  );
  const VERSIONS = {
    live: serviceVersionOf({ activeAppVersion: { source: "CLI" } }),
    none: serviceVersionOf({ activeAppVersion: null }),
    "without-code": serviceVersionOf({ activeAppVersion: { source: "NONE" } }),
    unread: serviceVersionOf({}),
  } as const;
  const cases = JSON.parse(RUNS_CASES) as ReadonlyArray<{
    readonly status: string;
    readonly process: string;
    readonly version: "not-needed" | keyof typeof VERSIONS;
    readonly word: string;
  }>;
  // The web reads Zerops' word alone; what a process under way adds is zcp's and HQ's to hold.
  const byWord = cases.filter(({ process }) => process === "none");
  expect(
    byWord.map(({ status, version }) => {
      const word = serviceStatusOf(status);
      return version === "not-needed"
        ? serviceStands(word)
        : serviceRunsCode(word, VERSIONS[version]);
    }),
  ).toEqual(byWord.map(({ word }) => word));
  const told = new Set(byWord.map(({ status }) => status));
  expect(SDK_SERVICE.filter((word) => !told.has(word))).toEqual([]);
  expect(serviceStands(undefined)).toBe("not known");
});

// witness: packages/client-runtime/src/data/operations/mateRestart.ts | status !== undefined && platformTone(status) === "failed" ? "hq" → status !== undefined && platformTone(status) !== "ok" ? "hq"
it("ZV-FAILEDWAY: A Mate's container Zerops says failed, in any of its failed words with or without the SERVICE_ prefix, is brought back by HQ, and one in a word this build does not know is restarted at Zerops like any other; breaks: a container in a new status is sent to HQ's stop-and-start as if it had failed, or a REPAIR_FAILED one is restarted at Zerops, which refuses it", () => {
  expect(
    ["SERVICE_ACTION_FAILED", "REPAIR_FAILED", "ACTIVE", "STOPPED"].map((word) =>
      restartWay(serviceStatusOf(word)),
    ),
  ).toEqual(["hq", "hq", "restart", "restart"]);
  expect([restartWay(serviceStatusOf("HIBERNATING")), restartWay(undefined)]).toEqual([
    "restart",
    "restart",
  ]);
});

// witness: packages/client-runtime/src/data/operations/mateRestart.ts | return restartWay(status) === "hq" → return restartWay(undefined) === "hq"
it("ZV-RESTARTINTENT: Every screen's restart of a Mate submits one intent, HQ's restart under the press's own id for a failed container and Zerops' restart of the service for any other; breaks: the restart offered on an upgrade stuck on a failed container goes to Zerops, which refuses it every time", () => {
  const press = { orgId: "org", projectId: "project", serviceId: "service", id: "press" };
  expect(
    ["REPAIR_FAILED", "ACTIVE"].map((word) =>
      mateRestartIntent({ ...press, status: serviceStatusOf(word) }),
    ),
  ).toEqual([
    { kind: "start-mate-restart", orgId: "org", projectId: "project", id: "press" },
    { kind: "mate-restart", orgId: "org", projectId: "project", serviceId: "service" },
  ]);
});

// witness: packages/client-runtime/src/zerops/operations/phrases.ts | : { state: "queued", tone: STATE_TONE.queued, word: unknownSaying("process", status) }; → : platformStatus(status.unknown);
it("ZV-PROCESSWORDS: Every process status the platform's SDK lists is either running or ended, and a word it adds is neither: its step waits and says unknown with the word kept, and a reason quoting it keeps Zerops' word; breaks: a process in a new status shows as a plain step word, or a reason reads [object Object]", () => {
  const words = [
    "PENDING",
    "RUNNING",
    "ROLLBACKING",
    "CANCELING",
    "FINISHED",
    "FAILED",
    "CANCELED",
  ];
  for (const word of words) {
    const status = processStatusOf(word);
    expect(status).toBe(word);
    expect(processRunning(status) !== processEnded(status)).toBe(true);
  }
  const added = processStatusOf("PAUSED");
  expect(added).toEqual({ unknown: "PAUSED" });
  expect([processRunning(added), processEnded(added)]).toEqual([false, false]);
  expect(processStep(added)).toEqual({
    state: "queued",
    tone: "off",
    word: "unknown · process PAUSED",
  });
  expect(processStep("CANCELED").word).toBe("Cancelled");
  expect(`ended ${platformWord(added)}`).toBe("ended PAUSED");
  expect(platformWord(serviceStatusOf("STOPPED"))).toBe("STOPPED");
});

// witness: packages/client-runtime/src/zerops/activity/pipelineReadout.ts | if (appVersion.status !== undefined && typeof appVersion.status !== "string") { → if (false) {
it("ZV-VERSIONWORDS: Every app-version status the platform's SDK lists reads as its own word; a pipeline runs only on a word that says so and can be cancelled only while uploading, waiting to build or building; a word Zerops adds neither runs nor can be cancelled, and its pipeline reads unknown with the word kept, never Finished; breaks: a version in a new status shows its pipeline Finished, ticks a clock, or offers Cancel build", () => {
  const words = [
    "UPLOADING",
    "WAITING_TO_BUILD",
    "BUILDING",
    "BUILD_FAILED",
    "BUILD_VALIDATION_FAILED",
    "PREPARING_RUNTIME",
    "PREPARING_RUNTIME_FAILED",
    "WAITING_TO_DEPLOY",
    "DEPLOYING",
    "DEPLOY_FAILED",
    "ACTIVE",
    "BACKUP",
    "CANCELLED",
  ];
  for (const word of words) expect(appVersionStatusOf(word)).toBe(word);
  expect(words.filter((word) => appVersionRunning(appVersionStatusOf(word)))).toEqual([
    "UPLOADING",
    "WAITING_TO_BUILD",
    "BUILDING",
    "PREPARING_RUNTIME",
    "WAITING_TO_DEPLOY",
    "DEPLOYING",
  ]);
  expect(words.filter((word) => buildCancelable(appVersionStatusOf(word)))).toEqual([
    "UPLOADING",
    "WAITING_TO_BUILD",
    "BUILDING",
  ]);
  const added = appVersionStatusOf("PAUSED");
  expect([appVersionRunning(added), buildCancelable(added)]).toEqual([false, false]);
  expect(readPipeline({ id: "v1", status: added }, { nowMs: 0 }).status).toEqual({
    tone: "unknown",
    word: "unknown · pipeline PAUSED",
  });
  expect(readPipeline({ id: "v1", status: "ACTIVE" }, { nowMs: 0 }).status.tone).toBe("finished");
});
