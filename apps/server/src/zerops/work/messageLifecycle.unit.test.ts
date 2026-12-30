import * as Schema from "effect/Schema";
import { KeyLinkDown } from "@t3tools/shared/mateLink";
import { play, r, send as sendWords } from "../../engine/testing/scene.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  BootId,
  CommandId,
  EffectId,
  type MateMessage,
  mateMessageItemOf,
  Principal,
  type ServerProvider,
  wakeId,
} from "@t3tools/contracts";

import {
  principalOf,
  WorkEvent,
  arrivedProviders,
  decideMessage,
  dueOf,
  FOLLOW_UPS_MAX,
  followUpAsk,
  followUpsDueOf,
  followUpsToTell,
  type MessageMove,
  evolveMessages,
  initialWorkState,
  type MessagePhase,
  type WorkCommand,
  type WorkState,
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
        v: 1,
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

const take: WorkCommand = {
  _tag: "TakeMessage",
  message: ask,
  ownerUserId: "author",
  pictures: [],
};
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
  shown: [],
};

/** An answer whose turn left work running: watched for follow-ups until 5 000. */
const endWatched: WorkCommand = { ...end, watchUntil: 5_000 } as WorkCommand;
const say = (runId: string, followUpId = `f-${runId}`): WorkCommand => ({
  _tag: "SayFollowUp",
  askId: ask.id,
  followUpId,
  runId,
  words: "The deploy finished.",
  shown: [],
});

const phases = {
  absent: after(),
  waiting: after(take),
  sent: after(take, send("conv-a")),
  ended: after(take, end),
  watched: after(take, send("conv-a"), endWatched),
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
  EndWatched: endWatched,
  WakeFired: { _tag: "WakeFired", wakeId: wakeId(MATE_MESSAGES_OWNER, "follow-up", ask.id) },
  EffectSettled: {
    _tag: "EffectSettled",
    effectId: EffectId.make("effect-1"),
    outcome: { kind: "ok" },
  },
  Wait: { _tag: "WaitMessage", messageId: ask.id, on: "sign-in", instance: null, place: "conv-a" },
  Stir: { _tag: "StirMessages", move: { kind: "admission" } },
  Say: say("r-1"),
  EndFollowUps: { _tag: "EndFollowUps", askId: ask.id },
  AckFollowUp: { _tag: "AckFollowUp", followUpId: "f-r-1" },
} satisfies Record<string, WorkCommand>;

type Phase = keyof typeof phases;
type Input = keyof typeof inputs;
/**
 * The outcome, the phase after (absent: the owner holds it no more), the send attempt after, and
 * whether the message, an answered ask, is watched for follow-ups.
 */
type Row = readonly [
  outcome: string,
  phase: MessagePhase | "absent",
  attempt: number | null,
  watched: boolean,
];

const refused = (phase: MessagePhase | "absent", attempt: number | null, watched = false): Row => [
  "unknown",
  phase,
  attempt,
  watched,
];

// One row per phase, one column per input: every pair the owner can meet.
const table: Record<Phase, Record<Input, Row>> = {
  absent: {
    Take: ["records", "waiting", 0, false],
    Place: refused("absent", null),
    Hold: refused("absent", null),
    SentSame: refused("absent", null),
    SentOther: refused("absent", null),
    Retry: refused("absent", null),
    End: refused("absent", null),
    EndWatched: refused("absent", null),
    Ack: ["keeps", "absent", null, false],
    Recovered: ["keeps", "absent", null, false],
    WakeFired: ["wake-not-armed", "absent", null, false],
    EffectSettled: ["unknown-effect", "absent", null, false],
    Wait: refused("absent", null),
    Stir: ["keeps", "absent", null, false],
    Say: refused("absent", null),
    EndFollowUps: ["keeps", "absent", null, false],
    AckFollowUp: ["keeps", "absent", null, false],
  },
  waiting: {
    Take: refused("waiting", 0),
    Place: ["records", "waiting", 0, false],
    Hold: ["records", "waiting", 1, false],
    SentSame: ["records", "sent", 0, false],
    SentOther: ["records", "sent", 0, false],
    Retry: refused("waiting", 0),
    End: ["records", "ended", 0, false],
    EndWatched: ["records", "ended", 0, false],
    Ack: refused("waiting", 0),
    Recovered: ["keeps", "waiting", 0, false],
    WakeFired: ["wake-not-armed", "waiting", 0, false],
    EffectSettled: ["unknown-effect", "waiting", 0, false],
    Wait: ["records", "waiting", 0, false],
    Stir: ["records", "waiting", 0, false],
    Say: refused("waiting", 0),
    EndFollowUps: ["keeps", "waiting", 0, false],
    AckFollowUp: ["keeps", "waiting", 0, false],
  },
  sent: {
    Take: refused("sent", 0),
    Place: refused("sent", 0),
    Hold: refused("sent", 0),
    SentSame: ["keeps", "sent", 0, false],
    SentOther: refused("sent", 0),
    Retry: ["records", "waiting", 1, false],
    End: ["records", "ended", 0, false],
    EndWatched: ["records", "ended", 0, true],
    Ack: refused("sent", 0),
    Recovered: ["keeps", "sent", 0, false],
    WakeFired: ["wake-not-armed", "sent", 0, false],
    EffectSettled: ["unknown-effect", "sent", 0, false],
    Wait: refused("sent", 0),
    Stir: ["keeps", "sent", 0, false],
    Say: refused("sent", 0),
    EndFollowUps: ["keeps", "sent", 0, false],
    AckFollowUp: ["keeps", "sent", 0, false],
  },
  ended: {
    Take: refused("ended", 0),
    Place: refused("ended", 0),
    Hold: refused("ended", 0),
    SentSame: refused("ended", 0),
    SentOther: refused("ended", 0),
    Retry: refused("ended", 0),
    End: refused("ended", 0),
    EndWatched: refused("ended", 0),
    Ack: ["records", "absent", null, false],
    Recovered: ["keeps", "ended", 0, false],
    WakeFired: ["wake-not-armed", "ended", 0, false],
    EffectSettled: ["unknown-effect", "ended", 0, false],
    Wait: refused("ended", 0),
    Stir: ["keeps", "ended", 0, false],
    Say: refused("ended", 0),
    EndFollowUps: ["keeps", "ended", 0, false],
    AckFollowUp: ["keeps", "ended", 0, false],
  },
  watched: {
    Take: refused("ended", 0, true),
    Place: refused("ended", 0, true),
    Hold: refused("ended", 0, true),
    SentSame: refused("ended", 0, true),
    SentOther: refused("ended", 0, true),
    Retry: refused("ended", 0, true),
    End: refused("ended", 0, true),
    EndWatched: refused("ended", 0, true),
    Ack: ["records", "absent", null, true],
    Recovered: ["keeps", "ended", 0, true],
    WakeFired: ["records", "ended", 0, false],
    EffectSettled: ["unknown-effect", "ended", 0, true],
    Wait: refused("ended", 0, true),
    Stir: ["keeps", "ended", 0, true],
    Say: ["records", "ended", 0, true],
    EndFollowUps: ["records", "ended", 0, false],
    AckFollowUp: ["keeps", "ended", 0, true],
  },
};

const notice = (about: Record<string, unknown>) =>
  ({
    id: ask.id,
    kind: "notice",
    hop: 0,
    from: { kind: "hq" },
    words: "The branch moved.",
    about: { branch: "feature", ...about },
    sentAt: "2026-12-11T06:00:00.000Z",
  }) as unknown as MateMessage;

const takeOf = (message: MateMessage): WorkCommand => ({
  _tag: "TakeMessage",
  message,
  ownerUserId: "author",
  pictures: [],
});
const waitOn = (on: "sign-in" | "provider" | "standing", instance: string | null): WorkCommand => ({
  _tag: "WaitMessage",
  messageId: ask.id,
  on,
  instance,
  place: "conv-a",
});

const records = {
  "waiting nowhere": after(take),
  "waiting in conv-a": after(take, waitOn("sign-in", null)),
  "waiting on p-1": after(take, waitOn("provider", "p-1")),
  "waiting on standing": after(take, waitOn("standing", null)),
  "sent peer": after(take, send("conv-a")),
  "sent check": after(takeOf(notice({})), send("conv-a")),
  "sent conflict": after(takeOf(notice({ conflict: { version: 1 } })), send("conv-a")),
  ended: after(take, end),
} as const;

const moves = {
  all: { kind: "all" },
  admission: { kind: "admission" },
  standing: { kind: "standing" },
  "provider p-1": { kind: "provider", instances: ["p-1"] },
  "provider p-2": { kind: "provider", instances: ["p-2"] },
  "conv-a": { kind: "conversations", conversations: ["conv-a"] },
  "conv-b": { kind: "conversations", conversations: ["conv-b"] },
} satisfies Record<string, MessageMove>;

// One row per open message as the owner holds it, one column per move: whether it comes due.
const due: Record<keyof typeof records, Record<keyof typeof moves, boolean>> = {
  "waiting nowhere": {
    all: true,
    admission: true,
    standing: false,
    "provider p-1": false,
    "provider p-2": false,
    "conv-a": true,
    "conv-b": true,
  },
  "waiting in conv-a": {
    all: true,
    admission: true,
    standing: false,
    "provider p-1": false,
    "provider p-2": false,
    "conv-a": true,
    "conv-b": false,
  },
  "waiting on p-1": {
    all: true,
    admission: true,
    standing: false,
    "provider p-1": true,
    "provider p-2": false,
    "conv-a": true,
    "conv-b": false,
  },
  "waiting on standing": {
    all: true,
    admission: true,
    standing: true,
    "provider p-1": false,
    "provider p-2": false,
    "conv-a": false,
    "conv-b": false,
  },
  "sent peer": {
    all: true,
    admission: false,
    standing: false,
    "provider p-1": false,
    "provider p-2": false,
    "conv-a": true,
    "conv-b": false,
  },
  "sent check": {
    all: true,
    admission: true,
    standing: true,
    "provider p-1": false,
    "provider p-2": false,
    "conv-a": true,
    "conv-b": false,
  },
  "sent conflict": {
    all: true,
    admission: false,
    standing: true,
    "provider p-1": false,
    "provider p-2": false,
    "conv-a": true,
    "conv-b": false,
  },
  ended: {
    all: false,
    admission: false,
    standing: false,
    "provider p-1": false,
    "provider p-2": false,
    "conv-a": false,
    "conv-b": false,
  },
};

describe("the work owner's message lifecycle", () => {
  // witness: apps/server/src/zerops/work/messageLifecycle.ts | return record.phase === "ended" → return record.phase !== "sent"
  it("WM-TABLE: Each message phase meets every input as one table says: a message is taken once, placed, held and sent only while waiting, sent again only after a retry, ended once, forgotten only after its end is acknowledged, and kept as it was across a restart; an ask answered in a conversation while its turn's work runs on is watched for follow-ups, which its ack keeps and its wake or its work's end ends; breaks: an ack of a message still in flight drops it, a restart or a stray wake moves one, or an ack drops an ask's watch", () => {
    const met = Object.fromEntries(
      Object.entries(phases).map(([phase, state]) => [
        phase,
        Object.fromEntries(
          Object.entries(inputs).map(([input, command]) => {
            const { outcome, state: next } = tell(state, command);
            const record = next.messages[ask.id];
            return [
              input,
              [
                outcome,
                record?.phase ?? "absent",
                record?.attempt ?? null,
                next.followUps[ask.id]?.watch != null,
              ],
            ];
          }),
        ),
      ]),
    );
    expect(met).toEqual(table);
  });

  // witness: apps/server/src/zerops/work/messageLifecycle.ts | ...(watch.said.length + 1 < FOLLOW_UPS_MAX → ...(watch.said.length < FOLLOW_UPS_MAX
  it("WM-FOLLOW-UP: An answered ask's watch says each of its turns once, under the id it was first said with, at most FOLLOW_UPS_MAX, and is kept after its watch ended until HQ recorded every follow-up; breaks: a turn said twice, a sixth follow-up, or a follow-up dropped before its ack", () => {
    let state = phases.watched;
    const step = (command: WorkCommand) => {
      const told = tell(state, command);
      state = told.state;
      return told.outcome;
    };
    expect([step(say("r-1")), step(say("r-1", "f-again"))]).toEqual(["records", "keeps"]);
    expect(state.followUps[ask.id]?.said.map((said) => said.id)).toEqual(["f-r-1"]);
    expect(followUpAsk(state, "f-r-1")).toBe(ask.id);
    // Its work's end ends the watch; the follow-up waits for HQ.
    expect(step({ _tag: "EndFollowUps", askId: ask.id })).toBe("records");
    expect(step(say("r-2"))).toBe("unknown");
    expect(state.followUps[ask.id]?.watch).toBeNull();
    expect(step({ _tag: "AckFollowUp", followUpId: "f-r-1" })).toBe("records");
    expect(state.followUps[ask.id]).toBeUndefined();
    expect(followUpAsk(state, "f-r-1")).toBeUndefined();

    state = phases.watched;
    const outcomes = ["r-1", "r-2", "r-3", "r-4", "r-5", "r-6"].map((run) => step(say(run)));
    expect(outcomes).toEqual(["records", "records", "records", "records", "records", "unknown"]);
    expect(state.followUps[ask.id]?.said).toHaveLength(FOLLOW_UPS_MAX);
    expect(state.followUps[ask.id]?.watch).toBeNull();
  });

  // witness: apps/server/src/zerops/work/messageLifecycle.ts | state.messages[askId] !== undefined → state.messages[askId] === null
  it("WM-FOLLOW-UP-TELL: A follow-up is told HQ only once HQ acknowledged its ask's end, and until HQ acknowledged the follow-up; breaks: a follow-up goes up while HQ may not hold its ask ended, and HQ drops it", () => {
    const said = tell(phases.watched, say("r-1")).state;
    const acked = tell(said, { _tag: "AckMessage", messageId: ask.id }).state;
    const recorded = tell(acked, { _tag: "AckFollowUp", followUpId: "f-r-1" }).state;
    expect([said, acked, recorded].map((state) => followUpsToTell(state, ask.id))).toEqual([
      [],
      [{ id: "f-r-1", inReplyTo: ask.id, words: "The deploy finished.", shown: [] }],
      [],
    ]);
  });

  // witness: apps/server/src/zerops/work/messageLifecycle.ts | watch.watch !== null && → true &&
  it("WM-FOLLOW-UP-DUE: A watched ask is looked at for every move of its owner and each commit of the conversation its work is in, never once its watch ended; breaks: a commit of another conversation looks at it, or an ended watch is still looked at", () => {
    // Ended with a follow-up HQ has not recorded: kept, never looked at.
    const ended = tell(tell(phases.watched, say("r-1")).state, {
      _tag: "EndFollowUps",
      askId: ask.id,
    }).state;
    const met = Object.fromEntries(
      Object.entries(moves).map(([move, value]) => [
        move,
        [
          followUpsDueOf(phases.watched, value).includes(ask.id),
          followUpsDueOf(ended, value).includes(ask.id),
        ],
      ]),
    );
    expect(met).toEqual({
      all: [true, false],
      admission: [false, false],
      standing: [false, false],
      "provider p-1": [false, false],
      "provider p-2": [false, false],
      "conv-a": [true, false],
      "conv-b": [false, false],
    });
  });

  // witness: apps/server/src/zerops/work/messageLifecycle.ts | return record.phase === "waiting" || kind === "check"; → return record.phase === "waiting";
  it("WM-DUE: Each open message comes due for the moves its table row names: every move of its owner, admission's for a waiting one or a sent check, its provider's snapshot for one waiting on it, HQ's standing for a change's notice (a conflict, a refusal, a failed check) and for any message that waits on it, a commit of the conversation it is sent to or waits in, of any while it waits nowhere, of none while it waits on standing; breaks: HQ is asked at each commit while it is silent, or a sent check is not asked again when a login moves or HQ's standing moves, or a message is looked at for a conversation it does not hang on", () => {
    const met = Object.fromEntries(
      Object.entries(records).map(([name, state]) => [
        name,
        Object.fromEntries(
          Object.entries(moves).map(([move, value]) => [
            move,
            dueOf(state, value).includes(ask.id),
          ]),
        ),
      ]),
    );
    expect(met).toEqual(due);
  });

  // witness: apps/server/src/zerops/work/messageLifecycle.ts | available.filter((id) => !before.includes(id)) → available.filter(() => true)
  it("WM-ARRIVE: A provider instance moves the messages waiting on it only when a snapshot shows it available and the snapshot before did not (absent or unavailable then); breaks: every snapshot of an instance already available records the messages due again", () => {
    const snapshot = (availability: "absent" | "unavailable" | "available") =>
      availability === "absent"
        ? []
        : [
            {
              instanceId: "p-1",
              availability,
            } as unknown as ServerProvider,
          ];
    const states = ["absent", "unavailable", "available"] as const;
    const met = Object.fromEntries(
      states.map((before) => [
        before,
        Object.fromEntries(
          states.map((now) => [
            now,
            arrivedProviders(
              arrivedProviders([], snapshot(before)).available,
              snapshot(now),
            ).arrived.includes("p-1"),
          ]),
        ),
      ]),
    );
    expect(met).toEqual({
      absent: { absent: false, unavailable: false, available: true },
      unavailable: { absent: false, unavailable: false, available: true },
      available: { absent: false, unavailable: false, available: false },
    });
  });
});

const decodeFrame = Schema.decodeUnknownSync(KeyLinkDown);
const decodeWork = Schema.decodeUnknownSync(WorkEvent);
const decodePrincipal = Schema.decodeUnknownSync(Principal);
const peer = {
  ...ask,
  kind: "ask" as const,
  from: { projectId: "p", projectName: "Project", mateName: "Peer" },
};
const delivered = (message: unknown) => {
  const frame = decodeFrame({ type: "message", message });
  if (frame.type !== "message") throw new Error("Expected a message frame.");
  return frame.message;
};

// witness: packages/contracts/src/mateMessage.ts | askedBy: Schema.optionalKey(Schema.String), → fromPerson: Schema.optionalKey(Schema.String),
it("WM-ASKER-FRAME: HQ names an asker only on peer messages; breaks: a notice or an assistant acts as a person", () => {
  expect(delivered(peer)).not.toHaveProperty("askedBy");
  expect(delivered({ ...peer, askedBy: "one" })).toHaveProperty("askedBy", "one");
  const { from: _from, ...fields } = peer;
  for (const extra of [
    { assistant: { name: "Assistant" } },
    { kind: "notice", about: { service: { name: "web", serviceId: "s", processId: "p" } } },
  ]) {
    expect(delivered({ ...fields, ...extra, askedBy: "one" })).not.toHaveProperty("askedBy");
  }
});

// witness: apps/server/src/zerops/work/messageLifecycle.ts | message: event.message, → message: { ...event.message, askedBy: undefined },
it("WM-ASKER-RESTART: After a restart a peer's ask, answer and follow-up run for the asker HQ named or nobody; breaks: a retry uses the receiving Mate's owner", () => {
  for (const kind of ["ask", "answer", "follow-up"] as const) {
    for (const askedBy of [undefined, "", "one"]) {
      const message = { ...peer, kind, ...(askedBy === undefined ? {} : { askedBy }) };
      const taken = decodeWork({
        _tag: "MessageTaken",
        v: 1,
        conversationId: MATE_MESSAGES_OWNER,
        seq: 1,
        at: 1000,
        commandId: "take",
        message,
        ownerUserId: "owner",
      });
      const restored = evolveMessages(initialWorkState(MATE_MESSAGES_OWNER), taken);
      const record = tell(restored, inputs.Recovered).state.messages[message.id]!;
      const by = decodePrincipal(principalOf(record.message, record.ownerUserId!));
      const command = sendWords(message.words, {
        from: { kind: "mate", message: mateMessageItemOf(record.message) },
      });
      expect(play([{ command, by }]).state.runs[r(1)]?.askedBy).toBe(askedBy || null);
    }
  }
  const watched = after(
    takeOf({ ...peer, askedBy: "one" }),
    send("conv-a"),
    endWatched,
    inputs.Ack,
  );
  expect(watched.followUps[ask.id]?.principal?.askedBy).toBe("one");
});
