/**
 * The review as the work's sheet (D12): 640 wide beside the page, which narrows to give it its
 * room (P4, P9), or wide over the conversation (Expand, P57); nothing behind it dims.
 *
 * Beside, it is one of the page's parts: the page stays in use — its scroll, its presses, the
 * composer's typing — and a press on it leaves the sheet open. Wide, or where the window has no
 * room for it beside the page, it is a dialog over the page, and a press outside it closes it.
 *
 * It opens from the right — a short slide and a fade, its touch of scale grown from the thing
 * that was pressed, 240 ms — and closes in 160 ms (R7). Esc closes it, and so does ×.
 * Focus lands on the review itself, never on its one button, so a stray Enter presses nothing
 * (the owner, 2026-10-05: Enter merged); ⌘↵ presses the button while it is safe. Focus goes back
 * to what opened it. Reduced motion keeps only the fade.
 *
 * A review stepped into another one in place — a release's change — takes the first Esc to step
 * back (`useReviewEscape`); the next one closes. A step set aside is `inert`: its button is never
 * the one ⌘↵ presses.
 *
 * It opens whole: a review still reading what it shows holds its entrance (`useReviewHold`) — the
 * scrim answers the press at once — and slides in once it is read, or after `REVIEW_HOLD_MS` at the
 * longest, when what is still read stands in its own shape. It painted in three pieces before: an
 * empty sheet, then a Merge that waited for the files, then the counts (a run 2 follow-up).
 *
 * Base UI's dialog does the modal work over the page — the focus trap, Esc, the scroll lock, what
 * is inert behind it; the look is the review's own (`index.css`, "Pass 16 · review"). What is
 * typed in it stays in it: nothing the conversation behind listens for acts on it.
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
import { cn } from "~/lib/utils";

import {
  conversationLeft,
  ReviewWideContext,
  WORK_SHEET_CARD,
  WORK_SHEET_PLACE,
  useWorkSheetBeside,
  type ReviewWide,
} from "./WorkSheet";
import { pipelineOfSearch } from "~/zerops/pipelineSearch";

import { isField, keyStaysInReview, pressesPrimary, reviewOrigin } from "./ZeropsReview.logic";

const ReviewPortal = gatedPortal(DialogPrimitive.Portal);

/**
 * The sheet: the work's (`WORK_SHEET_PLACE`), beside the conversation and clear of its bar, as
 * tall as what it says and scrolling inside past the window's height; wide, over the whole
 * conversation. Nothing behind it dims: the card it was opened from keeps its full look. Held while
 * what it shows is read (`useReviewHold`), it slides in once, whole, from what opened it.
 */
const SHEET_MOTION =
  "absolute origin-right transition-[opacity,scale,translate] duration-260 ease-out-strong data-holding:opacity-0 data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-150 motion-safe:data-holding:translate-x-6 motion-safe:data-holding:scale-99 motion-safe:data-starting-style:translate-x-6 motion-safe:data-starting-style:scale-99 motion-safe:data-ending-style:translate-x-4 motion-safe:data-ending-style:scale-99";
const SHEET = {
  beside: `${SHEET_MOTION} ${WORK_SHEET_CARD} ${WORK_SHEET_PLACE.beside}`,
  wide: `${SHEET_MOTION} ${WORK_SHEET_CARD} ${WORK_SHEET_PLACE.wide}`,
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
export const REVIEW_HOLD_MS = 600;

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

/** The sheet's width, the reader's, and whether it stands beside the page at that width. */
export interface ReviewSheet {
  readonly wide: ReviewWide;
  /** Beside the page (`useWorkSheetBeside`): one of its parts, not a dialog over it. */
  readonly beside: boolean;
}

/** One review dialog's sheet: each opening starts beside; wide is a look the reader asks for. */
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
  const beside = useWorkSheetBeside(open, wide);
  return useMemo(() => ({ wide: toggle, beside }), [beside, toggle]);
}

export function ZeropsReviewDialog({
  open,
  sheet,
  onOpenChange,
  onClosed,
  from,
  labelledBy,
  children,
}: {
  readonly open: boolean;
  /** Its width and place (`useReviewSheet`): the opener's, which gives the page its room. */
  readonly sheet: ReviewSheet;
  readonly onOpenChange: (open: boolean) => void;
  /** Once it has finished closing: what it showed can go. */
  readonly onClosed: () => void;
  /** What was pressed to open it: it grows from there, and focus goes back to it. */
  readonly from: HTMLElement | null;
  readonly labelledBy: string;
  readonly children: ReactNode;
}) {
  const { wide, beside } = sheet;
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
        onOpenChange(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed();
      }}
      disablePointerDismissal={beside}
      modal={!beside}
      open={open}
    >
      <ReviewPortal>
        {beside ? null : <DialogPrimitive.Backdrop className="fixed inset-0 z-50" />}
        <DialogPrimitive.Viewport
          className={cn("fixed inset-0 z-50", beside && "pointer-events-none")}
        >
          <DialogPrimitive.Popup
            aria-labelledby={labelledBy}
            // Over the page it is modal, and says so: the composer behind takes letters typed
            // outside any field unless a modal dialog is open. Beside, the page's letters are its
            // own again.
            aria-modal={beside ? undefined : "true"}
            aria-busy={holding || undefined}
            className={cn(SHEET[wide.wide ? "wide" : "beside"], beside && "pointer-events-auto")}
            style={
              wide.wide
                ? ({ "--work-sheet-left": `${String(conversationLeft())}px` } as CSSProperties)
                : undefined
            }
            // Over the page, a dialog to every layer check: the panel launcher's letters stand
            // aside for it.
            data-slot={beside ? undefined : "dialog-popup"}
            data-review-sheet=""
            data-holding={holding ? "" : undefined}
            data-zerops-surface="review"
            finalFocus={() => (from?.isConnected === true ? from : true)}
            initialFocus={() => popup.current}
            onKeyDown={onKeyDown}
            ref={place}
          >
            <ReviewEscapeContext.Provider value={takeEscape}>
              <ReviewHoldContext.Provider value={takeHold}>
                <ReviewWideContext.Provider value={wide}>{children}</ReviewWideContext.Provider>
              </ReviewHoldContext.Provider>
            </ReviewEscapeContext.Provider>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Viewport>
      </ReviewPortal>
    </DialogPrimitive.Root>
  );
}
