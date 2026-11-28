import { expect, it } from "vite-plus/test";
import { changesLeftIn, handedChangeOfCall, refusedChangeOfCall } from "./model/handedChange.ts";
import type { ZeropsCallStatus, ZeropsTimelineEntry } from "./model/types.ts";

const answer = (pullRequest: unknown, repo = "site") =>
  JSON.stringify({
    service: "apppool-6",
    branch: "home-thanks-line",
    pullRequest,
    pullRequestUrl: `https://hq.example.invalid/changes/app-1/${repo}/7`,
  });

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | const HANDOVER_ACTIONS: ReadonlySet<string> = new Set(["open-change", "describe-change"]); → const HANDOVER_ACTIONS: ReadonlySet<string> = new Set(["open-change", "describe-change", "close-change"]);
it("ZV217: The change a call hands the person is the one zcp's answer to its open-change or describe-change names, by the repository its address names and the number it answers, and none for its close-change, an unfinished or failed call, or another tool's; breaks: a finishing message's Open draft opens a closed change, or another change than the one its turn handed over", () => {
  const call = (
    action: string,
    resultText: string | undefined,
    over: { toolName?: string; completed?: boolean } = {},
  ) =>
    handedChangeOfCall({
      toolName: over.toolName ?? "zerops_workflow",
      input: { action },
      completed: over.completed ?? true,
      resultText,
    });
  const seven = { repository: "site", number: 7 };
  expect(call("open-change", answer(7))).toEqual(seven);
  expect(call("describe-change", answer(7))).toEqual(seven);
  expect(call("open-change", answer(7, "my%20site"))).toEqual({ repository: "my site", number: 7 });
  expect(call("close-change", answer(7))).toBeNull();
  expect(call("open-change", answer(8))).toBeNull();
  expect(call("open-change", answer(7), { completed: false })).toBeNull();
  expect(call("open-change", undefined)).toBeNull();
  expect(call("open-change", "Change #7 is open.")).toBeNull();
  expect(call("open-change", answer(7), { toolName: "zerops_deploy" })).toBeNull();
});

const callEntry = (
  id: string,
  action: string,
  status: ZeropsCallStatus,
  resultText: string | undefined,
): ZeropsTimelineEntry => ({
  kind: "generic-call",
  key: id,
  anchorAt: "2026-11-27T22:31:00.000Z",
  anchorActivityId: id,
  call: {
    id,
    turnId: "turn-1",
    toolName: "zerops_workflow",
    input: { action },
    status,
    ...(resultText === undefined ? {} : { resultText }),
    truncated: false,
    startedAt: "2026-11-27T22:31:00.000Z",
    anchorActivityId: id,
    rowIds: new Set([id]),
    agentInternal: false,
  },
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | completed: entry.call.status === "completed", → completed: entry.call.status !== "completed",
it("ZV219: A conversation's own changes are each one its runs pushed or a finished zcp handover named, though no message links it, and never one a call is still opening or closes; breaks: after Add to your app the conversation draws no row saying the app has the change", () => {
  expect([
    ...changesLeftIn([
      callEntry("a", "open-change", "completed", answer(7)),
      callEntry("b", "open-change", "inProgress", undefined),
      callEntry("c", "close-change", "completed", answer(7, "api")),
    ]),
  ]).toEqual(["site#7"]);
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | return typeof error === "string" && error.trim() !== "" ? error.trim() : null; → return null;
it("ZV224: A change HQ refused to open or describe is said in HQ's own words, and a change that opened, or any other call, says none; breaks: a refused change open stands only inside the Mate's work while its reply never mentions it", () => {
  const refusal =
    'Nothing was opened for "costlocker": this Mate already holds, in "botdev", as many open changes as HQ keeps a Mate there: #37, #39, #40, #41, #42.';
  const call = (fields: Partial<Parameters<typeof refusedChangeOfCall>[0]>) =>
    refusedChangeOfCall({
      toolName: "zerops_workflow",
      input: { action: "open-change", branch: "costlocker" },
      completed: false,
      resultText: JSON.stringify({ code: "PREREQUISITE_MISSING", error: refusal }),
      ...fields,
    });
  expect([
    call({}),
    call({ input: { action: "describe-change" } }),
    call({ completed: true, resultText: answer(72) }),
    call({ input: { action: "close-change" } }),
    call({ toolName: "zerops_deploy" }),
    call({ resultText: "validating arguments: closeMode has type string" }),
  ]).toEqual([refusal, refusal, null, null, null, null]);
});
