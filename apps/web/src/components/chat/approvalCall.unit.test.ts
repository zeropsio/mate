// What a card says of a command its agent has to be allowed, from the ask to how it ended.
import {
  callItem,
  engineRow,
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  personItem,
} from "@t3tools/client-runtime/data/fixtures";
import { derivePendingRequests } from "@t3tools/client-runtime/pending-requests";
import { expect, it } from "vite-plus/test";

import { deriveTimelineEntries, deriveWorkLogEntries } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

const key = { environmentId: "e1", conversationId: "c1" };
const T = 1_760_000_000_000;
const CODE = "touch notes.txt";

/** A run that asked to do one thing: how its ask stands, and the call it was for, if it came. */
const run = (input: {
  readonly requestKind?: string;
  readonly appName?: string;
  readonly answer?: "Approved" | "Declined";
  readonly call?: "done" | "declined";
}) => {
  const waits = input.answer === undefined;
  const atWork = engineRun("c1", 1, {
    queuedAt: T,
    admittedAt: T,
    startedAt: T,
    ...(waits ? { state: "waiting", end: null, endedAt: null } : { endedAt: T + 9000 }),
  } as never);
  const records = {
    runs: [atWork],
    items: [
      personItem(atWork.id, 1, "Make the notes file"),
      ...(input.call === undefined
        ? []
        : [
            callItem(atWork.id, 2, {
              state: input.call,
              shows: { command: `/bin/zsh -lc '${CODE}'` },
            } as never),
          ]),
    ],
    requests: [
      {
        id: `${atWork.id}/q/1`,
        conversationId: "c1",
        runId: atWork.id,
        seq: 3,
        rev: 3,
        at: T + 1000,
        ask: {
          kind: "approval",
          requestKind: input.requestKind ?? "exec_command_approval",
          detail: `/bin/zsh -lc '${CODE}'`,
          ...(input.appName === undefined ? {} : { appName: input.appName }),
        },
        state: waits ? "open" : "answered",
        answerable: waits,
        ...(waits ? {} : { answer: { by: "person", at: T + 2000, summary: input.answer } }),
        principal: "person",
      },
    ],
    row: engineRow("e1", "c1", {
      state: waits
        ? { kind: "waiting", since: T, on: "approval" }
        : { kind: "idle", since: T + 9000 },
      activeRunId: waits ? atWork.id : null,
      latestRun: { id: atWork.id, end: waits ? null : "completed", endedAt: null },
    } as never),
  } as never;
  const thread = engineThreadOfRecords(key, records);
  if (thread === null) throw new Error("no thread");
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread.messages,
      [],
      deriveWorkLogEntries(thread.activities),
    ),
    runCards: engineRunCardsOfRecords(key, records),
    isWorking: waits,
    activeTurnStartedAt: null,
    latestTurn: thread.latestTurn,
    runningTurnId: null,
    nowMs: T + 5000,
  });
  const steps = (items: ReadonlyArray<{ readonly kind: string }>) =>
    items.map((item) => {
      const step = (item as { step?: { words: string; code: string; state: string } }).step;
      return step === undefined ? item.kind : [step.words, step.code, step.state];
    });
  return {
    asks: derivePendingRequests(thread.activities),
    now: rows.flatMap((row) => (row.kind === "record" ? steps(row.slot.live) : [])),
    log: rows.flatMap((row) => (row.kind === "record" ? steps(row.items) : [])),
  };
};

// witness: apps/web/src/components/chat/timelineRows/record.logic.ts | if (entry.kind === "work" && isApprovalLine(entry.entry)) continue; → if (entry.kind === "work" && entry.entry.sourceActivityKind === "approval.resolved") continue;
it('CS-APPROVALROW: A command that has to be allowed is one row of its card from the ask to its end: what it wants to run while it waits, then what it ran, the asking and the answer no rows of their own; breaks: one approved command leaves "Used a tool" twice over "Ran a command"', () => {
  const asked = run({});
  const ran = run({ answer: "Approved", call: "done" });
  expect({ asked: [asked.log, asked.now], ran: [ran.log, ran.now] }).toEqual({
    asked: [[], [["Wants to run a command", CODE, "done"]]],
    ran: [[["Ran a command", CODE, "done"]], []],
  });
});

// witness: apps/web/src/zerops/runSteps/steps.ts | if (entry.toolLifecycleStatus === "declined") return "declined"; → if (entry.toolLifecycleStatus === "declined") return "done";
it('CS-APPROVALDECLINED: A command the person declined says it was wanted and declined, never that it ran; breaks: the card of a refused command reads "Ran a command"', () => {
  expect(run({ answer: "Declined", call: "declined" }).log).toEqual([
    ["Wanted to run a command", CODE, "declined"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | requestKind: requestKindFromRequestType(ask.requestKind) ?? ask.requestKind, → requestKind: ask.requestKind,
it('CS-APPROVALKIND: What an approval asks for is read from its driver\'s own word for it, so the composer asks to change files where the agent wants to change files; breaks: a file change is asked as "Run this command"', () => {
  const kindOf = (requestKind: string) => run({ requestKind }).asks.approvals[0]?.requestKind;
  expect(
    ["apply_patch_approval", "file_read_approval", "exec_command_approval"].map(kindOf),
  ).toEqual(["file-change", "file-read", "command"]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ...(ask.appName === undefined ? {} : { appName: ask.appName }), → ...{},
it("CS-APPROVALAPP: An ask to use an app reaches the composer with the app's name, and an ask kept without one has none; breaks: a person allows an app that nobody named", () => {
  const appOf = (appName?: string) =>
    run({
      requestKind: "mcp_elicitation_approval",
      ...(appName === undefined ? {} : { appName }),
    }).asks.approvals[0];
  expect(appOf("browser")).toMatchObject({ requestKind: "mcp-elicitation", appName: "browser" });
  expect(appOf()).not.toHaveProperty("appName");
});
