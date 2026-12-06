import type { MateBar, MateBarSeat } from "@t3tools/client-runtime/zerops/mateBar";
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
  working: true,
  asks: false,
  ...rest,
});

const SEATS: ReadonlyArray<MateBarSeat> = [
  seat("nell", "olive", { lead: true, working: false }),
  seat("theo", "sky"),
  seat("pax", "coral", { asks: true, working: false }),
  seat("edda", "amber"),
];

const GIFT_WRAP = "Offer gift wrapping at checkout";
const CREW: NonNullable<MateBar["crew"]> = {
  name: "Feature crew",
  task: { id: "task-gift", title: GIFT_WRAP },
  meter: { done: 0, total: 4 },
  seats: SEATS,
  keep: "pax",
};

/** The pill in P80: a crew at work, two waiting turns, a release to cut. */
const BAR: MateBar = {
  board: 3,
  inProgress: { count: 2, waits: true },
  inReview: { count: 1, waits: true },
  queued: 2,
  crew: CREW,
  version: "v0.4.1",
  release: { kind: "ready", count: 1, tag: "v0.4.2" },
};

/** P72: the crew's task alone, before any Draft and with nothing to release. */
const CALM_BAR: MateBar = {
  ...BAR,
  board: 2,
  inProgress: { count: 1, waits: true },
  inReview: { count: 0, waits: false },
  queued: 0,
  release: { kind: "none" },
};

/** P83: the crew's task at work with nothing waiting on the person. */
const AT_REST_BAR: MateBar = { ...CALM_BAR, inProgress: { count: 1, waits: false } };

const crewRow = {
  key: "task-gift",
  title: GIFT_WRAP,
  stop: 1,
  waits: true,
  need: "Answer",
  face: LARK,
  crew: { name: CREW.name, seats: SEATS, meter: CREW.meter },
  onSite: null,
  onOpen: nothing,
} as const;

const FULL_GROUPS: ReadonlyArray<MatePopoverGroup> = [
  {
    stop: 1,
    rows: [
      crewRow,
      {
        key: "draft-11",
        title: "Sort the plant list by price",
        stop: 1,
        waits: true,
        need: "Accept",
        face: LARK,
        crew: null,
        onSite: nothing,
        onOpen: nothing,
      },
    ],
  },
  {
    stop: 2,
    rows: [
      {
        key: "draft-9",
        title: "Show care tips on each plant",
        stop: 2,
        waits: true,
        need: "Merge",
        face: LARK,
        crew: null,
        onSite: nothing,
        onOpen: nothing,
      },
    ],
  },
];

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

const crewPopover = (
  <CrewPopover
    crew={CREW}
    onOpenSeat={nothing}
    onOpenTab={nothing}
    onOpenTask={nothing}
    you={{ name: "Dana Novak" }}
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
  matePopover: (
    <MatePopover
      groups={
        bar === CALM_BAR || bar === AT_REST_BAR ? [{ stop: 1, rows: [crewRow] }] : FULL_GROUPS
      }
      mateName={LARK.name}
      onStartFresh={nothing}
    />
  ),
  crewPopover,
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

/** P1: nothing at work, nothing to release. */
const QUIET_BAR: MateBar = {
  board: 2,
  inProgress: { count: 0, waits: false },
  inReview: { count: 0, waits: false },
  queued: 0,
  crew: null,
  version: "v0.4.1",
  release: { kind: "none" },
};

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
const PARTS_CREW = "Parts crew";
const PAX_BUILDS = seat("pax", "coral");
const THEO_BUILDS = seat("theo", "sky");
/** Pax's piece waits in Lark's open Draft: its face stands, at rest. */
const PAX_WAITS = seat("pax", "coral", { working: false });
/** A free crew whose builders work on their own pieces: their faces stand, with no task of a run. */
const partsCrew = (seats: ReadonlyArray<MateBarSeat>): NonNullable<MateBar["crew"]> => ({
  name: PARTS_CREW,
  task: null,
  meter: null,
  seats,
  keep: seats[0]?.handle ?? "",
});
/** P51: Pax builds the pot size, asked directly; In progress counts it. */
const PAX_AT_WORK: MateBar = {
  ...QUIET_BAR,
  inProgress: { count: 1, waits: false },
  crew: partsCrew([PAX_BUILDS]),
};
/** P52: Pax's piece landed and Lark opened #15 for it, ready for Dana to accept. */
const DRAFT_WAITS: MateBar = { ...QUIET_BAR, inProgress: { count: 1, waits: true } };
/**
 * P53: #15, the Draft that carries Pax's piece, waits on Dana while Theo builds the admin's sort:
 * Pax's face stands after Lark's while its Draft is open, and #15's row wears it.
 */
const TWO_PARTS: MateBar = {
  ...QUIET_BAR,
  inProgress: { count: 2, waits: true },
  crew: partsCrew([PAX_WAITS, THEO_BUILDS]),
};

const pieceRow = (
  key: string,
  title: string,
  builder: MateBarSeat,
): MatePopoverGroup["rows"][number] => ({
  key,
  title,
  stop: 1,
  waits: false,
  need: null,
  face: LARK,
  crew: { name: PARTS_CREW, seats: [builder], meter: null },
  onSite: null,
  onOpen: nothing,
});
const piecesStage = (bar: MateBar, rows: MatePopoverGroup["rows"]) =>
  stage(WIDE, bar, {
    open: "mate",
    matePopover: (
      <MatePopover groups={[{ stop: 1, rows }]} mateName={LARK.name} onStartFresh={nothing} />
    ),
    crewPopover:
      bar.crew === null ? null : (
        <CrewPopover
          crew={bar.crew}
          onOpenSeat={nothing}
          onOpenTab={nothing}
          onOpenTask={nothing}
          you={{ name: "Dana Novak" }}
        />
      ),
  });

/** The pill in Pax's own conversation, P50 and P52: the Mate's part a path, In progress counted. */
export const PARTS_PILLS = {
  asked: { bar: { ...PAX_AT_WORK, crew: null }, project: SHOP },
  draft: { bar: DRAFT_WAITS, project: SHOP },
} as const;

export const appBarFixtures = {
  "p1-calm": stage(WIDE, QUIET_BAR),
  "p80-parts": stage(WIDE, BAR),
  "p72-mate": stage(WIDE, CALM_BAR, { open: "mate" }),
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
  "p51-builder-work": piecesStage(PAX_AT_WORK, [pieceRow("piece-pot", POT_SIZE, PAX_BUILDS)]),
  "p53-two-parts": piecesStage(TWO_PARTS, [
    {
      key: "draft-15",
      title: POT_SIZE,
      stop: 1,
      waits: true,
      need: "Accept",
      face: LARK,
      crew: { name: PARTS_CREW, seats: [PAX_WAITS], meter: null },
      onSite: nothing,
      onOpen: nothing,
    },
    pieceRow("piece-sort", "Sort orders by date in the admin", THEO_BUILDS),
  ]),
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
