import { expect, it } from "vite-plus/test";
import { backgroundJobOf, trackCommands, type BackgroundJob } from "~/zerops/runSteps/steps";
import { EventId, TurnId, type OrchestrationThreadActivity } from "@t3tools/contracts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ROW_SHARED } from "../../kit/states/fixtures";
import {
  deriveWorkLogEntries,
  workEntryDisplayIndicatesToolFailure,
  type WorkLogEntry,
} from "../../session-logic";
import { TaskBubble } from "./RunHelperBubbles";
import { TimelineRowCtx } from "./timelineContext";
import { foldBackgroundTasks } from "./conversationDock.logic";
import { backgroundBand } from "./workingBands.logic";
import {
  backgroundLineOf,
  backgroundRowItems,
  jobListOf,
  jobsListStands,
} from "./backgroundLine.logic";

const endedTask = (
  status: "lost" | "stopped" | "failed" | "completed",
  detail?: string,
): OrchestrationThreadActivity => ({
  id: EventId.make("task"),
  tone: status === "failed" ? "error" : "info",
  kind: "task.completed",
  summary: "Wait for the preview",
  turnId: TurnId.make("preview"),
  payload: {
    taskId: "b-check",
    taskType: "local_bash",
    title: "Wait for the preview",
    ...(detail === undefined ? {} : { detail }),
    status,
  },
  createdAt: "2026-12-09T10:00:00.000Z",
});

const taskItems = (entries: WorkLogEntry[]) =>
  backgroundRowItems({ key: "row", entries, failed: 0, helpers: false, title: null });

// witness: packages/client-runtime/src/work-log/activityNormalization.ts | if (status === "lost") return end("lost"); → if (status === "lost") return end("stopped");
it("CS-JOB-LOST: The command and its background line agree when a job loses its session; breaks: the line says someone stopped the job", () => {
  const command = sent("check", "2026-12-09T09:59:00.000Z");
  for (const [status, state] of [
    ["lost", "lost"],
    ["stopped", "stopped"],
    ["failed", "failed"],
    ["completed", "done"],
  ] as const) {
    const entries = deriveWorkLogEntries([endedTask(status)]);
    expect(jobState([command, ...entries])).toEqual([state]);
    expect(jobState([...entries, command])).toEqual([state]);
    expect(backgroundLineOf(taskItems(entries), false).mark).toBe(state);
  }
});

// witness: apps/web/src/components/chat/RunHelperBubbles.tsx | backgroundItemWord(item) → item.state === "lost" ? "stopped" : backgroundItemWord(item)
it("CS-JOB-RECORD: If an imported shell never reported back, its run record says so; breaks: the record claims a stop that nobody requested", () => {
  const entry = deriveWorkLogEntries([endedTask("lost")])[0]!;
  const record = renderToStaticMarkup(
    createElement(
      TimelineRowCtx.Provider,
      { value: ROW_SHARED },
      createElement(TaskBubble, { entry }),
    ),
  );
  expect(record).toContain("report back");
});

// witness: apps/web/src/components/chat/workingBands.logic.ts | "failed", "stopped", "lost" → "failed", "stopped"
it("CS-JOB-BAND: The working bar counts a job that never reported separately from a stopped job; breaks: a session loss reads as a stop beside the next job", () => {
  const end = endedTask("lost");
  const start = {
    ...end,
    id: EventId.make("start"),
    kind: "task.started",
    payload: { taskId: "b-check", taskType: "local_bash" },
    createdAt: "2026-12-09T09:59:00.000Z",
  };
  const next = {
    ...start,
    id: EventId.make("next"),
    payload: { taskId: "next", taskType: "local_bash" },
  };
  for (const events of [
    [start, end],
    [end, start],
  ]) {
    const tasks = foldBackgroundTasks(events);
    const band = { tasks, running: 0, done: 0, failed: 0 };
    expect(backgroundBand(band).label).toContain("didn't report back");
    const together = foldBackgroundTasks([...events, next]);
    expect(backgroundBand({ ...band, tasks: together, running: 1 }).others).toBe(
      "1 other didn't report back",
    );
  }
});

// witness: packages/client-runtime/src/work-log/activityNormalization.ts | \bexit code 124\W*$/su.test( → \bexit code 125\W*$/su.test(
it("CS-JOB-TIME-LIMIT: A background job that ran out of the time limit the Mate gave it stopped, in no red; any other failing exit still failed; breaks: a person reads a red failure where the Mate only stopped waiting", () => {
  const line = (said: string) => {
    const end = endedTask("failed", `Background command "Wait for the preview" ${said}`);
    const entries = deriveWorkLogEntries([end]);
    const result = backgroundLineOf(taskItems(entries), false);
    expect(workEntryDisplayIndicatesToolFailure(entries[0]!)).toBe(result.failed);
    const command = sent("check", "2026-12-09T09:59:00.000Z");
    expect(jobState([command, ...entries])).toEqual([result.mark]);
    expect(foldBackgroundTasks([end])[0]?.state).toBe(result.mark);
    return result;
  };
  expect(line("failed with exit code 124")).toMatchObject({
    words: "Background job stopped",
    detail: "Wait for the preview · Time limit reached",
    failed: false,
  });
  expect(line("failed with exit code 1")).toMatchObject({
    words: "Background job failed",
    failed: true,
  });
});

const job = (key: string, state: BackgroundJob["state"]): BackgroundJob => ({
  key,
  title: key,
  state,
  startedAt: "2026-12-09T10:00:00.000Z",
  endedAt: state === "running" ? null : "2026-12-09T10:02:00.000Z",
  report: null,
});

// witness: apps/web/src/components/chat/backgroundLine.logic.ts |     (row.jobs?.some((job) => job.state === "running") ?? false) || →     (row.jobs?.some((job) => job.state === "failed") ?? false) ||
it("CS35: A turn's background jobs stand as a list on its card folded to its line while one of them runs or a failure of theirs stands, and never on its card opened, whose commands say them; breaks: a job running after the turn is said nowhere once its card folds, or twice once it is opened", () => {
  const running = { jobs: [job("checks", "running"), job("home", "done")], failed: 0 };
  const ended = { jobs: [job("checks", "done"), job("home", "done")], failed: 0 };
  const failed = { jobs: [job("checks", "done"), job("image", "failed")], failed: 1 };
  expect(jobsListStands(running, "folded")).toBe(true);
  expect(jobsListStands(running, "open")).toBe(false);
  expect(jobsListStands(ended, "folded")).toBe(false);
  expect(jobsListStands(failed, "folded")).toBe(true);
  expect(jobsListStands({ ...failed, quiet: true }, "folded")).toBe(false);
});

// witness: apps/web/src/components/chat/backgroundLine.logic.ts |     const still = awaySince !== undefined && job.state === "running"; →     const still = false;
it("CS-JOBS-STAND-AWAY: While the Mate is out of reach a job that ran when it was last heard stands still, its clock at that moment, and one that ended says its own time; breaks: a Mate somebody stopped shows its job turning and counting on for good", () => {
  const jobs = [job("checks", "running"), job("home", "done")];
  const away = jobListOf(jobs, false, "2026-12-09T10:03:00.000Z").rows;
  expect(away.map(({ still, time }) => ({ still, time }))).toEqual([
    { still: true, time: { took: "3m" } },
    { still: undefined, time: { took: "2m" } },
  ]);
  expect(jobListOf(jobs).rows[0]?.time).toEqual({ since: "2026-12-09T10:00:00.000Z" });
});

const sent = (id: string, at: string): WorkLogEntry => ({
  id,
  createdAt: at,
  startedAt: at,
  updatedAt: at,
  label: "Command run",
  tone: "tool",
  itemType: "command_execution",
  toolCallId: `call-${id}`,
  command: "pnpm test",
  callInput: { description: "Run the tests" },
  toolLifecycleStatus: "completed",
  sentToBackground: `b-${id}`,
});

// witness: apps/web/src/zerops/runSteps/steps.ts |           : byJobId.get(jobId); →           : commands.find((each) => each.sentToBackground !== undefined && each.callInput?.description?.trim() === words);
it("CS-JOB-BY-ID: A background job's end goes to the command whose own output named that job, never to another of the same words or one that ended near it, where the job names no call; breaks: of two jobs both called Run the tests the first reads done while it still runs, and the one that ended reads running on", () => {
  const first = sent("first", "2026-12-26T10:00:00.000Z");
  const second = sent("second", "2026-12-26T10:00:20.000Z");
  const ended: WorkLogEntry = {
    id: "second-ended",
    createdAt: "2026-12-26T10:03:00.000Z",
    updatedAt: "2026-12-26T10:03:00.000Z",
    label: "Run the tests",
    toolTitle: "Run the tests",
    tone: "info",
    sourceActivityKind: "task.completed",
    toolLifecycleStatus: "completed",
    taskId: "b-second",
    taskType: "local_bash",
    detail: 'Background command "Run the tests" completed (exit code 0)',
  };
  const tracked = trackCommands([first, second, ended]);
  expect([backgroundJobOf(first, tracked)?.state, backgroundJobOf(second, tracked)?.state]).toEqual(
    ["running", "done"],
  );
});

/** A command and its job's end, as a conversation's activities say them, by its job's id. */
const jobActivities = (input: {
  readonly notice: string;
  readonly task: Record<string, unknown>;
}) =>
  deriveWorkLogEntries([
    {
      id: EventId.make("command"),
      tone: "tool",
      kind: "tool.completed",
      summary: "Command run",
      turnId: null,
      payload: {
        itemType: "command_execution",
        status: "completed",
        data: {
          toolName: "Bash",
          input: { command: "pnpm test", description: "Run the tests" },
          rawOutput: { content: input.notice },
        },
      },
      createdAt: "2026-12-26T10:00:00.000Z",
    },
    {
      id: EventId.make("job-ended"),
      tone: "info",
      kind: "task.completed",
      summary: "Run the tests",
      turnId: null,
      payload: {
        taskType: "local_bash",
        title: "Run the tests",
        status: "completed",
        detail: 'Background command "Run the tests" completed (exit code 0)',
        ...input.task,
      },
      createdAt: "2026-12-26T10:05:00.000Z",
    },
  ]);

const jobState = (entries: ReadonlyArray<WorkLogEntry>) => {
  const tracked = trackCommands(entries);
  return entries.flatMap((entry) => {
    const job = entry.sentToBackground === undefined ? null : backgroundJobOf(entry, tracked);
    return job === null ? [] : [job.state];
  });
};

// witness: apps/web/src/session-logic.ts |   /(?:running in (?:the )?background with ID:|moved to the background \(ID:)\s*([\w-]+)/iu; →   /(?:running in (?:the )?background with ID:)\s*([\w-]+)/iu;
it("CS-JOB-TIMED-OUT: A command Claude Code moved to the background once it outran its time limit is a job by the id its output names, and its end is that job's; breaks: its job is never found, and the command reads as one that ended with no job", () => {
  expect(
    jobState(
      jobActivities({
        notice:
          "Command did not complete within its 180s timeout and was moved to the background (ID: bf7k68pr9).",
        task: { taskId: "bf7k68pr9" },
      }),
    ),
  ).toEqual(["done"]);
});

// witness: apps/web/src/zerops/runSteps/steps.ts |     const jobId = task.nativeTaskId ?? task.taskId; →     const jobId = task.taskId;
it("CS-JOB-NATIVE: An engine Mate's job whose call the engine could not link ends on the command whose output named it, by the agent's own id the engine sends beside its own key; breaks: its command reads running on after the job ended", () => {
  expect(
    jobState(
      jobActivities({
        notice: "Command running in background with ID: b2x8k1q0z",
        task: { taskId: "s1.w3", nativeTaskId: "b2x8k1q0z" },
      }),
    ),
  ).toEqual(["done"]);
});
