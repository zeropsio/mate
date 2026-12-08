/**
 * The app bar: one pill over a project's surface. The Mate, its crews' cluster and its two stops |
 * Board with the tasks nobody has taken | the project with the version production runs, and
 * Release while merged changes wait (`pillParts`). In a conversation the side panel press stands
 * beside it as its own round button on the pill's ground. The part the person stands on is lit and
 * unfolds what it holds; every other part goes where it names. As its column narrows it gives up
 * room in one order (`pillFold`), and what it drops stays in the parts' tooltips.
 *
 * It draws `mateBar`'s and `pillParts`' answers and decides nothing; its popovers' contents come in
 * as slots.
 */
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { barVersion, MATE_BAR_WORDS, type MateBar } from "@t3tools/client-runtime/zerops/mateBar";
import {
  PILL_FOLDS,
  pillFold,
  type PillFold,
  type PillParts,
} from "@t3tools/client-runtime/zerops/pillFold";
import {
  pillParts,
  type PillHere,
  type PillLevelPart,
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
  /** The level the person stands on: its part is lit and unfolds; every other part goes. */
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
  /** The Mate's popover: its work by stop. */
  readonly matePopover: ReactNode;
  /**
   * The crews' popover: each of the Mate's crews and what it does; in a crewmate's conversation,
   * with that crewmate marked and its own presses.
   */
  readonly crewPopover: ReactNode;
  /** The side panel menu's items; `null` where the person is offered none: no press stands. */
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

/** The part the person stands on: on the item's hover ground at rest. */
const HERE = "bg-item-hover";

/**
 * The Mate's part is two presses around its crew's, and one ground: it lights whole under either
 * press and while its popover is open, never as two capsules side by side.
 */
const MATE_GROUND =
  "relative inline-flex h-10 flex-none items-center rounded-full transition-colors duration-150 ease-out-strong pointer-fine:has-[[data-app-bar-mate-press]:hover]:bg-item-hover";

/** The cluster's change to a crewmate's chip and back: 220 ms, only fading with reduced motion. */
const CHIP_GLIDE = "duration-220 motion-reduce:transition-opacity";

/** The stops' box after the Mate's crews. */
const STOPS_BOX =
  "ps-1 pe-4 group-data-tight/pill:ps-0.5 group-data-tight/pill:pe-2.5 group-data-tight/pill:group-data-fold-version/pill:pe-1.5";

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
  besideShown: boolean,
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
  }, [beside, besideShown, pill, wrap]);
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
 * (`null`), it rests muted and bare.
 */
function Stop({
  stop,
  name,
  count,
  waits,
  queued = 0,
}: {
  readonly stop: 1 | 2;
  readonly name: string;
  readonly count: number | null;
  readonly waits: boolean;
  readonly queued?: number;
}) {
  const shown = count ?? 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-line whitespace-nowrap group-data-tight/pill:gap-1.25",
        waits
          ? "font-medium text-status-attention-text"
          : shown > 0
            ? "font-medium text-foreground"
            : "text-muted-foreground",
      )}
    >
      <StopGlyph
        label={name}
        stop={stop}
        tone={waits ? "attention" : shown > 0 ? "own" : "muted"}
      />
      {/* The glyph says the name, folded or not. */}
      <span aria-hidden="true" className="group-data-fold-stop-names/pill:hidden">
        {name}
      </span>
      {/* Its figure's slot is two figures wide whatever it holds, so a count never moves the pill,
          until the pill has no room for it (`pillFold`'s figure-slots). */}
      <span className="flex min-w-6.5 justify-center group-data-fold-figure-slots/pill:min-w-0 group-data-fold-figure-slots/pill:empty:hidden">
        {shown > 0 ? (
          <Badge count tone={waits ? "warning" : "neutral"}>
            {shown}
          </Badge>
        ) : null}
      </span>
      {queued > 0 ? (
        <Badge
          aria-label={MATE_BAR_WORDS.queuedSaid(queued)}
          className="group-data-fold-queued/pill:hidden"
          count
          hollow
        >
          {`+${String(queued)}`}
        </Badge>
      ) : null}
    </span>
  );
}

/**
 * A version: one monospace chip, wherever a version stands. `coming` is a release's version on its
 * way: the chip wears the working mark before it.
 */
export function VersionChip({
  version,
  coming = false,
}: {
  readonly version: string;
  readonly coming?: boolean;
}) {
  return (
    <Badge className="font-mono" render={<span translate="no" />}>
      {coming ? <Spinner size="xs" tone="busy" /> : null}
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
  const mateSegment = useRef<HTMLSpanElement>(null);
  const [mateOpen, setMateOpen] = useState(open === "mate");
  const phone = useMediaQuery("max-sm");
  const [sheetOpen, setSheetOpen] = useState(open === "panel");
  usePillFold(wrap, pill, panelButton, panelMenu !== null);
  const crews = bar.crew;
  const crewsSaid =
    mate === null || crews === null ? "" : MATE_BAR_WORDS.crewsSaid(mate.name, crews.names);
  const inProgress = bar.inProgress;
  const inReview = bar.inReview;
  // The stops stand once either has something: a Mate with no work carries no names for nothing.
  const stopsShown = (inProgress?.length ?? 0) + (inReview?.length ?? 0) + bar.queued > 0;
  const release = bar.release;
  const boardCount = bar.board ?? 0;
  // The chip: the coming version, busy, while a release runs (`barVersion`).
  const version = barVersion(bar);
  const parts = pillParts({
    here,
    mate: mate !== null,
    project: project !== null,
  });

  const stopsFace = (
    <span className="ms-1 inline-flex items-center gap-2 group-data-tight/pill:ms-0 group-data-tight/pill:gap-1.5">
      <Stop
        count={inProgress?.length ?? null}
        name={WORK_PHASE_WORDS[1]}
        queued={bar.queued}
        stop={1}
        waits={inProgress?.some((row) => row.waits) === true}
      />
      <span
        aria-hidden="true"
        className="h-px w-3.5 flex-none bg-foreground/18 group-data-fold-mate-name/pill:hidden group-data-tight/pill:w-2"
      />
      <Stop
        count={inReview?.length ?? null}
        name={WORK_PHASE_WORDS[2]}
        stop={2}
        waits={inReview?.some((row) => row.waits) === true}
      />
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
  // A press that unfolds the Mate's popover says so with ⌄ after the name.
  const mateLook = (current: BarFace, unfolds: boolean) => (
    <span
      className={cn(
        PART_BOX,
        "gap-2.5 ps-2 group-data-tight/pill:ps-1.5 group-data-tight/pill:group-data-fold-version/pill:ps-1",
        own
          ? "pe-1 group-data-tight/pill:pe-1 group-data-tight/pill:group-data-fold-version/pill:pe-0.5"
          : // Round under the pointer.
            "pe-2.5 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/part:bg-item-hover group-data-tight/pill:pe-2",
      )}
    >
      {own && mateFaceSlot !== undefined
        ? mateFaceSlot(mateFace(24, current))
        : mateFace(24, current)}
      <span
        className={cn(
          "inline-flex items-center gap-1.5 text-typed font-semibold group-data-fold-mate-name/pill:hidden",
          // The part ends at the name where no crew and no stop follow it.
          own && crews === null && !stopsShown && "me-2.5 group-data-tight/pill:me-1.5",
        )}
      >
        {current.name}
        {unfolds ? (
          <ChevronDownIcon aria-hidden="true" className="size-3 text-muted-foreground" />
        ) : null}
      </span>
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

  // Where the person stands on the Mate, its face and name open its work; elsewhere, and in a
  // crewmate's conversation, they go to the Mate's own conversation.
  const matePart = (current: BarFace, part: PillLevelPart) => (
    <Popover onOpenChange={setMateOpen} open={part.press === "unfold" && mateOpen}>
      <span className={cn(MATE_GROUND, part.here && HERE)} data-app-bar-mate="" ref={mateSegment}>
        {part.press === "unfold" ? (
          <Said said={MATE_BAR_WORDS.mateSaid(current.name)}>
            <PopoverTrigger
              aria-current={part.here ? "page" : undefined}
              data-app-bar-mate-press=""
              render={<Button className={PRESS} shape="round" variant="bare" />}
            >
              {mateLook(current, true)}
            </PopoverTrigger>
          </Said>
        ) : (
          <Said said={MATE_BAR_WORDS.back(current.name)}>
            <Button
              aria-label={MATE_BAR_WORDS.back(current.name)}
              className={PRESS}
              data-app-bar-mate-press={own ? "" : undefined}
              onClick={onMate}
              shape="round"
              variant="bare"
            >
              {mateLook(current, false)}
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
            <PopoverTrigger
              data-app-bar-mate-press=""
              render={<Button className={PRESS} shape="round" variant="bare" />}
            >
              <span className={cn(PART_BOX, STOPS_BOX)}>{stopsFace}</span>
            </PopoverTrigger>
          ) : (
            <span className={cn(PART_BOX, STOPS_BOX)}>{stopsFace}</span>
          )}
        </Reveal>
      </span>
      <PopoverPopup
        align="center"
        anchor={mateSegment}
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
    const face = (
      <span
        className={cn(
          PART,
          "gap-2 ps-3.5 pe-2.5 group-data-tight/pill:ps-2 group-data-tight/pill:pe-1.5 group-data-tight/pill:group-data-fold-version/pill:ps-1.5 group-data-tight/pill:group-data-fold-version/pill:pe-1",
          part.here && HERE,
        )}
      >
        {/* The project's mark where its version gives way: it stands for the name. */}
        <ProjectMark
          className="hidden group-data-fold-version/pill:block"
          faces={current.faces}
          more={current.more}
          name={current.name}
          size={16}
        />
        <span className="group-data-fold-project-name/pill:hidden">{current.name}</span>
        <Reveal
          className="group-data-fold-version/pill:hidden"
          shown={version !== null}
          tuck={TUCK_PART_GAP}
        >
          {version === null ? null : <VersionChip coming={version.coming} version={version.tag} />}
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
  const boardPart = (part: PillLevelPart) => (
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
          <span className="group-data-fold-board-word/pill:hidden">{MATE_BAR_WORDS.board}</span>
          <Reveal shown={boardCount > 0} tuck={TUCK_PART_GAP}>
            {boardCount > 0 ? <Badge count>{boardCount}</Badge> : null}
          </Reveal>
        </span>
      </Button>
    </Said>
  );
  // The side panel's press: a menu under it, or on a phone a sheet of finger-sized rows. Its own
  // button beside the pill holds it as the pill holds a part: a 40 px ground in the pill's end gap.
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
    panelMenu === null ? null : phone && panelSheet !== undefined ? (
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
          <Reveal shown={release.kind !== "none"} tuck="-ms-0.5">
            <ReleasePart
              chipShown={project !== null && version !== null}
              onRelease={onRelease}
              release={release}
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
      {panelPart === null ? null : (
        <span className={PANEL_BUTTON} data-app-bar-panel="" ref={panelButton}>
          {panelPart}
        </span>
      )}
    </div>
  );
}

/** Release's slot: an offer while merged changes wait, a meter while one runs, its one failure. */
function ReleasePart({
  release,
  chipShown,
  onRelease,
}: {
  readonly release: MateBar["release"];
  /** The project's chip stands and wears the working mark; the slot shows it once the chip folds. */
  readonly chipShown: boolean;
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}) {
  if (release.kind === "none") return null;
  if (release.kind === "releasing") {
    const said = MATE_BAR_WORDS.releasingSaid(release.tag, release.progress);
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
          {release.progress === null ? null : (
            <>
              <span className="flex w-10 group-data-fold-release-word/pill:hidden">
                <Meter
                  size="sm"
                  tone="primary"
                  value={release.progress.done / release.progress.total}
                />
              </span>
              <span className="tabular-nums">{`${String(release.progress.done)}/${String(release.progress.total)}`}</span>
            </>
          )}
        </Text>
      </Said>
    );
  }
  return <ReleasePress release={release} onRelease={onRelease} />;
}

/** Release's press, named by what it shows; its sentence describes it, as its tooltip says it. */
function ReleasePress({
  release,
  onRelease,
}: {
  readonly release: Exclude<MateBar["release"], { kind: "none" | "releasing" }>;
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}) {
  const saidId = useId();
  const failed = release.kind === "failed";
  const said = failed
    ? MATE_BAR_WORDS.releaseFailedSaid(release.tag)
    : MATE_BAR_WORDS.releaseSaid(release.tag, release.count);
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
            "inline-flex h-8 flex-none items-center gap-2 rounded-full text-body font-medium whitespace-nowrap inset-ring-1 transition-colors duration-150 ease-out-strong group-data-tight/pill:gap-1.5",
            failed
              ? "bg-status-failed-surface px-3.5 text-status-failed-text inset-ring-status-failed/45 group-data-fold-release-word/pill:px-2.25"
              : "ps-3.5 pe-2 text-foreground inset-ring-foreground/16 pointer-fine:group-hover/part:bg-item-hover group-data-tight/pill:ps-2.5 group-data-tight/pill:group-data-fold-version/pill:px-1.75",
          )}
        >
          {failed ? (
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
          <span className="group-data-fold-release-word/pill:hidden">
            {failed ? MATE_BAR_WORDS.releaseFailed : MATE_BAR_WORDS.release}
          </span>
          {failed ? null : <Badge count>{release.count}</Badge>}
        </span>
        <span hidden id={saidId}>
          {said}
        </span>
      </Button>
    </Said>
  );
}
