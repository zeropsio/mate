import { expect, it } from "vite-plus/test";
import {
  CommandId,
  ConversationId,
  SessionId,
  effectId,
  runId,
  type ItemBody,
  type KnownEngineEvent,
  type Principal,
  type RequestAsk,
  type TurnHandle,
} from "@t3tools/contracts";

import { githubSendAskOfCall } from "../pump/githubSendAsk.ts";
import type { Command, GithubSendTold } from "./command.ts";
import { GITHUB_SEND_ANSWER_WAKE } from "./decide.asks.ts";
import { decide } from "./decide.ts";
import { fold, stampEvents } from "./evolve.ts";
import { initialState, type ConversationState } from "./state.ts";

const conversation = ConversationId.make("mate");
const ana: Principal = { kind: "person", subject: "ana" };
const T0 = 1_000_000_000;
const r = (n: number) => runId(conversation, n);
const T = (n: number) => r(n) as string as TurnHandle;
const s1 = SessionId.make("s1");
const HEAD = "a".repeat(40);
const NEWER = "b".repeat(40);
const PULL = "https://github.com/acme/shop/pull/412";

/** A finished `zerops_mirror` call whose answer is `answer`, written as JSON. */
const mirrorCall = (answer: unknown, toolName = "zerops_mirror"): ItemBody => ({
  kind: "call",
  step: "mcp",
  tool: { name: toolName, server: "zerops" },
  words: null,
  state: "done",
  endedAt: 1,
  result: { toolName, resultText: JSON.stringify(answer) },
});

const requestedSend = (send: Record<string, unknown>) => ({
  requested: {
    send: {
      repo: "app",
      change: 13,
      head: HEAD,
      branch: "mate/13-checkout",
      title: "Checkout takes cards",
      body: "Adds **card** payments.",
      ...send,
    },
  },
  nextActions: "Now waiting on the person.",
});

// witness: apps/server/src/engine/pump/githubSendAsk.ts | !COMMIT.test(head) || → false ||
it("ED-SENDASK: zcp's answer to a send opens an ask of the change, its repository and head, the branch, the pull request's title and description, the GitHub repository it suggests and why, while an answer naming no full commit, no title, another tool or a connected repository asks nothing; breaks: HQ is asked to send a commit the person never saw, or a card opens with nothing to send", () => {
  const rows: ReadonlyArray<readonly [ItemBody, unknown]> = [
    [
      mirrorCall(requestedSend({ repository: "acme/shop", why: " For their review. " })),
      {
        kind: "github-send",
        repo: "app",
        change: 13,
        head: HEAD,
        branch: "mate/13-checkout",
        title: "Checkout takes cards",
        body: "Adds **card** payments.",
        repository: "acme/shop",
        reason: "For their review.",
      },
    ],
    [
      mirrorCall(requestedSend({ repository: "not a repository" })),
      expect.objectContaining({ repository: null, reason: null }),
    ],
    [mirrorCall(requestedSend({ head: "abc123" })), null],
    [mirrorCall(requestedSend({ title: " " })), null],
    [mirrorCall(requestedSend({}), "zerops_env"), null],
    [
      mirrorCall({ connected: { mirror: { repo: "app", url: "https://github.com/acme/shop" } } }),
      null,
    ],
  ];
  for (const [body, ask] of rows) expect(githubSendAskOfCall(body)).toEqual(ask);
});

const signal = (
  ...signals: ReadonlyArray<Extract<Command, { _tag: "ProviderSignals" }>["signals"][number]>
): Command => ({ _tag: "ProviderSignals", sessionId: s1, signals });
const settled = (cause: string, kind: string, value?: unknown): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(cause, kind, 1),
  outcome: value === undefined ? { kind: "ok" } : { kind: "ok", value },
});
const running: ReadonlyArray<Command> = [
  { _tag: "Send", text: "send #13 to acme/shop" },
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

let calls = 0;
const asked = (change: number, head = HEAD): Command =>
  signal({
    kind: "request-opened",
    turn: T(1),
    key: `github-send:call-${String(++calls)}`,
    ask: {
      kind: "github-send",
      repo: "app",
      change,
      head,
      branch: `mate/${String(change)}`,
      title: "Checkout takes cards",
      body: "",
      repository: "acme/shop",
      reason: null,
    } satisfies RequestAsk,
  });
/** A send HQ shows, started after the ask opened, unless `before`. */
const send = (change: number, state: string, head = HEAD, before = false): GithubSendTold => ({
  change,
  repo: "app",
  head,
  state,
  // T0, the commands' clock, is 1970-01-12T13:46:40Z: the ask opens a few ticks after it.
  at: before ? "1970-01-12T13:46:40.000Z" : "1970-01-12T13:46:41.000Z",
  // A failed send may still name the pull request an earlier send of it opened.
  url: state === "running" ? null : PULL,
});
const told = (...sends: ReadonlyArray<GithubSendTold>): Command => ({
  _tag: "GithubSendsTold",
  sends,
});

/** What the conversation's send asks ended as: those still open by change, answers, closes and wakes. */
const ended = (steps: ReadonlyArray<Command>) => {
  let state: ConversationState = initialState(conversation);
  const log: Array<KnownEngineEvent> = [];
  [...running, ...steps].forEach((command, index) => {
    const envelope = {
      commandId: CommandId.make(`c${String(index)}`),
      conversationId: conversation,
      principal: ana,
      command,
    };
    const decided = decide(state, envelope, T0 + index);
    if (decided._tag === "Reject") return;
    const events = stampEvents(state.headSeq, envelope, decided.step.events, T0 + index);
    log.push(...events);
    state = fold(state, events);
  });
  const of = <Tag extends KnownEngineEvent["_tag"]>(tag: Tag) =>
    log.filter((event): event is Extract<KnownEngineEvent, { _tag: Tag }> => event._tag === tag);
  return {
    open: Object.values(state.requests).flatMap((request) =>
      request.githubSend === undefined ? [] : [request.githubSend.change],
    ),
    answered: of("RequestAnswered").map((answered) => answered.url),
    closed: of("RequestClosed").map((closed) => closed.state),
    woken: of("WakeArmed").filter((wake) => wake.kind === GITHUB_SEND_ANSWER_WAKE),
  };
};

// witness: apps/server/src/engine/domain/decide.asks.ts | Date.parse(send.at) >= asked.askedAt && → true &&
it("ED-SENDTOLD: HQ's state showing a done send of the asked change and repository that started once the ask was open answers it sent with its pull request, whatever commit it carried, and wakes the agent once with that address, the commit sent and that nothing stays connected; told again it answers nothing, and a done send that started before the ask, or of another change, leaves the ask open; breaks: the agent never hears where the pull request is while no tab is open, hears it twice, or takes an older send's pull request for this ask", () => {
  const sent = ended([asked(13), told(send(13, "done", NEWER)), told(send(13, "done", NEWER))]);
  expect(sent).toMatchObject({ open: [], answered: [PULL], closed: [] });
  expect(sent.woken).toHaveLength(1);
  expect(sent.woken[0]?.text).toContain(PULL);
  expect(sent.woken[0]?.text).toContain(NEWER);
  expect(sent.woken[0]?.text).toContain("nothing stays connected");
  expect(ended([asked(13), told(send(13, "done", HEAD, true), send(14, "done"))])).toMatchObject({
    open: [13],
    answered: [],
  });
});

// witness: apps/server/src/engine/domain/decide.asks.ts | send.state === "done" && → send.state !== "running" &&
it("ED-SENDFAILED: A failed send, even one naming a pull request, or a running one leaves its ask open for the person to press again, and the change asked again from the same repository replaces the earlier ask, never another change's; breaks: a refused send closes the card the person fixes it on, or two cards offer two versions of one change", () => {
  expect(ended([asked(13), told(send(13, "failed")), told(send(13, "running"))])).toMatchObject({
    open: [13],
    answered: [],
    closed: [],
  });
  expect(ended([asked(13), asked(14), asked(13, NEWER)])).toMatchObject({
    open: [14, 13],
    closed: ["dismissed"],
  });
});
