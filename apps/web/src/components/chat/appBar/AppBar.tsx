/**
 * The app bar: one pill over a project's surface. The Mate, its crews' cluster and its two stops |
 * Board with the tasks nobody has taken | the project with the version production runs, and
 * Release while merged changes wait (`pillParts`). In a conversation the side panel press stands
 * beside it as its own round button on the pill's ground. The part the person stands on unfolds
 * what it holds (the Mate's stops its work, its face and name its settings); every other part goes
 * where it names. As its column narrows it gives up room in one order (`pillFold`), and what it
 * drops stays in the parts' tooltips.
 *
 * It draws `mateBar`'s and `pillParts`' answers and decides nothing; its popovers' contents come in
 * as slots.
 */
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { MATE_BAR_WORDS, type MateBar } from "@t3tools/client-runtime/zerops/mateBar";
import {
  PILL_FOLDS,
  pillFold,
  type PillFold,
  type PillFoldId,
  type PillParts,
} from "@t3tools/client-runtime/zerops/pillFold";
import {
  pillParts,
  type PillHere,
  type PillLevelPart,
  type PillSlot,
  type PillSlotId,
} from "@t3tools/client-runtime/zerops/pillParts";
import {
  ChevronDownIcon,
  GripIcon,
  RocketIcon,
  SquareKanbanIcon,
  TriangleAlertIcon,
} from "lucide-react";
import {
  Fragment,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Menu, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Meter } from "~/components/ui/meter";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Sheet, SheetPopup, SheetTrigger } from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { StopGlyph } from "~/components/ui/stops";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { FaceCluster, MateFace, type MateFaceProps } from "~/components/zerops/primitives";
import { ProjectMark, type ClusterFace } from "~/components/zerops/SidebarProjectCluster";
import type { MateFaceCue } from "~/zerops/mateMoments.logic";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

/** A face as the bar wears it. */
export interface BarFace {
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly state: MateMarkState;
  /** The moments it greets, first the one that wins (`mateFace`'s and the header's own). */
  readonly cues?: ReadonlyArray<MateFaceCue> | undefined;
  /** Its state is read: only then does it greet a change. */
  readonly known?: boolean | undefined;
  readonly restarting?: boolean | undefined;
}

/** Which of the bar's popups stands open on its first frame: the design harness opens one. */
export type AppBarOpen = "mate" | "crew" | "panel" | "panel-tip";

export interface AppBarViewProps {
  readonly bar: MateBar;
  /** The current Mate; without one its part is absent and the others keep their places. */
  readonly mate: BarFace | null;
  /** The level the person stands on: its part unfolds (the Board and the project lit); every other part goes. */
  readonly here: PillHere;
  /**
   * In a crewmate's conversation, the crewmate: its chip stands in the cluster's place and opens
   * the crews' popover, and the Mate's face and name go to its own conversation (`onMate`).
   */
  readonly crewmate?: (BarFace & { readonly said: string }) | null | undefined;
  /**
   * The project: its name, and its Mates' faces as the menu's project row wears them (`more`: how
   * many past the three it shows), its mark where its version gives way.
   */
  readonly project: {
    readonly name: string;
    readonly faces: ReadonlyArray<ClusterFace>;
    readonly more: number;
  } | null;
  /** Whether the side panel stands open: its press looks pressed. */
  readonly panelOpen: boolean;
  /** The side panel press's key, as this platform writes it. */
  readonly panelShortcut?: string | null | undefined;
  /** The Mate's popover, opened from its stops: its work by stop. */
  readonly matePopover: ReactNode;
  /**
   * Where the person stands on the Mate, its face and name open its settings; `null` where its
   * project's Mates do not list it: they stand as no press.
   */
  readonly onSettings?: (() => void) | null | undefined;
  /**
   * The crews' popover: each of the Mate's crews and what it does; in a crewmate's conversation,
   * with that crewmate marked and its own presses.
   */
  readonly crewPopover: ReactNode;
  /** The side panel menu's items; `null` where the person is offered none: the press stands dimmed. */
  readonly panelMenu: ReactNode | null;
  /** The same pages on a phone, as a sheet's rows; `close` shuts the sheet as one opens. */
  readonly panelSheet?: ((close: () => void) => ReactNode) | undefined;
  /** Goes to the Board. */
  readonly onBoard: () => void;
  /** Goes to the project's page. */
  readonly onProject?: (() => void) | undefined;
  readonly onRelease?: ((from: HTMLElement) => void) | undefined;
  /** Goes to the Mate's own conversation. */
  readonly onMate?: (() => void) | undefined;
  readonly open?: AppBarOpen | undefined;
  /**
   * Holds the Mate's own face where a conversation's opening hands its face over
   * (`ConversationOpeningAvatar`); without it, the face stands as it is.
   */
  readonly mateFaceSlot?: ((face: ReactElement<MateFaceProps>) => ReactNode) | undefined;
}

/** The pill's surface, and the side panel button's beside it: a card's, a hairline edge, lifted. */
const PILL_GROUND =
  "pointer-events-auto relative h-12 flex-none items-center rounded-full bg-card p-1 text-foreground shadow-composer inset-ring-1 inset-ring-foreground/12 [-webkit-app-region:no-drag]";

/**
 * The pill's own ground. Its padding is the one gap at both ends, at every fold: the Mate's (or the
 * Board's) 40 px ground sits in it concentric with its round ends. Its last part, the project or
 * Release, keeps its own end the same whatever it holds, as far from the end as from the top and
 * bottom.
 */
const PILL = `group/pill inline-flex gap-0.5 ${PILL_GROUND}`;

/** The side panel's own button beside the pill: the pill's height and ground, its press a part's 40 px. */
const PANEL_BUTTON = `inline-flex size-12 justify-center ${PILL_GROUND}`;

/** A popup takes focus into itself only when a key opened it: a press opens it calm. */
const keyboardOpens = (openType: string) => openType === "keyboard";

/** A part's press around its look: the kit's bare Button, round. */
const PRESS = "group/part flex flex-none";

/** A part's box: one height, one centre line. */
const PART_BOX =
  "inline-flex h-10 flex-none items-center gap-2 rounded-full px-3.5 text-body font-medium whitespace-nowrap group-data-tight/pill:gap-1.5 group-data-tight/pill:px-2.5";

/** A part's look: its box on the item's hover ground, under the pointer and while it is open. */
const PART = `${PART_BOX} transition-colors duration-150 ease-out-strong pointer-fine:group-hover/part:bg-item-hover group-data-popup-open/part:bg-item-hover`;

/** A held-out part's tuck inside a part's box: its gap, as each fold draws it (`PART_BOX`). */
const TUCK_PART_GAP = "-ms-2 group-data-tight/pill:-ms-1.5";

/** A slot that gives way at a fold (`PillSlot.goes`): gone from that fold on. */
const GOES: Readonly<Record<PillFoldId, string>> = {
  "stop-names": "group-data-fold-stop-names/pill:hidden",
  "project-name": "group-data-fold-project-name/pill:hidden",
  "board-word": "group-data-fold-board-word/pill:hidden",
  crew: "group-data-fold-crew/pill:hidden",
  "release-word": "group-data-fold-release-word/pill:hidden",
  "mate-name": "group-data-fold-mate-name/pill:hidden",
  version: "group-data-fold-version/pill:hidden",
  "cluster-small": "group-data-fold-cluster-small/pill:hidden",
  rules: "group-data-fold-rules/pill:hidden",
  queued: "group-data-fold-queued/pill:hidden",
};

/** A slot that comes at a fold (`PillSlot.comes`): it stands from that fold on. */
const COMES: Readonly<Record<PillFoldId, string>> = {
  "stop-names": "hidden group-data-fold-stop-names/pill:block",
  "project-name": "hidden group-data-fold-project-name/pill:block",
  "board-word": "hidden group-data-fold-board-word/pill:block",
  crew: "hidden group-data-fold-crew/pill:block",
  "release-word": "hidden group-data-fold-release-word/pill:block",
  "mate-name": "hidden group-data-fold-mate-name/pill:block",
  version: "hidden group-data-fold-version/pill:block",
  "cluster-small": "hidden group-data-fold-cluster-small/pill:block",
  rules: "hidden group-data-fold-rules/pill:block",
  queued: "hidden group-data-fold-queued/pill:block",
};

/** Where a slot stands across the folds, as `pillParts` answers it. */
const folds = (slot: PillSlot) =>
  cn(slot.goes === null ? null : GOES[slot.goes], slot.comes === null ? null : COMES[slot.comes]);

/** A part's slot of the kind it was made for, where it stands. */
const slotOf = (slots: ReadonlyArray<PillSlot>, id: PillSlotId) =>
  slots.find((slot) => slot.id === id);

/** The part the person stands on: on the item's hover ground at rest. */
const HERE = "bg-item-hover";

/**
 * The Mate's part: its face and name, its crews' cluster and its stops, each its own press on its
 * own hover ground; nothing lights the part whole.
 */
const MATE_GROUND = "relative inline-flex h-10 flex-none items-center rounded-full";

/** The cluster's change to a crewmate's chip and back: 220 ms, only fading with reduced motion. */
const CHIP_GLIDE = "duration-220 motion-reduce:transition-opacity";

/** The stops' box after the Mate's crews. */
const STOPS_BOX =
  "ps-2.5 pe-3.5 group-data-tight/pill:ps-1.5 group-data-tight/pill:pe-2.5 group-data-tight/pill:group-data-fold-version/pill:pe-1.5";

/** Between the pill's parts: a hairline, until the pill has no room for it (`pillFold`'s rules). */
function PartRule() {
  return (
    <Separator
      aria-hidden="true"
      className="mx-1 h-5 group-data-tight/pill:mx-px group-data-fold-rules/pill:hidden"
      orientation="vertical"
    />
  );
}

/** A part's sentence: the kit's tooltip, under the pill. */
function Said({
  said,
  shortcut,
  shown = false,
  children,
}: {
  readonly said: string;
  readonly shortcut?: string | null | undefined;
  /** Shown on its first frame, as the design harness shows it hovered. */
  readonly shown?: boolean;
  readonly children: ReactElement;
}) {
  return (
    <Tooltip defaultOpen={shown}>
      <TooltipTrigger render={children} />
      <TooltipPopup shortcut={shortcut ?? undefined} side="bottom">
        {said}
      </TooltipPopup>
    </Tooltip>
  );
}

/** Lets the pill go part by part on its root, as `pillFold` answers. */
function applyFold(pill: HTMLElement, fold: PillFold) {
  PILL_FOLDS.forEach((id, index) => {
    pill.toggleAttribute(`data-fold-${id}`, index < fold.folds);
  });
  pill.toggleAttribute("data-tight", fold.tight);
}

/**
 * Measures the pill at each fold, at its own spacing and drawn closer, then folds it as far as its
 * column needs. The column's room is what the side panel button beside it, and the gap before it,
 * leave. The measuring runs on the pill itself before paint, again whenever the column or the
 * pill's own content changes size; a pass ends on the answer it started from, so it never feeds
 * itself.
 */
function usePillFold(
  wrap: RefObject<HTMLElement | null>,
  pill: RefObject<HTMLElement | null>,
  beside: RefObject<HTMLElement | null>,
): void {
  useLayoutEffect(() => {
    const column = wrap.current;
    const root = pill.current;
    if (column === null || root === null) return;
    const measure = () => {
      const widthsAt = (tight: boolean) =>
        Array.from({ length: PILL_FOLDS.length + 1 }, (_, folds) => {
          applyFold(root, { folds, tight });
          return root.getBoundingClientRect().width;
        });
      const parts: PillParts = { loose: widthsAt(false), tight: widthsAt(true) };
      const edge = getComputedStyle(column);
      const aside = beside.current;
      const room =
        column.clientWidth -
        parseFloat(edge.paddingInlineStart) -
        parseFloat(edge.paddingInlineEnd) -
        (aside === null ? 0 : aside.getBoundingClientRect().width + parseFloat(edge.columnGap));
      applyFold(root, pillFold(room, parts));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    observer.observe(root);
    return () => observer.disconnect();
  }, [beside, pill, wrap]);
}

/**
 * Holds a part out of the pill while it has nothing to say, then opens its room in place: the pill
 * widens around it in one glide and its centre moves with it, rather than stepping. A part there
 * on the pill's first frame stands at once. `tuck` takes back, while it is held out, the gap its row
 * leaves before it, at each fold the gap that fold draws (a fixed tuck ate into the part's end
 * padding once the pill drew closer, and the project's name ended cut where no ⌄ followed it).
 * Held out, its margin follows a fold at once, so measuring a fold reads the width it will draw;
 * only standing up glides it. With reduced motion it stands or goes at once.
 */
function Reveal({
  shown,
  tuck,
  className,
  children,
}: {
  readonly shown: boolean;
  readonly tuck?: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <span
      aria-hidden={shown ? undefined : true}
      className={cn(
        "grid flex-none duration-200 ease-out-strong motion-reduce:transition-none",
        shown
          ? "grid-cols-[1fr] opacity-100 transition-[grid-template-columns,opacity,margin]"
          : cn("grid-cols-[0fr] opacity-0 transition-[grid-template-columns,opacity]", tuck),
        className,
      )}
      inert={!shown}
    >
      {/* Clipped while it opens, short of a focus ring around what it holds. */}
      <span className="flex min-w-0 items-center overflow-clip [overflow-clip-margin:4px]">
        {children}
      </span>
    </span>
  );
}

/**
 * A stop as the pill draws it: its glyph, its name, its count; empty, or before its count is read
 * (`null`), it rests muted and bare. Where a row of it waits on the reader, its glyph wears their
 * mark (`StopGlyph`'s `waits`) and its count stays neutral.
 */
function Stop({
  stop,
  name,
  figure,
  waits,
  queued,
  queuedSaid,
}: {
  readonly stop: 1 | 2;
  readonly name: PillSlot;
  /** Its count, where it counts something. */
  readonly figure: PillSlot | undefined;
  /** A row of it waits on the reader: HQ asks them (`MateBarRow.waits`). */
  readonly waits: boolean;
  /** The taken tasks waiting their turn, beside In progress. */
  readonly queued?: PillSlot | undefined;
  /** What the taken tasks' "+N" says to a reader who cannot see it. */
  readonly queuedSaid?: string | undefined;
}) {
  const shown = figure === undefined ? 0 : 1;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-line whitespace-nowrap [--mark-ground:var(--color-card)] group-data-tight/pill:gap-1.25",
        waits || shown > 0 ? "font-medium text-foreground" : "text-muted-foreground",
      )}
    >
      <StopGlyph
        label={name.words}
        stop={stop}
        tone={waits || shown > 0 ? "own" : "muted"}
        waits={waits}
      />
      {/* The glyph says the name, folded or not. */}
      <span aria-hidden="true" className={folds(name)}>
        {name.words}
      </span>
      {/* Its figure's room is held while it counts nothing, so the work that comes fills it in
          place and nothing in the pill moves; a figure's change keeps its width. */}
      <span aria-hidden={figure === undefined ? true : undefined} className="flex">
        <Badge className={figure === undefined ? "invisible" : undefined} count tone="neutral">
          {figure?.words ?? "0"}
        </Badge>
      </span>
      {queued === undefined ? null : (
        <span className={cn("flex", folds(queued))}>
          <Badge aria-label={queuedSaid} count hollow>
            {queued.words}
          </Badge>
        </span>
      )}
    </span>
  );
}

/**
 * A version: one monospace chip, wherever a version stands.
 */
export function VersionChip({ version }: { readonly version: string }) {
  return (
    <Badge className="font-mono" render={<span translate="no" />}>
      {version}
    </Badge>
  );
}

export function AppBarView({
  bar,
  mate,
  here,
  crewmate = null,
  project,
  panelOpen,
  panelShortcut,
  matePopover,
  onSettings = null,
  crewPopover,
  panelMenu,
  panelSheet,
  onBoard,
  onProject,
  onRelease,
  onMate,
  open,
  mateFaceSlot,
}: AppBarViewProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const panelButton = useRef<HTMLSpanElement>(null);
  const stopsBox = useRef<HTMLSpanElement>(null);
  const [mateOpen, setMateOpen] = useState(open === "mate");
  const phone = useMediaQuery("max-sm");
  const [sheetOpen, setSheetOpen] = useState(open === "panel");
  usePillFold(wrap, pill, panelButton);
  const crews = bar.crew;
  const crewsSaid =
    mate === null || crews === null ? "" : MATE_BAR_WORDS.crewsSaid(mate.name, crews.names);
  const parts = pillParts({
    here,
    mate: mate?.name ?? null,
    project: project?.name ?? null,
    bar,
  });
  const mateSlots = parts.find((part) => part.id === "mate")?.slots ?? [];
  const inProgress = slotOf(mateSlots, "in-progress");
  const inReview = slotOf(mateSlots, "in-review");
  // The stops stand from the first frame (`pillParts`), bare until work fills them.
  const stopsShown = inProgress !== undefined && inReview !== undefined;
  const release = bar.release;
  // The chip: the version production runs; a coming one is the release's words.
  const version = bar.version;

  const stopsFace =
    inProgress === undefined || inReview === undefined ? null : (
      <span className="inline-flex items-center gap-2 group-data-tight/pill:gap-1.5">
        <Stop
          figure={slotOf(mateSlots, "in-progress-count")}
          name={inProgress}
          queued={slotOf(mateSlots, "queued")}
          queuedSaid={MATE_BAR_WORDS.queuedSaid(bar.queued)}
          stop={1}
          waits={bar.inProgress?.some((row) => row.waits) === true}
        />
        <span
          aria-hidden="true"
          className="h-px w-3.5 flex-none bg-foreground/18 group-data-fold-mate-name/pill:hidden group-data-tight/pill:w-2"
        />
        <Stop
          figure={slotOf(mateSlots, "in-review-count")}
          name={inReview}
          stop={2}
          waits={bar.inReview?.some((row) => row.waits) === true}
        />
        {bar.unread === undefined ? null : (
          // HQ sent changes this build could not read: the counts beside it are not whole.
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  aria-label={bar.unread}
                  className="inline-flex text-status-attention-text"
                  role="img"
                />
              }
            >
              <TriangleAlertIcon aria-hidden="true" className="size-3.5" />
            </TooltipTrigger>
            <TooltipPopup side="bottom">{bar.unread}</TooltipPopup>
          </Tooltip>
        )}
      </span>
    );

  const mateFace = (size: 20 | 24, face: BarFace) => (
    <MateFace
      cues={face.cues}
      greets={face.known !== undefined}
      known={face.known ?? true}
      restarting={face.restarting}
      shape={face.shape}
      size={size}
      state={face.state}
      tint={face.tint}
    />
  );

  // The crewmate's chip stands where the crews' cluster stood, in a crewmate's conversation.
  const own = crewmate === null;
  const mateName = slotOf(mateSlots, "mate-name");
  // A press of its own, round under the pointer; nothing drops from it, so no ⌄ follows the name.
  const mateLook = (current: BarFace, pressed: boolean) => (
    <span
      className={cn(
        pressed ? PART : PART_BOX,
        "gap-2.5 ps-2 pe-2.5 group-data-tight/pill:ps-1.5 group-data-tight/pill:pe-2 group-data-tight/pill:group-data-fold-version/pill:ps-1 group-data-tight/pill:group-data-fold-version/pill:pe-1.5",
      )}
    >
      {own && mateFaceSlot !== undefined
        ? mateFaceSlot(mateFace(24, current))
        : mateFace(24, current)}
      {mateName === undefined ? null : (
        <span className={cn("text-typed font-semibold", folds(mateName))}>{mateName.words}</span>
      )}
    </span>
  );
  const crewsPopup = (align: "center" | "start") => (
    <PopoverPopup
      align={align}
      collisionPadding={8}
      initialFocus={keyboardOpens}
      padding="none"
      sideOffset={8}
    >
      {crewPopover}
    </PopoverPopup>
  );

  // Where the person stands on the Mate, its face and name open its settings and its stops its
  // work; elsewhere, and in a crewmate's conversation, its face and name go to the Mate's own
  // conversation.
  const facePress = (current: BarFace, part: PillLevelPart) =>
    part.press !== "unfold"
      ? { said: MATE_BAR_WORDS.back(current.name), onClick: onMate }
      : onSettings === null
        ? null
        : { said: MATE_BAR_WORDS.openSettings(current.name), onClick: onSettings };
  const matePart = (current: BarFace, part: PillLevelPart, face = facePress(current, part)) => (
    <Popover onOpenChange={setMateOpen} open={part.press === "unfold" && mateOpen}>
      <span className={MATE_GROUND} data-app-bar-mate="">
        {face === null ? (
          mateLook(current, false)
        ) : (
          <Said said={face.said}>
            <Button
              aria-label={face.said}
              className={PRESS}
              onClick={face.onClick}
              shape="round"
              variant="bare"
            >
              {mateLook(current, true)}
            </Button>
          </Said>
        )}
        {/* The crews' cluster, and in a crewmate's conversation its chip in the same place: the
            bar's one change of width, gliding. */}
        <Reveal className={CHIP_GLIDE} shown={own && crews !== null}>
          {crews === null ? null : (
            <Popover defaultOpen={own && open === "crew"}>
              <Said said={crewsSaid}>
                <PopoverTrigger
                  render={
                    <Button
                      aria-label={crewsSaid}
                      className="group/part ms-0.5 me-1 flex flex-none group-data-fold-mate-name/pill:mx-0"
                      shape="round"
                      variant="bare"
                    />
                  }
                >
                  <span className="inline-flex h-10 min-w-10 items-center justify-center gap-0.75 rounded-full px-1 transition-colors group-data-fold-mate-name/pill:min-w-0 group-data-fold-mate-name/pill:px-0 duration-150 ease-out-strong pointer-fine:group-hover/part:bg-item-hover group-data-popup-open/part:bg-item-hover">
                    {/* At 32, or at 20 where the pill has no room (its corner then the dot only). */}
                    <FaceCluster
                      className="group-data-fold-cluster-small/pill:hidden"
                      corner={crews.cluster.corner}
                      faces={crews.cluster.faces}
                      ground="card"
                      size={32}
                    />
                    <FaceCluster
                      className="hidden group-data-fold-cluster-small/pill:block"
                      corner={crews.cluster.corner === "asks" ? "asks" : null}
                      faces={crews.cluster.faces}
                      ground="card"
                      size={20}
                    />
                    {crews.cluster.more === 0 ? null : (
                      <Text
                        className="pe-0.75 group-data-fold-crew/pill:hidden"
                        render={<span />}
                        variant="meta"
                      >
                        {`+${String(crews.cluster.more)}`}
                      </Text>
                    )}
                  </span>
                </PopoverTrigger>
              </Said>
              {crewsPopup("center")}
            </Popover>
          )}
        </Reveal>
        {/* The chip takes back the room the way back's end adds. */}
        <Reveal className={cn(CHIP_GLIDE, !own && "-ms-0.5")} shown={!own}>
          {crewmate === null ? null : (
            <Popover defaultOpen={open === "crew"}>
              <Said said={crewmate.said}>
                <PopoverTrigger
                  render={
                    <Button
                      aria-current="page"
                      aria-label={crewmate.said}
                      className="group/part me-1.5 flex flex-none"
                      shape="round"
                      variant="bare"
                    />
                  }
                >
                  <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-item-picked ps-1.5 pe-2 text-body font-medium text-foreground group-data-fold-mate-name/pill:pe-1.5">
                    {mateFace(20, crewmate)}
                    {/* Its ⌄ goes with its name, as the Mate's and the project's do. */}
                    <span className="group-data-fold-mate-name/pill:hidden">{crewmate.name}</span>
                    <ChevronDownIcon
                      aria-hidden="true"
                      className="size-3.5 text-muted-foreground group-data-fold-mate-name/pill:hidden"
                    />
                  </span>
                </PopoverTrigger>
              </Said>
              {crewsPopup("start")}
            </Popover>
          )}
        </Reveal>
        <Reveal shown={stopsShown}>
          {part.press === "unfold" ? (
            <Said said={MATE_BAR_WORDS.mateSaid(current.name)}>
              <PopoverTrigger
                aria-current={part.here ? "page" : undefined}
                render={<Button className={PRESS} shape="round" variant="bare" />}
              >
                <span className={cn(PART, STOPS_BOX)} ref={stopsBox}>
                  {stopsFace}
                </span>
              </PopoverTrigger>
            </Said>
          ) : (
            <span className={cn(PART_BOX, STOPS_BOX)}>{stopsFace}</span>
          )}
        </Reveal>
      </span>
      {/* The work list hangs under the stops that open it, its rows' starts under their start. */}
      <PopoverPopup
        align="start"
        alignOffset={-8}
        anchor={stopsBox}
        collisionPadding={8}
        data-zerops-surface="app-bar-mate"
        initialFocus={keyboardOpens}
        padding="none"
        sideOffset={10}
      >
        {matePopover}
      </PopoverPopup>
    </Popover>
  );

  const projectPart = (current: NonNullable<AppBarViewProps["project"]>, part: PillLevelPart) => {
    const said = MATE_BAR_WORDS.projectSaid(current.name, version);
    const mark = slotOf(part.slots, "project-mark");
    const name = slotOf(part.slots, "project-name");
    const chip = slotOf(part.slots, "version");
    const face = (
      <span
        className={cn(
          PART,
          // Its ends mirror each other where it ends at its name or its mark; while its version's
          // chip ends it, the chip's own round end stands nearer the part's.
          "gap-2 ps-3.5 group-data-tight/pill:ps-2 group-data-tight/pill:group-data-fold-version/pill:ps-1.5",
          chip === undefined
            ? "pe-3.5 group-data-tight/pill:pe-2 group-data-tight/pill:group-data-fold-version/pill:pe-1.5"
            : "pe-2.5 group-data-tight/pill:pe-1.5 group-data-fold-version/pill:pe-3.5 group-data-tight/pill:group-data-fold-version/pill:pe-1.5",
          // While its name stands, a short one still draws a capsule; its mark alone stands in a
          // circle as tall as the part, round with the pill's own end.
          "min-w-12 justify-center group-data-fold-project-name/pill:min-w-10",
          part.here && HERE,
        )}
      >
        {/* The project's mark in its name's place: it stands for the name. */}
        {mark === undefined ? null : (
          <ProjectMark
            className={folds(mark)}
            faces={current.faces}
            more={current.more}
            name={mark.words}
            size={16}
          />
        )}
        {name === undefined ? null : <span className={folds(name)}>{name.words}</span>}
        <Reveal
          className={cn(chip !== undefined && folds(chip))}
          shown={chip !== undefined}
          tuck={TUCK_PART_GAP}
        >
          {chip === undefined ? null : <VersionChip version={chip.words} />}
        </Reveal>
      </span>
    );
    return (
      <Said said={said}>
        <Button
          aria-current={part.here ? "page" : undefined}
          aria-label={said}
          className={PRESS}
          onClick={part.press === "go" ? onProject : undefined}
          shape="round"
          variant="bare"
        >
          {face}
        </Button>
      </Said>
    );
  };
  const boardPart = (part: PillLevelPart) => {
    const word = slotOf(part.slots, "board-word");
    const count = slotOf(part.slots, "board-count");
    return (
      <Said said={MATE_BAR_WORDS.boardSaid(bar.board ?? 0)}>
        <Button
          aria-current={part.here ? "page" : undefined}
          className={PRESS}
          onClick={part.press === "go" ? onBoard : undefined}
          shape="round"
          variant="bare"
        >
          <span
            className={cn(
              PART,
              "group-data-tight/pill:group-data-fold-version/pill:ps-2 group-data-tight/pill:group-data-fold-version/pill:pe-1.5",
              part.here && HERE,
            )}
          >
            <SquareKanbanIcon aria-hidden="true" className="size-4 text-muted-foreground" />
            {word === undefined ? null : <span className={folds(word)}>{word.words}</span>}
            <Reveal shown={count !== undefined} tuck={TUCK_PART_GAP}>
              {count === undefined ? null : <Badge count>{count.words}</Badge>}
            </Reveal>
          </span>
        </Button>
      </Said>
    );
  };
  // The side panel's press: a menu under it, or on a phone a sheet of finger-sized rows. Its own
  // button beside the pill holds it as the pill holds a part: a 40 px ground in the pill's end gap.
  // Off a conversation it still stands, dimmed and opening nothing, so switching views never
  // moves the pill.
  const panelPress = (
    <Button
      aria-label={MATE_BAR_WORDS.sidePanel}
      aria-pressed={panelOpen}
      // The kit draws a pressed press from `data-pressed`: while its panel is open it stands pressed.
      data-pressed={panelOpen ? "" : undefined}
      className="size-10"
      shape="round"
      size="icon-md"
      variant="ghost-muted"
    />
  );
  const panelPart =
    panelMenu === null ? (
      <Said said={MATE_BAR_WORDS.sidePanelOff}>
        <Button
          aria-disabled="true"
          aria-label={MATE_BAR_WORDS.sidePanelOff}
          className="size-10"
          shape="round"
          size="icon-md"
          variant="ghost-muted"
        >
          <GripIcon aria-hidden="true" />
        </Button>
      </Said>
    ) : phone && panelSheet !== undefined ? (
      <Sheet onOpenChange={setSheetOpen} open={sheetOpen}>
        <SheetTrigger render={panelPress}>
          <GripIcon aria-hidden="true" />
        </SheetTrigger>
        <SheetPopup
          aria-label={MATE_BAR_WORDS.sidePanel}
          grab
          initialFocus={keyboardOpens}
          showCloseButton={false}
          side="bottom"
        >
          {panelSheet(() => setSheetOpen(false))}
        </SheetPopup>
      </Sheet>
    ) : (
      <Menu defaultOpen={open === "panel"}>
        <Said said={MATE_BAR_WORDS.sidePanel} shortcut={panelShortcut} shown={open === "panel-tip"}>
          <MenuTrigger render={panelPress}>
            <GripIcon aria-hidden="true" />
          </MenuTrigger>
        </Said>
        <MenuPopup align="end" sideOffset={12}>
          {panelMenu}
        </MenuPopup>
      </Menu>
    );

  // Each part as `pillParts` orders it, a hairline before every part but the first; Release
  // follows the project's version without one.
  const partOf = (part: (typeof parts)[number]): ReactNode => {
    switch (part.id) {
      case "mate":
        return mate === null ? null : matePart(mate, part);
      case "board":
        return boardPart(part);
      case "project":
        return project === null ? null : projectPart(project, part);
      case "release":
        return (
          <Reveal shown={release.pill !== null} tuck="-ms-0.5">
            <ReleasePart
              chipShown={project !== null && version !== null}
              onRelease={onRelease}
              release={release}
              slots={part.slots}
            />
          </Reveal>
        );
    }
  };

  return (
    <div
      className="pointer-events-none flex min-w-0 flex-1 items-center justify-center gap-1 px-2"
      data-app-bar-column=""
      ref={wrap}
    >
      <div
        aria-label={
          mate === null
            ? (project?.name ?? MATE_BAR_WORDS.board)
            : MATE_BAR_WORDS.mateSaid(mate.name)
        }
        className={PILL}
        data-app-bar=""
        ref={pill}
        role="toolbar"
      >
        {parts.map((part, index) => (
          <Fragment key={part.id}>
            {index === 0 || part.id === "release" ? null : <PartRule />}
            {partOf(part)}
          </Fragment>
        ))}
      </div>
      <span className={PANEL_BUTTON} data-app-bar-panel="" ref={panelButton}>
        {panelPart}
      </span>
    </div>
  );
}

/**
 * Release's slot: the Merged gate's word for its state (`mergedGateView`), a press where the gate
 * opens the release or its log, its steps while a release runs, a quiet word otherwise.
 */
function ReleasePart({
  release,
  slots,
  chipShown,
  onRelease,
}: {
  readonly release: MateBar["release"];
  readonly slots: ReadonlyArray<PillSlot>;
  /** The project's chip stands and wears the working mark; the slot shows it once the chip folds. */
  readonly chipShown: boolean;
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}) {
  const { pill } = release;
  if (pill === null) return null;
  const said = release.said ?? pill.word;
  const word = slotOf(slots, "release-word");
  if (pill.pulse) {
    const steps = slotOf(slots, "release-steps");
    return (
      <Said said={said}>
        <Text
          aria-label={said}
          className="inline-flex h-8 flex-none items-center gap-1.5 ps-1.5 pe-3 group-data-tight/pill:ps-1 group-data-tight/pill:pe-2.5 group-data-tight/pill:group-data-fold-version/pill:ps-0.5 group-data-tight/pill:group-data-fold-version/pill:pe-1.5"
          render={<span role="img" />}
          variant="label"
        >
          <span className={chipShown ? "hidden group-data-fold-version/pill:flex" : "flex"}>
            <Spinner size="sm" tone="busy" />
          </span>
          {word === undefined ? null : <span className={folds(word)}>{word.words}</span>}
          {release.progress === null || steps === undefined ? null : (
            <>
              <span className="flex w-10 group-data-fold-release-word/pill:hidden">
                <Meter
                  size="sm"
                  tone="primary"
                  value={release.progress.done / release.progress.total}
                />
              </span>
              <span className="tabular-nums">{steps.words}</span>
            </>
          )}
        </Text>
      </Said>
    );
  }
  if (pill.press === null)
    return word === undefined ? null : (
      <Said said={said}>
        <Text
          className="inline-flex h-8 flex-none items-center px-3 whitespace-nowrap group-data-tight/pill:px-2.5"
          variant="meta"
        >
          <span className={folds(word)}>{word.words}</span>
        </Text>
      </Said>
    );
  return (
    <ReleasePress danger={pill.tone === "danger"} onRelease={onRelease} said={said} word={word} />
  );
}

/** Release's press, named by the gate's word; the gate's sentence describes it, as its tooltip says it. */
function ReleasePress({
  danger,
  said,
  word,
  onRelease,
}: {
  readonly danger: boolean;
  readonly said: string;
  readonly word: PillSlot | undefined;
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}) {
  const saidId = useId();
  return (
    <Said said={said}>
      <Button
        aria-describedby={saidId}
        // Its 32 px capsule keeps 4 px around it at every fold, so where it ends the pill it stands
        // as far from the pill's end as from its top and bottom.
        className={cn(PRESS, "ms-0.5 me-1 group-data-tight/pill:ms-0")}
        onClick={(event) => onRelease?.(event.currentTarget)}
        shape="round"
        variant="bare"
      >
        <span
          className={cn(
            "inline-flex h-8 flex-none items-center gap-2 rounded-full px-3.5 text-body font-medium whitespace-nowrap inset-ring-1 transition-colors duration-150 ease-out-strong group-data-tight/pill:gap-1.5 group-data-fold-release-word/pill:px-2.25",
            danger
              ? "bg-status-failed-surface text-status-failed-text inset-ring-status-failed/45"
              : "text-foreground inset-ring-foreground/16 pointer-fine:group-hover/part:bg-item-hover group-data-tight/pill:px-2.5",
          )}
        >
          {danger ? (
            <TriangleAlertIcon
              aria-hidden="true"
              className="hidden size-3.5 group-data-fold-release-word/pill:block"
            />
          ) : (
            <RocketIcon
              aria-hidden="true"
              className="hidden size-3.5 text-muted-foreground group-data-fold-release-word/pill:block"
            />
          )}
          {word === undefined ? null : <span className={folds(word)}>{word.words}</span>}
        </span>
        <span hidden id={saidId}>
          {said}
        </span>
      </Button>
    </Said>
  );
}
