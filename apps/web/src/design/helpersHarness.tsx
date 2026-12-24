/**
 * The helpers panel in the states its helpers reach: the map of the Mate's
 * helpers and theirs, and a helper's own card opened from its row — working
 * with its steps, done with its report, failed, and one from a driver that
 * forwards no steps; batches one after another, a workflow between its phases,
 * and a batch ending one by one while the page is open.
 *
 * Served by the dev server at `/design-helpers.html` (`?theme=dark`,
 * `?open=<helper id>`, `?width=<panel px>`). The rows are invented, in the
 * shape the server sends them: task.* rows for each helper and its calls'
 * tool rows tagged with it (`agentId`).
 *
 * Fixtures only. Nothing here ships — no route imports this module.
 */
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  classifyTaskAgentKind,
  EnvironmentId,
  ThreadId,
  type OrchestrationThreadActivity,
} from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  deriveAgentPanelModel,
  foldSubagentActivities,
} from "@t3tools/client-runtime/state/subagentRuntime";

import { AgentsPanel } from "~/components/AgentsPanel";
import { deriveDock } from "~/components/chat/conversationDock.logic";
import { showHelpers } from "~/components/chat/helperFocus";
import { helperGroupsOf } from "~/components/chat/helperGroups.logic";
import { HelpersBubble } from "~/components/chat/RunHelperBubbles";
import {
  TimelineHelpersCtx,
  TimelineRowCtx,
  TimelineWorkingCtx,
} from "~/components/chat/timelineContext";
import { deriveWorkLogEntries } from "~/session-logic";
import { helperFailure, helperLaunches, helperTurn, helperWait } from "./helpers.fixtures";
import { HarnessPage } from "./panel-frame.fixtures";
import "../index.css";

const NOW = Date.now();
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();
const ENVIRONMENT = EnvironmentId.make("environment-harness");
const THREAD = ThreadId.make("thread-harness");
const threadRef = { environmentId: ENVIRONMENT, threadId: THREAD };
const threadKey = scopedThreadKey(threadRef);

let sequence = 0;
function row(
  kind: string,
  secondsAgo: number,
  payload: Record<string, unknown>,
): OrchestrationThreadActivity {
  sequence += 1;
  const stamped = kind.startsWith("task.")
    ? {
        ...payload,
        agentKind: classifyTaskAgentKind({
          taskType: payload.taskType as string | undefined,
          agentId: payload.agentId as string | undefined,
        }),
      }
    : payload;
  return {
    id: `harness-${sequence}`,
    kind,
    tone: kind.startsWith("tool.") ? "tool" : "info",
    summary: kind,
    payload: stamped,
    turnId: "turn-harness",
    sequence,
    createdAt: ago(secondsAgo),
  } as unknown as OrchestrationThreadActivity;
}

function helper(
  id: string,
  secondsAgo: number,
  title: string,
  prompt: string,
  extra: Record<string, unknown> = {},
) {
  return row("task.started", secondsAgo, {
    taskId: id,
    taskType: "local_agent",
    title,
    detail: title,
    prompt,
    role: "general-purpose",
    model: "claude-opus-5-5",
    effort: "max",
    toolUseId: `toolu-${id}`,
    ...extra,
  });
}

/** A call it made, as the server sends it: started, and returned unless `open`. */
function call(
  agentId: string,
  id: string,
  secondsAgo: number,
  took: number,
  tool: { name: string; itemType: string; input: Record<string, unknown>; output?: string },
  open = false,
): OrchestrationThreadActivity[] {
  const base = {
    itemType: tool.itemType,
    toolCallId: id,
    agentId,
    parentToolUseId: `toolu-${agentId}`,
    detail: `${tool.name}: ${String(tool.input.command ?? tool.input.file_path ?? tool.input.pattern ?? "")}`,
  };
  const data = {
    toolName: tool.name,
    ...(tool.input.command ? { command: tool.input.command } : {}),
    input: tool.input,
  };
  const started = row("tool.started", secondsAgo, { ...base, status: "inProgress", data });
  if (open) return [started];
  return [
    started,
    row("tool.completed", secondsAgo - took, {
      ...base,
      status: "completed",
      data: { ...data, ...(tool.output ? { rawOutput: { content: tool.output } } : {}) },
    }),
  ];
}

const bash = (command: string, description: string, output?: string) => ({
  name: "Bash",
  itemType: "command_execution",
  input: { command, description },
  ...(output ? { output } : {}),
});
const read = (file: string) => ({
  name: "Read",
  itemType: "file_change",
  input: { file_path: file },
});
const edit = (file: string) => ({
  name: "Edit",
  itemType: "file_change",
  input: { file_path: file, old_string: "a", new_string: "b" },
});

const usage = (id: string, secondsAgo: number, tokens: number, calls: number) =>
  row("task.progress", secondsAgo, {
    taskId: id,
    usageSnapshot: true,
    typedUsage: { totalTokens: tokens, toolUses: calls, durationMs: 0 },
  });

const REPORT = [
  "## Tags are in",
  "",
  "Books carry tags end to end, from the database to the list.",
  "",
  "- A `tags` column, set through `PUT /books/:id/tags`.",
  "- A `?tag=` filter on `GET /books`; 6 new tests, all 41 pass.",
  "- Chips on the list; pressing one filters by it.",
  "",
  "Dev is deployed. One thing left: tags are case-sensitive, so `Sci-fi` and `sci-fi` are two.",
].join("\n");

const ACTIVITIES: OrchestrationThreadActivity[] = [
  // A finished helper, earlier.
  helper(
    "h-tags",
    2900,
    "Add tags to books end to end",
    "Add tags to books: a tags column, the API to set and filter them, and chips on the page. Run the tests and deploy to dev.",
  ),
  ...call("h-tags", "t1", 2890, 2, read("/srv/app/src/db.ts")),
  ...call("h-tags", "t2", 2880, 4, edit("/srv/app/src/db.ts")),
  ...call("h-tags", "t3", 2870, 31, bash("npm test", "Run the test suite", "41 passing")),
  usage("h-tags", 2700, 41_200, 27),
  row("task.completed", 2700, {
    taskId: "h-tags",
    status: "completed",
    summary: "Tags are in end to end.",
    result: REPORT,
  }),
  // A working helper with a helper of its own.
  helper(
    "h-chart",
    2350,
    "Storyline narrative chart",
    "Build a storyline chart for the stats page: one band per book across the reading log's dates, labelled at the start of each band. Use plain SVG — no chart library. Add an API endpoint for a book's timeline, test it, and deploy to dev when it works. Report what you built and anything left undone.",
  ),
  ...call(
    "h-chart",
    "c1",
    2340,
    1,
    bash("ls src/components", "List the components", "BookList.tsx\nStats.tsx"),
  ),
  ...call("h-chart", "c2", 2330, 2, read("/srv/app/src/components/Stats.tsx")),
  ...call("h-chart", "c3", 2300, 3, edit("/srv/app/src/components/StorylineChart.tsx")),
  helper(
    "h-chart-data",
    2200,
    "Shape the timeline data",
    "Write the query that turns the reading log into per-book date ranges.",
    { agentId: "h-chart" },
  ),
  ...call("h-chart-data", "d1", 2190, 2, read("/srv/app/src/db.ts")),
  ...call(
    "h-chart-data",
    "d2",
    2150,
    12,
    bash("npm test -- timeline", "Run the timeline tests", "6 passing"),
  ),
  usage("h-chart-data", 2100, 18_400, 9),
  row("task.completed", 2100, {
    taskId: "h-chart-data",
    status: "completed",
    summary: "The timeline query returns one range per book.",
    result: "The timeline query returns one range per book, merged across gaps under 3 days.",
    agentId: "h-chart",
  }),
  ...call("h-chart", "c4", 2000, 64, bash("npm test", "Run the test suite", "41 passing")),
  ...call("h-chart", "c5", 1800, 5, edit("/srv/app/src/api/books.ts")),
  ...call(
    "h-chart",
    "c6",
    40,
    0,
    bash("npx zcli push --serviceId app", "Deploy to dev in the container"),
    true,
  ),
  usage("h-chart", 30, 339_000, 78),
  // A failed helper.
  helper("h-load", 600, "Write the API load-test script", "Write a load-test script for the API."),
  ...call("h-load", "l1", 590, 3, bash("node load-test.mjs", "Smoke-test the draft")),
  row("task.completed", 420, {
    taskId: "h-load",
    status: "failed",
    summary: "The dev server refused connections on port 3000.",
  }),
  // A helper from a driver that forwards no calls.
  row("task.started", 300, {
    taskId: "child-lint",
    title: "Tidy the lint warnings",
    role: "worker",
    model: "gpt-5.6",
    timelineBypass: true,
  }),
  row("task.progress", 20, {
    taskId: "child-lint",
    detail: "Running the linter on src/",
    summary: "Running the linter on src/",
    timelineBypass: true,
  }),
];

const ended = (id: string, secondsAgo: number, result: string, status = "completed") =>
  row("task.completed", secondsAgo, { taskId: id, status, summary: result, result });

/** Batches one after another, each subagent a call of its own; the reports are markdown as written. */
const BATCHES: OrchestrationThreadActivity[] = [
  helper(
    "b-market",
    4700,
    "Draw Night market Find us",
    "Draw the Find us page of the night market.",
  ),
  usage("b-market", 4600, 38_100, 14),
  ended(
    "b-market",
    4591,
    "I drew [Find us](/var/www/app/design/night-market/find-us.html): the address and Friday hours, a large night-coloured map of the yard with its eight gates, and how to come by tram, on foot or by bike, with the last tram home at the foot.",
  ),
  helper("b-join", 2600, "Draw Repair table Join in", "Draw the Join in page of the repair table."),
  helper("b-mend", 2601, "Draw Repair table What we mend", "Draw the What we mend page."),
  helper("b-home", 2602, "Draw Repair table Home", "Draw the Home page of the repair table."),
  ...call("b-join", "j1", 2598, 2, read("/var/www/app/design/repair-table/home.html")),
  ...call("b-join", "j2", 2590, 9, edit("/var/www/app/design/repair-table/join.html")),
  ...call(
    "b-join",
    "j3",
    2570,
    4,
    bash("node look.mjs join.html", "Look at Join in, light and dark"),
  ),
  usage("b-join", 2560, 31_200, 11),
  usage("b-mend", 2550, 104_600, 19),
  usage("b-home", 2550, 45_900, 16),
  ended(
    "b-join",
    2544,
    "I drew **Join in** at 1440 wide: [Join in](/var/www/app/design/repair-table/join.html). I saved the frame first, then added each section in its own edit.",
  ),
  ended("b-mend", 2534, "The page is there, but `mend.html` has no dark theme.", "stopped"),
  ended(
    "b-home",
    2531,
    "I drew [Home](design/repair-table/home.html) and checked it in light and dark.",
  ),
  helper("b-seeds-home", 47, "Draw Seed library Home", "Draw the Home page of the seed library."),
  ...call("b-seeds-home", "s1", 6, 0, read("/var/www/app/design/seed-library/home.html"), true),
  helper("b-seeds", 43, "Draw Seed library Seeds", "Draw the Seeds page of the seed library."),
  ...call("b-seeds", "s2", 4, 0, edit("/var/www/app/design/seed-library/seeds.html"), true),
  helper("b-seeds-join", 40, "Draw Seed library Join in", "Draw the Join in page."),
  usage("b-seeds-home", 8, 12_400, 5),
  usage("b-seeds", 8, 9_800, 4),
];

/**
 * The same batches as a real Mate's server hands them out today: a name, times and a report, with
 * no task, model or tokens.
 */
const AS_SENT: OrchestrationThreadActivity[] = BATCHES.filter(
  ({ payload }) => (payload as { usageSnapshot?: boolean }).usageSnapshot !== true,
).map((sent) => {
  const {
    prompt: _prompt,
    role: _role,
    model: _model,
    effort: _effort,
    ...kept
  } = sent.payload as Record<string, unknown>;
  return { ...sent, payload: kept } as unknown as OrchestrationThreadActivity;
});

const member = (
  id: string,
  secondsAgo: number,
  title: string,
  phaseIndex: number,
  agentIndex: number,
) =>
  row("task.started", secondsAgo, {
    taskId: `w-review:wf:${id}`,
    parentAgentId: "w-review",
    title,
    phaseIndex,
    agentIndex,
  });

/** A workflow between its phases: one done, one at work with a failure, one not started. */
const WORKFLOW: OrchestrationThreadActivity[] = [
  row("task.started", 900, {
    taskId: "w-review",
    taskType: "local_workflow",
    title: "Review the changes",
    workflowName: "Review the changes",
    toolUseId: "toolu-w-review",
    phases: [
      { index: 0, title: "Read" },
      { index: 1, title: "Review" },
      { index: 2, title: "Verify" },
    ],
    runHandles: { scriptPath: "/home/mate/.claude/workflows/review-changes.js" },
  }),
  member("read", 890, "Read the diff", 0, 0),
  ended("w-review:wf:read", 700, "14 files, three of them generated."),
  member("bugs", 690, "Look for bugs", 1, 0),
  member("perf", 690, "Look for slow paths", 1, 1),
  member("types", 690, "Check the types", 1, 2),
  ended("w-review:wf:types", 500, "The checker ran out of memory.", "failed"),
  usage("w-review:wf:read", 700, 22_300, 8),
  usage("w-review:wf:bugs", 20, 61_800, 21),
  ...BATCHES.slice(0, 3),
];

/** What each subagent of a batch comes to while the page is open, a second apart. */
const FINISHING: OrchestrationThreadActivity[] = [
  ended("b-seeds", 0, "I drew [Seeds](design/seed-library/seeds.html) with 24 packets."),
  ended("b-seeds-home", 0, "I drew [Home](design/seed-library/home.html)."),
  ended("b-seeds-join", 0, "The form has no field for a phone.", "failed"),
];

const params = new URLSearchParams(location.search);
const width = Number(params.get("width") ?? 520);
const open = params.get("open");
const state = params.get("state");
const inTray = state === "record-held";
const record = inTray || state === "record-outcome";
const callGroup = state === "call-group";
const waits = state === "needs-answer" || state === "waits-on-person";
const waitingOn = state === "waits-on-person" ? "Jonah" : null;
const activities =
  record || callGroup || waits
    ? [
        ...helperLaunches,
        ...(state === "record-outcome" ? [helperFailure] : []),
        ...(waits ? [helperWait] : []),
      ]
    : state === "batches" || state === "finishing"
      ? BATCHES
      : state === "as-sent"
        ? AS_SENT
        : state === "workflow"
          ? WORKFLOW
          : ACTIVITIES;
const readOf = (rows: ReadonlyArray<OrchestrationThreadActivity>) => {
  const model = deriveAgentPanelModel({ agents: foldSubagentActivities(rows) });
  const workLog = deriveWorkLogEntries(rows);
  return { activities: rows, model, workLog, groups: helperGroupsOf(model, workLog) };
};
const { model, workLog, groups } = readOf(activities);
const dock = inTray
  ? deriveDock({
      timelineEntries: [],
      agentPanelModel: model,
      isWorking: true,
      runningTurnId: helperTurn,
      turnStartedAt: helperLaunches[0].createdAt,
      plan: null,
      pause: null,
    })
  : null;
const ignore = () => undefined;

function Harness() {
  const [panelOpen, setPanelOpen] = useState(!record);
  const [ends, setEnds] = useState(0);
  useEffect(() => {
    if (state !== "finishing" || ends === FINISHING.length) return;
    const timer = setTimeout(() => setEnds(ends + 1), 1000);
    return () => clearTimeout(timer);
  }, [ends]);
  const page = useMemo(() => readOf([...activities, ...FINISHING.slice(0, ends)]), [ends]);
  useEffect(() => {
    if (callGroup) showHelpers(threadKey, { kind: "group", id: helperLaunches[0].id });
    else if (waits) showHelpers(threadKey, { kind: "helper", id: "tests" });
    else if (open !== null) showHelpers(threadKey, { kind: "helper", id: open });
  }, []);
  return (
    <div
      data-kit-state={`helpers/${state}`}
      className="relative flex h-screen bg-background text-foreground"
    >
      <main className="min-w-0 flex-1">
        {record ? (
          <div className="mx-auto max-w-3xl px-8 pt-12">
            <TimelineHelpersCtx value={{ groups, waitingOn }}>
              <TimelineWorkingCtx value={dock}>
                <TimelineRowCtx
                  value={{
                    threadRef,
                    routeThreadKey: threadKey,
                    agentPanelModel: model,
                    timestampFormat: "24-hour",
                    markdownCwd: undefined,
                    resolvedTheme: "light",
                    workspaceRoot: undefined,
                    skills: [],
                    activeThreadEnvironmentId: ENVIRONMENT,
                    onRunShellCommand: undefined,
                    onImageExpand: ignore,
                    speaker: { name: "Amos", tint: "slate" },
                    standUpAsk: null,
                    livePauseId: null,
                    usagePause: null,
                    onOpenAgents: () => setPanelOpen(true),
                    onSteerQueuedMessage: ignore,
                    steerQueuedMessageShortcutLabel: null,
                    onRemoveQueuedMessage: ignore,
                    arrivedAfter: null,
                    syncing: false,
                    onHoldReading: ignore,
                  }}
                >
                  {workLog
                    .filter(({ agentSpawn }) => agentSpawn !== undefined)
                    .map((entry) => (
                      <HelpersBubble entry={entry} key={entry.id} />
                    ))}
                </TimelineRowCtx>
              </TimelineWorkingCtx>
            </TimelineHelpersCtx>
          </div>
        ) : null}
      </main>
      {panelOpen ? (
        <HarnessPage page="agents" width={width}>
          <AgentsPanel
            activities={page.activities}
            environmentId={ENVIRONMENT}
            model={page.model}
            groups={page.groups}
            threadId={THREAD}
            waitingOn={waitingOn}
            showsScript
            onAnswer={state === "needs-answer" ? ignore : undefined}
          />
        </HarnessPage>
      ) : null}
    </div>
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
