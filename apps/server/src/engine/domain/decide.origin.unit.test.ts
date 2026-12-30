import { expect, it } from "vite-plus/test";
import {
  CommandId,
  ConversationId,
  SessionId,
  effectId,
  requestId,
  runId,
  type KnownEngineEvent,
  type Principal,
  type RequestAsk,
  type TurnHandle,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import { ORIGIN_ANSWER_WAKE, originMayAnswer } from "./decide.asks.ts";
import { decide } from "./decide.ts";
import { fold, stampEvents } from "./evolve.ts";
import { initialState, type ConversationState } from "./state.ts";

const conversation = ConversationId.make("mate");
const ana: Principal = { kind: "person", subject: "ana" };
const T0 = 1_000_000_000;
const r = (n: number) => runId(conversation, n);
const T = (n: number) => r(n) as string as TurnHandle;
const s1 = SessionId.make("s1");
const KILN = "https://github.com/acme/kiln";

const origin = (repo: string, url = KILN): Extract<RequestAsk, { kind: "origin" }> => ({
  kind: "origin",
  url,
  repo,
  reason: "Finished work goes back there.",
});

const settled = (cause: string, kind: string, value?: unknown): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(cause, kind, 1),
  outcome: value === undefined ? { kind: "ok" } : { kind: "ok", value },
});
const signal = (
  ...signals: ReadonlyArray<Extract<Command, { _tag: "ProviderSignals" }>["signals"][number]>
): Command => ({ _tag: "ProviderSignals", sessionId: s1, signals });
let calls = 0;
const asked = (ask: Extract<RequestAsk, { kind: "origin" }>) =>
  signal({ kind: "request-opened", turn: T(1), key: `origin:call-${String(++calls)}`, ask });
const settledOrigin = (url: string, how: "connected" | "withdrawn", repo?: string): Command =>
  signal({ kind: "origin-settled", url, how, ...(repo === undefined ? {} : { repo }) });

const running: ReadonlyArray<Command> = [
  { _tag: "Send", text: "set up development for acme/kiln" },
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

/** Decides each command under a literal clock and folds what it emits. */
const play = (steps: ReadonlyArray<Command>, by: (command: Command) => Principal = () => ana) => {
  let state: ConversationState = initialState(conversation);
  const log: Array<KnownEngineEvent> = [];
  steps.forEach((command, index) => {
    const envelope = {
      commandId: CommandId.make(`c${index}`),
      conversationId: conversation,
      principal: by(command),
      command,
    };
    const decided = decide(state, envelope, T0 + index);
    if (decided._tag === "Reject") return;
    const events = stampEvents(state.headSeq, envelope, decided.step.events, T0 + index);
    log.push(...events);
    state = fold(state, events);
  });
  return { state, log };
};

const of = <Tag extends KnownEngineEvent["_tag"]>(
  log: ReadonlyArray<KnownEngineEvent>,
  tag: Tag,
): ReadonlyArray<Extract<KnownEngineEvent, { _tag: Tag }>> =>
  log.filter((event): event is Extract<KnownEngineEvent, { _tag: Tag }> => event._tag === tag);

/** The repositories whose origin asks still wait on the person. */
const stillAsked = (state: ConversationState) =>
  Object.values(state.requests).flatMap((request) =>
    request.origin === undefined ? [] : [request.origin.repo],
  );

/** apidev and webdev asked about one address, then `settling`: what stays open, and what the agent hears. */
const settle = (settling: Command, open: ReadonlyArray<string>) => {
  const { state, log } = play([
    ...running,
    asked(origin("apidev")),
    asked(origin("webdev")),
    settling,
  ]);
  expect(stillAsked(state)).toEqual(open);
  expect(of(log, "RequestAnswered")).toEqual([]);
  expect(of(log, "RequestClosed").every((closed) => closed.state === "dismissed")).toBe(true);
  expect(of(log, "WakeArmed").filter((wake) => wake.kind === ORIGIN_ANSWER_WAKE)).toEqual([]);
};

// witness: apps/server/src/engine/domain/decide.signals.ts | sameOriginAddress(asked.url, url) && (repo === undefined || asked.repo === repo) → sameOriginAddress(asked.url, url)
it("ED1: An origin ask is closed without the person's answer, and the agent hears nothing, once zcp says its repository's address already is an origin in HQ or the Mate withdraws it; another repository's ask of that address and an ask of another address stay open", () => {
  // zcp told the agent the person's pick would come for webdev: that ask waits for its own word.
  settle(settledOrigin(KILN, "connected", "apidev"), ["webdev"]);
  settle(settledOrigin(KILN, "withdrawn", "apidev"), ["webdev"]);
  settle(settledOrigin("https://github.com/acme/other", "connected", "apidev"), [
    "apidev",
    "webdev",
  ]);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | sameOriginAddress(request.origin.url, url)); → request.origin.url === url && request.origin.repo === repo);
it("ED-SAMEADDRESS: HQ's told origin reaches the conversations asking of its repository and those asking of the same address for another one, never one asking of neither; breaks: an address connected as one repository leaves another's ask of it open for good", () => {
  const may = (repo: string, asking: string, url: string | null) =>
    originMayAnswer({ origin: { repo, url: asking } } as never, "apidev", url);
  expect([
    may("apidev", KILN, null),
    may("webdev", `${KILN}.git`, KILN),
    may("webdev", "https://github.com/acme/other", KILN),
    may("webdev", KILN, null),
  ]).toEqual([true, true, false, false]);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | asked.repo === repo && sameOriginAddress(asked.url, url) → sameOriginAddress(asked.url, url)
it("ED2: An origin asked again for the same repository supersedes the earlier ask, never another repository's", () => {
  const { state, log } = play([
    ...running,
    asked(origin("apidev")),
    asked(origin("webdev")),
    asked(origin("apidev")),
  ]);
  expect(stillAsked(state).toSorted()).toEqual(["apidev", "webdev"]);
  expect(of(log, "RequestClosed")).toMatchObject([
    { requestId: requestId(r(1), 1), state: "dismissed" },
  ]);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (ended.declined) { → if (!ended.declined) {
it("ED3: An origin ask the person answered stays as the person answered it", () => {
  const { log } = play([
    ...running,
    asked(origin("apidev")),
    {
      _tag: "Answer",
      requestId: requestId(r(1), 1),
      answer: { outcome: "declined" },
      summary: "Kept in Mate",
    },
    settledOrigin(KILN, "withdrawn"),
  ]);
  expect(of(log, "RequestAnswered")).toMatchObject([{ summary: "Kept in Mate" }]);
  expect(of(log, "RequestClosed")).toMatchObject([{ state: "declined" }]);
});

const mirror = (repo: string): RequestAsk => ({ kind: "mirror", repo, reason: null });
const askedAny = (ask: RequestAsk) =>
  signal({ kind: "request-opened", turn: T(1), key: `ask:call-${String(++calls)}`, ask });
const told = (repo: string, mode: string | null, main = "copied", url = KILN): Command => ({
  _tag: "OriginTold",
  repo,
  origin: mode === null ? null : { url, mode, main },
});
/** What each ask of the conversation ended as, by repository: answered summaries and closes. */
const ended = (steps: ReadonlyArray<Command>) => {
  const { state, log } = play([...running, ...steps]);
  return {
    open: Object.values(state.requests).flatMap((request) =>
      request.origin !== undefined
        ? [request.origin.repo]
        : request.mirror !== undefined
          ? [`mirror:${request.mirror.repo}`]
          : [],
    ),
    answered: of(log, "RequestAnswered").map((answered) => answered.summary),
    closed: of(log, "RequestClosed").map((closed) => closed.state),
    woken: of(log, "WakeArmed").map((wake) => wake.kind),
  };
};

// witness: apps/server/src/engine/domain/decide.asks.ts | origin.main === "copied" || origin.main === "paused" → origin.main === "copied" || origin.main === "paused" || origin.main === "copying"
it("ED-ORIGINTOLD: HQ's origin of a repository answers its open origin ask as kept on GitHub once HQ keeps the asked address on GitHub with main copied or paused, and tells the agent; a main still copying, another repository's ask and HQ telling the same origin again answer nothing more; breaks: the ask waits on a tab that shows the conversation, or is answered before GitHub holds main", () => {
  const copying = ended([
    asked(origin("apidev")),
    asked(origin("webdev")),
    told("apidev", "github", "copying"),
  ]);
  expect(copying).toMatchObject({ open: ["apidev", "webdev"], answered: [] });
  const copied = ended([
    asked(origin("apidev")),
    asked(origin("webdev", "https://github.com/acme/web")),
    told("apidev", "github", "copying"),
    told("apidev", "github", "copied", `${KILN}.git`),
    told("apidev", "github", "paused"),
  ]);
  expect(copied.open).toEqual(["webdev"]);
  expect(copied.answered).toEqual(["Kept on GitHub"]);
  expect(copied.closed).toEqual([]);
  expect(copied.woken.filter((kind) => kind === ORIGIN_ANSWER_WAKE)).toHaveLength(1);
  expect(
    ended([
      asked(origin("apidev")),
      told("apidev", "github", "copied", "https://github.com/acme/other"),
    ]).open,
  ).toEqual(["apidev"]);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | (settled === "followed" && asked.repo !== told.repo) → asked.repo !== told.repo
it("ED-ORIGINSHARED: HQ connecting an address on GitHub answers every open ask of that address, whichever repository each was asked for, naming the repository it is connected as, while a follow answers only its own repository's ask; breaks: two parts of one address leave the second card open for good, since an address is connected once", () => {
  const both = [asked(origin("apidev")), asked(origin("webdev"))];
  const connected = play([...running, ...both, told("apidev", "github")]);
  expect(of(connected.log, "RequestAnswered").map((answered) => answered.summary)).toEqual([
    "Kept on GitHub",
    "Kept on GitHub",
  ]);
  expect(
    of(connected.log, "WakeArmed")
      .filter((wake) => wake.kind === ORIGIN_ANSWER_WAKE)
      .every((wake) => wake.text?.includes("connected as apidev")),
  ).toBe(true);
  expect(ended([...both, told("apidev", "follow")])).toMatchObject({
    open: ["webdev"],
    answered: ["Kept in Mate"],
  });
});

// witness: apps/server/src/engine/domain/decide.asks.ts | origin.mode === "follow" ? "followed" → origin.mode === "followed" ? "followed"
it("ED-ORIGINFOLLOW: HQ following the asked address answers the origin ask as kept in Mate, while GitHub refusing the copy leaves it open, so the copy HQ makes once the person fixes GitHub still answers it; breaks: an ask kept in Mate waits forever, or a refused copy closes the ask as kept in Mate", () => {
  expect(ended([asked(origin("apidev")), told("apidev", "follow")])).toMatchObject({
    open: [],
    answered: ["Kept in Mate"],
    closed: ["declined"],
  });
  expect(
    ended([
      asked(origin("apidev")),
      told("apidev", "github", "refused"),
      told("apidev", "github", "copied"),
    ]),
  ).toMatchObject({ open: [], answered: ["Kept on GitHub"], closed: [] });
  expect(ended([asked(origin("apidev")), told("apidev", "github", "refused")]).open).toEqual([
    "apidev",
  ]);
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (!onGithub) continue; → if (false) continue;
it("ED-ORIGINMIRROR: HQ keeping a repository on GitHub with main copied or paused answers its open ask to connect it to GitHub as connected at that address; no origin, a follow, a copy still running or refused, or another repository's leaves it open; breaks: the mirror card waits on a tab that shows the conversation, or a follow reads as a mirror", () => {
  expect(ended([askedAny(mirror("app")), told("app", null)]).open).toEqual(["mirror:app"]);
  expect(ended([askedAny(mirror("app")), told("api", "github")]).open).toEqual(["mirror:app"]);
  expect(ended([askedAny(mirror("app")), told("app", "follow")]).open).toEqual(["mirror:app"]);
  expect(ended([askedAny(mirror("app")), told("app", "github", "refused")]).open).toEqual([
    "mirror:app",
  ]);
  expect(ended([askedAny(mirror("app")), told("app", "github")])).toMatchObject({
    open: [],
    answered: [`Connected to ${KILN}`],
    closed: [],
  });
});

// witness: apps/server/src/engine/domain/decide.asks.ts | joins === null && b.envelope.principal.kind !== "engine" → joins === null
it("ED-ORIGINWAKE: HQ's origin answering an ask an earlier run opened wakes the agent for the person who asked, never for the engine, which no run acts for; breaks: the card is answered while the agent's wake is refused", () => {
  const { state, log } = play(
    [
      ...running,
      asked(origin("apidev")),
      signal({
        kind: "turn-ended",
        turn: T(1),
        outcome: { kind: "completed" },
        source: "agent",
      }),
      { _tag: "Send", text: "and something else" },
      told("apidev", "follow"),
    ],
    (command) => (command._tag === "OriginTold" ? { kind: "engine" } : ana),
  );
  expect(state.latestRunId).toBe(r(2));
  expect(
    of(log, "WakeArmed")
      .filter((wake) => wake.kind === ORIGIN_ANSWER_WAKE)
      .map((wake) => wake.principal),
  ).toEqual([ana]);
});

/** The effects the person's answer to the first origin ask asks for. */
const answeredEffects = (url: string, outcome: "connected" | "declined") => {
  const { state } = play([...running, asked(origin("apidev", url))]);
  const command: Command = {
    _tag: "Answer",
    requestId: requestId(r(1), 1),
    answer: { outcome },
    summary: outcome === "connected" ? "Kept on GitHub" : "Kept in Mate",
  };
  const decided = decide(
    state,
    { commandId: CommandId.make("answer"), conversationId: conversation, principal: ana, command },
    T0 + 100,
  );
  if (decided._tag === "Reject") throw new Error("the answer was refused");
  return decided.step.effects.map(({ kind, payload }) => ({ kind, payload }));
};

// witness: apps/server/src/engine/domain/decide.asks.ts | const tellsZcp = !onGithubAddress(request.origin.url); → const tellsZcp = false;
it("ED-ORIGINTELL: the person keeping an address outside GitHub in Mate tells zcp (origin.answered with the asked repository and address), since HQ records no origin there; an address on GitHub, kept in Mate or on GitHub, tells zcp nothing, as HQ's record ends that ask; breaks: zcp's ask outside GitHub holds the parts' birth forever", () => {
  const GITLAB = "https://gitlab.com/acme/kiln";
  expect(answeredEffects(GITLAB, "declined")).toContainEqual({
    kind: "origin.answered",
    payload: { repo: "apidev", url: GITLAB },
  });
  expect(answeredEffects(KILN, "declined").map(({ kind }) => kind)).not.toContain(
    "origin.answered",
  );
  expect(answeredEffects(KILN, "connected").map(({ kind }) => kind)).not.toContain(
    "origin.answered",
  );
});

/** Keep in Mate on an address outside GitHub, then zcp's tell settling as `told`. */
const keptOutsideGithub = (told: ReadonlyArray<Command>) => {
  const GITLAB = "https://gitlab.com/acme/kiln";
  const answer: Command = {
    _tag: "Answer",
    requestId: requestId(r(1), 1),
    answer: { outcome: "declined" },
    summary: "Kept in Mate",
  };
  const woken = (log: ReadonlyArray<KnownEngineEvent>) =>
    of(log, "WakeArmed").filter((wake) => wake.kind === ORIGIN_ANSWER_WAKE);
  const before = play([...running, asked(origin("apidev", GITLAB)), answer]);
  const after = play([...running, asked(origin("apidev", GITLAB)), answer, ...told]);
  return { before: woken(before.log), after: woken(after.log) };
};

// witness: apps/server/src/engine/domain/decide.asks.ts | if (ended.held === true) return wake; → if (false) return wake;
it("ED-ORIGINTOLDFIRST: the person keeping an address outside GitHub in Mate wakes the agent only once zcp's tell settled, so its next origin step is never refused as unanswered; a tell zcp did not take still wakes it, saying so; breaks: the agent's first plan after Keep in Mate is refused \"has not answered\"", () => {
  const cause = requestId(r(1), 1);
  const told = keptOutsideGithub([
    settled(cause, "origin.answered", {
      repo: "apidev",
      url: "https://gitlab.com/acme/kiln",
      result: { outcome: "told", ended: true },
    }),
  ]);
  expect(told.before).toEqual([]);
  expect(told.after.map((wake) => wake.text)).toEqual([
    "Origin request for https://gitlab.com/acme/kiln: kept in Mate as apidev, not connected to GitHub.",
  ]);
  expect(told.after.map((wake) => wake.principal)).toEqual([ana]);
  const failed = keptOutsideGithub([
    {
      _tag: "EffectSettled",
      effectId: effectId(cause, "origin.answered", 1),
      outcome: { kind: "failed", reason: "zcp did not answer" },
    },
  ]);
  expect(failed.before).toEqual([]);
  expect(failed.after).toHaveLength(1);
  expect(failed.after[0]?.text).toContain("Mate could not tell zcp so (zcp did not answer)");
  const refused = keptOutsideGithub([
    settled(cause, "origin.answered", { result: { outcome: "refused", code: "ask_differs" } }),
  ]);
  expect(refused.after[0]?.text).toContain("zcp refused it: ask_differs");
});

// witness: apps/server/src/engine/domain/decide.asks.ts | if (outcome.kind === "connected") return; →
it("ED-ORIGINCLIENT: An older tab cannot settle a copying or refused repository and HQ's completed copy answers each ask once", () => {
  for (const ask of [origin("app"), mirror("app")]) {
    const steps: Command[] = [
      askedAny(ask),
      told("app", "github", "copying"),
      {
        _tag: "Answer",
        requestId: requestId(r(1), 1),
        answer:
          ask.kind === "mirror" ? { outcome: "connected", url: KILN } : { outcome: "connected" },
        summary: "",
      },
      told("app", "github", "refused"),
      told("app", "github", "stopped"),
    ];
    const waiting = play([...running, ...steps]);
    expect(of(waiting.log, "RequestAnswered")).toEqual([]);
    const answerWake = ask.kind === "mirror" ? "mirror-answer" : ORIGIN_ANSWER_WAKE;
    expect(of(waiting.log, "WakeArmed").some((wake) => wake.kind === answerWake)).toBe(false);
    const copied = told("app", "github");
    const settled = ended([...steps, copied, copied]);
    expect(settled.answered).toHaveLength(1);
    expect(settled.woken.filter((kind) => kind === answerWake)).toHaveLength(1);
    expect(
      ended([
        ...steps,
        {
          _tag: "Answer",
          requestId: requestId(r(1), 1),
          answer: { outcome: "declined" },
          summary: "",
        },
      ]).closed,
    ).toEqual(["declined"]);
  }
});
