import type {
  MateBar,
  MateBarCrew,
  MateBarRow,
  MateBarSeat,
} from "@t3tools/client-runtime/zerops/mateBar";
import type { AppBarViewProps, BarFace } from "~/components/chat/appBar/AppBar";
import {
  CrewPopover,
  MatePopover,
  type MatePopoverGroup,
} from "~/components/chat/appBar/AppBarPopovers";
import type { ReactNode } from "react";

import { SurfaceMenuItems, SurfaceSheetRows, surfaceActions } from "~/components/RightPanelTabs";
import { MateTaskBarView } from "~/components/zerops/MateTaskCard";
import { MenuItem, MenuPopup } from "~/components/ui/menu";

/** Lark, the Mate of a made-up plant shop, and its Feature crew building gift wrapping. */
const nothing = () => undefined;

const LARK: BarFace = { name: "Lark", tint: "violet", state: "idle" };
const PAX: BarFace = { name: "Pax", tint: "coral", state: "needs" };
const SHOP = {
  name: "Plant shop",
  faces: [
    {
      projectId: "p-lark",
      name: "Lark",
      tint: "violet",
      shape: "squircle",
      state: "idle",
      known: true,
      badge: null,
    },
    {
      projectId: "p-moss",
      name: "Moss",
      tint: "rose",
      shape: "clover",
      state: "idle",
      known: true,
      badge: null,
    },
    {
      projectId: "p-wren",
      name: "Wren",
      tint: "sky",
      shape: "gem",
      state: "idle",
      known: true,
      badge: null,
    },
  ],
  more: 0,
} as const satisfies AppBarViewProps["project"];

const seat = (
  handle: string,
  tint: MateBarSeat["tint"],
  rest: Partial<MateBarSeat> = {},
): MateBarSeat => ({
  handle,
  name: handle[0]?.toUpperCase() + handle.slice(1),
  tint,
  lead: false,
  working: false,
  asks: false,
  chat: null,
  ...rest,
});

const GIFT_WRAP = "Offer gift wrapping at checkout";

/** Lark's three crews: Feature crew building gift wrapping, Fix crew free, Docs crew waiting. */
const FEATURE_AT_WORK: MateBarCrew = {
  id: "crew",
  name: "Feature crew",
  doing: {
    kind: "at-work",
    task: { id: "task-gift", title: GIFT_WRAP },
    meter: { done: 0, total: 4 },
  },
  seats: [
    seat("nell", "olive", { lead: true }),
    seat("theo", "sky", { working: true }),
    seat("pax", "coral", { asks: true }),
    seat("edda", "amber", { working: true }),
  ],
};
const AT_REST = (seats: ReadonlyArray<MateBarSeat>) =>
  seats.map((each) => ({ ...each, working: false, asks: false }));
const FEATURE_FREE: MateBarCrew = {
  ...FEATURE_AT_WORK,
  doing: { kind: "free" },
  seats: AT_REST(FEATURE_AT_WORK.seats),
};
const FIX_CREW: MateBarCrew = {
  id: "crew2",
  name: "Fix crew",
  doing: { kind: "free" },
  seats: [seat("ivy", "rose", { lead: true }), seat("theo", "sky")],
};
const DOCS_CREW: MateBarCrew = {
  id: "crew3",
  name: "Docs crew",
  doing: { kind: "up-next", title: "Write a care guide for each plant" },
  seats: [seat("rue", "sand", { lead: true }), seat("edda", "amber")],
};

/** Crews on the pill as `mateBar` stands them: each crewmate once, the crew at work's first. */
const crewsOf = (crews: ReadonlyArray<MateBarCrew>, keep: string): MateBar["crew"] => {
  const seats = new Map<string, MateBarSeat>();
  for (const each of crews.flatMap((crew) => crew.seats))
    if (!seats.has(each.handle)) seats.set(each.handle, each);
  return { crews, seats: [...seats.values()], keep };
};
const THREE_CREWS = crewsOf([FEATURE_AT_WORK, FIX_CREW, DOCS_CREW], "pax");

const GIFT_ROW: MateBarRow = {
  key: "task:task-gift",
  title: GIFT_WRAP,
  note: null,
  stop: 1,
  waits: true,
  word: "Needs you",
  crew: { name: "Feature crew", seats: FEATURE_AT_WORK.seats, meter: { done: 0, total: 4 } },
  open: { kind: "crew-run" },
};
const draftRow = (
  number: number,
  title: string,
  stop: 1 | 2,
  word: string,
  crew: MateBarRow["crew"] = null,
): MateBarRow => ({
  key: `plant-shop#${String(number)}`,
  title,
  note: null,
  stop,
  waits: true,
  word,
  crew,
  open: { kind: "change", repo: "plant-shop", number },
});
const SORT_ROW = draftRow(11, "Sort the plant list by price", 1, "Accept");
const TIPS_ROW = draftRow(9, "Show care tips on each plant", 2, "Merge");

/** P1: nothing at work, nothing to release, no crew. */
const QUIET_BAR: MateBar = {
  board: 2,
  inProgress: [],
  inReview: [],
  queued: 0,
  crew: null,
  version: "v0.4.1",
  release: { kind: "none" },
};

/** The pill in P80: a crew at work, two waiting turns, a release to cut. */
const BAR: MateBar = {
  ...QUIET_BAR,
  board: 3,
  inProgress: [GIFT_ROW, SORT_ROW],
  inReview: [TIPS_ROW],
  queued: 2,
  crew: THREE_CREWS,
  release: { kind: "ready", count: 1, tag: "v0.4.2" },
};

/** P72: the crew's task alone, before any Draft and with nothing to release. */
const CALM_BAR: MateBar = {
  ...QUIET_BAR,
  inProgress: [GIFT_ROW],
  crew: crewsOf([FEATURE_AT_WORK], "pax"),
};

/** P83: the crew's task at work with nothing waiting on the person. */
const AT_REST_BAR: MateBar = {
  ...CALM_BAR,
  inProgress: [{ ...GIFT_ROW, waits: false, word: null }],
  crew: crewsOf([{ ...FEATURE_AT_WORK, seats: AT_REST(FEATURE_AT_WORK.seats) }], "nell"),
};

/** P114: work at both stops; the crew's task waits on the person, the Draft in review on nobody. */
const BOTH_STOPS_BAR: MateBar = {
  ...CALM_BAR,
  inReview: [{ ...TIPS_ROW, waits: false, word: null }],
};

/** P3: three crews, none at work: their faces stand at rest. */
const CREWS_FREE_BAR: MateBar = {
  ...QUIET_BAR,
  crew: crewsOf([FEATURE_FREE, FIX_CREW, { ...DOCS_CREW, doing: { kind: "free" } }], "nell"),
};

/** P4: the reads not in yet: the pill stands, its counts wait. */
const READING_BAR: MateBar = { ...QUIET_BAR, board: null, inProgress: null, inReview: null };

/**
 * P1: a started task whose work sits unpublished on the Mate's own branch (one row), and work on a
 * branch no task claims, named in words with its branch quiet.
 */
const LOOSE_BAR: MateBar = {
  ...QUIET_BAR,
  inProgress: [
    {
      key: "task:task-pots",
      title: "Add pot sizes to plant cards",
      note: null,
      stop: 1,
      waits: false,
      word: "Not a Draft yet",
      crew: null,
      open: { kind: "task", taskId: "task-pots" },
    },
    {
      key: "loose:fix-cart-total",
      title: "Work not in a Draft yet",
      note: "fix-cart-total",
      stop: 1,
      waits: false,
      word: "Not a Draft yet",
      crew: null,
      open: { kind: "code" },
    },
  ],
};

/** The Mate's popover rows, as `mateBar` lists them, each led by Lark's face. */
const groupsOf = (bar: MateBar): ReadonlyArray<MatePopoverGroup> => {
  const rowOf = ({ open, ...row }: MateBarRow): MatePopoverGroup["rows"][number] => ({
    ...row,
    face: LARK,
    onSite: open.kind === "change" ? nothing : null,
    onOpen: nothing,
  });
  return [
    { stop: 1, rows: (bar.inProgress ?? []).map(rowOf) },
    { stop: 2, rows: (bar.inReview ?? []).map(rowOf) },
  ];
};

/** Every page a Mate's conversation can open but the Chief's cards and Adobe Express. */
const PAGES = surfaceActions({
  availability: {
    overview: "hidden",
    zerops: "available",
    browser: "available",
    mac: "available",
    git: "available",
    agents: "available",
    crew: "available",
    files: "available",
    file: "available",
    data: "available",
    vault: "available",
    terminal: "available",
    mcp: "available",
    persona: "available",
    express: "hidden",
    change: "available",
    draft: "available",
    task: "available",
  },
  liveAgentCount: 0,
  onAdd: nothing,
  onAddTerminal: nothing,
});

const crewPopoverOf = (bar: MateBar) =>
  bar.crew === null ? null : (
    <CrewPopover
      crews={bar.crew.crews}
      mateName={LARK.name}
      onOpenCrew={nothing}
      onOpenSeat={nothing}
    />
  );

const crewmateMenu = (
  <MenuPopup align="start" sideOffset={12}>
    <MenuItem onClick={nothing}>Open its site</MenuItem>
    <MenuItem onClick={nothing}>Edit Pax</MenuItem>
    <MenuItem onClick={nothing}>Clear its conversation</MenuItem>
  </MenuPopup>
);

export interface AppBarStageProps extends AppBarViewProps {
  /** The conversation column's width, as the person's window leaves it. */
  readonly column: number;
  /** What is pinned in the column under the header: the chapter's capsule. */
  readonly capsule?: ReactNode;
}

const stage = (
  column: number,
  bar: MateBar,
  rest: Partial<AppBarViewProps> = {},
): AppBarStageProps => ({
  column,
  bar,
  mate: LARK,
  project: SHOP,
  panelOpen: false,
  panelShortcut: "⌥⌘B",
  matePopover: <MatePopover groups={groupsOf(bar)} mateName={LARK.name} onStartFresh={nothing} />,
  crewPopover: crewPopoverOf(bar),
  panelMenu: (
    <SurfaceMenuItems
      actions={PAGES}
      open={new Set(rest.panelOpen === true ? (["zerops", "crew"] as const) : [])}
    />
  ),
  onBoard: nothing,
  onProject: nothing,
  onRelease: nothing,
  onBack: nothing,
  ...rest,
});

/** The conversation column at the reference viewport (1786 wide, menu at 435). */
const WIDE = 1351;
/** At 1280 with the menu open. */
const AT_1280 = 845;
/** At 1280 with the Crew tab open beside the chat. */
const WITH_TAB = 485;
const PHONE = 360;

/**
 * Another harness's conversation headed as `ChatHeader` heads a Mate's: the app bar at rest, the
 * Mate's part a path where a crewmate's conversation is open.
 */
export function harnessAppBar({
  mate,
  crewmate = null,
  bar = QUIET_BAR,
  project = null,
  onBack = nothing,
}: {
  readonly mate: BarFace;
  readonly crewmate?: BarFace | null;
  /** What the pill says; at rest by default. */
  readonly bar?: MateBar;
  readonly project?: AppBarViewProps["project"];
  readonly onBack?: () => void;
}): AppBarViewProps {
  return {
    bar,
    mate,
    crewmate,
    project,
    panelOpen: false,
    panelShortcut: "⌥⌘B",
    matePopover: <MatePopover groups={[]} mateName={mate.name} onStartFresh={nothing} />,
    crewPopover: null,
    crewmateMenu:
      crewmate === null ? null : (
        <MenuPopup align="start" sideOffset={12}>
          <MenuItem onClick={nothing}>Edit {crewmate.name}</MenuItem>
        </MenuPopup>
      ),
    panelMenu: <SurfaceMenuItems actions={PAGES} />,
    onBoard: nothing,
    onBack,
  };
}

/** P50–P53: the builders' own pieces of the Parts crew, nobody leading and no run on. */
const POT_SIZE = "Pot size on plant cards";
const PAX_BUILDS = seat("pax", "coral", { working: true });
const THEO_BUILDS = seat("theo", "sky", { working: true });
const partsCrew = (seats: ReadonlyArray<MateBarSeat>) =>
  crewsOf([{ id: "crew", name: "Parts crew", doing: { kind: "free" }, seats }], "pax");
const pieceRow = (id: string, title: string, builder: MateBarSeat): MateBarRow => ({
  key: `piece:${id}`,
  title,
  note: null,
  stop: 1,
  waits: false,
  word: null,
  crew: { name: "Parts crew", seats: [builder], meter: null },
  open: { kind: "piece", taskId: id },
});
/** P51: Pax builds the pot size, asked directly; In progress counts it. */
const PAX_AT_WORK: MateBar = {
  ...QUIET_BAR,
  inProgress: [pieceRow("piece-pot", POT_SIZE, PAX_BUILDS)],
  crew: partsCrew([PAX_BUILDS, seat("theo", "sky")]),
};
/** P52: Pax's piece landed and Lark opened #15 for it, ready for Dana to accept. */
const POT_ROW = draftRow(15, POT_SIZE, 1, "Accept");
const DRAFT_WAITS: MateBar = { ...QUIET_BAR, inProgress: [POT_ROW] };
/**
 * P53: #15, the Draft that carries Pax's piece, waits on Dana while Theo builds the admin's sort:
 * #15's row wears Pax's face.
 */
const TWO_PARTS: MateBar = {
  ...QUIET_BAR,
  inProgress: [
    pieceRow("piece-sort", "Sort orders by date in the admin", THEO_BUILDS),
    { ...POT_ROW, crew: { name: "Parts crew", seats: [seat("pax", "coral")], meter: null } },
  ],
  crew: partsCrew([seat("pax", "coral"), THEO_BUILDS]),
};
const piecesStage = (bar: MateBar) => stage(WIDE, bar, { open: "mate" });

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
const TEA = {
  name: "Tea house",
  faces: [
    {
      projectId: "p-wren",
      name: "Wren",
      tint: "sky",
      shape: "gem",
      state: "idle",
      known: true,
      badge: null,
    },
  ],
  more: 0,
} as const satisfies AppBarViewProps["project"];
const WREN_OPENS: MateBar = {
  board: null,
  inProgress: null,
  inReview: null,
  queued: 0,
  crew: null,
  version: null,
  release: { kind: "none" },
};
const WREN_TASKS: MateBar = { ...WREN_OPENS, board: 1 };
const WREN_HQ: MateBar = {
  ...WREN_TASKS,
  version: "v1.2.0",
  release: { kind: "ready", count: 2, tag: "v1.3.0" },
};
const WREN_WHOLE: MateBar = {
  ...WREN_HQ,
  inProgress: [],
  inReview: [
    {
      key: "tea-house#3",
      title: "List teas by origin",
      note: null,
      stop: 2,
      waits: false,
      word: null,
      crew: null,
      open: { kind: "change", repo: "tea-house", number: 3 },
    },
  ],
  crew: crewsOf(
    [
      {
        id: "crew-copy",
        name: "Copy crew",
        doing: { kind: "free" },
        seats: [seat("ivy", "rose", { lead: true }), seat("rue", "sand")],
      },
    ],
    "ivy",
  ),
};
const wrenStage = (bar: MateBar) => stage(WIDE, bar, { mate: WREN, project: TEA });

export const appBarFixtures = {
  "p110-wren-opens": wrenStage(WREN_OPENS),
  "p111-wren-tasks": wrenStage(WREN_TASKS),
  "p112-wren-hq": wrenStage(WREN_HQ),
  "p113-wren-whole": wrenStage(WREN_WHOLE),
  "p1-calm": stage(WIDE, QUIET_BAR),
  "p80-parts": stage(WIDE, BAR),
  "p72-mate": stage(WIDE, CALM_BAR, { open: "mate" }),
  "p114-both-stops": stage(WIDE, BOTH_STOPS_BAR),
  "p78-mate": stage(WIDE, BAR, { open: "mate" }),
  "p81-panel-menu": stage(WIDE, BAR, { open: "panel" }),
  "p82-panel-tip": stage(WIDE, BAR, { open: "panel-tip" }),
  "p83-panel-open": stage(812, AT_REST_BAR, { open: "panel", panelOpen: true }),
  "p85-crew": stage(WIDE, BAR, { open: "crew" }),
  "p36-capsule": {
    ...stage(WIDE, CALM_BAR),
    capsule: (
      <MateTaskBarView
        crewAsks
        session={{
          status: "waiting",
          taskId: "task-gift",
          stoppable: true,
          workedMs: 52_000,
          spentUsd: null,
          change: null,
          pullRequest: null,
        }}
        task={{
          kind: "conversation",
          putBy: "u-dana",
          mateProjectId: "p-lark",
          conversationId: "c-lark",
          title: GIFT_WRAP,
        }}
      />
    ),
  },
  "p86-path": stage(WIDE, CALM_BAR, { crewmate: PAX, crewmateMenu, open: "crewmate" }),
  "p51-builder-work": piecesStage(PAX_AT_WORK),
  "p53-two-parts": piecesStage(TWO_PARTS),
  "p2-empty": stage(WIDE, QUIET_BAR, { open: "mate" }),
  "p3-crews-free": stage(WIDE, CREWS_FREE_BAR),
  "p3-crews": stage(WIDE, BAR, { open: "crew" }),
  "p3-crews-free-open": stage(WIDE, CREWS_FREE_BAR, { open: "crew" }),
  "p4-reading": stage(WIDE, READING_BAR),
  "p1-loose": stage(WIDE, LOOSE_BAR, { open: "mate" }),
  "p105-390-mate": stage(390, BAR, { open: "mate" }),
  "p106-360-mate": stage(PHONE, BAR, { open: "mate" }),
  "p107-320-mate": stage(320, BAR, { open: "mate" }),
  "p108-360-crews": stage(PHONE, BAR, { open: "crew" }),
  "p109-320-crews": stage(320, BAR, { open: "crew" }),
  "p100-1280": stage(AT_1280, BAR),
  "p101-tab": stage(WITH_TAB, BAR, { panelOpen: true }),
  "p102-360": stage(PHONE, BAR, { panelOpen: true }),
  "p103-360-releasing": stage(PHONE, {
    ...BAR,
    release: { kind: "releasing", tag: "v0.4.2", progress: { done: 2, total: 3 } },
  }),
  "p84-panel-sheet": stage(374, BAR, {
    open: "panel",
    panelSheet: (close) => <SurfaceSheetRows actions={PAGES} onPicked={close} />,
  }),
  "p104-360-failed": stage(PHONE, { ...BAR, release: { kind: "failed", tag: "v0.4.2" } }),
  "p66-releasing": stage(WIDE, {
    ...BAR,
    release: { kind: "releasing", tag: "v0.4.2", progress: { done: 2, total: 3 } },
  }),
  "p98-failed": stage(WIDE, { ...BAR, release: { kind: "failed", tag: "v0.4.2" } }),
};
