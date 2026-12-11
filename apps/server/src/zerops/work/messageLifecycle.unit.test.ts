import { describe, expect, it } from "@effect/vitest";
import { BootId, CommandId, EffectId, type MateMessage, WakeId } from "@t3tools/contracts";

import {
  decideMessage,
  evolveMessages,
  initialWorkState,
  type MessagePhase,
  type WorkCommand,
  type WorkState,
  WORK_STATE_VERSION,
} from "./messageLifecycle.ts";
import { MATE_MESSAGES_OWNER } from "./WorkOwner.ts";

const ask = {
  id: "m-1",
  chainId: "m-1",
  kind: "ask",
  hop: 0,
  from: { kind: "mate", mateId: "mate-b", name: "Bee" },
  words: "Is the login page done?",
  sentAt: "2026-12-11T06:00:00.000Z",
} as unknown as MateMessage;

/** One command told the owner: its outcome, and the state its events leave. */
const tell = (state: WorkState, command: WorkCommand) => {
  const decision = decideMessage(state, command);
  if (decision._tag === "Reject") return { outcome: decision.rejection.reason, state };
  const events = decision.step.events;
  const next = events.reduce(
    (current: WorkState, draft, index) =>
      evolveMessages(current, {
        ...draft,
        v: WORK_STATE_VERSION,
        conversationId: MATE_MESSAGES_OWNER,
        seq: state.headSeq + index + 1,
        at: 1_000,
        commandId: CommandId.make(`c-${state.headSeq + index + 1}`),
      } as Parameters<typeof evolveMessages>[1]),
    state,
  );
  return { outcome: events.length === 0 ? "keeps" : "records", state: next };
};

const after = (...commands: ReadonlyArray<WorkCommand>) =>
  commands.reduce(
    (state, command) => tell(state, command).state,
    initialWorkState(MATE_MESSAGES_OWNER),
  );

const take: WorkCommand = { _tag: "TakeMessage", message: ask, ownerUserId: "author" };
const send = (sentTo: string): WorkCommand => ({
  _tag: "RecordMessageSent",
  messageId: ask.id,
  sentTo,
});
const end: WorkCommand = {
  _tag: "EndMessage",
  messageId: ask.id,
  end: "answered",
  reason: null,
  words: "Yes.",
};

const phases = {
  absent: after(),
  waiting: after(take),
  sent: after(take, send("conv-a")),
  ended: after(take, end),
} as const;

const inputs = {
  Take: take,
  Place: { _tag: "PlaceMessage", messageId: ask.id, place: { target: "conv-a" } },
  Hold: { _tag: "HoldMessage", messageId: ask.id, reason: "owner-signed-out", generation: 2 },
  SentSame: send("conv-a"),
  SentOther: send("conv-b"),
  Retry: { _tag: "RetryMessage", messageId: ask.id },
  End: end,
  Ack: { _tag: "AckMessage", messageId: ask.id },
  Recovered: { _tag: "Recovered", bootId: BootId.make("boot-2"), cutEffects: [] },
  WakeFired: { _tag: "WakeFired", wakeId: WakeId.make("wake-1") },
  EffectSettled: {
    _tag: "EffectSettled",
    effectId: EffectId.make("effect-1"),
    outcome: { kind: "ok" },
  },
} satisfies Record<string, WorkCommand>;

type Phase = keyof typeof phases;
type Input = keyof typeof inputs;
/** The outcome, the phase after (absent: the owner holds it no more) and the send attempt after. */
type Row = readonly [outcome: string, phase: MessagePhase | "absent", attempt: number | null];

const refused = (phase: MessagePhase | "absent", attempt: number | null): Row => [
  "unknown",
  phase,
  attempt,
];

// One row per phase, one column per input: every pair the owner can meet.
const table: Record<Phase, Record<Input, Row>> = {
  absent: {
    Take: ["records", "waiting", 0],
    Place: refused("absent", null),
    Hold: refused("absent", null),
    SentSame: refused("absent", null),
    SentOther: refused("absent", null),
    Retry: refused("absent", null),
    End: refused("absent", null),
    Ack: ["keeps", "absent", null],
    Recovered: ["keeps", "absent", null],
    WakeFired: ["wake-not-armed", "absent", null],
    EffectSettled: ["unknown-effect", "absent", null],
  },
  waiting: {
    Take: refused("waiting", 0),
    Place: ["records", "waiting", 0],
    Hold: ["records", "waiting", 1],
    SentSame: ["records", "sent", 0],
    SentOther: ["records", "sent", 0],
    Retry: refused("waiting", 0),
    End: ["records", "ended", 0],
    Ack: refused("waiting", 0),
    Recovered: ["keeps", "waiting", 0],
    WakeFired: ["wake-not-armed", "waiting", 0],
    EffectSettled: ["unknown-effect", "waiting", 0],
  },
  sent: {
    Take: refused("sent", 0),
    Place: refused("sent", 0),
    Hold: refused("sent", 0),
    SentSame: ["keeps", "sent", 0],
    SentOther: refused("sent", 0),
    Retry: ["records", "waiting", 1],
    End: ["records", "ended", 0],
    Ack: refused("sent", 0),
    Recovered: ["keeps", "sent", 0],
    WakeFired: ["wake-not-armed", "sent", 0],
    EffectSettled: ["unknown-effect", "sent", 0],
  },
  ended: {
    Take: refused("ended", 0),
    Place: refused("ended", 0),
    Hold: refused("ended", 0),
    SentSame: refused("ended", 0),
    SentOther: refused("ended", 0),
    Retry: refused("ended", 0),
    End: refused("ended", 0),
    Ack: ["records", "absent", null],
    Recovered: ["keeps", "ended", 0],
    WakeFired: ["wake-not-armed", "ended", 0],
    EffectSettled: ["unknown-effect", "ended", 0],
  },
};

describe("the work owner's message lifecycle", () => {
  // witness: apps/server/src/zerops/work/messageLifecycle.ts | return record.phase === "ended" → return record.phase !== "sent"
  it("WM-TABLE: Each message phase meets every input as one table says: a message is taken once, placed, held and sent only while waiting, sent again only after a retry, ended once, forgotten only after its end is acknowledged, and kept as it was across a restart; breaks: an ack of a message still in flight drops it, or a restart or a stray wake moves one", () => {
    const met = Object.fromEntries(
      Object.entries(phases).map(([phase, state]) => [
        phase,
        Object.fromEntries(
          Object.entries(inputs).map(([input, command]) => {
            const { outcome, state: next } = tell(state, command);
            const record = next.messages[ask.id];
            return [input, [outcome, record?.phase ?? "absent", record?.attempt ?? null]];
          }),
        ),
      ]),
    );
    expect(met).toEqual(table);
  });
});
