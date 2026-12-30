import { expect, it } from "vite-plus/test";
import { foldedPrint } from "./callOutput.logic";
import { deliveryWords } from "./deliveryWords.logic";
import { opensOnto, stepOutput } from "./opens.logic";
import { stepNowWords } from "~/zerops/runSteps/nowWords";
import { stepOf, type WorkStep } from "~/zerops/runSteps/steps";
import { joinedOf } from "./timelineRows/record.logic";
import { ranNone } from "./timelineRows/turns.logic";
import { sentInto } from "./timelineRows/personRows.logic";
import type { RecordItem, RunStatus } from "./timelineRows/row";
import { handDoingWords } from "./handDoing.logic";
import {
  failureStanding,
  nowLineOf,
  nowLineWords,
  recoveredFailures,
  runSilence,
  slotWords,
  workedMeta,
} from "./runCard.logic";
import type { ChatMessage } from "../../types";
import type { Item } from "@t3tools/contracts";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import {
  callItem,
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  personItem,
  workItem,
} from "@t3tools/client-runtime/data/fixtures";
import { deriveTimelineEntries, deriveWorkLogEntries } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

const step = (key: string, state: WorkStep["state"]): RecordItem => ({
  kind: "step",
  key,
  at: "2026-12-09T10:00:00.000Z",
  step: {
    key,
    kind: "tool",
    words: "Describing the Draft",
    phrase: null,
    code: null,
    script: null,
    codeLines: 0,
    state,
    startedAt: "2026-12-09T10:00:00.000Z",
    endedAt: "2026-12-09T10:00:01.000Z",
    entries: [],
    images: [],
  },
});

const status = (live: boolean, face: RunStatus["face"], atWork = false): RunStatus => ({
  live,
  ...(atWork ? { atWork: true as const } : {}),
  face,
  startedAt: "2026-12-09T10:00:00.000Z",
  endedAt: live ? null : "2026-12-09T10:02:00.000Z",
  waitedMs: 0,
  waitingSince: null,
  worked: true,
});

// witness: apps/web/src/components/chat/runCard.logic.ts |   if (standing === "working") →   if (standing === "never")
it("CS36: A failure in a run still at work stands quiet, its mark saying it failed in no red, and turns red only once the run ended with nothing undoing it; breaks: a refusal the Mate is already acting on reads as an alarm on its card while it works", () => {
  const items = [step("refused", "failed"), step("next", "running")];
  expect(recoveredFailures(items, failureStanding(status(true, "working", true)))).toEqual(
    new Set(["refused"]),
  );
  expect(recoveredFailures(items, failureStanding(status(false, "failed")))).toEqual(new Set());
  expect(recoveredFailures(items, failureStanding(status(true, "paused")))).toEqual(new Set());
});

type Attempt = Extract<Item, { kind: "call" }>["state"];
type Job = Extract<Item, { kind: "work" }>["status"];

function recovered(states: readonly Attempt[], job?: Job) {
  const key = { environmentId: "e1", conversationId: "c1" };
  const start = 1_760_000_000_000;
  const live = states.includes("running") || job === "running";
  const run = engineRun(
    "c1",
    1,
    live
      ? { state: "running", end: null, endedAt: null }
      : { endedAt: start + 5000, end: { kind: "crashed", reason: "The agent's process exited." } },
  );
  const calls = states.map((state, index) =>
    callItem(run.id, index + 2, {
      state,
      shows: {
        command: "npm test",
        ...(index === 1 && job !== undefined
          ? { rawOutput: { content: "Command running in background with ID: job-suite" } }
          : {}),
      },
      at: start + 100 + index * 300,
      endedAt:
        state === "running" || state === "unreturned" ? run.endedAt : start + 300 + index * 300,
    }),
  );
  const items = [personItem(run.id, 1, "Run the tests"), ...calls];
  if (job !== undefined) {
    items.push(
      workItem(run.id, 4, {
        work: "job-suite",
        workKind: "shell",
        title: "Run the tests",
        status: job,
        call: calls[1]!.id,
        at: start + 500,
        ...(job === "running" ? {} : { endedAt: start + 5000 }),
      }),
    );
  }
  const records = { runs: [run], items };
  const thread = engineThreadOfRecords(key, records)!;
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread.messages,
      deriveWorkLogEntries(thread.activities),
    ),
    runCards: engineRunCardsOfRecords(key, records),
    isWorking: live,
    provider: job === undefined ? "codex" : "claudeAgent",
    activeTurnStartedAt: live ? (thread.latestTurn?.startedAt ?? null) : null,
    latestTurn: thread.latestTurn,
  });
  const card = rows.find((row) => row.kind === "record")!;
  const steps = card.items.filter((item) => item.kind === "step");
  if (states.includes("running"))
    expect(steps.some(({ step }) => step.noResult === "stale")).toBe(true);
  if (states.includes("unreturned")) expect(steps[1]?.step.noResult).toBe("closed");
  if (job !== undefined)
    expect(steps[1]?.step.background?.state).toBe(job === "completed" ? "done" : job);
  const failed = steps.find(({ step }) => step.state === "failed")!;
  return recoveredFailures(card.items, failureStanding(card.status)).has(failed.key);
}

// witness: apps/web/src/zerops/runSteps/steps.ts | step.entries.every((entry) => entry.toolLifecycleStatus === "completed") → step.entries.every((entry) => entry.toolLifecycleStatus !== "failed")
it("CS-RETRYRESULT: If a run breaks off, a failed command stays red unless a later attempt succeeded", () => {
  expect(recovered(["failed", "unreturned"])).toBe(false);
  expect(recovered(["failed", "running", "failed", "running"])).toBe(false);
  expect(recovered(["failed", "done"])).toBe(true);
  expect(recovered(["done", "failed"])).toBe(false);
  expect(recovered(["failed", "stopped"])).toBe(false);
  expect(recovered(["failed", "declined"])).toBe(false);
  expect(recovered(["failed", "failed"])).toBe(false);
});

// witness: apps/web/src/zerops/runSteps/steps.ts | (step.background === undefined || step.background.state === "done") → step.background?.state !== "failed"
it("CS-RETRYJOB: A background retry clears a failed command only when its job succeeds", () => {
  const attempts = ["failed", "done"] as const;
  expect(recovered(attempts, "lost")).toBe(false);
  expect(recovered(attempts, "running")).toBe(false);
  expect(recovered(attempts, "stopped")).toBe(false);
  expect(recovered(attempts, "failed")).toBe(false);
  expect(recovered(attempts, "completed")).toBe(true);
});

const DEPLOY_FAILED: ZeropsOperation = {
  key: "op:deploy",
  kind: "deploy",
  phase: "failed",
  anchorAt: "2026-12-09T10:00:00.000Z",
  anchorActivityId: "deploy",
  turnId: "run",
  subject: "apidev",
  kicker: "Deploy · apidev",
  voice: "Deploying apidev",
  voiceSource: "mate",
  statusWord: "Failed",
  steps: [],
  links: [],
  callIds: ["deploy"],
  hasResult: true,
};

// witness: apps/web/src/components/chat/runCard.logic.ts |       if (endedWell && item.strip.failures > 0) undone.add(item.key); →       if (false) undone.add(item.key);
it("CS-CHECKQUIET: A browser check or a platform step that did not go through stands quiet once its run ended well, and red only in a run that did not; breaks: a page the Mate looked at again and moved past wears red on a finished run's card", () => {
  const items: ReadonlyArray<RecordItem> = [
    { kind: "operation", key: "deploy", at: DEPLOY_FAILED.anchorAt, operation: DEPLOY_FAILED },
    {
      kind: "strip",
      key: "checks",
      at: "2026-12-09T10:01:00.000Z",
      strip: {
        key: "checks",
        checks: [{ ...DEPLOY_FAILED, key: "op:check", kind: "browser" }],
        views: 1,
        failures: 1,
        unfinished: 0,
        live: false,
      },
    },
  ];
  expect(recoveredFailures(items, failureStanding(status(false, "produced")))).toEqual(
    new Set(["deploy", "checks"]),
  );
  expect(recoveredFailures(items, failureStanding(status(false, "failed")))).toEqual(new Set());
});

// witness: apps/web/src/components/chat/runCard.logic.ts | status.followedUp === true ? "followed up" : "answered" → status.followedUp !== true ? "followed up" : "answered"
it('CS-FOLLOWED-UP: A run whose words went to another Mate says it answered that Mate, or followed up where they went as a later follow-up; breaks: the sender\'s line reads "answered Ugo" for a follow-up, unlike the asker\'s "followed up"', () => {
  const ended = status(false, "idle");
  expect(workedMeta({ ...ended, answerTo: "Ugo" })).toMatch(/^answered Ugo · /u);
  expect(workedMeta({ ...ended, answerTo: "Ugo", followedUp: true })).toMatch(
    /^followed up Ugo · /u,
  );
  expect(workedMeta(ended)).not.toMatch(/Ugo/u);
});

// witness: apps/web/src/components/chat/runCard.logic.ts |   if (status.face === "brokeOff") return `broke off after ${took}`; →   if (status.face === "failed") return `broke off after ${took}`;
it("CS-ENDED-ONCE: A run that is over says on its line how it ended, once: broken off by an error, never stopped, and stopped by whoever pressed Stop, the person reading or a colleague by name; breaks: a run an error ended reads stopped beside its failure, or a run a colleague stopped reads as stopped by you", () => {
  const ended = status(false, "idle");
  const brokeOff = { entryId: null, reason: null, next: null };
  expect(workedMeta({ ...ended, face: "brokeOff", brokeOff })).toBe("broke off after 2m");
  expect(
    workedMeta({ ...ended, face: "brokeOff", brokeOff: { ...brokeOff, beforeStart: true } }),
  ).toBe("didn't start");
  expect(workedMeta({ ...ended, face: "stopped", stoppedBy: "ben" }, "you")).toBe(
    "stopped by you after 2m",
  );
  expect(workedMeta({ ...ended, face: "stopped", stoppedBy: "ben" }, "Ben")).toBe(
    "stopped by Ben after 2m",
  );
  // Somebody who left the organization is nobody else.
  expect(workedMeta({ ...ended, face: "stopped", stoppedBy: "ben" }, null)).toBe(
    "stopped by a colleague after 2m",
  );
  expect(workedMeta({ ...ended, face: "stopped" })).toBe("stopped after 2m");
});

// witness: apps/web/src/components/chat/runCard.logic.ts |   return !status.live && !status.worked && status.wrote !== true; →   return !status.live && !status.worked;
it("CS-SAID-NOTHING: A run over that made no call and wrote nothing says it wrote nothing, and a run that wrote or worked says what its time went to; breaks: a run that answered in words reads as one that wrote nothing", () => {
  const ended = { ...status(false, "idle"), worked: false };
  expect(workedMeta(ended)).toBe("thought 2m and wrote nothing");
  expect(workedMeta({ ...ended, wrote: true })).toBe("wrote 2m");
  expect(workedMeta({ ...ended, worked: true })).toBe("worked 2m");
});

// witness: apps/web/src/zerops/runSteps/steps.ts | described === null && code !== null && declined === null ? commandWords(code, running) : null; → null;
it("CS-COMMANDTITLE: A command its agent described nothing of (Codex, Grok) is titled in words by the program it runs, its code kept behind the title as a described command's is; breaks: the step's title is the raw shell line, globs and paths", () => {
  const command = (raw: string) =>
    stepOf(
      {
        id: raw,
        createdAt: "2026-12-11T18:32:00.000Z",
        label: "Ran command",
        tone: "tool",
        itemType: "command_execution",
        command: raw,
        toolLifecycleStatus: "completed",
      },
      undefined,
      false,
    );
  const said = (raw: string) => {
    const { words, code } = command(raw);
    return { words, code };
  };
  expect(said("sed -n '184,191p' /var/www/appdev/client/index.html")).toEqual({
    words: "Read index.html",
    code: "sed -n '184,191p' /var/www/appdev/client/index.html",
  });
  expect(said("zcp git appdev status --short && zcp git appdev fetch origin").words).toBe(
    "Used git",
  );
  expect(said("rg -n 'Codex e2e' client").words).toBe("Searched the code");
  expect(said("bun test").words).toBe("Ran a command");
});

// witness: apps/web/src/zerops/runSteps/steps.ts | zerops_check_log: [ → zerops_check: [
it("CS-TOOLWORDS: A Zerops tool no card shows is said by what it does, running and done; breaks: the first thing a person reads after their build failed is Used a tool, twice", () => {
  const said = (tool: string) =>
    stepOf(
      {
        id: tool,
        createdAt: "2026-12-25T00:10:52.000Z",
        label: tool,
        tone: "tool",
        itemType: "mcp_tool_call",
        toolLifecycleStatus: "completed",
      },
      undefined,
      false,
    ).words;
  expect(said("zerops_check_log")).toBe("Read what failed");
  expect(
    [
      "zerops_observe",
      "zerops_verify",
      "zerops_process",
      "zerops_lease",
      "zerops_export",
      "zerops_board_list",
      "zerops_org_overview",
      "zerops_org_services",
    ].filter((tool) => said(tool) === "Used a tool"),
  ).toEqual([]);
});

// witness: apps/web/src/zerops/runSteps/steps.ts | ? "Writing a command" → ? null
it("CS-UNWRITTENCOMMAND: A command whose agent is still writing it is said as written, never as run; breaks: minutes of writing a long script read as a command that runs for minutes", () => {
  const opened = {
    id: "bash",
    createdAt: "2026-12-24T21:47:00.000Z",
    label: "Command run",
    tone: "tool",
    itemType: "command_execution",
    toolName: "Bash",
    toolLifecycleStatus: "inProgress",
  } as const;
  expect(stepNowWords(stepOf(opened))).toBe("Writing a command");
  expect(stepNowWords(stepOf({ ...opened, command: "bun test" }))).toBe("Running a command");
});

// witness: apps/web/src/components/chat/timelineRows/personRows.logic.ts |   return live && message.pickupUnreported !== true ? { kind: "waiting" } : { kind: "sent" }; →   return live ? { kind: "waiting" } : { kind: "sent" };
it("CS-SENT-INTO: A message sent into a working run says where it stands from the engine's record alone: queued, none in the card; taken, at the time its agent's model took it; told nothing yet, held by the running step while the turn lives and only sent once it ended, which is all an agent that reports no pickup ever says; breaks: a message behind a 40 s step reads as sent and done, or one an OpenCode turn ended on still reads as waiting", () => {
  expect(sentInto({ queued: true }, true)).toBeNull();
  expect(sentInto({ takenAt: "2026-12-18T20:32:00.000Z" }, true)).toEqual({
    kind: "taken",
    at: "2026-12-18T20:32:00.000Z",
  });
  expect(sentInto({ takenAt: "2026-12-18T20:32:00.000Z" }, false)).toEqual({
    kind: "taken",
    at: "2026-12-18T20:32:00.000Z",
  });
  // An agent with no pickup signal (OpenCode, Codex steering): no takenAt ever.
  expect(sentInto({}, true)).toEqual({ kind: "waiting" });
  expect(sentInto({}, false)).toEqual({ kind: "sent" });
  // An agent that reports taking nothing: no read is promised even while the turn lives.
  expect(sentInto({ pickupUnreported: true }, true)).toEqual({ kind: "sent" });
});

// witness: apps/web/src/components/chat/timelineRows/personRows.logic.ts | if (not !== undefined) → if (not === null)
it("CS-NOT-DELIVERED: A message whose steer did not reach the agent says so with the driver's reason, live or after, and one of unknown arrival says it may not have reached the agent; neither says the agent reads it; breaks: a refused message reads as waiting for the Mate or as sent", () => {
  const refused = sentInto({ notDelivered: { state: "refused", why: "The session ended." } }, true);
  expect(refused).toEqual({ kind: "refused", why: "The session ended." });
  expect(sentInto({ notDelivered: { state: "unknown" } }, false)).toEqual({ kind: "unknown" });
  const words = deliveryWords(refused!, "Ellis", (at) => at);
  expect(words.line).toBe("Not delivered: The session ended.");
  expect(words.why).toContain("Ellis did not get this message.");
  const unknown = deliveryWords({ kind: "unknown" }, "Ellis", (at) => at);
  expect(unknown.line).toBe("May not have reached Ellis");
  for (const said of [words, unknown])
    expect(`${said.line} ${said.why}`).not.toMatch(/reads it|Sent during work/);
});

// witness: apps/web/src/components/chat/timelineRows/record.logic.ts |     item.message.movedBehind !== true →     true
it("CS-JOINED-LINES: A closed card keeps each message the person sent into its run, in order, and leaves out a message the agent moved to its own task and the person's answers to its questions; breaks: the moved task stands twice, in the closed card and as its own turn", () => {
  const message = (id: string, text: string, moved = false) =>
    ({ id, role: "user", text, ...(moved ? { movedBehind: true } : {}) }) as unknown as ChatMessage;
  const person = (key: string, text: string, moved = false): RecordItem => ({
    kind: "person",
    key,
    at: `2026-12-18T20:3${key}:00.000Z`,
    message: message(key, text, moved),
    into: { kind: "sent" },
  });
  const items: RecordItem[] = [
    step("a", "done"),
    person("1", "Also include the uptime."),
    { kind: "person", key: "answer", at: "2026-12-18T20:32:30.000Z", words: "Yes" },
    person("2", "How long will it take?"),
    person(
      "4",
      "And this error?\n\n<terminal_context>\n- Terminal 1 lines 1-1:\n  1 | boom\n</terminal_context>",
    ),
    person("3", "Another thing: write a poem.", true),
  ];
  expect(joinedOf(items).map(({ key }) => key)).toEqual(["1", "2", "4"]);
});

// witness: apps/web/src/components/chat/timelineRows/record.logic.ts |     } else if (asked && item.kind === "note") { →     } else if (false) {
it("CS-JOINED-REPLY: A closed card keeps, after a message the person sent into its run, the Mate's words that answered it, its next words before their next message, and none of its other words; breaks: a question asked while the Mate worked folds away with its answer into the closed work", () => {
  const person = (key: string): RecordItem => ({
    kind: "person",
    key,
    at: "2026-12-18T20:31:00.000Z",
    message: { id: key, role: "user", text: "Why?" } as unknown as ChatMessage,
    into: { kind: "sent" },
  });
  const note = (key: string): RecordItem => ({
    kind: "note",
    key,
    at: "2026-12-18T20:32:00.000Z",
    message: { id: key, role: "assistant", text: "Because." } as unknown as ChatMessage,
  });
  const items: RecordItem[] = [
    note("before"),
    person("asked"),
    step("a", "done"),
    note("reply"),
    note("later"),
    person("first"),
    person("second"),
    note("both"),
  ];
  expect(joinedOf(items).map(({ key }) => key)).toEqual([
    "asked",
    "reply",
    "first",
    "second",
    "both",
  ]);
});

// witness: apps/web/src/components/chat/runCard.logic.ts |   if (status.neverStarted === true) return "didn't start"; →   if (status.neverStarted === false) return "didn't start";
it("CS-NEVER-STARTED: A card none of whose runs started says once that it didn't start, with no worked time; one whose run started says its time; breaks: a notice withdrawn while queued reads stopped after 1s", () => {
  expect(ranNone([{ startedAt: null }, { startedAt: null }])).toBe(true);
  expect(ranNone([{ startedAt: null }, { startedAt: 5 }])).toBe(false);
  expect(ranNone([])).toBe(false);
  const ended = status(false, "stopped");
  expect(workedMeta({ ...ended, neverStarted: true })).toBe("didn't start");
  expect(workedMeta(ended)).toBe("stopped after 2m");
});

// witness: apps/web/src/components/chat/runCard.logic.ts |       return { kind: "waiting", on: now.on, whose: input.asker }; →       return { kind: "waiting", on: now.on };
it("CS-WAITS-WHOSE: A card waiting on its Mate's person says your answer or approval to them, and names them to a colleague who reads along; breaks: a colleague is told a Mate waits for an answer they cannot give", () => {
  const waits = (on: "answer" | "approval", asker?: string) =>
    nowLineOf({
      status: status(true, "working", true),
      now: { kind: "waiting", on },
      answering: false,
      compacting: false,
      speaker: "Ana",
      effort: null,
      asker,
      stopper: null,
      at: (iso) => iso,
    });
  expect(nowLineWords(waits("answer"))).toBe("Waiting for your answer");
  expect(nowLineWords(waits("approval"))).toBe("Waiting for your approval");
  expect(nowLineWords(waits("answer", "Karlos"))).toBe("Waiting for Karlos's answer");
  expect(nowLineWords(waits("approval", "Karlos"))).toBe("Waiting for Karlos's approval");
  expect(slotWords(null, { kind: "waiting", on: "answer" }, "Karlos")).toBe(
    "Waiting for Karlos's answer",
  );
  expect(handDoingWords(waits("approval", "Karlos"))).toBe("waiting for Karlos to allow it");
});

// witness: apps/web/src/components/chat/runCard.logic.ts |   if (on === undefined || on.unresponsiveSince === null) return undefined; →   if (on === undefined) return undefined;
it("CS-SILENT: A live card whose run its engine marks as no longer answering says in its line who said nothing since when, by the agent's product name, the clock not stopped; once the agent spoke again, or the run ended, it says its work again; breaks: a Grok Build turn silent for an hour reads Working with its clock rising, or a run that answers again goes on reading No word", () => {
  const since = Date.parse("2026-12-26T14:02:00.000Z");
  const marked = engineRun("c", 2, {
    state: "running",
    end: null,
    endSource: null,
    endedAt: null,
    unresponsiveSince: since,
    agent: { driver: "grok", switched: false },
  });
  const line = (runs: Parameters<typeof runSilence>[0]) => {
    const silent = runSilence(runs);
    return nowLineWords(
      nowLineOf({
        status: { ...status(true, "working", true), ...(silent === undefined ? {} : { silent }) },
        now: null,
        answering: false,
        compacting: false,
        speaker: "Nova",
        effort: null,
        stopper: null,
        at: (iso) => iso.slice(11, 16),
      }),
    );
  };
  expect({
    marked: line([engineRun("c", 1), marked]),
    noAgent: line([
      engineRun("c", 2, { ...marked, agent: { driver: "unknown", switched: false } }),
    ]),
    spokeAgain: line([{ ...marked, unresponsiveSince: null }]),
    ended: line([{ ...marked, endedAt: since + 60_000 }]),
  }).toEqual({
    marked: "No word from Grok Build since 14:02",
    noAgent: "No word from the agent since 14:02",
    spokeAgain: "Thinking",
    ended: "Thinking",
  });
});

// witness: apps/web/src/components/chat/opens.logic.ts | label !== "zerops_check_log" → label === "zerops_check_log"
it("CS-OPENSONTO: A row opens onto what its call printed wherever the server holds more than its one line, and never onto what a Zerops tool told the Mate, except what failed; breaks: a person presses Opened the Draft and reads JSON, or presses a failed command and learns nothing", () => {
  const opens = (entry: Partial<Parameters<typeof stepOf>[0]>) => {
    const step = stepOf(
      {
        id: "call",
        toolCallId: "call",
        createdAt: "2026-12-27T21:00:00.000Z",
        label: "Command run",
        tone: "tool",
        itemType: "command_execution",
        toolLifecycleStatus: "completed",
        ...entry,
      },
      undefined,
      false,
    );
    return {
      opens: opensOnto({ control: "step", step, codeCut: false, prints: false }),
      holds: stepOutput(step).map(({ callId, lines }) => [callId, lines]),
    };
  };
  expect(opens({ command: "bun test", detail: "1 failing", printedLines: 42 })).toEqual({
    opens: true,
    holds: [["call", 42]],
  });
  expect(opens({ command: "bun test", printedLines: 42 }).opens).toBe(true);
  expect(opens({ command: "true" }).opens).toBe(false);
  const told = { itemType: "mcp_tool_call", detail: '{"change":12}' } as const;
  expect(opens({ ...told, label: "zerops_workflow" }).opens).toBe(false);
  expect(opens({ ...told, label: "zerops_check_log", detail: "Build failed" }).opens).toBe(true);
});

// witness: apps/web/src/components/chat/callOutput.logic.ts | const between = all.length - start.length - close.length; → const between = all.length - start.length;
it("CS-FOLDEDPRINT: A long print stands as its start and its end, and the press between them says how many lines it holds; a short one stands whole; breaks: a person reads a test run's end as all of it, or is told of more lines than there are", () => {
  const lines = Array.from({ length: 200 }, (_, line) => `line ${line + 1}`);
  const folded = foldedPrint({ printed: { text: lines.join("\n") }, data: false }, 80);
  const start = folded?.start.split("\n") ?? [];
  const end = folded?.end.split("\n") ?? [];
  expect([start[0], end.at(-1)]).toEqual(["line 1", "line 200"]);
  expect(folded?.between).toBe(`Show ${200 - start.length - end.length} more lines`);
  expect(
    foldedPrint({ printed: { text: lines.slice(0, 20).join("\n") }, data: false }, 80),
  ).toBeNull();
  // One line that alone runs past: its own start and end stand, and the rest is offered.
  const one = foldedPrint({ printed: { text: "a".repeat(9000) }, data: false }, 80);
  expect(one?.between).toBe("Show all of it");
  expect((one?.start.length ?? 0) + (one?.end.length ?? 0)).toBeLessThan(9000);
});
