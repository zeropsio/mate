/**
 * The review as the work's sheet (D12): 640 wide at the window's right edge, or wide over the
 * conversation (Expand, P57). It stands over the page as a dialog: nothing behind it moves,
 * narrows or dims — the conversation, its side panel and the card it was opened from keep their
 * size and look — so a press outside it closes it and does what it presses there: a card's
 * button behind it acts, as it looks it would, never only closing the sheet.
 *
 * It opens from the right — a short slide and a fade, its touch of scale grown from the thing
 * that was pressed, 260 ms — and closes in 150 ms (R7). Esc closes it, and so does ×.
 * Focus lands on the review itself, never on its one button, so a stray Enter presses nothing
 * (the owner, 2026-10-05: Enter merged); ⌘↵ presses the button while it is safe. Focus goes back
 * to what opened it. Reduced motion keeps only the fade.
 *
 * A review stepped into another one in place — a release's change — takes the first Esc to step
 * back (`useReviewEscape`); the next one closes. A step set aside is `inert`: its button is never
 * the one ⌘↵ presses.
 *
 * It opens whole: a review still reading what it shows holds its entrance (`useReviewHold`) and
 * slides in once it is read, or after `REVIEW_HOLD_MS` at the
 * longest, when what is still read stands in its own shape. It painted in three pieces before: an
 * empty sheet, then a Merge that waited for the files, then the counts (a run 2 follow-up).
 *
 * Base UI's dialog traps focus and answers Esc and a press outside; it locks no scroll and leaves
 * the page behind pressable (`modal="trap-focus"`), which nothing covers. The look is the review's
 * own (`index.css`, "Pass 16 · review"). What is typed in it stays in it: nothing the conversation
 * behind listens for acts on it.
 */
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useLocation } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { gatedPortal } from "~/components/ui/portal-gate";
import { SheetGrab } from "~/components/ui/sheet";
import { useMediaQuery } from "~/hooks/useMediaQuery";

import {
  conversationLeft,
  ReviewWideContext,
  WORK_SHEET_CARD,
  WORK_SHEET_PHONE,
  WORK_SHEET_PHONE_TALL,
  WORK_SHEET_PLACE,
  type ReviewWide,
} from "./WorkSheet";
import { cn } from "~/lib/utils";
import { pipelineOfSearch } from "~/zerops/pipelineSearch";

import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { isField, keyStaysInReview, pressesPrimary, reviewOrigin } from "./reviewKeys.logic";

const ReviewPortal = gatedPortal(DialogPrimitive.Portal);

/**
 * The sheet: the work's (`WORK_SHEET_PLACE`), over the page's right edge and clear of its bar, as
 * tall as what it says and scrolling inside past the window's height; wide, over the whole
 * conversation. Nothing behind it dims: the card it was opened from keeps its full look. Held while
 * what it shows is read (`useReviewHold`), it slides in once, whole, from what opened it: a few
 * pixels and a fade, transitions a press can turn back mid-way; reduced motion keeps the fade. On a
 * phone every one of them rises from the window's foot under a scrim and is dragged back down
 * (`WORK_SHEET_PHONE`, `SheetGrab`).
 */
const SHEET_MOTION =
  "absolute origin-right transition-[opacity,scale,translate,width] duration-260 ease-out-strong data-holding:opacity-0 data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-150 max-sm:motion-safe:data-holding:translate-y-full max-sm:motion-safe:data-starting-style:translate-y-full max-sm:motion-safe:data-ending-style:translate-y-full max-sm:data-ending-style:duration-200 sm:motion-safe:data-holding:translate-x-3 sm:motion-safe:data-holding:scale-99 sm:motion-safe:data-starting-style:translate-x-3 sm:motion-safe:data-starting-style:scale-99 sm:motion-safe:data-ending-style:translate-x-2 sm:motion-safe:data-ending-style:scale-99";
const PHONE_TALL = `${WORK_SHEET_PHONE} ${WORK_SHEET_PHONE_TALL}`;
const SHEET = {
  beside: `pointer-events-auto ${SHEET_MOTION} ${WORK_SHEET_CARD} ${WORK_SHEET_PLACE.beside} ${PHONE_TALL}`,
  wide: `pointer-events-auto ${SHEET_MOTION} ${WORK_SHEET_CARD} ${WORK_SHEET_PLACE.wide} ${PHONE_TALL}`,
  // A list that opens its reviews in place: at the window's right edge, over the bar too, as
  // tall as what it says up to the window's height inside one even margin below the safe area, and
  // wider while it shows one.
  panel: `pointer-events-auto ${SHEET_MOTION} ${WORK_SHEET_CARD} shadow-(--zerops-shadow-panel) top-[calc(var(--safe-area-top)+12px)] right-3 max-h-[calc(100dvh-24px-var(--safe-area-top))] w-120 max-w-[calc(100%-24px)] ${PHONE_TALL}`,
  "panel-detail": `pointer-events-auto ${SHEET_MOTION} ${WORK_SHEET_CARD} shadow-(--zerops-shadow-panel) top-[calc(var(--safe-area-top)+12px)] right-3 max-h-[calc(100dvh-24px-var(--safe-area-top))] w-140 max-w-[calc(100%-24px)] ${PHONE_TALL}`,
  // A release, wherever it is opened: the card the head's Release opens, at its width and under
  // the bar at the right edge, where that card stands.
  card: `pointer-events-auto ${SHEET_MOTION} ${WORK_SHEET_CARD} top-[calc(var(--safe-area-top)+56px)] right-3 max-h-[calc(100dvh-68px-var(--safe-area-top))] w-104 max-w-[calc(100%-24px)] ${WORK_SHEET_PHONE}`,
} as const;

/** The one button, as the surface marks it: whether it is safe, and whether it can be pressed. */
const PRIMARY = "[data-review-primary]";

function primaryOf(popup: HTMLElement | null): HTMLButtonElement | null {
  if (popup === null) return null;
  for (const primary of popup.querySelectorAll<HTMLButtonElement>(PRIMARY)) {
    if (primary.closest("[inert]") === null) return primary;
  }
  return null;
}

/** Answers Esc before the dialog closes: `true` when it stepped back and the dialog stays. */
type ReviewEscape = () => boolean;

/** Puts an Esc answer first, until the returned call takes it away. */
type TakeEscape = (onEscape: ReviewEscape) => () => void;

const ReviewEscapeContext = createContext<TakeEscape | null>(null);

/** Takes Esc first while `onEscape` is given — a step back — and hands it back when it goes. */
export function useReviewEscape(onEscape: ReviewEscape | undefined): void {
  const take = useContext(ReviewEscapeContext);
  useEffect(() => {
    if (take === null || onEscape === undefined) return undefined;
    return take(onEscape);
  }, [onEscape, take]);
}

/** The longest a review's entrance waits for what it shows to be read. */
const REVIEW_HOLD_MS = 600;

/** Holds the entrance until the returned call lets it go. */
type TakeHold = () => () => void;

const ReviewHoldContext = createContext<TakeHold | null>(null);

/**
 * Holds the sheet's entrance while `reading`: it slides in whole once it is not, or once
 * `REVIEW_HOLD_MS` have passed since it opened. A read that starts after the sheet showed holds
 * nothing: what is on screen never leaves it.
 */
export function useReviewHold(reading: boolean): void {
  const take = useContext(ReviewHoldContext);
  // Once shown whole, it is shown: a later read holds nothing.
  const [shown, setShown] = useState(!reading);
  if (!reading && !shown) setShown(true);
  const hold = reading && !shown;
  // Before the first paint, so the sheet never shows a frame before it is held.
  useLayoutEffect(() => {
    if (take === null || !hold) return undefined;
    return take();
  }, [hold, take]);
}

/** The sheet's width, the reader's: at the page's right edge, or wide over the conversation. */
export interface ReviewSheet {
  readonly wide: ReviewWide;
}

/** One review dialog's sheet: each opening starts at the right edge; wide is a look the reader asks for. */
export function useReviewSheet(open: boolean): ReviewSheet {
  const [wide, setWide] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setWide(false);
  }
  const toggle = useMemo<ReviewWide>(
    () => ({ wide, toggle: () => setWide((current) => !current) }),
    [wide],
  );
  return useMemo(() => ({ wide: toggle }), [toggle]);
}

export function ZeropsReviewDialog({
  open,
  sheet,
  onOpenChange,
  onClosed,
  from,
  labelledBy,
  place: placed = "beside",
  children,
}: {
  readonly open: boolean;
  /** Where it stands while it is not wide. */
  readonly place?: Exclude<keyof typeof SHEET, "wide"> | undefined;
  /** Its width (`useReviewSheet`): the opener's. */
  readonly sheet: ReviewSheet;
  /** `beside`: a press beside it closed it, and still acts on what it landed on. */
  readonly onOpenChange: (open: boolean, beside?: boolean) => void;
  /** Once it has finished closing: what it showed can go. */
  readonly onClosed: () => void;
  /** What was pressed to open it: it grows from there, and focus goes back to it. */
  readonly from: HTMLElement | null;
  readonly labelledBy: string;
  readonly children: ReactNode;
}) {
  const { wide } = sheet;
  const phone = useMediaQuery("max-sm");
  const leave = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);
  const popup = useRef<HTMLDivElement | null>(null);
  const escape = useRef<ReviewEscape | null>(null);
  const pipelineOver = useLocation({
    select: (location) => pipelineOfSearch(location.search) !== null,
  });
  const takeEscape = useCallback<TakeEscape>((onEscape) => {
    escape.current = onEscape;
    return () => {
      if (escape.current === onEscape) escape.current = null;
    };
  }, []);
  const [holds, setHolds] = useState(0);
  const takeHold = useCallback<TakeHold>(() => {
    setHolds((count) => count + 1);
    return () => {
      setHolds((count) => count - 1);
    };
  }, []);
  // Each opening may be held, for a moment at most: the openings are counted as they happen, and
  // the moment's end is kept for the opening it ended.
  const [wasOpen, setWasOpen] = useState(open);
  const [opening, setOpening] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening((count) => count + 1);
  }
  const [heldUntil, setHeldUntil] = useState(-1);
  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => {
      setHeldUntil(opening);
    }, REVIEW_HOLD_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [open, opening]);
  const heldLongEnough = heldUntil === opening;
  const holding = open && holds > 0 && !heldLongEnough;

  // Laid out, not yet painted: the scale's origin is set before the first frame moves.
  const place = useCallback(
    (element: HTMLDivElement | null) => {
      popup.current = element;
      if (element === null) return undefined;
      const rect = from?.isConnected === true ? from.getBoundingClientRect() : undefined;
      const origin = reviewOrigin(
        rect === undefined
          ? undefined
          : { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        {
          left: element.offsetLeft,
          top: element.offsetTop,
          width: element.offsetWidth,
          height: element.offsetHeight,
        },
      );
      element.style.transformOrigin = `${String(origin.x)}px ${String(origin.y)}px`;
      return () => {
        popup.current = null;
      };
    },
    [from],
  );

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    // What is typed here acts on nothing behind: the conversation listens on the document.
    if (keyStaysInReview(event.key)) event.stopPropagation();
    const primary = primaryOf(popup.current);
    if (primary === null) return;
    if (
      !pressesPrimary(
        {
          key: event.key,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          repeat: event.repeat,
          inField: isField(event.target),
        },
        { safe: primary.dataset.safe === "true", enabled: !primary.disabled },
      )
    ) {
      return;
    }
    event.preventDefault();
    primary.click();
  }, []);

  return (
    <DialogPrimitive.Root
      onOpenChange={(next, details) => {
        // A pipeline opened from the review stands over it: its Escape and its presses are the
        // pipeline's, never the review's close.
        if (
          !next &&
          pipelineOver &&
          (details.reason === "escape-key" || details.reason === "outside-press")
        ) {
          details.cancel();
          return;
        }
        if (!next && details.reason === "escape-key" && escape.current?.() === true) {
          details.cancel();
          return;
        }
        onOpenChange(next, !next && details.reason === "outside-press");
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed();
      }}
      // The page behind stays pressable: a press there closes the sheet and acts.
      modal="trap-focus"
      open={open}
    >
      <ReviewPortal>
        {/* Only a phone's sheet dims the page. Once a backdrop is mounted, even hidden, Base UI
            closes the dialog only by a press on it, so a wider window mounts none. */}
        {phone ? (
          <DialogPrimitive.Backdrop
            className="sheet-scrim fixed inset-0 z-50 transition-opacity duration-260 ease-out-strong data-closed:pointer-events-none data-ending-style:opacity-0 data-starting-style:opacity-0"
            forceRender
          />
        ) : null}
        <DialogPrimitive.Viewport className="pointer-events-none fixed inset-0 z-50">
          <DialogPrimitive.Popup
            aria-labelledby={labelledBy}
            // It is modal, and says so: the composer behind takes letters typed outside any field
            // unless a modal dialog is open.
            aria-modal="true"
            aria-busy={holding || undefined}
            className={cn(SHEET[wide.wide ? "wide" : placed])}
            style={
              wide.wide
                ? ({ "--work-sheet-left": `${String(conversationLeft())}px` } as CSSProperties)
                : undefined
            }
            // A dialog to every layer check: the panel launcher's letters stand aside for it.
            data-slot="dialog-popup"
            data-review-sheet=""
            data-holding={holding ? "" : undefined}
            data-zerops-surface="review"
            finalFocus={() => (from?.isConnected === true ? from : true)}
            initialFocus={() => popup.current}
            onKeyDown={onKeyDown}
            ref={place}
          >
            <SheetGrab className="sm:hidden" />
            <ReviewEscapeContext.Provider value={takeEscape}>
              <ReviewHoldContext.Provider value={takeHold}>
                <ReviewWideContext.Provider value={wide}>
                  {/* It covers the right panel: a site opened beside the chat, or a link into
                      the Git browser, leaves it, so the press shows what it opened. */}
                  <LeaveDialogContext value={leave}>{children}</LeaveDialogContext>
                </ReviewWideContext.Provider>
              </ReviewHoldContext.Provider>
            </ReviewEscapeContext.Provider>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Viewport>
      </ReviewPortal>
    </DialogPrimitive.Root>
  );
}
