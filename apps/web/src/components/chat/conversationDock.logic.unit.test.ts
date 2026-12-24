import { EventId, TurnId, type OrchestrationThreadActivity } from "@t3tools/contracts";
import {
  deriveAgentPanelModel,
  foldSubagentActivities,
} from "@t3tools/client-runtime/state/subagentRuntime";
import { expect, it } from "vite-plus/test";
import { helpersSessionLive } from "../ChatView.logic";
import { deriveDock } from "./conversationDock.logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import { backgroundBand } from "./workingBands.logic";

const at = (time: string) => `2026-12-07T${time}:00.000Z`;
const turnId = TurnId.make("checkout");
const turnStartedAt = at("09:10");

function activity(
  taskId: string,
  time: string,
  status?: "completed" | "waiting" | "failed" | "idle",
): OrchestrationThreadActivity {
  return {
    id: EventId.make(`${taskId}-${time}`),
    tone: "info",
    kind: status === undefined ? "task.started" : "task.updated",
    summary: taskId,
    payload: { taskId, agentKind: "agent", title: taskId, status },
    turnId,
    createdAt: at(time),
  };
}

function dockFor(
  activities: ReadonlyArray<OrchestrationThreadActivity>,
  isWorking: boolean,
  options: { readonly sessionLive?: boolean; readonly helpersWaitOn?: string } = {},
) {
  const { sessionLive = true, helpersWaitOn = null } = options;
  return deriveDock({
    timelineEntries: [],
    isWorking,
    runningTurnId: isWorking ? turnId : null,
    turnStartedAt,
    plan: null,
    pause: null,
    helpersWaitOn,
    agentPanelModel: deriveAgentPanelModel({
      agents: foldSubagentActivities(activities, { sessionLive }),
    }),
  });
}

// witness: apps/web/src/components/chat/conversationDock.logic.ts |     return finished === null || Date.parse(finished) >= since; →     return finished === null || Date.parse(agent.startedAt ?? agent.firstSeenAt) >= since;
it("CS16: The tray keeps a carried-over helper that ends at or after the turn starts, and stands as done until the turn ends; breaks: a helper drops out of the tray as soon as it finishes", () => {
  const activities = [
    activity("old", "08:57"),
    activity("old", "09:05", "completed"),
    activity("carried", "09:07"),
    activity("carried", "09:10", "completed"),
    activity("new", "09:11"),
    activity("new", "09:12", "completed"),
  ];
  expect(dockFor(activities.slice(0, -1), true)?.helpers?.count).toBe(2);
  expect(dockFor(activities, true)?.helpers).toMatchObject({
    count: 2,
    done: true,
    helperIds: ["new", "carried"],
    helperId: null,
    clock: { startedAt: at("09:07"), endedAt: at("09:12") },
  });
  expect(dockFor(activities, false)).toBeNull();
});

// witness: apps/web/src/components/chat/conversationDock.logic.ts |   return agent.completedAt ?? (agent.status === "idle" ? agent.updatedAt : null); →   return agent.completedAt;
it("CS-RESTED: The tray leaves out a subagent that came to rest before this turn, as one that ended before it, and stands as done once all of this turn's rest; breaks: the tray says 9 subagents with the names of two earlier turns' while three work, as Codex rests its subagents and never ends them", () => {
  const activities = [
    activity("earlier", "08:57"),
    activity("earlier", "09:05", "idle"),
    activity("ash", "09:11"),
    activity("shino", "09:11"),
    activity("shino", "09:14", "idle"),
  ];
  expect(dockFor(activities, true)?.helpers).toMatchObject({
    count: 2,
    done: false,
    helperIds: ["ash", "shino"],
    clock: { startedAt: at("09:11"), endedAt: null },
  });
  expect(dockFor([...activities, activity("ash", "09:16", "idle")], true)?.helpers).toMatchObject({
    count: 2,
    done: true,
    clock: { startedAt: at("09:11"), endedAt: at("09:16") },
  });
});

// witness: apps/web/src/components/ChatView.logic.ts |     input.hasPendingRequest || →     !input.hasPendingRequest ||
it("CS17: An open request keeps its waiting helper in the tray below the answer without background liveness; breaks: the helper is treated as cut off when the turn ends and its card is out of reach", () => {
  const sessionLive = helpersSessionLive({
    phase: "disconnected",
    backgroundLiveness: null,
    hasPendingRequest: true,
    away: false,
  });
  const helpers = dockFor(
    [activity("tests", "09:06"), activity("tests", "09:13", "waiting")],
    false,
    { sessionLive },
  )?.helpers;
  expect(helpers).toMatchObject({ count: 1, helperId: "tests", waiting: 1, clock: null });
  const rows = deriveMessagesTimelineRows({
    runCards: {},
    timelineEntries: [],
    activeTurnStartedAt: null,
    isWorking: false,
    afterWorkHasRows: helpers != null,
  });
  expect(rows.at(-1)).toMatchObject({ kind: "after-work" });
});

// witness: apps/web/src/components/chat/conversationDock.logic.ts |     helperId: named.length === 1 ? (named[0]?.id ?? null) : null, →     helperId: (noteworthy[0] ?? named[0])?.id ?? null,
it("CS18: When helpers wait and fail together the tray names neither and opens their list; breaks: the press chooses a single helper when several need attention", () => {
  const helpers = dockFor(
    [
      activity("review", "09:11"),
      activity("migration", "09:12"),
      activity("migration", "09:13", "failed"),
      activity("tests", "09:14"),
      activity("tests", "09:15", "waiting"),
    ],
    true,
    { helpersWaitOn: "Jonah" },
  )?.helpers;
  expect(helpers).toMatchObject({
    count: 3,
    waiting: 1,
    waitsOn: "Jonah",
    failed: 1,
    names: [],
    helperId: null,
    rowId: "tests",
    clock: null,
  });
});

// witness: apps/web/src/components/chat/timelineRows/tail.logic.ts |   const drawAfterWork = !input.isWorking && input.afterWorkHasRows === true; →   const drawAfterWork = !input.isWorking;
it("CS34: After a turn the conversation's tray stands only for helpers still at work, never for the Mate's own background jobs, which stand on the run that sent them; breaks: a running job is said twice, on its run's card and again in a tray under it", () => {
  const after = (afterWorkHasRows: boolean) =>
    deriveMessagesTimelineRows({
      runCards: {},
      timelineEntries: [],
      activeTurnStartedAt: null,
      isWorking: false,
      afterWorkHasRows,
    }).filter((row) => row.kind === "after-work");
  expect(after(false)).toHaveLength(0);
  expect(after(true)).toHaveLength(1);
});

function helperCall(
  helper: string,
  callId: string,
  time: string,
  kind: "tool.started" | "tool.completed",
): OrchestrationThreadActivity {
  const path = "src/pages/faq.js";
  return {
    id: EventId.make(`${callId}-${kind}`),
    tone: "tool",
    kind,
    summary: "Write",
    payload: {
      itemType: "file_change",
      toolCallId: callId,
      status: kind === "tool.started" ? "inProgress" : "completed",
      detail: path,
      data: { toolName: "Write", input: { file_path: path, content: "<h1>FAQ</h1>" } },
      agentId: helper,
    },
    turnId,
    createdAt: at(time),
  };
}

// witness: packages/client-runtime/src/state/subagentRuntime.ts |         if (open && !isTerminalSubagentStatus(agent.status)) agent.latestCall = activity; →         agent.latestCall = open && !isTerminalSubagentStatus(agent.status) ? activity : null;
it("CS-HELPER-NOW: The one helper at work after its turn says what it does now on the tray, from its latest call, also between two calls; breaks: a helper that works for minutes reads only as its task's title", () => {
  const working = [
    activity("rewrite", "09:11"),
    helperCall("rewrite", "write-faq", "09:12", "tool.started"),
  ];
  const ended = [...working, helperCall("rewrite", "write-faq", "09:12", "tool.completed")];
  expect(dockFor(working, false)?.helpers?.now).toContain("faq.js");
  expect(dockFor(ended, false)?.helpers?.now).toContain("faq.js");
  expect(dockFor([...ended, activity("tests", "09:13")], false)?.helpers?.now).toBeNull();
});

// witness: apps/web/src/components/chat/conversationDock.logic.ts |       .filter((item) => item.of === "helper") →       .filter((item) => item.of !== null)
it("CS-HELPER-JOB: After its turn, a job a finished helper left running stands in the tray as running, by the server's name for it, while the Mate's own jobs stay on their run; breaks: the tray is empty and the conversation reads only \"Background job finished\" while the helper's wait still runs (Lux 12-12)", () => {
  const since = Date.parse(at("09:12"));
  const after = (of: "helper" | "mate") =>
    deriveDock({
      timelineEntries: [],
      isWorking: false,
      runningTurnId: null,
      turnStartedAt,
      plan: null,
      pause: null,
      agentPanelModel: deriveAgentPanelModel({ agents: foldSubagentActivities([], {}) }),
      backgroundLiveness: "working",
      work: [{ title: "Wait 240 seconds", of, since }],
    })?.background ?? null;
  expect(after("helper")).toMatchObject({
    running: 1,
    tasks: [{ title: "Wait 240 seconds", state: "running", startedAt: at("09:12") }],
  });
  expect(after("mate")).toBeNull();
});

// witness: apps/web/src/components/chat/conversationDock.logic.ts |       ...(helpers !== null || background !== null ? { trayAfterTurn: true as const } : {}), →       ...(helpers !== null ? { trayAfterTurn: true as const } : {}),
it('CS-HELPER-JOB-TRAY: After its turn, a finished helper\'s running job raises the tray under the last answer, as a helper still at work does; breaks: the model holds the job but no row draws it, and the conversation reads only "Background job finished" while the wait runs (Lux 12-12, 2a482025bd)', () => {
  const dock = (isWorking: boolean) =>
    deriveDock({
      timelineEntries: [],
      isWorking,
      runningTurnId: null,
      turnStartedAt,
      plan: null,
      pause: null,
      agentPanelModel: deriveAgentPanelModel({ agents: foldSubagentActivities([], {}) }),
      backgroundLiveness: "working",
      work: [{ title: "Wait 240 seconds", of: "helper", since: Date.parse(at("09:12")) }],
    });
  expect(dock(false)?.helpers ?? null).toBeNull();
  expect(dock(false)?.trayAfterTurn).toBe(true);
  expect(dock(true)?.trayAfterTurn).toBeUndefined();
  const rows = deriveMessagesTimelineRows({
    runCards: {},
    timelineEntries: [],
    activeTurnStartedAt: null,
    isWorking: false,
    afterWorkHasRows: dock(false)?.trayAfterTurn === true,
  });
  expect(rows.at(-1)).toMatchObject({ kind: "after-work" });
});

// witness: apps/web/src/components/chat/conversationDock.logic.ts |       task.state === "running" ? { ...task, endedAt: awaySince, still: true as const } : task, →       task,
it("CS-JOB-AWAY: A job of the turn a Mate was stopped in stands on the working card at the moment the Mate was last heard, neither turning nor counting; breaks: a colleague stops the Mate and its card still turns and counts a command no computer runs", () => {
  const band = (awaySince: string | null) => {
    const background = deriveDock({
      timelineEntries: [],
      isWorking: true,
      runningTurnId: turnId,
      turnStartedAt,
      awaySince,
      plan: null,
      pause: null,
      agentPanelModel: deriveAgentPanelModel({ agents: foldSubagentActivities([], {}) }),
      backgroundTasks: [
        {
          id: "count",
          title: "Count to 40",
          state: "running",
          turnId,
          startedAt: at("09:11"),
          endedAt: null,
        },
      ],
    })?.background;
    return background == null ? null : backgroundBand(background);
  };
  expect(band(null)).toMatchObject({ tone: "busy", endedAt: null });
  expect(band(at("09:12"))).toMatchObject({ tone: "off", endedAt: at("09:12") });
});
