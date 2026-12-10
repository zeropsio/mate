/**
 * The sheets of a piece of work. A change's and a Board task's (`WorkCardSheet`): its card in the
 * chat in its expanded mode — the card's head and path at the sheet's scale, its line grown into
 * this version's steps — then the folds: Description, Files, Checks, Versions, Brief for a change;
 * Description, Pieces, Brief, History for a task with no Draft; it scrolls as one. A crew piece's
 * (`WorkSheet`): its title with its own presses (··· with what ends it, Expand, ×), who builds it,
 * then Now — its steps — and under it the folds; its title and Now stay put while the
 * folds scroll under them.
 *
 * Wide, either stands over the whole conversation with its column beside what `aside` holds (the
 * Files). Each draws what it is handed; the reads, the steps and what each press does are its
 * caller's.
 */
import { ArrowLeftIcon, CircleCheckIcon, EllipsisIcon, Maximize2Icon, XIcon } from "lucide-react";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";

import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { MateFace } from "../primitives";

import { SheetBarContext } from "./SheetBar";
import { ReviewQueueSteps, type ReviewQueueLine } from "./ZeropsReviewSurface";

/**
 * Where the sheet stands, over the page, which never narrows for it: 12 in from the window's right
 * and foot and clear of the bar over the conversation (76 from the top), 640 wide whichever place
 * opens it and whatever work it shows, and as tall as it says; wide, over the whole conversation
 * from `--work-sheet-left` (where the conversation starts) to the window's right. On a phone it
 * takes the window's width.
 */
export const WORK_SHEET_PLACE = {
  beside:
    "top-19 right-3 max-h-[calc(100dvh-88px)] w-[min(640px,calc(100%-24px))] max-sm:top-[max(8px,env(safe-area-inset-top))] max-sm:right-2 max-sm:w-[calc(100%-16px)]",
  wide: "top-19 right-3 bottom-3 left-[calc(var(--work-sheet-left,0px)+12px)] max-sm:top-[max(8px,env(safe-area-inset-top))] max-sm:right-2 max-sm:left-2",
} as const;

/** The sheet's own ground: the review's card, raised over the page. */
export const WORK_SHEET_CARD =
  "flex flex-col overflow-hidden rounded-sheet bg-card text-foreground shadow-(--zerops-shadow-dialog) ring-1 ring-foreground/10 outline-none";

/** The sheet's width, the reader's to change: at the page's right edge, or wide over the conversation. */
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
 * A sheet's width for one piece of work at a time: each work it shows opens at the right edge,
 * unless it opens wide (a link to its wide look).
 */
export function useWorkSheetWide(work: string | null, opensWide = false): ReviewWide {
  const [wideFor, setWideFor] = useState<string | null>(opensWide ? work : null);
  const wide = work !== null && wideFor === work;
  return useMemo(() => ({ wide, toggle: () => setWideFor(wide ? null : work) }), [wide, work]);
}

/** Where the conversation starts: the wide sheet's left edge. */
export function conversationLeft(): number {
  return document.querySelector("[data-slot=sidebar-inset]")?.getBoundingClientRect().left ?? 0;
}

/**
 * The Board's panel: the whole height of the window at its right edge, 28 rem wide, its page
 * standing beside it; on a phone the whole screen. Its sheet stands in it as a panel
 * (`WorkCardSheet`): `#N` and × over a column that scrolls, the reader's presses in a bar pinned
 * at its foot.
 */
const WORK_SHEET_PANEL =
  "fixed inset-y-0 end-0 z-50 flex w-112 max-w-full flex-col border-s border-border bg-popover text-foreground outline-none max-sm:inset-x-0 max-sm:w-full";

/** A sheet stands in the Board's panel (`WorkSheetCard`), not over a conversation. */
const WorkSheetPanelContext = createContext(false);

/**
 * The sheet standing on a page that hosts it itself (the Board's page): its panel at the right
 * edge (`WORK_SHEET_PANEL`), or wide over the page as its reader asks (`wide`, the host's). The
 * page stays in use beside it: another row picked shows that work in it. It arrives a few pixels
 * from the right and a fade (only the fade under reduced motion).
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
      className={cn(
        "fixed z-40 transition-[opacity,translate] duration-260 ease-out-strong starting:opacity-0 motion-safe:starting:translate-x-3",
        wide.wide ? [WORK_SHEET_CARD, WORK_SHEET_PLACE.wide] : WORK_SHEET_PANEL,
      )}
      data-page-panel={wide.wide ? undefined : ""}
      role="region"
      style={
        wide.wide
          ? ({ "--work-sheet-left": `${String(conversationLeft())}px` } as CSSProperties)
          : undefined
      }
    >
      <ReviewWideContext.Provider value={wide}>
        <WorkSheetPanelContext.Provider value={!wide.wide}>
          {children}
        </WorkSheetPanelContext.Provider>
      </ReviewWideContext.Provider>
    </div>
  );
}

/** A crew's faces: its lead's and its builders', each over the last's edge. */
export function WorkSheetCrewFaces({ crew }: { readonly crew: ProcessCrew }) {
  const faces = [...(crew.lead === undefined ? [] : [crew.lead]), ...crew.builders];
  return (
    <span className="flex shrink-0 items-center -space-x-0.75">
      {faces.map((mate) => (
        <MateFace key={mate.id} shape={mate.shape} size={16} state="idle" tint={mate.tint} />
      ))}
    </span>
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
  readonly titleId?: string | undefined;
  /** On its own page: where it sits, over its title. */
  readonly trail?: ReactNode;
  /** Stepped into from another review (a release's change): the way back to it. */
  readonly back?: { readonly label: string; readonly onPress: () => void } | undefined;
  /** Who has it and what it is: its Mate or crew, its number as a chip, who put it. */
  readonly holders?: ReactNode;
  /** Several Drafts ready at once: "1/2" and the steps between them. */
  readonly walk?: ReviewQueueLine | undefined;
  readonly menu?: ReadonlyArray<WorkSheetMenuItem> | undefined;
  /** Opens it wide, or back to the side. */
  readonly onExpand?: (() => void) | undefined;
  readonly onClose?: (() => void) | undefined;
  /**
   * The work's steps, or a task's Take, straight under the head: the card's line grown into its
   * steps, under no heading of its own.
   */
  readonly now?: ReactNode;
  /** Said under the steps: a refusal, a Drop to confirm. */
  readonly nowFoot?: ReactNode;
  /** Wide, what stands beside the column: the Files. */
  readonly aside?: ReactNode;
  /** The folds, in their order, close under each other. */
  readonly children?: ReactNode;
}

/**
 * Drafts walked through: the next one's head, Now and folds come in from the side it was stepped
 * to; a quicker step takes over from wherever this one is. Reduced motion keeps only the fade.
 */
const WALK_IN =
  "data-queue-in:transition-[opacity,translate] data-queue-in:duration-200 data-queue-in:ease-out-strong data-queue-in:starting:opacity-0 motion-safe:data-[queue-in=next]:starting:translate-x-3 motion-safe:data-[queue-in=previous]:starting:-translate-x-3";

/**
 * A part of the sheet that comes and goes as its work moves (Now, a question, a press): it opens
 * and closes in place as a clip from its top, what stands under it following, and keeps its last
 * words while it closes. Nothing given, nothing drawn; nothing travels where motion is reduced.
 */
export function WorkSheetReveal({ children }: { readonly children: ReactNode }) {
  const shown = children !== null && children !== undefined && children !== false;
  const [kept, setKept] = useState(children);
  if (shown && kept !== children) setKept(children);
  return (
    <Collapsible open={shown}>
      <CollapsiblePanel>{shown ? children : kept}</CollapsiblePanel>
    </Collapsible>
  );
}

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

function WorkMenu({
  items,
  bar = false,
}: {
  readonly items: ReadonlyArray<WorkSheetMenuItem>;
  /** In a panel's foot bar: it opens upward, from the bar's start. */
  readonly bar?: boolean;
}) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button aria-label="More" size={bar ? "icon-md" : "icon-sm"} variant="ghost-muted" />
        }
      >
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align={bar ? "start" : "end"} side={bar ? "top" : "bottom"}>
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
  titleId,
  trail,
  back,
  holders,
  walk,
  menu,
  onExpand,
  onClose,
  now,
  nowFoot,
  aside,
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
        <Title
          className="m-0 line-clamp-3 min-w-0 flex-1 text-title font-semibold text-balance wrap-anywhere text-foreground outline-none"
          id={titleId}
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
      {holders === undefined ? null : (
        <div className="flex min-w-0 items-center gap-2.5">{holders}</div>
      )}
    </header>
  );
  const nowZone = (
    // Its height its own: the sheet's column never squeezes it while it opens or closes.
    <div className="min-w-0 flex-none">
      <WorkSheetReveal>
        {now === undefined && nowFoot === undefined ? null : (
          <section
            className={cn(
              "grid min-w-0 flex-none gap-3 pb-5",
              frame === "page" ? "pt-4.5" : "border-b border-rule px-6 pt-4.5 max-sm:px-4",
              WALK_IN,
            )}
            data-queue-in={walk?.arrived}
            data-work-sheet-now=""
          >
            {now}
            {nowFoot}
          </section>
        )}
      </WorkSheetReveal>
    </div>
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

export interface WorkCardSheetProps {
  /** `sheet` beside what opened it, `wide` over the whole conversation, `page` at its own address. */
  readonly frame?: "sheet" | "wide" | "page";
  /** Its `#N`, before its title. */
  readonly number?: ReactNode;
  readonly title: string;
  /** Its title as drawn, where it sets a name apart (a release's version); `title` is its text. */
  readonly titleWords?: ReactNode;
  readonly titleId?: string | undefined;
  /** Its title, which takes the focus as a page opens the sheet, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  /** Its title as a field, where its words are being edited: it stands in the title's place. */
  readonly titleField?: ReactNode;
  /** On its own page: where it sits, over its title. */
  readonly trail?: ReactNode;
  /** Stepped into from another review (a release's change): the way back to it. */
  readonly back?: { readonly label: string; readonly onPress: () => void } | undefined;
  /**
   * The card expanded under the head (`ChangeCardExpanded`): its path, what it includes or is
   * built on, its line grown into its steps.
   */
  readonly card?: ReactNode;
  /** Several Drafts ready at once: "1/2" and the steps between them. */
  readonly walk?: ReviewQueueLine | undefined;
  readonly menu?: ReadonlyArray<WorkSheetMenuItem> | undefined;
  /** Opens it wide, or back to the side: an item of its ··· menu. */
  readonly onExpand?: (() => void) | undefined;
  readonly onClose?: (() => void) | undefined;
  /** Said under the steps: a refusal, a Drop to confirm, what the steps draw no step for. */
  readonly foot?: ReactNode;
  /** Wide, what stands beside the column: the Files. */
  readonly aside?: ReactNode;
  /** The folds, in their order, close under each other. */
  readonly children?: ReactNode;
}

/**
 * The folds under a card sheet's steps: a heading 4 px over what it opens, which stands in line
 * with the heading's words; an open fold keeps 16 px under it, a closed one none, so closed
 * headings stand at one even pitch.
 */
const CARD_FOLDS =
  "[&_section>[data-slot=section-header]]:mb-0 [&_section>[data-slot=collapsible-panel]]:ps-5.5 [&_section>[data-slot=collapsible-panel][data-open]]:mt-1 [&_section:has(>[data-slot=collapsible-panel][data-open]):not(:last-child)]:pb-4";

/**
 * A piece of work's sheet: its card in the chat in its expanded mode, a change's and a task's with
 * no Draft yet alike. Its head is the card's at the sheet's scale — `#N` (the Board's mark before
 * a Draft), the title in up to three lines, ··· and × last — with the card's path and
 * what it includes or is built on under it; the card's line grows into this version's steps, in no
 * box and under no heading, all on one 24 px edge; the folds stand under a rule. The whole sheet
 * scrolls as one, so what changed and the brief are never squeezed out by its steps.
 */
export function WorkCardSheet({
  frame = "sheet",
  number,
  title,
  titleWords,
  titleId,
  headingRef,
  titleField,
  trail,
  back,
  card,
  walk,
  menu = [],
  onExpand,
  onClose,
  foot,
  aside,
  children,
}: WorkCardSheetProps) {
  const Title = frame === "page" ? "h1" : "h2";
  const page = frame === "page";
  // In the Board's panel its head is `#N` and ×, its ··· stands in the foot bar.
  const panel = useContext(WorkSheetPanelContext) && frame === "sheet";
  const [secondary, setSecondary] = useState<HTMLElement | null>(null);
  const [primary, setPrimary] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ secondary, primary }), [secondary, primary]);
  const items: ReadonlyArray<WorkSheetMenuItem> =
    onExpand === undefined || page
      ? menu
      : [
          { label: frame === "wide" ? "Back to the side" : "Open wide", onPress: onExpand },
          ...menu,
        ];
  const edge = page ? "" : "px-6 max-sm:px-4";
  const column = (
    <>
      <div
        className={cn("grid min-w-0 flex-none gap-3", page ? "pb-6" : "pt-5 pb-6", edge, WALK_IN)}
        data-queue-in={walk?.arrived}
        data-work-sheet-head=""
      >
        {page && trail !== undefined ? <div className="flex min-w-0">{trail}</div> : null}
        {back === undefined ? null : (
          <div className="-mb-1 -ms-2.5 flex min-w-0">
            <Button data-review-back="" onClick={back.onPress} size="sm" variant="ghost-muted">
              <ArrowLeftIcon aria-hidden="true" />
              {back.label}
            </Button>
          </div>
        )}
        <div className="flex min-w-0 items-start gap-2">
          {number === undefined || panel ? null : (
            <span className="flex h-7 items-center">{number}</span>
          )}
          {titleField === undefined ? null : <span className="min-w-0 flex-1">{titleField}</span>}
          <Title
            className="m-0 line-clamp-3 min-w-0 flex-1 text-title font-semibold text-balance wrap-anywhere text-foreground outline-none"
            hidden={titleField !== undefined}
            id={titleId}
            ref={headingRef}
            tabIndex={-1}
          >
            {titleWords ?? title}
          </Title>
          {page || panel ? null : (
            <span className="-me-2 flex h-7 shrink-0 items-center gap-0.5">
              {walk === undefined ? null : <ReviewQueueSteps queue={walk} />}
              {items.length === 0 ? null : <WorkMenu items={items} />}
              {onClose === undefined ? null : (
                <HeadPress label="Close" onPress={onClose} tip="Close · Esc">
                  <XIcon aria-hidden="true" />
                </HeadPress>
              )}
            </span>
          )}
        </div>
        {card}
        {/* Its height its own: the sheet never squeezes it while it opens or closes; with nothing
            to say it takes no room. */}
        <div className="min-w-0 has-[[data-work-sheet-foot]:empty]:hidden">
          <WorkSheetReveal>
            {foot === undefined ? null : (
              <div className="grid min-w-0 gap-3" data-work-sheet-foot="">
                {foot}
              </div>
            )}
          </WorkSheetReveal>
        </div>
      </div>
      <div
        className={cn(
          "grid min-w-0 flex-none gap-1 border-t border-rule pt-4.5 pb-5 *:min-w-0 empty:hidden",
          edge,
          CARD_FOLDS,
          WALK_IN,
        )}
        data-queue-in={walk?.arrived}
        data-work-sheet-folds=""
      >
        {children}
      </div>
    </>
  );
  const scrolls =
    "scrollbar-gutter-stable min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain";
  if (panel)
    return (
      <div
        className="flex h-full min-h-0 min-w-0 flex-col [--mark-ground:var(--color-popover)]"
        data-work-sheet-frame="panel"
        data-zerops-surface="work-sheet"
      >
        <header className="flex min-h-14 flex-none items-center gap-2 border-b border-rule ps-6 pe-4 max-sm:ps-4">
          <span className="flex min-w-0 flex-1 items-center">{number}</span>
          {walk === undefined ? null : <ReviewQueueSteps queue={walk} />}
          {onClose === undefined ? null : (
            <HeadPress label="Close" onPress={onClose} tip="Close · Esc">
              <XIcon aria-hidden="true" />
            </HeadPress>
          )}
        </header>
        <SheetBarContext.Provider value={slots}>
          <div className={cn("flex-auto", scrolls)}>{column}</div>
        </SheetBarContext.Provider>
        {/* The reader's presses, pinned at the foot: ··· at its start, the next act last. With
            nothing to press it takes no room. */}
        <footer
          className="flex-none border-t border-rule bg-popover pb-safe [&:not(:has(button,a))]:hidden"
          data-work-sheet-bar=""
        >
          <div className="flex items-end gap-2 px-4 py-3">
            {items.length === 0 ? null : <WorkMenu bar items={items} />}
            <span className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
              <span className="contents" ref={setSecondary} />
              <span className="contents" ref={setPrimary} />
            </span>
          </div>
        </footer>
      </div>
    );
  if (frame === "wide" && aside !== undefined)
    return (
      <div
        className="flex min-h-0 min-w-0 flex-auto [--mark-ground:var(--color-card)]"
        data-zerops-surface="work-sheet"
      >
        <div className={cn("flex w-118 shrink-0 flex-col border-e border-rule", scrolls)}>
          {column}
        </div>
        <div className={cn("min-w-0 flex-auto px-6 pt-1 pb-6", scrolls)}>{aside}</div>
      </div>
    );
  return (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-col [--mark-ground:var(--color-card)]",
        page ? "" : scrolls,
      )}
      data-zerops-surface="work-sheet"
    >
      {column}
    </div>
  );
}
