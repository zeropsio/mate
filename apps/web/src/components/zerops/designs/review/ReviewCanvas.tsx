/**
 * A change on the canvas: every page it is reviewed by (`reviewPages`) running twice, as it is now
 * and as the change makes it, at a desktop's width and at a phone's, on the canvas's own ground
 * with its own gestures (the wheel moves, a pinch or ⌘ and the wheel zooms). It is no design:
 * nothing here is a file, and nothing is written anywhere. A page is a look until it is used (a
 * double press; Escape gives the canvas back its presses), as a design's live pages are.
 *
 * The Note tool puts a note where it is pressed on a page; "Ask ‹Mate›" sends every note as one
 * message about the change (`notesMessage`), and the canvas closes on the conversation it went to.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  MousePointer2Icon,
  StickyNoteIcon,
  Trash2Icon,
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
  changeKey,
  notesMessage,
  notesOf,
  useReviewNotes,
  writtenNotes,
  type ReviewNote,
} from "./reviewNotes";

/** Between a page as it is now and as the change makes it; between its sizes; between pages. */
const PAIR_GAP = 96;
const SIZE_GAP = 200;
const ROW_GAP = 260;
/** The room a fit leaves around the pages, and over them for the corner's bars. */
const FIT_EDGE = 72;
const FIT_HEAD = 96;
/** Under them, for the tools' bar. */
const FIT_FOOT = 104;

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

/** A page a row: now and the change at each size, the sizes apart. */
function framesOf(pages: ReadonlyArray<ReviewPage>): ReadonlyArray<Frame> {
  const rowHeight = Math.max(...REVIEW_SIZES.map((size) => LIVE_SIZES[size].height));
  return pages.flatMap((page, row) => {
    let x = 0;
    return REVIEW_SIZES.flatMap((size) => {
      const { width, height } = LIVE_SIZES[size];
      const pair = (["now", "change"] as const).map((side, index): Frame => ({
        id: frameId(page.key, side, size),
        page,
        side,
        size,
        x: x + index * (width + PAIR_GAP),
        y: row * (rowHeight + ROW_GAP),
        width,
        height,
      }));
      x += width * 2 + PAIR_GAP + SIZE_GAP;
      return pair;
    });
  });
}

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
  readonly pages: ReadonlyArray<ReviewPage>;
  /** Leaves the canvas for where it was opened from. */
  readonly onBack: () => void;
  /** Sends the notes' one message about the change. */
  readonly onAsk: ((message: string) => void) | undefined;
}

type Tool = "move" | "note";

export function ReviewCanvas(props: ReviewCanvasProps) {
  const { pages } = props;
  const change = changeKey(props.appId, props.number);
  const notes = useReviewNotes((state) => notesOf(state, change));
  const frames = useMemo(() => framesOf(pages), [pages]);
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

  // Keys: V and N pick the tool; Escape gives a used page back, then leaves the Note tool. The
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
    // A press outside a used page gives the canvas its presses back.
    if (used !== null) setUsed(null);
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
    if (hit !== null && hit.frame.page[hit.frame.side].at.kind === "open") setUsed(hit.frame.id);
  };

  const written = writtenNotes(notes);
  const { onAsk } = props;
  const ask =
    onAsk === undefined || written.length === 0
      ? undefined
      : () => {
          onAsk(notesMessage({ number: props.number, pages, notes }));
          useReviewNotes.getState().clear(change);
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
            {frames.map((frame) => (
              <PageFrame
                appId={props.appId}
                frame={frame}
                key={frame.id}
                used={used === frame.id}
              />
            ))}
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
                  frame={frame}
                  key={note.id}
                  note={note}
                  number={index + 1}
                  onOpen={setOpen}
                  open={open === note.id}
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
 * size whatever the zoom, and the page in its frame, a look until it is used.
 */
const PageFrame = memo(function PageFrame(props: {
  readonly frame: Frame;
  readonly appId: string;
  readonly used: boolean;
}) {
  const { frame } = props;
  const side: ReviewSide = frame.page[frame.side];
  const name = `${frame.page.name}${frame.page.path === "/" ? "" : ` ${frame.page.path}`}`;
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
        style={{
          transform: "scale(calc(1 / var(--vz, 1)))",
          width: `calc(${String(frame.width)}px * var(--vz, 1))`,
        }}
      >
        <span className="min-w-0 truncate">
          <span className="font-medium text-foreground">{SIDE_HEAD[frame.side]}</span>
          <span className="opacity-70">{` · ${name} · ${side.copy}`}</span>
        </span>
      </div>
      <div
        className={`flex flex-col overflow-hidden bg-background ${props.used ? "pointer-events-auto ring-2 ring-primary" : "pointer-events-none ring-1 ring-foreground/10"}`}
        style={{ height: frame.height }}
      >
        {side.at.kind === "open" ? (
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
 * whatever the zoom; open, its words beside it. Left with nothing written, it is gone.
 */
function NotePin(props: {
  readonly change: string;
  readonly frame: Frame;
  readonly note: ReviewNote;
  readonly number: number;
  readonly open: boolean;
  readonly onOpen: (id: string | null) => void;
}) {
  const { note, frame, change } = props;
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (props.open) field.current?.focus();
  }, [props.open]);
  const close = () => {
    if (note.text.trim() === "") useReviewNotes.getState().remove(change, note.id);
    props.onOpen(null);
  };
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
        aria-label={`Note ${String(props.number)}${note.text ? `: ${note.text}` : ""}`}
        onClick={() => (props.open ? close() : props.onOpen(note.id))}
        paint="amber"
        pressable
        variant="sticky"
      >
        <span className="grid size-7 place-items-center">
          <Text variant="label">{String(props.number)}</Text>
        </span>
      </Card>
      {!props.open ? null : (
        <Card paint="amber" variant="sticky">
          <div className="flex w-72 flex-col gap-1 p-3">
            <div className="flex h-6 items-center gap-2">
              <Text className="min-w-0 flex-1" truncate variant="meta">
                {`${SIDE_HEAD[note.side]} · ${frame.page.name} · ${note.size === "phone" ? "Phone" : "Desktop"}`}
              </Text>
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
          </div>
        </Card>
      )}
    </div>
  );
}
