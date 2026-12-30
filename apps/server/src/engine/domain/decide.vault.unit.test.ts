import { expect, it } from "vite-plus/test";
import {
  CommandId,
  ConversationId,
  SessionId,
  effectId,
  requestId,
  runId,
  wakeId,
  type KnownEngineEvent,
  type Principal,
  type RequestAsk,
  type TurnHandle,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import { openValueAsks, vaultAnswerWords } from "./decide.asks.ts";
import { decide } from "./decide.ts";
import { fold, stampEvents } from "./evolve.ts";
import { initialState, type ConversationState } from "./state.ts";

const conversation = ConversationId.make("mate");
const ana: Principal = { kind: "person", subject: "ana" };
const T0 = 1_000_000_000;
const r = (n: number) => runId(conversation, n);
const T = (n: number) => r(n) as string as TurnHandle;
const s1 = SessionId.make("s1");
/** A value shaped like a live Stripe key, made from parts. */
const VALUE = ["sk", "_live_", "Zq".repeat(12)].join("");

const stripe: Extract<RequestAsk, { kind: "vault" }> = {
  kind: "vault",
  key: "STRIPE_SECRET_KEY",
  scope: { kind: "shared" },
  sensitive: true,
  reason: "Stripe charges cards.",
};
const apiOwn: typeof stripe = { ...stripe, scope: { kind: "service", hostname: "api" } };
const stageSecret: Extract<RequestAsk, { kind: "secret" }> = {
  kind: "secret",
  key: "STRIPE_SECRET_KEY",
  scope: { kind: "service", hostname: "api" },
  reason: "Stripe charges cards.",
  environment: { kind: "stage", projectId: "p-stage", name: "Stage" },
};

const settled = (cause: string, kind: string, value?: unknown): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(cause, kind, 1),
  outcome: value === undefined ? { kind: "ok" } : { kind: "ok", value },
});
/** zcp's answer to the tell of a declined value. */
const toldZcp = (result: unknown): Command =>
  settled(requestId(r(1), 1), "value.declined", { result });
const signal = (
  ...signals: ReadonlyArray<Extract<Command, { _tag: "ProviderSignals" }>["signals"][number]>
): Command => ({ _tag: "ProviderSignals", sessionId: s1, signals });
const asked = (ask: RequestAsk = stripe) =>
  signal({ kind: "request-opened", turn: T(1), key: "vault:call-1", ask });
const turnEnded = (n: number) =>
  signal({ kind: "turn-ended", turn: T(n), outcome: { kind: "completed" }, source: "agent" });
const answer = (given: unknown, summary = "Saved"): Command => ({
  _tag: "Answer",
  requestId: requestId(r(1), 1),
  answer: given,
  summary,
});
const fire: Command = {
  _tag: "WakeFired",
  wakeId: wakeId(conversation, "vault-answer", requestId(r(1), 1)),
};
const stored = (
  keys: ReadonlyArray<string>,
  scope: (typeof stripe)["scope"] = { kind: "shared" },
) => signal({ kind: "vault-stored", keys, scope });

const running: ReadonlyArray<Command> = [
  { _tag: "Send", text: "set up payments" },
  settled(r(1), "run.prepare"),
  settled(r(1), "session.open", {
    sessionId: "s1",
    driver: "claude",
    model: null,
    nativeRef: "native-1",
    capabilities: { steer: false },
  }),
  settled(r(1), "provider.send", { providerTurnId: "t1" }),
];
const afterTurn: ReadonlyArray<Command> = [...running, asked(), turnEnded(1)];

/** Decides each command as Ana under a literal clock and folds what it emits; the last decision. */
const play = (steps: ReadonlyArray<Command>) => {
  let state: ConversationState = initialState(conversation);
  const log: Array<KnownEngineEvent> = [];
  let last: ReturnType<typeof decide> | undefined;
  steps.forEach((command, index) => {
    const envelope = {
      commandId: CommandId.make(`c${index}`),
      conversationId: conversation,
      principal: ana,
      command,
    };
    last = decide(state, envelope, T0 + index);
    if (last._tag === "Reject") return;
    const events = stampEvents(state.headSeq, envelope, last.step.events, T0 + index);
    log.push(...events);
    state = fold(state, events);
  });
  return { state, log, last: last! };
};

const of = <Tag extends KnownEngineEvent["_tag"]>(
  log: ReadonlyArray<KnownEngineEvent>,
  tag: Tag,
): ReadonlyArray<Extract<KnownEngineEvent, { _tag: Tag }>> =>
  log.filter((event): event is Extract<KnownEngineEvent, { _tag: Tag }> => event._tag === tag);

/** The wakes that tell the agent how its ask ended. */
const told = (log: ReadonlyArray<KnownEngineEvent>) =>
  of(log, "WakeArmed").filter(({ kind }) => kind === "vault-answer");

// witness: apps/server/src/engine/domain/decide.signals.ts | const byMessage = isRecordKeptAsk(signal.ask); → const byMessage = signal.ask.kind === "question" && signal.ask.dismissible;
it("ED24: A value the agent asks the person for does not hold the run, and waits on the person after the turn that asked it ends", () => {
  const { state, log } = play(afterTurn);
  expect(of(log, "RunWaiting")).toEqual([]);
  expect(state.runs[r(1)]?.end).toMatchObject({ kind: "completed" });
  expect(of(log, "RequestClosed")).toEqual([]);
  expect(state.requests[requestId(r(1), 1)]).toMatchObject({ kind: "vault", answerable: true });
});

// witness: apps/server/src/engine/domain/decide.asks.ts | text: vaultAnswerWords(request.vault, outcome, restarts) → text: vaultAnswerWords(request.vault, "declined", restarts)
it("ED25: A value the person saved keeps who saved it and when, and the agent is told where it went in a run of its own", () => {
  const { state, log } = play([...afterTurn, answer({ outcome: "saved" }), fire]);
  expect(of(log, "RequestAnswered")).toMatchObject([
    { requestId: requestId(r(1), 1), by: ana, summary: "Saved to Shared/STRIPE_SECRET_KEY" },
  ]);
  expect(of(log, "RequestClosed")).toEqual([]);
  expect(state.requests).toEqual({});
  expect(of(log, "RunQueued").at(-1)).toMatchObject({
    runId: r(2),
    trigger: { kind: "wake", cause: "vault-answer" },
    joins: r(1),
    principal: ana,
    text: vaultAnswerWords(stripe, "saved"),
  });
});

// witness: apps/server/src/engine/domain/decide.asks.ts | state: "declined", → state: "dismissed",
it("ED26: A value the person declined closes its ask declined, keeping who and when, and the agent is told", () => {
  const { log } = play([
    ...afterTurn,
    answer({ outcome: "declined" }, "Declined"),
    toldZcp({ outcome: "told", declined: true }),
    fire,
  ]);
  expect(of(log, "RequestAnswered")).toMatchObject([{ by: ana, summary: "Declined" }]);
  expect(of(log, "RequestClosed")).toMatchObject([{ state: "declined" }]);
  expect(of(log, "RunQueued").at(-1)).toMatchObject({
    text: vaultAnswerWords(stripe, "declined"),
  });
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (leavesEmpty(answer)) return { outcome: "leftEmpty" }; → if (leavesEmpty(answer)) return { outcome: "declined" };
it("ED-VALUELEFTEMPTY: A value the person leaves empty closes its ask declined, recorded as left empty where it stands, tells zcp as any decline, and tells the agent it is empty on purpose, in the Mate's own project and in a stage alike; breaks: the agent asks again for a value the person said the app works without, or takes it for refused", () => {
  const empty = answer({ outcome: "declined", empty: true });
  const own = play([...afterTurn, empty, toldZcp({ outcome: "told", declined: true }), fire]);
  const stage = play([...running, asked(stageSecret), turnEnded(1), empty, fire]);
  const ended = ({ log }: ReturnType<typeof play>) => [
    of(log, "RequestAnswered").map(({ summary }) => summary),
    of(log, "RequestClosed").map(({ state }) => state),
    of(log, "RunQueued")
      .at(-1)
      ?.text?.startsWith("Secret request for STRIPE_SECRET_KEY: left empty in "),
  ];
  expect(ended(own)).toEqual([["Left empty in Shared/STRIPE_SECRET_KEY"], ["declined"], true]);
  expect(ended(stage)).toEqual([
    ["Left empty in Stage · api/STRIPE_SECRET_KEY"],
    ["declined"],
    true,
  ]);
  const answered = play([...afterTurn, empty]).last;
  if (answered._tag === "Reject") throw new Error("the answer was refused");
  expect(answered.step.effects.map(({ kind }) => kind)).toContain("value.declined");
});

// witness: apps/server/src/engine/domain/decide.asks.ts | leave the variable as it is and say so to the person." → remove it with zerops_env action=delete."
it("ED-VALUEDECLINED: a declined value is told to zcp with its key, its vault and when its card opened, and the agent is woken only once zcp's answer is in, saying so when zcp did not take it; a saved value or one left empty in a stage tells zcp nothing; breaks: a Draft waits on a value the person declined, or the agent deletes a living value it was told to forget", () => {
  const declined = play([...running, asked(apiOwn), turnEnded(1), answer({ outcome: "declined" })]);
  if (declined.last._tag === "Reject") throw new Error("the decline was refused");
  expect(declined.last.step.effects.map(({ kind, payload }) => ({ kind, payload }))).toContainEqual(
    {
      kind: "value.declined",
      payload: { key: "STRIPE_SECRET_KEY", service: "api", at: T0 + running.length },
    },
  );
  const words = (...steps: ReadonlyArray<Command>) =>
    told(play([...afterTurn, answer({ outcome: "declined" }), ...steps]).log).map(
      ({ text }) => text,
    );
  expect(words()).toEqual([]);
  expect(words(toldZcp({ outcome: "told", declined: true }))).toEqual([
    vaultAnswerWords(stripe, "declined"),
  ]);
  const [missed] = words(toldZcp({ outcome: "failed", reason: "no such verb" }));
  expect(missed).toContain("Mate could not tell zcp so (no such verb)");
  expect(missed).toContain("leave the variable as it is");
  expect(missed).not.toContain("delete");
  for (const [ask, given] of [
    [stripe, { outcome: "saved" }],
    [stageSecret, { outcome: "declined", empty: true }],
  ] as const) {
    const { last, log } = play([...running, asked(ask), turnEnded(1), answer(given)]);
    if (last._tag === "Reject") throw new Error("the answer was refused");
    expect(last.step.effects.map(({ kind }) => kind)).not.toContain("value.declined");
    expect(told(log)).toHaveLength(1);
  }
});

// witness: apps/server/src/engine/domain/decide.asks.ts | ...(environment === undefined ? {} : { environment }), →
it("ED-VALUEDECLINED-STAGE: a declined value of a stage or production is told to zcp with its project, the agent woken only once zcp has answered, saying that a later request may ask again when zcp did not take it; breaks: the next conversation asks for a stage's value again", () => {
  const there = [...running, asked(stageSecret), turnEnded(1), answer({ outcome: "declined" })];
  const stage = play(there);
  if (stage.last._tag === "Reject") throw new Error("the decline was refused");
  expect(stage.last.step.effects.map(({ kind, payload }) => ({ kind, payload }))).toContainEqual({
    kind: "value.declined",
    payload: {
      key: "STRIPE_SECRET_KEY",
      service: "api",
      environment: "p-stage",
      at: T0 + running.length,
    },
  });
  expect(told(stage.log)).toEqual([]);
  const stageWords = (result: unknown) => told(play([...there, toldZcp(result)]).log)[0]?.text;
  expect(stageWords({ outcome: "told", declined: true })).toBe(
    "Secret request for STRIPE_SECRET_KEY in Stage: declined.",
  );
  expect(stageWords({ outcome: "failed", reason: "zcp does not know the decline" })).toMatch(
    /Mate could not tell zcp so \(zcp does not know the decline\): a later request may ask for it again\.$/u,
  );
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (signal.ask.kind === "vault") settleValue(b, signal.ask); →
it("ED-VALUEANEW: a value asked anew takes the place of its earlier card, another vault's card stands, a repeat zcp names changes nothing, and a decline tells zcp when its own card opened; breaks: an old card declines a newer request, or a repeat wipes what the person is typing", () => {
  const again = (key: string, repeat?: true) =>
    signal({
      kind: "request-opened",
      turn: T(1),
      key: `vault:${key}`,
      ask: stripe,
      ...(repeat === undefined ? {} : { repeat }),
    });
  const second = requestId(r(1), 2);
  const repeated = play([...running, asked(), again("call-2", true)]);
  expect(Object.keys(repeated.state.requests)).toEqual([requestId(r(1), 1)]);
  expect(of(repeated.log, "RequestClosed")).toEqual([]);
  const anew = play([
    ...running,
    asked(),
    signal({ kind: "request-opened", turn: T(1), key: "vault:api", ask: apiOwn }),
    again("call-3"),
    { _tag: "Answer", requestId: requestId(r(1), 3), answer: { outcome: "declined" }, summary: "" },
  ]);
  expect(of(anew.log, "RequestClosed")).toMatchObject([
    { requestId: requestId(r(1), 1), state: "dismissed" },
    { requestId: requestId(r(1), 3), state: "declined" },
  ]);
  expect(Object.keys(anew.state.requests)).toEqual([second]);
  if (anew.last._tag === "Reject") throw new Error("the decline was refused");
  expect(anew.last.step.effects.find(({ kind }) => kind === "value.declined")?.payload).toEqual({
    key: "STRIPE_SECRET_KEY",
    at: T0 + running.length + 2,
  });
});

// witness: apps/server/src/engine/domain/decide.asks.ts | : `Already in ${place}`, → : `Saved to ${place}`,
it("ED-VALUEHELD: zcp's word that an asked value is there answers its open ask, in the Mate's project or a stage, naming where it is, and wakes the agent for the person who asked; told again, or after a person answered, it changes nothing, and a late answer is refused; breaks: a person is asked for a value that is there, or their answer writes over it", () => {
  const held: Command = { _tag: "ValueHeldTold", requestId: requestId(r(1), 1) };
  for (const [ask, place] of [
    [stripe, "Shared/STRIPE_SECRET_KEY"],
    [stageSecret, "Stage · api/STRIPE_SECRET_KEY"],
  ] as const) {
    const { state, log, last } = play([
      ...running,
      asked(ask),
      turnEnded(1),
      held,
      held,
      answer({ outcome: "saved", ...(ask.kind === "secret" ? { projectId: "p-stage" } : {}) }),
    ]);
    expect(of(log, "RequestAnswered").map(({ summary }) => summary)).toEqual([
      `Already in ${place}`,
    ]);
    expect(state.requests).toEqual({});
    const wakes = told(log);
    expect(wakes.map(({ principal }) => principal)).toEqual([ana]);
    expect(wakes[0]?.text).toContain(`already set in ${place}`);
    expect(last).toMatchObject({ _tag: "Reject" });
  }
  const answered = play([...afterTurn, answer({ outcome: "saved" }), held]);
  expect(of(answered.log, "RequestAnswered")).toHaveLength(1);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | declined: empty === true, → declined: false,
it("ED-VALUEEMPTYTOLD: zcp's word that a person left an asked value empty on a release or a Stage closes its ask as left empty on its card would, and the agent hears that no value comes, not that one is set; breaks: the agent builds on a key it was told is there", () => {
  const { log } = play([
    ...running,
    asked(stageSecret),
    turnEnded(1),
    { _tag: "ValueHeldTold", requestId: requestId(r(1), 1), empty: true },
  ]);
  const place = "Stage · api/STRIPE_SECRET_KEY";
  expect(of(log, "RequestAnswered").map(({ summary }) => summary)).toEqual([
    `Left empty in ${place}`,
  ]);
  expect(of(log, "RequestClosed").map(({ state }) => state)).toEqual(["declined"]);
  expect(told(log)[0]?.text).toContain(`left empty in ${place} on purpose`);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (recipe === true) { → if (recipe === true && empty === true) {
it("ED-VALUERECIPETOLD: zcp's word that main's recipe gives an asked value now closes its ask without a value, and the agent hears that it is not there yet and what brings it, the next release or a Stage's next Update; breaks: a person is asked for a value nobody needs from them, or the agent builds on one that is not there", () => {
  const production: RequestAsk = {
    ...stageSecret,
    environment: { kind: "production", projectId: "p-prod", name: "Production" },
  };
  for (const [ask, place, brings] of [
    [stageSecret, "Stage · api/STRIPE_SECRET_KEY", "the next Update of that Stage"],
    [production, "Production · api/STRIPE_SECRET_KEY", "the next release"],
  ] as const) {
    const { log } = play([
      ...running,
      asked(ask),
      turnEnded(1),
      { _tag: "ValueHeldTold", requestId: requestId(r(1), 1), recipe: true },
    ]);
    expect(of(log, "RequestAnswered").map(({ summary }) => summary)).toEqual([
      `Given by the recipe in ${place}`,
    ]);
    expect(of(log, "RequestClosed").map(({ state }) => state)).toEqual(["declined"]);
    expect(told(log)[0]?.text).toContain(
      `It is not in ${place} yet: Mate writes it there with ${brings}`,
    );
  }
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (ask === undefined || replace === undefined) return []; → if (ask === undefined) return [];
it("ED-VALUEASKS: the open asks for a value name what zcp is asked: the key, a service's own vault, a stage's project and whether a new value replaces the one there; an ask recorded before it said so is none; breaks: a card asking for a new key closes on the old one", () => {
  const open = (ask: RequestAsk) => openValueAsks(play([...running, asked(ask)]).state);
  const id = requestId(r(1), 1);
  expect(open(stripe)).toEqual([]);
  expect(open({ ...apiOwn, replace: true })).toEqual([
    { requestId: id, key: "STRIPE_SECRET_KEY", service: "api", replace: true },
  ]);
  expect(open(stageSecret)).toEqual([
    {
      requestId: id,
      key: "STRIPE_SECRET_KEY",
      service: "api",
      environment: "p-stage",
      replace: false,
    },
  ]);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (outcome !== "saved" || Object.keys(rest).length > 0) return null; → if (outcome !== "saved") return null;
it("ED27: A secret the person gives never reaches the Mate's records or its agent", () => {
  // A client that put the value where only an outcome goes is refused; one that put it in the
  // summary has its words replaced by the engine's own.
  const refused = play([...afterTurn, answer({ outcome: "saved", value: VALUE })]);
  expect(refused.last).toMatchObject({ _tag: "Reject" });
  const { log } = play([...afterTurn, answer({ outcome: "saved" }, VALUE), fire]);
  expect(JSON.stringify(log)).not.toContain(VALUE);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (outcome !== "saved" || Object.keys(rest).length > 0) return null; → if (Object.keys(rest).length > 0) return null;
it("ED28: A value's ask is answered once, and an answer that is not saved or declined is refused", () => {
  const twice = play([...afterTurn, answer({ outcome: "saved" }), answer({ outcome: "saved" })]);
  expect(twice.last).toMatchObject({ _tag: "Reject" });
  // No outcome.
  expect(play([...afterTurn, answer({})]).last).toMatchObject({ _tag: "Reject" });
  // An outcome the engine does not know.
  expect(play([...afterTurn, answer({ outcome: "maybe" })]).last).toMatchObject({ _tag: "Reject" });
  // A question's answer.
  expect(play([...afterTurn, answer({ answers: { "0": "yes" } })]).last).toMatchObject({
    _tag: "Reject",
  });
  // Nothing.
  expect(play([...afterTurn, answer(null)]).last).toMatchObject({ _tag: "Reject" });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | : signal.scope.kind === "service" && signal.scope.hostname === scope.hostname; → : signal.scope.kind === "service";
it("ED29: The agent storing the key it asked the person for, in the vault it asked for, answers the ask saved; storing another key, or in another vault, leaves the ask open", () => {
  const answers = (ask: typeof stripe, storing: Command, summary: string) => {
    const { state, log } = play([...running, asked(ask), turnEnded(1), storing]);
    expect(of(log, "RequestAnswered")).toMatchObject([{ requestId: requestId(r(1), 1), summary }]);
    expect(of(log, "RequestClosed")).toEqual([]);
    expect(state.requests).toEqual({});
  };
  const staysOpen = (ask: typeof stripe, storing: Command) => {
    const { state, log } = play([...running, asked(ask), turnEnded(1), storing]);
    expect(of(log, "RequestAnswered")).toEqual([]);
    expect(state.requests[requestId(r(1), 1)]).toMatchObject({ kind: "vault", answerable: true });
  };
  // Shared.
  answers(stripe, stored(["STRIPE_SECRET_KEY"]), "Saved to Shared/STRIPE_SECRET_KEY");
  // A service's own vault.
  answers(
    apiOwn,
    stored(["SUPPORT_EMAIL", "STRIPE_SECRET_KEY"], { kind: "service", hostname: "api" }),
    "Saved to api/STRIPE_SECRET_KEY",
  );
  // Another key.
  staysOpen(stripe, stored(["STRIPE_PUBLIC_KEY"]));
  // The key in a service's vault, asked for Shared.
  staysOpen(stripe, stored(["STRIPE_SECRET_KEY"], { kind: "service", hostname: "api" }));
  // The key in Shared, asked for a service's vault.
  staysOpen(apiOwn, stored(["STRIPE_SECRET_KEY"]));
  // The key in another service's vault.
  staysOpen(apiOwn, stored(["STRIPE_SECRET_KEY"], { kind: "service", hostname: "web" }));
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (notRestarted === undefined) return; → return;
it("ED-RESTARTAFTERHELD: If a value check or a decline wins the race with a save, the agent hears a restart failure once; breaks: the service still runs without the value and nobody hears why", () => {
  const texts = (...steps: ReadonlyArray<Command>) =>
    of(
      play([...afterTurn, { _tag: "ValueHeldTold", requestId: requestId(r(1), 1) }, ...steps]).log,
      "WakeArmed",
    ).flatMap(({ text }) => (text === null ? [] : [text]));
  const failed = restartedTold({
    restarted: [],
    stopped: [],
    failed: { serviceId: "s-api", code: "token_expired", left: ["s-api"] },
  });
  expect(texts(restartedTold())).toHaveLength(1);
  expect(texts(failed)[1]).toBe(
    "STRIPE_SECRET_KEY is saved, but api didn't restart: the person's Zerops sign-in ended before it.",
  );
  const { log } = play([...afterTurn, answer({ outcome: "declined" }), failed, failed]);
  expect(of(log, "RequestAnswered").map((event) => event.ended)).toEqual([{ how: "declined" }]);
  expect(of(log, "RequestClosed").map((event) => event.state)).toEqual(["declined"]);
  expect(of(log, "WakeArmed").filter((wake) => wake.kind === "vault-restart")).toHaveLength(1);
});

const restartedTold = (
  over: Partial<Extract<Command, { _tag: "VaultRestartedTold" }>> = {},
): Command => ({
  _tag: "VaultRestartedTold",
  requestId: requestId(r(1), 1),
  projectId: "p-own",
  ownProject: true,
  keys: ["STRIPE_SECRET_KEY"],
  restarted: ["s-api"],
  stopped: ["s-worker"],
  failed: null,
  names: { "s-api": "api", "s-worker": "worker" },
  ...over,
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (told.failed?.code === "not_written") return; → if (told.failed?.code === "none") return;
it("ED-VAULTRESTARTED: HQ's vault-restarted answers the vault ask it names saved, telling the agent what restarted, what is stopped and where the restarts stopped; HQ telling it again, a save HQ found nothing written for, another project's or another key's restarts answer nothing; breaks: the ask waits on the tab that saved, or an unwritten save reads as saved", () => {
  const answered = (...steps: ReadonlyArray<Command>) => {
    const { state, log } = play([...afterTurn, ...steps, fire]);
    return {
      open: Object.keys(state.requests).length,
      summaries: of(log, "RequestAnswered").map((each) => each.summary),
      text: of(log, "RunQueued").at(-1)?.text,
    };
  };
  expect(answered(restartedTold(), restartedTold())).toEqual({
    open: 0,
    summaries: ["Saved to Shared/STRIPE_SECRET_KEY"],
    text: vaultAnswerWords(stripe, "saved", { restarted: ["api"], stopped: ["worker"] }),
  });
  const failed = answered(
    restartedTold({
      restarted: [],
      stopped: [],
      failed: { serviceId: "s-api", code: "token_expired", left: ["s-api", "s-worker"] },
    }),
  );
  expect(failed.summaries).toEqual(["Saved to Shared/STRIPE_SECRET_KEY; api didn't restart"]);
  expect(failed.text).toContain(
    "api didn't restart: the person's Zerops sign-in ended before it; worker not restarted either",
  );
  const open = (told: Command) => answered(told).summaries;
  expect(
    open(restartedTold({ failed: { serviceId: null, code: "not_written", left: ["s-api"] } })),
  ).toEqual([]);
  expect(open(restartedTold({ ownProject: false }))).toEqual([]);
  expect(open(restartedTold({ keys: ["OTHER"] }))).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (request.secret?.environment.projectId !== refused.environment) continue; → if (false) continue;
it("ED-VAULTWITHDRAWN: a value its person refused in the chat closes its open ask unanswered once the Mate withdraws it, matched by key, vault and environment, and wakes nobody; breaks: the card goes on calling a person who already said no, or another ask closes with it", () => {
  const production: typeof stageSecret = {
    ...stageSecret,
    environment: { kind: "production", projectId: "p-prod", name: "Production" },
  };
  const refused = (ask: RequestAsk, fields: { key?: string; environment?: string } = {}) => {
    const { log, state } = play([
      ...running,
      asked(ask),
      turnEnded(1),
      signal({
        kind: "vault-withdrawn",
        key: "STRIPE_SECRET_KEY",
        scope: { kind: "service", hostname: "api" },
        ...fields,
      }),
    ]);
    expect(told(log)).toEqual([]);
    expect(of(log, "RequestAnswered")).toEqual([]);
    return Object.keys(state.requests).length === 0;
  };
  expect(refused(apiOwn)).toBe(true);
  expect(refused(stageSecret, { environment: "p-stage" })).toBe(true);
  expect(refused(stripe)).toBe(false);
  expect(refused(apiOwn, { key: "OTHER" })).toBe(false);
  expect(refused(production, { environment: "p-stage" })).toBe(false);
  expect(refused(stageSecret)).toBe(false);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | how: "recipe" → how: "declined"
it("ED-VALUEENDING: A value card distinguishes a recipe, a refusal, an empty value and a save with a failed restart; breaks: a report without names hides a failed restart", () => {
  const id = requestId(r(1), 1);
  const ending = (command: Command, ask: RequestAsk = stageSecret) =>
    of(play([...running, asked(ask), turnEnded(1), command]).log, "RequestAnswered").map(
      (event) => event.ended,
    );
  const failed = { hostname: "api", reason: "stopped" };
  const report = { serviceId: "s-api", code: "token_expired", left: ["s-api"] };
  expect([
    ending({ _tag: "ValueHeldTold", requestId: id, recipe: true }),
    ending(answer({ outcome: "declined" })),
    ending(answer({ outcome: "declined", empty: true }), stripe),
    ending(
      answer({ outcome: "saved", projectId: "p-stage", notRestarted: failed, value: VALUE }, VALUE),
    ),
    ending({ _tag: "ValueHeldTold", requestId: id }),
    ending(stored([stripe.key]), stripe),
    ending(restartedTold({ failed: report }), stripe),
    ending(restartedTold({ failed: report, names: {} }), stripe),
    ending(restartedTold({ failed: report, names: {}, projectId: "p-stage", ownProject: false }), {
      ...stageSecret,
      restart: [{ serviceId: "s-api", hostname: "api" }],
    }),
  ]).toEqual([
    [{ how: "recipe" }],
    [{ how: "declined" }],
    [{ how: "left-empty" }],
    [{ how: "given", notRestarted: "api" }],
    [{ how: "was-there" }],
    [{ how: "given" }],
    [{ how: "given", notRestarted: "api" }],
    [{ how: "given" }],
    [{ how: "given", notRestarted: "api" }],
  ]);
});
