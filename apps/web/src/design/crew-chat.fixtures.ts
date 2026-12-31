import { type CrewCard, type Crewmate, type CrewTask, EnvironmentId } from "@t3tools/contracts";
import {
  callItem,
  engineRow,
  engineRun,
  engineRunCardsOfRecords,
  engineShellThreadOfRecords,
  engineThreadOfRecords,
  markerItem,
  noteItem,
  personItem,
  type EngineRecords,
} from "@t3tools/client-runtime/data/fixtures";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { CrewTimeline } from "~/components/zerops/crew/CrewTaskCard";
import { timelineFixture } from "./mate-notice.fixtures";
import { engineFixtureTimeline } from "./mount";
import { minutesAgo } from "./time.fixtures";

/** What the crew writes the agent, as `crewPieces` spells it. */
const NOTES = {
  took: "You asked for the code landed meanwhile: it is merged into your copy now",
  tookNothing: "You asked for the code landed meanwhile: nothing had landed",
  accepted: "is accepted as you reported it",
  app: "in your app, and nothing answers on your crew port",
  landed:
    "Meanwhile @max's piece 11 “Lines: the cart keeps its order” landed in the code your piece goes into.",
};

/** A plant shop's crew: Ada leads, Iris and Max build, Vera reviews; the Mate is Wren. */
const mate = (handle: string, displayName: string, tint: string, kind: string) =>
  ({ handle, displayName, tint, kind }) as Crewmate;
const ADA = mate("ada", "Ada", "violet", "lead");
const IRIS = mate("iris", "Iris", "coral", "writer");
const MAX = mate("max", "Max", "olive", "writer");
const VERA = mate("vera", "Vera", "amber", "reader");
const CREW = [ADA, IRIS, MAX, VERA];

const task = (number: number, title: string, fields: Partial<CrewTask> = {}): CrewTask =>
  ({
    id: `task-${String(number)}`,
    number,
    title,
    owner: "iris",
    state: "landed",
    source: "lead",
    createdBy: null,
    createdAt: minutesAgo(200),
    dependsOn: [],
    fresh: false,
    brief: "",
    doneWhen: "",
    note: null,
    attempts: 1,
    reason: null,
    question: null,
    waitingOn: [],
    diffStat: null,
    report: null,
    check: null,
    review: null,
    landedCommit: null,
    landedAt: null,
    delivered: false,
    ...fields,
  }) as CrewTask;

const SLOTS = "Slots: a shopper picks a day and a two-hour window before paying";
const PRICES = "Prices: delivery costs what the country and the weight say";
const TRY = "Try the slot picker on a phone, from an empty cart";

const TASKS: ReadonlyArray<CrewTask> = [
  task(12, SLOTS, {
    landedAt: minutesAgo(64),
    doneWhen:
      "A slot chosen on a phone is still there after signing in, after signing out and after an hour. Every shop's opening hours decide what is offered, and a full slot can't be picked.",
  }),
  task(13, PRICES, { state: "working", startedAt: minutesAgo(38) }),
  task(14, TRY, { owner: "vera", state: "working" }),
];

const SLOTS_BRIEF = [
  "The client reads the shop on a phone, so the picker is one screen: days across the top, the day's windows under them. No second step and no dialog.",
  "Today the cart asks for a date in a text field and 4 of 10 orders come with one the shop is closed on. Confirmed in src/cart/delivery.ts: nothing reads the opening hours.",
  "First the slots a shop offers, from its hours and what is already booked, behind /api/slots. Then the picker. Then the order keeps both and shows them on its page and in its mail.",
  "Out of this piece: prices by country, which are the next one. Leave the total alone and write nothing about money.",
  "Max works on the cart's lines at the same time: keep out of src/cart/lines. 45 minutes, plain and working first.",
].join("\n");

type Did = {
  readonly card?: Partial<CrewCard> & Pick<CrewCard, "kind">;
  /** Somebody's words its card carries, as it reaches a new session. */
  readonly carries?: string;
  /** The person's own message opens it. */
  readonly asked?: string;
  readonly on?: number;
  readonly minutes: number;
  readonly works?: ReadonlyArray<string>;
  readonly says?: string;
  /** What went into the Mate's code once it ended, by its piece's number. */
  readonly landed?: number;
};

const opening = ({ card, carries }: Did): string =>
  carries === undefined ? "Piece" : `Piece\n${card?.why ?? ""}\n\n${carries}`;

const typed = (did: Did): CrewCard => {
  const on = TASKS.find((candidate) => candidate.number === did.on);
  return {
    taskId: on?.id ?? null,
    number: on?.number ?? null,
    title: on?.title ?? "",
    why: "",
    doneWhen: null,
    links: [],
    ...did.card,
  } as CrewCard;
};
const by = (handle: string) => [{ kind: "crewmate" as const, handle }];

const HANDED: Did = {
  card: { kind: "task", why: SLOTS_BRIEF, doneWhen: TASKS[0]!.doneWhen },
  on: 12,
  minutes: 54,
  works: ["Read the cart's delivery step", "Ran the slot picker's tests"],
  says: "A shopper now picks a day and a window on one screen, and the order keeps both.\n\n- **Opening hours:** a day the shop is closed on isn't offered.\n- **Not checked yet:** a slot kept for an hour. I'm running that next.",
};

const CHATS: Readonly<
  Record<
    string,
    {
      readonly who: Crewmate | null;
      readonly runs: ReadonlyArray<Did>;
      readonly live?: boolean;
      readonly led?: boolean;
    }
  >
> = {
  builder: {
    who: IRIS,
    runs: [
      HANDED,
      {
        card: {
          kind: "continue",
          why: `${NOTES.took}, so build on it.`,
        },
        on: 12,
        minutes: 12,
        works: ["Ran the shop's tests"],
        says: "All tests pass on top of what the others landed. A slot chosen an hour ago is still there.",
      },
      {
        card: {
          kind: "message",
          why: "One line from Max comes into your file with the cart's lines: src/cart/delivery.ts, right after the total. I allowed it. Don't add it yourself, keep it when it comes in.",
          links: by("ada"),
        },
        on: 12,
        minutes: 4,
        works: ["Read src/cart/delivery.ts"],
        says: "Understood: I leave that line to Max. The slots are ready for review.",
      },
      {
        card: {
          kind: "message",
          why: `@vera reviews piece 12 ${NOTES.app}. Start it from your copy in the background.`,
          links: by("vera"),
        },
        on: 12,
        minutes: 2,
        works: ["Started the shop"],
        says: "The shop is running for Vera's review.",
        landed: 12,
      },
      {
        card: {
          kind: "task",
          why: "The table is in docs/delivery.md: read it, never guess a price. A country it doesn't name says so before paying.",
        },
        on: 13,
        minutes: 38,
        works: ["Read docs/delivery.md", "Wrote the price table"],
        says: "Prices follow the table, and a country without one says so before paying.",
      },
    ],
  },
  building: {
    who: IRIS,
    live: true,
    runs: [
      {
        card: {
          kind: "task",
          why: "The table is in docs/delivery.md: read it, never guess a price. A country it doesn't name says so before paying.",
        },
        on: 13,
        minutes: 38,
        works: ["Read docs/delivery.md", "Wrote the price table"],
      },
    ],
  },
  notes: {
    who: IRIS,
    runs: [
      { ...HANDED, says: "The slots are in." },
      ...(
        [
          { kind: "continue", why: `${NOTES.took}, so build on it.` },
          { kind: "continue", why: `${NOTES.tookNothing} that your copy lacks.` },
          { kind: "continue", why: "The run goes on after a pause." },
          { kind: "nudge" },
          { kind: "answer", why: "Leave Norway out and say so before paying.", links: by("ada") },
          { kind: "rework", why: "The mail still prints the date alone." },
          {
            kind: "message",
            why: `Piece 12 ${NOTES.accepted} and goes in once this turn ends, so end it now.`,
            links: by("ada"),
          },
          {
            kind: "message",
            why: NOTES.landed,
            links: by("max"),
          },
          {
            kind: "claim-start",
            taskId: null,
            title: "Show your work on shopdev",
            links: [{ kind: "host", host: "shopdev" }],
          },
          {
            kind: "claim-release",
            taskId: null,
            title: "Give shopdev back",
            links: [{ kind: "host", host: "shopdev" }],
          },
          {
            kind: "answer",
            taskId: null,
            title: "Not shown on shopdev",
            links: [{ kind: "host", host: "shopdev" }],
          },
        ] as const
      ).map((card): Did => ({
        card: card as Did["card"] & object,
        on: 12,
        minutes: 1,
        works: ["Ran the shop's tests"],
        says: "Done.",
      })),
    ],
  },
  "sent-back": {
    who: IRIS,
    runs: [
      HANDED,
      {
        card: {
          kind: "rework",
          links: by("ada"),
          why: "The picker is right, the order's mail is not: it still prints the date alone. Put the window next to it, in the shop's own time.",
        },
        on: 12,
        minutes: 9,
        works: ["Wrote the order's mail"],
        says: "The mail says the day and the window, in the shop's time.",
      },
      {
        card: {
          kind: "fix",
          why: "FAIL  src/cart/slots.test.ts > a full slot can't be picked\n  expected 409, received 200\n\n  at src/cart/slots.test.ts:41:23",
        },
        on: 12,
        minutes: 6,
        works: ["Ran the shop's tests"],
        says: "A full slot is refused again: the count left out orders not paid yet.",
      },
      {
        card: {
          kind: "resolve",
          why: "src/cart/delivery.ts\nsrc/orders/mail.ts",
          links: [
            { kind: "path", path: "src/cart/delivery.ts" },
            { kind: "path", path: "src/orders/mail.ts" },
          ],
        },
        on: 12,
        minutes: 3,
        works: ["Merged Max's lines"],
        says: "Both sides are in: Max's lines and the slots.",
      },
      {
        card: { kind: "continue", why: "Its job changed." },
        carries: "Show the slots by week as well.\n\nKeep the days first on a phone.",
        on: 12,
        minutes: 4,
        works: ["Read src/cart/delivery.ts"],
        says: "The picker has a week view, and a phone opens on the days.",
      },
    ],
  },
  reviewer: {
    who: VERA,
    runs: [
      {
        card: {
          kind: "task",
          why: "Pick a slot on a phone, 390 wide, touch only, from an empty cart. Is anything out of reach, cut or slow? Say what you saw, with a picture of each step.",
          links: by("iris"),
        },
        on: 14,
        minutes: 11,
        works: ["Opened the shop on a phone"],
        says: "It works from an empty cart to a paid order. One thing is cut: on the last day of a month the windows stand under the Pay button.",
      },
    ],
  },
  lead: {
    who: ADA,
    runs: [
      {
        card: {
          kind: "goal",
          taskId: null,
          title:
            "Let a shopper choose when a delivery comes, and pay what it costs. Orders come today with days the shop is closed on.",
        },
        minutes: 7,
        works: ["Read the shop's code"],
        says: "Two pieces, one after the other: the slots, then what a delivery costs.",
      },
      {
        card: {
          kind: "review",
          why: "A shopper picks a day and a window on one screen. The order keeps both and shows them on its page and in its mail.",
          links: by("iris"),
        },
        on: 12,
        minutes: 5,
        works: ["Read Iris's changes"],
        says: "Accepted. The mail says the window too.",
      },
      {
        card: {
          kind: "question",
          why: "The table has no price for Norway. Do I leave the country out, or ask what it costs?",
          links: by("iris"),
        },
        on: 13,
        minutes: 1,
        says: "Leave it out and say so before paying. I'll put the question to the person.",
      },
      {
        card: {
          kind: "message",
          why: "Its check failed three times on the same test.",
          links: by("iris"),
        },
        on: 13,
        minutes: 2,
        says: "I start it afresh with a smaller goal: the table first, the picker's total after it.",
      },
      {
        card: {
          kind: "message",
          taskId: null,
          title: "Nobody is working and nothing starts by itself",
        },
        minutes: 1,
        says: "I put the prices to Max: they are ready to start.",
      },
      {
        card: { kind: "message", taskId: null, title: "Every planned piece is in" },
        minutes: 3,
        works: ["Opened the shop"],
        says: "Both pieces hold together: a slot is chosen, priced and paid.",
      },
    ],
  },
  mate: {
    who: null,
    runs: [
      {
        asked: "How is the delivery work going?",
        minutes: 1,
        says: "The slots are in. Iris is on the prices now.",
      },
      {
        card: {
          kind: "question",
          why: "My copy has no MAIL_KEY, so the order's mail can't be tried. Can you set one for it?",
          links: by("iris"),
        },
        on: 13,
        minutes: 2,
        works: ["Set MAIL_KEY for Iris's copy"],
        says: "Iris has a key for her copy now. It sends to the test inbox only.",
      },
      {
        card: { kind: "draft", why: "Iris built it on shopdev, and it landed." },
        on: 12,
        minutes: 2,
        works: ["Opened a Draft"],
        says: "Draft #21 holds the slots.",
      },
    ],
  },
  errands: {
    who: null,
    live: true,
    runs: [
      {
        asked: "How is the delivery work going?",
        minutes: 1,
        says: "The slots are in. Iris is on the prices now.",
      },
      {
        card: {
          kind: "question",
          why: "My copy has no MAIL_KEY, so the order's mail can't be tried. Can you set one for it?\nA test key is enough: the piece only has to show that the mail leaves, and nothing may reach a customer.",
          links: by("iris"),
        },
        on: 13,
        minutes: 2,
        works: ["Set MAIL_KEY for Iris's copy"],
        says: "Iris, your copy has a key now. It sends to the test inbox only.",
      },
      {
        card: {
          kind: "question",
          why: "Which `countries` does the price table on production name? I can't read production from here.",
          links: by("max"),
        },
        on: 12,
        minutes: 6,
        works: ["Read the price table on production"],
        says: "Max, it names 27 countries, Norway and Switzerland not among them.",
      },
      {
        asked: "Will it be done today?",
        minutes: 1,
        says: "Yes, the prices are the last piece.",
      },
      {
        card: {
          kind: "question",
          why: "Vera needs a browser signed in as a shopper to try the picker. Can you open one for her?",
          links: by("ada"),
        },
        minutes: 3,
        works: ["Opened the shop in a browser"],
      },
    ],
  },
  "no-lead": {
    who: IRIS,
    led: false,
    runs: [
      {
        card: { kind: "task" },
        on: 12,
        minutes: 14,
        works: ["Read the cart's delivery step"],
        says: "A shopper picks a day and a window before paying.",
      },
      {
        card: {
          kind: "task",
          why: "The table is in docs/delivery.md: read it, never guess a price.",
        },
        on: 13,
        minutes: 8,
        works: ["Read docs/delivery.md"],
        says: "Prices follow the table.",
      },
    ],
  },
};

/** A conversation the crew writes into, as the engine records it, and the crew it is of. */
export function crewChat(state: keyof typeof CHATS) {
  const { who, runs, live = false, led = true } = CHATS[state]!;
  const environmentId = EnvironmentId.make("environment-wren");
  const conversationId = `design-crew-chat-${state}`;
  const key = { environmentId, conversationId } as never;
  const total = runs.reduce((sum, run) => sum + run.minutes + 2, 0);
  let clock = Date.parse(minutesAgo(total));
  let seq = 0;
  const at = <T extends { readonly seq: number; readonly at: number }>(item: T, ms: number): T => {
    seq += 1;
    return { ...item, seq, rev: seq, at: ms };
  };
  const items: unknown[] = [];
  const recorded = runs.map((did, index) => {
    const ordinal = index + 1;
    const run = `${conversationId}/r/${String(ordinal)}`;
    const running = live && ordinal === runs.length;
    const start = clock;
    const end = start + did.minutes * 60_000;
    clock = end + 2 * 60_000;
    let n = 0;
    const next = () => (n += 1);
    items.push(
      at(
        did.asked === undefined
          ? noteItem(run, next(), opening(did), { card: typed(did), answer: false } as never)
          : personItem(run, next(), did.asked),
        start,
      ),
    );
    for (const [step, words] of (did.works ?? []).entries())
      items.push(
        at(
          callItem(run, next(), { words, endedAt: start + (step + 1) * 40_000 } as never),
          start + (step + 1) * 20_000,
        ),
      );
    const answer = `${run}/i/${String(n + 1)}`;
    if (!running && did.says !== undefined)
      items.push(at(noteItem(run, next(), did.says), end - 1000));
    if (did.landed !== undefined)
      items.push(
        at(
          markerItem(run, next(), {
            kind: "crew.seam",
            seam: { seam: "landed", taskId: `task-${String(did.landed)}`, commit: "a1b2c3d" },
          } as never),
          end + 30_000,
        ),
      );
    return engineRun(conversationId, ordinal, {
      ...(running ? { state: "running", end: null, endSource: null } : {}),
      trigger: { kind: did.asked === undefined ? "note" : "person", itemId: `${run}/i/1` },
      queuedAt: start,
      admittedAt: start,
      startedAt: start,
      endedAt: running ? null : end,
      summary: {
        items: n,
        calls: { command: did.works?.length ?? 0 },
        answerItemId: running ? null : answer,
        lastItemSeq: seq,
      },
    } as never);
  });
  const last = recorded.at(-1)!;
  const records = {
    runs: recorded,
    items,
    row: engineRow(
      environmentId,
      conversationId,
      (live
        ? {
            state: { kind: "working", since: last.startedAt, waitsOnHelpers: false },
            activeRunId: last.id,
            latestRun: { id: last.id, end: null, endedAt: null, turnState: "running" },
          }
        : {}) as never,
    ),
    header: {
      activeRunId: live ? last.id : null,
      latestRunId: last.id,
      runStatus: live ? "running" : "ready",
    },
  } as unknown as EngineRecords & { readonly row: ReturnType<typeof engineRow> };
  const thread = engineThreadOfRecords(key, records);
  const v1 = { id: conversationId, projectId: "wren", session: null, latestTurn: null };
  const shell = engineShellThreadOfRecords(key, records, v1 as never);
  const fixture = timelineFixture(
    thread === null ? [] : engineFixtureTimeline(thread as never),
    [],
  );
  const crew: CrewTimeline | null =
    who === null
      ? null
      : {
          crewId: "crew",
          firstCardId: null,
          origin: null,
          tasks: led ? TASKS : TASKS.map((entry) => ({ ...entry, source: "you" as const })),
          crewmate: { handle: who.handle, profile: who },
          lead: led ? ADA : null,
          crewmates: CREW,
          mateName: "Wren",
          mateTint: "sky",
          onOpenThread: () => undefined,
          onSaveJob: null,
        };
  const feed = crewSnapshotFixture();
  return {
    ...fixture,
    // In the Mate's own conversation its crew is read from its feed.
    evidence: {
      ...fixture.evidence,
      atomSeeds: {
        ...fixture.evidence.atomSeeds,
        crews: [
          [
            environmentId,
            {
              ...feed,
              crewmates: CREW.map((crewmate) => ({ ...feed.crewmates[0]!, ...crewmate })),
            },
          ] as const,
        ],
      },
    },
    props: {
      ...fixture.props,
      crew,
      routeThreadKey: `${environmentId}:${conversationId}`,
      isWorking: live,
      activeTurnStartedAt: live ? new Date(last.startedAt!).toISOString() : null,
      latestTurn: shell?.latestTurn ?? null,
      runningTurnId: shell?.session?.activeTurnId ?? null,
      givenRunCards: engineRunCardsOfRecords(key, records),
    },
  };
}
