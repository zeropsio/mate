/**
 * The one sheet of a piece of work, task and Draft together: its title with the work's own
 * presses (the walk through Drafts ready at once, ··· with what ends it, Expand, ×), its five-stop
 * line, who has it, then Now — the same process block its card in the chat draws — and under it
 * the folds: What changed, Files, Checks, Versions, Pieces, Brief, History.
 *
 * The title, the line and Now stay put while the folds scroll under them, so the reader's press
 * never scrolls away. Wide, it stands over the whole conversation with Now and the folds in a
 * column beside what `aside` holds (the Files). A piece of a crew's task has no line of its own:
 * its holders row names it ("Piece 2/4").
 *
 * It draws what it is handed; the reads, the steps and what each press does are its caller's.
 */
import { ArrowLeftIcon, CircleCheckIcon, EllipsisIcon, Maximize2Icon, XIcon } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";

import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";

import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Stops, type StopsTone } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { SIBLING_COLUMN_MIN_WIDTH } from "../../RightPanelShell";

import { MateFace } from "../primitives";

import { ReviewQueueSteps, type ReviewQueueLine } from "./ZeropsReviewSurface";

/**
 * Where the sheet stands: beside what opened it, 12 in from the window's right and foot and clear
 * of the bar over the conversation (76 from the top), 640 wide and as tall as it says; wide, over
 * the whole conversation from `--work-sheet-left` (where the conversation starts) to the window's
 * right. On a phone it takes the window's width.
 */
export const WORK_SHEET_PLACE = {
  beside:
    "top-19 right-3 max-h-[calc(100dvh-88px)] w-[min(640px,calc(100%-24px))] max-sm:top-[max(8px,env(safe-area-inset-top))] max-sm:right-2 max-sm:w-[calc(100%-16px)]",
  wide: "top-19 right-3 bottom-3 left-[calc(var(--work-sheet-left,0px)+12px)] max-sm:top-[max(8px,env(safe-area-inset-top))] max-sm:right-2 max-sm:left-2",
} as const;

/** The sheet's own ground: the review's card, raised over the page. */
export const WORK_SHEET_CARD =
  "flex flex-col overflow-hidden rounded-sheet bg-card text-foreground shadow-(--zerops-shadow-dialog) ring-1 ring-foreground/10 outline-none";

/**
 * The room a sheet standing beside the page takes from it, as the page's right margin: its 640
 * and its 12 from the window's right. The page narrows by it and centres what it holds in what is
 * left, so nothing it holds stands under the sheet (P4, P9).
 */
export const WORK_SHEET_ROOM = "mr-[652px]";
const WORK_SHEET_ROOM_PX = 652;

/** The sheet's width, the reader's to change: beside, or wide over the conversation. */
export interface ReviewWide {
  readonly wide: boolean;
  readonly toggle: () => void;
}

export const ReviewWideContext = createContext<ReviewWide | null>(null);

/** The sheet's width and its toggle; none where nothing hosts it as a sheet (a change's own page). */
export function useReviewWide(): ReviewWide | null {
  return useContext(ReviewWideContext);
}

/**
 * A sheet's width for one piece of work at a time: each work it shows opens beside, unless it
 * opens wide (a link to its wide look).
 */
export function useWorkSheetWide(work: string | null, opensWide = false): ReviewWide {
  const [wideFor, setWideFor] = useState<string | null>(opensWide ? work : null);
  const wide = work !== null && wideFor === work;
  return useMemo(() => ({ wide, toggle: () => setWideFor(wide ? null : work) }), [wide, work]);
}

/**
 * Whether the review's sheet stands beside the page and still needs its room from it: the
 * provider's answer (`useReviewSheet`), until the page that gives it (`ReviewRoomGiven`).
 */
export const ReviewRoomContext = createContext(false);

/** Whether this page gives the review's sheet its room (`WORK_SHEET_ROOM`). */
export function useReviewRoom(): boolean {
  return useContext(ReviewRoomContext);
}

/** The page that gave the review's sheet its room: nothing inside it gives it again. */
export function ReviewRoomGiven({ children }: { readonly children: ReactNode }) {
  return <ReviewRoomContext value={false}>{children}</ReviewRoomContext>;
}

/** The pages beside the menu (the conversation, the Board's page) stand in the sidebar's inset. */
function pageWidth(): number {
  return (
    document.querySelector("[data-slot=sidebar-inset]")?.getBoundingClientRect().width ??
    window.innerWidth
  );
}

/**
 * Whether an open sheet stands beside the page rather than over it: beside, not wide, where the
 * page keeps what the right panel keeps its neighbour (`SIBLING_COLUMN_MIN_WIDTH`) beside it. There
 * it is a sheet among the page's parts — nothing dims, the page stays in use — and its host gives
 * it its room (`WORK_SHEET_ROOM`); over the page otherwise, as a phone or a narrow window has it.
 */
export function useWorkSheetBeside(open: boolean, wide: boolean): boolean {
  const asked = open && !wide;
  const subscribe = useCallback(
    (changed: () => void) => {
      if (!asked) return () => undefined;
      const inset = document.querySelector("[data-slot=sidebar-inset]");
      const observer = inset === null ? null : new ResizeObserver(changed);
      if (inset !== null) observer?.observe(inset);
      window.addEventListener("resize", changed);
      return () => {
        observer?.disconnect();
        window.removeEventListener("resize", changed);
      };
    },
    [asked],
  );
  const fits = useSyncExternalStore(
    subscribe,
    () => asked && pageWidth() - WORK_SHEET_ROOM_PX >= SIBLING_COLUMN_MIN_WIDTH,
    () => false,
  );
  return asked && fits;
}

/** Where the conversation starts: the wide sheet's left edge. */
export function conversationLeft(): number {
  return document.querySelector("[data-slot=sidebar-inset]")?.getBoundingClientRect().left ?? 0;
}

/**
 * The sheet standing on a page that hosts it itself (the Board's page): fixed at its place, beside
 * or wide as its reader asks (`wide`, the host's: beside, it takes the page's room). It stands
 * among the page's parts, never over them as a dialog does. The review's dialog stands it at the
 * same place (`WORK_SHEET_PLACE`).
 */
export function WorkSheetCard({
  label,
  wide,
  children,
}: {
  readonly label: string;
  /** Its width and its toggle (`useWorkSheetWide`). */
  readonly wide: ReviewWide;
  readonly children: ReactNode;
}) {
  return (
    <div
      aria-label={label}
      className={cn("fixed z-40", WORK_SHEET_CARD, WORK_SHEET_PLACE[wide.wide ? "wide" : "beside"])}
      role="region"
      style={
        wide.wide
          ? ({ "--work-sheet-left": `${String(conversationLeft())}px` } as CSSProperties)
          : undefined
      }
    >
      <ReviewWideContext.Provider value={wide}>{children}</ReviewWideContext.Provider>
    </div>
  );
}

/** A crew among the sheet's holders: its lead's face and its builders', each over the last's edge. */
export function WorkSheetCrew({ crew }: { readonly crew: ProcessCrew }) {
  const faces = [...(crew.lead === undefined ? [] : [crew.lead]), ...crew.builders];
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex shrink-0 items-center -space-x-0.75" />}>
        {faces.map((mate) => (
          <MateFace key={mate.id} shape={mate.shape} size={16} state="idle" tint={mate.tint} />
        ))}
      </TooltipTrigger>
      <TooltipPopup>{crew.name}</TooltipPopup>
    </Tooltip>
  );
}

/** Every check passed: its mark and how many, where the Checks fold counts them. */
export function WorkSheetChecksPassed({ count }: { readonly count: number }) {
  return (
    <span
      aria-label={`${String(count)} passed`}
      className="inline-flex items-center gap-1 text-caption font-normal text-muted-foreground tabular-nums"
    >
      <CircleCheckIcon aria-hidden="true" className="size-3.5 shrink-0 text-status-ok" />
      {count}
    </span>
  );
}

/** What happened to the work, oldest first, each moment with when: its History fold. */
export function WorkSheetHistory({
  moments,
}: {
  readonly moments: ReadonlyArray<{ readonly words: string; readonly at: string }>;
}) {
  return (
    <ol className="m-0 grid list-none gap-1.5 p-0">
      {moments.map((moment, index) => (
        <li
          className="flex min-w-0 items-baseline justify-between gap-4 text-line leading-5"
          key={`${moment.words}:${String(index)}`}
        >
          <span className="min-w-0 truncate text-foreground">{moment.words}</span>
          <Text className="shrink-0" render={<span />} variant="meta">
            {moment.at}
          </Text>
        </li>
      ))}
    </ol>
  );
}

/** What ends the work, in its ··· menu: Drop, Stop, Put back. */
export interface WorkSheetMenuItem {
  readonly label: string;
  /** What happens on click, one sentence. */
  readonly tip?: string | undefined;
  readonly destructive?: boolean | undefined;
  readonly onPress: () => void;
}

export interface WorkSheetProps {
  /** `sheet` beside what opened it, `wide` over the whole conversation, `page` at its own address. */
  readonly frame?: "sheet" | "wide" | "page";
  readonly title: string;
  /** In place of the title while it is edited: its field. */
  readonly titleField?: ReactNode;
  readonly titleId?: string | undefined;
  /** On its own page: where it sits, over its title. */
  readonly trail?: ReactNode;
  /** Stepped into from another review (a release's change): the way back to it. */
  readonly back?: { readonly label: string; readonly onPress: () => void } | undefined;
  /** The title takes the focus as the sheet opens, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  /** The five stops, lit at the work's; absent on a piece. */
  readonly line?:
    | {
        readonly stops: ReadonlyArray<string>;
        readonly at: number;
        readonly tone: StopsTone;
        readonly pulse?: boolean | undefined;
      }
    | undefined;
  /** Who has it: its Mate's face, its crew's, its number as a chip, who put it. */
  readonly holders?: ReactNode;
  /** Several Drafts ready at once: "1/2" and the steps between them. */
  readonly walk?: ReviewQueueLine | undefined;
  readonly menu?: ReadonlyArray<WorkSheetMenuItem> | undefined;
  /** Opens it wide, or back to the side. */
  readonly onExpand?: (() => void) | undefined;
  readonly onClose?: (() => void) | undefined;
  /** Now: the work's process block, or a task's Take. */
  readonly now?: ReactNode;
  /** Said under Now: a refusal, a Drop to confirm. */
  readonly nowFoot?: ReactNode;
  /** Wide, what stands beside the column: the Files. */
  readonly aside?: ReactNode;
  /** A task nobody has: its labelled parts (Brief, Now with Take, History) in place of Now and folds. */
  readonly parts?: ReactNode;
  /** The folds, in their order, close under each other. */
  readonly children?: ReactNode;
}

/**
 * Drafts walked through: the next one's head, Now and folds come in from the side it was stepped
 * to; a quicker step takes over from wherever this one is. Reduced motion keeps only the fade.
 */
const WALK_IN =
  "data-queue-in:transition-[opacity,translate] data-queue-in:duration-200 data-queue-in:ease-out-strong data-queue-in:starting:opacity-0 motion-safe:data-[queue-in=next]:starting:translate-x-3 motion-safe:data-[queue-in=previous]:starting:-translate-x-3";

/** A head's quiet press with its one sentence. */
function HeadPress({
  label,
  tip,
  onPress,
  children,
}: {
  readonly label: string;
  readonly tip?: string | undefined;
  readonly onPress: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button aria-label={label} onClick={onPress} size="icon-sm" variant="ghost-muted" />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup>{tip ?? label}</TooltipPopup>
    </Tooltip>
  );
}

function WorkMenu({ items }: { readonly items: ReadonlyArray<WorkSheetMenuItem> }) {
  return (
    <Menu>
      <MenuTrigger render={<Button aria-label="More" size="icon-sm" variant="ghost-muted" />}>
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        {items.map((item) => (
          <MenuItem
            key={item.label}
            onClick={item.onPress}
            variant={item.destructive === true ? "destructive" : "default"}
          >
            {item.label}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

export function WorkSheet({
  frame = "sheet",
  title,
  titleField,
  titleId,
  trail,
  back,
  headingRef,
  line,
  holders,
  walk,
  menu,
  onExpand,
  onClose,
  now,
  nowFoot,
  aside,
  parts,
  children,
}: WorkSheetProps) {
  const Title = frame === "page" ? "h1" : "h2";
  const wide = frame === "wide" && aside !== undefined;
  const head = (
    <header
      className={cn(
        "grid flex-none gap-3.5 pb-4",
        frame === "page" ? "" : "border-b border-rule px-6 pt-4.5 max-sm:px-4",
        WALK_IN,
      )}
      data-queue-in={walk?.arrived}
      data-work-sheet-head=""
    >
      {frame === "page" && trail !== undefined ? <div className="flex min-w-0">{trail}</div> : null}
      {back === undefined ? null : (
        <div className="-mb-2 -ms-2.5 flex min-w-0">
          <Button data-review-back="" onClick={back.onPress} size="sm" variant="ghost-muted">
            <ArrowLeftIcon aria-hidden="true" />
            {back.label}
          </Button>
        </div>
      )}
      <div className="flex min-w-0 items-start gap-2">
        {titleField === undefined ? null : <span className="min-w-0 flex-1">{titleField}</span>}
        <Title
          hidden={titleField !== undefined}
          className="m-0 line-clamp-3 min-w-0 flex-1 text-title font-semibold text-balance wrap-anywhere text-foreground outline-none"
          id={titleId}
          ref={headingRef}
          tabIndex={-1}
        >
          {title}
        </Title>
        {frame === "page" ? null : (
          <span className="-me-2 -mt-0.5 flex shrink-0 items-center gap-0.5">
            {walk === undefined ? null : <ReviewQueueSteps queue={walk} />}
            {menu === undefined || menu.length === 0 ? null : <WorkMenu items={menu} />}
            {onExpand === undefined ? null : (
              <HeadPress
                label={frame === "wide" ? "Back to the side" : "Open wide"}
                onPress={onExpand}
              >
                <Maximize2Icon aria-hidden="true" />
              </HeadPress>
            )}
            {onClose === undefined ? null : (
              <Button aria-label="Close" onClick={onClose} size="icon-sm" variant="ghost-muted">
                <XIcon aria-hidden="true" />
              </Button>
            )}
          </span>
        )}
      </div>
      {line === undefined ? null : (
        <Stops
          at={line.at}
          labelled
          pulse={line.pulse === true}
          stops={line.stops}
          tone={line.tone}
        />
      )}
      {holders === undefined ? null : (
        <div className="flex min-w-0 items-center gap-2.5">{holders}</div>
      )}
    </header>
  );
  const nowZone =
    now === undefined && nowFoot === undefined ? null : (
      <section
        className={cn(
          "grid min-w-0 flex-none gap-3 pb-5",
          frame === "page" ? "pt-4.5" : "border-b border-rule px-6 pt-4.5 max-sm:px-4",
          WALK_IN,
        )}
        data-queue-in={walk?.arrived}
        data-work-sheet-now=""
      >
        <Text render={<h3 />} variant="label">
          Now
        </Text>
        {now}
        {nowFoot}
      </section>
    );
  const folds = (
    <div
      className={cn(
        "grid min-w-0 grid-cols-1 content-start gap-6 *:min-w-0 empty:hidden",
        frame === "page"
          ? "pt-5"
          : "scrollbar-gutter-stable min-h-0 flex-auto overflow-x-hidden overflow-y-auto overscroll-contain px-6 pt-4.5 pb-5 max-sm:px-4",
        WALK_IN,
      )}
      data-queue-in={walk?.arrived}
      data-work-sheet-folds=""
    >
      {parts}
      <div className="grid min-w-0 gap-1 empty:hidden">{children}</div>
    </div>
  );
  if (wide)
    return (
      <div className="flex min-h-0 min-w-0 flex-auto" data-zerops-surface="work-sheet">
        <div className="flex min-h-0 w-118.75 shrink-0 flex-col border-e border-rule">
          {head}
          {nowZone}
          {folds}
        </div>
        <div className="scrollbar-gutter-stable min-h-0 min-w-0 flex-auto overflow-y-auto overscroll-contain px-6 pt-1 pb-6">
          {aside}
        </div>
      </div>
    );
  return (
    <div className="flex min-h-0 min-w-0 flex-col" data-zerops-surface="work-sheet">
      {head}
      {nowZone}
      {folds}
    </div>
  );
}
