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
  Suspense,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";

import { createPortal } from "react-dom";

import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { MateFace } from "../primitives";

import { SheetGrab } from "~/components/ui/sheet";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { WorkSheetDock, WorkSheetDockProvider } from "./workSheetDock";
import type { ReviewQueueLine } from "./ZeropsReviewSurface";
import { appLazy } from "~/lib/appChunks";

/** The queue's steps (`ZeropsReviewSurface.tsx`) load with the first review shown: the always-mounted dialog reads this file's constants without them. */
const ReviewQueueSteps = appLazy(() =>
  import("./ZeropsReviewSurface").then((module) => ({ default: module.ReviewQueueSteps })),
);

/**
 * Where the sheet stands, over the page, which never narrows for it: 12 in from the window's right
 * and foot and clear of the bar over the conversation (76 from the top), 640 wide whichever place
 * opens it and whatever work it shows, and as tall as it says; wide, over the whole conversation
 * from `--work-sheet-left` (where the conversation starts) to the window's right. On a phone it
 * rises from the window's foot instead (`WORK_SHEET_PHONE`).
 */
export const WORK_SHEET_PLACE = {
  beside:
    "top-[calc(var(--safe-area-top)+76px)] right-3 max-h-[calc(100dvh-88px-var(--safe-area-top))] w-[min(640px,calc(100%-24px))]",
  wide: "top-[calc(var(--safe-area-top)+76px)] right-3 bottom-3 left-[calc(var(--work-sheet-left,0px)+12px)]",
} as const;

/**
 * Any of the work's sheets on a phone: the window's width at its foot, over the keyboard while one
 * is up, its head clear of the status bar and what it covers still in sight over it, its foot clear
 * of the home bar.
 */
export const WORK_SHEET_PHONE =
  "max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-(--keyboard-inset,0px) max-sm:w-full max-sm:max-w-none max-sm:max-h-[calc(var(--app-height)-var(--safe-area-top)-20px)] max-sm:rounded-b-none max-sm:ring-0 max-sm:pb-safe";
/** A sheet read at length stands at its full height there, so nothing it unfolds moves its head. */
export const WORK_SHEET_PHONE_TALL = "max-sm:h-[calc(var(--app-height)-var(--safe-area-top)-20px)]";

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
 * The sheet standing on a page that hosts it itself (the Board's page): fixed at its place over
 * the page, which never moves for it, at the right edge or wide as its reader asks (`wide`, the
 * host's). The page stays in use around it: another row picked shows that work in it, and a press
 * on the page's bare ground closes it (`BoardPage`). It arrives
 * as the review's dialog does, a few pixels from the right and a fade (only the fade under reduced
 * motion), at the same place (`WORK_SHEET_PLACE`). On a phone it rises over the page under a scrim,
 * as that dialog does, over the whole app rather than inside its page.
 */
export function WorkSheetCard({
  label,
  wide,
  onClose,
  children,
}: {
  readonly label: string;
  /** Closes it from a phone's bar and scrim; without it they are not drawn. */
  readonly onClose?: (() => void) | undefined;
  /** Its width and its toggle (`useWorkSheetWide`). */
  readonly wide: ReviewWide;
  readonly children: ReactNode;
}) {
  const phone = useMediaQuery("max-sm");
  const card = (
    <div
      aria-label={label}
      className={cn(
        "fixed z-40 transition-[opacity,translate] duration-260 ease-out-strong starting:opacity-0 max-sm:z-50 max-sm:motion-safe:starting:translate-y-full sm:motion-safe:starting:translate-x-3",
        WORK_SHEET_CARD,
        WORK_SHEET_PLACE[wide.wide ? "wide" : "beside"],
        WORK_SHEET_PHONE,
        WORK_SHEET_PHONE_TALL,
      )}
      data-board-sheet=""
      role="region"
      style={
        wide.wide
          ? ({ "--work-sheet-left": `${String(conversationLeft())}px` } as CSSProperties)
          : undefined
      }
    >
      {phone && onClose !== undefined ? <SheetGrab onClose={onClose} /> : null}
      <ReviewWideContext.Provider value={wide}>{children}</ReviewWideContext.Provider>
    </div>
  );
  if (!phone) return card;
  return createPortal(
    <>
      <div
        aria-hidden="true"
        className="sheet-scrim fixed inset-0 z-50 transition-opacity duration-260 ease-out-strong starting:opacity-0"
        onClick={onClose}
      />
      {card}
    </>,
    document.body,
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

/**
 * Who asked for a piece of work, in its sheet's title row (`WorkCardSheetProps.by`): their 16 px
 * face, then "You" or their name.
 */
export function WorkSheetAskedBy({
  face,
  words,
}: {
  readonly face: ReactNode;
  readonly words: string;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5" data-work-asker={words}>
      {face}
      <Text className="truncate" render={<span />} variant="meta">
        {words}
      </Text>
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
          <span className="min-w-0 text-pretty text-foreground">{moment.words}</span>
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
        {frame === "page" ? (
          // A change's own page has no close or walk, yet its ··· holds what ends the work (Drop).
          menu === undefined || menu.length === 0 ? null : (
            <span className="-me-2 -mt-0.5 flex shrink-0 items-center">
              <WorkMenu items={menu} />
            </span>
          )
        ) : (
          <span className="-me-2 -mt-0.5 flex shrink-0 items-center gap-0.5">
            {walk === undefined ? null : (
              <Suspense fallback={null}>
                <ReviewQueueSteps queue={walk} />
              </Suspense>
            )}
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
              <Button
                aria-label="Close"
                className="max-sm:in-[[data-slot=sheet-grab]~*]:hidden"
                onClick={onClose}
                size="icon-sm"
                variant="ghost-muted"
              >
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
  /** Before its title, what it follows from: a release's running version and its →. */
  readonly lead?: ReactNode;
  readonly title: string;
  /** Its title as drawn, where it sets a name apart (a release's version); `title` is its text. */
  readonly titleWords?: ReactNode;
  readonly titleId?: string | undefined;
  /** Its title, which takes the focus as a page opens the sheet, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  /** Its title as a field, where its words are being edited: it stands in the title's place. */
  readonly titleField?: ReactNode;
  /** Where it sits, over its title: on its own page its trail, in a sheet its project's press. */
  readonly trail?: ReactNode;
  /** In its title row, at its right before its ··· and ×: who asked for it, their face and name. */
  readonly by?: ReactNode;
  /** Under its title, the running app it is of: a release's service links, a tile each. */
  readonly sites?: ReactNode;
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
  /** Under the folds, past a rule: where it leads on (a release's Board). */
  readonly base?: ReactNode;
}

/**
 * The folds under a card sheet's steps: a heading 4 px over what it opens, which stands in line
 * with the heading's words, and holds 8 px past the sheet's edge for a row's lit ground, which it
 * would clip; an open fold keeps 16 px under it, a closed one none, so closed
 * headings stand at one even pitch.
 */
const CARD_FOLDS =
  "[&_section>[data-slot=section-header]]:mb-0 [&_section>[data-slot=collapsible-panel]]:-me-2 [&_section>[data-slot=collapsible-panel]]:ps-5.5 [&_section>[data-slot=collapsible-panel]]:pe-2 [&_section>[data-slot=collapsible-panel][data-open]]:mt-1 [&_section:has(>[data-slot=collapsible-panel][data-open]):not(:last-child)]:pb-4";

/**
 * A piece of work's sheet: its card in the chat in its expanded mode, a change's and a task's with
 * no Draft yet alike. Its head is the card's at the sheet's scale — `#N` (the Board's mark before
 * a Draft), the title in up to three lines, ··· and × last — with the card's path and
 * what it includes or is built on under it; the card's line grows into this version's steps, in no
 * box and under no heading, all on one 24 px edge; the folds stand under a rule. The whole sheet
 * scrolls as one, so what changed and the brief are never squeezed out by its steps; the reader's
 * presses stand under it, in the dock at the sheet's foot (`WorkSheetDock`), in sight however far
 * it is scrolled. On its own page they stand on their step.
 */
export function WorkCardSheet({
  frame = "sheet",
  number,
  lead,
  title,
  titleWords,
  titleId,
  headingRef,
  titleField,
  trail,
  by,
  sites,
  back,
  card,
  walk,
  menu = [],
  onExpand,
  onClose,
  foot,
  aside,
  children,
  base,
}: WorkCardSheetProps) {
  const Title = frame === "page" ? "h1" : "h2";
  const page = frame === "page";
  const phone = useMediaQuery("max-sm") && !page;
  const [dock, setDock] = useState<HTMLElement | null>(null);
  // What a press is answered with (a refusal, a Drop to confirm) stands over the folds, which may
  // have scrolled it out of sight; what the sheet opens with stays where it is.
  const said = useRef<HTMLDivElement | null>(null);
  const answers = !page && foot !== undefined;
  const answered = useRef(answers);
  useEffect(() => {
    if (answers && !answered.current)
      said.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    answered.current = answers;
  }, [answers]);
  const items: ReadonlyArray<WorkSheetMenuItem> =
    // A phone's sheet has the window's width: nothing opens it wider.
    onExpand === undefined || page || phone
      ? menu
      : [
          { label: frame === "wide" ? "Back to the side" : "Open wide", onPress: onExpand },
          ...menu,
        ];
  const edge = page ? "" : "px-6 max-sm:px-4";
  const column = (
    <>
      {/* One rhythm: what belongs together stands 16 px apart, the way back 8 over the title it
          leads from, and a group 32 from the one before it. What follows the title and what
          follows the tiles are groups by their place, so their 32 is held here; a card that goes
          on to another group (its steps under its path) adds 16 over it. */}
      <div
        className={cn(
          "grid min-w-0 flex-none gap-4 pb-8 [&>[data-work-sheet-sites]+*]:mt-4 [&>[data-work-sheet-title]+*]:mt-4",
          page ? "" : "pt-5 max-sm:pb-6 max-sm:in-[[data-slot=sheet-grab]~*]:pt-1.5",
          edge,
          WALK_IN,
        )}
        data-queue-in={walk?.arrived}
        data-work-sheet-head=""
      >
        {trail === undefined ? null : (
          <div className={cn("flex min-w-0", !page && "-mb-2 -ms-2.5")}>{trail}</div>
        )}
        {back === undefined ? null : (
          <div className="-mb-2 -ms-2.5 flex min-w-0">
            <Button data-review-back="" onClick={back.onPress} size="sm" variant="ghost-muted">
              <ArrowLeftIcon aria-hidden="true" />
              {back.label}
            </Button>
          </div>
        )}
        <div className="grid min-w-0 gap-1.5" data-work-sheet-title="">
          <div className="flex min-w-0 items-start gap-2">
            {number === undefined ? null : <span className="flex h-7 items-center">{number}</span>}
            {lead === undefined ? null : (
              <span className="flex h-7 shrink-0 items-center gap-1.5">{lead}</span>
            )}
            {titleField === undefined ? null : <span className="min-w-0 flex-1">{titleField}</span>}
            <span className="min-w-0 flex-1" hidden={titleField !== undefined}>
              <Title
                className="m-0 line-clamp-3 min-w-0 text-title font-semibold text-balance wrap-anywhere text-foreground outline-none"
                id={titleId}
                ref={headingRef}
                tabIndex={-1}
              >
                {titleWords ?? title}
              </Title>
            </span>
            {by === undefined ? null : (
              <span className="flex h-7 max-w-[40%] min-w-0 shrink-0 items-center">{by}</span>
            )}
            {page ? (
              // A change's own page has no close or walk, yet its ··· holds what ends the work (Drop).
              items.length === 0 ? null : (
                <span className="-me-2 flex h-7 shrink-0 items-center">
                  <WorkMenu items={items} />
                </span>
              )
            ) : (
              <span className="-me-2 flex h-7 shrink-0 items-center gap-0.5">
                {walk === undefined ? null : (
                  <Suspense fallback={null}>
                    <ReviewQueueSteps queue={walk} />
                  </Suspense>
                )}
                {items.length === 0 ? null : <WorkMenu items={items} />}
                {onClose === undefined ? null : (
                  // A phone's sheet closes by its bar.
                  <span className="contents max-sm:in-[[data-slot=sheet-grab]~*]:hidden">
                    <HeadPress label="Close" onPress={onClose} tip="Close · Esc">
                      <XIcon aria-hidden="true" />
                    </HeadPress>
                  </span>
                )}
              </span>
            )}
          </div>
        </div>
        {/* With nothing drawn in it (a seat not read yet) it takes no room. */}
        {sites === undefined ? null : (
          <div className="grid min-w-0 empty:hidden" data-work-sheet-sites="">
            {sites}
          </div>
        )}
        <WorkSheetDockProvider value={dock}>{card}</WorkSheetDockProvider>
        {/* Its height its own: the sheet never squeezes it while it opens or closes; with nothing
            to say it takes no room. */}
        <div
          ref={said}
          className="min-w-0 [&:not(:has([data-work-sheet-foot]:not(:empty)))]:hidden"
        >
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
          "grid min-w-0 flex-none gap-1 border-t border-rule pt-6 pb-5 *:min-w-0 empty:hidden",
          edge,
          CARD_FOLDS,
          WALK_IN,
        )}
        data-queue-in={walk?.arrived}
        data-work-sheet-folds=""
      >
        {children}
      </div>
      {base === undefined ? null : (
        <div className={cn("flex-none border-t border-rule py-2", page ? "" : "px-3")}>{base}</div>
      )}
    </>
  );
  const scrolls =
    "scrollbar-gutter-stable min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain";
  if (frame === "wide" && aside !== undefined)
    return (
      <div
        className="flex min-h-0 min-w-0 flex-auto [--mark-ground:var(--color-card)]"
        data-zerops-surface="work-sheet"
      >
        <div className="flex min-h-0 w-118 shrink-0 flex-col border-e border-rule">
          <div className={cn("flex flex-auto flex-col", scrolls)}>{column}</div>
          <WorkSheetDock ref={setDock} />
        </div>
        <div className={cn("min-w-0 flex-auto px-6 pt-1 pb-6", scrolls)}>{aside}</div>
      </div>
    );
  const scroller = (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-col [--mark-ground:var(--color-card)]",
        page ? "" : scrolls,
        !page && "flex-auto",
      )}
      data-zerops-surface="work-sheet"
    >
      {column}
    </div>
  );
  if (page) return scroller;
  return (
    <>
      {scroller}
      <WorkSheetDock ref={setDock} />
    </>
  );
}
