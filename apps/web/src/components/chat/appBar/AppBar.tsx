/**
 * The app bar: one pill over a project's surface, read as the project holds its Mate. The project
 * with the release's mark while the Merged gate offers or runs one › the Mate with one count (its
 * work In progress and In review), its crews' cluster, and in the Mate's group's end the side panel
 * press, as the side panel is the Mate's (`pillParts`).
 *
 * The project and the Mate each open a card under the pointer: the project's holds its page,
 * Production's version, Release and the Board; the Mate's holds its settings, its main's previews
 * and its work. Their
 * press goes to their page, the Mate's its own conversation from wherever it is pressed; where
 * nothing hovers, a tap opens the card and its head goes to the project's page or the Mate's
 * settings. While a release is on its way the
 * project's press opens its sheet instead, with no card; after one failed, its press opens that
 * release's sheet and its card still opens under the pointer (`projectPartOpens`). The crews' cluster opens the crews' card
 * the same way, and its press holds it open. As its column narrows the pill gives up room in one
 * order (`pillFold`).
 *
 * It draws `mateBar`'s and `pillParts`' answers and decides nothing; the Mate's work list and the
 * crews' card come in as slots.
 */
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { crewsSaid as crewsSaidOf } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  MATE_BAR_WORDS,
  PROJECT_PART_AT_REST,
  type MateBar,
  type MateBarRelease,
  type ProjectPartOpens,
  type ProjectSheet,
} from "@t3tools/client-runtime/zerops/mateBar";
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
  type PillPart,
  type PillSlot,
  type PillSlotId,
} from "@t3tools/client-runtime/zerops/pillParts";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  GripIcon,
  RocketIcon,
  TriangleAlertIcon,
} from "lucide-react";
import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Sheet, SheetPopup, SheetTrigger } from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { WorkCount } from "~/components/ui/stops";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { FaceCluster, MateFace, type MateFaceProps } from "~/components/zerops/primitives";
import { ProjectMark, type ClusterFace } from "~/components/zerops/SidebarProjectCluster";
import type { MateFaceCue } from "~/zerops/mateMoments.logic";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { CardHead, ProductionLine, ProjectCard } from "./AppBarPopovers";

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
export type AppBarOpen = "project" | "mate" | "crew" | "panel" | "panel-tip";

export interface AppBarViewProps {
  readonly bar: MateBar;
  /** The current Mate; without one its part, its crews and the side panel press are absent. */
  readonly mate: BarFace | null;
  /** The place the person stands on: the project's part stands lit on its pages and its Board. */
  readonly here: PillHere;
  /**
   * In a crewmate's conversation, the crewmate: its chip stands in the cluster's place and opens
   * the crews' card, and the Mate's part goes to the Mate's own conversation (`onMate`).
   */
  readonly crewmate?: (BarFace & { readonly said: string }) | null | undefined;
  /**
   * The project: its name, and its Mates' faces as the menu's project row wears them (`more`: how
   * many past the three it shows), its mark where its name gives way.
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
  /** The Mate's work list, under its card's head. */
  readonly matePopover: ReactNode;
  /**
   * Under the Mate's name in its card's head, as Production's line under the project's: its own
   * stable links, its main's previews (`MateMainSitesLine`); none where it has none.
   */
  readonly mateLine?: ReactNode;
  /**
   * The Mate's settings, where its card's head goes; `null` where its project's Mates do not list
   * it: its head only names it.
   */
  readonly onSettings?: (() => void) | null | undefined;
  /**
   * The crews' card: each of the Mate's crews and what it does; in a crewmate's conversation,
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
  /** Opens a release's sheet, from the press that opens it. */
  readonly onRelease?: ((sheet: ProjectSheet, from: HTMLElement) => void) | undefined;
  /** What the project's part opens (`projectPartOpens`); its card and its page at rest. */
  readonly opens?: ProjectPartOpens | undefined;
  /** Goes to the Mate's own conversation. */
  readonly onMate?: (() => void) | undefined;
  readonly open?: AppBarOpen | undefined;
  /**
   * Holds the Mate's own face where a conversation's opening hands its face over
   * (`ConversationOpeningAvatar`); without it, the face stands as it is.
   */
  readonly mateFaceSlot?: ((face: ReactElement<MateFaceProps>) => ReactNode) | undefined;
}

/**
 * The pill's own ground: a card's, a hairline edge, lifted. Its padding is the one gap at both
 * ends, at every fold: the project's and the side panel press's 40 px grounds sit in it concentric
 * with its round ends.
 */
const PILL =
  "group/pill pointer-events-auto relative inline-flex h-12 flex-none items-center gap-0.5 rounded-full bg-card p-1 text-foreground shadow-composer inset-ring-1 inset-ring-foreground/12 [-webkit-app-region:no-drag]";

/** A popup takes focus into itself only when a key opened it: a press opens it calm. */
const keyboardOpens = (openType: string) => openType === "keyboard";

/** A card opens once the pointer rests on its part, and stays while the pointer crosses into it. */
const CARD_OPENS_MS = 120;
const CARD_CLOSES_MS = 160;

/**
 * Whether this pointer hovers: there a part's press goes to its page and its card opens under the
 * pointer; where it does not (a finger), a tap opens the card and its head goes there.
 */
const pointerHovers = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** A part's press around its look: the kit's bare Button, round. */
const PRESS = "group/part flex flex-none";

/** A part's box: one height, one centre line. */
const PART_BOX =
  "inline-flex h-10 flex-none items-center gap-2 rounded-full px-3.5 text-body font-medium whitespace-nowrap group-data-tight/pill:gap-1.5 group-data-tight/pill:px-2.5";

/** A part's look: its box on the item's hover ground, under the pointer and while its card is open. */
const PART = `${PART_BOX} transition-colors duration-150 ease-out-strong pointer-fine:group-hover/part:bg-item-hover group-data-popup-open/part:bg-item-hover`;

/** A held-out mark's tuck inside a part's box: its gap, as each fold draws it (`PART_BOX`). */
const TUCK_PART_GAP = "-ms-2 group-data-tight/pill:-ms-1.5";

/** A slot that gives way at a fold (`PillSlot.goes`): gone from that fold on. */
const GOES: Readonly<Record<PillFoldId, string>> = {
  crew: "group-data-fold-crew/pill:hidden",
  "project-name": "group-data-fold-project-name/pill:hidden",
  "mate-name": "group-data-fold-mate-name/pill:hidden",
  "cluster-small": "group-data-fold-cluster-small/pill:hidden",
  rules: "group-data-fold-rules/pill:hidden",
};

/** A slot that comes at a fold (`PillSlot.comes`): it stands from that fold on. */
const COMES: Readonly<Record<PillFoldId, string>> = {
  crew: "hidden group-data-fold-crew/pill:block",
  "project-name": "hidden group-data-fold-project-name/pill:block",
  "mate-name": "hidden group-data-fold-mate-name/pill:block",
  "cluster-small": "hidden group-data-fold-cluster-small/pill:block",
  rules: "hidden group-data-fold-rules/pill:block",
};

/** Where a slot stands across the folds, as `pillParts` answers it. */
const folds = (slot: PillSlot) =>
  cn(slot.goes === null ? null : GOES[slot.goes], slot.comes === null ? null : COMES[slot.comes]);

/** A part's slot of the kind it was made for, where it stands. */
const slotOf = (slots: ReadonlyArray<PillSlot>, id: PillSlotId) =>
  slots.find((slot) => slot.id === id);

/** The release's own sheet, as the project card's Release opens it. */
const RELEASE_SHEET: ProjectSheet = { kind: "release" };

/** The part the person stands on: on the item's hover ground at rest. */
const HERE = "bg-item-hover";

/** The cluster's change to a crewmate's chip and back: 220 ms, only fading with reduced motion. */
const CHIP_GLIDE = "duration-220 motion-reduce:transition-opacity";

/** Between the project and its Mate: a quiet ›, until the pill has no room for it (`pillFold`'s rules). */
function Crumb() {
  return (
    <ChevronRightIcon
      aria-hidden="true"
      className="mx-0.5 size-3.5 flex-none text-muted-foreground/70 group-data-tight/pill:mx-0 group-data-fold-rules/pill:hidden"
    />
  );
}

/** A press's sentence: the kit's tooltip, under the pill. */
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

/** Holds the copies of the pill out of sight while they are measured: their layout stays inside. */
const MEASURE_BOX =
  "position:absolute;top:0;left:0;inline-size:0;block-size:0;contain:strict;visibility:hidden;pointer-events:none;display:flex;flex-direction:column;align-items:flex-start";

/**
 * The pill's width at each fold, at its own spacing and drawn closer, read from copies of it drawn
 * at once beside its column: one layout of the copies alone, never of the page, since the pill
 * itself does not change to be measured. A copy is new, so it draws no glide: it reads the width
 * each fold settles at.
 */
function measurePill(pill: HTMLElement, column: HTMLElement): PillParts {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.inert = true;
  box.style.cssText = MEASURE_BOX;
  const copiesAt = (tight: boolean) =>
    Array.from({ length: PILL_FOLDS.length + 1 }, (_, folds) => {
      const copy = pill.cloneNode(true) as HTMLElement;
      // Its own width, as the pill in its column draws it; the box gives it no room.
      copy.style.inlineSize = "max-content";
      applyFold(copy, { folds, tight });
      box.append(copy);
      return copy;
    });
  const loose = copiesAt(false);
  const tight = copiesAt(true);
  column.append(box);
  const width = (copy: HTMLElement) => copy.getBoundingClientRect().width;
  const parts: PillParts = { loose: loose.map(width), tight: tight.map(width) };
  box.remove();
  return parts;
}

/**
 * Folds the pill as far as its column needs, measured once each time the column or the pill's own
 * content changes size, after the page's own layout and before paint (a ResizeObserver): the column's
 * room is the observer's answer, never read from the page. The pill settling at the width its fold
 * was measured to draw is no change, so a fold never feeds itself.
 */
function usePillFold(
  wrap: RefObject<HTMLElement | null>,
  pill: RefObject<HTMLElement | null>,
): void {
  useLayoutEffect(() => {
    const column = wrap.current;
    const root = pill.current;
    if (column === null || root === null) return;
    let room: number | null = null;
    /** The width the pill settles at in the fold it was last given. */
    let settles: number | null = null;
    const observer = new ResizeObserver((entries) => {
      let moved = false;
      for (const entry of entries)
        if (entry.target === column) {
          moved ||= entry.contentRect.width !== room;
          room = entry.contentRect.width;
        } else
          moved ||=
            settles === null ||
            Math.abs((entry.borderBoxSize[0]?.inlineSize ?? entry.contentRect.width) - settles) >
              0.5;
      if (!moved || room === null) return;
      const parts = measurePill(root, column);
      const fold = pillFold(room, parts);
      applyFold(root, fold);
      settles = (fold.tight ? parts.tight : parts.loose)[fold.folds] ?? null;
    });
    observer.observe(column);
    observer.observe(root);
    return () => observer.disconnect();
  }, [pill, wrap]);
}

/**
 * Holds a part out of the pill while it has nothing to say, then opens its room in place: the pill
 * widens around it in one glide and its centre moves with it, rather than stepping. A part there
 * on the pill's first frame stands at once, as does one its caller draws new (`key`). `tuck` takes
 * back, while it is held out, the gap its row leaves before it, at each fold the gap that fold
 * draws. Held out, its margin follows a fold at once, so measuring a fold reads the width it will
 * draw; only standing up glides it. With reduced motion it stands or goes at once.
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
 * A part that opens its card under the pointer: its press goes to its page (`onPress`; `null`: it
 * has none, and a press holds its card open); where nothing hovers a tap opens the card, unless
 * `tapPresses`: then a tap goes where the press goes. ↓ opens it from the keyboard, focus inside.
 */
function CardPart({
  label,
  here = false,
  onPress,
  tapPresses = false,
  defaultOpen,
  align,
  card,
  surface,
  children,
}: {
  readonly label: string;
  readonly here?: boolean;
  readonly onPress: ((from: HTMLElement) => void) | null;
  readonly tapPresses?: boolean;
  readonly defaultOpen: boolean;
  readonly align: "start" | "center";
  readonly card: ReactNode;
  /** Names its popup for the design harness and the guards. */
  readonly surface: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [byKey, setByKey] = useState(false);
  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setByKey(false);
      }}
      open={open}
    >
      <PopoverTrigger
        aria-current={here ? "page" : undefined}
        aria-label={label}
        closeDelay={CARD_CLOSES_MS}
        delay={CARD_OPENS_MS}
        onClick={(event) => {
          if (onPress === null || (!tapPresses && !pointerHovers())) return;
          event.preventBaseUIHandler();
          setOpen(false);
          onPress(event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          setByKey(true);
          setOpen(true);
        }}
        openOnHover
        render={<Button className={PRESS} shape="round" variant="bare" />}
      >
        {children}
      </PopoverTrigger>
      <PopoverPopup
        align={align}
        collisionPadding={8}
        data-zerops-surface={surface}
        initialFocus={byKey}
        padding="none"
        sideOffset={8}
      >
        {card}
      </PopoverPopup>
    </Popover>
  );
}

/**
 * The release's mark after the project's name: the rocket while the Merged gate offers a release,
 * its spinner and steps while one runs, the warning where it failed; nothing otherwise. The card
 * holds its press.
 */
function ReleaseMark({
  release,
  slots,
}: {
  readonly release: MateBarRelease;
  readonly slots: ReadonlyArray<PillSlot>;
}) {
  const mark = slotOf(slots, "release");
  const pill = release.pill;
  if (mark === undefined || pill === null) return null;
  if (pill.pulse) {
    const steps = slotOf(slots, "release-steps");
    return (
      <Text
        className="inline-flex items-center gap-1.5 tabular-nums"
        render={<span />}
        variant="label"
      >
        <Spinner size="sm" tone="busy" />
        {steps === undefined ? null : steps.words}
      </Text>
    );
  }
  return pill.tone === "danger" ? (
    <TriangleAlertIcon aria-hidden="true" className="size-4 text-status-failed-text" />
  ) : (
    <span className="inline-flex size-6 items-center justify-center rounded-full inset-ring-1 inset-ring-foreground/16">
      <RocketIcon aria-hidden="true" className="size-3.5 text-foreground" />
    </span>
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
  mateLine,
  onSettings = null,
  crewPopover,
  panelMenu,
  panelSheet,
  onBoard,
  onProject,
  onRelease,
  opens = PROJECT_PART_AT_REST,
  onMate,
  open,
  mateFaceSlot,
}: AppBarViewProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const phone = useMediaQuery("max-sm");
  const [sheetOpen, setSheetOpen] = useState(open === "panel");
  usePillFold(wrap, pill);
  const crews = bar.crew;
  // The parts read late, the count, the crews and the release's mark, join the pill in one step on
  // the frame the bar first counts its stops (`mateBar`): their Reveals are drawn new then, so they
  // stand at once, as on the pill's first frame. What comes afterwards glides in.
  const joined = bar.inProgress === null ? "unread" : "read";
  const crewsSaid = mate === null || crews === null ? "" : crewsSaidOf(mate.name, crews.crewmates);
  const parts = pillParts({
    here,
    mate: mate?.name ?? null,
    project: project?.name ?? null,
    bar,
  });
  const partOf = (id: PillPart["id"]) => parts.find((part) => part.id === id);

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

  const projectPart = (current: NonNullable<AppBarViewProps["project"]>, part: PillPart) => {
    const mark = slotOf(part.slots, "project-mark");
    const name = slotOf(part.slots, "project-name");
    const released = slotOf(part.slots, "release") !== undefined;
    const press = opens.press;
    const said =
      press.kind === "page" || bar.release.pill === null
        ? MATE_BAR_WORDS.projectSaid(current.name, bar.version)
        : MATE_BAR_WORDS.projectReleaseSaid(current.name, bar.release.pill.word);
    const look = (
      <span
        className={cn(
          PART,
          // While its name stands, a short one still draws a capsule; its mark alone stands in a
          // circle as tall as the part, round with the pill's own end.
          "min-w-12 justify-center group-data-fold-project-name/pill:min-w-10 group-data-tight/pill:group-data-fold-project-name/pill:px-2",
          released && "pe-2 group-data-tight/pill:pe-1.5",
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
        <Reveal key={joined} shown={released} tuck={TUCK_PART_GAP}>
          <ReleaseMark release={bar.release} slots={part.slots} />
        </Reveal>
      </span>
    );
    const onPress =
      press.kind === "page"
        ? onProject === undefined
          ? null
          : () => onProject()
        : (from: HTMLElement) => onRelease?.(press, from);
    // A release on its way: one press to its sheet, no card in between.
    if (!opens.card)
      return (
        <Button
          aria-current={part.here ? "page" : undefined}
          aria-label={said}
          className={PRESS}
          onClick={(event) => onPress?.(event.currentTarget)}
          shape="round"
          variant="bare"
        >
          {look}
        </Button>
      );
    return (
      <CardPart
        align="start"
        card={
          <ProjectCard
            board={bar.board}
            boardHere={here === "board"}
            head={
              <CardHead
                line={
                  bar.version === null && bar.release.pill === null ? undefined : (
                    <ProductionLine
                      onRelease={(from) => onRelease?.(RELEASE_SHEET, from)}
                      release={bar.release}
                      version={bar.version}
                    />
                  )
                }
                name={current.name}
                onOpen={onProject ?? null}
                said={MATE_BAR_WORDS.projectSaid(current.name, bar.version)}
              />
            }
            onBoard={onBoard}
          />
        }
        defaultOpen={open === "project"}
        here={part.here}
        label={said}
        onPress={onPress}
        surface="app-bar-project"
        tapPresses={press.kind !== "page"}
      >
        {look}
      </CardPart>
    );
  };

  // The crewmate's chip stands where the crews' cluster stood, in a crewmate's conversation.
  const own = crewmate === null;
  const matePart = (current: BarFace, part: PillPart) => {
    const name = slotOf(part.slots, "mate-name");
    const count = slotOf(part.slots, "work-count");
    const waits =
      bar.inProgress?.some((row) => row.waits) === true ||
      bar.inReview?.some((row) => row.waits) === true;
    // Its press goes to its own conversation, from anywhere, as the project's goes to its page;
    // its settings are its card's head. In that conversation it marks where the person stands.
    const said = part.here
      ? MATE_BAR_WORDS.mateSaid(current.name)
      : MATE_BAR_WORDS.back(current.name);
    return (
      <CardPart
        // Centred under its chip: as wide as its rows ask, it hangs evenly on both sides.
        align="center"
        card={
          <div className="grid max-w-140 min-w-72">
            <CardHead
              lead={mateFace(24, current)}
              line={mateLine}
              name={current.name}
              onOpen={onSettings}
              said={MATE_BAR_WORDS.openSettings(current.name)}
            />
            <Separator />
            {matePopover}
          </div>
        }
        defaultOpen={open === "mate"}
        here={part.here}
        label={said}
        onPress={onMate ?? null}
        surface="app-bar-mate"
      >
        <span
          className={cn(
            PART,
            "gap-2 ps-2 pe-3 [--mark-ground:var(--color-card)] group-data-tight/pill:ps-1.5 group-data-tight/pill:pe-2",
            count === undefined &&
              "group-data-fold-mate-name/pill:pe-2 group-data-tight/pill:group-data-fold-mate-name/pill:pe-1.5",
          )}
          data-app-bar-mate=""
        >
          {own && mateFaceSlot !== undefined
            ? mateFaceSlot(mateFace(24, current))
            : mateFace(24, current)}
          {name === undefined ? null : (
            <span className={cn("text-typed font-semibold", folds(name))}>{name.words}</span>
          )}
          {/* Counting nothing it leaves no room; work that comes opens its figure in one glide. */}
          <Reveal key={joined} shown={count !== undefined} tuck={TUCK_PART_GAP}>
            {count === undefined ? null : <WorkCount count={Number(count.words)} waits={waits} />}
          </Reveal>
          {bar.unread === undefined ? null : (
            // HQ sent changes this build could not read: the count beside it is not whole.
            <span
              aria-label={bar.unread}
              className="inline-flex text-status-attention-text"
              role="img"
            >
              <TriangleAlertIcon aria-hidden="true" className="size-3.5" />
            </span>
          )}
        </span>
      </CardPart>
    );
  };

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
  // The crews' cluster, and in a crewmate's conversation its chip in the same place: the Mate's
  // group's one change of width, gliding. Each opens the crews' card under the pointer.
  const crewParts = (
    <>
      <Reveal className={CHIP_GLIDE} key={`crews-${joined}`} shown={own && crews !== null}>
        {crews === null ? null : (
          <Popover defaultOpen={own && open === "crew"}>
            <PopoverTrigger
              aria-label={crewsSaid}
              closeDelay={CARD_CLOSES_MS}
              delay={CARD_OPENS_MS}
              openOnHover
              render={<Button className="group/part flex flex-none" shape="round" variant="bare" />}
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
            {crewsPopup("center")}
          </Popover>
        )}
      </Reveal>
      <Reveal className={CHIP_GLIDE} key={`crewmate-${joined}`} shown={!own}>
        {crewmate === null ? null : (
          <Popover defaultOpen={open === "crew"}>
            <PopoverTrigger
              aria-current="page"
              aria-label={crewmate.said}
              closeDelay={CARD_CLOSES_MS}
              delay={CARD_OPENS_MS}
              openOnHover
              render={
                <Button className="group/part mx-0.5 flex flex-none" shape="round" variant="bare" />
              }
            >
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-item-picked ps-1.5 pe-2 text-body font-medium text-foreground group-data-fold-mate-name/pill:pe-1.5">
                {mateFace(20, crewmate)}
                {/* Its ⌄ goes with its name, as the Mate's does. */}
                <span className="group-data-fold-mate-name/pill:hidden">{crewmate.name}</span>
                <ChevronDownIcon
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground group-data-fold-mate-name/pill:hidden"
                />
              </span>
            </PopoverTrigger>
            {crewsPopup("start")}
          </Popover>
        )}
      </Reveal>
    </>
  );

  // The side panel's press, the Mate's group's last: a menu under it, or on a phone a sheet of
  // finger-sized rows. Off a conversation it still stands, dimmed and opening nothing, so switching
  // views never moves the pill.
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

  const projectSlot = partOf("project");
  const mateSlot = partOf("mate");
  return (
    <div
      className="pointer-events-none flex min-w-0 flex-1 items-center justify-center px-2"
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
        {project === null || projectSlot === undefined ? null : projectPart(project, projectSlot)}
        {mate === null || mateSlot === undefined ? null : (
          <>
            {projectSlot === undefined ? null : <Crumb />}
            {matePart(mate, mateSlot)}
            {crewParts}
            <span className="flex flex-none" data-app-bar-panel="">
              {panelPart}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
