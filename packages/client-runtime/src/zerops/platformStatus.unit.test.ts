import { restartWay } from "../data/operations/mateRestart.ts";
import { expect, it } from "vite-plus/test";

import { processStep } from "./operations/phrases.ts";
import {
  platformLabel,
  platformTone,
  platformWord,
  processEnded,
  processRunning,
  processStatusOf,
  projectStatusOf,
  serviceStatusOf,
} from "./platformStatus.ts";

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

// witness: packages/client-runtime/src/zerops/platformStatus.ts |   SERVICE_REPAIR_FAILED: "failed", →   SERVICE_REPAIR_FAILED: "busy",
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
