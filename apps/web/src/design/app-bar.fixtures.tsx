import type {
  MateBar,
  MateBarCrewInput,
  MateBarRelease,
  MateBarRow,
  MateBarSeat,
} from "@t3tools/client-runtime/zerops/mateBar";
import type { HqMateFailedService } from "@t3tools/shared/hqStream";
import type {
  AskedPerson,
  GatePerson,
  GateRequest,
  MergedGateState,
} from "@t3tools/client-runtime/zerops/work/mergedGate";
import type { AskChoice } from "@t3tools/client-runtime/zerops/work/mergeAsk";
import {
  FIXTURE_NOW,
  teamGate,
  failedGate,
  gateRelease,
  noProductionGate,
  nothingGate,
  readyGate,
  releasedGate,
  releasingGate,
} from "@t3tools/client-runtime/zerops/work/__fixtures__/mergedGate";
import type { AppBarViewProps, BarFace } from "~/components/chat/appBar/AppBar";
import { HeldTaskPress } from "~/components/chat/appBar/__fixtures__/heldTaskPress";
import { UnansweredTaskPress } from "~/components/chat/appBar/__fixtures__/unansweredTaskPress";
import { TaskPress, type TasksPanelContent } from "~/components/chat/appBar/TasksPanel";
import { ProviderDriverKind } from "@t3tools/contracts";
import { CrewsCard, type CrewCardRun, type CrewCardWait } from "~/components/chat/appBar/CrewsCard";
import { TaskSlot } from "~/components/zerops/crew/TaskSlot";
import type { CrewGiving } from "~/zerops/crew/useCrewGiving";
import {
  CrewmateMenuItems,
  CrewmateSheetRows,
  CrewRunSaid,
  WorkRowBusy,
  WorkRowMoving,
  WorkRowWords,
  type MatePopoverRow,
} from "~/components/chat/appBar/AppBarPopovers";

import { ReleaseCardFor } from "~/components/chat/appBar/AppReleaseCard";
import { NewTaskPress, type NewTaskAt } from "~/components/zerops/projectAutomation/NewBoardTask";
import { WAY_MANY_PLACES, WAY_OUTSIDE, WAY_PLACES } from "./work-way.fixtures";
import type { ComponentProps, ReactNode } from "react";

import { SurfaceMenuItems, SurfaceSheetRows, surfaceActions } from "~/components/RightPanelTabs";

import { TaskReviewFixture } from "./change-review.fixtures";
import {
  MANY_ROWS,
  PLANT_ROWS,
  PlantReleaseCard,
  type PlantRelease,
} from "./release-review.fixtures";
import { organizationEvidence } from "./add-mate.fixtures";
import { CrewAtTaskStill } from "./crew-at-task.fixtures";
import { MATE_LINKS, mateLinksFixtures } from "./mate-links.fixtures";
import { MateMainPreview } from "~/components/zerops/place/MateMainPreview";
import type { EvidenceFixture } from "./mount";

/** The Mate's project on Platform, which the Services row opens from its end. */
const PLATFORM = "https://app.zerops.io/project/harness";

/** How two pages stand, as their owners say it while the menu is open. */
const PAGE_STATES = { crew: "7 of 18", services: "$0.72 in 30 days" };

/**
 * The Release card for one gate state, through the card's own dispatch (`ReleaseCardFor`), opened as
 * the bar's button opens it for that gate (its `tag`): said alone where the product says it alone,
 * else Plant shop's release in `state`. Before Production, the offer lists `gate.count` rows.
 */
const gateCard =
  (
    gate: MergedGateState,
    state: PlantRelease = "offered",
    onAll: (() => void) | undefined = nothing,
    /** HQ's words refusing the last press about asking. */
    refused: string | null = null,
  ) =>
  ({ close }: { readonly close: () => void }) => {
    const opens = gateRelease(gate).opens;
    const request = "request" in gate ? gate.request : undefined;
    const offer =
      gate.g === "noProduction" ? [...PLANT_ROWS, ...MANY_ROWS].slice(0, gate.count) : [];
    return (
      <ReleaseCardFor
        ask={request === undefined ? undefined : askPresses(request, gate, refused)}
        clock="24-hour"
        first={{ rows: offer, onOpenChange: nothing, onRelease: nothing, onAccess: nothing }}
        gate={gate}
        nowMs={FIXTURE_NOW}
        onAll={onAll}
        release={<PlantReleaseCard onClose={close} state={state} />}
        seat={() => null}
        tag={opens.kind === "card" ? opens.tag : undefined}
      />
    );
  };
/** The presses about asking, at rest (`useReleaseAsk`); `refused`: HQ's words refusing the ask. */
const askPresses = (
  request: GateRequest,
  gate: MergedGateState,
  refused: string | null,
): NonNullable<ComponentProps<typeof ReleaseCardFor>["ask"]> => {
  const rest = (word: string, failure: string | null = null) => ({
    word,
    busy: false,
    cue: false,
    line: null,
    failure,
  });
  const { kind } = request;
  const more = kind === "asked" && request.asked.some(({ answer }) => answer === "waits");
  return {
    kind,
    ...(request.choices.length === 0
      ? {}
      : {
          pick: {
            choices: request.choices,
            asks: gate.g === "noProduction" ? "putLive" : "release",
            more,
            held: false,
            view: (_people, label) => rest(label, refused),
            onAsk: nothing,
          },
        }),
    ...(more ? { act: { view: rest("Take back"), onPress: nothing } } : {}),
  };
};
/** What the card says where there is no release to show, in the gate's own words and press. */
const saidCard = (gate: MergedGateState, onAll?: () => void) => gateCard(gate, "offered", onAll);

const NOTHING_GATE = nothingGate;
const NO_PRODUCTION_GATE = noProductionGate;
const currentRelease = (runs: string | null): MateBarRelease => gateRelease(nothingGate(runs));
const NO_RELEASE = currentRelease("v0.4.1");
const readyRelease = (count: number, next: string): MateBarRelease =>
  gateRelease(readyGate(count, next));
/** A quiet bar whose project has this many changes ready to release. */
export const readyBar = (count: number): MateBar => ({
  ...QUIET_BAR,
  release: readyRelease(count, "v1.5.0"),
});
const releasingRelease = (version: string): MateBarRelease => gateRelease(releasingGate(version));
const RELEASED_GATE = releasedGate;
const releasedRelease = (version: string): MateBarRelease => gateRelease(releasedGate(version, 3));
/** A roll back to `to` on its way, as v0.4.3: it opens its own sheet. */
const rollingBackRelease = (to: string): MateBarRelease =>
  gateRelease(releasingGate("v0.4.3", "v0.4.2"), { "v0.4.3": to });
/** A roll back to `to` just landed as `version`. */
const rolledBackRelease = (to: string, version: string): MateBarRelease =>
  gateRelease(releasedGate(version), { [version]: to });
const failedRelease = (version: string): MateBarRelease => gateRelease(failedGate(version));
const TEAM_GATE = teamGate;
/** Two changes merged before Production; the first release is Ana's. */
const FIRST_FOR_ANA = NO_PRODUCTION_GATE(2, {
  kind: "theirs",
  releasers: [{ id: "ana", name: "Ana", you: false }],
});
/** People the gate names; the reader is "Dana", where they are one of them. */
const named = (...names: ReadonlyArray<string>): ReadonlyArray<GatePerson> =>
  names.map((name) => ({ id: name.toLowerCase(), name, you: false }));
/** Three changes wait for Ana's release: where the reader's ask for it stands. */
const askGate = (
  request: GateRequest,
  releasers: ReadonlyArray<GatePerson> | null = named("Ana"),
  says: string | null = null,
): MergedGateState => ({
  g: "noRelease",
  count: 3,
  runs: "v0.4.1",
  says,
  releasers,
  request,
});
/** Whom the reader may ask, whoever released here last first. */
const choicesOf = (...names: ReadonlyArray<string>): ReadonlyArray<AskChoice> =>
  named(...names).map((person) => ({
    ...person,
    picture: null,
    last: person.name === "Ana",
    declined: false,
  }));
const askedAt = new Date(FIXTURE_NOW - 25 * 60_000).toISOString();
/** `names` as people the reader asked, each with the same answer. */
const askedPeople = (
  answer: AskedPerson["answer"],
  ...names: ReadonlyArray<string>
): ReadonlyArray<AskedPerson> =>
  named(...names).map((person) => ({ ...person, answer, at: askedAt }));
const FIVE_NAMES = ["Ana", "Bo", "Cyril", "Dana", "Emil"] as const;
/** A whole company of releasers: more than the list shows at once. */
const TWENTY_NAMES = [
  ...FIVE_NAMES,
  ...["Filip", "Greta", "Hana", "Ivan", "Jitka", "Karel", "Lena", "Marek", "Nina", "Oto"],
  ...["Pavla", "Radek", "Sofie", "Tomas", "Vera"],
];
const mayAsk = (...names: ReadonlyArray<string>): MergedGateState =>
  askGate({ kind: "mayAsk", choices: choicesOf(...names) }, named(...names));
const asked = (
  people: ReadonlyArray<AskedPerson>,
  choices: ReadonlyArray<AskChoice> = [],
): MergedGateState =>
  askGate({ kind: "asked", at: askedAt, asked: people, choices }, named(...FIVE_NAMES));
const MAY_ASK = mayAsk("Ana");
const said = (choice: AskChoice): AskChoice => ({ ...choice, declined: true });
/** Two changes merged before Production, Ana's to put live: the reader may ask her. */
const FIRST_MAY_ASK: MergedGateState =
  FIRST_FOR_ANA.g !== "noProduction"
    ? FIRST_FOR_ANA
    : { ...FIRST_FOR_ANA, request: { kind: "mayAsk", choices: choicesOf("Ana") } };
const ASK_FAILED: MergedGateState = {
  g: "failed",
  version: "v0.4.2",
  runs: "v0.4.1",
  next: null,
  count: 3,
  request: { kind: "asked", at: askedAt, asked: askedPeople("waits", "Ana"), choices: [] },
};
const askStage = (state: PlantRelease, gate: MergedGateState, refused?: string) =>
  signedIn(
    stage(
      WIDE,
      { ...BAR, release: gateRelease(gate) },
      { open: "release", releaseCard: card(state, gate, refused) },
    ),
  );
/** Code is on main, the project's setup is not: the first release waits for Lark's setup (`setup_not_merged`). */
const FIRST_SETUP = NO_PRODUCTION_GATE(0, {
  kind: "waits",
  empty: false,
  says: "Waits for Lark's setup to be merged into main",
});
/** Nobody can tell which merged changes Production has: a release takes everything merged. */
const UNKNOWN_GATE: MergedGateState = {
  g: "unknown",
  next: "v0.4.2",
  count: 3,
  runs: "v0.4.1",
  halves: null,
};
/** Five people the limit lets release, past what the line names. */
const FIVE_RELEASERS = ["Ana", "Bo", "Cyril", "Dana", "Emil"].map((name) => ({
  id: name.toLowerCase(),
  name,
  you: false,
}));
/** Fifteen changes wait for a release five people can make; the reader can't. */
const MANY_TEAM: MergedGateState = {
  g: "noRelease",
  count: 15,
  runs: "v0.4.1",
  says: null,
  releasers: FIVE_RELEASERS,
};
/** Two changes merged before Production; the first release is any of five people's. */
const FIRST_FOR_FIVE = NO_PRODUCTION_GATE(2, { kind: "theirs", releasers: FIVE_RELEASERS });
/** Nobody released here yet: the list opens with the first by name. */
const FIRST_ASK_FIVE: MergedGateState =
  FIRST_FOR_FIVE.g !== "noProduction"
    ? FIRST_FOR_FIVE
    : {
        ...FIRST_FOR_FIVE,
        request: {
          kind: "mayAsk",
          choices: choicesOf(...FIVE_NAMES).map((choice) => ({ ...choice, last: false })),
        },
      };

/** Lark, the Mate of a made-up plant shop, and its Feature crew building gift wrapping. */
const nothing = () => undefined;

const LARK: BarFace = { name: "Lark", tint: "violet", state: "idle" };
const SHOP = { name: "Plant shop" } as const satisfies AppBarViewProps["project"];

const seat = (
  handle: string,
  tint: MateBarSeat["tint"],
  rest: Partial<MateBarSeat> = {},
): MateBarSeat => ({
  handle,
  name: handle[0]?.toUpperCase() + handle.slice(1),
  tint,
  kind: "writer",
  working: false,
  asks: false,
  chat: null,
  ...rest,
});

const GIFT_WRAP = "Offer gift wrapping at checkout";

/** Lark's three crews: Feature crew building gift wrapping, Fix crew free, Docs crew waiting. */
const FEATURE_AT_WORK: MateBarCrewInput = {
  id: "crew",
  name: "Feature crew",
  doing: {
    kind: "at-work",
    task: { id: "task-gift", title: GIFT_WRAP },
    draft: null,
  },
  seats: [
    seat("nell", "olive", { kind: "lead" }),
    seat("theo", "sky", { working: true }),
    seat("pax", "coral", { asks: true }),
    seat("edda", "amber", { working: true }),
  ],
};
const AT_REST = (seats: ReadonlyArray<MateBarSeat>) =>
  seats.map((each) => ({ ...each, working: false, asks: false }));
const FEATURE_FREE: MateBarCrewInput = {
  ...FEATURE_AT_WORK,
  doing: { kind: "free" },
  seats: AT_REST(FEATURE_AT_WORK.seats),
};
const FIX_CREW: MateBarCrewInput = {
  id: "crew2",
  name: "Fix crew",
  doing: { kind: "free" },
  seats: [seat("ivy", "rose", { kind: "lead" }), seat("theo", "sky")],
};
const DOCS_CREW: MateBarCrewInput = {
  id: "crew3",
  name: "Docs crew",
  doing: { kind: "up-next", taskId: "task-care", title: "Write a care guide for each plant" },
  seats: [seat("rue", "sand", { kind: "lead" }), seat("edda", "amber")],
};

/**
 * Crews on the pill as `mateBar` stands them: in the order they were made, each crewmate in seat
 * order, and every crewmate once; each crew's task the row its bar lists for it, by the crew's id (`crewWork`).
 */
const SEAT_ORDER = { lead: 0, writer: 1, reader: 2 } as const;
export const crewsOf = (
  crews: ReadonlyArray<MateBarCrewInput>,
  works: Readonly<Record<string, MateBarRow>> = {},
): MateBar["crew"] => {
  const drawn = crews.map((crew) => ({
    ...crew,
    seats: [...crew.seats].sort((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind]),
    work: works[crew.id] ?? null,
  }));
  const once = new Map<string, MateBarSeat>();
  for (const each of drawn.flatMap((crew) => crew.seats))
    if (!once.has(each.handle)) once.set(each.handle, each);
  const everyone = drawn.flatMap((crew) => crew.seats);
  const seats = [...once.values()];
  return {
    crews: drawn,
    crewmates: seats.map((each) => ({
      ...each,
      state: everyone.some((one) => one.handle === each.handle && one.asks)
        ? ("asks" as const)
        : everyone.some((one) => one.handle === each.handle && one.working)
          ? ("working" as const)
          : ("idle" as const),
    })),
  };
};
const GIFT_ROW: MateBarRow = {
  key: "task:task-gift",
  title: GIFT_WRAP,
  stop: 1,
  waits: true,
  knownBy: "task",
  crewRun: true,
  open: { kind: "task", taskId: "task-gift" },
};
/** A crew's task up next, its row in the crews' card. */
const upNextRow = (taskId: string, title: string): MateBarRow => ({
  key: `up-next:${taskId}`,
  title,
  stop: 1,
  waits: false,
  word: "Up next",
  knownBy: "task",
  open: { kind: "task", taskId },
});
const THREE_CREWS = crewsOf([FEATURE_AT_WORK, FIX_CREW, DOCS_CREW], {
  [FEATURE_AT_WORK.id]: GIFT_ROW,
  [DOCS_CREW.id]: upNextRow("task-care", "Write a care guide for each plant"),
});

/** A Draft waiting on the reader: to accept at In progress, to merge at In review. */
const draftRow = (number: number, title: string, stop: 1 | 2): MateBarRow => ({
  key: `plant-shop#${String(number)}`,
  title,
  stop,
  number,
  waits: true,
  act: stop === 1 ? { press: "accept", word: "Accept" } : { press: "merge", word: "Merge" },
  open: { kind: "change", number },
});
const SORT_ROW = draftRow(11, "Sort the plant list by price", 1);
const TIPS_ROW = draftRow(9, "Show care tips on each plant", 2);

/** P1: nothing at work, nothing to release, no crew. */
export const QUIET_BAR: MateBar = {
  board: 2,
  inProgress: [],
  inReview: [],
  backlog: [],
  others: [],
  merged: [],
  live: [],
  crew: null,
  version: "v0.4.1",
  release: NO_RELEASE,
};

/**
 * Several Drafts in one conversation: #14 and #16 wait on Dana to accept while #15's check runs;
 * later #15 is checked and waits on her to merge while #14's check runs and Lark changes #16.
 */
const HOURS_ROW = draftRow(14, "Show opening hours", 1);
const NEWS_ROW = draftRow(15, "Move the newsletter sign-up to the footer", 1);
const DATE_ROW = draftRow(16, "Show the delivery date in the cart", 1);
const quiet = (row: MateBarRow): MateBarRow => ({ ...row, waits: false, act: undefined });
const THREE_DRAFTS: MateBar = {
  ...QUIET_BAR,
  inProgress: [HOURS_ROW, DATE_ROW, quiet(NEWS_ROW)],
};
const DRAFTS_LATER: MateBar = {
  ...QUIET_BAR,
  inProgress: [quiet(HOURS_ROW), quiet(DATE_ROW)],
  inReview: [{ ...NEWS_ROW, stop: 2, act: { press: "merge", word: "Merge" } }],
};
const DRAFTS_WORDS = { [NEWS_ROW.key]: "Running its tests · 1 of 3" };
/** GitHub's lost connection holds two of Lark's Drafts In review: the list says it once. */
const GITHUB_HOLD_BAR: MateBar = {
  ...QUIET_BAR,
  inProgress: [quiet(NEWS_ROW)],
  inReview: [
    { ...HOURS_ROW, stop: 2, held: true },
    { ...DATE_ROW, stop: 2, held: true },
  ],
  hold: {
    need: "reconnect",
    cause: "GitHub disconnected",
    press: "Reconnect GitHub…",
    repo: "shop",
  },
};
const DRAFTS_LATER_WORDS = {
  [HOURS_ROW.key]: "Running its tests · 2 of 3",
  [DATE_ROW.key]: <WorkRowBusy words="Lark is working" />,
};

/**
 * P134: one Draft In review whose check failed on a clash with main: its row keeps its title, and
 * ends in the failure's cause.
 */
const CONFLICT_ROW: MateBarRow = {
  ...draftRow(86, "Restyle the sign-in form to match the landing page", 2),
  failed: true,
};
const CONFLICT_BAR: MateBar = { ...QUIET_BAR, inReview: [CONFLICT_ROW] };
const CONFLICT_WORDS = {
  [CONFLICT_ROW.key]: "Check failed: clashes with the merged code in auth.tsx",
};

/** A task on the Board's Backlog: taken into the Mate and up next, or nobody's yet. */
const backlogRow = (id: string, title: string, upNext: boolean): MateBarRow => ({
  key: `task:${id}`,
  title,
  stop: 0,
  waits: false,
  knownBy: "task",
  ...(upNext ? { word: "Up next" } : {}),
  open: { kind: "task", taskId: id },
});
/** A change of the Mate's that landed: merged and waiting for a release, or live. */
const landedRow = (number: number, title: string, stop: 3 | 4): MateBarRow => ({
  key: `#${String(number)}`,
  title,
  stop,
  number,
  waits: false,
  open: { kind: "change", number },
});

/** Another Mate's work under way, as the Task Board folds it. */
const otherRow = (number: number, title: string, stop: 1 | 2, mate: string): MateBarRow => ({
  ...landedRow(number, title, 3),
  stop,
  mate,
});
/**
 * The pill in P80: a crew at work, two waiting turns and a task nobody took, a release to cut,
 * two merged changes and one the last release put live; Wren and Ivy at work of their own.
 */
const BAR: MateBar = {
  ...QUIET_BAR,
  board: 3,
  inProgress: [GIFT_ROW, SORT_ROW],
  inReview: [TIPS_ROW],
  backlog: [
    backlogRow("t-41", "Add a plant care calendar", true),
    backlogRow("t-42", "Send an email when an order ships", true),
    backlogRow("t-43", "Translate the shop into German", false),
  ],
  others: [
    otherRow(12, "Add gift cards to the shop", 1, "wren"),
    otherRow(13, "Speed up the plant photos", 1, "ivy"),
    otherRow(10, "Let customers save a wishlist", 2, "wren"),
  ],
  merged: [
    landedRow(7, "Add a search box to the plant list", 3),
    landedRow(6, "Show the delivery date at checkout", 3),
  ],
  live: [landedRow(5, "Show prices in euros", 4)],
  crew: THREE_CREWS,
  release: readyRelease(3, "v0.4.2"),
};

/** P144: nothing of the Mate's own and an empty Backlog, while Wren has a Draft In progress. */
const OTHERS_ONLY_BAR: MateBar = {
  ...QUIET_BAR,
  others: [otherRow(12, "Add gift cards to the shop", 1, "wren")],
};

/** P145: nothing of the Mate's while the Backlog holds tasks it may take. */
const FREE_BACKLOG_BAR: MateBar = { ...QUIET_BAR, backlog: BAR.backlog };

/** P72: the crew's task alone, before any Draft and with nothing to release. */
const CALM_BAR: MateBar = {
  ...QUIET_BAR,
  inProgress: [GIFT_ROW],
  crew: crewsOf([FEATURE_AT_WORK], { [FEATURE_AT_WORK.id]: GIFT_ROW }),
};

/** The crew's task once its Draft is open: the Draft's row is the one the run works. */
const CREW_DRAFT_BAR: MateBar = {
  ...CALM_BAR,
  inProgress: [{ ...quiet(draftRow(17, GIFT_WRAP, 1)), crewRun: true }, SORT_ROW],
};

/** P83: the crew's task at work with nothing waiting on the person. */
const AT_REST_BAR: MateBar = {
  ...CALM_BAR,
  inProgress: [{ ...GIFT_ROW, waits: false }],
  crew: crewsOf([{ ...FEATURE_AT_WORK, seats: AT_REST(FEATURE_AT_WORK.seats) }], {
    [FEATURE_AT_WORK.id]: { ...GIFT_ROW, waits: false },
  }),
};

/** P114: work at both stops; the crew's task waits on the person, the Draft in review on nobody. */
const BOTH_STOPS_BAR: MateBar = {
  ...CALM_BAR,
  inReview: [quiet(TIPS_ROW)],
};

/** P3: three crews, none at work: their faces stand at rest. */
const CREWS_FREE_BAR: MateBar = {
  ...QUIET_BAR,
  crew: crewsOf([FEATURE_FREE, FIX_CREW, { ...DOCS_CREW, doing: { kind: "free" } }]),
};

/** P4: the reads not in yet: the pill stands, its counts wait. */
const READING_BAR: MateBar = { ...QUIET_BAR, board: null, inProgress: null, inReview: null };

/**
 * P1: a task HQ holds in progress for the Mate with no Draft yet, failed, asking the reader to let
 * the Mate try again; the Mate's leftover branches stand nowhere.
 */
const ASKED_TASK_BAR: MateBar = {
  ...QUIET_BAR,
  inProgress: [
    {
      key: "task:task-404",
      title: "Add a 404 page",
      stop: 1,
      word: "No Draft yet",
      knownBy: "task",
      waits: true,
      failed: true,
      open: { kind: "task", taskId: "task-404" },
    },
  ],
};

/**
 * P1: a task Dana took into Lark, which Lark answered without a change: Replied, waiting on her
 * Mark done, as `mateBar` lists it.
 */
const REPLIED_TASK_BAR: MateBar = {
  ...QUIET_BAR,
  inProgress: [
    {
      key: "task:task-cats",
      title: "Which plants are safe for cats?",
      stop: 1,
      word: "Replied",
      knownBy: "task",
      waits: true,
      open: { kind: "task", taskId: "task-cats" },
    },
  ],
};

/** The run of Feature crew on gift wrapping, as its card counts it: none of four pieces done. */
const GIFT_RUN = (
  <CrewRunSaid
    meter={{ segments: ["left", "left", "left", "left"], done: 0, total: 4 }}
    word={null}
  />
);

/**
 * The Mate's work list as `mateBar` lists it, each row with what only its card would say of where
 * it stands: a Draft's word (`changeCard`'s), by its key, the crew's run on the task it works; none
 * where the card says nothing.
 */
const listRowOf =
  (words: Readonly<Record<string, ReactNode>> = {}) =>
  (row: MateBarRow): MatePopoverRow => {
    const said = words[row.key] ?? (row.crewRun === true ? GIFT_RUN : null);
    return {
      ...row,
      said: typeof said === "string" ? <WorkRowWords words={said} /> : said,
      onOpen: nothing,
    };
  };
/** The tasks panel over a fixture's rows; its presses answer nothing unless a state's own do. */
const tasksOf = (
  words: Readonly<Record<string, ReactNode>> = {},
  hold?: MateBar["hold"],
): TasksPanelContent => ({
  rowOf: listRowOf(words),
  press: (row) =>
    row.act === undefined ? null : (
      <TaskPress
        turn={row.act.press === "accept" || row.act.press === "merge" ? "affirming" : undefined}
        busyLabel="Working"
        held={undefined}
        label={row.act.word}
        onPress={nothing}
        pending={false}
        said={undefined}
      />
    ),
  assign: (row) =>
    row.open.kind !== "task" || row.word !== undefined ? null : (
      <TaskPress
        busyLabel="Assigning"
        held={undefined}
        label="Assign to Lark"
        turn="inverting"
        onPress={nothing}
        pending={false}
        said={undefined}
      />
    ),
  detail: () => null,
  hold: hold === undefined ? undefined : { ...hold, onPress: nothing },
  places: (draw) => draw(WAY_PLACES),
  onPlace: nothing,
  onBoard: nothing,
  newTask: { press: NEW_TASK, dialog: null },
});

/** The Board's New task where the panel draws it: its dialog is the Board's. */
const NEW_TASK = (at: NewTaskAt) => <NewTaskPress at={at} />;

/** Every page a Mate's conversation can open before its first helper but the Chief's and Express. */
const PANEL = {
  availability: {
    overview: "hidden",
    browser: "available",
    computer: "available",
    git: "available",
    agents: "hidden",
    crew: "available",
    files: "available",
    file: "available",
    data: "available",
    vault: "available",
    services: "available",
    terminal: "available",
    mcp: "available",
    persona: "available",
    express: "hidden",
    design: "hidden",
    change: "available",
    draft: "available",
    task: "available",
  },
  liveAgentCount: 0,
  onAdd: nothing,
  onAddTerminal: nothing,
} as const;
const PAGES = surfaceActions(PANEL);
const PAGES_WITH_HELPERS = surfaceActions({
  ...PANEL,
  availability: { ...PANEL.availability, agents: "available", express: "available" },
});

/** The pages a colleague watching the Mate is offered by their project role (`PANEL_DOORS`). */
const COLLEAGUE_PAGES = {
  READ_ONLY: {
    browser: "available",
    agents: "available",
    crew: "available",
    vault: "available",
    services: "available",
    persona: "available",
  },
  BASIC_USER: {
    browser: "available",
    git: "available",
    agents: "available",
    crew: "available",
    files: "available",
    data: "available",
    vault: "available",
    services: "available",
    terminal: "available",
    persona: "available",
  },
} as const;

/** Every page hidden. */
const NO_PAGE = {
  overview: "hidden",
  browser: "hidden",
  computer: "hidden",
  git: "hidden",
  agents: "hidden",
  crew: "hidden",
  files: "hidden",
  file: "hidden",
  data: "hidden",
  vault: "hidden",
  services: "hidden",
  terminal: "hidden",
  mcp: "hidden",
  persona: "hidden",
  express: "hidden",
  design: "hidden",
  change: "hidden",
  draft: "hidden",
  task: "hidden",
} as const;

const colleaguePages = (role: keyof typeof COLLEAGUE_PAGES) =>
  surfaceActions({
    availability: { ...NO_PAGE, ...COLLEAGUE_PAGES[role] },
    liveAgentCount: 0,
    onAdd: nothing,
    onAddTerminal: nothing,
  });

/** The Board's tasks a crew with none may be given. */
const BACKLOG_GIVING: CrewGiving = {
  tasks: [
    { id: "newest", title: "Newest entries first" },
    { id: "gift", title: "Gift wrapping at checkout" },
    { id: "readme", title: "Write the README" },
  ],
  giving: null,
  onGive: nothing,
  onNewTask: nothing,
  held: null,
};

const crewPopoverOf = (
  bar: MateBar,
  mateName: string,
  crewmate: { readonly crewId: string; readonly handle: string } | null = null,
  waits: ReadonlyArray<CrewCardWait> = [],
  runs: Readonly<Record<string, CrewCardRun>> | undefined = undefined,
) => {
  const crews = bar.crew?.crews;
  return crews === undefined
    ? null
    : () => (
        <CrewsCard
          atTask={(_, row) => <CrewAtTaskStill row={row} />}
          you={{ name: "Dana" }}
          crewmate={crewmate}
          crews={crews}
          runs={runs}
          mateName={mateName}
          onCrew={nothing}
          onCrewTab={nothing}
          onFace={() => nothing}
          rowOf={listRowOf()}
          waits={waits}
          resting={() => <TaskSlot busy={false} give={BACKLOG_GIVING} head off={false} />}
        />
      );
};

export interface AppBarStageProps extends AppBarViewProps {
  /** The conversation column's width, as the person's window leaves it. */
  readonly column: number;
  /** The services of its Mate's project that never built. */
  readonly failed?: ReadonlyArray<HqMateFailedService>;
}

const stage = (
  column: number,
  bar: MateBar,
  rest: Partial<AppBarViewProps> = {},
): AppBarStageProps => ({
  column,
  bar,
  mate: LARK,
  here: rest.crewmate == null ? "mate" : null,
  project: SHOP,
  tasks: tasksOf(),
  crewPopover: crewPopoverOf(bar, (rest.mate ?? LARK).name),
  panelMenu: <SurfaceMenuItems actions={PAGES} platform={PLATFORM} states={PAGE_STATES} />,
  onSettings: nothing,
  onBoard: nothing,
  onProject: nothing,
  releaseCard: () => null,
  onMate: nothing,
  ...rest,
});

const FAILED_WORKER: ReadonlyArray<HqMateFailedService> = [
  {
    name: "worker",
    serviceId: "lark-worker",
    processId: "worker-build",
    code: "zeropsYamlSetupNotFound",
  },
];

/** The conversation column at the reference viewport (1786 wide, menu at 435). */
const WIDE = 1351;
/** At 1280 with the menu open. */
const AT_1280 = 845;
/** At 1280 with the Crew tab open beside the chat. */
const WITH_TAB = 485;
/**
 * On a phone the pill's column is the window less the corner the menu's opener keeps
 * (`AppBarSeat`'s `--workspace-titlebar-content-left`: 8 + 40 + 8).
 */
const onPhone = (window: number) => window - 56;
const PHONE = onPhone(360);

/**
 * Another harness's conversation headed as `ChatHeader` heads a Mate's: the app bar at rest, the
 * Mate's part a path where a crewmate's conversation is open.
 */
export function harnessAppBar({
  mate,
  crewmate = null,
  crew,
  bar = QUIET_BAR,
  project = null,
  onMate = nothing,
}: {
  readonly mate: BarFace;
  /** The crewmate whose conversation it is, raised by name among its crew's lights. */
  readonly crewmate?: Pick<MateBarSeat, "name" | "tint" | "shape"> | null;
  /** Its crew, where the page knows it whole; the crewmate alone otherwise. */
  readonly crew?: ReadonlyArray<Pick<MateBarSeat, "name" | "tint" | "shape" | "kind">>;
  /** What the pill says; at rest by default. */
  readonly bar?: MateBar;
  readonly project?: AppBarViewProps["project"];
  readonly onMate?: () => void;
}): AppBarViewProps {
  const seats = (crew ?? (crewmate === null ? [] : [{ ...crewmate, kind: "writer" as const }])).map(
    (each) => seat(each.name, each.tint, each),
  );
  return {
    bar:
      seats.length === 0
        ? bar
        : {
            ...bar,
            crew: crewsOf([{ id: "crew", name: "Crew", doing: { kind: "free" }, seats }]),
          },
    mate,
    here: crewmate === null ? "mate" : null,
    crewmate:
      crewmate === null
        ? null
        : { crewId: "crew", handle: crewmate.name, said: crewmate.name, menu: null },
    project,
    tasks: tasksOf(),
    releaseCard: () => null,
    crewPopover: null,
    panelMenu: <SurfaceMenuItems actions={PAGES} platform={PLATFORM} states={PAGE_STATES} />,
    onSettings: nothing,
    onBoard: nothing,
    onMate,
  };
}

/** P50–P53: the builders' own pieces of the Parts crew, nobody leading and no run on. */
const POT_SIZE = "Pot size on plant cards";
const PAX_BUILDS = seat("pax", "coral", { working: true });
const THEO_BUILDS = seat("theo", "sky", { working: true });
const partsCrew = (seats: ReadonlyArray<MateBarSeat>) =>
  crewsOf([{ id: "crew", name: "Parts crew", doing: { kind: "free" }, seats }]);
const pieceRow = (id: string, title: string, builder: MateBarSeat): MateBarRow => ({
  key: `piece:${id}`,
  title,
  stop: 1,
  waits: false,
  knownBy: "request",
  builder,
  open: { kind: "piece", taskId: id },
});
/** P51: Pax builds the pot size, asked directly; In progress counts it. */
const PAX_AT_WORK: MateBar = {
  ...QUIET_BAR,
  inProgress: [pieceRow("piece-pot", POT_SIZE, PAX_BUILDS)],
  crew: partsCrew([PAX_BUILDS, seat("theo", "sky")]),
};
/** P52: Pax's piece landed and Lark opened #15 for it, ready for Dana to accept. */
const POT_ROW = draftRow(15, POT_SIZE, 1);
const DRAFT_WAITS: MateBar = { ...QUIET_BAR, inProgress: [POT_ROW] };
/** P53: #15, the Draft that carries Pax's piece, waits on Dana while Theo builds the admin's sort. */
const TWO_PARTS: MateBar = {
  ...QUIET_BAR,
  inProgress: [pieceRow("piece-sort", "Sort orders by date in the admin", THEO_BUILDS), POT_ROW],
  crew: partsCrew([seat("pax", "coral"), THEO_BUILDS]),
};
const piecesStage = (bar: MateBar) => stage(WIDE, bar, { open: "tasks" });

/** The pill in Pax's own conversation, P50 and P52: the Mate's part a path, In progress counted. */
export const PARTS_PILLS = {
  asked: { bar: PAX_AT_WORK, project: SHOP },
  draft: { bar: DRAFT_WAITS, project: SHOP },
} as const;

/**
 * Wren, of another application, as its pill fills when its conversation opens: its face and its
 * project at once, then what each read answers, as `mateBar` stands it. HQ's tasks give the Board's
 * count; the application's work the version and the release; the crews' feeds the faces, and with
 * the Drafts the stops, which wait for every read they count.
 */
const WREN: BarFace = { name: "Wren", tint: "sky", shape: "gem", state: "idle" };
const TEA = { name: "Tea house" } as const satisfies AppBarViewProps["project"];
const WREN_OPENS: MateBar = {
  board: null,
  inProgress: null,
  inReview: null,
  backlog: [],
  others: [],
  merged: [],
  live: [],
  crew: null,
  version: null,
  release: currentRelease(null),
};
const WREN_TASKS: MateBar = { ...WREN_OPENS, board: 1 };
const WREN_HQ: MateBar = {
  ...WREN_TASKS,
  version: "v1.2.0",
  release: readyRelease(2, "v1.3.0"),
};
const WREN_WHOLE: MateBar = {
  ...WREN_HQ,
  inProgress: [],
  inReview: [
    {
      key: "tea-house#3",
      title: "List teas by origin",
      stop: 2,
      number: 3,
      waits: false,
      open: { kind: "change", number: 3 },
    },
  ],
  crew: crewsOf([
    {
      id: "crew-copy",
      name: "Copy crew",
      doing: { kind: "free" },
      seats: [seat("ivy", "rose", { kind: "lead" }), seat("rue", "sand")],
    },
  ]),
};
const wrenStage = (bar: MateBar) => stage(WIDE, bar, { mate: WREN, project: TEA });

/**
 * Opal, the Mate of a made-up guestbook, and its three crews of the same three crewmates, as the
 * design board draws the pill: Guestbook crew (Ines leads, Theo builds, Mira reviews), then Docs
 * and Check crews, where Dana reviews herself.
 */
const OPAL: BarFace = { name: "Opal", tint: "slate", shape: "squircle", state: "idle" };
const GUESTBOOK_APP = { name: "Guestbook" } as const satisfies AppBarViewProps["project"];
const HEART = "Show a heart button beside each entry";
const INES = seat("ines", "coral", { kind: "lead", shape: "pentagon" });
const THEO = seat("theo", "amber", { shape: "hexagon" });
const MIRA = seat("mira", "olive", { kind: "reader", shape: "clover" });
const opalCrews = (
  guestbook: MateBarCrewInput["doing"] = { kind: "free" },
  docs: MateBarCrewInput["doing"] = { kind: "free" },
): ReadonlyArray<MateBarCrewInput> => {
  const works = guestbook.kind === "at-work";
  return [
    {
      id: "guestbook",
      name: "Guestbook crew",
      doing: guestbook,
      seats: [INES, { ...THEO, working: works }, { ...MIRA, asks: works }],
    },
    { id: "docs", name: "Docs crew", doing: docs, seats: [INES, THEO] },
    { id: "check", name: "Check crew", doing: { kind: "free" }, seats: [INES, THEO] },
  ];
};
const HEART_ROW: MateBarRow = {
  key: "task:task-heart",
  title: HEART,
  stop: 1,
  word: "No Draft yet",
  knownBy: "task",
  waits: false,
  open: { kind: "task", taskId: "task-heart" },
};
/** The pill as the board draws Opal's: a task at work, nothing in review, a release of three. */
const OPAL_BAR: MateBar = {
  board: 2,
  inProgress: [HEART_ROW],
  inReview: [],
  backlog: [],
  others: [],
  merged: [],
  live: [],
  crew: crewsOf(opalCrews()),
  version: "v0.1.12",
  release: readyRelease(3, "v0.1.13"),
};
/** Guestbook crew at its heart button, Mira asking; Docs crew's README up next. */
const HEART_AT_WORK: MateBarRow = {
  key: HEART_ROW.key,
  title: HEART,
  stop: 1,
  knownBy: "task",
  crewRun: true,
  waits: true,
  open: { kind: "task", taskId: "task-heart" },
};
const OPAL_AT_WORK: MateBar = {
  ...OPAL_BAR,
  inProgress: [HEART_AT_WORK],
  crew: crewsOf(
    opalCrews(
      { kind: "at-work", task: { id: "task-heart", title: HEART }, draft: null },
      { kind: "up-next", taskId: "task-readme", title: "Write the README" },
    ),
    { guestbook: HEART_AT_WORK, docs: upNextRow("task-readme", "Write the README") },
  ),
};
/** Guestbook crew with two builders and its reviewer: Theo and Mira in a turn, Rui held. */
const RUI = seat("rui", "sky", { shape: "pick" });
const OPAL_MOVING: MateBar = {
  ...OPAL_BAR,
  inProgress: [{ ...HEART_AT_WORK, waits: false }],
  crew: crewsOf(
    [
      {
        id: "guestbook",
        name: "Guestbook crew",
        doing: { kind: "at-work", task: { id: "task-heart", title: HEART }, draft: null },
        seats: [INES, { ...THEO, working: true }, RUI, { ...MIRA, working: true }],
      },
      {
        id: "docs",
        name: "Docs crew",
        doing: { kind: "up-next", taskId: "task-readme", title: "Write the README" },
        seats: [INES, THEO],
      },
    ],
    {
      guestbook: { ...HEART_AT_WORK, waits: false },
      docs: upNextRow("task-readme", "Write the README"),
    },
  ),
};
/** Its Docs crew at its own task while the Guestbook crew is at one; Mira asks where `asks`. */
const twoCrews = (asks: boolean): MateBar => ({
  ...OPAL_BAR,
  crew: crewsOf([
    {
      id: "guestbook",
      name: "Guestbook crew",
      doing: { kind: "at-work", task: { id: "task-heart", title: HEART }, draft: null },
      seats: [INES, { ...THEO, working: true }, RUI, asks ? { ...MIRA, asks: true } : MIRA],
      progress: { done: 4, total: 9 },
    },
    {
      id: "docs",
      name: "Docs crew",
      doing: {
        kind: "at-work",
        task: { id: "task-readme", title: "Write the README" },
        draft: null,
      },
      seats: [INES, { ...THEO, working: true }],
      progress: { done: 1, total: 3 },
    },
  ]),
});

/** Lark's one crew of six, at rest: six lights. */
const larkSix = (name: string): MateBar => ({
  ...OPAL_BAR,
  crew: crewsOf([
    {
      id: "crew",
      name,
      doing: { kind: "free" },
      seats: [
        seat("nell", "rose", { kind: "lead", shape: "flower" }),
        seat("rui", "sky", { shape: "pick" }),
        seat("kit", "coral", { shape: "pentagon" }),
        seat("edda", "amber", { shape: "hexagon" }),
        seat("moss", "sand", { shape: "seal" }),
        seat("vale", "olive", { kind: "reader", shape: "clover" }),
      ],
    },
  ]),
});
const LARK_SIX = larkSix("Crew");
const LARK_NAMED = larkSix("Website redesign crew");
const LARK_HANDLES = ["nell", "rui", "kit", "edda", "moss", "vale"];
const CODEX_HIGH = {
  driver: ProviderDriverKind.make("codex"),
  words: "Codex · GPT-6.3-Astra · High",
  name: "GPT-6.3-Astra",
  model: "GPT-6.3-Astra High",
  note: "GPT-6.3-Astra High",
  effort: "High",
};
const CODEX_EXTRA = {
  ...CODEX_HIGH,
  words: "Codex · GPT-6.3-Astra · Extra High",
  model: "GPT-6.3-Astra Extra High",
  note: "GPT-6.3-Astra Extra High",
  effort: "Extra High",
};
const CLAUDE_OPUS = {
  driver: ProviderDriverKind.make("claudeAgent"),
  words: "Claude Code · Opus 5.6",
  name: "Opus 5.6",
  model: "Opus 5.6",
  note: "Opus 5.6",
  effort: null,
};
/** The same crew with no task: only what each of them runs on. */
const LARK_AT_REST: Readonly<Record<string, CrewCardRun>> = {
  crew: {
    pieces: [],
    now: {},
    still: null,
    runsOn: {
      nell: CLAUDE_OPUS,
      rui: CODEX_HIGH,
      kit: CODEX_HIGH,
      edda: CLAUDE_OPUS,
      moss: CODEX_HIGH,
      vale: CLAUDE_OPUS,
    },
  },
};
/** One agent on two models: who leads and who reviews on the larger one, the lead as hard as `lead`. */
const larkTwoModels = (lead: string): Readonly<Record<string, CrewCardRun>> => ({
  crew: {
    ...LARK_AT_REST["crew"]!,
    runsOn: Object.fromEntries(
      LARK_HANDLES.map((handle) => {
        const name = handle === "nell" || handle === "vale" ? "Opus 5.6" : "Sonnet 5.6";
        const effort = handle === "nell" ? lead : "High";
        return [
          handle,
          {
            driver: ProviderDriverKind.make("claudeAgent"),
            words: `Claude Code · ${name} · ${effort}`,
            name,
            model: `${name} ${effort}`,
            note: `${name} ${effort}`,
            effort,
          },
        ];
      }),
    ),
  },
});
/** Everybody on one model: some think harder than others, or all alike. */
const larkAlike = (harder: ReadonlyArray<string>): Readonly<Record<string, CrewCardRun>> => ({
  crew: {
    ...LARK_AT_REST["crew"]!,
    runsOn: Object.fromEntries(
      LARK_HANDLES.map((handle) => [handle, harder.includes(handle) ? CODEX_EXTRA : CODEX_HIGH]),
    ),
  },
});
const opalStage = (bar: MateBar, rest: Partial<AppBarViewProps> = {}) =>
  stage(WIDE, bar, { mate: OPAL, project: GUESTBOOK_APP, ...rest });
/** Theo's own conversation in Guestbook crew: his light raised by name among his crew's. */
const THEO_PRESSES = {
  name: "Theo",
  onSite: nothing,
  onPage: nothing,
  onClear: nothing,
  busy: false,
} as const;
const THEO_HERE = {
  crewId: "guestbook",
  handle: "theo",
  said: "Theo, in Guestbook crew",
  menu: <CrewmateMenuItems {...THEO_PRESSES} />,
  sheet: (close: () => void) => <CrewmateSheetRows {...THEO_PRESSES} close={close} />,
} as const;
const theoStage = (open?: "crewmate" | "crew", bar: MateBar = OPAL_BAR) =>
  opalStage(bar, {
    crewmate: THEO_HERE,
    crewPopover: crewPopoverOf(bar, OPAL.name, THEO_HERE),
    ...(open === undefined ? {} : { open }),
  });

const draftsStage = (bar: MateBar, words: Readonly<Record<string, ReactNode>>, open: boolean) =>
  stage(WIDE, bar, {
    tasks: tasksOf(words, bar.hold),
    ...(open ? { open: "tasks" } : {}),
  });

/**
 * Two ready Drafts HQ asks the reader to accept: Lark is at work on #16 again (its mark, `draftMarks`), which
 * marks no ask until it stops, as its card holds its Accept; #14 still asks.
 */
const AT_WORK_BAR: MateBar = { ...QUIET_BAR, inProgress: [HOURS_ROW, quiet(DATE_ROW)] };
const AT_WORK_WORDS = { [DATE_ROW.key]: <WorkRowBusy words="Lark is working" /> };

/**
 * The gates each of Plant shop's release states stands for: a harness state that pairs a release
 * with a gate the product never draws it for throws, so it cannot show what production does not.
 */
const PLANT_GATES: Readonly<Record<PlantRelease, ReadonlyArray<MergedGateState["g"]>>> = {
  offered: ["ready", "unknown"],
  pressed: ["ready", "unknown"],
  value: ["ready", "unknown"],
  noStage: ["ready", "unknown"],
  stageFailed: ["ready", "unknown"],
  many: ["ready", "unknown"],
  halves: ["ready", "unknown"],
  notYours: ["noRelease", "noReleaser"],
  manyTeam: ["noRelease", "noReleaser"],
  releasing: ["releasing"],
  releasingByBo: ["releasing"],
  failed: ["failed"],
  released: ["released"],
};

/**
 * The release's card over the plant shop's v0.4.2, in one of its states, under the gate it stands
 * for (by default, three changes the reader may release).
 */
const card = (
  state: PlantRelease,
  gate: MergedGateState = readyGate(3, "v0.4.2"),
  refused?: string,
) => {
  if (!PLANT_GATES[state].includes(gate.g))
    throw new Error(`Plant shop's ${state} release never shows under a ${gate.g} gate`);
  return gateCard(gate, state, nothing, refused);
};
/** A state whose Release card draws tiles: a tile opens for a signed-in viewer. */
const signedIn = (props: AppBarStageProps): EvidenceFixture<AppBarStageProps> => ({
  kind: "evidence",
  props,
  evidence: organizationEvidence,
});
const RELEASING_BAR: MateBar = { ...BAR, release: releasingRelease("v0.4.2") };
const FAILED_BAR: MateBar = { ...BAR, release: failedRelease("v0.4.2") };

/** Two Drafts to accept, one to merge, one still worked on, each opening its review. */
const DEMO_BAR: MateBar = {
  ...BAR,
  inProgress: [HOURS_ROW, DATE_ROW, quiet(NEWS_ROW)],
  inReview: [TIPS_ROW],
  backlog: [],
  others: [],
  merged: [],
  live: [],
};
const DEMO_TITLES: Readonly<Record<number, string>> = Object.fromEntries(
  [HOURS_ROW, DATE_ROW, NEWS_ROW, TIPS_ROW].map((row) => [row.number, row.title]),
);
const DEMO_TASKS: TasksPanelContent = {
  ...tasksOf(DRAFTS_WORDS),
  detail: ({ number, onBack, onClose, titleId }) => (
    <TaskReviewFixture
      draft={number !== TIPS_ROW.number}
      number={number}
      onBack={onBack}
      onClose={onClose}
      title={DEMO_TITLES[number] ?? ""}
      titleId={titleId}
    />
  ),
};

/** Lark works on #16 and again on #15, which Dana may merge meanwhile. */
const WORKED_TASKS: TasksPanelContent = {
  ...tasksOf({ [DATE_ROW.key]: <WorkRowBusy words="Lark is changing it" /> }),
  press: (row) =>
    row.act === undefined ? null : (
      <>
        <WorkRowMoving words="Lark is changing it" />
        {tasksOf().press(row)}
      </>
    ),
};

const HELD_BAR: MateBar = {
  ...DEMO_BAR,
  backlog: [backlogRow("task-frost", "Warn before the first frost", false)],
};
const HELD_TASKS: TasksPanelContent = {
  ...DEMO_TASKS,
  press: (row) => (row.act === undefined ? null : <HeldTaskPress label={row.act.word} />),
  assign: (row) =>
    row.open.kind !== "task" || row.word !== undefined ? null : (
      <HeldTaskPress label="Assign to Lark" />
    ),
};
/** Every press lost its answer: its row says so and can ask again. */
const UNANSWERED_TASKS: TasksPanelContent = {
  ...DEMO_TASKS,
  press: (row) => (row.act === undefined ? null : <UnansweredTaskPress label={row.act.word} />),
};

const WIDE_FIXTURES = {
  "p127-drafts": draftsStage(THREE_DRAFTS, DRAFTS_WORDS, false),
  "p128-drafts-list": draftsStage(THREE_DRAFTS, DRAFTS_WORDS, true),
  "p129-drafts-later": draftsStage(DRAFTS_LATER, DRAFTS_LATER_WORDS, false),
  "p130-drafts-later-list": draftsStage(DRAFTS_LATER, DRAFTS_LATER_WORDS, true),
  "p131-draft-at-work-list": draftsStage(AT_WORK_BAR, AT_WORK_WORDS, true),
  "p133-github-hold-list": draftsStage(GITHUB_HOLD_BAR, DRAFTS_WORDS, true),
  "p148-held-list": stage(WIDE, HELD_BAR, { tasks: HELD_TASKS, open: "tasks" }),
  "p163-unanswered-list": stage(WIDE, HELD_BAR, { tasks: UNANSWERED_TASKS, open: "tasks" }),
  "p134-conflict-list": draftsStage(CONFLICT_BAR, CONFLICT_WORDS, true),
  "p132-unread-changes-list": draftsStage(
    {
      ...THREE_DRAFTS,
      unread:
        "2 of this project's changes could not be read in full, so what is shown is not whole. Reload the page; if it stays, tell us.",
    },
    DRAFTS_WORDS,
    true,
  ),
  "p110-wren-opens": wrenStage(WREN_OPENS),
  "p111-wren-tasks": wrenStage(WREN_TASKS),
  "p112-wren-hq": wrenStage(WREN_HQ),
  "p113-wren-whole": wrenStage(WREN_WHOLE),
  "p1-calm": stage(WIDE, QUIET_BAR),
  "service-failed": { ...stage(WIDE, BAR), failed: FAILED_WORKER },
  "service-failed-360": { ...stage(PHONE, BAR), failed: FAILED_WORKER },
  "p115-opal": opalStage(OPAL_BAR),
  "p116-lark": stage(WIDE, LARK_SIX),
  "p155-crew-at-rest": stage(WIDE, LARK_SIX, {
    open: "crew",
    crewPopover: crewPopoverOf(LARK_SIX, LARK.name, null, [], LARK_AT_REST),
  }),
  "p156-crew-one-model": stage(WIDE, LARK_SIX, {
    open: "crew",
    crewPopover: crewPopoverOf(LARK_SIX, LARK.name, null, [], larkAlike(["nell", "rui", "kit"])),
  }),
  "p157-crew-one-effort": stage(WIDE, LARK_SIX, {
    open: "crew",
    crewPopover: crewPopoverOf(LARK_SIX, LARK.name, null, [], larkAlike([])),
  }),
  "p158-crew-one-model-360": stage(PHONE, LARK_SIX, {
    open: "crew",
    crewPopover: crewPopoverOf(LARK_SIX, LARK.name, null, [], larkAlike(["nell", "rui", "kit"])),
  }),
  "p160-crew-two-models": stage(WIDE, LARK_SIX, {
    open: "crew",
    crewPopover: crewPopoverOf(LARK_SIX, LARK.name, null, [], larkTwoModels("Extra High")),
  }),
  "p162-crew-two-models-one-effort": stage(WIDE, LARK_SIX, {
    open: "crew",
    crewPopover: crewPopoverOf(LARK_SIX, LARK.name, null, [], larkTwoModels("High")),
  }),
  "p161-crew-at-rest-360": stage(PHONE, LARK_NAMED, {
    open: "crew",
    crewPopover: crewPopoverOf(LARK_NAMED, LARK.name, null, [], LARK_AT_REST),
  }),
  "p159-crew-long-name-360": stage(PHONE, LARK_NAMED, {
    open: "crew",
    crewPopover: crewPopoverOf(LARK_NAMED, LARK.name, null, [], larkAlike(LARK_HANDLES)),
  }),
  "p117-crews": opalStage(OPAL_BAR, { open: "crew" }),
  "p147-crews-moving-360": stage(PHONE, OPAL_MOVING, {
    mate: OPAL,
    project: GUESTBOOK_APP,
    open: "crew",
    crewPopover: crewPopoverOf(OPAL_MOVING, OPAL.name),
  }),
  "p148-two-crews": opalStage(twoCrews(false)),
  "p149-two-crews-theo": theoStage(undefined, twoCrews(false)),
  "p150-two-crews-asks": opalStage(twoCrews(true)),
  "p119-theo": theoStage(),
  "p120-theo-menu": theoStage("crewmate"),
  "p151-theo-crews": theoStage("crew", OPAL_AT_WORK),
  "p152-theo-360": stage(PHONE, OPAL_AT_WORK, {
    mate: OPAL,
    project: GUESTBOOK_APP,
    crewmate: THEO_HERE,
  }),
  "p121-one-crew": opalStage({ ...OPAL_BAR, crew: crewsOf(opalCrews().slice(0, 1)) }),
  "p125-one-crewmate": opalStage({
    ...OPAL_BAR,
    crew: crewsOf([{ id: "crew", name: "Crew", doing: { kind: "free" }, seats: [THEO] }]),
  }),
  "p126-two-crewmates": opalStage({
    ...OPAL_BAR,
    crew: crewsOf([{ id: "crew", name: "Crew", doing: { kind: "free" }, seats: [INES, THEO] }]),
  }),
  "p122-figure-12": opalStage({
    ...OPAL_BAR,
    inProgress: Array.from({ length: 12 }, (_, index) => ({
      ...HEART_ROW,
      key: `task:${String(index)}`,
    })),
  }),
  "p123-no-release": opalStage({ ...OPAL_BAR, release: currentRelease("v0.1.12") }),
  // On the project's page with no current Mate: Board, the project and Release in their places.
  "p124-no-mate": stage(WIDE, BAR, {
    mate: null,
    here: "project",
    panelMenu: null,
  }),
  "project-page": stage(WIDE, BAR, { here: "project" }),
  "project-page-390": stage(PHONE, BAR, { here: "project" }),
  "p80-parts": stage(WIDE, BAR),
  "p72-mate": stage(WIDE, CALM_BAR, { open: "tasks" }),
  "p114-both-stops": stage(WIDE, BOTH_STOPS_BAR),
  "merge-worked": stage(WIDE, DRAFTS_LATER, { open: "tasks", tasks: WORKED_TASKS }),
  "p78-mate": stage(WIDE, BAR, { open: "tasks" }),
  "p143-crew-draft": stage(WIDE, CREW_DRAFT_BAR, { open: "tasks" }),
  "p81-panel-menu": stage(WIDE, BAR, { open: "mate" }),
  "p83-panel-open": stage(812, AT_REST_BAR, {
    open: "mate",
    panelMenu: (
      <SurfaceMenuItems
        actions={PAGES_WITH_HELPERS}
        open={new Set(["browser", "crew"])}
        platform={PLATFORM}
        states={PAGE_STATES}
      />
    ),
  }),
  "p125-read-only-menu": stage(WIDE, BAR, {
    open: "mate",
    panelMenu: <SurfaceMenuItems actions={colleaguePages("READ_ONLY")} states={PAGE_STATES} />,
  }),
  "p126-basic-user-menu": stage(WIDE, BAR, {
    open: "mate",
    panelMenu: <SurfaceMenuItems actions={colleaguePages("BASIC_USER")} states={PAGE_STATES} />,
  }),
  "p51-builder-work": piecesStage(PAX_AT_WORK),
  "p53-two-parts": piecesStage(TWO_PARTS),
  "p2-empty": stage(WIDE, QUIET_BAR, { open: "tasks" }),
  "p144-others-only": stage(WIDE, OTHERS_ONLY_BAR, {
    open: "tasks",
    tasks: { ...tasksOf(), places: (draw) => draw(WAY_OUTSIDE) },
  }),
  "p150-many-places": stage(WIDE, BAR, {
    open: "tasks",
    tasks: { ...tasksOf(), places: (draw) => draw(WAY_MANY_PLACES) },
  }),
  "p145-free-backlog": stage(WIDE, FREE_BACKLOG_BAR, { open: "tasks" }),
  "p3-crews-free": stage(WIDE, CREWS_FREE_BAR),
  "p3-crews": stage(WIDE, BAR, { open: "crew" }),
  "p3-crews-free-open": stage(WIDE, CREWS_FREE_BAR, { open: "crew" }),
  "p4-reading": stage(WIDE, READING_BAR),
  "p149-working-no-draft": stage(WIDE, QUIET_BAR, {
    mate: { ...LARK, state: "working" },
    open: "tasks",
  }),
  "p1-asked-task": stage(WIDE, ASKED_TASK_BAR, { open: "tasks" }),
  "p1-replied-task": stage(WIDE, REPLIED_TASK_BAR, { open: "tasks" }),
  "p105-390-mate": stage(onPhone(390), BAR, { open: "tasks" }),
  "p149-390-held": stage(onPhone(390), HELD_BAR, { tasks: HELD_TASKS, open: "tasks" }),
  "p164-390-unanswered": stage(onPhone(390), HELD_BAR, { tasks: UNANSWERED_TASKS, open: "tasks" }),
  "p106-360-mate": stage(PHONE, BAR, { open: "tasks" }),
  "p107-320-mate": stage(onPhone(320), BAR, { open: "tasks" }),
  "p108-360-crews": stage(PHONE, BAR, { open: "crew" }),
  "p109-320-crews": stage(onPhone(320), BAR, { open: "crew" }),
  "p100-1280": stage(AT_1280, BAR),
  "p101-tab": stage(WITH_TAB, BAR),
  "p102-360": stage(PHONE, BAR),
  "p103-360-releasing": signedIn(
    stage(PHONE, RELEASING_BAR, {
      open: "release",
      releaseCard: card("releasing", releasingGate("v0.4.2")),
    }),
  ),
  "p84-panel-sheet": stage(onPhone(390), BAR, {
    open: "mate",
    panelSheet: (close) => (
      <SurfaceSheetRows
        actions={PAGES_WITH_HELPERS}
        onPicked={close}
        platform={PLATFORM}
        states={PAGE_STATES}
      />
    ),
  }),
  "app-on-main": appOnMain(WIDE),
  "app-on-main-390": appOnMain(onPhone(390)),
  "p104-360-failed": signedIn(
    stage(PHONE, FAILED_BAR, {
      open: "release",
      releaseCard: card("failed", failedGate("v0.4.2")),
    }),
  ),
  "p66-releasing": signedIn(
    stage(WIDE, RELEASING_BAR, {
      open: "release",
      releaseCard: card("releasing", releasingGate("v0.4.2")),
    }),
  ),
  "p98-failed": signedIn(
    stage(WIDE, FAILED_BAR, { open: "release", releaseCard: card("failed", failedGate("v0.4.2")) }),
  ),
  "release-offered": signedIn(stage(WIDE, BAR, { open: "release", releaseCard: card("offered") })),
  "release-offered-360": signedIn(
    stage(PHONE, BAR, { open: "release", releaseCard: card("offered") }),
  ),
  "release-live": signedIn(
    stage(
      WIDE,
      { ...BAR, version: "v0.4.2", release: releasedRelease("v0.4.2") },
      { open: "release", releaseCard: card("released", RELEASED_GATE("v0.4.2", 3)) },
    ),
  ),
  "release-rolling-back": stage(WIDE, {
    ...BAR,
    version: "v0.4.2",
    release: rollingBackRelease("v0.4.1"),
  }),
  "release-rolled-back": stage(WIDE, {
    ...BAR,
    version: "v0.4.3",
    release: rolledBackRelease("v0.4.1", "v0.4.3"),
  }),
  "release-not-yours": signedIn(
    stage(
      WIDE,
      { ...BAR, release: gateRelease(TEAM_GATE) },
      { open: "release", releaseCard: card("notYours", TEAM_GATE) },
    ),
  ),
  "release-value": signedIn(stage(WIDE, BAR, { open: "release", releaseCard: card("value") })),
  "release-no-stage": signedIn(stage(WIDE, BAR, { open: "release", releaseCard: card("noStage") })),
  "release-stage-failed": signedIn(
    stage(WIDE, BAR, { open: "release", releaseCard: card("stageFailed") }),
  ),
  "release-many": signedIn(
    stage(
      WIDE,
      { ...BAR, release: gateRelease(readyGate(15, "v0.4.2")) },
      { open: "release", releaseCard: card("many", readyGate(15, "v0.4.2")) },
    ),
  ),
  // A reader who can't release, over fifteen changes, some theirs: All lists the team's undimmed.
  "release-many-team": signedIn(
    stage(
      WIDE,
      { ...BAR, release: gateRelease(MANY_TEAM) },
      { open: "release", releaseCard: card("manyTeam", MANY_TEAM) },
    ),
  ),
  "release-halves": signedIn(stage(WIDE, BAR, { open: "release", releaseCard: card("halves") })),
  "release-nothing": signedIn(
    stage(
      WIDE,
      { ...BAR, version: "v0.4.2", release: currentRelease("v0.4.2") },
      { open: "release", releaseCard: saidCard(NOTHING_GATE("v0.4.2"), nothing) },
    ),
  ),
  "release-no-production": signedIn(
    stage(
      WIDE,
      { ...BAR, version: null, release: gateRelease(NO_PRODUCTION_GATE(1)) },
      { open: "release", releaseCard: saidCard(NO_PRODUCTION_GATE(1)) },
    ),
  ),
  "release-start": stage(
    WIDE,
    { ...BAR, version: null, release: gateRelease(NO_PRODUCTION_GATE(0)) },
    { open: "release", releaseCard: saidCard(NO_PRODUCTION_GATE(0)) },
  ),
  // The first release on its way: it builds Production first, and its own sheet says how far.
  "release-first-going": stage(WIDE, {
    ...BAR,
    version: null,
    release: {
      look: "releasing",
      said: "Releasing",
      opens: { kind: "put-live" },
      waits: null,
    },
  }),
  "release-start-390": stage(
    onPhone(390),
    { ...BAR, version: null, release: gateRelease(NO_PRODUCTION_GATE(0)) },
    { open: "release", releaseCard: saidCard(NO_PRODUCTION_GATE(0)) },
  ),
  // The first release landed with the change it carried: the bar says so for a day.
  "release-first-live": stage(WIDE, {
    ...BAR,
    version: "v0.1.0",
    release: gateRelease(RELEASED_GATE("v0.1.0", 1)),
  }),
  "release-fresh": stage(WIDE, {
    ...BAR,
    version: "v0.1.0",
    release: gateRelease(RELEASED_GATE("v0.1.0", 0)),
  }),
  "release-team": signedIn(
    stage(
      WIDE,
      { ...BAR, release: gateRelease(TEAM_GATE) },
      { open: "release", releaseCard: card("notYours", TEAM_GATE) },
    ),
  ),
  "release-first-team": signedIn(
    stage(
      WIDE,
      { ...BAR, version: null, release: gateRelease(FIRST_FOR_ANA) },
      { open: "release", releaseCard: saidCard(FIRST_FOR_ANA) },
    ),
  ),
  "release-ask": askStage("notYours", MAY_ASK),
  "release-ask-two": askStage("notYours", mayAsk("Ana", "Bo")),
  "release-ask-five": askStage("notYours", mayAsk(...FIVE_NAMES)),
  "release-ask-twenty": askStage("notYours", mayAsk(...TWENTY_NAMES)),
  "release-asked": askStage("notYours", asked(askedPeople("waits", "Ana"))),
  "release-asked-more": askStage(
    "notYours",
    asked(askedPeople("waits", "Ana"), choicesOf("Bo", "Cyril", "Dana", "Emil")),
  ),
  "release-asked-two": askStage("notYours", asked(askedPeople("waits", "Ana", "Bo"))),
  "release-asked-one-declined": askStage(
    "notYours",
    asked(
      [...askedPeople("declined", "Ana"), ...askedPeople("waits", "Bo")],
      choicesOf("Ana").map(said),
    ),
  ),
  "release-ask-declined": askStage(
    "notYours",
    asked(askedPeople("declined", "Ana"), choicesOf("Ana").map(said)),
  ),
  "release-ask-declined-five": askStage(
    "notYours",
    asked(askedPeople("declined", "Ana"), [
      ...choicesOf("Bo", "Cyril", "Dana", "Emil"),
      ...choicesOf("Ana").map(said),
    ]),
  ),
  "release-asked-lost": askStage(
    "notYours",
    asked(askedPeople("lost", "Ana"), choicesOf("Bo", "Cyril")),
  ),
  "release-taken": askStage("releasingByBo", releasingGate("v0.4.2")),
  "release-ask-failed": askStage("failed", ASK_FAILED),
  "release-ask-refused": askStage(
    "notYours",
    MAY_ASK,
    "These changes went live a moment ago. Nothing is left to ask for.",
  ),
  "release-first-ask": signedIn(
    stage(
      WIDE,
      { ...BAR, version: null, release: gateRelease(FIRST_MAY_ASK) },
      { open: "release", releaseCard: saidCard(FIRST_MAY_ASK) },
    ),
  ),
  "release-first-ask-five": signedIn(
    stage(
      WIDE,
      { ...BAR, version: null, release: gateRelease(FIRST_ASK_FIVE) },
      { open: "release", releaseCard: saidCard(FIRST_ASK_FIVE) },
    ),
  ),
  "release-first-many": signedIn(
    stage(
      WIDE,
      { ...BAR, version: null, release: gateRelease(FIRST_FOR_FIVE) },
      { open: "release", releaseCard: saidCard(FIRST_FOR_FIVE) },
    ),
  ),
  "release-first-setup": stage(
    WIDE,
    { ...BAR, version: null, release: gateRelease(FIRST_SETUP) },
    { open: "release", releaseCard: saidCard(FIRST_SETUP) },
  ),
  "release-unknown": signedIn(
    stage(
      WIDE,
      { ...BAR, release: gateRelease(UNKNOWN_GATE) },
      { open: "release", releaseCard: card("offered", UNKNOWN_GATE) },
    ),
  ),
  "release-offered-bar": stage(WIDE, BAR),
  "release-offered-bar-390": stage(onPhone(390), BAR),
  "task-detail": stage(WIDE, DEMO_BAR, { open: { task: 14 }, tasks: DEMO_TASKS }),
  "task-detail-390": stage(onPhone(390), DEMO_BAR, { open: { task: 14 }, tasks: DEMO_TASKS }),
};

/**
 * Lark's menu with its app on main open: the shop of the app on main's own page (`mate-links`),
 * held behind main, so its pop says Behind main with Update.
 */
function appOnMain(column: number): EvidenceFixture<AppBarStageProps> {
  return {
    kind: "evidence",
    props: stage(column, BAR, {
      open: "appOnMain",
      appOnMain: (
        <MateMainPreview
          form="pop"
          groupId={MATE_LINKS.groupId}
          mateProjectId={MATE_LINKS.mateProjectId}
        />
      ),
      panelSheet: (close) => <SurfaceSheetRows actions={PAGES_WITH_HELPERS} onPicked={close} />,
    }),
    evidence: mateLinksFixtures.behind.evidence,
  };
}

/** A state as a 390-wide phone draws it: the same bar and card in a phone's column. */
const at390 = (
  f: AppBarStageProps | EvidenceFixture<AppBarStageProps>,
): AppBarStageProps | EvidenceFixture<AppBarStageProps> =>
  "kind" in f
    ? { ...f, props: { ...f.props, column: onPhone(390) } }
    : { ...f, column: onPhone(390) };

export const appBarFixtures = {
  ...WIDE_FIXTURES,
  "release-offered-390": at390(WIDE_FIXTURES["release-offered"]),
  "release-no-production-390": at390(WIDE_FIXTURES["release-no-production"]),
  "release-first-team-390": at390(WIDE_FIXTURES["release-first-team"]),
  "release-team-390": at390(WIDE_FIXTURES["release-team"]),
  "release-ask-390": at390(WIDE_FIXTURES["release-ask"]),
  "release-asked-390": at390(WIDE_FIXTURES["release-asked"]),
  "release-ask-declined-390": at390(WIDE_FIXTURES["release-ask-declined"]),
  "release-ask-five-390": at390(WIDE_FIXTURES["release-ask-five"]),
  "release-ask-twenty-390": at390(WIDE_FIXTURES["release-ask-twenty"]),
  "release-asked-more-390": at390(WIDE_FIXTURES["release-asked-more"]),
  "release-first-live-390": at390(WIDE_FIXTURES["release-first-live"]),
  "release-fresh-390": at390(WIDE_FIXTURES["release-fresh"]),
  "release-nothing-390": at390(WIDE_FIXTURES["release-nothing"]),
  "release-live-390": at390(WIDE_FIXTURES["release-live"]),
  "release-first-going-390": at390(WIDE_FIXTURES["release-first-going"]),
  "p66-releasing-390": at390(WIDE_FIXTURES["p66-releasing"]),
  "p98-failed-390": at390(WIDE_FIXTURES["p98-failed"]),
  "release-many-390": at390(WIDE_FIXTURES["release-many"]),
  "release-many-team-390": at390(WIDE_FIXTURES["release-many-team"]),
  "release-first-many-390": at390(WIDE_FIXTURES["release-first-many"]),
  "release-not-yours-390": at390(WIDE_FIXTURES["release-not-yours"]),
  "release-first-setup-390": at390(WIDE_FIXTURES["release-first-setup"]),
  "release-unknown-390": at390(WIDE_FIXTURES["release-unknown"]),
};
