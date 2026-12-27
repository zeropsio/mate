import {
  browserChecks,
  reduceZeropsOperations,
  type ZeropsCallStatus,
} from "@t3tools/client-runtime/zerops/model";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { ROW_SHARED, ROW_WORKING } from "../../kit/states/fixtures";
import { BrowserStrip } from "./BrowserStrip";
import { ChecksBubble } from "./RunOperationBubbles";
import { TimelineRowActivityCtx, TimelineRowCtx } from "./timelineContext";
import { resultRows } from "./runResult.logic";
import { turnRunCards } from "./__fixtures__/runCards";
import {
  checksStrip,
  checksVerdict,
  deriveConversationStructure,
  deriveOutcome,
} from "./conversation.logic";

const url = "https://app.example.com/";
const open = { command: ["open", url], success: true };
const errors = { command: ["errors"], success: true };

function check(id: string, status: ZeropsCallStatus, steps?: (typeof open)[]) {
  return reduceZeropsOperations(
    [
      {
        id,
        turnId: "turn",
        toolName: "zerops_browser",
        input: { url },
        status,
        ...(steps ? { resultText: JSON.stringify({ url, steps }) } : {}),
        truncated: status === "completed" && steps === undefined,
        startedAt: "2026-12-26T10:00:00Z",
        anchorActivityId: id,
        rowIds: new Set([id]),
        agentInternal: false,
      },
    ],
    { projectId: undefined, builds: () => "unobservable" },
  ).operations[0]!;
}

const passed = check("pass", "completed", [open, errors]);
const stopped = check("stop", "stopped");
const failed = check("failure", "failed");
const unfinished = check("cut", "completed", [open]);

// witness: apps/web/src/components/chat/conversation.logic.ts | const verdict = `${passed} ${oneOrMany(passed, "check", "checks")} passed`; → const verdict = `${count - unfinished} ${oneOrMany(count - unfinished, "check", "checks")} passed`;
it("CS-CHECKPASSES: The log counts only browser checks that passed in either order; breaks: stopping a second check or retrying a failed one gives two passes", () => {
  const verdict = (checks: (typeof passed)[]) => checksVerdict(browserChecks(checks));
  expect([
    verdict([passed, stopped]),
    verdict([stopped, passed]),
    verdict([failed, passed]),
    verdict([passed, failed]),
    verdict([unfinished, passed]),
    verdict([passed, unfinished]),
    verdict([failed, passed, unfinished]),
    verdict([failed, unfinished]),
    verdict([failed, { ...passed, subject: url + "status" }]),
    verdict([passed, check("pending", "inProgress")]),
    verdict([stopped, check("refused", "declined"), check("lost", "interrupted")]),
    verdict([passed, check("error", "completed", [{ ...open, success: false }])]),
  ]).toEqual([
    "1 check passed",
    "1 check passed",
    "1 check passed",
    "1 check failed",
    "1 check passed",
    "1 check passed, 1 not finished",
    "1 check passed, 1 not finished",
    "1 check failed",
    "1 check failed",
    null,
    null,
    "1 check failed",
  ]);
});

// witness: packages/client-runtime/src/zerops/model/browserChecks.ts | if (summary === undefined) return "not-known"; → if (summary === undefined) return "passed";
it("CS-CHECKUNKNOWN: A browser check without a readable result leaves an earlier failure open; breaks: a truncated result clears the failure and gets a pass", () => {
  const missing = check("cut-off", "completed");
  const checks = browserChecks([failed, stopped, missing]);
  expect([
    checks.stateOf(stopped),
    checks.stateOf(missing),
    checks.failures,
    checks.passed,
  ]).toEqual(["not-known", "not-known", 1, 0]);
});

const second = check("second", "completed", [open, errors]);

// witness: apps/web/src/components/chat/BrowserStrip.tsx | checks.allPassed ? "all passed" : null, → checks.passed > 0 ? "all passed" : null,
it("CS-CHECKSTRIP: The open strip says all passed only when every take passed; breaks: a stopped check or a retry gets credit for a later success", () => {
  const allPassed = (takes: (typeof passed)[]) =>
    renderToStaticMarkup(
      createElement(BrowserStrip, {
        strip: checksStrip(takes, false),
        threadRef: null,
        environmentId: null,
        onOpenImage: () => undefined,
      }),
    ).includes("all passed");
  expect([
    allPassed([passed, stopped]),
    allPassed([failed, passed]),
    allPassed([passed, second]),
  ]).toEqual([false, false, true]);
});

function outcome(checks: (typeof passed)[]) {
  const timelineEntries = checks.map((operation) => ({
    id: operation.key,
    kind: "operation" as const,
    createdAt: operation.anchorAt,
    operation,
  }));
  const { turns } = deriveConversationStructure({
    timelineEntries,
    runCards: turnRunCards(timelineEntries),
    latestTurn: null,
    runningTurnId: null,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  return deriveOutcome({ turn: turns[0]!, landed: [], stoodBy: [] });
}

const picture = { ...failed, screenshot: { src: "data:image/png;base64,AA==" } };

// witness: apps/web/src/components/chat/conversation.logic.ts | failed: verdict.stateOf(check) === "failed", → failed: check.phase === "failed",
it("CS-CHECKPICTURE: A later pass clears a failed picture in the report and marks the take as retried in the log; breaks: the last failure looks recovered because an earlier check passed", () => {
  const read = (checks: (typeof passed)[]) => {
    const report = outcome(checks);
    const shot = report?.pictures[0];
    const frame = renderToStaticMarkup(
      createElement(
        TimelineRowCtx.Provider,
        { value: ROW_SHARED },
        createElement(
          TimelineRowActivityCtx.Provider,
          { value: ROW_WORKING },
          createElement(ChecksBubble, {
            strip: checksStrip(checks, true),
            slotKeys: checks.map((check) => check.key),
          }),
        ),
      ),
    );
    return [shot?.kind === "check" ? shot.failed : null, frame.includes(", retried")];
  };
  expect([read([picture, passed]), read([passed, picture])]).toEqual([
    [false, true],
    [true, false],
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | if (!allPassed) return `${count} passed`; → if (count === 0) return `${count} passed`;
it("CS-CHECKREPORT: The service report counts actual passes and reserves both for two successes in two attempts; breaks: two passes after a failure read as if every check passed", () => {
  const reported = (checks: (typeof passed)[]) => {
    const report = outcome(checks)!;
    const service = {
      hostname: "app",
      tone: "ok" as const,
      word: "Deployed",
      url,
      at: passed.anchorAt,
      failure: null,
    };
    return resultRows({ ...report, live: [service] })[0]?.checked;
  };
  expect([
    reported([failed, passed, second]),
    reported([passed, second]),
    reported([passed, stopped]),
    reported([passed, second, failed]),
    reported([passed, unfinished]),
    reported([unfinished, passed]),
  ]).toEqual([
    "2 passed",
    "both checks passed",
    "checked ✓",
    undefined,
    "1 passed, 1 not finished",
    "checked ✓",
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | tone: verdict.passed > 0 ? "ok" : "muted", → tone: verdict.count > 0 ? "ok" : "muted",
it("CS-CHECKHOST: A browser report without a service stays neutral until a check passes; breaks: stopping a retry makes a host with one unfinished check look healthy", () => {
  const host = (checks: (typeof passed)[]) => {
    const row = resultRows(outcome(checks)!)[0];
    return [row?.tone, row?.checked];
  };
  expect([host([unfinished, stopped]), host([passed, unfinished])]).toEqual([
    ["muted", "check not finished"],
    ["ok", "1 passed, 1 not finished"],
  ]);
});
