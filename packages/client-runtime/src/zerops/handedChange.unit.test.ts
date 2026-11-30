import { expect, it } from "vite-plus/test";
import {
  changeRefusalNotice,
  changesLeftIn,
  handedChangeOfCall,
  refusedChangeOfCall,
} from "./model/handedChange.ts";
import { reduceZeropsOperations } from "./model/operations.ts";
import type { ZeropsCall, ZeropsCallStatus, ZeropsTimelineEntry } from "./model/types.ts";

const answer = (pullRequest: unknown, repo = "site", branch = "home-thanks-line") =>
  JSON.stringify({
    service: "apppool-6",
    branch,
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
  expect(call("open-change", "Draft #7 is open.")).toBeNull();
  expect(call("open-change", answer(7), { toolName: "zerops_deploy" })).toBeNull();
});

const callEntry = (
  id: string,
  action: string,
  status: ZeropsCallStatus,
  resultText: string | undefined,
): Extract<ZeropsTimelineEntry, { kind: "generic-call" }> => ({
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

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | error: readString(answer?.diagnostic)?.trim() || error, → error,
it("ZV370: A failed Preview check keeps the source error for the Mate's draft repair", () => {
  const diagnostic = "Read Mate state: invalid Preview part";
  const refusal = refusedChangeOfCall({
    toolName: "zerops_workflow",
    input: { action: "describe-change" },
    status: "failed",
    resultText: JSON.stringify({
      code: "PREREQUISITE_MISSING",
      class: "refused",
      error: "Your Mate couldn't check this draft's Preview.",
      diagnostic,
    }),
  });
  expect(refusal?.error).toEqual(diagnostic);
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | completed: entry.call.status === "completed", → completed: entry.call.status !== "completed",
it("ZV219: A conversation's own changes are each one its runs pushed or a finished zcp handover named, though no message links it, and never one a call is still opening or closes; breaks: the conversation leaves out a change named by a finished handover", () => {
  expect([
    ...changesLeftIn([
      callEntry("a", "open-change", "completed", answer(7)),
      callEntry("b", "open-change", "inProgress", undefined),
      callEntry("c", "close-change", "completed", answer(7, "api")),
    ]),
  ]).toEqual(["site#7"]);
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | if (call.status !== "failed" || !isHandoverCall(call)) return undefined; → if (!isHandoverCall(call)) return undefined;
it("ZV226: Only a failed open-change or describe-change with an error has a refusal to show; breaks: a completed handover or a different tool call shows a change refusal", () => {
  const refusal = "This Mate already holds as many open changes as HQ keeps here.";
  const call = (fields: Partial<Parameters<typeof refusedChangeOfCall>[0]>) =>
    refusedChangeOfCall({
      toolName: "zerops_workflow",
      input: { action: "open-change", branch: "checkout" },
      status: "failed",
      resultText: JSON.stringify({ code: "PREREQUISITE_MISSING", error: refusal }),
      ...fields,
    });
  expect(call({})?.error).toBe(refusal);
  expect(call({ input: { action: "describe-change" } })?.error).toBe(refusal);
  expect(call({ status: "completed", resultText: answer(7) })).toBeUndefined();
  expect(call({ status: "completed" })).toBeUndefined();
  expect(call({ status: "inProgress" })).toBeUndefined();
  expect(call({ input: { action: "close-change" } })).toBeUndefined();
  expect(call({ toolName: "zerops_deploy" })).toBeUndefined();
  expect(call({ resultText: "validating arguments: number must be an integer" })?.error).toBe(
    "validating arguments: number must be an integer",
  );
  expect(call({ resultText: '{"suggestion":"Describe the draft again."}' })).toBeNull();
  expect(call({ resultText: undefined })).toBeNull();
});

// witness: packages/client-runtime/src/zerops/model/operations.ts | if (opened !== undefined && compareAnchors(anchorOf(call), anchorOf(opened)) < 0) → if (opened !== undefined && compareAnchors(anchorOf(call), anchorOf(opened)) > 0)
it("ZV246: A successful draft open settles earlier open refusals for that branch and target in its turn; breaks: a ready draft is shown as failed", () => {
  const branch = "home-thanks-line";
  const reason = "This Mate already holds as many open changes as HQ keeps here.";
  const refused = (id: string, input: Record<string, unknown>, turnId = "turn-1"): ZeropsCall => ({
    ...callEntry(id, "open-change", "failed", JSON.stringify({ error: reason })).call,
    turnId,
    input: { action: "open-change", branch, ...input },
  });
  const first = refused("a", {});
  const unrelated = [
    refused("b", { branch: "another-branch" }),
    refused("c", { service: "api" }),
    refused("d", {}, "turn-2"),
  ];
  const retry = {
    ...callEntry("e", "open-change", "completed", answer(7)).call,
    input: { action: "open-change", branch: `refs/heads/${branch}` },
    startedAt: "2026-11-27T22:31:01.000Z",
  };
  const later = { ...refused("f", {}), startedAt: "2026-11-27T22:31:02.000Z" };
  const project = (calls: ReadonlyArray<ZeropsCall>) =>
    reduceZeropsOperations(calls, { projectId: undefined, builds: () => "unobservable" });
  const notices = ({ operations }: ReturnType<typeof project>) =>
    operations.flatMap(({ key, changeRefused }) =>
      changeRefused == null ? [] : [[key, changeRefused.error]],
    );

  expect(notices(project([first]))).toEqual([["op:a", reason]]);
  expect(
    notices(project([first, { ...retry, resultText: answer(7, "site", "another-branch") }])),
  ).toEqual([["op:a", reason]]);
  const settled = project([first, retry]);
  expect(notices(settled)).toEqual([]);
  expect(
    settled.genericCalls.map((call) =>
      handedChangeOfCall({ ...call, completed: call.status === "completed" }),
    ),
  ).toEqual([{ repository: "site", number: 7 }]);
  expect(notices(project([first, ...unrelated, retry, later]))).toEqual(
    ["b", "c", "d", "f"].map((id) => [`op:${id}`, reason]),
  );
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | : failureClass === "unreachable" → : failureClass === "offline"
it("ZV360: A failed change handover explains its failure class and offers a fix draft to its Mate; breaks: the handover notice shows agent diagnostics or offers no fix", () => {
  const answers = [
    [
      {
        code: "API_ERROR",
        class: "refused",
        apiCode: "change_open_limit",
        error: "The Mate holds too many changes.",
        suggestion: "Find an open change for this branch.",
      },
      "Nova couldn't get the draft ready for review.",
    ],
    [
      {
        code: "PREREQUISITE_MISSING",
        class: "refused",
        error: "The Mate's state has no Preview build facts for this repository.",
      },
      "Nova couldn't get the draft ready for review.",
    ],
    [
      { code: "API_ERROR", class: "unreachable", error: "HQ request timed out." },
      "Nova couldn't reach HQ to prepare the draft.",
    ],
    [
      { code: "INTERNAL_ERROR", class: "failed", error: "Could not read the draft head." },
      "Nova couldn't prepare the draft.",
    ],
    [
      { code: "INTERNAL_ERROR", error: "Git exited with status 128." },
      "Nova couldn't prepare the draft.",
    ],
  ] as const;
  for (const [{ code, ...diagnostic }, cause] of answers) {
    const refusal = refusedChangeOfCall({
      toolName: "zerops_workflow",
      input: { action: "describe-change" },
      status: "failed",
      resultText: JSON.stringify({ code, ...diagnostic }),
    });
    expect(refusal).toMatchObject(diagnostic);
    const notice = changeRefusalNotice(refusal!, "Nova");
    expect(notice).toEqual({ title: "Draft needs attention", cause, press: "Ask Nova to fix it" });
    expect(JSON.stringify(notice)).not.toContain(diagnostic.error);
  }
});
