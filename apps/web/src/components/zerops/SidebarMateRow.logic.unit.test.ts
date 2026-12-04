import { HqCurrentWork, type HqNavigationChange } from "@t3tools/shared/hqStream";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import { ConversationRow, EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { currentWorkLine, mateLineWords } from "@t3tools/client-runtime/zerops";
import { mateRestartOf } from "@t3tools/client-runtime/data";
import type { WorkStepRow } from "@t3tools/client-runtime/zerops/work/workStep";
import {
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import {
  initialContainer,
  transitionContainer,
  type ContainerEvent,
  type ContainerMachine,
  type TargetKey,
} from "@t3tools/client-runtime/zerops/environments";
import {
  rowAgentActivity,
  threadAgentActivity,
  type AgentActivityThread,
  type ZeropsAgentActivity,
} from "../../zerops/agentActivity.ts";
import { mateRestartSaid } from "../../zerops/mateMoments.logic.ts";
import { mateDecision } from "./mateDecision.logic.ts";
import { workRowLine } from "./work/work.logic.ts";
import {
  mateAsker,
  mateRowAskLine,
  mateRowView,
  mateRowLife,
  mateRowSecond,
  mateRowTime,
  mateAutomation,
  mateAutomatedLine,
} from "./SidebarMateRow.logic.ts";

function selectedWorkLine(changes: ReadonlyArray<HqNavigationChange>) {
  const change = changes[0];
  if (change === undefined) return undefined;
  const key = `c:${change.repo}:${change.number}`;
  const state =
    change.standing.change !== null && change.standing.draft === null ? "checked" : "making";
  return currentWorkLine(
    { work: { key, state, standing: change.standing } },
    changes,
    change.asks ? { [key]: { kind: "review", since: change.updatedAt } } : {},
  );
}

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | if (waiting !== undefined && !startQuestion && second.kind !== "paused") { → if (waiting !== undefined && input.asks !== true && !startQuestion && second.kind !== "paused") {
it("MN227: A Mate's menu line is its standing while a Draft or change asks the reader and the Mate is at rest", () => {
  const cases = [
    {
      state: "needs",
      answers: [standingLiterals.ready],
      showsWork: true,
      keepsMark: false,
    },
    { state: "needs", answers: [], showsWork: false, keepsMark: false },
    {
      state: "idle",
      answers: [standingLiterals.ready],
      showsWork: true,
      keepsMark: true,
    },
    { state: "failed", answers: [], showsWork: false, keepsMark: false },
    {
      state: "failed",
      answers: [standingLiterals.rebuildFailedAuthor],
      showsWork: true,
      keepsMark: false,
    },
    {
      state: "needs",
      answers: [standingLiterals.ruleStopped],
      showsWork: true,
      keepsMark: false,
    },
    {
      state: "needs",
      answers: [standingLiterals.notMergedAuthor],
      showsWork: true,
      keepsMark: false,
    },
    {
      state: "needs",
      answers: [standingLiterals.blockedBaseNotAccepted, standingLiterals.conflictReader],
      showsWork: true,
      keepsMark: false,
    },
  ] as const;
  for (const mine of [true, false]) {
    for (const { state, answers, showsWork, keepsMark } of cases) {
      const waitsOn = !mine && state === "needs" ? "Lee" : undefined;
      const change = selectedWorkLine(
        answers.map((answer, index) => navigationStandingLiteral(index + 1, "Colours", answer)),
      );
      const line = mateRowSecond({
        view: {
          state,
          reply: {
            kind: "words",
            text: "Here is what I found.",
            tone: state === "failed" ? "failed" : "ink",
          },
          slot: { kind: "age" },
        },
        askLine: undefined,
        outsideHq: false,
        noContainer: false,
        mine,
        waitsOn,
        asks: state === "needs",
        change,
      });
      if (showsWork) {
        expect(line).toMatchObject({ kind: "change", standing: change });
        expect(line.dotStanding).toBe(keepsMark ? change : undefined);
      } else if (waitsOn !== undefined) {
        expect(line.kind).toBe("waits-on");
      } else {
        const tone = state === "failed" ? (mine ? "failed" : "muted") : "ink";
        expect(line).toEqual({ kind: "reply", tone });
      }
    }
  }
});

const idleRow = {
  view: {
    state: "idle",
    reply: { kind: "words", text: "Draft #3 is ready again", tone: "muted" },
    slot: { kind: "age" },
  },
  askLine: undefined,
  outsideHq: false,
  noContainer: false,
  mine: true,
  waitsOn: undefined,
} as const;

function workLines(
  row: WorkStepRow & {
    readonly title: string;
    readonly key: string;
    readonly ask: HqWorkAsk | null;
  },
  change?: HqNavigationChange,
) {
  const { key, ask } = row;
  const work = Schema.decodeUnknownSync(HqCurrentWork)({
    key,
    title: row.title,
    state: row.state,
    standing: change?.standing ?? null,
    busy: row.busy,
    failed: row.failed,
  });
  const changes = change === undefined ? [] : [change];
  const selected = currentWorkLine({ work }, changes, ask === null ? {} : { [key]: ask });
  const menu = mateRowSecond({ ...idleRow, change: selected });
  const composer = workRowLine({ ...row, changeEvidence: change });
  expect(menu.kind).toBe("change");
  expect(composer.activity?.words ?? composer.words).toBeDefined();
  return {
    menu: menu.kind === "change" ? mateLineWords(menu.standing) : undefined,
    composer: `${composer.activity?.words ?? composer.words} · ${row.title}`,
    tone: composer.activity?.tone,
  };
}

const mergedChange = navigationStandingLiteral(3, "Colours", standingLiterals.mergedInMate);

// witness: packages/client-runtime/src/zerops/mateLine.ts | busy: work.busy, → busy: undefined,
it("MN421: The Mate menu and composer give the same Work wording while Stage builds a merge", () => {
  const lines = workLines(
    {
      key: "c:web:3",
      title: mergedChange.title,
      state: "merged",
      busy: ["stage"],
      failed: [],
      ask: null,
    },
    mergedChange,
  );
  expect(lines).toMatchObject({ tone: "busy", menu: lines.composer });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | failed: work.failed, → failed: undefined,
it("MN422: The Mate menu and composer give the same Work wording when Stage fails a merge", () => {
  const lines = workLines(
    {
      key: "c:web:3",
      title: mergedChange.title,
      state: "merged",
      busy: [],
      failed: ["stage"],
      ask: { kind: "fix", since: mergedChange.updatedAt },
    },
    mergedChange,
  );
  expect(lines).toMatchObject({ tone: "failed", menu: lines.composer });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | ask: asks?.[work.key] ?? null, → ask: link === null ? null : asks?.[work.key] ?? null,
it("MN423: The Mate menu and composer give the same Work wording when a standalone task asks for an answer", () => {
  const lines = workLines({
    key: "t:colours",
    task: "colours",
    change: null,
    title: "Describe the palette",
    state: "making",
    busy: [],
    failed: [],
    ask: { kind: "answer", since: mergedChange.updatedAt },
  });
  expect(lines.menu).toBe(lines.composer);
});

// witness: packages/client-runtime/src/data/projections/mateRestart.ts | restart.failure.code === "ended" → restart.failure.code === "superseded"
it("MN424: Ending a waiting restart leaves the Mate menu on its own line after its Work gives way", () => {
  const at = "2026-12-04T05:30:00Z";
  const operation = {
    kind: "mate_restart",
    id: "restart-1",
    phase: "restart_accepted",
    at,
    acceptedAt: at,
  };
  const restart = mateRestartOf({
    hq: {
      operation: { ...operation, failure: { step: "read", code: "ended", at, origin: "hq" } },
    },
  });
  expect(mateRowSecond({ ...idleRow, restart })).toMatchObject({ kind: "reply" });
  const failed = mateRestartOf({
    hq: {
      operation: {
        ...operation,
        failure: { step: "watch_restart", code: "restart_failed", at, origin: "zerops_process" },
      },
    },
  });
  expect(mateRowSecond({ ...idleRow, restart: failed })).toEqual({
    kind: "restart-failed",
    text: "Restart failed",
  });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | text: mateDotLabel("failed"), → text: activity.errorLine,
it("MN425: A stopped Mate gives its state in the menu and the provider's error in its detail", () => {
  const errorLine = "Payment Required: You have exhausted your budget";
  const activity: ZeropsAgentActivity = {
    threadId: ThreadId.make("main"),
    threadKey: "env:main",
    kind: "failed",
    status: null,
    face: "idle",
    subject: undefined,
    task: "Fix totals",
    at: "2026-12-04T05:30:00Z",
    unread: false,
    snippet: undefined,
    pausedUntil: undefined,
    errorLine,
  };
  expect(mateRowView(activity, "idle").reply).toEqual({
    kind: "words",
    text: "Stopped on an error",
    tone: "failed",
  });
  expect(
    mateDecision({
      name: "Auto",
      kind: activity.kind,
      read: true,
      approvals: [],
      userInputs: [],
      failure: errorLine,
    }),
  ).toEqual({ kind: "failure", message: errorLine });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | if (landedLine !== undefined) return landedLine; → if (landedLine !== undefined) return said("muted");
it("MN272: A Mate at rest names its newer Merge ahead of reply words written before the Merge", () => {
  const landed = { number: 3, mergedAt: "2026-11-30T08:20:00.000Z" };
  expect(
    mateRowSecond({ ...idleRow, landed, activityAt: "2026-11-30T08:19:00.000Z" }),
  ).toMatchObject({
    kind: "landed",
  });
  expect(
    mateRowSecond({ ...idleRow, landed, activityAt: "2026-11-30T08:21:00.000Z" }),
  ).toMatchObject({ kind: "reply" });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | if (view.state === "working") return { ...second, dotStanding: change }; → if (view.state === "working") return { kind: "change", standing: waiting };
it("MN273: A working Mate keeps its live step while a Draft asks the reader, and keeps the Draft's mark", () => {
  const change = selectedWorkLine([
    navigationStandingLiteral(1, "Colours", standingLiterals.ready),
  ]);
  expect(
    mateRowSecond({
      ...idleRow,
      view: { ...idleRow.view, state: "working", reply: { kind: "live", words: "Editing a file" } },
      change,
    }),
  ).toMatchObject({ kind: "reply", dotStanding: change });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | const second = restingLine(); → const second = change !== undefined && !change.asks ? { kind: "change" as const, standing: change, dotStanding: change } : restingLine();
it("MN229: A Draft or change that waits on someone else leaves the Mate's question in ink or its task, sign-in or unsent draft visible in the menu", () => {
  const row = {
    askLine: undefined,
    outsideHq: false,
    noContainer: false,
    mine: true,
    waitsOn: undefined,
  };
  const needs = {
    ...row,
    view: {
      state: "needs",
      reply: { kind: "words", text: "Which dates should I use?", tone: "ink" },
      slot: { kind: "age" },
    },
  } as const;
  const idle = {
    ...row,
    view: { state: "idle", reply: undefined, slot: { kind: "none" } },
  } as const;
  const onTask = { ...idle, automated: { task: { number: 12, title: "Fix the checkout total" } } };

  for (const tone of ["quiet", "busy", "failed"] as const) {
    const change = {
      word: "work",
      tone,
      asks: false,
      title: "Colours",
      repo: "web",
      number: 1,
    } as const;
    expect(mateRowSecond({ ...needs, change }), tone).toEqual({
      kind: "reply",
      tone: "ink",
      dotStanding: change,
    });
    expect(mateRowSecond({ ...onTask, change }), tone).toMatchObject({
      kind: "task",
      text: expect.stringContaining(onTask.automated.task.title),
      dotStanding: change,
    });
    expect(
      mateRowSecond({
        ...idle,
        askLine: { kind: "sign-in", text: "Sign in", waitsOnViewer: true },
        change,
      }),
      tone,
    ).toEqual({ kind: "sign-in", dotStanding: change });
    expect(
      mateRowSecond({
        ...idle,
        askLine: { kind: "draft", text: "Please check the dates", ask: undefined },
        change,
      }),
      tone,
    ).toEqual({ kind: "ask", pending: false, dotStanding: change });
  }

  const change = {
    word: "ready",
    tone: "quiet",
    asks: true,
    title: "Colours",
    repo: "web",
    number: 1,
  } as const;
  for (const input of [needs, onTask]) {
    expect(mateRowSecond({ ...input, change })).toEqual({
      kind: "change",
      standing: change,
      dotStanding: change,
    });
  }
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | const runSince = activity.runSince; → const runSince = activity.runSince || activity.at;
it("MN221: A Mate row shows its working words without a time until the displayed run has a start", () => {
  const at = "2026-11-21T15:24:00.000Z";
  const runSince = "2026-11-29T15:40:09.000Z";
  const activity: ZeropsAgentActivity = {
    threadId: ThreadId.make("main"),
    threadKey: "env:main",
    kind: "working",
    status: null,
    face: "working",
    subject: "Change the greeting",
    task: "Change the greeting",
    liveStep: { words: "Checking the home page" },
    at,
    unread: false,
    snippet: undefined,
    pausedUntil: undefined,
  };
  const automated = {
    task: null,
    last: { title: "Add a status page", ended: "done", endedAt: at },
  } as const;

  for (const reading of [activity, { ...activity, standUp: true as const }]) {
    const waitingForStart = mateRowView(reading, "working");
    expect(waitingForStart).toMatchObject({
      state: "working",
      slot: { kind: "none" },
      reply: { kind: "live" },
    });
    expect(mateRowTime({ view: waitingForStart, at, automated }).slot).toEqual({ kind: "none" });
    expect(mateRowView({ ...reading, runSince }, "working").slot).toEqual({
      kind: "clock",
      since: runSince,
    });
  }
  expect(mateRowView({ ...activity, kind: "idle", runSince }, "idle").slot).toEqual({
    kind: "age",
  });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | return mateDeleting(project.status, mateGoing(mateDeletionOfProject(project))) → return mateDeleting(project.status, false)
it("MN63: A listed Mate's life, the one its menu row, its find in the jump box and its face on a folded group wear, is deleting while HQ's deletion of it runs or Zerops lists its project DELETING, before anything of its coming up; breaks: a Mate HQ is deleting wears its conversation's face, or its coming up's, in the jump box and a folded group", () => {
  const at = "2026-11-23T10:00:00.000Z";
  const hqDeleting = {
    id: "op-1",
    kind: "mate_deletion",
    phase: "delete_requested",
    at,
    acceptedAt: at,
  };
  const coming = { kind: "coming", line: "Setting up…" } as const;
  const failed = { kind: "failed", line: "It did not come.", verb: "try-again" } as const;
  const rows = [
    {
      name: "Zerops deletes it while it comes up",
      status: "DELETING",
      hq: undefined,
      coming,
      life: "deleting",
    },
    {
      name: "HQ deletes it",
      status: "ACTIVE",
      hq: { operation: hqDeleting },
      coming: undefined,
      life: "deleting",
    },
    {
      name: "HQ deletes it while it comes up",
      status: "ACTIVE",
      hq: { operation: hqDeleting },
      coming,
      life: "deleting",
    },
    {
      name: "its coming up failed",
      status: "ACTIVE",
      hq: undefined,
      coming: failed,
      life: "failed",
    },
    { name: "it comes up", status: "ACTIVE", hq: undefined, coming, life: "coming" },
    {
      name: "nothing comes or goes",
      status: "ACTIVE",
      hq: undefined,
      coming: undefined,
      life: "up",
    },
  ] as const;
  for (const row of rows) {
    const life = mateRowLife({ status: row.status, hq: row.hq }, row.coming);
    expect({ name: row.name, life }).toEqual({ name: row.name, life: row.life });
  }
});

// witness: apps/web/src/zerops/mateMoments.logic.ts | return container?.state.level === "restarting" && !container.overdue; → return container?.state.level === "restarting" && container.connectedSince !== null && !container.overdue;
it("MN67: A Mate restarting reads restarting on its row and card for the whole restart, after its socket to the tab is gone and over its sign-in line, and past the restart's cap no longer does; breaks: the row says it for three seconds on the Mate's page and never from the overview", () => {
  const key = "p1:s1" as TargetKey;
  const at = (ms: number) => ({ wall: ms, mono: ms });
  const step = (machine: ContainerMachine, event: ContainerEvent, ms: number) =>
    transitionContainer(machine, event, { now: at(ms), watched: true }).state;
  const second = (machine: ContainerMachine) =>
    mateRowSecond({
      view: { state: "idle", reply: undefined, slot: { kind: "none" } },
      askLine: { kind: "sign-in", text: "Sign it in", waitsOnViewer: true },
      restarting: mateRestartSaid(new Map([[key, machine]]), key),
      outsideHq: false,
      noContainer: false,
      mine: true,
      waitsOn: undefined,
      change: undefined,
    }).kind;
  const linked = step(initialContainer(), { type: "LINK", connected: true }, 1);
  const pressed = step(
    linked,
    { type: "INTENT", intent: { kind: "restart", since: at(2), initAt: "2026-11-23T10:00:00Z" } },
    2,
  );
  expect(second(pressed)).toBe("restarting");
  const socketGone = step(pressed, { type: "LINK", connected: false }, 3);
  expect(second(socketGone)).toBe("restarting");
  const pastCap = step(
    socketGone,
    { type: "PROBED", reading: { kind: "unreachable" }, sentAt: at(200_000) },
    200_001,
  );
  expect(second(pastCap)).toBe("sign-in");
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | ...(task.checksGivenUp == null ? {} : { checksGivenUp: task.checksGivenUp }), → ...(task.checksGivenUp == null ? { checksGivenUp: task.checksGivenUp } : {}),
it("MN113: A task's row carries its change's handoff to a person even without a pull request; breaks: work that needs a person looks ready for review", () => {
  const automated = mateAutomation({
    automated: true,
    task: { title: "Fix checkout", done: true, checksGivenUp: { reason: "tries" } },
  });
  expect(automated).toBeDefined();
  expect(mateAutomatedLine(automated!, "idle")).toMatchObject({
    on: true,
    text: "Fix checkout · over to you",
  });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | const by = view.askedByMate === true || view.askedByTask === true ? undefined : input.asker; → const by = view.askedByTask === true ? undefined : input.asker;
it("MN115: A Mate's row whose latest ask is another Mate's message leads it with that Mate's name alone, never with the person as its asker, while the person's own ask is still led by them; breaks: the row reads \"You: <Mate>: …\" as if the person had written another Mate's words", () => {
  const rowOf = (said: { subject: string; from?: string }) =>
    Schema.decodeUnknownSync(ConversationRow)({
      conversationId: "main",
      agent: null,
      revision: { environmentId: "env-1", epoch: 1, seq: 4 },
      state: { kind: "idle" },
      activeRunId: null,
      latestRun: null,
      subject: said.subject,
      ...(said.from === undefined
        ? {}
        : { subjectFrom: { projectId: "project-2", mateName: said.from } }),
      snippet: null,
      at: 1_000,
      askedAt: null,
    });
  const askLineOf = (row: ConversationRow) =>
    mateRowAskLine({
      view: mateRowView(rowAgentActivity(row, EnvironmentId.make("env-1"), undefined), "idle"),
      signIn: undefined,
      draft: undefined,
      sent: undefined,
      deleting: false,
      read: true,
      asker: mateAsker({ called: "Ana", isViewer: true }),
    });
  expect(askLineOf(rowOf({ subject: "Berry: Thanks, the build is green", from: "Berry" }))).toEqual(
    { kind: "ask", text: "Berry: Thanks, the build is green", by: undefined },
  );
  expect(askLineOf(rowOf({ subject: "Ship the fix" }))).toEqual({
    kind: "ask",
    text: "Ship the fix",
    by: "You",
  });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | const by = view.askedByMate === true || view.askedByTask === true ? undefined : input.asker; → const by = view.askedByMate === true ? undefined : input.asker;
it("MN168: A Mate's row whose latest ask is a task's brief names the task by its title, led by the Board's mark and nobody's name, while the person's own ask is still led by them; breaks: the row reads \"You: <brief>\" for a Board task the person never typed", () => {
  const rowOf = (said: { subject: string; task?: true }) =>
    Schema.decodeUnknownSync(ConversationRow)({
      conversationId: "main",
      agent: null,
      revision: { environmentId: "env-1", epoch: 1, seq: 4 },
      state: { kind: "idle" },
      activeRunId: null,
      latestRun: null,
      subject: said.subject,
      ...(said.task === undefined ? {} : { subjectTask: true }),
      snippet: null,
      at: 1_000,
      askedAt: null,
    });
  const askLineOf = (row: ConversationRow) =>
    mateRowAskLine({
      view: mateRowView(rowAgentActivity(row, EnvironmentId.make("env-1"), undefined), "idle"),
      signIn: undefined,
      draft: undefined,
      sent: undefined,
      deleting: false,
      read: true,
      asker: mateAsker({ called: "Ana", isViewer: true }),
    });
  expect({
    brief: askLineOf(rowOf({ subject: "Say how many entries there are", task: true })),
    typed: askLineOf(rowOf({ subject: "Ship the fix" })),
  }).toEqual({
    brief: { kind: "ask", text: "Say how many entries there are", by: undefined, task: true },
    typed: { kind: "ask", text: "Ship the fix", by: "You" },
  });
});

// witness: apps/web/src/zerops/agentActivity.ts | ...(thread.latestUserMessagePreview?.from === "task" ? { askedByTask: true as const } : {}), → ...({}),
it("MN169: A Mate's row read off the thread its page follows names a task's brief the same way, by its title after the Board's mark and nobody's name, and another Mate's message by that Mate alone; breaks: on the conversation's own page the row reads \"You: <task>\"", () => {
  const thread = (from: "task" | "mate" | undefined, text: string) =>
    ({
      id: "main",
      environmentId: "env-1",
      title: text,
      interactionMode: "default",
      hasPendingApprovals: false,
      hasPendingUserInput: false,
      hasActionableProposedPlan: false,
      session: null,
      latestTurn: null,
      latestUserMessageAt: "2026-11-28T20:00:00.000Z",
      latestUserMessagePreview: { text, ...(from === undefined ? {} : { from }) },
    }) as unknown as AgentActivityThread;
  const askLineOf = (each: AgentActivityThread) =>
    mateRowAskLine({
      view: mateRowView(threadAgentActivity(each, undefined), "idle"),
      signIn: undefined,
      draft: undefined,
      sent: undefined,
      deleting: false,
      read: true,
      asker: mateAsker({ called: "Ana", isViewer: true }),
    });
  expect({
    task: askLineOf(thread("task", "Say how many entries there are")),
    mate: askLineOf(thread("mate", "Berry: The build is green")),
    typed: askLineOf(thread(undefined, "Ship the fix")),
  }).toEqual({
    task: { kind: "ask", text: "Say how many entries there are", by: undefined, task: true },
    mate: { kind: "ask", text: "Berry: The build is green", by: undefined },
    typed: { kind: "ask", text: "Ship the fix", by: "You" },
  });
});
