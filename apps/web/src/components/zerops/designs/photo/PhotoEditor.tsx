/**
 * The photo editor: pictures dropped on it become layers on the graphics card (`photoScreen.ts`);
 * move about and zoom, a soft brush, the layers (show, hide, order, opacity, blend), undo and redo.
 * Nothing is saved yet. Its page is the `photo` flow.
 */
import {
  BrushIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EyeIcon,
  EyeOffIcon,
  HandIcon,
  ImageUpIcon,
  LayersIcon,
  PlusIcon,
  Redo2Icon,
  StampIcon,
  Undo2Icon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { failureWords } from "@t3tools/shared/failureWords";

import { Button } from "~/components/ui/button";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { parseColor } from "~/components/ui/color.logic";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Row } from "~/components/ui/row";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Separator } from "~/components/ui/separator";
import { Slider } from "~/components/ui/slider";
import { Spinner, SpinnerOver } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { BLEND_MODES } from "../inspector/inspector.logic";
import { startWalk, walkOn, type Brush, type PenPoint, type Walk } from "./photoBrush.logic";
import {
  createPhotoScreen,
  type PhotoScreen,
  type Region,
  type ScreenLayer,
  type ScreenView,
} from "./photoScreen";
import { startPhotoWork, type PhotoWork } from "./photoWork";

interface Layer extends ScreenLayer {
  readonly name: string;
}

interface Picture {
  readonly w: number;
  readonly h: number;
  /** Bottom to top. */
  readonly layers: ReadonlyArray<Layer>;
}

type Step =
  | { readonly kind: "pixels"; readonly region: Region }
  | {
      readonly kind: "look";
      readonly before: ReadonlyArray<Layer>;
      readonly after: ReadonlyArray<Layer>;
    };

type Tool = "hand" | "brush" | "clone" | "heal";

/** Undo keeps at most this much of what strokes covered, the oldest going first. */
const KEPT_BYTES = 1024 * 1024 * 1024;

const keptBytes = (lists: ReadonlyArray<ReadonlyArray<Step>>) =>
  lists.flat().reduce((n, s) => n + (s.kind === "pixels" ? s.region.bytes : 0), 0);

const blendName = (mode: string) => mode[0]!.toUpperCase() + mode.slice(1).replaceAll("-", " ");

const rgbOf = (paint: string): readonly [number, number, number] => {
  const c = parseColor(paint) ?? { r: 0, g: 0, b: 0, a: 1 };
  return [c.r, c.g, c.b];
};

// ── Measures the trial's driver reads, in development only ──────────────────────────────────

const stats = {
  /** Frame intervals while a hand is on the picture (ms). */
  frames: [] as Array<number>,
  /** From a pointer event to the frame that drew it (ms). */
  answers: [] as Array<number>,
  /** CPU time of each drawn frame (ms). */
  draws: [] as Array<number>,
  log: [] as Array<string>,
};

function Amount({
  name,
  value,
  min,
  max,
  shown,
  onValue,
  onDone,
}: {
  readonly name: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly shown: string;
  readonly onValue: (value: number) => void;
  readonly onDone?: () => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <Text variant="label">{name}</Text>
        <Text variant="meta">{shown}</Text>
      </div>
      <Slider
        aria-label={name}
        max={max}
        min={min}
        onValueChange={(v) => onValue(Array.isArray(v) ? v[0]! : v)}
        onValueCommitted={() => onDone?.()}
        value={value}
      />
    </div>
  );
}

function ToolPress({
  tool,
  current,
  name,
  icon,
  onTool,
  card,
  tip,
}: {
  readonly tip?: string;
  readonly tool: Tool;
  readonly current: Tool;
  readonly name: string;
  readonly icon: ReactNode;
  readonly onTool: (tool: Tool) => void;
  readonly card?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const on = tool === current;
  // The first press picks the hand; the second opens its card under it.
  return (
    <Popover onOpenChange={(next) => setOpen(next && on && card !== undefined)} open={open}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              onClick={() => {
                if (!on) onTool(tool);
              }}
              render={
                <Button
                  aria-label={name}
                  aria-pressed={on}
                  data-pressed={on ? "" : undefined}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            />
          }
        >
          {icon}
        </TooltipTrigger>
        <TooltipPopup>{tip ?? name}</TooltipPopup>
      </Tooltip>
      {card === undefined ? null : (
        <PopoverPopup align="start" sideOffset={8}>
          <div className="flex w-64 flex-col gap-3">{card}</div>
        </PopoverPopup>
      )}
    </Popover>
  );
}

/** Heal's sign: a plaster across, its pad in the middle. */
function PlasterIcon() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      <rect height="9" rx="4.5" transform="rotate(-45 12 12)" width="20" x="2" y="7.5" />
      <rect height="6" rx="1" transform="rotate(-45 12 12)" width="6" x="9" y="9" />
    </svg>
  );
}

function LayerRow({
  layer,
  thumb,
  active,
  top,
  bottom,
  onPick,
  onLook,
  onMove,
}: {
  readonly layer: Layer;
  /** The layer small, as a picture's address. */
  readonly thumb: string | undefined;
  readonly active: boolean;
  readonly top: boolean;
  readonly bottom: boolean;
  readonly onPick: () => void;
  readonly onLook: (
    change: Partial<Pick<Layer, "visible" | "opacity" | "blend">>,
    done: boolean,
  ) => void;
  readonly onMove: (by: 1 | -1) => void;
}) {
  return (
    <Row
      control={
        <div className="flex items-center gap-0.5">
          <Popover>
            <Tooltip>
              <TooltipTrigger
                render={
                  <PopoverTrigger
                    render={
                      <Button size="xs" variant="ghost">
                        <span className="tabular-nums">{Math.round(layer.opacity * 100)} %</span>
                      </Button>
                    }
                  />
                }
              />
              <TooltipPopup>{blendName(layer.blend)}</TooltipPopup>
            </Tooltip>
            <PopoverPopup align="end" sideOffset={6}>
              <div className="flex w-56 flex-col gap-3">
                <Amount
                  max={100}
                  min={0}
                  name="Opacity"
                  onDone={() => onLook({}, true)}
                  onValue={(v) => onLook({ opacity: v / 100 }, false)}
                  shown={`${Math.round(layer.opacity * 100)} %`}
                  value={Math.round(layer.opacity * 100)}
                />
                <Select
                  onValueChange={(v: unknown) => onLook({ blend: String(v) }, true)}
                  value={layer.blend}
                >
                  <SelectTrigger aria-label="Blend">
                    <SelectValue>{(v: unknown) => blendName(String(v))}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {BLEND_MODES.map((m) => (
                      <SelectItem key={m} value={m}>
                        {blendName(m)}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                <div className="flex gap-1.5">
                  <Button disabled={top} onClick={() => onMove(1)} size="sm" variant="secondary">
                    <ChevronUpIcon />
                    Move up
                  </Button>
                  <Button
                    disabled={bottom}
                    onClick={() => onMove(-1)}
                    size="sm"
                    variant="secondary"
                  >
                    <ChevronDownIcon />
                    Move down
                  </Button>
                </div>
              </div>
            </PopoverPopup>
          </Popover>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={layer.visible ? "Hide" : "Show"}
                  onClick={() => onLook({ visible: !layer.visible }, true)}
                  size="icon-xs"
                  variant="ghost"
                />
              }
            >
              {layer.visible ? <EyeIcon /> : <EyeOffIcon />}
            </TooltipTrigger>
            <TooltipPopup>{layer.visible ? "Hide" : "Show"}</TooltipPopup>
          </Tooltip>
        </div>
      }
      lead={
        <PictureFrame className="size-full" size="mark" waiting={thumb === undefined}>
          {thumb === undefined ? null : (
            <img alt="" className="size-full object-contain" src={thumb} />
          )}
        </PictureFrame>
      }
      onPress={onPick}
      picked={active}
      pressProps={active ? { "aria-current": "true" } : {}}
      size="sm"
      thumbnail
      title={<span className={layer.visible ? "" : "text-muted-foreground"}>{layer.name}</span>}
    />
  );
}

export function PhotoEditor() {
  const stage = useRef<HTMLDivElement>(null);
  const gl = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const screen = useRef<PhotoScreen | null>(null);
  const [pic, setPic] = useState<Picture | null>(null);
  const picRef = useRef<Picture | null>(null);
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("brush");
  const [brush, setBrush] = useState({
    size: 80,
    softness: 0.7,
    flow: 0.6,
    opacity: 1,
    paint: "#f2c94c",
  });
  const brushRef = useRef(brush);
  const [retouch, setRetouch] = useState({ cloneSize: 120, cloneSoftness: 0.5, healSize: 60 });
  const retouchRef = useRef(retouch);
  const [healing, setHealing] = useState(false);
  const [thumbs, setThumbs] = useState<Readonly<Record<number, string>>>({});
  const work = useRef<PhotoWork | null>(null);
  // Clone and heal take from where ⌥ was pressed; the first stroke after fixes the distance.
  const source = useRef<{ x: number; y: number } | null>(null);
  const offset = useRef<{ dx: number; dy: number } | null>(null);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  useEffect(() => {
    brushRef.current = brush;
    retouchRef.current = retouch;
    activeRef.current = active;
  });
  const [steps, setSteps] = useState({ back: 0, forward: 0 });
  const undoList = useRef<Array<Step>>([]);
  const redoList = useRef<Array<Step>>([]);
  const view = useRef<ScreenView>({ scale: 1, x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const nextKey = useRef(1);
  const fileInput = useRef<HTMLInputElement>(null);
  const frameWanted = useRef(false);
  const waitingEvents = useRef<Array<number>>([]);

  const frame = useCallback((t: number) => {
    frameWanted.current = false;
    const ms = screen.current?.draw() ?? 0;
    if (ms > 0) stats.draws.push(ms);
    for (const at of waitingEvents.current.splice(0)) stats.answers.push(t - at);
  }, []);
  // The layers' small pictures, after their pixels changed.
  const thumbOf = useCallback((keys: ReadonlyArray<number>) => {
    const s = screen.current;
    if (!s) return;
    const next: Record<number, string> = {};
    for (const key of keys) {
      const t = s.thumbnail(key, 104);
      if (!t) continue;
      const c = document.createElement("canvas");
      c.width = t.w;
      c.height = t.h;
      c.getContext("2d")?.putImageData(
        new ImageData(Uint8ClampedArray.from(t.pixels), t.w, t.h),
        0,
        0,
      );
      next[key] = c.toDataURL();
    }
    setThumbs((was) => ({ ...was, ...next }));
  }, []);
  const want = useCallback(() => {
    if (frameWanted.current) return;
    frameWanted.current = true;
    requestAnimationFrame(frame);
  }, [frame]);

  useEffect(() => {
    // Once per canvas: a second context on it would be the first one.
    screen.current ??= createPhotoScreen(gl.current!, [0.93, 0.93, 0.94]);
    if (!screen.current) setFailed("This browser draws no WebGL2");
    const fit = () => {
      const r = stage.current!.getBoundingClientRect();
      screen.current?.resize(r.width, r.height, devicePixelRatio);
      over.current!.width = Math.round(r.width * devicePixelRatio);
      over.current!.height = Math.round(r.height * devicePixelRatio);
      want();
    };
    work.current ??= startPhotoWork();
    const ro = new ResizeObserver(fit);
    ro.observe(stage.current!);
    return () => ro.disconnect();
  }, [want]);

  const show = useCallback(
    (next: Picture) => {
      picRef.current = next;
      setPic(next);
      screen.current?.setLayers(next.layers);
      want();
    },
    [want],
  );

  const placeView = useCallback(
    (v: ScreenView) => {
      view.current = v;
      screen.current?.setView(v);
      setZoom(v.scale);
      want();
    },
    [want],
  );
  const fitView = useCallback(
    (p: { w: number; h: number }) => {
      const r = stage.current!.getBoundingClientRect();
      const scale = Math.min((r.width - 96) / p.w, (r.height - 128) / p.h, 1);
      placeView({ scale, x: (r.width - p.w * scale) / 2, y: (r.height - p.h * scale) / 2 + 24 });
    },
    [placeView],
  );
  const zoomTo = useCallback(
    (scale: number, cx?: number, cy?: number) => {
      const r = stage.current!.getBoundingClientRect();
      const v = view.current;
      const x = cx ?? r.width / 2;
      const y = cy ?? r.height / 2;
      const s = Math.min(32, Math.max(0.02, scale));
      placeView({ scale: s, x: x - ((x - v.x) / v.scale) * s, y: y - ((y - v.y) / v.scale) * s });
    },
    [placeView],
  );

  // ── History ──
  const pushStep = useCallback((step: Step) => {
    undoList.current.push(step);
    for (const s of redoList.current) if (s.kind === "pixels") screen.current?.forget(s.region);
    redoList.current = [];
    while (
      keptBytes([undoList.current, redoList.current]) > KEPT_BYTES &&
      undoList.current.length > 1
    ) {
      const old = undoList.current.shift()!;
      if (old.kind === "pixels") screen.current?.forget(old.region);
    }
    setSteps({ back: undoList.current.length, forward: 0 });
  }, []);
  const travel = useCallback(
    (back: boolean) => {
      const p = picRef.current;
      const step = (back ? undoList.current : redoList.current).pop();
      if (!p || !step) return;
      (back ? redoList.current : undoList.current).push(step);
      setSteps({ back: undoList.current.length, forward: redoList.current.length });
      if (step.kind === "pixels") {
        screen.current?.swap(step.region);
        thumbOf([step.region.key]);
        want();
      } else show({ ...p, layers: back ? step.before : step.after });
    },
    [show, thumbOf, want],
  );

  // A layer setting: shown at once; `done` makes it one step back.
  const lookFrom = useRef<ReadonlyArray<Layer> | null>(null);
  const changeLook = useCallback(
    (make: (layers: ReadonlyArray<Layer>) => ReadonlyArray<Layer>, done: boolean) => {
      const p = picRef.current;
      if (!p) return;
      lookFrom.current ??= p.layers;
      const after = make(p.layers);
      show({ ...p, layers: after });
      if (done) {
        const before = lookFrom.current;
        lookFrom.current = null;
        if (before !== after) pushStep({ kind: "look", before, after });
      }
    },
    [pushStep, show],
  );

  // ── Opening ──
  const open = useCallback(
    async (files: ReadonlyArray<File>) => {
      const s = screen.current;
      if (!s || files.length === 0) return;
      setOpening(true);
      setFailed(null);
      try {
        const t0 = performance.now();
        const bitmaps = await Promise.all(
          files.map((f) =>
            createImageBitmap(f, { premultiplyAlpha: "none", colorSpaceConversion: "none" }),
          ),
        );
        const t1 = performance.now();
        const before = picRef.current;
        const fresh = before === null;
        const w = fresh ? bitmaps[0]!.width : before.w;
        const h = fresh ? bitmaps[0]!.height : before.h;
        s.setPicture(w, h);
        const added: Array<Layer> = bitmaps.map((b, i) => {
          const key = nextKey.current++;
          s.putLayer(key, b.width, b.height, b);

          return {
            key,
            name: files[i]!.name.replace(/\.[^.]+$/u, ""),
            visible: true,
            opacity: 1,
            blend: "normal",
            x: Math.round((w - b.width) / 2),
            y: Math.round((h - b.height) / 2),
            w: b.width,
            h: b.height,
          };
        });
        const next: Picture = { w, h, layers: [...(before?.layers ?? []), ...added] };
        if (fresh) {
          undoList.current = [];
          redoList.current = [];
          setSteps({ back: 0, forward: 0 });
        }
        setActive(added.at(-1)!.key);
        show(next);
        thumbOf(added.map((l) => l.key));
        if (fresh) fitView(next);
        stats.log.push(
          `opened ${files.length} in ${Math.round(t1 - t0)} ms decode, ${Math.round(performance.now() - t1)} ms to the card`,
        );
      } catch (error) {
        setFailed(failureWords(error, "These pictures could not be opened"));
      } finally {
        setOpening(false);
      }
    },
    [fitView, show, thumbOf],
  );

  const newLayer = useCallback(() => {
    const p = picRef.current;
    const s = screen.current;
    if (!p || !s) return;
    const key = nextKey.current++;
    s.putLayer(key, p.w, p.h);
    const layer: Layer = {
      key,
      name: `Layer ${p.layers.length + 1}`,
      visible: true,
      opacity: 1,
      blend: "normal",
      x: 0,
      y: 0,
      w: p.w,
      h: p.h,
    };
    changeLook((ls) => [...ls, layer], true);
    thumbOf([key]);
    setActive(key);
  }, [changeLook, thumbOf]);

  // ── Hands on the picture ──
  const toPicture = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect();
    const v = view.current;
    return { x: (e.clientX - r.left - v.x) / v.scale, y: (e.clientY - r.top - v.y) / v.scale };
  };
  const drag = useRef<
    | { kind: "pan"; x: number; y: number; vx: number; vy: number }
    | {
        kind: "stroke";
        layer: Layer;
        brush: Brush;
        walk: Walk;
        box: { x0: number; y0: number; x1: number; y1: number };
      }
    | null
  >(null);
  const spaceHeld = useRef(false);
  const pointer = useRef<{ x: number; y: number } | null>(null);

  const drawOver = useCallback(() => {
    const c = over.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    const p = pointer.current;
    if (!p || tool === "hand" || spaceHeld.current) return;
    const v = view.current;
    const size =
      tool === "brush"
        ? brushRef.current.size
        : tool === "clone"
          ? retouchRef.current.cloneSize
          : retouchRef.current.healSize;
    // Where clone and heal take from: under the cross.
    const from = offset.current
      ? { x: p.x + offset.current.dx * v.scale, y: p.y + offset.current.dy * v.scale }
      : source.current && tool !== "brush"
        ? { x: source.current.x * v.scale + v.x, y: source.current.y * v.scale + v.y }
        : null;
    if (from && tool !== "brush") {
      g.beginPath();
      g.moveTo(from.x - 7, from.y);
      g.lineTo(from.x + 7, from.y);
      g.moveTo(from.x, from.y - 7);
      g.lineTo(from.x, from.y + 7);
      g.strokeStyle = "rgba(0,0,0,0.55)";
      g.lineWidth = 2.5;
      g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.9)";
      g.lineWidth = 1;
      g.stroke();
    }
    g.beginPath();
    g.arc(p.x, p.y, Math.max(2, (size * v.scale) / 2), 0, Math.PI * 2);
    g.strokeStyle = "rgba(0,0,0,0.55)";
    g.lineWidth = 1.5;
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 0.75;
    g.stroke();
  }, [tool]);

  const watching = useRef(false);
  const watchFrames = () => {
    if (watching.current) return;
    watching.current = true;
    let last = performance.now();
    const tick = (t: number) => {
      stats.frames.push(t - last);
      last = t;
      if (drag.current) requestAnimationFrame(tick);
      else watching.current = false;
    };
    requestAnimationFrame(tick);
  };

  const penOf = (e: PointerEvent, layer: Layer): PenPoint => {
    const q = toPicture(e);
    return {
      x: q.x - layer.x,
      y: q.y - layer.y,
      pressure: e.pointerType === "mouse" ? 1 : e.pressure,
    };
  };

  const onDown = (e: React.PointerEvent) => {
    const p = picRef.current;
    const s = screen.current;
    if (!p || !s || e.button !== 0) return;
    // A press that closes an open card only closes it: one press, one outcome.
    if (
      document.querySelector(
        '[data-slot="popover-popup"],[data-slot="menu-popup"],[data-slot="select-popup"]',
      )
    )
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    watchFrames();
    if (tool === "hand" || spaceHeld.current) {
      drag.current = {
        kind: "pan",
        x: e.clientX,
        y: e.clientY,
        vx: view.current.x,
        vy: view.current.y,
      };
      return;
    }
    const layer = p.layers.find((l) => l.key === activeRef.current);
    if (!layer || !layer.visible || healing) return;
    const at = toPicture(e);
    if ((tool === "clone" || tool === "heal") && e.altKey) {
      source.current = at;
      offset.current = null;
      drawOver();
      return;
    }
    if (tool === "clone" && !source.current) return;
    if (source.current && !offset.current)
      offset.current = {
        dx: Math.round(source.current.x - at.x),
        dy: Math.round(source.current.y - at.y),
      };
    const b = brushRef.current;
    const r = retouchRef.current;
    const pen = e.pointerType === "pen";
    const brushNow: Brush =
      tool === "clone"
        ? {
            size: r.cloneSize,
            hardness: 1 - r.cloneSoftness,
            flow: 1,
            opacity: 1,
            color: [0, 0, 0],
            pen,
            from: offset.current!,
          }
        : tool === "heal"
          ? {
              size: r.healSize,
              hardness: 0.75,
              flow: 1,
              opacity: 0.45,
              color: [0.45, 0.45, 0.5],
              pen,
              marks: true,
            }
          : {
              size: b.size,
              hardness: 1 - b.softness,
              flow: b.flow,
              opacity: b.opacity,
              color: rgbOf(b.paint),
              pen,
            };
    s.strokeBegin(layer.key, brushNow);
    const first = penOf(e.nativeEvent, layer);
    const { walk, dabs } = startWalk(brushNow, first);
    s.strokeDabs(dabs);
    drag.current = {
      kind: "stroke",
      layer,
      brush: brushNow,
      walk,
      box: { x0: first.x, y0: first.y, x1: first.x, y1: first.y },
    };
    waitingEvents.current.push(e.timeStamp);
    want();
  };

  const onMove = (e: React.PointerEvent) => {
    const r = stage.current!.getBoundingClientRect();
    pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    const d = drag.current;
    if (d?.kind === "pan") {
      placeView({ ...view.current, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y });
      waitingEvents.current.push(e.timeStamp);
    } else if (d?.kind === "stroke") {
      const evs = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
      const pts = (evs.length > 0 ? evs : [e.nativeEvent]).map((ev) => penOf(ev, d.layer));
      for (const q of pts)
        d.box = {
          x0: Math.min(d.box.x0, q.x),
          y0: Math.min(d.box.y0, q.y),
          x1: Math.max(d.box.x1, q.x),
          y1: Math.max(d.box.y1, q.y),
        };
      const { walk, dabs } = walkOn(d.brush, d.walk, pts);
      d.walk = walk;
      screen.current?.strokeDabs(dabs);
      waitingEvents.current.push(e.timeStamp);
      want();
    }
    drawOver();
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === "stroke" && d.brush.marks) {
      // Heal: the marked place goes to the worker with the pixels round it, and comes back healed.
      const s = screen.current;
      const radius = Math.max(d.box.x1 - d.box.x0, d.box.y1 - d.box.y0) / 2 + d.brush.size / 2;
      const from = offset.current;
      const pad = Math.ceil(from ? Math.hypot(from.dx, from.dy) + d.brush.size : radius * 4.3 + 4);
      const taken = s?.strokeTake(pad);
      want();
      if (!s || !taken || !work.current) return;
      setHealing(true);
      void work.current
        .heal({
          pixels: taken.pixels,
          w: taken.w,
          h: taken.h,
          mask: taken.mask,
          ...(from ? { source: from } : {}),
        })
        .then((out) => {
          const region = s.putPixels(taken.key, taken.x, taken.y, taken.w, taken.h, out.pixels);
          thumbOf([taken.key]);
          if (region) pushStep({ kind: "pixels", region });
          want();
        })
        .finally(() => setHealing(false));
      return;
    }
    if (d?.kind === "stroke") {
      const region = screen.current?.strokeEnd();
      thumbOf([d.layer.key]);
      if (region) pushStep({ kind: "pixels", region });
      want();
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!picRef.current) return;
    const r = stage.current!.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey)
      zoomTo(
        view.current.scale * Math.exp(-e.deltaY * 0.01),
        e.clientX - r.left,
        e.clientY - r.top,
      );
    else placeView({ ...view.current, x: view.current.x - e.deltaX, y: view.current.y - e.deltaY });
    drawOver();
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,[role=slider]")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        travel(!e.shiftKey);
      } else if (e.key === " ") spaceHeld.current = true;
      else if (!mod && e.key === "h") setTool("hand");
      else if (!mod && e.key === "b") setTool("brush");
      else if (!mod && e.key === "s") setTool("clone");
      else if (!mod && e.key === "j") setTool("heal");
      else if (!mod && (e.key === "[" || e.key === "]")) {
        // The tip of the hand in use, a step larger or smaller.
        const grow = (n: number) =>
          Math.max(2, Math.min(800, Math.round(n * (e.key === "]" ? 1.25 : 0.8))));
        if (tool === "clone") setRetouch((r) => ({ ...r, cloneSize: grow(r.cloneSize) }));
        else if (tool === "heal") setRetouch((r) => ({ ...r, healSize: grow(r.healSize) }));
        else setBrush((b) => ({ ...b, size: grow(b.size) }));
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === " ") spaceHeld.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [tool, travel]);

  // The trial's driver reads the measures and the picture as the card composed it.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    Object.assign(window, {
      __photo: {
        stats,
        state: () => ({
          open: picRef.current !== null,
          zoom: view.current.scale,
          view: view.current,
          layers: picRef.current?.layers.length ?? 0,
          steps: undoList.current.length,
        }),
        readPicture: () => screen.current?.readPicture(),
        /** Draws `n` whole frames, each waited for on the card: what a frame really costs (ms). */
        drawTimed: (n: number) => {
          const g = gl.current?.getContext("webgl2");
          const px = new Uint8Array(4);
          const out: Array<number> = [];
          for (let i = 0; i < n; i++) {
            screen.current?.setView(view.current);
            const t = performance.now();
            screen.current?.draw();
            g?.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
            out.push(performance.now() - t);
          }
          return out;
        },
        setLooks: (looks: ReadonlyArray<Partial<Layer>>) => {
          const p = picRef.current;
          if (p) show({ ...p, layers: p.layers.map((l, i) => ({ ...l, ...looks[i] })) });
        },
      },
    });
  });

  const b = brush;
  const rt = retouch;
  const cloneCard = (
    <>
      <Amount
        max={800}
        min={2}
        name="Size"
        onValue={(v) => setRetouch({ ...rt, cloneSize: v })}
        shown={`${rt.cloneSize} px`}
        value={rt.cloneSize}
      />
      <Amount
        max={100}
        min={0}
        name="Softness"
        onValue={(v) => setRetouch({ ...rt, cloneSoftness: v / 100 })}
        shown={`${Math.round(rt.cloneSoftness * 100)} %`}
        value={Math.round(rt.cloneSoftness * 100)}
      />
    </>
  );
  const healCard = (
    <Amount
      max={400}
      min={4}
      name="Size"
      onValue={(v) => setRetouch({ ...rt, healSize: v })}
      shown={`${rt.healSize} px`}
      value={rt.healSize}
    />
  );
  const brushCard = (
    <>
      <Amount
        max={800}
        min={2}
        name="Size"
        onValue={(v) => setBrush({ ...b, size: v })}
        shown={`${b.size} px`}
        value={b.size}
      />
      <Amount
        max={100}
        min={0}
        name="Softness"
        onValue={(v) => setBrush({ ...b, softness: v / 100 })}
        shown={`${Math.round(b.softness * 100)} %`}
        value={Math.round(b.softness * 100)}
      />
      <Amount
        max={100}
        min={1}
        name="Flow"
        onValue={(v) => setBrush({ ...b, flow: v / 100 })}
        shown={`${Math.round(b.flow * 100)} %`}
        value={Math.round(b.flow * 100)}
      />
      <Amount
        max={100}
        min={1}
        name="Opacity"
        onValue={(v) => setBrush({ ...b, opacity: v / 100 })}
        shown={`${Math.round(b.opacity * 100)} %`}
        value={Math.round(b.opacity * 100)}
      />
      <div className="flex items-center justify-between gap-3">
        <Text variant="label">Colour</Text>
        <Popover>
          <PopoverTrigger render={<Button aria-label="Colour" size="icon-xs" variant="ghost" />}>
            <ColorSwatch value={b.paint} />
          </PopoverTrigger>
          <PopoverPopup align="end" sideOffset={8}>
            <ColorPicker
              onValueChange={(paint) => setBrush((x) => ({ ...x, paint }))}
              onValueCommit={(paint) => setBrush((x) => ({ ...x, paint }))}
              value={b.paint}
            />
          </PopoverPopup>
        </Popover>
      </div>
    </>
  );
  const rows = pic ? pic.layers.toReversed() : [];

  return (
    <div className="fixed inset-0 overflow-hidden bg-background text-foreground">
      <div
        className="absolute inset-0 touch-none"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void open([...e.dataTransfer.files]);
        }}
        onPointerCancel={onUp}
        onPointerDown={onDown}
        onPointerLeave={() => {
          pointer.current = null;
          drawOver();
        }}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onWheel={onWheel}
        ref={stage}
        style={{ cursor: !pic ? "default" : tool === "hand" ? "grab" : "none" }}
      >
        <canvas className="absolute inset-0 size-full" ref={gl} />
        <canvas className="pointer-events-none absolute inset-0 size-full" ref={over} />
        {pic || opening ? null : (
          <div className="absolute inset-0 grid place-items-center">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ImageUpIcon />
                </EmptyMedia>
                <EmptyTitle>Drop pictures here</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                {failed ? <Text variant="error">{failed}</Text> : null}
                <Button onClick={() => fileInput.current?.click()} variant="secondary">
                  Open pictures
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        )}
        {opening ? (
          <div className="absolute inset-0 grid place-items-center">
            <Spinner aria-label="Opening" size="lg" />
          </div>
        ) : null}
      </div>
      <input
        accept="image/*"
        className="hidden"
        multiple
        onChange={(e) => {
          void open([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
        ref={fileInput}
        type="file"
      />
      <div className="pointer-events-none absolute inset-x-4 top-4 flex items-start justify-between gap-4">
        <Toolbar aria-label="Hands" className="pointer-events-auto" size="stage">
          <ToolPress
            current={tool}
            icon={<HandIcon />}
            name="Move about"
            onTool={setTool}
            tool="hand"
          />
          <ToolPress
            card={brushCard}
            current={tool}
            icon={<BrushIcon />}
            name="Brush"
            onTool={setTool}
            tool="brush"
          />
          <ToolPress
            card={cloneCard}
            current={tool}
            icon={<StampIcon />}
            name="Clone"
            tip="Clone · ⌥ click where to take from"
            onTool={setTool}
            tool="clone"
          />
          <ToolPress
            card={healCard}
            current={tool}
            icon={
              <SpinnerOver waitsFor={healing ? "Healing" : undefined}>
                <PlasterIcon />
              </SpinnerOver>
            }
            name="Heal"
            tip="Heal · ⌥ click where to take from, or it finds a place"
            onTool={setTool}
            tool="heal"
          />
          <Separator className="mx-1 h-4" orientation="vertical" />
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Undo"
                  disabled={steps.back === 0}
                  onClick={() => travel(true)}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <Undo2Icon />
            </TooltipTrigger>
            <TooltipPopup>Undo</TooltipPopup>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Redo"
                  disabled={steps.forward === 0}
                  onClick={() => travel(false)}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <Redo2Icon />
            </TooltipTrigger>
            <TooltipPopup>Redo</TooltipPopup>
          </Tooltip>
        </Toolbar>
        <Toolbar aria-label="Picture" className="pointer-events-auto" size="stage">
          <Menu>
            <MenuTrigger render={<Button disabled={!pic} size="sm" variant="ghost" />}>
              <span className="tabular-nums">{Math.round(zoom * 100)} %</span>
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => pic && fitView(pic)}>Fit</MenuItem>
              <MenuItem onClick={() => zoomTo(1)}>100 %</MenuItem>
              <MenuItem onClick={() => zoomTo(zoom * 2)}>Zoom in</MenuItem>
              <MenuItem onClick={() => zoomTo(zoom / 2)}>Zoom out</MenuItem>
            </MenuPopup>
          </Menu>
          <Popover>
            <Tooltip>
              <TooltipTrigger
                render={
                  <PopoverTrigger
                    render={
                      <Button aria-label="Layers" disabled={!pic} size="icon-sm" variant="ghost" />
                    }
                  />
                }
              >
                <LayersIcon />
              </TooltipTrigger>
              <TooltipPopup>Layers</TooltipPopup>
            </Tooltip>
            <PopoverPopup align="end" sideOffset={8}>
              <div className="flex w-80 flex-col gap-2">
                <div className="flex max-h-96 flex-col overflow-y-auto">
                  {rows.map((layer, i) => (
                    <LayerRow
                      active={layer.key === active}
                      thumb={thumbs[layer.key]}
                      bottom={i === rows.length - 1}
                      key={layer.key}
                      layer={layer}
                      onLook={(change, done) =>
                        changeLook(
                          (ls) => ls.map((l) => (l.key === layer.key ? { ...l, ...change } : l)),
                          done,
                        )
                      }
                      onMove={(by) =>
                        changeLook((ls) => {
                          const list = [...ls];
                          const at = list.findIndex((l) => l.key === layer.key);
                          const to = at + by;
                          if (to < 0 || to >= list.length) return ls;
                          [list[at], list[to]] = [list[to]!, list[at]!];
                          return list;
                        }, true)
                      }
                      onPick={() => setActive(layer.key)}
                      top={i === 0}
                    />
                  ))}
                </div>
                <Separator />
                <div className="flex gap-1.5">
                  <Button onClick={newLayer} size="sm" variant="secondary">
                    <PlusIcon />
                    New layer
                  </Button>
                  <Button onClick={() => fileInput.current?.click()} size="sm" variant="secondary">
                    <ImageUpIcon />
                    Add pictures
                  </Button>
                </div>
              </div>
            </PopoverPopup>
          </Popover>
        </Toolbar>
      </div>
    </div>
  );
}
