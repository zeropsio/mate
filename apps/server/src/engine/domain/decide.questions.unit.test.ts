import { expect, it } from "vite-plus/test";
import {
  effectId,
  RequestId,
  requestId,
  SessionId,
  type ChatImageAttachment,
  type KnownEngineEvent,
} from "@t3tools/contracts";
import type { Command } from "./command.ts";
import { fold } from "./evolve.ts";
import { engineStateBlockers, leftToRestart } from "../updateIdle.ts";
import {
  ended,
  fired,
  opened,
  play,
  prepared,
  r,
  requestOpened,
  running,
  send,
  settled,
  signal,
  stop,
  T,
  T0,
  waiting,
} from "../testing/scene.ts";

const recovered = (cut: ReadonlyArray<string> = []) =>
  ({
    _tag: "Recovered",
    bootId: "boot-2" as never,
    cutEffects: cut.map((id) => id as never),
  }) as const;
const proofRunning = [
  send("go"),
  prepared(1),
  opened(1),
  settled(r(1), "provider.send", { kind: "ok", value: { providerTurnId: "t1" } }),
];
const preview = {
  type: "image",
  id: "img-q",
  name: "question-preview.png",
  mimeType: "image/png",
  sizeBytes: 2048,
} as unknown as ChatImageAttachment;
const lapsed = (log: ReadonlyArray<KnownEngineEvent>) =>
  log.flatMap((e) => (e._tag === "RequestClosed" ? [`${e.requestId} ${e.state}`] : []));
/** A question its turn waits on (a call holds the answer). */
const waitedQuestions = [
  { id: "0", question: "Which package manager?", options: [{ label: "pnpm" }] },
  { id: "1", question: "What should it be named?" },
];
const waitedAsk = signal({
  kind: "request-opened",
  turn: T(1),
  key: "ask-1",
  ask: { kind: "question", questions: waitedQuestions, dismissible: false },
});
const helperAsk = signal({
  kind: "request-opened",
  turn: T(1),
  key: "helper",
  byHelper: true,
  ask: { kind: "question", questions: waitedQuestions, dismissible: false },
});
/** A question asked by message (Codex's async question). */
const byMessage = signal({
  kind: "request-opened",
  turn: T(1),
  key: "codex-async:q1",
  ask: {
    kind: "question",
    questions: [
      { id: "0", question: "Which package manager?" },
      { id: "1", question: "What should it be named?" },
    ],
    dismissible: true,
  },
});
const answeredByMessage: Command = {
  _tag: "Answer",
  requestId: requestId(r(1), 1),
  answer: {
    answers: { "0": "pnpm", "1": "api" },
    attachmentsByQuestionId: { "1": [preview] },
  },
  summary: "Answered",
};
const afterTurn = [...proofRunning, byMessage, ended(1)];
const whileAsking = [...proofRunning, byMessage];
const byMessageCloses = (log: ReadonlyArray<KnownEngineEvent>) =>
  log.flatMap((e) =>
    e._tag === "RequestClosed" || e._tag === "RequestReopened"
      ? [e._tag === "RequestClosed" ? `closed ${e.state}` : "reopened"]
      : [],
  );

// witness: apps/server/src/engine/domain/decide.questions.ts | if (remainingWaits(b.state, id).length > 0) return; → if (run.waitingOn !== null && b.state.requests[run.waitingOn] !== undefined) return;
it("ED-WAIT-ORDER: After either of two questions is answered, the restart can ask the remaining question again", () => {
  const second = signal({
    kind: "request-opened",
    turn: T(1),
    key: "ask-2",
    ask: { kind: "question", questions: waitedQuestions, dismissible: false },
  });
  for (const n of [1, 2]) {
    const id = requestId(r(1), n);
    const { state } = play([
      ...proofRunning,
      waitedAsk,
      second,
      { ...answeredByMessage, requestId: id },
      settled(id, "provider.respond", { kind: "ok" }),
    ]);
    expect(state.runs[r(1)]?.state).toBe("waiting");
    expect(engineStateBlockers(state)).toEqual([]);
    expect(leftToRestart(state)).toBe(true);
    const restarted = play([recovered()], state);
    expect(Object.values(restarted.state.requests)).toMatchObject([
      { key: n === 1 ? "ask-2/by-message" : "ask-1/by-message" },
    ]);
  }
});

// witness: apps/server/src/engine/updateIdle.ts | if (held || hasPendingAnswer(state)) blockers.push("open request"); → if (held || (!left && hasPendingAnswer(state))) blockers.push("open request");
it("ED-WAIT-RECEIPT: An update waits for the driver to confirm an answer even when recovery can reissue the remaining question", () => {
  const close = signal({ kind: "request-closed", key: "helper", state: "answered" });
  for (const [first, second, n] of [
    [helperAsk, waitedAsk, 1],
    [waitedAsk, helperAsk, 2],
  ] as const) {
    const id = requestId(r(1), n);
    const { state } = play([
      ...proofRunning,
      first,
      second,
      { ...answeredByMessage, requestId: id },
      settled(id, "provider.respond", { kind: "timed-out", after: 60_000 }),
    ]);
    expect(engineStateBlockers(state)).toEqual(["open request"]);
    const closed = play([close], state);
    expect(closed.state.runs[r(1)]?.state).toBe("waiting");
    expect(engineStateBlockers(closed.state)).toEqual([]);
  }
});

// witness: apps/server/src/engine/updateIdle.ts | waits.every(isAskedAgainByMessage) → waits.some(isAskedAgainByMessage)
it("ED-WAIT-DRIVER: With a question open, the update waits for any approval or helper's question to close", () => {
  for (const [other, key] of [
    [helperAsk, "helper"],
    [requestOpened("approval"), "approval"],
  ] as const) {
    for (const asks of [
      [waitedAsk, other],
      [other, waitedAsk],
    ]) {
      const { state } = play([...proofRunning, ...asks]);
      expect(leftToRestart(state)).toBe(false);
      expect(engineStateBlockers(state)).toEqual(["active run", "open request"]);
      const closed = play([signal({ kind: "request-closed", key, state: "answered" })], state);
      expect(leftToRestart(closed.state)).toBe(true);
      expect(engineStateBlockers(closed.state)).toEqual([]);
    }
  }
});

// witness: apps/server/src/engine/domain/decide.questions.ts | !isRecordKeptAsk(request) → (request.dismissible === true || !isRecordKeptAsk(request))
it("ED-MIXED-WAITS: A question asked by message leaves the turn running once the driver's last question closes", () => {
  const answer = { ...answeredByMessage, requestId: requestId(r(1), 2) };
  for (const [first, second, between] of [
    [answer, answeredByMessage, "running"],
    [answeredByMessage, answer, "waiting"],
  ] as const) {
    const { state } = play([...whileAsking, waitedAsk, first]);
    const both = play([second], state);
    expect(both.state.requests).toEqual({});
    expect(both.state.runs[r(1)]?.state).toBe("running");
    expect(Object.values(both.state.wakes).map((wake) => wake.kind)).toContain("watchdog");
    expect(state.runs[r(1)]?.state).toBe(between);
  }
});

// witness: apps/server/src/engine/domain/decide.questions.ts | if (!request.answerable) throw new Rejected("not-answerable"); → if (request.answerable === undefined) throw new Rejected("not-answerable");
it("ED63: An answer is refused with no open request, for a request whose callback is gone, and a second time for the same request", () => {
  const rows = [
    {
      given: running,
      when: { _tag: "Answer", requestId: RequestId.make("nope"), answer: null, summary: "" },
      reason: "unknown-request",
    },
    {
      given: [...running, requestOpened("q1", false)],
      when: { _tag: "Answer", requestId: requestId(r(1), 1), answer: null, summary: "" },
      reason: "not-answerable",
    },
    {
      given: [
        ...waiting,
        { _tag: "Answer", requestId: requestId(r(1), 1), answer: null, summary: "Allowed" },
      ],
      when: { _tag: "Answer", requestId: requestId(r(1), 1), answer: null, summary: "Allowed" },
      reason: "unknown-request",
    },
  ] as const;
  for (const { given, when, reason } of rows) {
    const before = play(given).state;
    const scene = play([...given, when]);
    expect(scene.decision).toMatchObject({ _tag: "Reject", rejection: { reason } });
    expect(scene.state).toEqual(before);
  }
});

// witness: apps/server/src/engine/domain/decide.questions.ts | : command.answer, → : { answers: questionAnswer(command.answer).answers },
it("ED64: A question's answer goes to the agent with its pictures, by their asset reference, and an answer with pictures the agent failed to take opens the question again", () => {
  const asked = signal({
    kind: "request-opened",
    key: "q1",
    ask: { kind: "question", questions: [], dismissible: false },
  });
  const given = {
    answers: { target: "Inspect the preview shown here" },
    attachmentsByQuestionId: { target: [preview] },
  };
  const answer: Command = {
    _tag: "Answer",
    requestId: requestId(r(1), 1),
    answer: given,
    summary: "Answered",
  };
  expect(play([...running, asked, answer]).effects).toMatchObject([
    { kind: "provider.respond", payload: { answer: given } },
  ]);
  const { state, log } = play([
    ...proofRunning,
    asked,
    answer,
    settled(requestId(r(1), 1), "provider.respond", { kind: "failed", reason: "timeout" }),
  ]);
  expect(log.filter((e) => e._tag === "RequestReopened")).toMatchObject([
    { requestId: requestId(r(1), 1) },
  ]);
  expect(Object.keys(state.requests)).toEqual([requestId(r(1), 1)]);
});

// witness: apps/server/src/engine/domain/decide.carried.ts | ask: { kind: "question", questions: [...request.asked], dismissible: true }, → ask: { kind: "question", questions: [...request.asked], dismissible: false },
it("ED65: A question its turn waited on, cut by a restart or a crash, stays open for the person, and its answer then reaches the agent as the person's message", () => {
  const again = requestId(r(1), 2);
  const answer: Command = {
    _tag: "Answer",
    requestId: again,
    answer: { answers: { "0": "pnpm", "1": "api" } },
    summary: "Answered",
  };
  for (const cut of [recovered(), signal({ kind: "session-exited", reason: "exit 137" })]) {
    const { state, log } = play([...proofRunning, waitedAsk, cut]);
    expect(lapsed(log)).toEqual([`${requestId(r(1), 1)} lapsed`]);
    expect(state.requests[again]).toMatchObject({ answerable: true, dismissible: true });
    expect(log.find((e) => e._tag === "RequestOpened" && e.requestId === again)).toMatchObject({
      ask: { kind: "question", questions: waitedQuestions, dismissible: true },
    });
    const answered = play([...proofRunning, waitedAsk, cut, answer]);
    expect(answered.events.find((e) => e._tag === "ItemOpened")).toMatchObject({
      runId: r(2),
      body: {
        kind: "person",
        text: "Which package manager?\npnpm\n\nWhat should it be named?\napi",
      },
    });
  }
});

// witness: apps/server/src/engine/domain/decide.questions.ts | const told = wasCut(request) ? afterCut(said) : said; → const told = said;
it("ED-CUTNOTREFUSED: The agent whose question a restart or a crash cut hears with the answer that its session restarted and the person did not decline it, while the person's own record keeps only their words; breaks: the agent read the cut call as a refusal and goes on without what the person chose", () => {
  const answer: Command = {
    _tag: "Answer",
    requestId: requestId(r(1), 2),
    answer: { answers: { "0": "pnpm", "1": "api" } },
    summary: "Answered",
  };
  for (const cut of [recovered(), signal({ kind: "session-exited", reason: "exit 137" })]) {
    const { effects, log } = play([...proofRunning, waitedAsk, cut, answer]);
    const said = JSON.stringify({ effects, runs: log.filter((e) => e._tag === "RunQueued") });
    expect(said).toContain("the person did not decline it. Their answer:");
  }
});

// witness: apps/server/src/engine/domain/decide.carried.ts | request.runId === run.id && isAskedAgainByMessage(request) → request.runId === run.id && request.asked !== undefined
it("ED-HELPER-RESTART: If only a helper asked a question, a restart expires it and continues the run", () => {
  const { state, log } = play([...proofRunning, helperAsk, recovered()]);
  expect(lapsed(log)).toEqual([`${requestId(r(1), 1)} expired`]);
  expect(state.requests).toEqual({});
  expect(state.runs[r(1)]?.end).toEqual({ kind: "cut-by-restart", continuedBy: null });
  const continued = play([fired("restart-continuation", r(1), T0)], state);
  expect(continued.state.runs[r(2)]).toMatchObject({ state: "admitted", joins: r(1) });
});

// witness: apps/server/src/engine/domain/decide.carried.ts | request.runId === run.id && isAskedAgainByMessage(request) → request.runId !== run.id && isAskedAgainByMessage(request)
it("ED66: A restart does not carry a turn on without the answer its question waits for", () => {
  for (const asks of [[waitedAsk], [helperAsk, waitedAsk], [waitedAsk, helperAsk]]) {
    const { state, log } = play([...proofRunning, ...asks, recovered()]);
    expect(state.runs[r(1)]?.end).toMatchObject({ kind: "cut-by-restart" });
    expect(state.runs[r(1)]?.end).toHaveProperty("notContinued");
    expect(Object.values(state.requests)).toMatchObject([{ key: "ask-1/by-message" }]);
    expect(log.some((e) => e._tag === "WakeArmed" && e.kind === "restart-continuation")).toBe(
      false,
    );
  }
});

// witness: apps/server/src/engine/domain/decide.carried.ts | new Set(["cut-by-restart", "crashed"]) → new Set(["cut-by-restart", "crashed", "stopped"])
it("ED67: A Stop ends a waited question with its turn", () => {
  const { state, log } = play([
    ...proofRunning,
    waitedAsk,
    stop(1),
    ended(1, { kind: "interrupted" }, "stop-confirmed"),
  ]);
  expect(lapsed(log)).toEqual([`${requestId(r(1), 1)} lapsed`]);
  expect(state.requests).toEqual({});
});

// witness: apps/server/src/engine/domain/decide.questions.ts | if (request.dismissible !== true && request.kind !== "start") → if (request.dismissible === false && request.kind !== "start")
it("ED68: A dismissible question is closed dismissed, telling the agent nothing; a question its agent waits on, an approval and a question already dismissed are refused", () => {
  const question = (dismissible: boolean) =>
    signal({
      kind: "request-opened",
      key: "q1",
      ask: { kind: "question", questions: [], dismissible },
    });
  const dismiss: Command = { _tag: "Dismiss", requestId: requestId(r(1), 1) };
  const scene = play([...running, question(true), dismiss]);
  expect(scene.events.find((e) => e._tag === "RequestClosed")).toMatchObject({
    state: "dismissed",
  });
  expect(scene.effects).toEqual([]);
  expect(scene.state.requests).toEqual({});
  expect(scene.state.runs[r(1)]?.state).toBe("running");
  const rows = [
    { given: [...running, question(false)], reason: "not-dismissible" },
    { given: waiting, reason: "not-dismissible" },
    { given: [...running, question(true), dismiss], reason: "unknown-request" },
  ] as const;
  for (const { given, reason } of rows) {
    const before = play(given).state;
    const refused = play([...given, dismiss]);
    expect(refused.decision).toMatchObject({ _tag: "Reject", rejection: { reason } });
    expect(refused.state).toEqual(before);
  }
});

// witness: apps/server/src/engine/domain/decide.signals.ts | const byMessage = isRecordKeptAsk(signal.ask); → const byMessage = isRecordKeptAsk(signal.ask) && signal.ask.kind !== "question";
it("ED69: A question asked by message does not hold its run and outlives the turn that asked it", () => {
  const { state, log } = play(afterTurn);
  expect(log.some((e) => e._tag === "RunWaiting")).toBe(false);
  expect(state.runs[r(1)]?.end).toMatchObject({ kind: "completed" });
  expect(byMessageCloses(log)).toEqual([]);
  expect(state.requests[requestId(r(1), 1)]).toMatchObject({ answerable: true });
  const late = play([...proofRunning, ended(1), byMessage]);
  expect(byMessageCloses(late.log)).toEqual([]);
  expect(late.state.requests[requestId(r(1), 1)]).toMatchObject({ answerable: true });
});

// witness: apps/server/src/engine/domain/decide.questions.ts | (asking.state === "running" || asking.state === "waiting") && → asking.state === "waiting" &&
it("ED70: The answer to a question asked by message goes as the person's message with its pictures, never through the respond call, and into the turn that asked while that turn still runs", () => {
  const text = [
    "Which package manager?\npnpm",
    "What should it be named?\napi\nAttached file: question-preview.png (img-q)",
  ].join("\n\n");
  const after = play([...afterTurn, answeredByMessage]);
  expect(after.effects.map((effect) => effect.kind)).not.toContain("provider.respond");
  expect(after.events.find((e) => e._tag === "ItemOpened")).toMatchObject({
    runId: r(2),
    body: { kind: "person", text, attachments: [preview], sendId: "c6" },
  });
  expect(after.events.find((e) => e._tag === "RequestAnswered")).toMatchObject({
    requestId: requestId(r(1), 1),
    bySend: r(2),
  });
  const during = play([...whileAsking, answeredByMessage]);
  expect(during.events.some((e) => e._tag === "RunQueued")).toBe(false);
  expect(during.events.find((e) => e._tag === "ItemOpened")).toMatchObject({
    runId: r(1),
    body: { kind: "person", text, attachments: [preview], delivery: { state: "steered" } },
  });
  expect(during.effects).toMatchObject([
    { kind: "provider.steer", runId: r(1), payload: { attachments: [preview] } },
  ]);
});

// witness: apps/server/src/engine/domain/decide.questions.ts | ...given, → ...{},
it("ED-ANSWERKEPT: A question asked by message keeps its answer and pictures on its record, as one answered on its card does, and the message carrying the answer names that question, in the turn that asked and in a run of its own", () => {
  const kept = {
    requestId: requestId(r(1), 1),
    answers: { "0": "pnpm", "1": "api" },
    attachmentsByQuestionId: { "1": [preview] },
  };
  for (const scene of [
    play([...afterTurn, answeredByMessage]),
    play([...whileAsking, answeredByMessage]),
  ]) {
    expect(scene.events.find((e) => e._tag === "RequestAnswered")).toMatchObject(kept);
    expect(scene.events.find((e) => e._tag === "ItemOpened")).toMatchObject({
      body: { kind: "person", from: { kind: "answer", request: requestId(r(1), 1) } },
    });
  }
});

// witness: apps/server/src/engine/domain/decide.effects.ts | } else reopenCarried(b, answered, `The answer did not reach the agent: ${failure}`); → } else if (outcome.kind === "failed") reopenCarried(b, answered, `The answer did not reach the agent: ${failure}`);
it("ED71: A question asked by message is answered once the agent took the answer into its turn, never before, and opens again when the agent did not take it, did not say in time, or a restart cut it", () => {
  const scene = play([...whileAsking, answeredByMessage]);
  const item = scene.events.find((e) => e._tag === "ItemOpened" && e.runId === r(1));
  const steeredItem = item?._tag === "ItemOpened" ? item.itemId : "";
  const steerEffect = effectId(steeredItem, "provider.steer", 1);
  expect(byMessageCloses(scene.log)).toEqual([]);
  const taken = play([
    ...whileAsking,
    answeredByMessage,
    settled(steeredItem, "provider.steer", { kind: "ok", value: { as: "steered" } }),
  ]);
  expect(byMessageCloses(taken.log)).toEqual(["closed answered"]);
  expect(taken.state.requests).toEqual({});
  expect(taken.state.answering).toEqual({});
  for (const last of [
    settled(steeredItem, "provider.steer", { kind: "failed", reason: "refused" }),
    settled(steeredItem, "provider.steer", { kind: "timed-out", after: 30_000 }),
    recovered([steerEffect]),
  ]) {
    const { log, state } = play([...whileAsking, answeredByMessage, last]);
    expect(byMessageCloses(log)).toEqual(["reopened"]);
    expect(state.requests[requestId(r(1), 1)]).toMatchObject({ answerable: true });
  }
});

// witness: apps/server/src/engine/domain/decide.questions.ts | if (typeof answer === "string") return answer.trim(); → if (typeof answer === "string") return answer;
it("ED72: An answer that leaves a question unanswered is refused", () => {
  const scene = play([
    ...afterTurn,
    { ...answeredByMessage, answer: { answers: { "0": "pnpm", "1": " " } } } as Command,
  ]);
  expect(scene.decision).toMatchObject({ _tag: "Reject", rejection: { reason: "empty-message" } });
});

// witness: apps/server/src/engine/domain/decide.questions.ts | if (!Array.isArray(answer) || answer.some((chosen) => typeof chosen !== "string")) return null; → if (!Array.isArray(answer) || answer.every((chosen) => typeof chosen === "string")) return null;
it("ED177: The options a person chose for a question asked by message go to the agent as their words, each on its own line, and choosing none leaves it unanswered; breaks: a question that takes several answers, asked again after a restart, refuses every answer but typed words", () => {
  const chose = (chosen: ReadonlyArray<string>) =>
    play([
      ...afterTurn,
      { ...answeredByMessage, answer: { answers: { "0": chosen, "1": "api" } } } as Command,
    ]);
  expect(chose(["pnpm", "bun"]).events.find((e) => e._tag === "ItemOpened")).toMatchObject({
    body: {
      kind: "person",
      text: "Which package manager?\npnpm\nbun\n\nWhat should it be named?\napi",
    },
  });
  expect(chose([]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "empty-message" },
  });
});

const respond = effectId(requestId(r(1), 1), "provider.respond", 1);
const timedOut = settled(requestId(r(1), 1), "provider.respond", {
  kind: "timed-out",
  after: 60_000,
});
const resolved = signal({ kind: "request-closed", key: "ask-1", state: "answered" });

// witness: apps/server/src/engine/domain/decide.questions.ts | request.dismissible !== true && request.key === signal.key → request.dismissible === true && request.key === signal.key
it("ED-ANSWERCLOSE: A driver's close settles the matching answer before or after a timeout and releases the update once the turn ends", () => {
  const answering = [...proofRunning, waitedAsk, answeredByMessage];
  const late = play([...answering, timedOut]);
  expect(engineStateBlockers(late.state)).toContain("open request");
  const other = signal({ kind: "request-closed", key: "helper", state: "answered" });
  expect(play([other], late.state).state.answering).toEqual(late.state.answering);
  expect(play([resolved], late.state).state.answering).toEqual({});
  const early = play([...answering, resolved]);
  expect(engineStateBlockers(early.state)).toContain("unsettled effect");
  for (const order of [
    [timedOut, resolved],
    [resolved, timedOut],
  ]) {
    const { state, log } = play([...answering, ...order, ended(1)]);
    expect(lapsed(log)).toEqual([`${requestId(r(1), 1)} answered`]);
    expect(engineStateBlockers(state)).toEqual([]);
  }
});

// witness: apps/server/src/engine/domain/decide.questions.ts | if (outcome?.kind === "cut") return { word: "expired", request }; → if (outcome?.kind === "cut") return { word: "reopen", request, reason: outcome.reason };
it("ED-ANSWERCUT: A restart expires an unstarted or interrupted approval without replaying it and leaves a confirmed answer alone", () => {
  const approval: Command = {
    _tag: "Answer",
    requestId: requestId(r(1), 1),
    answer: { decision: "accept" },
    summary: "Approved",
  };
  const answering = [...proofRunning, requestOpened(), approval];
  for (const restart of [recovered([respond]), { ...recovered(), unstartedEffects: [respond] }]) {
    const { state, log, effects } = play([...answering, restart]);
    const continued = play(
      [
        fired("restart-continuation", r(1), T0),
        prepared(2),
        opened(2, { session: "s2" }),
        settled(r(2), "provider.send", { kind: "ok" }),
        {
          _tag: "ProviderSignals",
          sessionId: SessionId.make("s2"),
          signals: [
            { kind: "turn-ended", turn: T(2), outcome: { kind: "completed" }, source: "agent" },
          ],
        },
      ],
      state,
    );
    expect(continued.state.runs[r(2)]?.end?.kind).toBe("completed");
    expect(engineStateBlockers(continued.state)).toEqual([]);
    expect(lapsed(log)).toEqual([`${approval.requestId} expired`]);
    expect(log.some((event) => event._tag === "RequestReopened")).toBe(false);
    expect(effects.some((effect) => effect.kind === "provider.respond")).toBe(false);
  }
  const confirmed = settled(approval.requestId, "provider.respond", { kind: "ok" });
  expect(lapsed(play([...answering, confirmed, recovered()]).log)).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.carried.ts | if (SESSION_ENDS.has(end.kind)) reopenUntaken(b, run); → if (false) reopenUntaken(b, run);
it("ED-ANSWERCUT-ASKS: A question whose answer the agent did not take before a restart or a crash is asked again by message, holds the cut turn and takes the answer on the next one; breaks: the card shows the answer as given while the agent goes on without it", () => {
  const answering = [...proofRunning, waitedAsk, answeredByMessage];
  const again = requestId(r(1), 2);
  const unstarted = { ...recovered(), unstartedEffects: [respond] };
  for (const cut of [[recovered([respond])], [unstarted], [timedOut, recovered()]]) {
    const { state, log } = play([...answering, ...cut]);
    expect(state.answering).toEqual({});
    expect(state.requests).toMatchObject({ [again]: { kind: "question", dismissible: true } });
    expect(state.runs[r(1)]?.end).toMatchObject({
      kind: "cut-by-restart",
      notContinued: "its question waits for your answer",
    });
    expect(
      log.some((event) => event._tag === "WakeArmed" && event.kind === "restart-continuation"),
    ).toBe(false);
    const { decision } = play([{ ...answeredByMessage, requestId: again } as Command], state);
    expect(decision._tag).toBe("Accept");
  }
  const exited = play([...answering, signal({ kind: "session-exited", reason: "exit 137" })]);
  expect(exited.state.requests).toMatchObject({ [again]: { dismissible: true } });
  const taken = settled(requestId(r(1), 1), "provider.respond", { kind: "ok" });
  expect(play([...answering, taken, recovered()]).state.requests).toEqual({});
  const stopped = play([...answering, { _tag: "Stop" }, recovered([respond])]);
  expect(stopped.state.requests).toEqual({});
  expect(
    play([...proofRunning, helperAsk, answeredByMessage, recovered([respond])]).state.requests,
  ).toEqual({});
});

// witness: apps/server/src/engine/domain/decide.questions.ts | request.byHelper === true || request.runId === state.activeRunId → request.runId === state.activeRunId
it("ED-ANSWERHELPER: A helper can still take an answer after the turn ends, until the driver resolves it or the session ends", () => {
  const answering = [...proofRunning, helperAsk, answeredByMessage];
  const close = signal({ kind: "request-closed", key: "helper", state: "answered" });
  for (const order of [
    [timedOut, ended(1)],
    [ended(1), timedOut],
  ]) {
    const { state } = play([...answering, ...order]);
    expect(engineStateBlockers(state)).toEqual(["open request"]);
    const exited = signal({ kind: "session-exited", reason: "exit 137" });
    for (const last of [close, exited, recovered()]) {
      const after = play([last], state);
      expect(after.state.answering).toEqual({});
      expect(engineStateBlockers(after.state)).toEqual([]);
    }
  }
});

// witness: apps/server/src/engine/domain/decide.questions.ts | if (!gone && before.activeRunId === b.state.activeRunId) return; → if (!gone) return;
it("ED-ANSWEREND: A usage limit that ends the turn releases an unconfirmed answer even if the respond call times out later", () => {
  const limit = signal({ kind: "usage-limit", turn: T(1), resetsAt: null, parks: true });
  for (const order of [
    [timedOut, limit],
    [limit, timedOut],
  ]) {
    const { state, log } = play([...proofRunning, waitedAsk, answeredByMessage, ...order]);
    expect(lapsed(log)).toEqual([`${requestId(r(1), 1)} expired`]);
    expect(state.answering).toEqual({});
    expect(engineStateBlockers(state)).not.toContain("open request");
  }
});

// witness: apps/server/src/engine/domain/decide.questions.ts | return word === "pending" || word === "not-known"; → return word !== "settled";
it("ED-ANSWERIDLE: A recorded timeout with no request close cannot hold updates after the session is gone, even before recovery runs", () => {
  const { state } = play([...proofRunning, helperAsk, answeredByMessage, timedOut, ended(1)]);
  const { log } = play([signal({ kind: "session-exited", reason: "exit 137" })], state);
  const idle = fold(
    state,
    log.filter((event) => event._tag !== "RequestClosed"),
  );
  expect(engineStateBlockers(idle)).toEqual([]);
  expect(play([recovered()], idle).state.answering).toEqual({});
});

// witness: apps/server/src/engine/domain/decide.questions.ts | if (run?.state === "running") markWaiting(b, run, request.id); → if (run?.state === "waiting") markWaiting(b, run, request.id);
it("ED73: A failed answer leaves the run waiting on its request, and an answer the provider can no longer take expires it", () => {
  const failed = play([
    send("go"),
    prepared(1),
    opened(1),
    settled(r(1), "provider.send", { kind: "ok" }),
    requestOpened("q"),
    { _tag: "Answer", requestId: requestId(r(1), 1), answer: "yes", summary: "yes" },
    settled(requestId(r(1), 1), "provider.respond", { kind: "failed", reason: "callback gone" }),
  ]);
  expect(failed.state.runs[r(1)]?.state).toBe("waiting");
  const { state, log } = play([
    ...proofRunning,
    requestOpened("q"),
    { _tag: "Answer", requestId: requestId(r(1), 1), answer: "yes", summary: "yes" },
    settled(requestId(r(1), 1), "provider.respond", {
      kind: "failed",
      reason: "the callback is gone",
      refused: true,
    }),
  ]);
  expect(log.at(-1)).toMatchObject({ _tag: "RequestClosed", state: "expired" });
  expect(state.requests).toEqual({});
});

// witness: apps/server/src/engine/domain/decide.questions.ts | (!READ_ANSWERS.has(driver) && offered(request, said)) → false
it("ED-CALLEDANSWER: An answer said on a call reaches the agent with what speech means after its last words, into its waiting call as in a message, the person's record keeps the plain words, and an option goes alone to an agent that matches it", () => {
  const said = { answers: { "0": "pnpm", "1": ["api", "web"] } };
  const given = (scene: ReturnType<typeof play>) =>
    scene.effects.find(({ kind }) => kind === "provider.respond")?.payload as
      | { readonly answer: { readonly answers: Record<string, string> } }
      | undefined;
  const answer: Command = {
    _tag: "Answer",
    requestId: requestId(r(1), 1),
    answer: said,
    summary: "Answered",
    call: true,
  };
  const waited = play([...running, waitedAsk, answer]);
  const heard = given(waited)?.answer.answers;
  expect(heard?.["0"]).toBe("pnpm");
  expect(heard?.["1"]).toMatch(/^api\nweb\n\n<zerops-note>They said this on a voice call/);
  const chose = play([...running, waitedAsk, { ...answer, answer: { answers: { "0": "pnpm" } } }]);
  expect(given(chose)?.answer.answers).toEqual({ "0": "pnpm" });
  // The record says the voice wrote it, so nobody takes it for their own typed word.
  const record = { ...said, call: true };
  expect(waited.events.find((e) => e._tag === "RequestAnswered")).toMatchObject(record);
  const byWord = play([...afterTurn, answer]);
  expect(byWord.events.find((e) => e._tag === "RequestAnswered")).toMatchObject(record);
  const text = "Which package manager?\npnpm\n\nWhat should it be named?\napi\nweb";
  expect(byWord.events.find((e) => e._tag === "ItemOpened")).toMatchObject({ body: { text } });
  expect(byWord.state.runs[r(2)]?.text).toContain("on a voice call");
});

// witness: apps/server/src/engine/domain/decide.questions.ts | : `Approved: ${chosen.label}`; → : command.summary;
it("ED-GRANTOFFERED: An approval takes only a grant its agent offered and its record says that grant's scope, whatever the client said; a decline always passes, and an ask that offered no list takes its answer as before; breaks: an old tab grants for this session what holds for the workspace, and the record says so", () => {
  const options = [
    { decision: "accept", label: "Allow once" },
    { decision: "acceptAlways", label: "Allow for workspace" },
    { decision: "decline", label: "Deny" },
  ] as const;
  const answered = (decision: string, offered = true) => {
    const { decision: verdict, events } = play([
      ...running,
      signal({
        kind: "request-opened",
        key: "q1",
        ask: {
          kind: "approval",
          requestKind: "command",
          detail: "git push",
          ...(offered ? { options } : {}),
        },
      }),
      {
        _tag: "Answer",
        requestId: requestId(r(1), 1),
        answer: { kind: "approval", decision },
        summary: "Approved for this session",
      },
    ]);
    const kept = events.find((e) => e._tag === "RequestAnswered");
    return verdict._tag === "Reject" ? verdict.rejection.reason : kept?.summary;
  };
  expect(answered("acceptForSession")).toBe("not-answerable");
  expect(answered("accept")).toBe("Approved");
  expect(answered("acceptAlways")).toBe("Approved: Allow for workspace");
  expect(answered("decline")).toBe("Declined");
  expect(answered("acceptForSession", false)).toBe("Approved for this session");
});
