import { MATE_OPEN_CHANGES_MAX } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";
import {
  changeRefusalNotice,
  changesLeftIn,
  handedChangeOfCall,
  lastChangeWorkedOn,
  refusedChangeOfCall,
  takenDraftOfCall,
} from "./model/handedChange.ts";
import { collectZeropsCalls } from "./model/calls.ts";
import { reduceZeropsOperations } from "./model/operations.ts";
import { workflowActionWords } from "./operations/phrases.ts";
import type { ZeropsCall, ZeropsCallStatus, ZeropsTimelineEntry } from "./model/types.ts";

const answer = (pullRequest: unknown, path = "app-1/7", branch = "home-thanks-line") =>
  JSON.stringify({
    service: "apppool-6",
    branch,
    pullRequest,
    pullRequestUrl: `https://hq.example.invalid/changes/${path}`,
  });

// witness: packages/shared/src/changeHandover.ts | String(input?.handover).toLowerCase() === "true" → true
it("ZV217: The change a call hands the person is the one zcp's answer to its open-change or its describe-change handover names, by the application its address names and the number it answers, and none for its describe-change working note, its close-change, an unfinished or failed call, or another tool's; breaks: a finishing message's Open the Draft's site opens a closed change, another change than the one its turn handed over, or a working note reads as handed over", () => {
  const call = (
    action: string,
    resultText: string | undefined,
    over: { toolName?: string; completed?: boolean; handover?: boolean } = {},
  ) =>
    handedChangeOfCall({
      toolName: over.toolName ?? "zerops_workflow",
      input: over.handover === false ? { action } : { action, handover: true },
      completed: over.completed ?? true,
      resultText,
    });
  const seven = { number: 7, appId: "app-1" };
  expect(call("open-change", answer(7))).toEqual(seven);
  expect(call("describe-change", answer(7))).toEqual(seven);
  expect(call("describe-change", answer(7), { handover: false })).toBeNull();
  expect(call("open-change", answer(7, "app-1/7/extra"))).toBeNull();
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
it("ZV370: A failed Preview check keeps the source diagnostic so distinct failures can be told apart", () => {
  const diagnostic = "Read Mate state: invalid Preview part";
  const refusal = refusedChangeOfCall({
    toolName: "zerops_workflow",
    input: { action: "describe-change", handover: true },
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
      callEntry("c", "close-change", "completed", answer(8, "app-1/8")),
    ]),
  ]).toEqual([7]);
  expect(
    changesLeftIn(
      [callEntry("a", "open-change", "completed", answer(7))],
      "2026-11-27T22:32:00.000Z",
    ).size,
  ).toBe(0);
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | if (pushed !== undefined) return pushed.number; →
it("ZV-LASTWORKED: The change a conversation worked on last is the one its latest push, handover, commit or edit was for, by zcp's call or by its shell, also one another conversation holds; reading in a copy is no work, and a copy given back tells nothing of an ended turn; breaks: a call opens the version merely held, not the one just worked on", () => {
  const handed = (number: number, minute: number) => ({
    ...callEntry(`${minute}`, "open-change", "completed", answer(number, `app-1/${number}`)),
    anchorAt: `2026-11-27T22:${minute}:00.000Z`,
  });
  const step = (minute: number, over: object) => ({
    createdAt: `2026-11-27T22:${minute}:00.000Z`,
    turnId: "turn-2",
    ...over,
  });
  const last = (over: Partial<Parameters<typeof lastChangeWorkedOn>[0]>) =>
    lastChangeWorkedOn({
      entries: [handed(14, 31)],
      steps: [],
      runningTurnId: null,
      copies: [
        { name: "apppool-1", change: 2, held: false },
        { name: "webpool-2", change: 14, held: true },
      ],
      changes: [
        { number: 14, branch: "page" },
        { number: 2, branch: "weather" },
      ],
      ...over,
    });
  expect(last({ entries: [] })).toBeUndefined();
  expect(last({ entries: [handed(7, 31), handed(9, 32), handed(7, 33)] })).toBe(7);
  // Another conversation's Draft continued here: its branch pushed by the shell.
  const pushed = step(40, {
    command: 'zcp git apppool-1 commit -m "Add; cities" && zcp git apppool-1 push origin weather',
  });
  expect(last({ steps: [pushed] })).toBe(2);
  expect(last({ steps: [pushed], entries: [handed(14, 41)] })).toBe(14);
  expect(last({ steps: [step(40, { command: "git push origin HEAD:weather" })] })).toBe(2);
  // Edited and not pushed yet, while its turn runs and after it.
  const edited = step(40, { changedFiles: ["/var/www/apppool-1/public/index.html"] });
  expect(last({ steps: [edited], runningTurnId: "turn-2" })).toBe(2);
  expect(last({ steps: [edited], runningTurnId: "turn-3" })).toBe(14);
  const own = step(42, { changedFiles: ["/var/www/webpool-2/index.html"] });
  expect(last({ steps: [pushed, own] })).toBe(14);
  const read = step(40, { command: "cd /var/www/apppool-1 && zcp git apppool-1 log weather" });
  expect(last({ steps: [read], runningTurnId: "turn-2" })).toBe(14);
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | if (call.status !== "failed" || !isDraftHandoverCall(call.toolName, call.input)) return undefined; → if (!isDraftHandoverCall(call.toolName, call.input)) return undefined;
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
  expect(call({ input: { action: "describe-change", handover: true } })?.error).toBe(refusal);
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

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | if (call.status !== "failed" || !isDraftHandoverCall(call.toolName, call.input)) return undefined; → if (call.status !== "failed" || !isHandoverCall(call.toolName, call.input)) return undefined;
it("ZV-SETUPNONE: A group-recipe call that leaves no setup change hands nothing over: an answer naming no change, as a choice of what serves only the Mate or tiers main already carries, leaves its turn no change, and zcp refusing the proposal is no Draft's refusal; breaks: a refused setup proposal stands as Draft needs attention, asking the Mate to fix a Draft that does not exist", () => {
  const chose = callEntry(
    "chose",
    "group-recipe",
    "completed",
    JSON.stringify({
      groupRepo: "group",
      committed: false,
      onMain: true,
      mateOnly: { worker: true },
      message:
        "worker serves only this Mate. Main of the recipe repository already carries every tier.",
    }),
  );
  const refused = callEntry(
    "refused",
    "group-recipe",
    "failed",
    JSON.stringify({
      code: "INVALID_PARAMETER",
      error:
        'The service proposal was not made: this Mate\'s change #34 in the recipe repository "group" ("Update cache in the app\'s environments") is open, and this Mate keeps one recipe proposal open at a time.',
      suggestion:
        "Retry once change #34 is merged or closed (https://hq.example.invalid/changes/app-1/34).",
    }),
  );
  const project = reduceZeropsOperations([chose.call, refused.call], {
    projectId: undefined,
    builds: () => "unobservable",
  });
  expect({
    left: [...changesLeftIn([chose, refused])],
    refusals: project.operations.filter(({ changeRefused }) => changeRefused != null).length,
  }).toEqual({ left: [], refusals: 0 });
});

// witness: packages/shared/src/changeHandover.ts | recordOf(data?.input) ?? recordOf(recordOf(data?.item)?.arguments); → recordOf(data?.input);
it("ZV397: A Codex call's tool item arguments are its input, as a Claude call's input is; breaks: a Codex Mate's open past HQ's limit shows no Open limit reached notice", () => {
  const [call] = collectZeropsCalls(
    [
      {
        id: "codex-open",
        tone: "tool",
        kind: "tool.completed",
        summary: "zerops · zerops_workflow",
        payload: {
          itemType: "mcp_tool_call",
          toolCallId: "exec-1",
          status: "failed",
          data: {
            item: {
              type: "mcpToolCall",
              tool: "zerops_workflow",
              server: "zerops",
              status: "failed",
              arguments: { action: "open-change", branch: "server-comment" },
            },
            zerops: {
              toolName: "zerops_workflow",
              resultText: JSON.stringify({
                error: 'Nothing was opened for "server-comment".',
                apiCode: "too_many_open",
                class: "refused",
              }),
            },
          },
        },
        turnId: "turn-1",
        createdAt: "2026-11-30T19:23:25.000Z",
      } as unknown as Parameters<typeof collectZeropsCalls>[0][number],
    ],
    null,
  );
  expect(call?.input).toEqual({ action: "open-change", branch: "server-comment" });
  expect(changeRefusalNotice(refusedChangeOfCall(call!)!).title).toBe("Open limit reached");
});

// witness: packages/client-runtime/src/zerops/model/operations.ts | handoverTakenLater(standalone, handovers) → false
it("ZV246: A later handover settles a draft refusal in the same turn when its service or branch identifies the change, or it had neither and the turn names one change: the act reads as that handover, and the refusal is no row of the work log. Other and ambiguous refusals stay visible; breaks: a hand-over that failed and then went through reads Couldn't hand over the Draft above Handed over the Draft", () => {
  const branch = "home-thanks-line";
  const reason = "No working copy was found.";
  const refused = (id: string, input: Record<string, unknown>, turnId = "turn-1"): ZeropsCall => ({
    ...callEntry(id, "open-change", "failed", JSON.stringify({ error: reason })).call,
    turnId,
    input: { action: "open-change", ...input },
  });
  const first = refused("a", { service: "apppool-7" });
  const second = refused("b", { branch: `refs/heads/${branch}` });
  const unnamed = {
    ...refused("unnamed", {}),
    input: { action: "describe-change", handover: true, description: "Update the homepage" },
  };
  const otherTurn = refused("c", { branch }, "turn-2");
  const address = {
    pullRequest: 7,
    pullRequestUrl: "https://hq.example.invalid/changes/app-1/7",
  };
  const handover = { at: "2026-11-27T22:31:01.000Z" };
  const completed = (
    action: "open-change" | "describe-change",
    fields: object,
    input: Record<string, unknown> = {},
  ): ZeropsCall => ({
    ...callEntry(
      "e",
      action,
      "completed",
      JSON.stringify({
        ...address,
        service: "apppool-8",
        ...(action === "open-change" ? { description: { handover } } : { handover }),
        ...fields,
      }),
    ).call,
    input: {
      action,
      service: "apppool-8",
      ...(action === "describe-change" ? { handover: true } : {}),
      ...input,
    },
    startedAt: "2026-11-27T22:31:01.000Z",
  });
  const opened = completed("open-change", { branch, created: true });
  const described = completed("describe-change", { described: true }, { branch });
  const retried = { ...described, input: unnamed.input };
  const later = { ...refused("f", { branch }), startedAt: "2026-11-27T22:31:02.000Z" };
  const otherRepository = {
    ...callEntry(
      "0",
      "open-change",
      "completed",
      JSON.stringify({
        pullRequest: 7,
        pullRequestUrl: "https://hq.example.invalid/changes/app-2/7",
        service: "api-dev",
        branch,
        created: true,
      }),
    ).call,
    input: { action: "open-change", service: "api-dev" },
  };
  const otherRefusal = refused("d", { service: "api-dev" });
  const conflictingBranch = refused("h", { service: "api-dev", branch });
  const addressedRefusal = refused("g", { service: "apppool-8" });
  const project = (calls: ReadonlyArray<ZeropsCall>) =>
    reduceZeropsOperations(calls, { projectId: undefined, builds: () => "unobservable" });
  // Every failed call the log draws, with its notice's words: a settled one draws nothing.
  const notices = ({ operations }: ReturnType<typeof project>) =>
    operations.map(({ key, changeRefused }) => [key, changeRefused?.error]);

  const outstanding = [
    ["op:a", reason],
    ["op:b", reason],
  ];
  expect(notices(project([first, second]))).toEqual(outstanding);
  expect(notices(project([first, second, { ...opened, resultText: "{}" }]))).toEqual(outstanding);
  // Opened, but HQ took no handover: that settles an open which failed, never a handover.
  const leftWorking = completed("open-change", { branch, description: { described: true } });
  expect(notices(project([first, second, leftWorking]))).toEqual([]);
  expect(notices(project([unnamed, leftWorking]))).toEqual([["op:unnamed", reason]]);
  const openedOnly = { ...first, resultText: JSON.stringify({ ...address, error: reason }) };
  expect(notices(project([openedOnly, leftWorking]))).toEqual([["op:a", reason]]);
  expect(notices(project([openedOnly, leftWorking, described]))).toEqual([]);
  expect(notices(project([unnamed, retried]))).toEqual([]);
  expect(notices(project([unnamed, otherRepository, retried]))).toEqual([["op:unnamed", reason]]);
  expect(notices(project([retried, { ...unnamed, startedAt: later.startedAt }]))).toEqual([
    ["op:unnamed", reason],
  ]);
  for (const handover of [opened, described]) {
    const settled = project([later, handover, first, otherTurn, otherRefusal, second]);
    expect(notices(settled)).toEqual([
      ["op:c", reason],
      ["op:d", reason],
      ["op:f", reason],
    ]);
    expect(
      settled.genericCalls.map((call) =>
        handedChangeOfCall({ ...call, completed: call.status === "completed" }),
      ),
    ).toEqual([{ number: 7, appId: "app-1" }]);
  }
  expect(notices(project([conflictingBranch, opened]))).toEqual([["op:h", reason]]);
  expect(
    notices(project([first, second, completed("describe-change", { described: true })])),
  ).toEqual([["op:b", reason]]);
  expect(
    notices(project([otherRepository, first, otherRefusal, addressedRefusal, second, opened])),
  ).toEqual([
    ["op:b", reason],
    ["op:d", reason],
  ]);
  const earlierPart = {
    ...callEntry(
      "part",
      "open-change",
      "completed",
      JSON.stringify({ ...address, service: "adminpool", branch }),
    ).call,
    turnId: "turn-0",
    startedAt: "2026-11-27T22:30:00.000Z",
  };
  expect(notices(project([earlierPart, refused("i", { service: "adminpool" }), opened]))).toEqual(
    [],
  );
  const earlierOtherLease = {
    ...earlierPart,
    resultText: JSON.stringify({
      ...address,
      pullRequestUrl: "https://hq.example.invalid/changes/app-2/7",
      service: "apppool-7",
      branch,
    }),
  };
  expect(notices(project([earlierOtherLease, first, opened]))).toEqual([["op:a", reason]]);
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
      "Nova couldn't prepare the draft: it had no connection.",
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
      input: { action: "describe-change", handover: true },
      status: "failed",
      resultText: JSON.stringify({ code, ...diagnostic }),
    });
    expect(refusal).toMatchObject(diagnostic);
    const notice = changeRefusalNotice(refusal!, "Nova");
    expect(notice).toEqual({ title: "Draft needs attention", cause, press: "Ask Nova to fix it" });
    expect(JSON.stringify(notice)).not.toContain(diagnostic.error);
  }
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | if (apiCode === OPEN_LIMIT_REASON) { → if (failureClass === OPEN_LIMIT_REASON) {
it("ZV376: A draft refused by HQ's open limit says the Mate's open drafts fill the limit and what frees it, and offers no fix; breaks: the person is told to have the Mate fix a draft nothing is wrong with.", () => {
  // As zcp v9.308.0 answers the open in its HC-OPENLIMIT case.
  const refused = {
    code: "PREREQUISITE_MISSING",
    error:
      'Nothing was opened for "work-6": this Mate already holds, in "appdev", as many open drafts and changes as HQ allows there: draft #1 on "work-1" ("Work 1"), draft #2 on "work-2" ("Work 2"), draft #3 on "work-3" ("Work 3"), draft #4 on "work-4" ("Work 4"), draft #5 on "work-5" ("Work 5").',
    suggestion:
      'An open change must merge or an open draft must be discarded before another can be opened. You can close an abandoned draft of this Mate with zerops_workflow action="close-change" branch="<its branch>". Keep unrelated drafts separate. The branch you pushed is kept.',
    apiCode: "too_many_open",
    class: "refused",
    recovery: { tool: "zerops_workflow", action: "status" },
  };
  const { apiCode: _apiCode, ...olderZcp } = refused;
  const { class: _class, ...noClass } = refused;
  const limit = {
    title: "Open limit reached",
    cause: `Nova has ${String(MATE_OPEN_CHANGES_MAX)} open drafts and changes in this project. Accept, merge or drop one before new work starts.`,
    press: null,
  };
  const attention = {
    title: "Draft needs attention",
    cause: "Nova couldn't get the draft ready for review.",
    press: "Ask Nova to fix it",
  };
  const answers = [
    [refused, limit],
    [olderZcp, attention],
    [{ ...refused, apiCode: "branch_taken" }, attention],
    [noClass, limit],
  ] as const;
  for (const [document, expected] of answers) {
    const refusal = refusedChangeOfCall({
      toolName: "zerops_workflow",
      input: { action: "open-change", branch: "work-6" },
      status: "failed",
      resultText: JSON.stringify(document),
    });
    const notice = changeRefusalNotice(refusal!, "Nova");
    expect(notice).toEqual(expected);
    expect(Object.values(notice).join(" ")).not.toContain("Nothing was opened");
  }
});

// witness: packages/client-runtime/src/zerops/model/operations.ts | : { number: handed.change.number, appId: handed.change.appId }); → : undefined);
it("ZV-REFUSEDDRAFT: A Draft's failed description that names no Draft is about the one its turn handed over on the same service, even where the turn handed over two, so the notice ends when that Draft merges or is dropped; breaks: in a turn of two Drafts, a dropped Draft's Draft needs attention stays in its conversation for good", () => {
  const opened: ZeropsCall = {
    ...callEntry(
      "open",
      "open-change",
      "completed",
      JSON.stringify({
        pullRequest: 40,
        pullRequestUrl: "https://hq.example.invalid/changes/app-1/40",
        service: "apppool-3",
        branch: "guestbook-og",
        created: true,
      }),
    ).call,
    input: { action: "open-change", service: "apppool-3" },
  };
  const failed: ZeropsCall = {
    ...callEntry(
      "describe",
      "describe-change",
      "failed",
      JSON.stringify({ code: "PREREQUISITE_MISSING", error: "Readiness could not be read." }),
    ).call,
    input: { action: "describe-change", handover: true, service: "apppool-3" },
    startedAt: "2026-11-27T22:32:00.000Z",
  };
  const refusals = (calls: ReadonlyArray<ZeropsCall>) =>
    reduceZeropsOperations(calls, {
      projectId: undefined,
      builds: () => "unobservable",
    }).operations.flatMap(({ changeRefused }) => (changeRefused == null ? [] : [changeRefused]));
  const other: ZeropsCall = {
    ...callEntry(
      "other",
      "open-change",
      "completed",
      JSON.stringify({
        pullRequest: 41,
        pullRequestUrl: "https://hq.example.invalid/changes/app-1/41",
        service: "apppool-4",
        branch: "guestbook-hero",
        created: true,
      }),
    ).call,
    input: { action: "open-change", service: "apppool-4" },
  };
  expect(refusals([opened, other, failed]).map(({ work }) => work)).toEqual([
    { number: 40, appId: "app-1" },
  ]);
  expect(refusals([failed]).map(({ work }) => work)).toEqual([undefined]);
});

// witness: packages/client-runtime/src/zerops/model/operations.ts | return { operations: refusalsOnTheirTurnsDraft(operations, genericCalls), genericCalls }; → return { operations, genericCalls };
it("ZV-PUSHEDDRAFT: A refused hand-over that names no Draft, and no hand-over names for it, is about the one Draft its turn left: pushed to, or named by an earlier refusal of the turn; about none where the turn left two; breaks: a Draft zcp opened and refused in words, or a retry of that refusal, stays Draft needs attention after the Draft is dropped", () => {
  const pushTo = (id: string, number: number): ZeropsCall => ({
    id,
    turnId: "turn-1",
    toolName: "zerops_deploy",
    input: { strategy: "git-push", targetService: "appdev" },
    status: "completed",
    resultText: JSON.stringify({
      status: "PUSHED",
      branch: "guestbook-share-image",
      pullRequest: { number },
    }),
    truncated: false,
    startedAt: "2026-12-13T11:46:00.000Z",
    anchorActivityId: id,
    rowIds: new Set([id]),
    agentInternal: false,
  });
  const refusal = (id: string, at: string, named: boolean): ZeropsCall => ({
    ...callEntry(
      id,
      "open-change",
      "failed",
      JSON.stringify({
        code: "PREREQUISITE_MISSING",
        error:
          "Draft #40 was not reported ready: zcp could not check whether it changes how a stage builds.",
        ...(named
          ? { pullRequest: 40, pullRequestUrl: "https://hq.example.invalid/changes/app-1/40" }
          : {}),
      }),
    ).call,
    input: { action: "open-change", service: "appdev" },
    startedAt: at,
  });
  const refused = refusal("open", "2026-12-13T11:46:47.000Z", false);
  const works = (calls: ReadonlyArray<ZeropsCall>) =>
    reduceZeropsOperations(calls, {
      projectId: undefined,
      builds: () => "unobservable",
    }).operations.flatMap(({ changeRefused }) =>
      changeRefused == null ? [] : [changeRefused.work],
    );
  expect(works([pushTo("push", 40), refused])).toEqual([{ number: 40 }]);
  expect(works([refusal("first", "2026-12-13T11:46:35.000Z", true), refused])).toEqual([
    { number: 40, appId: "app-1" },
    { number: 40 },
  ]);
  expect(works([pushTo("push", 40), pushTo("again", 41), refused])).toEqual([undefined]);
  expect(works([refused])).toEqual([undefined]);
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | const number = changeLeftBy(entry, isDraftHandoverCall); → const number = changeLeftBy(entry, isHandoverCall);
it("ZV-SETUPNODRAFT: A Draft's refusal that names no Draft, in a turn whose only change is the setup change its group-recipe proposed, is about no Draft; breaks: the setup change is taken for the refused Draft, so its Draft needs attention ends when the setup change merges, or the setup change's card stands under a Draft refusal", () => {
  const proposed = {
    ...callEntry(
      "proposed",
      "group-recipe",
      "completed",
      JSON.stringify({
        groupRepo: "group",
        branch: "mate/shop/34",
        change: 34,
        changeUrl: "https://hq.example.invalid/changes/app-1/34",
      }),
    ).call,
    input: { action: "group-recipe", service: "cache" },
  };
  const refused = {
    ...callEntry(
      "refused",
      "describe-change",
      "failed",
      JSON.stringify({
        code: "PREREQUISITE_MISSING",
        error:
          "Draft #40 was not reported ready: zcp could not check whether it changes how a stage builds.",
      }),
    ).call,
    input: { action: "describe-change", handover: true },
    startedAt: "2026-11-27T22:31:30.000Z",
  };
  const works = reduceZeropsOperations([proposed, refused], {
    projectId: undefined,
    builds: () => "unobservable",
  }).operations.flatMap(({ changeRefused }) => (changeRefused == null ? [] : [changeRefused.work]));
  expect(works).toEqual([undefined]);
});

// witness: packages/client-runtime/src/zerops/model/handedChange.ts |     call.input?.action === "open-change" ? readRecord(answer.description) : answer; →     answer;
it("ZV-DRAFTTAKEN: a Draft HQ took is told by HQ's acknowledgement in zcp's answer, whatever the answer's words say, on a describe-change and on the description an open-change carries, and one left with the Mate has none; breaks: Draft needs attention stands under the card of a Draft whose second try went through", () => {
  const handover = { heads: { shop: "3f1c2d4e" }, at: "2026-12-26T12:00:00Z" };
  const taken = (input: Record<string, unknown>, more: Record<string, unknown>) =>
    takenDraftOfCall({
      toolName: "zerops_workflow",
      input,
      completed: true,
      resultText: JSON.stringify({ ...JSON.parse(answer(7)), ...more }),
    })?.change ?? null;
  const seven = { number: 7, appId: "app-1" };
  const labels = ["draft: ready, waiting until the person accepts it"];
  const describe = { action: "describe-change", handover: true };
  expect(taken(describe, { described: true, labels, handover })).toEqual(seven);
  expect(taken({ ...describe, handover: "True" }, { described: true, handover })).toEqual(seven);
  expect(taken({ action: "open-change" }, { description: { labels, handover } })).toEqual(seven);
  expect(taken(describe, { described: true, labels })).toBeNull();
  expect(taken({ action: "open-change" }, { description: { described: true } })).toBeNull();
});

// witness: packages/shared/src/changeHandover.ts | return input?.service === RECIPE_REPO || input?.repository === RECIPE_REPO; → return false;
it("ZV-SETUPHANDOVER: An open-change or describe-change aimed at the setup repository hands over no Draft: its refusal is no Draft's and its row names the setup change; breaks: a setup change's needless describe stands as Draft needs attention under its Live card, with a press asking the Mate to fix nothing, and its row says it described a Draft", () => {
  const refused = (input: Record<string, unknown>) =>
    refusedChangeOfCall({
      toolName: "zerops_workflow",
      input,
      status: "failed",
      resultText: JSON.stringify({
        code: "PREREQUISITE_MISSING",
        error: 'The addressed working copy appdev does not hold branch "setup/cache".',
      }),
    });
  const setup = { action: "describe-change", repository: "group", branch: "setup/cache" };
  expect(refused(setup)).toBeUndefined();
  expect(refused({ ...setup, action: "open-change" })).toBeUndefined();
  expect(
    refused({ action: "open-change", service: "group", branch: "setup/cache" }),
  ).toBeUndefined();
  expect(refused({ ...setup, repository: "shop", handover: true })).toMatchObject({
    error: expect.any(String),
  });
  expect(
    refused({ action: "describe-change", service: "shop", branch: "setup/cache", handover: true }),
  ).toMatchObject({
    error: expect.any(String),
  });
  expect(workflowActionWords(setup)?.done).toBe("Checked the setup change");
  expect(workflowActionWords({ ...setup, repository: "shop" })?.done).toBe("Described the Draft");
});
