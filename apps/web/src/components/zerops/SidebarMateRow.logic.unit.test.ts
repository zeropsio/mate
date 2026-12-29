import type { ThreadLiveStep } from "@t3tools/contracts";
import { ConversationRow, EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import {
  initialContainer,
  transitionContainer,
  type ContainerEvent,
  type ContainerMachine,
  type Reachability,
  type TargetKey,
} from "@t3tools/client-runtime/zerops/environments";
import {
  rowAgentActivity,
  threadAgentActivity,
  type AgentActivityThread,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import { mateStateChip } from "@t3tools/client-runtime/data/mateStatus";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateAwaySaid, mateUpdating } from "../../zerops/mateMoments.logic.ts";
import { mateLineOf, mateWithCrews } from "./mateFaceLine.logic.ts";
import {
  mateAsker,
  mateRowAskLine,
  mateRowView,
  mateRowDotLabel,
  mateRowLife,
  mateRowTime,
  mateAutomation,
  mateAutomatedLine,
  mateProjectChangeLine,
  type MateRowView,
} from "./SidebarMateRow.logic.ts";

const reading = { nowMs: 0, liveStepWords: (step: ThreadLiveStep) => ({ words: step.kind }) };

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (askLine !== undefined) return { kind: "ask" }; → if (askLine !== undefined && reply?.kind !== "live") return { kind: "ask" };
it("MN462: A Mate's menu line is its main conversation's last message — the Mate's words when it wrote last, the person's when they did — never its Work's standing, a step or a cue to the reader, and only a Mate that cannot answer at all, such as one waiting for its sign-in or at its usage limit, says that instead; breaks: a working Mate's row reads its step, or a change's title and state, instead of what was last said", () => {
  const change = {
    title: "Colours",
    word: "Ready to accept",
    tone: "quiet",
    asks: true,
    failed: false,
  } as const;
  const row = { outsideHq: false, noContainer: false, mine: true, change } as const;
  const words = (tone: "muted" | "ink" | "failed") =>
    ({ kind: "words", text: "Here is what I found.", tone }) as const;
  const asked = { kind: "ask", text: "Make the header blue", by: "You" } as const;
  const signIn = {
    kind: "sign-in",
    text: "Waiting for your sign-in",
    waitsOnViewer: true,
  } as const;
  const cases = [
    ["the Mate wrote last", "idle", words("muted"), asked, {}, { kind: "reply", tone: "muted" }],
    ["the person wrote last", "idle", undefined, asked, {}, { kind: "ask" }],
    [
      "at work on the ask",
      "working",
      { kind: "live", words: "Editing a file" },
      asked,
      {},
      { kind: "ask" },
    ],
    ["sent, its run not started", "idle", { kind: "pending" }, asked, {}, { kind: "ask" }],
    [
      "its question to the viewer",
      "needs",
      words("ink"),
      asked,
      { asks: true },
      { kind: "reply", tone: "ink" },
    ],
    [
      "a colleague's Mate asking its person",
      "needs",
      words("ink"),
      asked,
      { asks: true, mine: false },
      { kind: "reply", tone: "muted" },
    ],
    ["waiting for its sign-in", "idle", words("muted"), signIn, {}, { kind: "sign-in" }],
  ] as const;
  for (const [what, state, reply, askLine, more, line] of cases) {
    expect({
      what,
      line: mateLineOf({
        ...row,
        view: { state, reply, slot: { kind: "age" } },
        askLine,
        ...more,
      }),
    }).toEqual({ what, line: { ...line, dotStanding: change } });
  }
  const paused = {
    state: "paused",
    reply: words("muted"),
    slot: { kind: "paused", until: "2026-12-04T13:00:00.000Z" },
  } as const;
  expect(mateLineOf({ ...row, view: paused, askLine: asked })).toEqual({
    kind: "paused",
    until: paused.slot.until,
  });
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

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | return deleting ? "deleting" : mateLifeOf(coming); → return mateLifeOf(coming);
it("MN63: A listed Mate's life, the one its menu row, its find in the jump box and its face on a folded group wear, is deleting while its row says it goes off Zerops, before anything of its coming up; breaks: a Mate HQ is deleting wears its conversation's face, or its coming up's, in the jump box and a folded group", () => {
  const coming = { kind: "coming", line: "Setting up…" } as const;
  const failed = { kind: "failed", line: "It did not come.", verb: "try-again" } as const;
  const rows = [
    { name: "it goes while it comes up", deleting: true, coming, life: "deleting" },
    { name: "it goes", deleting: true, coming: undefined, life: "deleting" },
    { name: "its coming up failed", deleting: false, coming: failed, life: "failed" },
    { name: "it comes up", deleting: false, coming, life: "coming" },
    { name: "nothing comes or goes", deleting: false, coming: undefined, life: "up" },
  ] as const;
  for (const row of rows) {
    const life = mateRowLife(row.deleting, row.coming);
    expect({ name: row.name, life }).toEqual({ name: row.name, life: row.life });
  }
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | : { ...line, off }; → : { kind: "stop", text: off.said, off };
it("MN-OFF: A Mate that is stopped or does not answer keeps its last message on its row, and its row's end says it is off in its time's place; with no message known its line says the state, and a Mate stopping still says so; breaks: a row reads Stopped where its last message stands, as if the Mate had said it", () => {
  const said = {
    kind: "words",
    text: "Draft #6 is ready.",
    tone: "muted",
    lastKnown: true,
  } as const;
  const line = (reply: typeof said | undefined, more: Partial<Parameters<typeof mateLineOf>[0]>) =>
    mateLineOf({
      view: { state: "idle", reply, slot: { kind: "age" } },
      askLine: undefined,
      outsideHq: false,
      noContainer: false,
      mine: true,
      ...more,
    });
  for (const [off, more] of [
    ["stopped", { stop: "stopped" }],
    ["not-answering", { notAnswering: true }],
  ] as const) {
    expect(line(said, more)).toMatchObject({ kind: "reply", tone: "muted", off: { kind: off } });
    expect(line(undefined, more)).toMatchObject({ kind: "stop", off: { kind: off } });
    expect(
      mateRowTime({
        view: { state: "idle", slot: { kind: "age" } },
        at: "2026-12-04T13:00:00.000Z",
        automated: undefined,
        off: line(said, more).off,
      }).slot,
    ).toMatchObject({ kind: "off", off: { kind: off } });
  }
  expect(line(said, { stop: "stopping" })).toMatchObject({ kind: "stop" });
  expect(line(said, { stop: "stopping" }).off).toBeUndefined();
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | (stoppedBy === undefined ? {} : { stoppedBy }) → {}
it("MN-STOPPEDBY: A stopped Mate's row says who stopped it and since when in the words of its end mark, and in its line where no message is known, but not of a Mate starting again; breaks: the owner finds in the menu that the Mate is stopped and has to ask everybody who did it", () => {
  const at = "2026-12-26T13:14:00Z";
  const row = (stop: "stopped" | "starting") =>
    mateLineOf({
      view: { state: "idle", reply: undefined, slot: { kind: "none" } },
      askLine: undefined,
      outsideHq: false,
      noContainer: false,
      mine: true,
      stop,
      stoppedBy: { by: "Dispo", at },
    });
  expect(row("stopped")).toMatchObject({
    kind: "stop",
    text: "Stopped by Dispo",
    off: { said: "Stopped", stoppedBy: { by: "Dispo", at } },
  });
  expect(row("starting").off).toBeUndefined();
});

// witness: apps/web/src/zerops/mateMoments.logic.ts | if (mateUpdateRunning(live)) return true; → if (mateUpdateRunning(undefined)) return true;
it("MN-SELFUPDATE: A connected Mate whose release loader says a new version takes over reads updating on its row, its face and its page, an update it took by itself with no press included, and reads so no longer once its loader is idle; breaks: the menu says the Mate runs while it drains and restarts into a new version", () => {
  const word = (phase: "exiting" | "committing" | "idle") => ({
    installed: "0.16.555",
    latest: "0.16.556",
    available: true,
    checkedAt: "2026-12-11T10:00:00Z",
    loader: { phase, policy: "auto" as const, enabled: true, waiting: {}, requests: [] },
  });
  expect(
    (["exiting", "committing", "idle"] as const).map((phase) => mateUpdating(null, word(phase))),
  ).toEqual([true, true, false]);
});

// witness: apps/web/src/zerops/mateMoments.logic.ts | if (state?.level !== "restarting" || container?.overdue === true) return undefined; → if (state?.level !== "restarting") return undefined;
it("MN67: A Mate restarting reads restarting on its row and card for the whole restart, after its socket to the tab is gone and over its sign-in line, and past the restart's cap no longer does; breaks: the row says it for three seconds on the Mate's page and never from the overview", () => {
  const key = "p1:s1" as TargetKey;
  const at = (ms: number) => ({ wall: ms, mono: ms });
  const step = (machine: ContainerMachine, event: ContainerEvent, ms: number) =>
    transitionContainer(machine, event, { now: at(ms), watched: true }).state;
  const second = (machine: ContainerMachine) =>
    mateLineOf({
      view: { state: "idle", reply: undefined, slot: { kind: "none" } },
      askLine: { kind: "sign-in", text: "Sign it in", waitsOnViewer: true },
      away: mateAwaySaid(new Map([[key, machine]]), key),
      outsideHq: false,
      noContainer: false,
      mine: true,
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

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (input.away !== undefined && input.stop === undefined) → if (input.away !== undefined)
it("MN-STOP-OVER-AWAY: A Mate whose computer stops, is off or starts says so while HQ still reads its closed link as a restart; breaks: a Mate somebody just stopped reads Restarting… for a minute", () => {
  const second = (stop: "stopping" | "stopped" | "starting" | undefined) =>
    mateLineOf({
      view: { state: "idle", reply: undefined, slot: { kind: "none" } },
      askLine: undefined,
      away: "restarting",
      stop,
      outsideHq: false,
      noContainer: false,
      mine: true,
      change: undefined,
    });
  expect(second(undefined).kind).toBe("restarting");
  expect(second("stopping").kind).toBe("stop");
  expect(second("starting").kind).toBe("stop");
  expect(second("stopped")).toMatchObject({ kind: "stop", text: "Stopped" });
});

// witness: apps/web/src/zerops/mateMoments.logic.ts | return reachabilityChange(reachability) === "updating"; → return reachability?.kind === "ready" && reachabilityChange(reachability) === "updating";
it("MN-UPDATELINK: The Mate page shows a link's update with or without a socket until the deadline passes.", () => {
  const local = { level: "updating", overdue: false } as const;
  const announced = { level: "restarting", by: "update", overdue: false } as const;
  const cases: ReadonlyArray<readonly [Reachability, boolean]> = [
    [{ kind: "ready", notice: local }, true],
    [{ kind: "container", container: local }, true],
    [{ kind: "container", container: announced }, true],
    [{ kind: "ready", notice: { ...local, overdue: true } }, false],
    [{ kind: "container", container: { ...local, overdue: true } }, false],
    [{ kind: "container", container: { ...announced, by: "announced" } }, false],
  ];
  for (const [link, updating] of cases) expect(mateUpdating(link, null)).toBe(updating);
});

// witness: apps/web/src/zerops/mateMoments.logic.ts | return containerChangeOf(state); → return state.level;
it("MN-UPDATING: A Mate its release loader switches to a new version in place reads Updating… on its row and card, and a Restart its person pressed reads Restarting…; breaks: every version update says the Mate is restarting", () => {
  const key = "p1:s1" as TargetKey;
  const at = (ms: number) => ({ wall: ms, mono: ms });
  const step = (machine: ContainerMachine, event: ContainerEvent, ms: number) =>
    transitionContainer(machine, event, { now: at(ms), watched: true }).state;
  const second = (machine: ContainerMachine) =>
    mateLineOf({
      view: { state: "idle", reply: undefined, slot: { kind: "none" } },
      askLine: undefined,
      away: mateAwaySaid(new Map([[key, machine]]), key),
      outsideHq: false,
      noContainer: false,
      mine: true,
      change: undefined,
    });
  const linked = step(initialContainer(), { type: "LINK", connected: true }, 1);
  const updating = step(linked, { type: "LINK", connected: false, mateClosed: "update" }, 2);
  expect(second(updating)).toEqual({ kind: "updating", text: "Updating…" });
  const pressed = step(
    linked,
    { type: "INTENT", intent: { kind: "restart", since: at(2), initAt: "2026-11-23T10:00:00Z" } },
    2,
  );
  expect(second(pressed)).toEqual({ kind: "restarting", text: "Restarting…" });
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

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts |     view.askedByMate === true || view.askedByTask === true || view.askedByNotice === true →     view.askedByTask === true || view.askedByNotice === true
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
      view: mateRowView(
        rowAgentActivity(row, EnvironmentId.make("env-1"), undefined, reading),
        "idle",
      ),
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

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts |     view.askedByMate === true || view.askedByTask === true || view.askedByNotice === true →     view.askedByMate === true || view.askedByNotice === true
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
      view: mateRowView(
        rowAgentActivity(row, EnvironmentId.make("env-1"), undefined, reading),
        "idle",
      ),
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

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts |     view.askedByMate === true || view.askedByTask === true || view.askedByNotice === true →     view.askedByMate === true || view.askedByTask === true
it("MN-NOTICE-NOBODY: A Mate's row whose latest ask is HQ's notice to it says the notice with nobody's name before it; breaks: the row reads \"You: Preview build failed\" as though the person had written HQ's notice", () => {
  const row = Schema.decodeUnknownSync(ConversationRow)({
    conversationId: "main",
    agent: null,
    revision: { environmentId: "env-1", epoch: 1, seq: 4 },
    state: { kind: "idle" },
    activeRunId: null,
    latestRun: null,
    subject: "Preview build failed with #7",
    subjectNotice: true,
    snippet: null,
    at: 1_000,
    askedAt: null,
  });
  const line = mateRowAskLine({
    view: mateRowView(
      rowAgentActivity(row, EnvironmentId.make("env-1"), undefined, reading),
      "idle",
    ),
    signIn: undefined,
    draft: undefined,
    sent: undefined,
    deleting: false,
    read: true,
    asker: mateAsker({ called: "Ana", isViewer: true }),
  });
  expect(line).toEqual({ kind: "ask", text: "Preview build failed with #7", by: undefined });
});

// witness: packages/client-runtime/src/data/projections/mate/agentActivity.ts | ...(thread.latestUserMessagePreview?.from === "task" ? { askedByTask: true as const } : {}), → ...({}),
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
      view: mateRowView(threadAgentActivity(each, undefined, reading), "idle"),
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

// witness: packages/client-runtime/src/data/projections/mate/agentActivity.ts |     ...(thread.latestUserMessagePreview?.from === "notice" →     ...(thread.latestUserMessagePreview?.from === "nobody"
it("MN-NOTICE-THREAD: A Mate's row read off the thread its page follows says HQ's notice with nobody's name before it, as its row from the list does; breaks: the menu reads \"You: #8 changed after its checks failed\" as though the person had written it", () => {
  const thread = {
    id: "main",
    environmentId: "env-1",
    title: "#8 changed after its checks failed",
    interactionMode: "default",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    session: null,
    latestTurn: null,
    latestUserMessageAt: "2026-11-28T20:00:00.000Z",
    latestUserMessagePreview: { text: "#8 changed after its checks failed", from: "notice" },
  } as unknown as AgentActivityThread;
  expect(
    mateRowAskLine({
      view: mateRowView(threadAgentActivity(thread, undefined, reading), "idle"),
      signIn: undefined,
      draft: undefined,
      sent: undefined,
      deleting: false,
      read: true,
      asker: mateAsker({ called: "Ana", isViewer: true }),
    }),
  ).toEqual({ kind: "ask", text: "#8 changed after its checks failed", by: undefined });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts |   return input.limit ? "Provider limit" : mateDotLabel(input.dot); →   return mateDotLabel(input.dot);
it("MN475: The Mate's dot says its own word to a screen reader, Failed where it stopped, and a provider limit says so; never its Work's step, which its line and count say; breaks: the row's accessible name reads a third version of the line", () => {
  expect([
    mateRowDotLabel({ dot: "failed", limit: false }),
    mateRowDotLabel({ dot: "attention", limit: true }),
    mateRowDotLabel({ dot: undefined, limit: false }),
  ]).toEqual(["Failed", "Provider limit", undefined]);
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | reply: ask === undefined && state !== "failed" ? undefined : reply, → reply: ask === undefined ? undefined : reply,
it("MN531: A Mate whose run broke off before anyone asked it anything says on its menu row the line its card says, never Nothing asked yet; breaks: the menu reads Nothing asked yet beside a card that says its work stopped (2026-12-08)", () => {
  const row = Schema.decodeUnknownSync(ConversationRow)({
    conversationId: "main",
    agent: null,
    revision: { environmentId: "env-1", epoch: 1, seq: 4 },
    state: { kind: "failed", errorLine: "The Mate restarted. The run was cut and not continued." },
    activeRunId: null,
    runStatus: "ready",
    latestRun: {
      id: "main/r/2",
      end: {
        kind: "cut-by-restart",
        continuedBy: null,
        restart: { cause: "restarted", at: "2026-11-16T22:16:57.620Z" },
        notContinued: "its question waits for your answer",
      },
      endedAt: 2_000,
      turnState: "interrupted",
    },
    subject: null,
    snippet: "I'm checking once more before deciding the next step.",
    at: 2_000,
    askedAt: null,
  });
  const activity = rowAgentActivity(row, EnvironmentId.make("env-1"), undefined, reading);
  const view = mateRowView(activity, "idle", "Dax");
  const card = mateStateChip({
    name: "Dax",
    operation: undefined,
    stop: undefined,
    running: true,
    working: false,
    needsInput: false,
    signIn: UNKNOWN_MATE_SIGN_IN,
    failedRun: activity,
  });
  expect({
    menu: view.reply?.kind === "words" ? view.reply.text : view.reply,
    askLine: mateRowAskLine({
      view,
      signIn: undefined,
      draft: undefined,
      sent: undefined,
      deleting: false,
      read: true,
      asker: mateAsker({ called: "Ana", isViewer: true }),
    }),
  }).toEqual({ menu: card.row?.text, askLine: undefined });
});

/** A Mate's conversation as its row reads it, for the line cases below. */
const lineActivity = (extra: Partial<ZeropsAgentActivity>): ZeropsAgentActivity => ({
  threadId: ThreadId.make("main"),
  threadKey: "env:main",
  kind: "idle",
  status: null,
  face: "idle",
  subject: "Make the header blue",
  task: "Make the header blue",
  at: "2026-12-11T10:00:00.000Z",
  unread: false,
  snippet: "The header is blue now.",
  pausedUntil: undefined,
  ...extra,
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts |       return view(said("ink")); →       return view(activity.question === undefined ? said("ink") : { kind: "words", text: activity.question, tone: "ink" });
it("MN-LINEASK: A Mate that waits on its person says its last message on its menu line, never what it asks, which its face, its card and Needs you say; breaks: a Board put reads \"Put on board: …\" on the closed menu and the Mate's last words on the conversation's own page", () => {
  const waiting = lineActivity({
    kind: "input",
    face: "needs",
    question: "Put on board: Weekly newsletter",
  });
  expect(mateRowView(waiting, "needs").reply).toEqual({
    kind: "words",
    text: "The header is blue now.",
    tone: "ink",
  });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts |             : { kind: "words", text: words, tone: "muted" }, →             : { kind: "pending" },
it("MN-RUNWORDS: A Mate at work with no step relayed says its own last words where they came after the latest ask, and holds the line for words to come where the person asked last; breaks: a run nobody asked for, a crew's report, reads an old task's brief as the line", () => {
  const working = { kind: "working", face: "working" } as const;
  expect(mateRowView(lineActivity(working), "working").reply).toEqual({
    kind: "words",
    text: "The header is blue now.",
    tone: "muted",
  });
  expect(
    mateRowView(lineActivity({ ...working, snippet: undefined, awaitingWords: true }), "working")
      .reply,
  ).toEqual({ kind: "pending" });
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts |   if (reply?.kind === "live" && reply.runsOn === true) return { kind: "reply", tone: undefined }; →   if (reply?.kind === "live" && reply.runsOn === true && askLine === undefined) return { kind: "reply", tone: undefined };
it("MN-RUNSON: A Mate whose turn ended while its subagent works on names that subagent's work on its menu line, from the same server words the conversation's band reads, with the work's clock; breaks: the row reads the person's own ask for the minutes a subagent works (R10, Lux 12-12)", () => {
  const helping = lineActivity({
    kind: "working",
    face: "working",
    waitsOnHelpers: true,
    runSince: "2026-12-12T19:30:08.000Z",
    backgroundWork: {
      items: [
        { title: "Per-file review", of: "helper", since: Date.parse("2026-12-12T19:30:08.000Z") },
      ],
      count: 1,
      helpers: 1,
    },
  });
  const view = mateRowView(helping, "working");
  expect(view.reply).toEqual({
    kind: "live",
    runsOn: true,
    words: "Waiting for its subagent: Per-file review",
  });
  expect(view.slot).toEqual({ kind: "clock", since: "2026-12-12T19:30:08.000Z" });
  expect(
    mateLineOf({
      outsideHq: false,
      noContainer: false,
      mine: true,
      view,
      askLine: { kind: "ask", text: "Make the header blue", by: "You" },
    }),
  ).toEqual({ kind: "reply", tone: undefined });
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts |         return view({ kind: "live", runsOn: true, words: STOPPING_WORDS }, clock); →         return view({ kind: "live", words: STOPPING_WORDS }, clock);
it("MN-STOPPINGLINE: A Mate whose Stop is in force says Stopping… on its menu line, over what the person asked it; breaks: after the Stop the row still reads the person's own ask, as if nothing was pressed", () => {
  const stopping = lineActivity({
    kind: "working",
    face: "working",
    stopping: true,
    snippet: undefined,
    runSince: "2026-12-29T19:30:08.000Z",
  });
  const view = mateRowView(stopping, "working");
  expect(view.reply).toEqual({ kind: "live", runsOn: true, words: "Stopping…" });
  expect(view.slot).toEqual({ kind: "clock", since: "2026-12-29T19:30:08.000Z" });
  expect(
    mateLineOf({
      outsideHq: false,
      noContainer: false,
      mine: true,
      view,
      askLine: { kind: "ask", text: "Make the header blue", by: "You" },
    }),
  ).toEqual({ kind: "reply", tone: undefined });
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts |   if (askLine?.kind === "ask" && askLine.sent === true) return { kind: "ask" }; →   if (askLine?.kind === "ask" && askLine.sent === true && reply === undefined) return { kind: "ask" };
it("MN-SENTLAST: What this browser just sent stands as the menu line over the reply it answers, before its conversation catches up; breaks: on each send the line flashes back to the Mate's previous reply", () => {
  const row = { outsideHq: false, noContainer: false, mine: true } as const;
  const words = { kind: "words", text: "Done.", tone: "muted" } as const;
  const view = { state: "idle", reply: words, slot: { kind: "age" } } as const;
  expect([
    mateLineOf({ ...row, view, askLine: { kind: "ask", text: "Ship it", by: "You", sent: true } }),
    mateLineOf({ ...row, view, askLine: { kind: "ask", text: "Ship it", by: "You" } }),
  ]).toEqual([{ kind: "ask" }, { kind: "reply", tone: "muted" }]);
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts |       ? mateTaskLine(task) →       ? `${mateTaskLine(task)} · working`
it('MN-AUTOLINE: An automated Mate\'s menu line is its last message where it has one, else its task\'s title alone, never where the work stands or how many changes wait; breaks: a row reads "4 changes open" beside its count of 4, or "… · building"', () => {
  const row = { outsideHq: false, noContainer: false, mine: true } as const;
  const automated = mateAutomation({
    automated: true,
    task: { title: "Gift wrapping", done: true, pullRequest: { number: 4, state: "open" } },
  })!;
  const words = { kind: "words", text: "Sorted.", tone: "muted" } as const;
  const at = (reply: typeof words | undefined) =>
    mateLineOf({
      ...row,
      automated,
      view: { state: "idle", reply, slot: { kind: "age" } },
      askLine: undefined,
    });
  expect([at(words), at(undefined)]).toEqual([
    { kind: "reply", tone: "muted" },
    { kind: "task", text: "Gift wrapping", on: false },
  ]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (input.motion !== undefined && (view.state === "idle" || view.state === "unread")) → if (false)
it("MN-MOTION: At rest, a Mate's menu line names its own change on its way in its step's word, #3 checking, over a sentence it said before the press; at work, asking or broken it is the Mate's own line; breaks: the row keeps reading The page is ready in Draft #3 while the change is being checked", () => {
  const change = {
    title: "Colours",
    word: "checking",
    tone: "busy",
    number: 3,
    asks: false,
    failed: false,
  } as const;
  const row = { outsideHq: false, noContainer: false, mine: true, change } as const;
  const reply = { kind: "words", text: "The page is ready in Draft #3", tone: "muted" } as const;
  const line = (state: "idle" | "unread" | "needs", more = {}) =>
    mateLineOf({
      ...row,
      view: { state, reply, slot: { kind: "age" } },
      askLine: undefined,
      ...more,
    });
  expect([
    line("idle"),
    line("unread"),
    line("needs").kind,
    line("idle", { change: { ...change, tone: "quiet" } }).kind,
    line("idle", { change: { ...change, word: "GitHub checks running" } }),
  ]).toEqual([
    { kind: "motion", text: "#3 checking" },
    { kind: "motion", text: "#3 checking" },
    "reply",
    "reply",
    { kind: "motion", text: "#3 GitHub checks running" },
  ]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts |     own || crew.works === undefined || view.slot.kind === "paused" →     crew.works === undefined || view.slot.kind === "paused"
it("MN-CREWFACE: A Mate's face and clock in the menu read it and its crews: what needs the reader, then what works, then its own; its own run's clock while it works, else its crew's while one works, its pause's time kept; nothing of its crews before its own state is read or while it is not up; breaks: a Mate whose three builders work reads at rest, or its clock jumps to the crew's while its own run counts", () => {
  const view = (
    state: MateRowView["state"],
    face: MateRowView["face"],
    slot: MateRowView["slot"],
  ): MateRowView => ({
    state,
    face,
    slot,
    dot: undefined,
    unseen: false,
    strongName: false,
    ask: "Split the checkout",
    reply: undefined,
  });
  const resting = view("idle", "idle", { kind: "age" });
  const working = view("working", "working", { kind: "clock", since: "2026-12-21T10:00:00.000Z" });
  const asking = view("needs", "needs", { kind: "age" });
  const paused = view("paused", "sleep", { kind: "paused", until: "2026-12-21T13:00:00.000Z" });
  const works = { asks: false, works: "2026-12-21T09:00:00.000Z" };
  const asks = { asks: true, works: undefined };
  const still = { asks: false, works: undefined };
  const cases = [
    ["at rest, a crew works", resting, works, true, "up", "working", "2026-12-21T09:00:00.000Z"],
    ["at rest, a crew asks", resting, asks, true, "up", "needs", "age"],
    ["at rest, its crews still", resting, still, true, "up", "idle", "age"],
    ["at work, a crew works", working, works, true, "up", "working", "2026-12-21T10:00:00.000Z"],
    ["at work, a crew asks", working, asks, true, "up", "needs", "2026-12-21T10:00:00.000Z"],
    ["asking, a crew works", asking, works, true, "up", "needs", "2026-12-21T09:00:00.000Z"],
    ["paused, a crew works", paused, works, true, "up", "working", "paused"],
    ["its state unread", resting, works, false, "up", "idle", "age"],
    ["being deleted", resting, works, true, "deleting", "idle", "age"],
  ] as const;
  for (const [what, own, crew, known, life, face, slot] of cases) {
    const joined = mateWithCrews(own, crew, known, life);
    expect({
      what,
      face: joined.face,
      slot: joined.slot.kind === "clock" ? joined.slot.since : joined.slot.kind,
    }).toEqual({ what, face, slot });
  }
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts |   if (!(at > (input.ownAt ?? Number.NEGATIVE_INFINITY))) return undefined; →   if (!(at >= (input.ownAt ?? Number.NEGATIVE_INFINITY))) return undefined;
it("MN-CREWLINE: A Mate's menu line says its crewmates' newest words, led by whose they are, where they came after its own words at rest, its own winning a tie; its question to the reader, a run that broke off, its own run, the person's own last words and a sign-in keep their place; breaks: the row reads the Mate's hour-old reply while its crew reports, or a crew's chatter covers the question the Mate asks", () => {
  const row = { outsideHq: false, noContainer: false, mine: true } as const;
  const words = (tone: "muted" | "ink" | "failed") =>
    ({ kind: "words", text: "I set the crew on it.", tone }) as const;
  const own = Date.parse("2026-12-21T10:00:00.000Z");
  const said = (at: string) => ({ name: "Titus", words: "The address step validates now.", at });
  const newer = said("2026-12-21T10:05:00.000Z");
  const asked = { kind: "ask", text: "Split the checkout", by: "You" } as const;
  const signIn = {
    kind: "sign-in",
    text: "Waiting for your sign-in",
    waitsOnViewer: true,
  } as const;
  const crewLine = { kind: "crew", ...newer };
  const cases = [
    ["its words at rest, the crew's newer", "idle", words("muted"), undefined, newer, crewLine],
    ["its words unread, the crew's newer", "unread", words("muted"), undefined, newer, crewLine],
    [
      "its words, the crew's as old",
      "idle",
      words("muted"),
      undefined,
      said("2026-12-21T10:00:00.000Z"),
      { kind: "reply", tone: "muted" },
    ],
    [
      "its words, the crew's older",
      "idle",
      words("muted"),
      undefined,
      said("2026-12-21T09:55:00.000Z"),
      { kind: "reply", tone: "muted" },
    ],
    ["its question", "needs", words("ink"), undefined, newer, { kind: "reply", tone: "ink" }],
    [
      "its run broke off",
      "failed",
      words("failed"),
      undefined,
      newer,
      { kind: "reply", tone: "failed" },
    ],
    [
      "its own run on",
      "working",
      { kind: "live", words: "Editing a file" },
      asked,
      newer,
      { kind: "ask" },
    ],
    ["the person wrote last", "idle", undefined, asked, newer, { kind: "ask" }],
    ["its sign-in", "idle", words("muted"), signIn, newer, { kind: "sign-in" }],
  ] as const;
  for (const [what, state, reply, askLine, crewSaid, line] of cases) {
    expect({
      what,
      line: mateLineOf({
        ...row,
        view: { state, reply, slot: { kind: "age" } },
        askLine,
        asks: state === "needs",
        crewSaid,
        ownAt: own,
      }),
    }).toEqual({ what, line });
  }
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | if (refusedOver(standing.failure, nowMs)) return undefined; →
it("MN-STOP-REFUSED-OVER: A stop HQ refused with nothing written is said for five minutes, then its Mate reads as it stands, while a stop that broke midway stays said; breaks: a running Mate reads Not stopped for good", () => {
  const at = "2026-12-27T05:11:57.180Z";
  const said = (code: string, minutes: number) =>
    mateProjectChangeLine(
      {
        kind: "mate_stop",
        open: false,
        standing: {
          kind: "failed",
          failure: { step: "read", origin: "hq", code, zerops: null, processId: null, at },
        } as never,
      },
      Date.parse(at) + minutes * 60_000,
    )?.label;
  expect(said("busy", 4)).toBe("Not stopped");
  expect(said("busy", 5)).toBeUndefined();
  expect(said("busy_partway", 60)).toBe("Stop failed");
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | standing.failure.code === "busy" ? words.refused → standing.failure.code === "none" ? words.refused
it("MN-STOP-REFUSED: A Mate's stop HQ refused with nothing written reads Not stopped, and one that began and failed reads Stop failed; breaks: a refused press reads as a stop that broke halfway", () => {
  const said = (code: string) =>
    mateProjectChangeLine(
      {
        kind: "mate_stop",
        open: false,
        standing: {
          kind: "failed",
          failure: { step: "read", origin: "hq", code, zerops: null, processId: null, at: null },
        } as never,
      },
      0,
    );
  expect(said("busy")).toMatchObject({ label: "Not stopped" });
  expect(said("busy")?.text).not.toContain("failed");
  expect(said("busy_partway")).toMatchObject({ label: "Stop failed" });
});
