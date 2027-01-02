import {
  ConversationId,
  ConversationRow,
  mateMessageNoticeHeading,
  type MateMessageItem,
  RequestId,
  runId,
  type RunEnd,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { QUESTION_WAITS } from "../domain/decide.restart.ts";
import { attributedLine, conversationRowOf, restartLine } from "./conversationRow.ts";
import type { ConversationView, ViewRequest, ViewRun } from "./conversationView.ts";

const c = ConversationId.make("mate");
const ana = { kind: "person", subject: "zerops:ana" } as const;
/** A token shaped like GitHub's, made from parts. */
const token = ["ghp", "_", "Q".repeat(12), "7".repeat(12)].join("");
const revision = { environmentId: "env-1", epoch: 7 };

function run(n: number, patch: Partial<ViewRun> = {}): ViewRun {
  return {
    id: runId(c, n),
    ordinal: n,
    state: "running",
    trigger: { kind: "wake", cause: "standup", wakeId: null },
    principal: ana,
    end: null,
    endSource: null,
    queuedAt: 100,
    admittedAt: 110,
    startedAt: 120,
    endedAt: null,
    unresponsiveSince: null,
    ...patch,
  };
}

function ended(n: number, end: RunEnd): ViewRun {
  return run(n, { state: "ended", end, endSource: "agent", endedAt: 500 });
}

function view(patch: Partial<ConversationView> = {}): ConversationView {
  return {
    conversationId: c,
    seq: 42,
    agent: {
      instanceId: "claudeAgent",
      driver: "claudeAgent",
      model: "m1",
      profile: { kind: "mate" },
    },
    archived: false,
    createdAt: 1,
    updatedAt: 900,
    activeRun: null,
    leases: [],
    queued: [],
    lastEnded: null,
    pausedUntil: null,
    openRequests: [],
    lastPerson:
      patch.lastPerson === undefined
        ? { text: "Deploy the api\nthen tell me", at: 100 }
        : patch.lastPerson,
    // What the person typed: their latest message, unless a case says a page sent it.
    lastAsked:
      patch.lastAsked === undefined
        ? patch.lastPerson === undefined
          ? { text: "Deploy the api\nthen tell me", at: 100 }
          : patch.lastPerson
        : patch.lastAsked,
    // The latest ask whoever made it: the person's, unless a case says another Mate asked since.
    latestAsk:
      patch.latestAsk !== undefined
        ? patch.latestAsk
        : patch.lastAsked === undefined
          ? patch.lastPerson === undefined
            ? { text: "Deploy the api\nthen tell me", at: 100 }
            : patch.lastPerson
          : patch.lastAsked,
    awaits: [],
    lastAgent: { text: `Deployed, pushed with ${token}.`, at: 400 },
    liveCall: null,
    background: null,
    about: [],
    ...patch,
  };
}

function request(ask: ViewRequest["ask"]): ViewRequest {
  return { id: RequestId.make("q1"), runId: runId(c, 1), at: 300, ask, answerable: true };
}

/** The agent asked the person for a value only they have. */
const stripeAsk: ViewRequest["ask"] = {
  kind: "vault",
  key: "STRIPE_SECRET_KEY",
  scope: { kind: "shared" },
  sensitive: true,
  reason: "Stripe charges cards.",
};

const stageSecret: ViewRequest["ask"] = {
  kind: "secret",
  key: "STRIPE_SECRET_KEY",
  scope: { kind: "service", hostname: "app" },
  reason: null,
  environment: { kind: "stage", projectId: "p-stage", name: "Stage" },
};

const helperWork = { title: "Review the diff", of: "helper", since: 450 } as const;

function job(title: string, since: number) {
  return { title, of: "mate", since } as const;
}

function cut(patch: Partial<Extract<RunEnd, { kind: "cut-by-restart" }>> = {}) {
  return {
    kind: "cut-by-restart" as const,
    continuedBy: null,
    words: "The server restarted at 2026-10-07T10:00:00.000Z.",
    ...patch,
  };
}

function stateOf(patch: Partial<ConversationView>) {
  return conversationRowOf(view(patch), revision).state;
}

// witness: apps/server/src/engine/read/conversationRow.ts | const words = rowText(messagePreviewText(line)); → const words = rowText(line);
it("RS4: A conversation's row is named by the first line of its latest ask that has words once its markdown is read, a rule or a code fence having none and a message of pictures alone reading as their count, never by a request a page sent for the person", () => {
  const typed = { text: "Build the tea catalog", at: 100 };
  const fromPanel = { text: "Open crew ports on appdev", at: 200 };
  const picture = [{ type: "image", mimeType: "image/png" }] as const;
  const rows: ReadonlyArray<[string, Partial<ConversationView>, string | null]> = [
    ["the person's latest message", {}, "Deploy the api"],
    ["typed beside a page's request", { lastPerson: fromPanel, lastAsked: typed }, typed.text],
    ["only a page's request", { lastPerson: fromPanel, lastAsked: null }, null],
    [
      "a picture and words",
      {
        lastPerson: {
          text: "[Picture 1]\nEngine check 9: what number is in the picture?",
          attachments: picture,
          at: 800,
        },
      },
      "Engine check 9: what number is in the picture?",
    ],
    [
      "a picture alone",
      { lastPerson: { text: "[Picture 1]", attachments: picture, at: 800 } },
      "1 image",
    ],
    [
      "words in markdown",
      { lastPerson: { text: "Deploy **the api**", attachments: [], at: 800 } },
      "Deploy the api",
    ],
    [
      "a rule before the words",
      { lastPerson: { text: "---\nDeploy the api", attachments: [], at: 800 } },
      "Deploy the api",
    ],
    [
      "a code fence before the words",
      { lastPerson: { text: "```sh\nnpm run build\n```", attachments: [], at: 800 } },
      "npm run build",
    ],
  ];
  for (const [name, patch, subject] of rows) {
    expect(conversationRowOf(view(patch), revision).subject, name).toBe(subject);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | view.lastAgent !== null && view.latestAsk !== null && view.lastAgent.at < view.latestAsk.at → view.lastAgent !== null && view.latestAsk !== null && view.lastAgent.at > view.latestAsk.at
it("RS5: A row's snippet is the agent's latest words with their credentials masked, and none when those words came before the latest ask", () => {
  const asked = { text: "Add a print button to each tea's page", at: 100 };
  for (const [lastAgent, snippet] of [
    [{ text: "The tea catalog is live.", at: 400 }, "The tea catalog is live."],
    [{ text: "The shop front is built.", at: 50 }, null],
  ] as const) {
    const row = conversationRowOf(
      view({
        lastPerson: asked,
        lastAsked: asked,
        lastAgent,
        lastEnded: ended(2, { kind: "stopped", by: ana }),
      }),
      revision,
    );
    expect(row.snippet, lastAgent.text).toBe(snippet);
  }

  const masked = conversationRowOf(view(), revision).snippet;
  expect(masked).toMatch(/^Deployed, pushed with /u);
  expect(masked).not.toContain(token);
});

// witness: apps/server/src/engine/read/conversationRow.ts |     ...(liveStep === undefined ? {} : { liveStep }), →     ...(liveStep === undefined ? {} : {}),
it("RS-CREWSTEP: A conversation's row says what its run on does this moment: the call it makes, by its tool and the file, search or command it names with credentials masked; between two calls a crewmate's says thinking and a person's says nothing, so its reader keeps the step before, and one with no run on says none; breaks: a crew's card or a Mate's menu row says for an hour that it works and nothing of what it does", () => {
  const at = "1970-01-01T00:00:00.300Z";
  const crewmate = {
    instanceId: "claudeAgent",
    driver: "claudeAgent",
    model: "m1",
    profile: { kind: "crewmate", id: "pip", name: "Pip" },
  } as const;
  const edits = {
    step: "edit",
    tool: "Edit",
    words: null,
    shows: { toolName: "Edit", input: { file_path: "src/swing.ts", old_string: "a" } },
    at: 300,
  };
  const step = (patch: Partial<ConversationView>) =>
    conversationRowOf(view(patch), revision).liveStep;
  const on = { agent: crewmate, activeRun: run(1) };
  expect([
    step({ ...on, liveCall: edits }),
    step({
      ...on,
      liveCall: {
        ...edits,
        step: "command",
        tool: "shell",
        shows: { item: { command: `deploy ${token}` } },
      },
    }),
    step({ ...on, liveCall: null })?.kind,
    step({ activeRun: run(1), liveCall: edits })?.kind,
    step({ activeRun: run(1), liveCall: null }),
    step({ agent: crewmate, activeRun: null, liveCall: null }),
  ]).toEqual([
    {
      kind: "calls",
      since: at,
      calls: [
        {
          id: `${run(1).id}.call`,
          activityKind: "tool.updated",
          itemType: "file_change",
          title: "Edit",
          toolName: "Edit",
          input: { file_path: "src/swing.ts" },
          startedAt: at,
        },
      ],
    },
    expect.objectContaining({
      calls: [expect.objectContaining({ command: expect.not.stringContaining(token) })],
    }),
    "thinking",
    "calls",
    undefined,
    undefined,
  ]);
});

// witness: apps/server/src/engine/read/conversationRow.ts | messageWords(maskSecrets(answer.text)) → answer.text
it("RS30: A conversation row quotes an answer as plain words before cutting it to fit", () => {
  const path = `/home/zerops/${"project/".repeat(40)}checkout.png`;
  const text = `![Checkout screenshot](${path}) [Test guide](https://example.com/guide) **Ready** ![](${path})\npassword: \`sample with spaces\``;
  const row = conversationRowOf(view({ lastAgent: { text, at: 400 } }), revision);

  expect(row.snippet).toBe("Checkout screenshot Test guide Ready a picture password: ••••••");
});

// witness: apps/server/src/engine/read/conversationRow.ts | said?.heldBriefRunId === latest.id && → said?.heldBriefRunId !== latest.id &&
it("RS-BRIEFREFUSED: An idle row explains why a held task could not start only when the login refusal belongs to its brief", () => {
  const task = { kind: "board", putBy: "u", title: "Count the entries" } as const;
  const brief = { task, text: task.title, at: 100, heldBriefRunId: runId(c, 1) };
  const reason = "Nobody is on record for this login.";
  for (const [ask, n, refusal, snippet] of [
    [
      brief,
      1,
      "not-permitted",
      "The task did not start. Only the person signed in to this agent can run it.",
    ],
    [brief, 1, "unrecorded", reason],
    [brief, 2, "not-permitted", null],
    [{ text: "Count the entries", at: 100 }, 1, "not-permitted", null],
  ] as const) {
    const lastEnded = ended(n, {
      kind: "failed",
      reason: refusal === "unrecorded" ? reason : "Another member signed in.",
      next: null,
      admission: { loginId: "login", reason: refusal },
    });
    const row = conversationRowOf(view({ latestAsk: ask, lastEnded, lastAgent: null }), revision);
    expect(row).toMatchObject({
      subject: task.title,
      state: { kind: "idle" },
      runStatus: "ready",
      snippet,
    });
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | if (active !== null && (active.state === "running" || active.state === "waiting")) { → if (active !== null) {
it("RS6: While its run is on the row reads working since the run started, its worked clock from its admission less what it waited on the person, and queued since it was asked while the run is admitted, being sent or waiting its turn", () => {
  const rows: ReadonlyArray<[string, Partial<ConversationView>, unknown]> = [
    [
      "a run is on",
      { activeRun: run(1) },
      { kind: "working", since: 120, workedFrom: 110, waitsOnHelpers: false },
    ],
    [
      "a run on that waited on the person",
      { activeRun: run(1, { waitedMs: 30 }) },
      { kind: "working", since: 120, workedFrom: 140, waitsOnHelpers: false },
    ],
    [
      "a run is being sent",
      { activeRun: run(1, { state: "sending", startedAt: null }) },
      { kind: "queued", since: 100 },
    ],
    [
      "a run waits its turn",
      { queued: [run(2, { state: "queued", queuedAt: 150 })] },
      { kind: "queued", since: 150 },
    ],
  ];
  for (const [name, patch, state] of rows) {
    expect(stateOf(patch), name).toEqual(state);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | const waiting = active ?? (view.archived ? undefined : view.queued[0]); → const waiting = active ?? view.queued[0];
it("RS-ARCHIVEHELD: A message an archive holds is no work: the archived conversation's row reads as it rested before, never queued; breaks: an archived chat reads as taking its message up until someone restores it", () => {
  const held = { queued: [run(2, { state: "queued", queuedAt: 150 })] };
  expect(stateOf({ ...held, archived: true, lastEnded: ended(1, { kind: "completed" }) })).toEqual({
    kind: "idle",
  });
  expect(stateOf(held)).toEqual({ kind: "queued", since: 150 });
});

/** Draft `number` of the Mate's application. */
const d = (number: number) => ({ appId: "app-a", number });

// witness: apps/server/src/engine/read/conversationRow.ts | const aboutOf = (view: ConversationView) => (view.about.length === 0 ? {} : { about: view.about }); → const aboutOf = (_view: ConversationView) => ({});
it("RS-ABOUT: A working row names the Drafts its runs at work are known to work on, while its run runs, while the work it started goes on after it and while a run is due, and none where none is known", () => {
  const after = { lastEnded: ended(1, { kind: "completed" }), work: [helperWork] } as const;
  expect({
    running: stateOf({ activeRun: run(1), about: [d(7)] }),
    working: stateOf({ ...after, background: "working", about: [d(7), d(9)] }),
    due: stateOf({ lastEnded: ended(1, { kind: "completed" }), runDue: true, about: [d(9)] }),
    none: stateOf({ activeRun: run(1) }),
  }).toMatchObject({
    running: { kind: "working", about: [d(7)] },
    working: { kind: "working", about: [d(7), d(9)] },
    due: { kind: "working", about: [d(9)] },
    none: { kind: "working" },
  });
  expect(stateOf({ activeRun: run(1) })).not.toHaveProperty("about");
});

// witness: apps/server/src/engine/read/conversationRow.ts | (request.runId === active?.id || helperWaitsOn(request)), → helperWaitsOn(request),
it("RS7: The row waits on a question or an approval its running turn asks, in the ask's words", () => {
  const rows: ReadonlyArray<[string, Partial<ConversationView>, unknown]> = [
    [
      "a question",
      {
        activeRun: run(1, { state: "waiting" }),
        openRequests: [
          request({
            kind: "question",
            questions: [{ question: "Which region?" }],
            dismissible: true,
          }),
        ],
      },
      { kind: "waiting", on: "question", words: "Which region?" },
    ],
    [
      "an approval",
      {
        activeRun: run(1, { state: "waiting" }),
        openRequests: [
          request({ kind: "approval", requestKind: "command", detail: "rm -rf dist" }),
        ],
      },
      { kind: "waiting", on: "approval", words: "May I run “rm -rf dist”?" },
    ],
  ];
  for (const [name, patch, state] of rows) {
    expect(stateOf(patch), name).toEqual(state);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts |     ...(pause === undefined ? {} : { pause }), →     ...{},
it("RS-PAUSEUNDERASK: A row whose card asks the person something while a usage limit pauses it waits on that ask and keeps the pause: what the runs waiting it out are about, none when none names a Draft, and when it resets; no pause says none; breaks: a rework paused with a value asked of the person offers its Draft's Accept, or loses the time it resumes", () => {
  const asks = {
    lastEnded: ended(1, { kind: "usage-limit", resetsAt: 3_600_000 }),
    openRequests: [request(stripeAsk)],
  };
  const row = (patch: Partial<ConversationView>) => {
    const { state, pause } = conversationRowOf(view({ ...asks, ...patch }), revision);
    return { state: state.kind, pause };
  };
  expect([
    row({ pausedUntil: 3_600_000, pauseAbout: [d(6)] }),
    row({ pausedUntil: "unknown", pauseAbout: [d(6)] }),
    row({ pausedUntil: 3_600_000 }),
    row({ pauseAbout: [d(6)] }),
  ]).toEqual([
    { state: "waiting", pause: { about: [d(6)], resetsAt: 3_600_000 } },
    { state: "waiting", pause: { about: [d(6)], resetsAt: null } },
    { state: "waiting", pause: { about: [], resetsAt: 3_600_000 } },
    { state: "waiting", pause: undefined },
  ]);
});

// witness: apps/server/src/engine/read/conversationRow.ts | const card = cardAsk(view); → const card = active === null ? undefined : cardAsk(view);
it("RS8: A value asked of the person makes the row wait on them in the ask's words once the run that asked ended, and the row reads working while the agent works on", () => {
  const rows: ReadonlyArray<[string, Partial<ConversationView>, unknown]> = [
    [
      "its run ended",
      { lastEnded: ended(1, { kind: "completed" }), openRequests: [request(stripeAsk)] },
      { kind: "waiting", on: "vault", words: "Can you add STRIPE_SECRET_KEY to the vault?" },
    ],
    [
      "a secret for stage, after its run ended",
      { lastEnded: ended(1, { kind: "completed" }), openRequests: [request(stageSecret)] },
      { kind: "waiting", on: "vault", words: "Can you add STRIPE_SECRET_KEY to Stage?" },
    ],
    [
      "the agent works on",
      { activeRun: run(2), openRequests: [request(stripeAsk)] },
      { kind: "working", since: 120, workedFrom: 110, waitsOnHelpers: false },
    ],
  ];
  for (const [name, patch, state] of rows) {
    expect(stateOf(patch), name).toEqual(state);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | request.answerable && → request.answerable !== undefined &&
it("RS9: After its run ended, an approval or a question a helper waits on makes the row wait on the person, while a question asked by message or an ask nobody can answer any more leaves the helpers working", () => {
  const helperAsk = { kind: "approval", requestKind: "command", detail: "wc -l *" } as never;
  const helpersWorking = {
    kind: "working",
    since: 500,
    waitsOnHelpers: true,
    work: { items: [], count: 0, helpers: 0 },
  };
  const rows: ReadonlyArray<[string, ReadonlyArray<ViewRequest>, unknown]> = [
    [
      "a helper's approval",
      [request(helperAsk)],
      { kind: "waiting", on: "approval", words: "May I run “wc -l *”?" },
    ],
    [
      "a question asked by message",
      [
        request({
          kind: "question",
          questions: [{ question: "Which region?" }],
          dismissible: true,
        }),
      ],
      helpersWorking,
    ],
    [
      "an ask nobody can answer any more",
      [{ ...request(helperAsk), answerable: false }],
      helpersWorking,
    ],
  ];
  for (const [name, openRequests, state] of rows) {
    expect(
      stateOf({ lastEnded: ended(1, { kind: "completed" }), background: "working", openRequests }),
      name,
    ).toEqual(state);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | if (view.pausedUntil !== null) { → if (typeof view.pausedUntil === "number") {
it("RS10: A usage limit holding the queue reads paused, its pause saying when it resets, and no time when the reset is unknown", () => {
  const rows: ReadonlyArray<[string, Partial<ConversationView>, unknown]> = [
    [
      "a known reset",
      { lastEnded: ended(1, { kind: "usage-limit", resetsAt: 9_000 }), pausedUntil: 9_000 },
      { state: { kind: "paused" }, pause: { about: [], resetsAt: 9_000 } },
    ],
    [
      "an unknown reset",
      { lastEnded: ended(1, { kind: "usage-limit", resetsAt: null }), pausedUntil: "unknown" },
      { state: { kind: "paused" }, pause: { about: [], resetsAt: null } },
    ],
  ];
  for (const [name, patch, expected] of rows) {
    const { state, pause } = conversationRowOf(view(patch), revision);
    expect({ state, pause }, name).toEqual(expected);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | items: [...helpers.slice(0, ROW_WORK_NAMED), ...jobs.slice(0, ROW_WORK_NAMED)] → items: work.slice(0, ROW_WORK_NAMED)
it("RS11: Work its turn started keeps the row working after the turn, naming the first five of its helpers and the first five of its own jobs apart, oldest first, each title cut to what shares a line, and counting them all and its helpers; the agent's own turn due on them reads working too", () => {
  const completed = ended(1, { kind: "completed" });
  expect(stateOf({ lastEnded: completed, turnDue: true }), "the agent's own turn is due").toEqual({
    kind: "working",
    since: 500,
    waitsOnHelpers: true,
    turnDue: true,
    work: { items: [], count: 0, helpers: 0 },
  });

  const helper = (n: number) => ({ ...helperWork, title: `Helper ${String(n)}`, since: 400 + n });
  const check = (n: number) => job(`Check ${String(n)}`, 400 + n);
  const rows: ReadonlyArray<[string, NonNullable<ConversationView["work"]>, unknown]> = [
    ["a helper", [helperWork], { items: [helperWork], count: 1, helpers: 1 }],
    [
      "few, oldest first",
      [job("Final batched browser check", 410), helperWork],
      { items: [job("Final batched browser check", 410), helperWork], count: 2, helpers: 1 },
    ],
    [
      "six of its own jobs",
      [1, 2, 3, 4, 5, 6].map(check),
      { items: [1, 2, 3, 4, 5].map(check), count: 6, helpers: 0 },
    ],
    [
      "six helpers and two of its own jobs",
      [
        ...[1, 2, 3, 4, 5, 6].map(helper),
        job("Run the test suite", 410),
        job("Serve the preview", 411),
      ],
      {
        items: [
          ...[1, 2, 3, 4, 5].map(helper),
          job("Run the test suite", 410),
          job("Serve the preview", 411),
        ],
        count: 8,
        helpers: 6,
      },
    ],
    [
      "a long title",
      [job(`Check ${"every page ".repeat(20)}`, 410)],
      { items: [job(`Check ${"every page ".repeat(10)}eve…`, 410)], count: 1, helpers: 0 },
    ],
  ];
  for (const [name, work, expected] of rows) {
    expect(stateOf({ lastEnded: completed, background: "working", work }), name).toEqual({
      kind: "working",
      since: 500,
      waitsOnHelpers: true,
      work: expected,
    });
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | return isRefusedAttempt(end) || end.reason === "" ? null : end.reason; → return isRefusedAttempt(end) || end.reason === "" ? end.reason : null;
it("RS12: A last run that failed or crashed reads failed with its reason, and a completed or stopped one reads idle, as does a conversation where nothing ever ran", () => {
  const rows: ReadonlyArray<[string, Partial<ConversationView>, unknown]> = [
    ["nothing ever ran", {}, { kind: "idle" }],
    [
      "failed",
      { lastEnded: ended(1, { kind: "failed", reason: "Model not found.", next: null }) },
      { kind: "failed", errorLine: "Model not found." },
    ],
    [
      "crashed",
      { lastEnded: ended(1, { kind: "crashed", reason: "Claude exited with code 1." }) },
      { kind: "failed", errorLine: "Claude exited with code 1." },
    ],
    ["completed", { lastEnded: ended(1, { kind: "completed" }) }, { kind: "idle" }],
    ["stopped", { lastEnded: ended(1, { kind: "stopped", by: ana }) }, { kind: "idle" }],
  ];
  for (const [name, patch, state] of rows) {
    expect(stateOf(patch), name).toEqual(state);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | message.id === by.messageId → message.id !== by.messageId
it("RS-REPAIRED: A conversation whose last run, opened by HQ's notice, broke off reads failed until that notice settled, then idle; a failed run of anything asked after it still reads failed; breaks: a Mate reads Work stopped over a clash that was repaired", () => {
  const failed = {
    kind: "failed",
    reason: "Your subscription does not allow this.",
    next: null,
  } as const;
  const by = { kind: "mate", messageId: "notice-1", ownerUserId: "ana" } as const;
  const notice = {
    id: "notice-1",
    kind: "notice",
    about: {
      appId: "app",
      repo: "web",
      number: 5,
      branch: "lending",
      head: "a".repeat(40),
      conflict: { version: 1, paths: ["page.ts"] },
    },
  } as const satisfies MateMessageItem;
  const asked = (mateMessage: MateMessageItem) => ({ text: "…", at: 300, mateMessage });
  const broke = { ...ended(2, failed), principal: by };
  const reads = { kind: "failed", errorLine: failed.reason };
  const settled = { ...notice, settled: "obsolete" } as const;
  expect(stateOf({ lastEnded: broke, latestAsk: asked(notice) })).toEqual(reads);
  expect(stateOf({ lastEnded: broke, latestAsk: asked(settled) })).toEqual({ kind: "idle" });
  const turnOf = (item: MateMessageItem) => {
    const row = conversationRowOf(view({ lastEnded: broke, latestAsk: asked(item) }), revision);
    return [row.runStatus, row.latestRun?.turnState];
  };
  expect(turnOf(notice)).toEqual(["error", "error"]);
  expect(turnOf(settled)).toEqual(["ready", "interrupted"]);
  expect(stateOf({ lastEnded: ended(3, failed), latestAsk: asked(settled) })).toEqual(reads);
});

// witness: apps/server/src/engine/read/conversationRow.ts | const stopping = view.stopping === true ? { stopping: true as const } : {}; → const stopping = active !== null && view.stopping === true ? { stopping: true as const } : {};
it("RS13: A person's Stop in force says stopping on the working row, of its run or of the helpers its turn left, and a Stop with nothing left to end reads idle", () => {
  const rows: ReadonlyArray<[string, Partial<ConversationView>, unknown]> = [
    [
      "the run on",
      { activeRun: run(1), stopping: true },
      { kind: "working", since: 120, workedFrom: 110, waitsOnHelpers: false, stopping: true },
    ],
    [
      "the helpers its turn left",
      {
        lastEnded: ended(1, { kind: "stopped", by: ana }),
        background: "working",
        work: [helperWork],
        stopping: true,
      },
      {
        kind: "working",
        since: 500,
        waitsOnHelpers: true,
        stopping: true,
        work: { items: [helperWork], count: 1, helpers: 1 },
      },
    ],
    [
      "nothing left to end",
      { lastEnded: ended(1, { kind: "stopped", by: ana }), stopping: true },
      { kind: "idle" },
    ],
  ];
  for (const [name, patch, state] of rows) {
    expect(stateOf(patch), name).toEqual(state);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | if (view.runDue === true) { → if (view.runDue === true && view.background === "working") {
it("RS14: Answering a request takes the row from waiting straight to working, never through idle", () => {
  const answered = ended(1, { kind: "completed" });
  const valueCommits = [
    view({ lastEnded: answered, openRequests: [request(stripeAsk)] }),
    view({ lastEnded: answered, runDue: true }),
    view({ lastEnded: answered, activeRun: run(2) }),
  ];
  const rows: ReadonlyArray<[string, ReadonlyArray<ConversationView>]> = [
    ["a value saved", valueCommits],
    ["a value declined", valueCommits],
    [
      "a question answered",
      [
        view({
          activeRun: run(1, { state: "waiting" }),
          openRequests: [
            request({
              kind: "question",
              questions: [{ question: "Which region?" }],
              dismissible: false,
            }),
          ],
        }),
        view({ activeRun: run(1, { state: "waiting" }) }),
        view({ activeRun: run(1) }),
      ],
    ],
  ];
  for (const [name, commits] of rows) {
    expect(
      commits.map((each) => conversationRowOf(each, revision).state.kind),
      name,
    ).toEqual(["waiting", "working", "working"]);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | ? `${words} The run was cut and carries on where it stopped.` → ? `${words} Send a message to go on.`
it("RS15: A run that continues after a restart says so and keeps the platform's explanation when available", () => {
  expect(restartLine(cut({ continuedBy: runId(c, 2) }))).toBe(
    "The server restarted at 2026-10-07T10:00:00.000Z. The run was cut and carries on where it stopped.",
  );
  expect(
    stateOf({ activeRun: run(2), lastEnded: ended(1, cut({ continuedBy: runId(c, 2) })) }).kind,
  ).toBe("working");

  expect(restartLine({ kind: "cut-by-restart", continuedBy: null })).toBe(
    "The Mate restarted. The run was cut and carries on where it stopped.",
  );
});

// witness: apps/server/src/engine/read/conversationRow.ts | : words; → : `${words} Send a message to go on.`;
it("RS-MANUAL: When the card offers Continue after a restart, the row explains the interruption without asking for another message", () => {
  for (const notContinued of [
    "cut by 3 restarts in a row",
    "a newer person message",
    QUESTION_WAITS,
  ]) {
    const end = cut({ notContinued });
    expect(stateOf({ lastEnded: ended(1, end) }), notContinued).toEqual({
      kind: "failed",
      errorLine: end.words,
    });
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts |   [view.activeRun, ...view.queued] →   [view.activeRun, ...view.queued, view.lastEnded]
it("RS16: The row names the run on and, as its latest run, the newest one on or waiting, else the one that ended last and how; breaks: a message at work after a usage limit's resume reads as the resume that finished before it", () => {
  const row = conversationRowOf(
    view({ activeRun: run(3), lastEnded: ended(2, { kind: "completed" }) }),
    revision,
  );
  expect(row.activeRunId).toBe(runId(c, 3));
  expect(row.latestRun).toEqual({
    id: runId(c, 3),
    end: null,
    endedAt: null,
    turnState: "running",
  });
  const resumedFirst = view({ activeRun: run(2), lastEnded: ended(3, { kind: "completed" }) });
  expect(conversationRowOf(resumedFirst, revision).latestRun?.id).toBe(runId(c, 2));
  const rests = view({ lastEnded: ended(2, { kind: "completed" }) });
  expect(conversationRowOf(rests, revision).latestRun).toMatchObject({
    id: runId(c, 2),
    end: { kind: "completed" },
  });
});

// witness: apps/server/src/engine/read/conversationRow.ts | latest.endedAt === null && latest.unresponsiveSince !== null → latest.unresponsiveSince !== null
it("RS23: A row says since when its latest run stopped answering while that run is on, and nothing of it once the run ended or while it answers; breaks: HQ's operator reads a hung run as a working one, or a finished run as hung", () => {
  const cases = [
    {
      input: view({ activeRun: run(1, { unresponsiveSince: 1000 }) }),
      id: runId(c, 1),
      since: 1000,
    },
    { input: view({ activeRun: run(1) }), id: runId(c, 1), since: null },
    {
      input: view({ lastEnded: { ...ended(1, { kind: "completed" }), unresponsiveSince: 1000 } }),
      id: runId(c, 1),
      since: null,
    },
    { input: view(), id: null, since: null },
    {
      input: view({
        activeRun: run(1, { unresponsiveSince: 1000 }),
        queued: [run(2, { state: "queued", admittedAt: null, startedAt: null })],
      }),
      id: runId(c, 2),
      since: null,
    },
  ];
  for (const { input, id, since } of cases) {
    const projected = conversationRowOf(input, revision);
    const row = Schema.decodeUnknownSync(ConversationRow)(projected);
    expect(row.latestRun?.id ?? null).toBe(id);
    if (id === null) {
      expect(row.latestRun).toBeNull();
    } else if (since === null) {
      expect(projected.latestRun).not.toHaveProperty("unresponsiveSince");
      expect(row.latestRun).not.toHaveProperty("unresponsiveSince");
    } else {
      expect(row.latestRun?.unresponsiveSince).toBe(since);
      expect(row.state.kind).toBe("working");
    }
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | askedAt: waits?.request.at ?? null, → askedAt: view.openRequests[0]?.at ?? null,
it("RS17: The row dates the request that it names even when a helper and a card both ask", () => {
  const row = conversationRowOf(
    view({
      activeRun: run(1, { state: "waiting" }),
      openRequests: [request({ kind: "plan", planItemId: "p" as never })],
    }),
    revision,
  );
  expect(row.askedAt).toBe(300);

  const helper = request({ kind: "approval", requestKind: "command", detail: "wc -l *" });
  const card = { ...request(stripeAsk), id: RequestId.make("q2") };
  const lastEnded = ended(1, { kind: "completed" });
  for (const [first, second, askedAt] of [
    [card, helper, 400],
    [helper, card, 300],
  ] as const) {
    const openRequests = [first, { ...second, at: 400 }];
    expect(conversationRowOf(view({ lastEnded, openRequests }), revision)).toMatchObject({
      state: { kind: "waiting", on: "approval" },
      askedAt,
    });
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | if (task !== null) return task; → void task;
it("RS29: A row whose latest ask is a task's brief is named by that task's title and says it is one, whether the task came from the Board or was handed to an automated Mate; a task of a kind this build cannot read leaves its brief quoted as any message, and the person's own message stays their words; breaks: the menu says the person wrote a Board task's whole brief", () => {
  const brief = "Read-only. Count the entries and reply here with the number.";
  const row = (task: unknown) => {
    const said = { text: brief, at: 100, task } as NonNullable<ConversationView["latestAsk"]>;
    const { subject, subjectTask } = conversationRowOf(view({ latestAsk: said }), revision);
    return { subject, subjectTask };
  };
  expect({
    board: row({ kind: "board", putBy: "u-ana", title: "Say how many entries there are" }),
    handed: row({
      kind: "github-issue",
      repo: "acme/shop",
      number: 12,
      title: "Fix the checkout total",
      url: "https://github.com/acme/shop/issues/12",
      author: null,
    }),
    unread: row({ kind: "unknown", type: "carrier-pigeon" }),
    typed: (({ subject, subjectTask }) => ({ subject, subjectTask }))(
      conversationRowOf(view(), revision),
    ),
  }).toEqual({
    board: { subject: "Say how many entries there are", subjectTask: true },
    handed: { subject: "Fix the checkout total", subjectTask: true },
    unread: {
      subject: "Read-only. Count the entries and reply here with the number.",
      subjectTask: undefined,
    },
    typed: { subject: "Deploy the api", subjectTask: undefined },
  });
});

// witness: apps/server/src/engine/read/conversationRow.ts | ? `#${notice.about.number} needed a fix before merging` → ? mateMessageNoticeHeading(notice.about)
it("RS31: A conflict or refusal notice's row says the notice came and names a change's standing only once its receipt is settled; breaks: the menu says a change conflicts with main, or couldn't be merged, after it was merged", () => {
  const change = { appId: "app-1", repo: "acme/shop", number: 7, branch: "mate/x", head: "abc" };
  const conflict = { ...change, conflict: { version: 2, paths: ["src/a.ts"] } };
  const refusal = { ...change, refused: "too_large" };
  const check = { ...change, failed: ["github"] as const };
  type Notice = Extract<MateMessageItem, { kind: "notice" }>;
  const notice = (about: Notice["about"], settled?: Notice["settled"]): Notice => ({
    id: "n1",
    kind: "notice",
    about,
    ...(settled === undefined ? {} : { settled }),
  });
  const lines = (item: MateMessageItem) => ({
    said: conversationRowOf(
      view({ latestAsk: { text: "Fix the conflict", at: 100, mateMessage: item } }),
      revision,
    ).subject,
    attributed: attributedLine("Fix the conflict", item),
  });
  for (const about of [conflict, refusal]) {
    const unsettled = lines(notice(about));
    expect(unsettled.said).toBe(unsettled.attributed);
    expect(unsettled.said).toContain(`#${about.number}`);
    expect(unsettled.said).not.toBe(mateMessageNoticeHeading(about));
  }

  for (const item of [
    notice(conflict, "merged"),
    notice(conflict, "closed"),
    notice(conflict, "obsolete"),
    notice(refusal, "merged"),
    notice(check, "merged"),
    notice(check, "obsolete"),
  ]) {
    const heading = mateMessageNoticeHeading(item.about, undefined, item.settled);
    expect(lines(item)).toEqual({ said: heading, attributed: heading });
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | : "refused" in notice.about || "failed" in notice.about → : "refused" in notice.about
it("RS-NEEDEDFIX: A failed check's notice, unsettled, says in the row that the change needed a fix, never that the check is failed; breaks: the menu says Preview build failed while that check runs again or has passed", () => {
  const change = { appId: "app-1", repo: "acme/shop", number: 7, branch: "mate/x", head: "abc" };
  for (const failed of [["preview-build"], ["github"], ["preview-build", "github"]] as const) {
    const mateMessage = { id: "n1", kind: "notice", about: { ...change, failed } } as const;
    const latestAsk = { text: "Fix the check", at: 100, mateMessage };
    expect(conversationRowOf(view({ latestAsk }), revision).subject).toBe(
      "#7 needed a fix before merging",
    );
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | request.reasked && (of === undefined → request.reasked && request.runId === view.lastEnded?.id && (of === undefined
it("RS-REASKED: An open question survives a restart and later runs. A running turn takes priority, and dismissing the question reveals the interruption", () => {
  const question: ViewRequest["ask"] = {
    kind: "question",
    questions: [
      {
        id: "plan",
        header: "Plan",
        question: "Run your own GitLab, or develop its code?",
        options: [],
        multiSelect: false,
      },
    ],
    dismissible: true,
  } as ViewRequest["ask"];
  const cutOnQuestion = ended(1, cut({ notContinued: QUESTION_WAITS }));
  const openRequests = [{ ...request(question), at: 500, reasked: true }];
  const row = conversationRowOf(view({ lastEnded: cutOnQuestion, openRequests }), revision);
  expect(row.askedAt).toBe(500);
  expect(row.state).toEqual({
    kind: "waiting",
    on: "question",
    words: "Run your own GitLab, or develop its code?",
  });
  expect(stateOf({ lastEnded: ended(2, { kind: "completed" }), openRequests })).toEqual(row.state);
  expect(stateOf({ lastEnded: cutOnQuestion }).kind).toBe("failed");
  const resumed = view({ activeRun: run(2), lastEnded: cutOnQuestion, openRequests });
  expect(conversationRowOf(resumed, revision)).toMatchObject({
    state: { kind: "working" },
    askedAt: null,
  });
});
