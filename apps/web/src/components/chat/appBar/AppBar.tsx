/**
 * The app bar: one pill over a Mate's conversation. Board with the tasks nobody has taken | the
 * Mate, its crews' faces and its two stops | the project with the version production runs, and
 * Release while merged changes wait | the side panel press. Each part is a press that opens what
 * it names. As its column narrows it gives up room in one order (`pillFold`), and what it drops
 * stays in the parts' tooltips.
 *
 * It draws `mateBar`'s answer and decides nothing; its popovers' contents come in as slots.
 */
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  barVersion,
  MATE_BAR_WORDS,
  type MateBar,
  type MateBarSeat,
} from "@t3tools/client-runtime/zerops/mateBar";
import {
  PILL_FOLDS,
  pillFold,
  type PillFold,
  type PillParts,
} from "@t3tools/client-runtime/zerops/pillFold";
import {
  ChevronDownIcon,
  GripIcon,
  RocketIcon,
  SquareKanbanIcon,
  TriangleAlertIcon,
} from "lucide-react";
import {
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
import { MateFace, type MateFaceProps } from "~/components/zerops/primitives";
import { ProjectCluster, type ClusterFace } from "~/components/zerops/SidebarProjectCluster";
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
export type AppBarOpen = "mate" | "crew" | "crewmate" | "panel" | "panel-tip";

export interface AppBarViewProps {
  readonly bar: MateBar;
  readonly mate: BarFace;
  /**
   * In a crewmate's conversation, the crewmate: the Mate's part reads as a path, the Mate muted as
   * the way back, then the crewmate with its menu (`crewmateMenu`).
   */
  readonly crewmate?: BarFace | null | undefined;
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
  /** The crews' popover: each of the Mate's crews and what it does. */
  readonly crewPopover: ReactNode;
  /** The crewmate's menu in its path: its popup (`MenuPopup`). */
  readonly crewmateMenu?: ReactNode;
  /** The side panel menu's items; `null` where the person is offered none: no press stands. */
  readonly panelMenu: ReactNode | null;
  /** The same pages on a phone, as a sheet's rows; `close` shuts the sheet as one opens. */
  readonly panelSheet?: ((close: () => void) => ReactNode) | undefined;
  /**
   * Hangs what the project's part opens around its press (the project popover); without it, the
   * press goes to the project's page (`onProject`).
   */
  readonly projectPopover?: ((press: ReactElement, face: ReactNode) => ReactNode) | undefined;
  readonly onBoard: () => void;
  readonly onProject?: (() => void) | undefined;
  readonly onRelease?: ((from: HTMLElement) => void) | undefined;
  readonly onBack?: (() => void) | undefined;
  readonly open?: AppBarOpen | undefined;
  /**
   * Holds the Mate's own face where a conversation's opening hands its face over
   * (`ConversationOpeningAvatar`); without it, the face stands as it is.
   */
  readonly mateFaceSlot?: ((face: ReactElement<MateFaceProps>) => ReactNode) | undefined;
}

/** The pill's own ground: a card's, its edge a hairline, lifted as the composer is. */
const PILL =
  "group/pill pointer-events-auto relative inline-flex h-12 flex-none items-center gap-0.5 rounded-full bg-card p-1 text-foreground data-tight:data-fold-version:px-0.5 shadow-composer inset-ring-1 inset-ring-foreground/12 [-webkit-app-region:no-drag]";

/** A popup takes focus into itself only when a key opened it: a press opens it calm. */
const keyboardOpens = (openType: string) => openType === "keyboard";

/** A part's press around its look: the kit's bare Button, round. */
const PRESS = "group/part flex flex-none";

/** A part's box: one height, one centre line. */
const PART_BOX =
  "inline-flex h-10 flex-none items-center gap-2 rounded-full px-3.5 text-body font-medium whitespace-nowrap group-data-tight/pill:gap-1.5 group-data-tight/pill:px-2.5";

/** A part's look: its box on the item's hover ground, under the pointer and while it is open. */
const PART = `${PART_BOX} transition-colors duration-150 ease-out-strong pointer-fine:group-hover/part:bg-item-hover group-data-popup-open/part:bg-item-hover`;

/**
 * The Mate's part is two presses around its crew's, and one ground: it lights whole under either
 * press and while its popover is open, never as two capsules side by side.
 */
const MATE_GROUND =
  "relative inline-flex h-10 flex-none items-center rounded-full transition-colors duration-150 ease-out-strong pointer-fine:has-[[data-app-bar-mate-press]:hover]:bg-item-hover";

/** Between the pill's parts: a hairline. */
function PartRule() {
  return (
    <Separator
      aria-hidden="true"
      className="mx-1 h-5 group-data-tight/pill:mx-px"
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
 * Measures the pill at each fold, then folds it as far as its column needs. The measuring runs on
 * the pill itself before paint, again whenever the column or the pill's own content changes size;
 * a pass ends on the answer it started from, so it never feeds itself.
 */
function usePillFold(
  wrap: RefObject<HTMLElement | null>,
  pill: RefObject<HTMLElement | null>,
): void {
  useLayoutEffect(() => {
    const column = wrap.current;
    const root = pill.current;
    if (column === null || root === null) return;
    const measure = () => {
      const widthAt = (folds: number, tight: boolean) => {
        applyFold(root, { folds, tight });
        return root.getBoundingClientRect().width;
      };
      const loose = Array.from({ length: PILL_FOLDS.length + 1 }, (_, folds) =>
        widthAt(folds, false),
      );
      const full = loose[0] ?? 0;
      const parts: PillParts = {
        full,
        tightens: full - widthAt(0, true),
        frees: Object.fromEntries(
          PILL_FOLDS.map((id, index) => [id, (loose[index] ?? 0) - (loose[index + 1] ?? 0)]),
        ) as PillParts["frees"],
      };
      const edge = getComputedStyle(column);
      const room =
        column.clientWidth -
        parseFloat(edge.paddingInlineStart) -
        parseFloat(edge.paddingInlineEnd);
      applyFold(root, pillFold(room, parts));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    observer.observe(root);
    return () => observer.disconnect();
  }, [pill, wrap]);
}

/** A face in the crew's stack: its corner spins while it works, and asks in its own mood. */
function StackFace({ seat, keep }: { readonly seat: MateBarSeat; readonly keep: boolean }) {
  return (
    <span
      className={cn(
        "relative flex not-first:ms-0.5",
        seat.asks && "z-1",
        // Folded, the stack keeps one face: whoever asks, else the lead.
        !keep && "group-data-fold-crew/pill:hidden",
        keep && "group-data-fold-crew/pill:ms-0",
      )}
    >
      <MateFace
        shape={seat.shape}
        size={16}
        state={seat.asks ? "needs" : seat.working ? "working" : "idle"}
        tint={seat.tint}
      />
      {seat.working && !seat.asks ? (
        <span className="absolute -end-1 -bottom-1 flex">
          {/* The stack's press says who works; the mark only draws it. */}
          <Spinner aria-hidden="true" size="xs" tone="busy" />
        </span>
      ) : null}
    </span>
  );
}

/** The crews' faces as one stack, the crew at work's first: up to four, else one face and a count. */
function CrewStack({ bar }: { readonly bar: MateBar }) {
  const crew = bar.crew;
  if (crew === null) return null;
  const many = crew.seats.length > 4;
  const shown = many
    ? [
        ...crew.seats.filter((seat) => seat.handle === crew.keep),
        ...crew.seats.filter((seat) => seat.handle !== crew.keep),
      ].slice(0, 3)
    : crew.seats;
  const others = crew.seats.length - 1;
  return (
    <span className="flex items-center">
      {shown.map((seat) => (
        <StackFace keep={seat.handle === crew.keep} key={seat.handle} seat={seat} />
      ))}
      {others === 0 ? null : (
        <span
          className={cn(
            "ms-1.5 text-caption font-medium text-muted-foreground tabular-nums group-data-fold-mate-name/pill:hidden",
            many ? undefined : "hidden group-data-fold-crew/pill:inline",
          )}
        >
          {`+${String(many ? crew.seats.length - shown.length : others)}`}
        </span>
      )}
    </span>
  );
}

/**
 * Holds a part out of the pill while it has nothing to say, then opens its room in place: the pill
 * widens around it in one glide and its centre moves with it, rather than stepping. A part there
 * on the pill's first frame stands at once. `tuck` takes back, while it is held out, the gap its row
 * leaves before it; it stays the same at every fold, so measuring a fold never moves it.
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
        "grid flex-none transition-[grid-template-columns,opacity,margin] duration-200 ease-out-strong motion-reduce:transition-none",
        shown ? "grid-cols-[1fr] opacity-100" : cn("grid-cols-[0fr] opacity-0", tuck),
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
      {shown > 0 ? (
        <Badge count tone={waits ? "warning" : "neutral"}>
          {shown}
        </Badge>
      ) : null}
      {queued > 0 ? (
        <Badge aria-label={MATE_BAR_WORDS.queuedSaid(queued)} count hollow>
          {`+${String(queued)}`}
        </Badge>
      ) : null}
    </span>
  );
}

/**
 * The project's mark where its version gives way: the menu's project row's faces, at 16 px, cut
 * in the pill's ground rather than the menu's. It stands for the name, so it says it.
 */
function ProjectMark({
  name,
  faces,
  more,
}: {
  readonly name: string;
  readonly faces: ReadonlyArray<ClusterFace>;
  readonly more: number;
}) {
  return (
    <span
      aria-label={name}
      className="relative hidden size-4 shrink-0 [--menu-ground:var(--color-card)] group-data-fold-version/pill:inline-flex"
      role="img"
    >
      <span className="absolute top-0 left-0 origin-top-left scale-[calc(16/36)]">
        <ProjectCluster faces={faces} more={more} />
      </span>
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
  crewmate = null,
  project,
  panelOpen,
  panelShortcut,
  matePopover,
  crewPopover,
  crewmateMenu,
  panelMenu,
  panelSheet,
  projectPopover,
  onBoard,
  onProject,
  onRelease,
  onBack,
  open,
  mateFaceSlot,
}: AppBarViewProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const mateSegment = useRef<HTMLSpanElement>(null);
  const [mateOpen, setMateOpen] = useState(open === "mate");
  const phone = useMediaQuery("max-sm");
  const [sheetOpen, setSheetOpen] = useState(open === "panel");
  usePillFold(wrap, pill);
  const crewSaid =
    bar.crew === null
      ? ""
      : MATE_BAR_WORDS.crewSaid(
          bar.crew.crews.map((crew) => crew.name),
          bar.crew.seats.map((seat) => seat.name),
        );
  const inProgress = bar.inProgress;
  const inReview = bar.inReview;
  // The stops stand once either has something: a Mate with no work carries no names for nothing.
  const stopsShown = (inProgress?.length ?? 0) + (inReview?.length ?? 0) + bar.queued > 0;
  const release = bar.release;
  const boardCount = bar.board ?? 0;
  // The chip: the coming version, busy, while a release runs (`barVersion`).
  const version = barVersion(bar);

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

  const matePart =
    crewmate === null ? (
      <Popover onOpenChange={setMateOpen} open={mateOpen}>
        <span
          className={cn(MATE_GROUND, mateOpen && "bg-item-hover")}
          data-app-bar-mate=""
          ref={mateSegment}
        >
          <Said said={MATE_BAR_WORDS.mateSaid(mate.name)}>
            <PopoverTrigger
              data-app-bar-mate-press=""
              render={<Button className={PRESS} shape="round" variant="bare" />}
            >
              <span
                className={cn(
                  PART_BOX,
                  "gap-2.5 ps-2 pe-1 group-data-tight/pill:ps-1.5 group-data-tight/pill:pe-1 group-data-tight/pill:group-data-fold-version/pill:ps-1 group-data-tight/pill:group-data-fold-version/pill:pe-0.5",
                )}
              >
                {mateFaceSlot === undefined ? mateFace(24, mate) : mateFaceSlot(mateFace(24, mate))}
                <span
                  className={cn(
                    "text-typed font-semibold group-data-fold-mate-name/pill:hidden",
                    // The part ends at the name where no crew and no stop follow it.
                    bar.crew === null && !stopsShown && "me-2.5 group-data-tight/pill:me-1.5",
                  )}
                >
                  {mate.name}
                </span>
              </span>
            </PopoverTrigger>
          </Said>
          {/* Folded, the crew's one face sits on the Mate's corner. */}
          <span
            className={cn(
              "flex flex-none",
              bar.crew !== null &&
                "group-data-fold-mate-name/pill:-ms-4 group-data-fold-mate-name/pill:mb-1 group-data-fold-mate-name/pill:self-end",
            )}
          >
            <Reveal shown={bar.crew !== null}>
              {bar.crew === null ? null : (
                <Popover defaultOpen={open === "crew"}>
                  <Said said={crewSaid}>
                    <PopoverTrigger
                      render={
                        <Button
                          aria-label={crewSaid}
                          className="group/part flex flex-none"
                          shape="round"
                          variant="bare"
                        />
                      }
                    >
                      <span className="inline-flex h-7 items-center rounded-full ps-1.25 pe-1.75 pointer-fine:group-hover/part:bg-item-hover group-data-popup-open/part:bg-item-hover group-data-fold-mate-name/pill:h-5 group-data-fold-mate-name/pill:p-0">
                        <CrewStack bar={bar} />
                      </span>
                    </PopoverTrigger>
                  </Said>
                  <PopoverPopup
                    align="center"
                    collisionPadding={8}
                    initialFocus={keyboardOpens}
                    padding="compact"
                    sideOffset={12}
                  >
                    {crewPopover}
                  </PopoverPopup>
                </Popover>
              )}
            </Reveal>
          </span>
          <Reveal shown={stopsShown}>
            <PopoverTrigger
              data-app-bar-mate-press=""
              render={<Button className={PRESS} shape="round" variant="bare" />}
            >
              <span
                className={cn(
                  PART_BOX,
                  "ps-1 pe-4 group-data-tight/pill:ps-0.5 group-data-tight/pill:pe-2.5 group-data-tight/pill:group-data-fold-version/pill:pe-1.5",
                )}
              >
                {stopsFace}
              </span>
            </PopoverTrigger>
          </Reveal>
        </span>
        <PopoverPopup
          align="center"
          anchor={mateSegment}
          collisionPadding={8}
          initialFocus={keyboardOpens}
          padding="compact"
          sideOffset={10}
        >
          {matePopover}
        </PopoverPopup>
      </Popover>
    ) : (
      // A crewmate's conversation: the Mate's part reads as a path. The Mate, muted, is the way
      // back; then the crewmate in the foreground ink, with its menu.
      <span
        className="inline-flex h-10 flex-none items-center gap-1.5 ps-2 pe-1"
        data-app-bar-path=""
      >
        <Said said={MATE_BAR_WORDS.back(mate.name)}>
          <Button
            aria-label={MATE_BAR_WORDS.back(mate.name)}
            className={PRESS}
            onClick={onBack}
            shape="round"
            variant="bare"
          >
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full px-1.5 text-body font-medium text-muted-foreground pointer-fine:group-hover/part:bg-item-hover pointer-fine:group-hover/part:text-foreground">
              {mateFace(20, mate)}
              <span className="group-data-fold-mate-name/pill:hidden">{mate.name}</span>
            </span>
          </Button>
        </Said>
        <Text aria-hidden="true" render={<span />} variant="description">
          /
        </Text>
        <Menu defaultOpen={open === "crewmate"}>
          <MenuTrigger
            render={<Button aria-current="page" className={PRESS} shape="round" variant="bare" />}
          >
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full px-1.5 text-body font-medium text-foreground pointer-fine:group-hover/part:bg-item-hover group-data-popup-open/part:bg-item-hover">
              {mateFace(20, crewmate)}
              <span className="group-data-fold-mate-name/pill:hidden">{crewmate.name}</span>
              <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
            </span>
          </MenuTrigger>
          {crewmateMenu}
        </Menu>
        <Reveal shown={stopsShown} tuck="-ms-1.5">
          <span className="ps-1">{stopsFace}</span>
        </Reveal>
      </span>
    );

  const projectFace =
    project === null ? null : (
      <span
        className={cn(
          PART,
          "gap-2 ps-3.5 pe-2.5 group-data-tight/pill:ps-2 group-data-tight/pill:pe-1.5 group-data-tight/pill:group-data-fold-version/pill:ps-1.5 group-data-tight/pill:group-data-fold-version/pill:pe-1",
        )}
      >
        <ProjectMark faces={project.faces} more={project.more} name={project.name} />
        <span className="group-data-fold-project-name/pill:hidden">{project.name}</span>
        <Reveal
          className="group-data-fold-version/pill:hidden"
          shown={version !== null}
          tuck="-ms-2"
        >
          {version === null ? null : <VersionChip coming={version.coming} version={version.tag} />}
        </Reveal>
      </span>
    );
  // The side panel's press: a menu under it, or on a phone a sheet of finger-sized rows.
  const panelPress = (
    <Button
      aria-label={MATE_BAR_WORDS.sidePanel}
      aria-pressed={panelOpen}
      // The kit draws a pressed press from `data-pressed`: while its panel is open it stands pressed.
      data-pressed={panelOpen ? "" : undefined}
      className="me-0.5 group-data-tight/pill:me-0 group-data-tight/pill:group-data-fold-version/pill:size-7"
      shape="round"
      size="icon-md"
      variant="ghost-muted"
    />
  );

  const projectTrigger =
    project === null ? null : (
      <Button
        aria-label={MATE_BAR_WORDS.projectSaid(project.name, version)}
        className={PRESS}
        shape="round"
        variant="bare"
      />
    );

  return (
    <div
      className="pointer-events-none flex min-w-0 flex-1 justify-center px-2"
      data-app-bar-column=""
      ref={wrap}
    >
      <div
        aria-label={MATE_BAR_WORDS.mateSaid(mate.name)}
        className={PILL}
        data-app-bar=""
        ref={pill}
        role="toolbar"
      >
        <Said said={MATE_BAR_WORDS.boardSaid(bar.board ?? 0)}>
          <Button className={PRESS} onClick={onBoard} shape="round" variant="bare">
            <span
              className={cn(
                PART,
                "group-data-tight/pill:group-data-fold-version/pill:ps-2 group-data-tight/pill:group-data-fold-version/pill:pe-1.5",
              )}
            >
              <SquareKanbanIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              <span className="group-data-fold-board-word/pill:hidden">{MATE_BAR_WORDS.board}</span>
              <Reveal shown={boardCount > 0} tuck="-ms-2">
                {boardCount > 0 ? <Badge count>{boardCount}</Badge> : null}
              </Reveal>
            </span>
          </Button>
        </Said>
        <PartRule />
        {matePart}
        {project === null || projectTrigger === null ? null : (
          <>
            <PartRule />
            {projectPopover === undefined ? (
              <Said said={MATE_BAR_WORDS.projectSaid(project.name, version)}>
                <Button
                  aria-label={MATE_BAR_WORDS.projectSaid(project.name, version)}
                  className={PRESS}
                  onClick={onProject}
                  shape="round"
                  variant="bare"
                >
                  {projectFace}
                </Button>
              </Said>
            ) : (
              projectPopover(projectTrigger, projectFace)
            )}
          </>
        )}
        <Reveal shown={release.kind !== "none"} tuck="-ms-0.5">
          <ReleasePart
            chipShown={project !== null && version !== null}
            onRelease={onRelease}
            release={release}
          />
        </Reveal>
        {panelMenu === null ? null : <PartRule />}
        {panelMenu === null ? null : phone && panelSheet !== undefined ? (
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
            <Said
              said={MATE_BAR_WORDS.sidePanel}
              shortcut={panelShortcut}
              shown={open === "panel-tip"}
            >
              <MenuTrigger render={panelPress}>
                <GripIcon aria-hidden="true" />
              </MenuTrigger>
            </Said>
            <MenuPopup align="end" sideOffset={12}>
              {panelMenu}
            </MenuPopup>
          </Menu>
        )}
      </div>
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
        className={cn(PRESS, "ms-0.5 me-1 group-data-tight/pill:ms-0 group-data-tight/pill:me-0.5")}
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
