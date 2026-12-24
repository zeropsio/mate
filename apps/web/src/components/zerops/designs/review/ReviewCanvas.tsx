/**
 * A change on the canvas: every page it is reviewed by (`reviewPages`) running twice, as it is now
 * and as the change makes it, at a desktop's width and at a phone's, on the canvas's own ground
 * with its own gestures (the wheel moves, a pinch or ⌘ and the wheel zooms). It is no design:
 * nothing here is a file, and nothing is written anywhere. A page is a look until it is used (a
 * double press; Escape gives the canvas back its presses), as a design's live pages are.
 *
 * The Note tool puts a note where it is pressed on a page. The change's Mate's own browser reads
 * the page (`designs.readPage`), so the note names the element under it, and where the change's own
 * lines hold its words; a page that sends that browser to its sign-in says so on its head, and a
 * note there is the page's. "Ask ‹Mate›" sends the unsent notes as one message about the change
 * (`notesMessage`), and the canvas closes on the conversation it went to. A page's whole length is
 * a picture by the same browser, one press on its head away.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  FoldVerticalIcon,
  LockIcon,
  MousePointer2Icon,
  StickyNoteIcon,
  Trash2Icon,
  UnfoldVerticalIcon,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { Toolbar } from "~/components/ui/toolbar";

import { FramedPage } from "../../mateBrowser/FramedPage";
import { PreviewWake } from "../../mateBrowser/PreviewWake";
import { LIVE_SIZES } from "../app/livePage.logic";
import { Tip } from "../canvas/Tip";
import { MAX_ZOOM, MIN_ZOOM } from "../designSession";
import {
  REVIEW_SIZES,
  type ReviewPage,
  type ReviewSide,
  type ReviewSideName,
  type ReviewSize,
} from "./reviewPages.logic";
import {
  reviewedChangeKey,
  notesMessage,
  useChangeNotes,
  useReviewNotes,
  writtenNotes,
  type NotePlace,
  type ReviewNote,
} from "./reviewNotes";
import {
  elementChangedSince,
  elementAt,
  elementWords,
  pageStanding,
  inChangeWords,
  whereInChange,
  diffLines,
  pageAskKey,
  pageDifferences,
  type ChangeFileLines,
  type PageDifference,
  type InChange,
  type PageAsk,
  type PageReader,
  type PageReadState,
  type PageStanding,
} from "./reviewRead.logic";
import { useChangeLines, usePageReader, usePageReads, type ChangeLines } from "./useReviewReads";

/** Between a page as it is now and as the change makes it; between its sizes; between pages. */
const PAIR_GAP = 96;
const SIZE_GAP = 200;
const ROW_GAP = 260;
/** The room a fit leaves around the pages, and over them for the corner's bars. */
const FIT_EDGE = 72;
const FIT_HEAD = 96;
/** Under them, for the tools' bar. */
const FIT_FOOT = 104;
/** How long the view takes to go to a difference. */
const GLIDE_MS = 260;

interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** One running copy of a page on the canvas, where it stands in the canvas's world. */
interface Frame {
  readonly id: string;
  readonly page: ReviewPage;
  readonly side: ReviewSideName;
  readonly size: ReviewSize;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const frameId = (page: string, side: ReviewSideName, size: ReviewSize) => `${page}:${side}:${size}`;
/** A page at one size, now and with the change: what shows whole together. */
const pairId = (page: string, size: ReviewSize) => `${page}:${size}`;
/** A whole page stands at most this tall on the canvas. */
const WHOLE_MOST = 16_000;

/**
 * A page a row: now and the change at each size, the sizes apart; each as tall as a screen of its
 * size, or as its whole page where that shows (`heightOf`), a row as tall as its tallest.
 */
function framesOf(
  pages: ReadonlyArray<ReviewPage>,
  heightOf: (page: ReviewPage, side: ReviewSideName, size: ReviewSize) => number,
): ReadonlyArray<Frame> {
  let y = 0;
  return pages.flatMap((page) => {
    let x = 0;
    const row = REVIEW_SIZES.flatMap((size) => {
      const { width } = LIVE_SIZES[size];
      const pair = (["now", "change"] as const).map((side, index): Frame => {
        const id = frameId(page.key, side, size);
        return {
          id,
          page,
          side,
          size,
          x: x + index * (width + PAIR_GAP),
          y,
          width,
          height: heightOf(page, side, size),
        };
      });
      x += width * 2 + PAIR_GAP + SIZE_GAP;
      return pair;
    });
    y += Math.max(...row.map((frame) => frame.height)) + ROW_GAP;
    return row;
  });
}

/** The address a frame's page opens at; none where it does not run. */
const urlOf = (page: ReviewPage, side: ReviewSideName): string | null => {
  const at = page[side].at;
  return at.kind === "open" ? at.url : null;
};

/** What the canvas says of a note's place, beside the facts it sends. */
type NoteSaid =
  | (NotePlace & { readonly kind: "known" })
  | { readonly kind: "reading" }
  /** The Mate's browser was sent elsewhere, or could not read it: the note is the page's. */
  | { readonly kind: "page" }
  | { readonly kind: "older" }
  | { readonly kind: "unsaid" };

const clamp = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** The view that shows every frame, never past its true size. */
function viewToFit(frames: ReadonlyArray<Frame>, room: { width: number; height: number }): View {
  const right = Math.max(...frames.map((frame) => frame.x + frame.width));
  const bottom = Math.max(...frames.map((frame) => frame.y + frame.height));
  const zoom = clamp(
    Math.min((room.width - FIT_EDGE * 2) / right, (room.height - FIT_HEAD - FIT_FOOT) / bottom, 1),
    MIN_ZOOM,
    MAX_ZOOM,
  );
  return {
    zoom,
    x: (room.width - right * zoom) / 2,
    y: FIT_HEAD + Math.max(0, (room.height - FIT_HEAD - FIT_FOOT - bottom * zoom) / 2),
  };
}

export interface ReviewCanvasProps {
  readonly appId: string;
  readonly number: number;
  readonly title: string;
  /** The change's Mate by name; none where nobody can be asked. */
  readonly mate: string | undefined;
  /** The change's Mate: its own browser reads the pages. */
  readonly mateProjectId: string | undefined;
  readonly pages: ReadonlyArray<ReviewPage>;
  /** Leaves the canvas for where it was opened from. */
  readonly onBack: () => void;
  /** Sends the notes' one message about the change. */
  readonly onAsk: ((message: string) => void) | undefined;
}

type Tool = "move" | "note";

/**
 * The pages read: each side at each size (what differs between them is the two reads), and a
 * pair's whole pages where they are shown whole.
 */
function pageAsksOf(
  pages: ReadonlyArray<ReviewPage>,
  whole: ReadonlySet<string>,
): ReadonlyArray<PageAsk> {
  const out: PageAsk[] = [];
  for (const page of pages)
    for (const size of REVIEW_SIZES)
      for (const side of ["now", "change"] as const) {
        const url = urlOf(page, side);
        if (url === null) continue;
        const { width } = LIVE_SIZES[size];
        out.push({ url, width });
        if (whole.has(pairId(page.key, size))) out.push({ url, width, whole: true });
      }
  return out;
}

/** One difference where it stands: its page, size and side, and its frame's id. */
interface Mark extends PageDifference {
  readonly id: string;
  readonly page: ReviewPage;
  readonly size: ReviewSize;
  readonly side: ReviewSideName;
  readonly frame: string;
}

/** The canvas in a conversation: what it reads beside the pages, and the pairs shown whole. */
export function ReviewCanvas(props: ReviewCanvasProps) {
  const [whole, setWhole] = useState<ReadonlySet<string>>(() => new Set());
  const reader = usePageReader(props.mateProjectId);
  const lines = useChangeLines(props.appId, props.number);
  const asks = useMemo(() => pageAsksOf(props.pages, whole), [props.pages, whole]);
  const reads = usePageReads(reader, asks);
  const readOf = useCallback((ask: PageAsk) => reads.get(pageAskKey(ask)), [reads]);
  const onWhole = useCallback((pair: string, shown: boolean) => {
    setWhole((now) => {
      const next = new Set(now);
      if (shown) next.add(pair);
      else next.delete(pair);
      return next;
    });
  }, []);
  return (
    <ReviewCanvasView
      {...props}
      lines={lines}
      onWhole={onWhole}
      readOf={readOf}
      reader={reader}
      whole={whole}
    />
  );
}

export interface ReviewCanvasViewProps extends ReviewCanvasProps {
  /** Who reads the pages, and each page's read as it stands. */
  readonly reader: PageReader;
  readonly readOf: (ask: PageAsk) => PageReadState | undefined;
  /** The change's own lines, once read. */
  readonly lines: ChangeLines | undefined;
  /** The pairs shown whole (`pairId`), and the way to show one whole or not. */
  readonly whole: ReadonlySet<string>;
  readonly onWhole: (pair: string, shown: boolean) => void;
}

export function ReviewCanvasView(props: ReviewCanvasViewProps) {
  const { whole, readOf: readAsk, reader } = props;
  const change = reviewedChangeKey(props.appId, props.number);
  const notes = useChangeNotes(change);
  const files = useMemo(
    () =>
      props.lines?.files.map((file): ChangeFileLines => ({
        path: file.path,
        lines: file.patch === null ? null : diffLines(file.patch),
      })) ?? [],
    [props.lines],
  );
  /** A frame's read: its whole page's where that came, else its parts'. */
  const readOf = useCallback(
    (page: ReviewPage, side: ReviewSideName, size: ReviewSize) => {
      const url = urlOf(page, side);
      if (url === null) return undefined;
      const { width } = LIVE_SIZES[size];
      const wholeRead = readAsk({ url, width, whole: true });
      return wholeRead?.kind === "read" && wholeRead.read._tag === "read"
        ? wholeRead
        : readAsk({ url, width });
    },
    [readAsk],
  );
  const standingOf = useCallback(
    (page: ReviewPage, side: ReviewSideName, size: ReviewSize): PageStanding => {
      const url = urlOf(page, side);
      const read = readOf(page, side, size);
      return url === null || read?.kind !== "read"
        ? { kind: "unread" }
        : pageStanding(url, read.read);
    },
    [readOf],
  );
  // What differs, page by page and size by size, from the two reads; nothing where either is
  // not the page itself.
  const marks = useMemo(() => {
    const out: Mark[] = [];
    for (const page of props.pages)
      for (const size of REVIEW_SIZES) {
        const now = standingOf(page, "now", size);
        const made = standingOf(page, "change", size);
        if (now.kind !== "page" || made.kind !== "page") continue;
        pageDifferences(now.elements, made.elements).forEach((difference, index) => {
          const side = difference.kind === "gone" ? "now" : "change";
          out.push({
            ...difference,
            id: `${page.key}:${size}:${String(index)}`,
            page,
            size,
            side,
            frame: frameId(page.key, side, size),
          });
        });
      }
    return out;
  }, [props.pages, standingOf]);
  /** Each page read at every size the same as now. */
  const sameAsNow = useMemo(
    () =>
      new Set(
        props.pages
          .filter((page) =>
            REVIEW_SIZES.every(
              (size) =>
                standingOf(page, "now", size).kind === "page" &&
                standingOf(page, "change", size).kind === "page",
            ),
          )
          .filter((page) => !marks.some((mark) => mark.page.key === page.key))
          .map((page) => page.key),
      ),
    [marks, props.pages, standingOf],
  );
  // The pages with a difference first; one the same as now stands last.
  const pages = useMemo(
    () => [
      ...props.pages.filter((page) => !sameAsNow.has(page.key)),
      ...props.pages.filter((page) => sameAsNow.has(page.key)),
    ],
    [props.pages, sameAsNow],
  );
  // The walk: each difference once (the first size it shows at), in the order the pages stand.
  const walk = useMemo(() => {
    const seen = new Set<string>();
    return pages.flatMap((page) =>
      marks.filter((mark) => {
        if (mark.page.key !== page.key) return false;
        const key = `${page.key} ${mark.side} ${mark.kind} ${mark.element.tag} ${mark.element.words}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
    );
  }, [marks, pages]);
  const [walked, setWalked] = useState<number | null>(null);

  const pictureOf = useCallback(
    (page: ReviewPage, side: ReviewSideName, size: ReviewSize) => {
      if (!whole.has(pairId(page.key, size))) return null;
      const read = readOf(page, side, size);
      return read?.kind === "read" && read.read._tag === "read" && read.picture !== null
        ? { url: read.picture, height: Math.min(WHOLE_MOST, read.read.height) }
        : null;
    },
    [readOf, whole],
  );
  const frames = useMemo(
    () =>
      framesOf(
        pages,
        (page, side, size) => pictureOf(page, side, size)?.height ?? LIVE_SIZES[size].height,
      ),
    [pages, pictureOf],
  );
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  // The person's own view once they moved it; until then the canvas keeps every page in view.
  const [own, setOwn] = useState<View | null>(null);
  const [tool, setTool] = useState<Tool>("move");
  const [used, setUsed] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const fitted = useMemo(
    () => (room === null || frames.length === 0 ? null : viewToFit(frames, room)),
    [frames, room],
  );
  const view = own ?? fitted;
  // The view as the hands read it between two draws.
  const viewNow = useRef(view);
  useLayoutEffect(() => {
    viewNow.current = view;
  }, [view]);

  useLayoutEffect(() => {
    if (stage === null) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined)
        setRoom({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage]);

  /** Moves the view to `to` in a short ease-out; any hand on the canvas stops it where it is. */
  const glide = useRef<number | null>(null);
  const stopGlide = () => {
    if (glide.current !== null) cancelAnimationFrame(glide.current);
    glide.current = null;
  };
  const glideTo = (to: View) => {
    const from = viewNow.current;
    stopGlide();
    if (from === null) return setOwn(to);
    const start = performance.now();
    const step = (time: number) => {
      const t = Math.min(1, (time - start) / GLIDE_MS);
      const eased = 1 - (1 - t) ** 3;
      setOwn({
        zoom: from.zoom + (to.zoom - from.zoom) * eased,
        x: from.x + (to.x - from.x) * eased,
        y: from.y + (to.y - from.y) * eased,
      });
      glide.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    glide.current = requestAnimationFrame(step);
  };
  useEffect(
    () => () => {
      if (glide.current !== null) cancelAnimationFrame(glide.current);
    },
    [],
  );

  // The wheel moves the canvas and a pinch zooms it at the pointer, by the design canvas's own
  // numbers (`useCanvasHands`): one canvas to the hand, whatever stands on it.
  useEffect(() => {
    if (stage === null) return;
    const onWheel = (event: WheelEvent) => {
      const target = event.target as Element;
      if (target.closest("[data-canvas-chrome]") !== null) return;
      const from = viewNow.current;
      if (from === null) return;
      event.preventDefault();
      if (glide.current !== null) cancelAnimationFrame(glide.current);
      glide.current = null;
      const box = stage.getBoundingClientRect();
      const at = { x: event.clientX - box.left, y: event.clientY - box.top };
      if (event.ctrlKey || event.metaKey) {
        const step = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
        const factor = Math.exp(-clamp(step, -60, 60) * (event.ctrlKey ? 0.01 : 0.004));
        const zoom = clamp(from.zoom * factor, MIN_ZOOM, MAX_ZOOM);
        const k = zoom / from.zoom;
        setOwn({ zoom, x: at.x - (at.x - from.x) * k, y: at.y - (at.y - from.y) * k });
      } else {
        const scale = event.deltaMode === 1 ? 16 : 1;
        const shiftOnly = event.shiftKey && event.deltaX === 0;
        setOwn({
          zoom: from.zoom,
          x: from.x - (shiftOnly ? event.deltaY : event.deltaX) * scale,
          y: from.y - (shiftOnly ? 0 : event.deltaY * scale),
        });
      }
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [stage]);

  const frameAt = useCallback(
    (event: { clientX: number; clientY: number }) => {
      const from = viewNow.current;
      if (stage === null || from === null) return null;
      const box = stage.getBoundingClientRect();
      const world = {
        x: (event.clientX - box.left - from.x) / from.zoom,
        y: (event.clientY - box.top - from.y) / from.zoom,
      };
      const frame = frames.find(
        (each) =>
          world.x >= each.x &&
          world.x <= each.x + each.width &&
          world.y >= each.y &&
          world.y <= each.y + each.height,
      );
      return frame === undefined
        ? null
        : { frame, x: Math.round(world.x - frame.x), y: Math.round(world.y - frame.y) };
    },
    [frames, stage],
  );

  /** Shows a pair whole or at its first screen; the view stays where it is. */
  const showWhole = (pair: string, shown: boolean) => {
    if (own === null && view !== null) setOwn(view);
    props.onWhole(pair, shown);
  };
  /** Goes to the walk's difference `index`: in the middle of the view, near enough to read. */
  const walkTo = (index: number) => {
    const mark = walk[index];
    const frame = mark === undefined ? undefined : frames.find((each) => each.id === mark.frame);
    if (mark === undefined || frame === undefined || room === null || view === null) return;
    setWalked(index);
    const { element } = mark;
    // Below the first screen it is on the whole page.
    const pair = pairId(mark.page.key, mark.size);
    if (element.y + element.h > frame.height && !whole.has(pair)) showWhole(pair, true);
    const box = { x: frame.x + element.x, y: frame.y + element.y, w: element.w, h: element.h };
    const zoom = clamp(
      Math.max(view.zoom, Math.min(1, (0.4 * room.width) / box.w, (0.3 * room.height) / box.h)),
      MIN_ZOOM,
      MAX_ZOOM,
    );
    glideTo({
      zoom,
      x: room.width / 2 - (box.x + box.w / 2) * zoom,
      y: room.height / 2 - (box.y + box.h / 2) * zoom,
    });
  };
  const walkStep = (by: 1 | -1) => {
    if (walk.length === 0) return;
    walkTo(
      walked === null
        ? by === 1
          ? 0
          : walk.length - 1
        : (walked + by + walk.length) % walk.length,
    );
  };
  const walkStepNow = useRef(walkStep);
  useLayoutEffect(() => {
    walkStepNow.current = walkStep;
  });

  // Keys: V and N pick the tool; ] and [ walk the differences; Escape gives a used page back, then leaves the Note tool. The
  // dialog around the canvas hears Escape after these and closes only when nothing else took it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = (event.target as Element | null)?.closest?.("textarea, input") != null;
      if (event.key === "Escape") {
        if (typing) return;
        if (used !== null) setUsed(null);
        else if (tool === "note") setTool("move");
        else return;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "v" || event.key === "V") setTool("move");
      if (event.key === "n" || event.key === "N") setTool("note");
      if (event.key === "1" && event.shiftKey) setOwn(null);
      if (event.key === "]") walkStepNow.current(1);
      if (event.key === "[") walkStepNow.current(-1);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [tool, used]);

  const dragged = useRef<{ x: number; y: number; from: View } | null>(null);
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest("[data-canvas-chrome]") !== null) return;
    if (event.button !== 0 && event.button !== 1) return;
    // A press on the canvas ends what was being written; the press itself moves no focus (see
    // `onMouseDown`), so a note put down by it keeps the field it opens with.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    stopGlide();
    // A press outside a used page gives the canvas its presses back, and closes an open note.
    if (used !== null) setUsed(null);
    setOpen(null);
    // A press on a difference puts a note on it, whichever the tool.
    const markId = (event.target as Element).closest<HTMLElement>("[data-review-mark]")?.dataset
      .reviewMark;
    const mark = markId === undefined ? undefined : marks.find((each) => each.id === markId);
    if (mark !== undefined && event.button === 0) {
      const id = `note-${Date.now().toString(36)}`;
      useReviewNotes.getState().put(change, {
        id,
        page: mark.page.key,
        side: mark.side,
        size: mark.size,
        x: Math.round(mark.element.x + mark.element.w / 2),
        y: Math.round(mark.element.y + mark.element.h / 2),
        text: "",
      });
      setOpen(id);
      setTool("move");
      return;
    }
    if (tool === "note" && event.button === 0) {
      const hit = frameAt(event);
      if (hit === null) return;
      const id = `note-${Date.now().toString(36)}`;
      useReviewNotes.getState().put(change, {
        id,
        page: hit.frame.page.key,
        side: hit.frame.side,
        size: hit.frame.size,
        x: hit.x,
        y: hit.y,
        text: "",
      });
      setOpen(id);
      setTool("move");
      return;
    }
    if (viewNow.current === null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragged.current = { x: event.clientX, y: event.clientY, from: viewNow.current };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragged.current;
    if (drag === null) return;
    setOwn({
      zoom: drag.from.zoom,
      x: drag.from.x + event.clientX - drag.x,
      y: drag.from.y + event.clientY - drag.y,
    });
  };
  const onPointerUp = () => {
    dragged.current = null;
  };
  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest("[data-canvas-chrome]") !== null) return;
    const hit = frameAt(event);
    if (hit === null || hit.frame.page[hit.frame.side].at.kind !== "open") return;
    // A whole page is a picture: used, it is the running page again, at its first screen.
    const pair = pairId(hit.frame.page.key, hit.frame.size);
    if (whole.has(pair)) showWhole(pair, false);
    setUsed(hit.frame.id);
  };

  const saidOf = (note: ReviewNote): NoteSaid => {
    const page = pages.find((each) => each.key === note.page);
    if (page === undefined || urlOf(page, note.side) === null) return { kind: "unsaid" };
    if (reader.kind === "older") return { kind: "older" };
    if (reader.kind === "none") return { kind: "unsaid" };
    const read = readOf(page, note.side, note.size);
    if (read === undefined || read.kind === "reading") return { kind: "reading" };
    const standing = standingOf(page, note.side, note.size);
    if (standing.kind !== "page") return { kind: "page" };
    const element = elementAt(standing, note);
    const inChange: InChange =
      element === null || props.lines === undefined
        ? { kind: "unknown" }
        : whereInChange({
            words: element.words,
            side: note.side,
            files,
            whole: props.lines.whole,
          });
    return { kind: "known", element, inChange };
  };
  const placeOf = (note: ReviewNote): NotePlace => {
    const said = saidOf(note);
    return said.kind === "known" ? said : { element: null, inChange: { kind: "unknown" } };
  };
  /** A sent note is done once its page, read again, shows its element changed. */
  const doneOf = (note: ReviewNote): boolean => {
    const element = note.sent?.element ?? null;
    const page = pages.find((each) => each.key === note.page);
    return (
      element !== null &&
      page !== undefined &&
      elementChangedSince(element, standingOf(page, note.side, note.size)) === true
    );
  };

  const written = writtenNotes(notes);
  const { onAsk } = props;
  const ask =
    onAsk === undefined || written.length === 0
      ? undefined
      : () => {
          onAsk(notesMessage({ number: props.number, pages, notes, placeOf }));
          useReviewNotes
            .getState()
            .sent(
              change,
              Object.fromEntries(written.map((note) => [note.id, placeOf(note).element])),
            );
        };

  return (
    <section
      aria-label={`#${String(props.number)} on the canvas`}
      className="relative flex size-full min-h-0 overflow-hidden bg-muted [&_svg.lucide]:[stroke-width:1.5]"
      data-review-canvas=""
    >
      <div
        className={`absolute inset-0 touch-none outline-none ${tool === "note" ? "cursor-copy" : "cursor-default"}`}
        onDoubleClick={onDoubleClick}
        onMouseDown={(event) => {
          if ((event.target as Element).closest("[data-canvas-chrome]") === null)
            event.preventDefault();
        }}
        onPointerCancel={onPointerUp}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        ref={setStage}
      >
        {view === null ? null : (
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{
              transform: `translate(${String(view.x)}px, ${String(view.y)}px) scale(${String(view.zoom)})`,
              // What keeps its own size at every zoom (a page's head, a note) scales back by it.
              ["--vz" as string]: view.zoom,
            }}
          >
            {frames.map((frame) => {
              const pair = pairId(frame.page.key, frame.size);
              const standing = standingOf(frame.page, frame.side, frame.size);
              // A phone's head says a sign-in its desktop read found.
              const desktop =
                standing.kind === "unread"
                  ? standingOf(frame.page, frame.side, "desktop")
                  : standing;
              const url = urlOf(frame.page, frame.side);
              const wholeRead =
                url === null ? undefined : readAsk({ url, width: frame.width, whole: true });
              return (
                <PageFrame
                  appId={props.appId}
                  frame={frame}
                  key={frame.id}
                  mate={props.mate}
                  onWhole={
                    reader.kind !== "reads" || url === null || desktop.kind === "elsewhere"
                      ? undefined
                      : (shown) => showWhole(pair, shown)
                  }
                  picture={pictureOf(frame.page, frame.side, frame.size)?.url ?? null}
                  same={frame.side === "change" && sameAsNow.has(frame.page.key)}
                  signIn={desktop.kind === "elsewhere" && desktop.signIn}
                  used={used === frame.id}
                  whole={
                    !whole.has(pair)
                      ? "off"
                      : wholeRead === undefined || wholeRead.kind === "reading"
                        ? "reading"
                        : "on"
                  }
                />
              );
            })}
            {marks.map((mark) => {
              const frame = frames.find((each) => each.id === mark.frame);
              const { element } = mark;
              if (frame === undefined || used === frame.id || element.y >= frame.height)
                return null;
              const walking = walked !== null && walk[walked]?.id === mark.id;
              return (
                <div
                  aria-hidden="true"
                  className="absolute top-0 left-0 cursor-pointer rounded-mark"
                  data-review-mark={mark.id}
                  key={mark.id}
                  style={{
                    transform: `translate(${String(frame.x + element.x)}px, ${String(frame.y + element.y)}px)`,
                    width: element.w,
                    height: Math.min(element.h, frame.height - element.y),
                    // One colour, as thin at every zoom; the one walked to a little stronger.
                    outline: `calc(${walking ? "3px" : "1.5px"} / var(--vz, 1)) solid color-mix(in oklab, var(--color-primary) ${walking ? "90%" : "60%"}, transparent)`,
                    outlineOffset: "calc(3px / var(--vz, 1))",
                  }}
                />
              );
            })}
            {frames
              .filter((frame) => frame.side === "now")
              .map((frame) => (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-0 grid origin-center place-items-center text-muted-foreground"
                  key={frame.id}
                  style={{
                    width: PAIR_GAP,
                    transform: `translate(${String(frame.x + frame.width)}px, ${String(frame.y + frame.height / 2)}px) scale(calc(1 / var(--vz)))`,
                  }}
                >
                  <ArrowRightIcon className="size-4" />
                </span>
              ))}
            {notes.map((note, index) => {
              const frame = frames.find(
                (each) => each.id === frameId(note.page, note.side, note.size),
              );
              return frame === undefined ? null : (
                <NotePin
                  change={change}
                  done={doneOf(note)}
                  frame={frame}
                  key={note.id}
                  mate={props.mate}
                  note={note}
                  number={index + 1}
                  onOpen={setOpen}
                  open={open === note.id}
                  said={saidOf(note)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* The corner's bar, as every canvas's: the way back first, then what stands here. */}
      <div className="absolute top-3 left-3 z-10 max-w-[calc(100%-9rem)]" data-canvas-chrome="">
        <Toolbar aria-label="This change" className="min-h-9" size="stage">
          <Tip keys="Esc" label="Back to the conversation" side="bottom">
            <Button aria-label="Back" onClick={props.onBack} size="icon-xs" variant="ghost">
              <ChevronLeftIcon aria-hidden />
            </Button>
          </Tip>
          <Separator className="mx-1 h-4" orientation="vertical" />
          <span className="flex min-w-0 items-baseline gap-1.5 px-2">
            <Text variant="meta">{`#${String(props.number)}`}</Text>
            <Text truncate variant="remark">
              {props.title}
            </Text>
          </span>
        </Toolbar>
      </div>
      <div className="absolute top-3 right-3 z-10" data-canvas-chrome="">
        <Toolbar aria-label="View" className="min-h-9" size="stage">
          <Tip keys="⇧1" label="Every page in view" side="bottom">
            <Button onClick={() => setOwn(null)} size="xs" variant="ghost">
              <span className="tabular-nums">{`${String(Math.round((view?.zoom ?? 1) * 100))}%`}</span>
            </Button>
          </Tip>
        </Toolbar>
      </div>
      <div className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2" data-canvas-chrome="">
        <Toolbar aria-label="Tools" className="min-h-9" size="stage">
          <ToggleGroup
            aria-label="Tool"
            onValueChange={([value]) => {
              if (value === "move" || value === "note") setTool(value);
            }}
            value={[tool]}
          >
            <Tip keys="V" label="Move">
              <Toggle aria-label="Move" value="move">
                <MousePointer2Icon aria-hidden />
              </Toggle>
            </Tip>
            <Tip keys="N" label="Note">
              <Toggle aria-label="Note" value="note">
                <StickyNoteIcon aria-hidden />
              </Toggle>
            </Tip>
          </ToggleGroup>
          {walk.length === 0 ? null : (
            <>
              <Separator className="mx-1 h-4" orientation="vertical" />
              <Tip keys="[" label="The difference before">
                <Button
                  aria-label="The difference before"
                  onClick={() => walkStep(-1)}
                  size="icon-xs"
                  variant="ghost"
                >
                  <ChevronLeftIcon aria-hidden />
                </Button>
              </Tip>
              <Tip keys="]" label="The next difference">
                <Button onClick={() => walkStep(1)} size="xs" variant="ghost">
                  <span className="tabular-nums">
                    {walked === null || walked >= walk.length
                      ? oneOrMany(walk.length, "1 change", `${String(walk.length)} changes`)
                      : `${String(walked + 1)} of ${String(walk.length)}`}
                  </span>
                </Button>
              </Tip>
              <Tip keys="]" label="The next difference">
                <Button
                  aria-label="The next difference"
                  onClick={() => walkStep(1)}
                  size="icon-xs"
                  variant="ghost"
                >
                  <ChevronRightIcon aria-hidden />
                </Button>
              </Tip>
            </>
          )}
          {props.mate === undefined ? null : (
            <>
              <Separator className="mx-1 h-4" orientation="vertical" />
              <Tip
                label={
                  written.length === 0
                    ? "Put a note on a page first"
                    : `Sends ${oneOrMany(written.length, "your note", `your ${String(written.length)} notes`)} as one message about this change`
                }
              >
                <Button disabled={ask === undefined} onClick={ask} size="xs" variant="primary">
                  {`Ask ${props.mate}`}
                  {written.length === 0 ? null : (
                    <span className="tabular-nums opacity-70">{String(written.length)}</span>
                  )}
                </Button>
              </Tip>
            </>
          )}
        </Toolbar>
      </div>
    </section>
  );
}

const SIDE_HEAD: Readonly<Record<ReviewSideName, string>> = { now: "Now", change: "This change" };

/**
 * One running copy of a page: its head (which side, and which copy of the app that is) at its own
 * size whatever the zoom, and the page in its frame, a look until it is used. Its head says where
 * the Mate's browser met a sign-in, with the page's own tab, and shows the page whole: a picture
 * by that browser, as tall as the page.
 */
const PageFrame = memo(function PageFrame(props: {
  readonly frame: Frame;
  readonly appId: string;
  readonly used: boolean;
  readonly mate: string | undefined;
  readonly signIn: boolean;
  readonly whole: "off" | "reading" | "on";
  /** Shows the pair whole or not; none where its Mate's browser cannot read it. */
  readonly onWhole: ((shown: boolean) => void) | undefined;
  /** The whole page's picture, once it came. */
  readonly picture: string | null;
  /** Read at every size the same as now. */
  readonly same: boolean;
}) {
  const { frame, onWhole } = props;
  const side: ReviewSide = frame.page[frame.side];
  const name = `${frame.page.name}${frame.page.path === "/" ? "" : ` ${frame.page.path}`}`;
  const url = side.at.kind === "open" ? side.at.url : null;
  return (
    <div
      className="absolute top-0 left-0"
      data-review-frame={frame.id}
      style={{
        transform: `translate(${String(frame.x)}px, ${String(frame.y)}px)`,
        width: frame.width,
      }}
    >
      <div
        className="absolute bottom-full left-0 flex h-8.5 origin-bottom-left items-center gap-1.5 pb-1.5 text-caption text-muted-foreground"
        // Its own size down to a small zoom (a phone-wide window's), smaller below it: never taller
        // than the room between two rows.
        style={{
          transform: "scale(calc(1 / max(var(--vz, 1), 0.15)))",
          width: `calc(${String(frame.width)}px * max(var(--vz, 1), 0.15))`,
        }}
      >
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium text-foreground">{SIDE_HEAD[frame.side]}</span>
          <span className="opacity-70">{` · ${name} · ${side.copy}`}</span>
          {props.same ? <span className="opacity-70"> · Same as now</span> : null}
        </span>
        <span className="flex shrink-0 items-center gap-0.5" data-canvas-chrome="">
          {props.signIn && url !== null ? (
            <Tip
              label={`${props.mate ?? "Its Mate"}'s browser meets a sign-in here, so its notes are the page's. Open it in a tab to sign in.`}
              side="bottom"
            >
              {frame.size === "phone" ? (
                // A phone's head is narrow: the lock alone says it, the name keeps its room.
                <Button
                  aria-label="Behind a sign-in: open it in a tab"
                  onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
                  size="icon-2xs"
                  variant="ghost"
                >
                  <LockIcon aria-hidden />
                </Button>
              ) : (
                <Button
                  aria-label="Behind a sign-in: open it in a tab"
                  onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
                  size="2xs"
                  variant="ghost"
                >
                  <LockIcon aria-hidden />
                  Behind a sign-in
                  <ExternalLinkIcon aria-hidden />
                </Button>
              )}
            </Tip>
          ) : null}
          {onWhole === undefined ? null : (
            <Tip
              label={props.whole === "off" ? "The whole page" : "Its first screen, running"}
              side="bottom"
            >
              <Button
                aria-label={props.whole === "off" ? "The whole page" : "Its first screen"}
                aria-pressed={props.whole !== "off"}
                onClick={() => onWhole(props.whole === "off")}
                size="icon-2xs"
                variant="ghost"
              >
                {props.whole === "reading" ? (
                  <Spinner />
                ) : props.whole === "on" ? (
                  <FoldVerticalIcon aria-hidden />
                ) : (
                  <UnfoldVerticalIcon aria-hidden />
                )}
              </Button>
            </Tip>
          )}
        </span>
      </div>
      <div
        className={`flex flex-col overflow-hidden bg-background ${props.used ? "pointer-events-auto ring-2 ring-primary" : "pointer-events-none ring-1 ring-foreground/10"}`}
        style={{ height: frame.height }}
      >
        {props.picture !== null ? (
          <img
            alt={`${name}, ${side.copy}, the whole page`}
            className="block w-full"
            src={props.picture}
          />
        ) : side.at.kind === "open" ? (
          <FramedPage
            address={side.at.address}
            revision={0}
            title={`${name}, ${side.copy}`}
            url={side.at.url}
          />
        ) : side.at.kind === "asleep" ? (
          <div className="pointer-events-auto flex flex-1" data-canvas-chrome="">
            <PreviewWake address={side.at.address} appId={props.appId} />
          </div>
        ) : (
          <EmptyState
            size="page"
            title={
              side.at.kind === "stopped"
                ? `${side.at.mate} is stopped`
                : `${side.copy} isn't running`
            }
          >
            {side.at.kind === "stopped"
              ? "Start it to see this page."
              : frame.side === "now"
                ? "Nothing runs this part as it is merged, so there is no before to stand beside."
                : "Nothing serves this page of the change now."}
          </EmptyState>
        )}
      </div>
    </div>
  );
});

/**
 * A note where it was put on a page: its number, as the message will number it, at its own size
 * whatever the zoom; open, its words beside it under what it stands on, the element and where the
 * change's lines hold it. Left with nothing written, it is gone. Sent, it keeps its place in the
 * slate of what is asked, and turns done when its element changed.
 */
function NotePin(props: {
  readonly change: string;
  readonly frame: Frame;
  readonly note: ReviewNote;
  readonly number: number;
  readonly open: boolean;
  readonly onOpen: (id: string | null) => void;
  readonly said: NoteSaid;
  readonly done: boolean;
  readonly mate: string | undefined;
}) {
  const { note, frame, change, said } = props;
  const sent = note.sent !== undefined;
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (props.open && !sent) field.current?.focus();
  }, [props.open, sent]);
  const close = () => {
    if (note.text.trim() === "") useReviewNotes.getState().remove(change, note.id);
    props.onOpen(null);
  };
  // What it stands on: as sent where it was, else as the page is read now.
  const element =
    note.sent !== undefined ? note.sent.element : said.kind === "known" ? said.element : null;
  const on =
    element !== null
      ? elementWords(element)
      : said.kind === "older"
        ? `Update ${props.mate ?? "its Mate"} to see the element`
        : said.kind === "page" || (said.kind === "known" && element === null) || sent
          ? "On the page"
          : null;
  const inChange = said.kind === "known" && !sent ? said.inChange : null;
  const state = props.done ? "Done" : sent ? "Sent" : null;
  return (
    <div
      className="absolute top-0 left-0 z-10 flex origin-top-left items-start gap-2"
      data-canvas-chrome=""
      data-review-note={note.id}
      style={{
        transform: `translate(${String(frame.x + note.x)}px, ${String(frame.y + note.y)}px) scale(calc(1 / var(--vz, 1)))`,
      }}
    >
      <Card
        aria-expanded={props.open}
        aria-label={`Note ${String(props.number)}${state === null ? "" : `, ${state.toLowerCase()}`}${note.text ? `: ${note.text}` : ""}`}
        onClick={() => (props.open ? close() : props.onOpen(note.id))}
        paint={sent ? "slate" : "amber"}
        pressable
        variant="sticky"
      >
        <span className="grid size-7 place-items-center">
          {props.done ? (
            <CheckIcon aria-hidden className="size-3.5" />
          ) : (
            <Text variant="label">{String(props.number)}</Text>
          )}
        </span>
      </Card>
      {!props.open ? null : (
        <Card paint={sent ? "slate" : "amber"} variant="sticky">
          <div className="flex w-72 flex-col gap-1 p-3">
            <div className="flex h-6 items-center gap-2">
              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                {said.kind === "reading" && !sent ? <Spinner size="xs" /> : null}
                {on === null ? null : (
                  <Text className="min-w-0" truncate variant="meta">
                    {on}
                  </Text>
                )}
              </span>
              {state === null ? null : <Text variant="label">{state}</Text>}
              <Tip label="Remove the note">
                <Button
                  aria-label="Remove the note"
                  onClick={() => {
                    useReviewNotes.getState().remove(change, note.id);
                    props.onOpen(null);
                  }}
                  size="icon-xs"
                  variant="ghost"
                >
                  <Trash2Icon aria-hidden />
                </Button>
              </Tip>
            </div>
            {inChange === null || inChange.kind === "unknown" ? null : inChange.kind === "in" ? (
              <Text truncate variant="meta">
                <Text variant="code">{inChangeWords(inChange)}</Text>
              </Text>
            ) : (
              <Text truncate variant="meta">
                Not in this change's lines
              </Text>
            )}
            {sent ? (
              <Text variant="remark">{note.text}</Text>
            ) : (
              <Textarea
                aria-label={`Note ${String(props.number)}`}
                onBlur={close}
                onChange={(event) =>
                  useReviewNotes.getState().write(change, note.id, event.target.value)
                }
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey)) {
                    event.preventDefault();
                    event.currentTarget.blur();
                  }
                }}
                placeholder="Write a note"
                ref={field}
                size="title"
                value={note.text}
              />
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
