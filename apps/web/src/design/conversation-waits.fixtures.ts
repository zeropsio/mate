import type { MessageWait } from "@t3tools/contracts";
import {
  callItem,
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  noteItem,
  personItem,
  type EngineRecords,
} from "@t3tools/client-runtime/data/fixtures";
import type { ComponentProps } from "react";
import { wordsBackNotice } from "~/components/chat/conversationNotices";
import type { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import type { GivenRunCards } from "~/components/chat/useEngineCardPaging";
import type { ChatMessage } from "~/types";
import { limitedChangeConversation } from "./conversation.fixtures";
import { engineFixtureTimeline, type EvidenceFixture } from "./mount";

/**
 * Every state a sent message waits, stops or does not arrive in, each built from the engine's own
 * records through the projections the app reads them with.
 */
type WaitsProps = ComponentProps<typeof ConversationTranscript> & {
  readonly givenRunCards?: ComponentProps<typeof GivenRunCards>["value"];
};

const key = { environmentId: "design-conversation", conversationId: "design-waits" };
const r = (n: number) => `${key.conversationId}/r/${n}`;
// Lately, so a run at work counts minutes.
const T = Date.now() - 150_000;
const s = (sec: number) => T + sec * 1000;
const me = { kind: "person", subject: "design-author" } as const;
const petra = { kind: "person", subject: "design-petra" } as const;
const people = {
  "design-petra": {
    name: "Petra Nova",
    called: "Petra N.",
    clientUserId: "member-petra",
    avatarUrl: null,
  },
};
const ignore = () => undefined;

const run = (n: number, from: number, to: number | null, patch: object = {}) =>
  engineRun(key.conversationId, n, {
    principal: me,
    queuedAt: s(from),
    admittedAt: s(from),
    startedAt: s(from),
    endedAt: to === null ? null : s(to),
    ...(to === null ? { state: "running", end: null } : {}),
    ...patch,
  } as never);
const waiting = (n: number, from: number, patch: object = {}) =>
  run(n, from, null, { state: "queued", admittedAt: null, startedAt: null, ...patch });

type ConversationNotice = ReturnType<typeof wordsBackNotice>;
type PersonPatch = NonNullable<Parameters<typeof personItem>[3]>;
type Items = EngineRecords["items"];
/** The items in the order they came, `[item, seconds]`. */
const inOrder = (...items: ReadonlyArray<readonly [Items[number], number]>): Items =>
  items.map(([item, sec], index) => ({
    ...item,
    seq: index + 1,
    at: s(sec),
    ...(item.kind === "call" ? { endedAt: s(sec + 2) } : {}),
  }));
const said = (run: number, ordinal: number, text: string, patch: PersonPatch = {}) =>
  personItem(r(run), ordinal, text, {
    by: { kind: "person", principal: me },
    delivery: { state: "delivered", at: T },
    ...patch,
  } as never);
const queued = { delivery: { state: "queued", at: null } } as PersonPatch;

const asked = "Can you check why the inventory page keeps showing sold-out products?";
const next = "Show how many are left, too.";
const answered = [
  run(1, 0, 60, {
    summary: { items: 3, calls: { Bash: 1 }, answerItemId: `${r(1)}/i/3`, lastItemSeq: 3 },
  }),
];
const answer: ReadonlyArray<readonly [Items[number], number]> = [
  [said(1, 1, asked), 0],
  [callItem(r(1), 2), 10],
  [noteItem(r(1), 3, "The query counted products with no stock. It leaves them out now."), 58],
];
const atWork: ReadonlyArray<readonly [Items[number], number]> = [
  [said(1, 1, asked), 0],
  [callItem(r(1), 2), 10],
];
const wait = (n: number, on: MessageWait["on"], ahead?: number): MessageWait =>
  ({ runId: r(n), on, until: null, ...(ahead === undefined ? {} : { ahead }) }) as MessageWait;
const session = {
  driver: "claudeAgent",
  model: "claude-sonnet-4-5",
  steer: true,
  steerTaken: true,
};

function waits(
  records: EngineRecords,
  notices: ReadonlyArray<ConversationNotice> = [],
  driver = "claudeAgent",
): EvidenceFixture<WaitsProps> {
  const thread = engineThreadOfRecords(key, records)!;
  const running = records.runs.findLast((one) => one.turnState === "running");
  const given = limitedChangeConversation.props.timeline;
  const threadKey = `${key.environmentId}:${key.conversationId}`;
  return {
    ...limitedChangeConversation,
    props: {
      givenRunCards: engineRunCardsOfRecords(key, records),
      timeline: {
        ...given,
        open: threadKey,
        timeline: {
          ...given.timeline,
          routeThreadKey: threadKey,
          timelineEntries: engineFixtureTimeline(thread),
          latestTurn: thread.latestTurn,
          isWorking: running !== undefined,
          runningTurnId: (running?.id ?? null) as never,
          activeTurnStartedAt:
            running === undefined ? null : new Date(running.startedAt ?? T).toISOString(),
          provider: driver,
          notices,
          isStopping: (running?.stopAsked ?? null) !== null,
          onWithdrawHeldMessage: ignore,
          onTakeBackStopped: ignore,
          onSendAgain: ignore,
          sendAgainFrom: { back: [], inBox: [] },
          onRestore: ignore,
        },
      },
    },
    evidence: {
      ...limitedChangeConversation.evidence,
      atomSeeds: { ...limitedChangeConversation.evidence.atomSeeds, people },
    },
  };
}

const waitsAfterAnswer = (on: MessageWait["on"], header: EngineRecords["header"] = {}) =>
  waits({
    runs: [...answered, waiting(2, 90)],
    items: inOrder(...answer, [said(2, 1, next, queued), 90]),
    header: { queued: 1, session: null, waits: [wait(2, on)], ...header },
  });
/** A message this browser sent and the Mate never got, back in the queue with why. */
const waitsAgain = (heldReason: string) => {
  const settled = waits({ runs: answered, items: inOrder(...answer), header: { waits: [] } });
  const { timeline } = settled.props;
  const queuedMessages = [
    {
      id: "send-again",
      prompt: next,
      images: [],
      files: [],
      terminalContexts: [],
      reviewComments: [],
      submissionIntent: "foreground" as const,
      createdAt: new Date(s(90)).toISOString(),
      holdUntilUserAction: true,
      heldReason,
    },
  ];
  return {
    ...settled,
    props: {
      ...settled.props,
      timeline: {
        ...timeline,
        timeline: {
          ...timeline.timeline,
          queuedMessages,
          onSteerQueuedMessage: ignore,
          onRemoveQueuedMessage: ignore,
        },
      },
    },
  };
};
/** A message to a crewmate until the crew writes it here: this page's own copy. */
const toCrew = (stands: Partial<ChatMessage>) => {
  const settled = waits({ runs: answered, items: inOrder(...answer), header: { waits: [] } });
  const { timeline } = settled.props;
  const at = new Date(s(90)).toISOString();
  return {
    ...settled,
    props: {
      ...settled.props,
      timeline: {
        ...timeline,
        timeline: {
          ...timeline.timeline,
          timelineEntries: [
            ...timeline.timeline.timelineEntries,
            {
              id: "crew-sending",
              kind: "message" as const,
              createdAt: at,
              message: {
                ...{ id: "crew-sending" as never, role: "user" as const, text: next },
                ...{ turnId: null, createdAt: at, updatedAt: at },
                ...{ streaming: false, ...stands },
              },
            },
          ],
        },
      },
    },
  };
};
/** A message sent into the run just ended that its agent never got, and how it went. */
const notDelivered = (delivery: object) =>
  waits({
    runs: answered,
    items: inOrder(
      answer[0]!,
      answer[1]!,
      [said(1, 4, next, { delivery: { at: s(30), ...delivery } } as PersonPatch), 30],
      answer[2]!,
    ),
    header: { waits: [] },
  });
const stoppedBy = (by: typeof me | typeof petra, patch: object = {}) =>
  run(1, 0, 40, { end: { kind: "stopped", by }, stopAsked: { at: s(39), by }, ...patch });

/** A task's brief an expired sign-in refused, and the run a new sign-in starts it again in. */
const briefRefused = run(1, 0, 1, {
  startedAt: null,
  end: { kind: "failed", reason: "Claude's sign-in has expired.", next: null },
  taskId: "task-7",
});
const brief = [
  personItem(r(1), 1, "Leave sold-out products out of the inventory page.", {
    by: { kind: "person", principal: me },
    from: {
      kind: "task",
      taskId: "task-7",
      source: { kind: "board", putBy: me.subject, title: "Sold-out products stay listed" },
    },
    delivery: { state: "refused", at: null },
  } as never),
  0,
] as const;

/** `notDelivered`'s message as the Mate hands its words back. */
const handedBack = {
  messageId: `send-${r(1)}-4`,
  text: next,
  withdrawn: false,
  attachments: [],
  runId: r(1),
  itemId: `${r(1)}/i/4`,
};
/** Where the page stands on who has an unsent message's words (`wordsToSendAgain`). */
const again = (
  fixture: EvidenceFixture<WaitsProps>,
  sendAgainFrom: NonNullable<WaitsProps["timeline"]["timeline"]["sendAgainFrom"]>,
): EvidenceFixture<WaitsProps> => ({
  ...fixture,
  props: {
    ...fixture.props,
    timeline: {
      ...fixture.props.timeline,
      timeline: { ...fixture.props.timeline.timeline, sendAgainFrom },
    },
  },
});

export const waitsStates = {
  starting: waits({
    runs: [...answered, waiting(2, 90, { state: "admitted", admittedAt: s(90) })],
    items: inOrder(...answer, [said(2, 1, next, queued), 90]),
    header: { session: null, waits: [wait(2, "agent")] },
  }),
  "behind-work": waits({
    runs: [run(1, 0, null), waiting(2, 30)],
    items: inOrder(...atWork, [said(2, 1, next, queued), 30]),
    header: { queued: 1, session, waits: [wait(2, "work")] },
  }),
  "behind-messages": waits({
    runs: [run(1, 0, null), waiting(2, 30), waiting(3, 40)],
    items: inOrder(
      ...atWork,
      [said(2, 1, next, queued), 30],
      [said(3, 1, "And sort the list by name.", queued), 40],
    ),
    header: { queued: 2, session, waits: [wait(2, "work"), wait(3, "messages", 1)] },
  }),
  "for-crew": waitsAfterAnswer("crew"),
  archived: waitsAfterAnswer("restore", { archived: true }),
  "limit-no-reset": waitsAfterAnswer("limit", { pausedUntil: "unknown" }),
  "after-restart": waitsAfterAnswer("restart"),
  "sent-in": waits(
    {
      runs: [run(1, 0, null)],
      items: inOrder(...atWork, [
        said(1, 3, next, { delivery: { state: "steered", at: s(30) } } as PersonPatch),
        30,
      ]),
      header: { session: { driver: "codex", model: null, steer: true }, waits: [] },
    },
    [],
    "codex",
  ),
  "crew-sending": toCrew({ sending: true }),
  stopping: waits({
    runs: [run(1, 0, null, { stopAsked: { at: s(39), by: me } })],
    items: inOrder(...atWork),
    header: { session, waits: [] },
  }),
  "stop-unanswered": waits({
    // The Stop went at once: its agent's 45 seconds to answer are the whole run.
    runs: [
      run(1, 0, 45, {
        end: { kind: "stopped", by: me },
        stopAsked: { at: s(0), by: me },
        endSource: "stop-unanswered",
      }),
    ],
    items: inOrder(...atWork),
    header: { waits: [] },
  }),
  "never-arrived": waitsAgain("It never arrived. Send it again."),
  "crew-unsure": waitsAgain(
    "It may have arrived: look in the conversation before you send it again.",
  ),
  "changed-on-way": waitsAgain("This message changed on its way. Send it again."),
  "stopped-by-other": waits({
    runs: [stoppedBy(petra)],
    items: inOrder(...atWork, [
      said(1, 3, next, {
        delivery: { state: "steered", at: s(30), unread: "waits" },
      } as PersonPatch),
      30,
    ]),
    header: { waits: [] },
  }),
  "came-back": waits(
    { runs: [stoppedBy(petra)], items: inOrder(...atWork), header: { waits: [] } },
    [wordsBackNotice({ count: 1, mate: "Nova", stopper: "Petra N.", why: null, onPut: ignore })],
  ),
  "came-back-more": waits(
    { runs: [stoppedBy(petra)], items: inOrder(...atWork), header: { waits: [] } },
    [wordsBackNotice({ count: 3, mate: "Nova", stopper: "Petra N.", why: null, onPut: ignore })],
  ),
  refused: notDelivered({ state: "refused", why: "the turn had just ended" }),
  unknown: notDelivered({ state: "unknown" }),
  "refused-handed-back": again(notDelivered({ state: "refused", why: "the turn had just ended" }), {
    back: [handedBack],
    inBox: [],
  }),
  "refused-archived": again(notDelivered({ state: "refused", why: "the turn had just ended" }), {
    back: [handedBack],
    inBox: null,
  }),
  "stopped-archived": again(
    waits({
      runs: [stoppedBy(me)],
      items: inOrder(...atWork, [
        said(1, 3, next, {
          delivery: { state: "steered", at: s(30), unread: "waits" },
        } as PersonPatch),
        30,
      ]),
      header: { waits: [] },
    }),
    { back: [], inBox: null },
  ),
  "crew-sends": notDelivered({ state: "refused", crew: true }),
  "crew-dropped": toCrew({ notDelivered: { state: "dropped" } }),
  "sign-in-expired": waits({ runs: [briefRefused], items: inOrder(brief), header: { waits: [] } }),
  "signed-in-again": waits({
    runs: [
      briefRefused,
      run(2, 90, null, {
        joins: r(1),
        trigger: { kind: "wake", cause: "signed-in", wakeId: null },
        taskId: "task-7",
      }),
    ],
    items: inOrder(brief, [callItem(r(2), 1), 100]),
    header: { session, waits: [] },
  }),
} satisfies Record<
  (typeof import("./conversation-waits.states").default)["states"][number]["id"],
  EvidenceFixture<WaitsProps>
>;
