/**
 * The design's slides laid out over the canvas: each a picture in its order, dragged to another
 * place, taken out, or added from the screens that are not slides; the selected one's speaker notes
 * under them. The order goes into `design.json`, the notes into the slide's own file. Present and
 * the deck's PDF stand in the corner bar.
 */
import { FileTextIcon, MinusIcon, PlayIcon, PlusIcon, XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { designFileKind } from "@t3tools/shared/design/format";
import { moveSlide, screenNotes, withScreenNotes } from "@t3tools/shared/design/io/slides";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";
import { Toolbar } from "~/components/ui/toolbar";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import { Tip } from "../canvas/CanvasToolbar";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { composeLibraryOf, pageFilesOf } from "../panel/designFiles";
import { ScreenPicture } from "../panel/ScreenPicture";
import { exportDeck } from "./exportActs";
import { present, setPlaying, slidesOf } from "./playing";

const TILE_WIDTH = 240;

export function SlideSorter() {
  const store = useDesignSessionStore();
  const files = useDesignSession((s) => s.files);
  const manifest = useDesignSession((s) => s.manifest);
  const screens = useDesignSession((s) => s.screens);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const deck = useMemo(() => slidesOf(store.getState()), [store, manifest, screens]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = screens.filter(
    (screen) => designFileKind(screen) === "screen" && !deck.includes(screen),
  );
  const [selected, setSelected] = useState<string | null>(deck[0] ?? null);
  const [drag, setDrag] = useState<{ slide: string; order: ReadonlyArray<string> } | null>(null);
  const dragged = useRef<ReadonlyArray<string> | null>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setPlaying(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const order = drag?.order ?? deck;

  const design = useMemo(() => pageFilesOf(files), [files]);
  const library = composeLibraryOf(store.getState().library);
  const assetUrl = store.getState().assetUrl;
  const titleOf = (file: string) => store.getState().screenName(file);

  const setDeck = (next: ReadonlyArray<string>) =>
    store.getState().changeManifest((current) => ({ ...current, slides: [...next] }));

  // Each tile eases from where it stood to where the new order puts it.
  const tiles = useRef(new Map<string, HTMLElement>());
  const before = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    if (prefersReducedMotion()) return;
    for (const [slide, element] of tiles.current) {
      const was = before.current.get(slide);
      const now = element.getBoundingClientRect();
      if (!was || slide === drag?.slide) continue;
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if (dx !== 0 || dy !== 0) {
        element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
          duration: 180,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        });
      }
    }
  }, [order, drag?.slide]);
  const remember = () => {
    before.current = new Map(
      [...tiles.current].map(([slide, element]) => [slide, element.getBoundingClientRect()]),
    );
  };

  /** The gap among the slides nearest a point: before the tile it is over, or after it. */
  const gapAt = (x: number, y: number, slide: string): number => {
    let best = { gap: order.length, distance: Infinity };
    for (const [index, each] of order.entries()) {
      if (each === slide) continue;
      const rect = tiles.current.get(each)?.getBoundingClientRect();
      if (!rect) continue;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const distance = Math.hypot(x - cx, y - cy);
      if (distance < best.distance) best = { gap: x < cx ? index : index + 1, distance };
    }
    return best.gap;
  };

  const onPointerDown = (slide: string) => (event: React.PointerEvent<HTMLElement>) => {
    if (!mayEdit || event.button !== 0) return;
    setSelected(slide);
    const start = { x: event.clientX, y: event.clientY };
    let moving = false;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => {
      if (!moving && Math.hypot(moved.clientX - start.x, moved.clientY - start.y) < 4) return;
      moving = true;
      const gap = gapAt(moved.clientX, moved.clientY, slide);
      remember();
      dragged.current = moveSlide(deck, slide, gap);
      setDrag({ slide, order: dragged.current });
      target.style.transform = `translate(${moved.clientX - start.x}px, ${moved.clientY - start.y}px)`;
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
      target.style.transform = "";
      const next = dragged.current;
      dragged.current = null;
      setDrag(null);
      if (moving && next && next.join("\n") !== deck.join("\n")) setDeck(next);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };

  return (
    <div
      aria-label="Slides"
      className="absolute inset-0 z-50 flex flex-col bg-muted"
      data-canvas-chrome
      role="dialog"
    >
      <div className="flex items-center gap-2 p-3">
        <Toolbar aria-label="Slides" size="stage">
          <span className="px-2">
            <Text variant="heading">Slides</Text>
          </span>
          <Tip label="Present" side="bottom">
            <Button
              aria-label="Present"
              onClick={() => present(store.getState())}
              size="icon-sm"
              variant="ghost"
            >
              <PlayIcon aria-hidden />
            </Button>
          </Tip>
          <Tip label="Export the slides as a PDF" side="bottom">
            <Button
              aria-label="Export the slides as a PDF"
              onClick={() => void exportDeck(store)}
              size="icon-sm"
              variant="ghost"
            >
              <FileTextIcon aria-hidden />
            </Button>
          </Tip>
          <Tip keys="Esc" label="Close" side="bottom">
            <Button
              aria-label="Close"
              onClick={() => setPlaying(null)}
              size="icon-sm"
              variant="ghost"
            >
              <XIcon aria-hidden />
            </Button>
          </Tip>
        </Toolbar>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
        <ol className="flex flex-wrap gap-6">
          {order.map((slide, index) => (
            <li
              className="flex touch-none flex-col gap-2"
              key={slide}
              onPointerDown={onPointerDown(slide)}
              ref={(element) => {
                if (element) tiles.current.set(slide, element);
                else tiles.current.delete(slide);
              }}
              style={{ width: TILE_WIDTH, zIndex: drag?.slide === slide ? 1 : undefined }}
            >
              <div
                aria-current={selected === slide || undefined}
                className="aspect-video overflow-hidden rounded-control outline-2 outline-offset-2 outline-transparent aria-current:outline-primary"
              >
                <ScreenPicture
                  assetUrl={assetUrl}
                  className="size-full"
                  library={library}
                  design={design}
                  text={files.get(slide)?.text ?? ""}
                  title={titleOf(slide)}
                />
              </div>
              <div className="flex items-center gap-2">
                <Text variant="meta">{index + 1}</Text>
                <Text truncate variant="label">
                  {titleOf(slide)}
                </Text>
                {mayEdit ? (
                  <span className="ms-auto">
                    <Tip label="Take out of the slides" side="bottom">
                      <Button
                        aria-label="Take out of the slides"
                        onClick={() => setDeck(deck.filter((each) => each !== slide))}
                        onPointerDown={(event) => event.stopPropagation()}
                        size="icon-xs"
                        variant="ghost"
                      >
                        <MinusIcon aria-hidden />
                      </Button>
                    </Tip>
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
        {others.length > 0 && mayEdit ? (
          <section aria-label="Other screens" className="mt-8 flex flex-col gap-3">
            <Text variant="heading">Other screens</Text>
            <ul className="flex flex-wrap gap-2">
              {others.map((screen) => (
                <li key={screen}>
                  <Button onClick={() => setDeck([...deck, screen])} size="sm" variant="secondary">
                    <PlusIcon aria-hidden />
                    {titleOf(screen)}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      {selected !== null && files.has(selected) ? (
        <NotesField
          key={selected}
          mayEdit={mayEdit}
          notes={screenNotes(files.get(selected)!.text)}
          onSave={(notes) =>
            store.getState().changeDesign({
              files: [
                {
                  file: selected,
                  apply: (text) => (text === null ? undefined : withScreenNotes(text, notes)),
                  refused: "Those notes could not be saved: the slide is gone.",
                },
              ],
            })
          }
          title={titleOf(selected)}
        />
      ) : null}
    </div>
  );
}

/** A slide's speaker notes, saved when the field is left. */
function NotesField(props: {
  readonly notes: string;
  readonly title: string;
  readonly mayEdit: boolean;
  readonly onSave: (notes: string) => void;
}) {
  const [notes, setNotes] = useState(props.notes);
  return (
    <div className="flex flex-col gap-1.5 border-border border-t bg-background px-6 py-4">
      <Text variant="meta">Speaker notes · {props.title}</Text>
      <Textarea
        aria-label={`Speaker notes for ${props.title}`}
        disabled={!props.mayEdit}
        onBlur={() => {
          if (notes !== props.notes) props.onSave(notes);
        }}
        onChange={(event) => setNotes(event.target.value)}
        placeholder="What to say on this slide"
        rows={3}
        value={notes}
      />
    </div>
  );
}
