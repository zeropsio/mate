/**
 * The photo editor: pictures dropped on it become layers on the graphics card (`photoScreen.ts`);
 * move about and zoom, a soft brush, the layers (show, hide, order, opacity, blend), undo and redo.
 * Nothing is saved yet. Its page is the `photo` flow.
 */
import {
  BrushIcon,
  ChevronLeftIcon,
  DownloadIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EyeIcon,
  EyeOffIcon,
  HandIcon,
  ImageUpIcon,
  LayersIcon,
  PlusIcon,
  LassoIcon,
  SlidersHorizontalIcon,
  SplineIcon,
  SunMoonIcon,
  Redo2Icon,
  MousePointerClickIcon,
  SquareDashedIcon,
  WandSparklesIcon,
  StampIcon,
  Undo2Icon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { failureWords } from "@t3tools/shared/failureWords";

import { Button } from "~/components/ui/button";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { parseColor } from "~/components/ui/color.logic";
import { Dot } from "~/components/ui/dot";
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
import { Switch } from "~/components/ui/switch";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { BLEND_MODES } from "../inspector/inspector.logic";
import { startWalk, walkOn, type Brush, type PenSample, type Walk } from "./photoBrush.logic";
import {
  createPhotoScreen,
  maskKey,
  type PhotoScreen,
  type Region,
  type ScreenLayer,
  type ScreenView,
} from "./photoScreen";
import {
  adjustmentTable,
  curveValues,
  FLAT_CURVE,
  PLAIN_LEVELS,
  type Adjustment,
  type CurvePoint,
} from "./photoAdjust.logic";
import type { Keep, WriteLayer } from "./photoPsd.logic";
import type { SelectOp } from "./photoSelect.logic";
import { SAM_SIDE } from "./photoSam";
import { holdAppSize, isPinch, keepGesture, keepPinch } from "../canvas/wheelOwner";
import type { Cut } from "./photoMatte.logic";
import type { Note } from "./photoPsd.logic";
import { startPhotoWork, type PhotoWork, type SelectMake } from "./photoWork";

interface Layer extends ScreenLayer {
  readonly name: string;
  /** An adjustment layer's settings. */
  readonly adjust?: Adjustment;
  /** From a Photoshop file: what goes back into it untouched (a text layer's words, effects). */
  readonly keep?: Keep;
  /** Its mask kept but not used. */
  readonly maskOff?: boolean;
}

/** How a new selection meets the one there is, by the keys held (as Photoshop's). */
const opOf = (e: { shiftKey: boolean; altKey: boolean }): SelectOp =>
  e.shiftKey && e.altKey ? "intersect" : e.shiftKey ? "add" : e.altKey ? "subtract" : "replace";

interface Picture {
  readonly w: number;
  readonly h: number;
  /** What opening or writing its Photoshop file left out or shows otherwise. */
  readonly notes: ReadonlyArray<Note>;
  /** Bottom to top. */
  readonly layers: ReadonlyArray<Layer>;
}

type Step =
  | { readonly kind: "pixels"; readonly region: Region }
  | {
      readonly kind: "selection";
      readonly before: Uint8Array | null;
      readonly after: Uint8Array | null;
    }
  | {
      readonly kind: "look";
      readonly before: ReadonlyArray<Layer>;
      readonly after: ReadonlyArray<Layer>;
    }
  /** Several made by one press, undone as one. */
  | { readonly kind: "together"; readonly steps: ReadonlyArray<Step> };

/** A new picture's heal tip, as a share of its long side: too large does no harm (the shade is fitted inside the tip), too small half-heals a spot. */
const HEAL_SHARE = 0.02;

/** How much of the picture (screen pixels) stays in view on each side however it is moved. */
const KEEP = 80;

type Tool = "hand" | "wand" | "lasso" | "pick" | "brush" | "clone" | "heal" | "tone";

/** Undo keeps at most this much of what strokes covered, the oldest going first. */
const KEPT_BYTES = 1024 * 1024 * 1024;

/** The pixels a step keeps on the graphics card. */
const regionsOf = (s: Step): ReadonlyArray<Region> =>
  s.kind === "pixels" ? [s.region] : s.kind === "together" ? s.steps.flatMap(regionsOf) : [];
const keptBytes = (lists: ReadonlyArray<ReadonlyArray<Step>>) =>
  lists
    .flat()
    .flatMap(regionsOf)
    .reduce((n, r) => n + r.bytes, 0);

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
  /** The cut-out model's own answer, before the matte step. */
  matte: null as { side: number; values: Float32Array } | null,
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
  /** The value let go of: with keys, it comes in the same moment as the change. */
  readonly onDone?: (value: number) => void;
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
        onValueCommitted={(v) => onDone?.(Array.isArray(v) ? v[0]! : v)}
        value={value}
      />
    </div>
  );
}

/** One kind of thing a Photoshop file has that is shown otherwise; the layers it is on, on a press. */
function NoteLine({ note }: { readonly note: Note }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <Text variant="note">{note.line}</Text>
      {note.names.length > 0 ? (
        <Popover>
          <PopoverTrigger render={<Button size="xs" variant="ghost-muted" />}>Which</PopoverTrigger>
          <PopoverPopup align="end" sideOffset={4}>
            <div className="flex max-h-60 w-56 flex-col gap-0.5 overflow-y-auto">
              {[...Map.groupBy(note.names, (name) => name)].map(([name, same]) => (
                <Text key={name} variant="note">
                  {same.length > 1 ? `${name} ×${same.length}` : name}
                </Text>
              ))}
            </div>
          </PopoverPopup>
        </Popover>
      ) : null}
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

/** A curve's points on a square: a press adds a point, a drag moves it, out of the square removes it. */
function CurveEditor({
  points,
  onPoints,
}: {
  readonly points: ReadonlyArray<CurvePoint>;
  readonly onPoints: (points: ReadonlyArray<CurvePoint>, done: boolean) => void;
}) {
  const box = useRef<SVGSVGElement>(null);
  const held = useRef<number | null>(null);
  const S = 208;
  const at = (e: React.PointerEvent): CurvePoint => {
    const r = box.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height];
  };
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const values = useMemo(() => curveValues(points), [points]);
  const path = useMemo(
    () =>
      Array.from(values, (v, i) => `${i === 0 ? "M" : "L"}${(i / 255) * S},${(1 - v) * S}`).join(
        " ",
      ),
    [values],
  );
  return (
    <PictureFrame size="control">
      <svg
        aria-label="Curve"
        className="block touch-none"
        height={S}
        onPointerDown={(e) => {
          const [x, y] = at(e);
          let k = points.findIndex(([px, py]) => Math.hypot(px - x, py - y) < 0.06);
          if (k < 0) {
            const next = [...points, [clamp(x), clamp(y)] as const].toSorted((a, b) => a[0] - b[0]);
            k = next.findIndex(([px]) => px === clamp(x));
            onPoints(next, false);
          }
          held.current = k;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const k = held.current;
          if (k === null) return;
          const [x, y] = at(e);
          const ends = k === 0 || k === points.length - 1;
          // An inner point dragged out of the square goes; the ends stay at their edges.
          if (!ends && (y < -0.08 || y > 1.08)) {
            held.current = null;
            onPoints(
              points.filter((_, i) => i !== k),
              false,
            );
            return;
          }
          const lo = k === 0 ? 0 : points[k - 1]![0] + 0.01;
          const hi = k === points.length - 1 ? 1 : points[k + 1]![0] - 0.01;
          const nx = k === 0 ? 0 : k === points.length - 1 ? 1 : Math.min(hi, Math.max(lo, x));
          onPoints(
            points.map((p, i): CurvePoint => (i === k ? [nx, clamp(y)] : p)),
            false,
          );
        }}
        onPointerUp={() => {
          held.current = null;
          onPoints(points, true);
        }}
        ref={box}
        viewBox={`0 0 ${S} ${S}`}
        width={S}
      >
        <path className="stroke-border" d={`M0,${S} L${S},0`} fill="none" strokeDasharray="4 4" />
        <path className="stroke-foreground" d={path} fill="none" strokeWidth={2} />
        {points.map(([x, y]) => (
          <circle
            className="fill-background stroke-foreground"
            cx={x * S}
            cy={(1 - y) * S}
            key={x.toFixed(4)}
            r={5}
            strokeWidth={2}
          />
        ))}
      </svg>
    </PictureFrame>
  );
}

function LevelsEditor({
  levels,
  onLevels,
}: {
  readonly levels: Extract<Adjustment, { kind: "levels" }>;
  readonly onLevels: (levels: Extract<Adjustment, { kind: "levels" }>, done: boolean) => void;
}) {
  const slider = (name: string, key: "inBlack" | "inWhite" | "outBlack" | "outWhite") => (
    <Amount
      max={255}
      min={0}
      name={name}
      onDone={(v) => onLevels({ ...levels, [key]: v / 255 }, true)}
      onValue={(v) => onLevels({ ...levels, [key]: v / 255 }, false)}
      shown={String(Math.round(levels[key] * 255))}
      value={Math.round(levels[key] * 255)}
    />
  );
  return (
    <>
      {slider("Black", "inBlack")}
      <Amount
        max={300}
        min={10}
        name="Midtones"
        onDone={(v) => onLevels({ ...levels, gamma: v / 100 }, true)}
        onValue={(v) => onLevels({ ...levels, gamma: v / 100 }, false)}
        shown={levels.gamma.toFixed(2)}
        value={Math.round(levels.gamma * 100)}
      />
      {slider("White", "inWhite")}
      {slider("Output black", "outBlack")}
      {slider("Output white", "outWhite")}
    </>
  );
}

function LayerRow({
  layer,
  thumb,
  maskThumb,
  active,
  onMask,
  top,
  bottom,
  onPick,
  onPickMask,
  onSoften,
  onLook,
  onMove,
}: {
  readonly layer: Layer;
  /** The layer small, as a picture's address. */
  readonly thumb: string | undefined;
  /** Its mask small, when it has one. */
  readonly maskThumb: string | undefined;
  readonly active: boolean;
  /** The brush paints this layer's mask. */
  readonly onMask: boolean;
  readonly onPickMask: () => void;
  /** The mask's edge softened by this many pixels. */
  readonly onSoften: (radius: number) => void;
  readonly top: boolean;
  readonly bottom: boolean;
  readonly onPick: () => void;
  readonly onLook: (
    change: Partial<Pick<Layer, "visible" | "opacity" | "blend" | "mask" | "maskOff" | "adjust">>,
    done: boolean,
  ) => void;
  readonly onMove: (by: 1 | -1) => void;
}) {
  const adjust = layer.adjust;
  const [soft, setSoft] = useState(8);
  return (
    <Row
      control={
        <div className="flex items-center gap-0.5">
          {layer.mask === undefined ? null : (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-label="Its mask"
                    aria-pressed={onMask}
                    data-pressed={onMask ? "" : undefined}
                    onClick={onPickMask}
                    size="icon-sm"
                    variant="ghost"
                  />
                }
              >
                <PictureFrame className="size-full" size="mark" waiting={maskThumb === undefined}>
                  {maskThumb === undefined ? null : (
                    <img alt="" className="size-full object-contain" src={maskThumb} />
                  )}
                </PictureFrame>
              </TooltipTrigger>
              <TooltipPopup>
                {layer.maskOff ? "Its mask, off" : "Its mask"} · the brush paints it, black hides,
                white shows
              </TooltipPopup>
            </Tooltip>
          )}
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
                {layer.mask === undefined ? null : (
                  <>
                    <label className="flex items-center justify-between gap-3">
                      <Text variant="label">Mask on</Text>
                      <Switch
                        checked={!layer.maskOff}
                        onCheckedChange={(on) => onLook({ maskOff: !on }, true)}
                      />
                    </label>
                    <Amount
                      max={100}
                      min={1}
                      name="Soft edge"
                      onDone={(v) => onSoften(v)}
                      onValue={setSoft}
                      shown={`${soft} px`}
                      value={soft}
                    />
                    <Button
                      onClick={() => onLook({ mask: undefined }, true)}
                      size="sm"
                      variant="secondary"
                    >
                      Remove its mask
                    </Button>
                  </>
                )}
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
        adjust ? (
          adjust.kind === "curves" ? (
            <SplineIcon />
          ) : (
            <SlidersHorizontalIcon />
          )
        ) : (
          <PictureFrame className="size-full" size="mark" waiting={thumb === undefined}>
            {thumb === undefined ? null : (
              <img alt="" className="size-full object-contain" src={thumb} />
            )}
          </PictureFrame>
        )
      }
      controlStays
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
  const toolRef = useRef(tool);
  const [brush, setBrush] = useState({
    size: 80,
    softness: 0.7,
    flow: 0.6,
    opacity: 1,
    paint: "#f2c94c",
  });
  const brushRef = useRef(brush);
  const [retouch, setRetouch] = useState({ cloneSize: 120, cloneSoftness: 0.5, healSize: 60 });
  // A new picture's heal tip: about a hundredth of its long side, large enough for most dust in one
  // press (the shade is fitted inside the tip, so a tip larger than the spot does no harm).
  const sizeHealFor = useCallback(
    (p: { w: number; h: number }) =>
      setRetouch((r) => ({
        ...r,
        healSize: Math.max(8, Math.min(400, Math.round(Math.max(p.w, p.h) * HEAL_SHARE))),
      })),
    [],
  );
  const retouchRef = useRef(retouch);
  const [healing, setHealing] = useState(false);
  // The brush paints the chosen layer's mask (its picture pressed in the row), black or white.
  const [onMask, setOnMask] = useState(false);
  const [maskShows, setMaskShows] = useState(false);
  const onMaskRef = useRef(false);
  const maskShowsRef = useRef(false);
  const healQueue = useRef<Promise<void>>(Promise.resolve());
  const healsWaiting = useRef(0);
  const [thumbs, setThumbs] = useState<Readonly<Record<number, string>>>({});
  const work = useRef<PhotoWork | null>(null);
  // Clone and heal take from a source: clone's first press picks it, ⌥-click picks it again; heal
  // finds its own unless one was ⌥-clicked. The first stroke after fixes the distance.
  const sources = useRef<
    Record<
      "clone" | "heal",
      { at: { x: number; y: number } | null; offset: { dx: number; dy: number } | null }
    >
  >({ clone: { at: null, offset: null }, heal: { at: null, offset: null } });
  const [wandHands, setWandHands] = useState({ tolerance: 32, contiguous: true });
  const [tone, setTone] = useState({
    size: 200,
    softness: 0.6,
    exposure: 0.3,
    range: "midtones" as "shadows" | "midtones" | "highlights",
    burn: false,
  });
  const toneRef = useRef(tone);
  const wandRef = useRef(wandHands);
  const [selected, setSelected] = useState(false);
  const selection = useRef<Uint8Array | null>(null);
  const [selecting, setSelecting] = useState<"wand" | "lasso" | "pick" | "selection" | null>(null);
  const [featherBy, setFeatherBy] = useState(8);
  const nextMask = useRef(1);
  // Masks' bytes (the card holds them too), for writing a Photoshop file.
  // Layers painted on since they were opened: a kept text no longer matches their pixels.
  const changed = useRef(new Set<number>());
  const [writing, setWriting] = useState(false);
  // The adjustment layer whose settings the layers card shows in its place.
  const [editing, setEditing] = useState<number | null>(null);
  // What the file left out stands in the layers card; until it is opened, a dot on its press says so.
  const [notesSeen, setNotesSeen] = useState(true);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  useEffect(() => {
    brushRef.current = brush;
    retouchRef.current = retouch;
    wandRef.current = wandHands;
    toneRef.current = tone;
    activeRef.current = active;
    toolRef.current = tool;
    onMaskRef.current = onMask;
    maskShowsRef.current = maskShows;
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
    for (const key of keys)
      void s.thumbnail(key, 104).then((t) => {
        if (!t) return;
        const c = document.createElement("canvas");
        c.width = t.w;
        c.height = t.h;
        c.getContext("2d")?.putImageData(
          new ImageData(Uint8ClampedArray.from(t.pixels), t.w, t.h),
          0,
          0,
        );
        const url = c.toDataURL();
        setThumbs((was) => ({ ...was, [key]: url }));
      });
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
      for (const l of next.layers)
        if (l.adjust) screen.current?.putTable(l.key, adjustmentTable(l.adjust));
      // A mask turned off is kept, not used.
      screen.current?.setLayers(
        next.layers.map((l) => (l.maskOff ? { ...l, mask: undefined } : l)),
      );
      want();
    },
    [want],
  );

  // The picture never leaves the screen: at least `KEEP` of it (or half, when it is smaller) stays
  // in view on each side, however far it is moved or wherever it is zoomed.
  const placeView = useCallback(
    (asked: ScreenView) => {
      const p = picRef.current;
      const r = stage.current?.getBoundingClientRect();
      let v = asked;
      if (p && r) {
        const keep = (side: number, room: number, at: number) => {
          const m = Math.min(KEEP, side / 2);
          return Math.min(room - m, Math.max(m - side, at));
        };
        v = {
          scale: v.scale,
          x: keep(p.w * v.scale, r.width, v.x),
          y: keep(p.h * v.scale, r.height, v.y),
        };
      }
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
  // How often each layer's pixels changed: Select an object reads a layer again once they have.
  const pixelsAt = useRef(new Map<number, number>());
  const pushStep = useCallback((step: Step) => {
    undoList.current.push(step);
    for (const r of regionsOf(step))
      pixelsAt.current.set(r.key, (pixelsAt.current.get(r.key) ?? 0) + 1);
    for (const r of redoList.current.flatMap(regionsOf)) screen.current?.forget(r);
    redoList.current = [];
    while (
      keptBytes([undoList.current, redoList.current]) > KEPT_BYTES &&
      undoList.current.length > 1
    ) {
      const old = undoList.current.shift()!;
      for (const r of regionsOf(old)) screen.current?.forget(r);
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
      for (const r of regionsOf(step))
        pixelsAt.current.set(r.key, (pixelsAt.current.get(r.key) ?? 0) + 1);
      const apply = (one: Step) => {
        if (one.kind === "together") {
          for (const s of back ? one.steps.toReversed() : one.steps) apply(s);
        } else if (one.kind === "pixels") {
          screen.current?.swap(one.region);
          thumbOf([one.region.key]);
          want();
        } else if (one.kind === "selection") {
          const mask = back ? one.before : one.after;
          selection.current = mask;
          setSelected(mask !== null);
          screen.current?.putSelection(mask);
          want();
        } else show({ ...picRef.current!, layers: back ? one.before : one.after });
      };
      apply(step);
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

  // ── Selections ──
  // A new selection is made in the worker from what `make` reads now, met with the one there is.
  const makeSelection = useCallback(
    async (by: NonNullable<typeof selecting>, op: SelectOp, make: () => SelectMake | null) => {
      const w = work.current;
      const m = make();
      if (!w || !m) return;
      setSelecting(by);
      try {
        const before = selection.current;
        const mask = await w.select(before?.slice() ?? null, op, m);
        const after = mask.some((v) => v > 0) ? mask : null;
        selection.current = after;
        setSelected(after !== null);
        screen.current?.putSelection(after);
        pushStep({ kind: "selection", before, after });
        want();
      } finally {
        setSelecting(null);
      }
    },
    [pushStep, want],
  );

  const cutColours = useRef<
    | (NonNullable<Cut["colours"]> & { readonly layer: number; readonly selection: Uint8Array })
    | null
  >(null);
  // ── Select an object: Segment Anything reads the chosen layer once, then answers each press ──
  // The layer read last and how its pixels stood then: a stroke on it means reading it again.
  const readFor = useRef<{ key: number; at: number; done: Promise<void> } | null>(null);
  const [reading, setReading] = useState(false);
  const readLayer = useCallback(() => {
    const p = picRef.current;
    const s = screen.current;
    const w = work.current;
    const layer = p?.layers.find((l) => l.key === activeRef.current);
    if (!p || !s || !w || !layer || layer.adjust) return null;
    const at = pixelsAt.current.get(layer.key) ?? 0;
    const was = readFor.current;
    if (was && was.key === layer.key && was.at === at) return was.done;
    const small = s.squeeze(layer.key, SAM_SIDE, SAM_SIDE);
    const read = s.readLayer(layer.key);
    if (!small || !read) return null;
    setReading(true);
    const done = w
      .read({
        small,
        pixels: read.pixels,
        w: read.w,
        h: read.h,
        ox: layer.x,
        oy: layer.y,
        size: { w: p.w, h: p.h },
        base: import.meta.env.BASE_URL,
      })
      .then((got) => {
        stats.log.push(`read on ${got.on}: ${Math.round(got.ms)} ms`);
      })
      .catch((error: unknown) => {
        readFor.current = null;
        setFailed(failureWords(error, "The picture could not be read"));
      })
      .finally(() => setReading(false));
    readFor.current = { key: layer.key, at, done };
    return done;
  }, []);
  // The object being made: its presses, the selection it was made on and how it meets it, and the
  // selection it gave (another hand's selection ends it).
  const object = useRef<{
    layer: number;
    presses: Array<{ x: number; y: number; keep: boolean }>;
    base: Uint8Array | null;
    op: SelectOp;
    gave: Uint8Array | null;
  } | null>(null);
  const pressesFor = useCallback(
    (at: { x: number; y: number }, e: { shiftKey: boolean; altKey: boolean }) => {
      const layer = picRef.current?.layers.find((l) => l.key === activeRef.current);
      if (!layer) return null;
      const here = { x: at.x - layer.x, y: at.y - layer.y };
      const o = object.current;
      const going = o && o.layer === layer.key && o.gave === selection.current;
      if (going && (e.shiftKey || e.altKey)) {
        return { ...o, presses: [...o.presses, { ...here, keep: !e.altKey }] };
      }
      return {
        layer: layer.key,
        presses: [{ ...here, keep: true }],
        base: e.shiftKey || e.altKey ? selection.current : null,
        op: opOf(e),
        gave: null,
      };
    },
    [],
  );
  const pickObject = useCallback(
    async (at: { x: number; y: number }, e: { shiftKey: boolean; altKey: boolean }) => {
      const s = screen.current;
      const w = work.current;
      const layer = picRef.current?.layers.find((l) => l.key === activeRef.current);
      if (!s || !w || !layer || selecting) return;
      setSelecting("pick");
      try {
        await readLayer();
        const next = pressesFor(at, e);
        if (!next) return;
        const t0 = performance.now();
        const got = await w.pick(next.presses);
        stats.matte = { side: Math.round(Math.sqrt(got.matte.length)), values: got.matte };
        stats.log.push(
          `object on ${got.on}: model ${Math.round(got.modelMs)} ms, matte ${Math.round(got.matteMs)} ms, all ${Math.round(performance.now() - t0)} ms`,
        );
        const before = selection.current;
        const made = await w.select(next.base?.slice() ?? null, next.op, {
          kind: "mask",
          mask: got.mask,
        });
        const after = made.some((v) => v > 0) ? made : null;
        selection.current = after;
        object.current = { ...next, gave: after };
        // The object's own border colours go with this selection while it stands as it is.
        cutColours.current =
          after && got.colours ? { layer: layer.key, selection: after, ...got.colours } : null;
        setSelected(after !== null);
        s.putHover(null);
        s.putSelection(after);
        pushStep({ kind: "selection", before, after });
        want();
      } catch (error) {
        setFailed(failureWords(error, "The object could not be selected"));
      } finally {
        setSelecting(null);
      }
    },
    [pressesFor, pushStep, readLayer, selecting, want],
  );
  // The object a press would take, shown under the pointer: the model's own answer, one at a time.
  const hovering = useRef<{
    busy: boolean;
    inside: boolean;
    next: { x: number; y: number; shiftKey: boolean; altKey: boolean } | null;
  }>({
    busy: false,
    inside: false,
    next: null,
  });
  const hoverAt = useCallback(
    (at: { x: number; y: number; shiftKey: boolean; altKey: boolean } | null) => {
      const h = hovering.current;
      h.next = at;
      h.inside = at !== null;
      if (h.busy) return;
      const s = screen.current;
      const w = work.current;
      const run = async () => {
        while (h.next) {
          const q = h.next;
          h.next = null;
          const layer = picRef.current?.layers.find((l) => l.key === activeRef.current);
          const ready = readFor.current;
          if (!s || !w || !layer || !ready || ready.key !== layer.key) return;
          const next = pressesFor(q, q);
          if (!next) return;
          const t0 = performance.now();
          const got = await w.hover(next.presses);
          stats.log.push(`hover ${Math.round(performance.now() - t0)} ms`);
          if (toolRef.current !== "pick" || !h.inside) {
            s.putHover(null);
          } else s.putHover(got.mask, got.side, { x: layer.x, y: layer.y, w: layer.w, h: layer.h });
          want();
        }
      };
      h.busy = true;
      void run().finally(() => {
        h.busy = false;
      });
    },
    [pressesFor, want],
  );
  // The object's outline belongs to its hand: another hand chosen, it goes.
  useEffect(() => {
    if (tool === "pick") return;
    hovering.current.inside = false;
    screen.current?.putHover(null);
    want();
  }, [tool, want]);

  // A mask's edge softened: the mask as it stands, feathered by the radius, as one step back.
  const softenMask = useCallback(
    async (layer: Layer, radius: number) => {
      const s = screen.current;
      const w = work.current;
      if (!s || !w || layer.mask === undefined) return;
      const id = layer.mask;
      const surface = s.readLayer(maskKey(id));
      if (!surface) return;
      const bytes = Uint8Array.from(
        { length: surface.w * surface.h },
        (_, i) => surface.pixels[i * 4]!,
      );
      const soft = await w.select(bytes, "replace", {
        kind: "feather",
        radius,
        size: { w: surface.w, h: surface.h },
      });
      const rgba = new Uint8Array(surface.w * surface.h * 4);
      for (let i = 0; i < soft.length; i++) {
        const v = soft[i]!;
        rgba.set([v, v, v, 255], i * 4);
      }
      const region = s.putPixels(maskKey(id), 0, 0, surface.w, surface.h, rgba);
      if (region) pushStep({ kind: "pixels", region });
      thumbOf([maskKey(id)]);
      want();
    },
    [pushStep, thumbOf, want],
  );

  // The selection as the chosen layer's mask: it shows where the selection is in, hides the rest.
  // The mask takes the selection over, so the selection goes; an object's own border colours,
  // found with it, go onto the layer. One step back undoes all three.
  const maskLayer = useCallback(() => {
    const p = picRef.current;
    const s = screen.current;
    const sel = selection.current;
    const layer = p?.layers.find((l) => l.key === activeRef.current);
    if (!p || !s || !sel || !layer) return;
    const mask = new Uint8Array(layer.w * layer.h);
    for (let y = 0; y < layer.h; y++)
      for (let x = 0; x < layer.w; x++) {
        const px = x + layer.x,
          py = y + layer.y;
        mask[y * layer.w + x] =
          px >= 0 && py >= 0 && px < p.w && py < p.h ? sel[py * p.w + px]! : 0;
      }
    const steps: Array<Step> = [];
    const own = cutColours.current;
    if (own && own.layer === layer.key && own.selection === sel) {
      const region = s.putPixels(layer.key, own.x, own.y, own.w, own.h, own.pixels);
      if (region) {
        steps.push({ kind: "pixels", region });
        thumbOf([layer.key]);
      }
    }
    cutColours.current = null;
    const id = nextMask.current++;
    s.putMask(id, layer.w, layer.h, mask);
    thumbOf([maskKey(id)]);
    const before = p.layers;
    const after = before.map((l) => (l.key === layer.key ? { ...l, mask: id } : l));
    show({ ...p, layers: after });
    steps.push({ kind: "look", before, after });
    selection.current = null;
    setSelected(false);
    s.putSelection(null);
    steps.push({ kind: "selection", before: sel, after: null });
    pushStep({ kind: "together", steps });
    want();
  }, [pushStep, show, thumbOf, want]);

  // ── Opening ──
  // A Photoshop file: its layers on the card, what was left out said in the layers card.
  const openPhotoshop = useCallback(
    async (file: File) => {
      const s = screen.current;
      const w = work.current;
      if (!s || !w) return;
      const t0 = performance.now();
      const opened = await w.openPsd(new Uint8Array(await file.arrayBuffer()));
      const t1 = performance.now();
      s.setPicture(opened.w, opened.h);
      changed.current.clear();
      const layers: Array<Layer> = opened.layers.map((l) => {
        const key = nextKey.current++;
        let mask: number | undefined;
        if (l.mask) {
          mask = nextMask.current++;
          s.putMask(mask, l.w, l.h, l.mask);
          thumbOf([maskKey(mask)]);
        }
        if (l.pixels) s.putLayer(key, l.w, l.h, l.pixels);
        return {
          key,
          name: l.name,
          visible: l.visible,
          opacity: l.opacity,
          blend: l.blend,
          x: l.x,
          y: l.y,
          w: l.w,
          h: l.h,
          ...(mask === undefined ? {} : { mask }),
          ...(l.adjust ? { adjust: l.adjust, adjusts: true as const } : {}),
          ...(l.keep ? { keep: l.keep } : {}),
        };
      });
      const next: Picture = { w: opened.w, h: opened.h, layers, notes: opened.notes };
      setNotesSeen(opened.notes.length === 0);
      undoList.current = [];
      redoList.current = [];
      setSteps({ back: 0, forward: 0 });
      selection.current = null;
      setSelected(false);
      s.putSelection(null);
      setActive(layers.findLast((l) => !l.adjust)?.key ?? 0);
      show(next);
      thumbOf(layers.filter((l) => !l.adjust).map((l) => l.key));
      fitView(next);
      sizeHealFor(next);
      stats.log.push(
        `opened ${file.name}: ${layers.length} layers, read ${Math.round(t1 - t0)} ms, on the card ${Math.round(performance.now() - t1)} ms`,
      );
    },
    [fitView, show, sizeHealFor, thumbOf],
  );

  const open = useCallback(
    async (files: ReadonlyArray<File>) => {
      const s = screen.current;
      if (!s || files.length === 0) return;
      setOpening(true);
      setFailed(null);
      try {
        const psdFile = files.find((f) => /\.psd$/iu.test(f.name));
        if (psdFile) {
          await openPhotoshop(psdFile);
          return;
        }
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
        const next: Picture = {
          w,
          h,
          notes: before?.notes ?? [],
          layers: [...(before?.layers ?? []), ...added],
        };
        if (fresh) {
          undoList.current = [];
          redoList.current = [];
          setSteps({ back: 0, forward: 0 });
        }
        setActive(added.at(-1)!.key);
        show(next);
        thumbOf(added.map((l) => l.key));
        if (fresh) {
          fitView(next);
          sizeHealFor(next);
        }
        stats.log.push(
          `opened ${files.length} in ${Math.round(t1 - t0)} ms decode, ${Math.round(performance.now() - t1)} ms to the card`,
        );
      } catch (error) {
        setFailed(failureWords(error, "These pictures could not be opened"));
      } finally {
        setOpening(false);
      }
    },
    [fitView, openPhotoshop, show, sizeHealFor, thumbOf],
  );

  // The picture as a Photoshop file, downloaded; what could not go in is said in the layers card.
  const savePhotoshop = useCallback(async () => {
    const p = picRef.current;
    const s = screen.current;
    const w = work.current;
    if (!p || !s || !w || writing) return;
    setWriting(true);
    try {
      const layers: Array<WriteLayer> = p.layers.map((l) => {
        const read = l.adjust ? null : s.readLayer(l.key);
        // A mask as it stands on the screen (painted since, softened), one byte a pixel.
        const surface = l.mask === undefined ? null : s.readLayer(maskKey(l.mask));
        const mask = surface
          ? Uint8Array.from({ length: surface.w * surface.h }, (_, i) => surface.pixels[i * 4]!)
          : undefined;
        return {
          name: l.name,
          visible: l.visible,
          opacity: l.opacity,
          blend: l.blend,
          x: l.x,
          y: l.y,
          w: l.w,
          h: l.h,
          changed: changed.current.has(l.key),
          ...(read ? { pixels: read.pixels } : {}),
          ...(mask ? { mask: mask.slice() } : {}),
          ...(l.adjust ? { adjust: l.adjust } : {}),
          ...(l.keep ? { keep: l.keep } : {}),
        };
      });
      const written = await w.writePsd({ w: p.w, h: p.h, layers, composite: s.readPicture() });
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(written.bytes)], { type: "image/vnd.adobe.photoshop" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "picture.psd";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const now = picRef.current;
      if (now && written.notes.length > 0) {
        const fresh = new Set(written.notes.map((n) => n.kind));
        show({ ...now, notes: [...now.notes.filter((n) => !fresh.has(n.kind)), ...written.notes] });
        setNotesSeen(false);
      }
      stats.log.push(`wrote ${written.bytes.length} bytes`);
    } catch (error) {
      setFailed(failureWords(error, "The Photoshop file could not be written"));
    } finally {
      setWriting(false);
    }
  }, [show, writing]);

  // An adjustment layer over the chosen one, the whole picture's size.
  // An adjustment layer over the chosen one, the whole picture's size. With a selection standing it
  // is the layer's mask (the change is on that part only) and the selection goes; the new layer is
  // chosen with its card open. One step back undoes it all.
  const addAdjustment = useCallback(
    (adjust: Adjustment) => {
      const p = picRef.current;
      const s = screen.current;
      if (!p || !s) return;
      const key = nextKey.current++;
      const sel = selection.current;
      let mask: number | undefined;
      if (sel) {
        mask = nextMask.current++;
        s.putMask(mask, p.w, p.h, sel);
        thumbOf([maskKey(mask)]);
      }
      const layer: Layer = {
        key,
        name: adjust.kind === "curves" ? "Curves" : "Levels",
        visible: true,
        opacity: 1,
        blend: "normal",
        x: 0,
        y: 0,
        w: p.w,
        h: p.h,
        adjusts: true,
        adjust,
        ...(mask === undefined ? {} : { mask }),
      };
      const before = p.layers;
      const at = before.findIndex((l) => l.key === activeRef.current);
      const after =
        at < 0 ? [...before, layer] : [...before.slice(0, at + 1), layer, ...before.slice(at + 1)];
      show({ ...p, layers: after });
      const steps: Array<Step> = [{ kind: "look", before, after }];
      if (sel) {
        selection.current = null;
        cutColours.current = null;
        setSelected(false);
        s.putSelection(null);
        steps.push({ kind: "selection", before: sel, after: null });
      }
      pushStep(steps.length === 1 ? steps[0]! : { kind: "together", steps });
      setActive(key);
      setEditing(key);
      want();
    },
    [pushStep, show, thumbOf, want],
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
    | { kind: "lasso"; points: Array<{ x: number; y: number }>; op: SelectOp }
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
    const v = view.current;
    const d = drag.current;
    if (d?.kind === "lasso" && d.points.length > 1) {
      g.beginPath();
      d.points.forEach((q, i) =>
        i === 0
          ? g.moveTo(q.x * v.scale + v.x, q.y * v.scale + v.y)
          : g.lineTo(q.x * v.scale + v.x, q.y * v.scale + v.y),
      );
      g.lineWidth = 1;
      g.setLineDash([4, 4]);
      g.strokeStyle = "#000";
      g.stroke();
      g.lineDashOffset = 4;
      g.strokeStyle = "#fff";
      g.stroke();
      g.setLineDash([]);
      g.lineDashOffset = 0;
    }
    if (
      !p ||
      tool === "hand" ||
      tool === "wand" ||
      tool === "lasso" ||
      tool === "pick" ||
      spaceHeld.current
    )
      return;
    const cross = (x: number, y: number) => {
      g.beginPath();
      g.moveTo(x - 7, y);
      g.lineTo(x + 7, y);
      g.moveTo(x, y - 7);
      g.lineTo(x, y + 7);
      g.strokeStyle = "rgba(0,0,0,0.55)";
      g.lineWidth = 2.5;
      g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.9)";
      g.lineWidth = 1;
      g.stroke();
    };
    // Clone with nothing to take from yet: the press picks where from, so the pointer is a cross.
    if (tool === "clone" && sources.current.clone.at === null) {
      cross(p.x, p.y);
      return;
    }
    const size =
      tool === "brush"
        ? brushRef.current.size
        : tool === "clone"
          ? retouchRef.current.cloneSize
          : tool === "heal"
            ? retouchRef.current.healSize
            : toneRef.current.size;
    // Where clone and heal take from: under the cross.
    const own = tool === "clone" || tool === "heal" ? sources.current[tool] : null;
    const from = own?.offset
      ? { x: p.x + own.offset.dx * v.scale, y: p.y + own.offset.dy * v.scale }
      : own?.at
        ? { x: own.at.x * v.scale + v.x, y: own.at.y * v.scale + v.y }
        : null;
    if (from) cross(from.x, from.y);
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

  const penOf = (e: PointerEvent, layer: Layer): PenSample => {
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
    const at = toPicture(e);
    if (tool === "lasso") {
      if (selecting) return;
      drag.current = { kind: "lasso", points: [at], op: opOf(e) };
      return;
    }
    if (tool === "pick") {
      void pickObject(at, e);
      return;
    }
    const layer = p.layers.find((l) => l.key === activeRef.current);
    if (!layer || !layer.visible || selecting) return;
    if (tool === "wand") {
      void makeSelection("wand", opOf(e), () => {
        const read = s.readLayer(layer.key);
        return read
          ? {
              kind: "wand",
              pixels: read.pixels,
              layer: { w: read.w, h: read.h },
              ox: layer.x,
              oy: layer.y,
              size: { w: p.w, h: p.h },
              x: at.x - layer.x,
              y: at.y - layer.y,
              tolerance: wandRef.current.tolerance,
              contiguous: wandRef.current.contiguous,
            }
          : null;
      });
      return;
    }
    if (tool === "clone" || tool === "heal") {
      const own = sources.current[tool];
      // ⌥-click picks where to take from; so does clone's first press, with nothing picked yet.
      if (e.altKey || (tool === "clone" && own.at === null)) {
        sources.current[tool] = { at, offset: null };
        drawOver();
        return;
      }
      if (own.at && !own.offset)
        own.offset = { dx: Math.round(own.at.x - at.x), dy: Math.round(own.at.y - at.y) };
    }
    const offset = {
      current: tool === "clone" || tool === "heal" ? sources.current[tool].offset : null,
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
            from: offset.current ?? { dx: 0, dy: 0 },
          }
        : tool === "tone"
          ? {
              size: toneRef.current.size,
              hardness: 1 - toneRef.current.softness,
              flow: 1,
              opacity: toneRef.current.exposure,
              color: [0, 0, 0],
              pen,
              // ⌥ held: the other one, as in Photoshop.
              tone: { burn: toneRef.current.burn !== e.altKey, range: toneRef.current.range },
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
    // On the layer's mask (its picture pressed in the row), the brush paints the mask: black hides,
    // white shows. The mask is the layer's own size and place, so the stroke's points are the same.
    const paintsMask = tool === "brush" && onMaskRef.current && layer.mask !== undefined;
    if (paintsMask)
      s.strokeBegin(maskKey(layer.mask!), {
        ...brushNow,
        color: maskShowsRef.current ? [1, 1, 1] : [0, 0, 0],
      });
    else s.strokeBegin(layer.key, brushNow);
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
    if (tool === "pick" && !d && !selecting)
      hoverAt({ ...toPicture(e), shiftKey: e.shiftKey, altKey: e.altKey });
    if (d?.kind === "lasso") {
      for (const ev of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent])
        d.points.push(toPicture(ev));
    } else if (d?.kind === "pan") {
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
    if (d?.kind === "lasso") {
      const p = picRef.current;
      drawOver();
      if (!p) return;
      const points = d.points;
      void makeSelection("lasso", d.op, () => ({
        kind: "lasso",
        points,
        size: { w: p.w, h: p.h },
      }));
      return;
    }
    if (d?.kind === "stroke" && d.brush.marks) {
      // Heal: the marked place goes to the worker with the pixels round it, and comes back healed.
      const s = screen.current;
      const radius = Math.max(d.box.x1 - d.box.x0, d.box.y1 - d.box.y0) / 2 + d.brush.size / 2;
      const from = sources.current.heal.offset;
      const pad = Math.ceil(from ? Math.hypot(from.dx, from.dy) + d.brush.size : radius * 4.3 + 4);
      const taken = s?.strokeTake(pad);
      want();
      if (!s || !taken || !work.current) return;
      // A selection limits healing too: outside it the place is not touched.
      const sel = selection.current;
      const pic = picRef.current;
      if (sel && pic)
        for (let y = 0; y < taken.h; y++)
          for (let x = 0; x < taken.w; x++) {
            const px = x + taken.x + d.layer.x,
              py = y + taken.y + d.layer.y;
            const inside =
              px >= 0 && py >= 0 && px < pic.w && py < pic.h ? sel[py * pic.w + px]! : 0;
            const i = y * taken.w + x;
            taken.mask[i] = Math.round((taken.mask[i]! * inside) / 255);
          }
      // Heals wait their turn, each reading its place as the ones before it left it, and each
      // writes back only what it changed: presses made while one works are kept, not dropped.
      const job = async () => {
        const w = work.current;
        const now = s.readRegion(taken.key, taken.x, taken.y, taken.w, taken.h);
        if (!w || !now) return;
        const out = await w.heal({
          pixels: now,
          w: taken.w,
          h: taken.h,
          mask: taken.mask,
          ...(from ? { source: from } : {}),
        });
        let x0 = taken.w,
          y0 = taken.h,
          x1 = -1,
          y1 = -1;
        for (let y = 0; y < taken.h; y++)
          for (let x = 0; x < taken.w; x++)
            if (taken.mask[y * taken.w + x]! > 0) {
              x0 = Math.min(x0, x);
              x1 = Math.max(x1, x);
              y0 = Math.min(y0, y);
              y1 = Math.max(y1, y);
            }
        if (x1 < 0) return;
        const bw = x1 - x0 + 1,
          bh = y1 - y0 + 1;
        const part = new Uint8Array(bw * bh * 4);
        for (let y = 0; y < bh; y++)
          part.set(
            out.pixels.subarray(((y0 + y) * taken.w + x0) * 4, ((y0 + y) * taken.w + x1 + 1) * 4),
            y * bw * 4,
          );
        const region = s.putPixels(taken.key, taken.x + x0, taken.y + y0, bw, bh, part);
        changed.current.add(taken.key);
        thumbOf([taken.key]);
        if (region) pushStep({ kind: "pixels", region });
        want();
      };
      healsWaiting.current++;
      setHealing(true);
      healQueue.current = healQueue.current
        .then(job)
        .catch((error: unknown) => setFailed(failureWords(error, "The place could not be healed")))
        .finally(() => {
          healsWaiting.current--;
          if (healsWaiting.current === 0) setHealing(false);
        });
      return;
    }
    if (d?.kind === "stroke") {
      const region = screen.current?.strokeEnd();
      changed.current.add(d.layer.key);
      thumbOf([region?.key ?? d.layer.key]);
      if (region) pushStep({ kind: "pixels", region });
      want();
    }
  };

  // The wheel is the picture's: a turn moves it, a pinch (ctrl, or ⌘ with a mouse) zooms it. Taken
  // by a listener that is not passive, so the browser never zooms the page or scrolls it.
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  const pinchFrom = useRef(1);
  useEffect(() => {
    wheel.current = (e: WheelEvent) => {
      e.preventDefault();
      if (!picRef.current) return;
      const r = stage.current!.getBoundingClientRect();
      if (isPinch(e))
        zoomTo(
          view.current.scale * Math.exp(-e.deltaY * 0.01),
          e.clientX - r.left,
          e.clientY - r.top,
        );
      else
        placeView({ ...view.current, x: view.current.x - e.deltaX, y: view.current.y - e.deltaY });
      drawOver();
    };
  });
  useEffect(() => {
    const at = stage.current!;
    const onWheel = (e: WheelEvent) => wheel.current(e);
    // Safari says a pinch as gesture events: the picture's zoom, never the page's.
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      pinchFrom.current = view.current.scale;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      const r = at.getBoundingClientRect();
      if (picRef.current)
        zoomTo(pinchFrom.current * g.scale, g.clientX - r.left, g.clientY - r.top);
    };
    at.addEventListener("wheel", onWheel, { passive: false });
    at.addEventListener("gesturestart", onGestureStart);
    at.addEventListener("gesturechange", onGestureChange);
    // Off the picture too (a card, the bars) a pinch zooms nothing: the page keeps its size.
    window.addEventListener("wheel", keepPinch, { passive: false });
    document.addEventListener("gesturestart", keepGesture);
    document.addEventListener("gesturechange", keepGesture);
    const letAppSize = holdAppSize();
    return () => {
      at.removeEventListener("wheel", onWheel);
      at.removeEventListener("gesturestart", onGestureStart);
      at.removeEventListener("gesturechange", onGestureChange);
      window.removeEventListener("wheel", keepPinch);
      document.removeEventListener("gesturestart", keepGesture);
      document.removeEventListener("gesturechange", keepGesture);
      letAppSize();
    };
  }, [zoomTo]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,[role=slider]")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        travel(!e.shiftKey);
      } else if (mod && (e.code === "Equal" || e.code === "NumpadAdd")) {
        // As on the design canvas: ⌘+ and ⌘− zoom the picture, ⌘0 shows it at its own size,
        // ⇧1 fits it; never the page's zoom.
        e.preventDefault();
        if (picRef.current) zoomTo(view.current.scale * 2);
      } else if (mod && (e.code === "Minus" || e.code === "NumpadSubtract")) {
        e.preventDefault();
        if (picRef.current) zoomTo(view.current.scale / 2);
      } else if (mod && (e.code === "Digit0" || e.code === "Numpad0")) {
        e.preventDefault();
        if (picRef.current) zoomTo(1);
      } else if (!mod && e.shiftKey && e.code === "Digit1") {
        if (picRef.current) fitView(picRef.current);
      } else if (e.key === " ") spaceHeld.current = true;
      else if (!mod && e.key === "h") setTool("hand");
      else if (!mod && e.key === "b") setTool("brush");
      else if (!mod && e.key === "s") setTool("clone");
      else if (!mod && e.key === "j") setTool("heal");
      else if (!mod && e.key === "w") setTool("wand");
      else if (!mod && e.key.toLowerCase() === "o") setTool("tone");
      else if (!mod && e.key === "l") setTool("lasso");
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
  }, [fitView, tool, travel, zoomTo]);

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
        selection: () => selection.current,
        /** Select an object, as a press at (x, y) in picture pixels would. */
        pickObject: (x: number, y: number, shiftKey = false, altKey = false) =>
          pickObject({ x, y }, { shiftKey, altKey }),
        readLayer,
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
  const wandCard = (
    <>
      <Amount
        max={255}
        min={0}
        name="Tolerance"
        onValue={(v) => setWandHands({ ...wandHands, tolerance: v })}
        shown={String(wandHands.tolerance)}
        value={wandHands.tolerance}
      />
      <label className="flex items-center justify-between gap-3">
        <Text variant="label">Touching only</Text>
        <Switch
          checked={wandHands.contiguous}
          onCheckedChange={(contiguous) => setWandHands({ ...wandHands, contiguous })}
        />
      </label>
    </>
  );
  const toneCard = (
    <>
      <ToggleGroup
        onValueChange={(v) => {
          if (v[0] === "dodge" || v[0] === "burn") setTone({ ...tone, burn: v[0] === "burn" });
        }}
        value={[tone.burn ? "burn" : "dodge"]}
      >
        <Toggle value="dodge">Dodge</Toggle>
        <Toggle value="burn">Burn</Toggle>
      </ToggleGroup>
      <Amount
        max={800}
        min={4}
        name="Size"
        onValue={(v) => setTone({ ...tone, size: v })}
        shown={`${tone.size} px`}
        value={tone.size}
      />
      <Amount
        max={100}
        min={1}
        name="Exposure"
        onValue={(v) => setTone({ ...tone, exposure: v / 100 })}
        shown={`${Math.round(tone.exposure * 100)} %`}
        value={Math.round(tone.exposure * 100)}
      />
      <ToggleGroup
        onValueChange={(v) => {
          const range = v[0];
          if (range === "shadows" || range === "midtones" || range === "highlights")
            setTone({ ...tone, range });
        }}
        value={[tone.range]}
      >
        <Toggle value="shadows">Shadows</Toggle>
        <Toggle value="midtones">Midtones</Toggle>
        <Toggle value="highlights">Highlights</Toggle>
      </ToggleGroup>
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
  const activeLayer = pic?.layers.find((l) => l.key === active);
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
      {onMask && activeLayer?.mask !== undefined ? (
        // On a mask the brush paints how much shows, not a colour.
        <ToggleGroup
          onValueChange={(v) => {
            if (v[0] === "hide" || v[0] === "show") setMaskShows(v[0] === "show");
          }}
          value={[maskShows ? "show" : "hide"]}
        >
          <Toggle value="hide">Hide</Toggle>
          <Toggle value="show">Show</Toggle>
        </ToggleGroup>
      ) : (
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
      )}
    </>
  );
  const rows = pic ? pic.layers.toReversed() : [];
  const editingLayer = pic?.layers.find((l) => l.key === editing);
  const setAdjust = (key: number, adjust: Adjustment, done: boolean) =>
    changeLook((ls) => ls.map((l) => (l.key === key ? { ...l, adjust } : l)), done);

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
          hoverAt(null);
          screen.current?.putHover(null);
          want();
          drawOver();
        }}
        onPointerMove={onMove}
        onPointerUp={onUp}
        ref={stage}
        style={{
          cursor: !pic
            ? "default"
            : tool === "hand"
              ? "grab"
              : tool === "wand" || tool === "lasso" || tool === "pick"
                ? "crosshair"
                : "none",
        }}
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
                <EmptyTitle>Drop pictures or Photoshop files here</EmptyTitle>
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
        accept="image/*,.psd"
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
            card={wandCard}
            current={tool}
            icon={
              <SpinnerOver waitsFor={selecting === "wand" ? "Selecting" : undefined}>
                <WandSparklesIcon />
              </SpinnerOver>
            }
            name="Magic wand"
            onTool={setTool}
            tool="wand"
          />
          <ToolPress
            current={tool}
            icon={
              <SpinnerOver waitsFor={selecting === "lasso" ? "Selecting" : undefined}>
                <LassoIcon />
              </SpinnerOver>
            }
            name="Lasso"
            onTool={setTool}
            tool="lasso"
          />
          <ToolPress
            current={tool}
            icon={
              <SpinnerOver
                waitsFor={
                  reading ? "Reading the picture" : selecting === "pick" ? "Selecting" : undefined
                }
              >
                <MousePointerClickIcon />
              </SpinnerOver>
            }
            name="Select an object"
            onTool={(t) => {
              setTool(t);
              void readLayer();
            }}
            tip="Select an object · press it; ⇧ takes in more, ⌥ leaves out"
            tool="pick"
          />
          <Popover>
            <Tooltip>
              <TooltipTrigger
                render={
                  <PopoverTrigger
                    render={
                      <Button
                        aria-label="Selection"
                        disabled={!selected}
                        size="icon-sm"
                        variant="ghost"
                      />
                    }
                  />
                }
              >
                <SpinnerOver waitsFor={selecting === "selection" ? "Selecting" : undefined}>
                  <SquareDashedIcon />
                </SpinnerOver>
              </TooltipTrigger>
              <TooltipPopup>Selection</TooltipPopup>
            </Tooltip>
            <PopoverPopup align="start" sideOffset={8}>
              <div className="flex w-64 flex-col gap-3">
                <Amount
                  max={200}
                  min={1}
                  name="Feather"
                  onValue={setFeatherBy}
                  shown={`${featherBy} px`}
                  value={featherBy}
                />
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    onClick={() =>
                      pic &&
                      void makeSelection("selection", "replace", () => ({
                        kind: "feather",
                        radius: featherBy,
                        size: { w: pic.w, h: pic.h },
                      }))
                    }
                    size="sm"
                    variant="secondary"
                  >
                    Feather
                  </Button>
                  <Button
                    onClick={() =>
                      pic &&
                      void makeSelection("selection", "replace", () => ({
                        kind: "invert",
                        size: { w: pic.w, h: pic.h },
                      }))
                    }
                    size="sm"
                    variant="secondary"
                  >
                    Invert
                  </Button>
                  <Button onClick={maskLayer} size="sm" variant="secondary">
                    Mask the layer
                  </Button>
                  <Button
                    onClick={() =>
                      pic &&
                      void makeSelection("selection", "replace", () => ({
                        kind: "lasso",
                        points: [],
                        size: { w: pic.w, h: pic.h },
                      }))
                    }
                    size="sm"
                    variant="secondary"
                  >
                    Deselect
                  </Button>
                </div>
              </div>
            </PopoverPopup>
          </Popover>
          <Separator className="mx-1 h-4" orientation="vertical" />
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
            tip="Clone · its first press picks where from, ⌥ click picks again"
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
          <ToolPress
            card={toneCard}
            current={tool}
            icon={<SunMoonIcon />}
            name="Dodge and burn"
            tip="Dodge and burn · ⌥ for the other one"
            onTool={setTool}
            tool="tone"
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
          <Popover
            onOpenChange={(open) => {
              // Closed and opened again, the card stands as it was left.
              if (open) setNotesSeen(true);
            }}
          >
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
                <span className="relative inline-flex">
                  <LayersIcon />
                  {notesSeen ? null : (
                    <Dot
                      aria-label="Something in the file is shown otherwise"
                      corner="top-end"
                      size="sm"
                      tone="warning"
                    />
                  )}
                </span>
              </TooltipTrigger>
              <TooltipPopup>
                {notesSeen ? "Layers" : "Layers · something in the file is shown otherwise"}
              </TooltipPopup>
            </Tooltip>
            <PopoverPopup align="end" sideOffset={8}>
              <div className="flex w-80 flex-col gap-2">
                {editingLayer?.adjust ? (
                  <>
                    <div className="flex items-center gap-1.5">
                      <Button onClick={() => setEditing(null)} size="sm" variant="ghost">
                        <ChevronLeftIcon />
                        Layers
                      </Button>
                      <Text className="min-w-0 flex-1" truncate variant="heading">
                        {editingLayer.name}
                      </Text>
                    </div>
                    {editingLayer.adjust.kind === "curves" ? (
                      <CurveEditor
                        onPoints={(points, done) =>
                          setAdjust(editingLayer.key, { kind: "curves", points }, done)
                        }
                        points={editingLayer.adjust.points}
                      />
                    ) : (
                      <LevelsEditor
                        levels={editingLayer.adjust}
                        onLevels={(levels, done) => setAdjust(editingLayer.key, levels, done)}
                      />
                    )}
                  </>
                ) : (
                  <>
                    {pic?.notes.length ? (
                      <div className="flex flex-col gap-0.5">
                        {pic.notes.map((n) => (
                          <NoteLine key={n.kind} note={n} />
                        ))}
                      </div>
                    ) : null}
                    <div className="flex max-h-96 flex-col overflow-y-auto">
                      {rows.map((layer, i) => (
                        <LayerRow
                          active={layer.key === active}
                          maskThumb={
                            layer.mask === undefined ? undefined : thumbs[maskKey(layer.mask)]
                          }
                          onMask={layer.key === active && onMask}
                          onPickMask={() => {
                            setActive(layer.key);
                            setOnMask(true);
                            setTool("brush");
                          }}
                          onSoften={(radius) => void softenMask(layer, radius)}
                          thumb={thumbs[layer.key]}
                          bottom={i === rows.length - 1}
                          key={layer.key}
                          layer={layer}
                          onLook={(change, done) =>
                            changeLook(
                              (ls) =>
                                ls.map((l) => (l.key === layer.key ? { ...l, ...change } : l)),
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
                          onPick={() => {
                            setActive(layer.key);
                            setOnMask(false);
                            if (layer.adjust) setEditing(layer.key);
                          }}
                          top={i === 0}
                        />
                      ))}
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between gap-1.5">
                      <Menu>
                        <MenuTrigger render={<Button size="sm" variant="secondary" />}>
                          <PlusIcon />
                          New layer
                        </MenuTrigger>
                        <MenuPopup align="start">
                          <MenuItem onClick={newLayer}>Empty</MenuItem>
                          <MenuItem onClick={() => fileInput.current?.click()}>Picture</MenuItem>
                          <MenuItem
                            onClick={() => addAdjustment({ kind: "curves", points: FLAT_CURVE })}
                          >
                            Curves
                          </MenuItem>
                          <MenuItem onClick={() => addAdjustment(PLAIN_LEVELS)}>Levels</MenuItem>
                        </MenuPopup>
                      </Menu>
                      <Button onClick={() => void savePhotoshop()} size="sm" variant="secondary">
                        <SpinnerOver waitsFor={writing ? "Writing the file" : undefined}>
                          <DownloadIcon />
                          Download as PSD
                        </SpinnerOver>
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </PopoverPopup>
          </Popover>
        </Toolbar>
      </div>
    </div>
  );
}
