/**
 * The photo editor: pictures dropped on it become layers on the graphics card (`photoScreen.ts`);
 * move about and zoom, select, paint, heal, place, mask and colour them; the layers, undo and redo;
 * Photoshop files in and out. Nothing is saved yet. Loaded only when opened (`photoEditorLazy.ts`);
 * its page is the `photo` flow.
 */
import {
  BrushIcon,
  DownloadIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CornerLeftDownIcon,
  EyeIcon,
  EyeOffIcon,
  HandIcon,
  ImageOffIcon,
  ImageUpIcon,
  LayersIcon,
  PlusIcon,
  LassoIcon,
  SlidersHorizontalIcon,
  SplineIcon,
  SunMoonIcon,
  Redo2Icon,
  MousePointerClickIcon,
  MoveIcon,
  PaletteIcon,
  SquareDashedIcon,
  WandSparklesIcon,
  StampIcon,
  Undo2Icon,
} from "lucide-react";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { failureWords } from "@t3tools/shared/failureWords";

import { Button } from "~/components/ui/button";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { parseColor } from "~/components/ui/color.logic";
import { Dot } from "~/components/ui/dot";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import { Menu, MenuItem, MenuPopup, MenuShortcut, MenuTrigger } from "~/components/ui/menu";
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
import { useEasedHeight } from "~/components/ui/useEasedHeight";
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
  greyCurves,
  histogramOf,
  PLAIN_HUE,
  PLAIN_LEVELS,
  type Adjustment,
  type CurvePoint,
  type Histogram,
} from "./photoAdjust.logic";
import type { Keep, WriteLayer } from "./photoPsd.logic";
import type { SelectOp } from "./photoSelect.logic";
import { SAM_SIDE } from "./photoSam";
import { PipetteMark } from "./PipetteMark";
import { writeItemsToClipboard } from "~/hooks/useCopyToClipboard";
import { holdAppSize, isPinch, keepGesture, keepPinch } from "../canvas/wheelOwner";
import { RESIZE_HANDLES, turnAngle, turnedResize, type ResizeHandle } from "../canvas/geometry";
import {
  boundsIn,
  isPlain,
  ownMove,
  ownPoint,
  ownScale,
  picturePoint,
  placeTo,
  scaleWords,
  seenPlace,
  type OwnBox,
  type Placed,
  type SeenPlace,
} from "./photoPlace.logic";
import type { Cut } from "./photoMatte.logic";
import {
  clipBase,
  cutName,
  mayClip,
  moveBy,
  standing,
  uniqueName,
  without,
} from "./photoLayers.logic";
import type { Note } from "./photoPsd.logic";
import { NO_PHOTO_DRAWING, photoDraws } from "./photoDraws";
import {
  flatFile,
  nextState,
  stateIn,
  TILE,
  doneSends,
  type PhotoState,
} from "./photoFolder.logic";
import { makePhotoBook, type PhotoBook, type PhotoInDesign } from "./photoInDesign";
import { designFileBytes, dropKept, flatWebp, keptState, keptTile, tilePixels } from "./photoKeep";
import { withState } from "./photoFolder.logic";
import { startPhotoWork, type PhotoWork, type SelectMake } from "./photoWork";

interface Layer extends ScreenLayer {
  readonly name: string;
  /** An adjustment layer's settings. */
  readonly adjust?: Adjustment;
  /** From a Photoshop file: what goes back into it untouched (a text layer's words, effects). */
  readonly keep?: Keep;
  /** Its mask kept but not used. */
  readonly maskOff?: boolean;
  /**
   * A layer of light that works only on the layer below: it stands where that layer stands, its
   * mask in that layer's own pixels (photoLayers.logic `standing`).
   */
  readonly clip?: boolean;
}

/** How a new selection meets the one there is, by the keys held (as Photoshop's). */
const opOf = (e: { shiftKey: boolean; altKey: boolean }): SelectOp =>
  e.shiftKey && e.altKey ? "intersect" : e.shiftKey ? "add" : e.altKey ? "subtract" : "replace";

/** The picture pixels a layer's own pixels cover as it stands: where a read of it stands. */
const readBox = (l: Placed) =>
  isPlain(l) ? { x: l.x, y: l.y, w: l.w, h: l.h } : boundsIn(l, { x: 0, y: 0, w: l.w, h: l.h });

/** A layer key no layer has: a placed layer's pixels put down for a moment, to be squeezed. */
const SCRATCH = Number.MIN_SAFE_INTEGER;

interface Picture {
  /** What it is called: the file it was opened from, and the file it is written to. */
  readonly name: string;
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

/** A scale this near 100 % (a share) catches at 100 % while a handle is pulled. */
const CATCH = 0.03;

/** A cut-out pasted with its mask keeps this many of its pixels round the cut: room for a soft edge. */
const CUT_MARGIN = 128;

/** How much of the picture (screen pixels) stays in view on each side however it is moved. */
const KEEP = 80;

type Tool = "hand" | "move" | "wand" | "lasso" | "pick" | "brush" | "clone" | "heal" | "tone";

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
  stands = false,
  tip,
}: {
  /**
   * Its card opens with the press that picks the hand and stands while the hand works on the
   * picture (what it holds decides each press's result), until another hand is picked.
   */
  readonly stands?: boolean;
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
  // The first press picks the hand; the second opens its card under it (a standing card opens
  // with the first, and a press on the picture leaves it standing).
  return (
    <Popover
      onOpenChange={(next, details) => {
        if (!next && stands && on && details.reason === "outside-press") {
          const at = details.event?.target;
          if (at instanceof Element && at.closest("[data-picture]")) return;
        }
        // A press on the picture moves the focus to what holds the editor (over a design's canvas):
        // the focus going is no reason for a standing card to go.
        if (!next && stands && on && details.reason === "focus-out") return;
        setOpen(next && (on || stands) && card !== undefined);
      }}
      // Another hand picked: its card goes with it.
      open={open && on}
    >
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
        <PopoverPopup align="start" data-stands={stands ? "" : undefined} sideOffset={8}>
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

/** The channels a curve has: the one for all, then red, green and blue's own. */
const CHANNELS = ["RGB", "Red", "Green", "Blue"] as const;
type Channel = (typeof CHANNELS)[number];

/**
 * What is under a layer of light, counted, as an area behind its curve or its levels: by light, or
 * by the channel shown. Its height is the count's, a few lone peaks cut off.
 */
function HistogramArea({
  histogram,
  channel,
  size,
  height,
}: {
  readonly histogram: Histogram | null;
  readonly channel: Channel;
  readonly size: number;
  readonly height: number;
}) {
  const path = useMemo(() => {
    if (!histogram) return null;
    const bins =
      channel === "Red"
        ? histogram.red
        : channel === "Green"
          ? histogram.green
          : channel === "Blue"
            ? histogram.blue
            : histogram.light;
    const top = bins.toSorted((a, b) => b - a)[3] ?? 0;
    if (top <= 0) return null;
    const pts = Array.from(
      bins,
      (v, i) => `L${(i / 255) * size},${height * (1 - Math.min(1, v / top))}`,
    );
    return `M0,${height} ${pts.join(" ")} L${size},${height} Z`;
  }, [channel, height, histogram, size]);
  return path ? <path className="fill-foreground/10" d={path} /> : null;
}

/**
 * A plot's own width: as wide as its box is, read before it is first drawn and again whenever the
 * box changes, so curve, histogram and handles fill it.
 */
function usePlotWidth(box: React.RefObject<SVGSVGElement | null>): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const read = () => setW(Math.round(node.getBoundingClientRect().width));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, [box]);
  return w;
}

/** The ink of a channel's own curve. */
const INK: Readonly<Record<Channel, string>> = {
  RGB: "stroke-foreground",
  Red: "stroke-destructive",
  Green: "stroke-success",
  Blue: "stroke-info",
};

/**
 * A curve's points on a square: a press adds a point, a drag moves it, out of the square removes
 * it. Above it the channel it shows and the grey picker; behind it what is under the layer.
 */
function CurveEditor({
  curves,
  histogram,
  picking,
  onPick,
  onCurves,
}: {
  readonly curves: Extract<Adjustment, { kind: "curves" }>;
  readonly histogram: Histogram | null;
  /** The grey picker waits for a press on the picture. */
  readonly picking: boolean;
  readonly onPick: (on: boolean) => void;
  readonly onCurves: (curves: Extract<Adjustment, { kind: "curves" }>, done: boolean) => void;
}) {
  const [channel, setChannel] = useState<Channel>("RGB");
  const box = useRef<SVGSVGElement>(null);
  const held = useRef<number | null>(null);
  // As tall as it always was, as wide as its box.
  const S = 208;
  const W = usePlotWidth(box);
  const at = (e: React.PointerEvent): CurvePoint => {
    const r = box.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height];
  };
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const c = CHANNELS.indexOf(channel);
  const own = (k: number) => (k === 0 ? curves.points : (curves.channels?.[k - 1] ?? FLAT_CURVE));
  const points = own(c);
  const onPoints = (next: ReadonlyArray<CurvePoint>, done: boolean) =>
    onCurves(
      c === 0
        ? { ...curves, points: next }
        : {
            ...curves,
            channels: [1, 2, 3].map((k) => (k === c ? next : own(k))),
          },
      done,
    );
  const pathOf = (pts: ReadonlyArray<CurvePoint>) =>
    Array.from(
      curveValues(pts),
      (v, i) => `${i === 0 ? "M" : "L"}${(i / 255) * W},${(1 - v) * S}`,
    ).join(" ");
  // The other channels' own curves stand faint behind, when they bend.
  const others = [0, 1, 2, 3].filter(
    (k) => k !== c && !(own(k).length === 2 && own(k)[0]![1] === 0 && own(k)[1]![1] === 1),
  );
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <ToggleGroup
          onValueChange={(v) => {
            const next = CHANNELS.find((x) => x === v[0]);
            if (next) setChannel(next);
          }}
          value={[channel]}
        >
          {CHANNELS.map((x) => (
            <Toggle key={x} value={x}>
              {x}
            </Toggle>
          ))}
        </ToggleGroup>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Pick a grey"
                aria-pressed={picking}
                data-pressed={picking ? "" : undefined}
                onClick={() => onPick(!picking)}
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <PipetteMark />
          </TooltipTrigger>
          <TooltipPopup>Pick a grey · press what should have no colour</TooltipPopup>
        </Tooltip>
      </div>
      <PictureFrame size="control">
        <svg
          aria-label="Curve"
          className="block w-full touch-none"
          height={S}
          onPointerDown={(e) => {
            const [x, y] = at(e);
            let k = points.findIndex(([px, py]) => Math.hypot(px - x, py - y) < 0.06);
            if (k < 0) {
              const next = [...points, [clamp(x), clamp(y)] as const].toSorted(
                (a, b) => a[0] - b[0],
              );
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
          viewBox={`0 0 ${W} ${S}`}
        >
          <HistogramArea channel={channel} height={S} histogram={histogram} size={W} />
          <path className="stroke-border" d={`M0,${S} L${W},0`} fill="none" strokeDasharray="4 4" />
          {others.map((k) => (
            <path
              className={`${INK[CHANNELS[k]!]} opacity-40`}
              d={pathOf(own(k))}
              fill="none"
              key={k}
              strokeWidth={1}
            />
          ))}
          <path className={INK[channel]} d={pathOf(points)} fill="none" strokeWidth={2} />
          {points.map(([x, y]) => (
            <circle
              className={`fill-background ${INK[channel]}`}
              cx={x * W}
              cy={(1 - y) * S}
              key={x.toFixed(4)}
              r={5}
              strokeWidth={2}
            />
          ))}
        </svg>
      </PictureFrame>
    </>
  );
}

/** Hue, saturation and lightness, each a slider; the whole picture under it, or what its mask lets. */
function HueEditor({
  hue,
  onHue,
}: {
  readonly hue: Extract<Adjustment, { kind: "hue" }>;
  readonly onHue: (hue: Extract<Adjustment, { kind: "hue" }>, done: boolean) => void;
}) {
  const signed = (v: number) => (v > 0 ? `+${v}` : String(v));
  return (
    <>
      <Amount
        max={180}
        min={-180}
        name="Hue"
        onDone={(v) => onHue({ ...hue, hue: v }, true)}
        onValue={(v) => onHue({ ...hue, hue: v }, false)}
        shown={`${signed(hue.hue)}°`}
        value={hue.hue}
      />
      <Amount
        max={100}
        min={-100}
        name="Saturation"
        onDone={(v) => onHue({ ...hue, saturation: v / 100 }, true)}
        onValue={(v) => onHue({ ...hue, saturation: v / 100 }, false)}
        shown={signed(Math.round(hue.saturation * 100))}
        value={Math.round(hue.saturation * 100)}
      />
      <Amount
        max={100}
        min={-100}
        name="Lightness"
        onDone={(v) => onHue({ ...hue, lightness: v / 100 }, true)}
        onValue={(v) => onHue({ ...hue, lightness: v / 100 }, false)}
        shown={signed(Math.round(hue.lightness * 100))}
        value={Math.round(hue.lightness * 100)}
      />
    </>
  );
}

function LevelsEditor({
  levels,
  histogram,
  onLevels,
}: {
  readonly levels: Extract<Adjustment, { kind: "levels" }>;
  readonly histogram: Histogram | null;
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
  const plot = useRef<SVGSVGElement>(null);
  const W = usePlotWidth(plot);
  const H = 64;
  // Where black, the midtones and white take from, over what is under the layer.
  const mid = levels.inBlack + (levels.inWhite - levels.inBlack) * 0.5 ** levels.gamma;
  return (
    <>
      <PictureFrame size="control">
        <svg
          aria-label="What is under it"
          className="block w-full"
          height={H}
          ref={plot}
          viewBox={`0 0 ${W} ${H}`}
        >
          <HistogramArea channel="RGB" height={H} histogram={histogram} size={W} />
          {(
            [
              ["black", levels.inBlack],
              ["midtones", mid],
              ["white", levels.inWhite],
            ] as const
          ).map(([name, v]) => (
            <path
              className="stroke-foreground"
              d={`M${v * W},0 L${v * W},${H}`}
              key={name}
              strokeDasharray={name === "midtones" ? "3 3" : undefined}
              strokeWidth={1}
            />
          ))}
        </svg>
      </PictureFrame>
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

// The design canvas's marks for a chosen thing (canvas/CanvasOverlay.tsx): the same looks, handle
// places and pointers, here round a layer's painted box.
const HANDLE_AT: Readonly<Record<ResizeHandle, readonly [number, number]>> = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  e: [1, 0.5],
  se: [1, 1],
  s: [0.5, 1],
  sw: [0, 1],
  w: [0, 0.5],
};
const HANDLE_CURSOR: Readonly<Record<ResizeHandle, string>> = {
  n: "cursor-ns-resize",
  s: "cursor-ns-resize",
  e: "cursor-ew-resize",
  w: "cursor-ew-resize",
  ne: "cursor-nesw-resize",
  sw: "cursor-nesw-resize",
  nw: "cursor-nwse-resize",
  se: "cursor-nwse-resize",
};
/** Where a corner's turning zone stands: just outside it. */
const TURN_AT: Readonly<Record<string, string>> = {
  nw: "-translate-x-full -translate-y-full",
  ne: "-translate-y-full",
  sw: "-translate-x-full",
  se: "",
};
const TURN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 0 1 14-5.3"/><path d="M18 3v4h-4"/><path d="M20 12a8 8 0 0 1-14 5.3"/><path d="M6 21v-4h4"/></svg>',
)}") 12 12, alias`;
/** A length of the picture on the screen, through the view's variables. */
const across = (n: number) => `calc(${n}px * var(--vz))`;

/**
 * A layer's painted box where the picture shows it, turned with it: the outline, and when it is in
 * hand its four corners, its edges to pull and the zones outside its corners that turn it; a
 * layer under the pointer gets the outline and its name.
 */
function PlaceBox({
  seen,
  handles = false,
  name,
}: {
  readonly seen: SeenPlace;
  readonly handles?: boolean;
  readonly name?: string;
}) {
  return (
    <div
      className="absolute size-0"
      style={{
        left: `calc(var(--vx) * 1px + ${seen.cx}px * var(--vz))`,
        top: `calc(var(--vy) * 1px + ${seen.cy}px * var(--vz))`,
        rotate: `${seen.turn}deg`,
      }}
    >
      <div
        className="absolute ring-1 ring-info"
        style={{
          left: across(-seen.w / 2),
          top: across(-seen.h / 2),
          width: across(seen.w),
          height: across(seen.h),
        }}
      />
      {name === undefined ? null : (
        <span
          className="absolute block max-w-48 -translate-y-full truncate rounded-mark bg-info px-1.5 py-px text-2xs font-medium text-stage-foreground"
          style={{ left: across(-seen.w / 2), top: `calc(${-seen.h / 2}px * var(--vz) - 2px)` }}
        >
          {name}
        </span>
      )}
      {handles
        ? RESIZE_HANDLES.map((handle) => {
            const [fx, fy] = HANDLE_AT[handle];
            const at = { left: across((fx - 0.5) * seen.w), top: across((fy - 0.5) * seen.h) };
            if (handle.length === 2)
              return (
                <Fragment key={handle}>
                  <div
                    className={`pointer-events-auto absolute size-4 ${TURN_AT[handle]}`}
                    data-turn={handle}
                    style={{ ...at, cursor: TURN_CURSOR }}
                  />
                  <div
                    className={`pointer-events-auto absolute size-2 -translate-x-1/2 -translate-y-1/2 border border-info bg-stage-foreground shadow-xs ${HANDLE_CURSOR[handle]}`}
                    data-place={handle}
                    style={at}
                  />
                </Fragment>
              );
            const along = handle === "n" || handle === "s";
            return (
              <div
                className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 ${HANDLE_CURSOR[handle]}`}
                data-place={handle}
                key={handle}
                style={{
                  ...at,
                  // Clear of the corners' own handles.
                  width: along ? `max(0px, calc(${seen.w}px * var(--vz) - 12px))` : 8,
                  height: along ? 8 : `max(0px, calc(${seen.h}px * var(--vz) - 12px))`,
                }}
              />
            );
          })
        : null}
    </div>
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
  clipped,
  mayClip,
  onClip,
  onDelete,
  onPick,
  onPickMask,
  onSoften,
  onLook,
  onMove,
}: {
  /** It works only on the layer below. */
  readonly clipped: boolean;
  /** It may: a layer of light over pixels. */
  readonly mayClip: boolean;
  readonly onClip: (on: boolean) => void;
  /** Deletes it; none when it is the only layer. */
  readonly onDelete: (() => void) | null;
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
  // The row's own menu, where the press was (as the design canvas's layers have it).
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const anchor = useMemo(
    () =>
      menuAt && {
        getBoundingClientRect: () => DOMRect.fromRect({ ...menuAt, width: 0, height: 0 }),
      },
    [menuAt],
  );
  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        setMenuAt({ x: e.clientX, y: e.clientY });
      }}
    >
      {menuAt && anchor ? (
        <Menu onOpenChange={(open) => !open && setMenuAt(null)} open>
          <MenuTrigger
            nativeButton={false}
            render={<span aria-hidden className="pointer-events-none fixed size-0" />}
          />
          <MenuPopup align="start" anchor={anchor} side="bottom" sideOffset={2}>
            <MenuItem disabled={onDelete === null} onClick={() => onDelete?.()}>
              Delete
              <MenuShortcut>⌫</MenuShortcut>
            </MenuItem>
          </MenuPopup>
        </Menu>
      ) : null}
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
                  {mayClip ? (
                    <label className="flex items-center justify-between gap-3">
                      <Text variant="label">Only on the layer below</Text>
                      <Switch checked={clipped} onCheckedChange={onClip} />
                    </label>
                  ) : null}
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
            ) : adjust.kind === "hue" ? (
              <PaletteIcon />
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
        title={
          <span
            className={`flex items-center gap-1 ${layer.visible ? "" : "text-muted-foreground"}`}
          >
            {clipped ? (
              <CornerLeftDownIcon
                aria-label="Only on the layer below"
                className="size-3.5 shrink-0"
              />
            ) : null}
            <span className="truncate">{layer.name}</span>
          </span>
        }
      />
    </div>
  );
}

/** The editor where this browser draws layered photos; elsewhere it says it cannot, and offers nothing. */
/**
 * The editor: on its own (the try-out page), or over a design's canvas on one of its pictures
 * (`photo`), kept in this browser while it is open and put in the design at Done.
 */
export function PhotoEditor({ photo }: { readonly photo?: PhotoInDesign }) {
  const [draws] = useState(photoDraws);
  return draws ? (
    <PhotoDesk photo={photo} />
  ) : (
    <div className="fixed inset-0 grid place-items-center bg-background text-foreground">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ImageOffIcon />
          </EmptyMedia>
          <EmptyTitle>{NO_PHOTO_DRAWING}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    </div>
  );
}

function PhotoDesk({ photo }: { readonly photo: PhotoInDesign | undefined }) {
  const stage = useRef<HTMLDivElement>(null);
  const gl = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const marks = useRef<HTMLDivElement>(null);
  const screen = useRef<PhotoScreen | null>(null);
  const [pic, setPic] = useState<Picture | null>(null);
  const picRef = useRef<Picture | null>(null);
  // In a design it opens at once, from the page's picture.
  const [opening, setOpening] = useState(photo !== undefined);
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
  // The press's reach in the layer's own pixels (its offset, counted as the layer is placed).
  const offsetOwn = useRef<{ dx: number; dy: number } | null>(null);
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

  // What the layer of light in the card works on, counted for its histogram, and small for the grey
  // picker; `look` says which state of the layers under it it was read from.
  const [under, setUnder] = useState<{
    key: number;
    look: string;
    histogram: Histogram;
    small: { w: number; h: number; pixels: Uint8Array; weight: Uint8Array | null };
  } | null>(null);
  // The layer of light whose grey picker waits for a press on the picture. The layers card stays
  // open through that press, which also ends the waiting: `keepCard` holds until the next press.
  const [picking, setPickingState] = useState<number | null>(null);
  const pickingRef = useRef<number | null>(null);
  const keepCard = useRef(false);
  const setPicking = useCallback((key: number | null) => {
    pickingRef.current = key;
    if (key !== null) keepCard.current = true;
    setPickingState(key);
  }, []);
  useEffect(() => {
    const first = () => {
      if (pickingRef.current === null) keepCard.current = false;
    };
    window.addEventListener("pointerdown", first, { capture: true });
    return () => window.removeEventListener("pointerdown", first, { capture: true });
  }, []);
  // What the file left out stands in the layers card; until it is opened, a dot on its press says so.
  const [notesSeen, setNotesSeen] = useState(true);
  // The layers card is open: ⌫ there deletes the layer chosen in it.
  const layersOpen = useRef(false);
  // A card or menu stood open as the last key came: its Esc was the card's.
  const cardAtKey = useRef(false);
  const [layersCard, setLayersCard] = useState(false);
  const [active, setActive] = useState(0);
  // The chosen layer, when it is a layer of light: its settings stand in the layers card.
  const editing = pic?.layers.find((l) => l.key === active)?.adjust ? active : null;
  // The card eases to its new height when they come or go.
  const easedCard = useEasedHeight(
    useCallback(() => {}, []),
    editing === null ? "list" : String(editing),
  );
  // The layer in hand and what it paints; and the one under the pointer, outlined before a press.
  const [held, setHeld] = useState<{ key: number; box: OwnBox } | null>(null);
  const heldRef = useRef(held);
  const [hoverBox, setHoverBox] = useState<{ key: number; box: OwnBox; name: string } | null>(null);
  // A scale or a turn said beside the pointer while a hand pulls it.
  const [placeNote, setPlaceNote] = useState<{ x: number; y: number; text: string } | null>(null);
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
    heldRef.current = held;
  });
  const [steps, setSteps] = useState({ back: 0, forward: 0 });
  const undoList = useRef<Array<Step>>([]);
  const redoList = useRef<Array<Step>>([]);
  const view = useRef<ScreenView>({ scale: 1, x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const nextKey = useRef(1);
  const fileInput = useRef<HTMLInputElement>(null);
  const frameWanted = useRef(false);

  const frame = useCallback(() => {
    frameWanted.current = false;
    screen.current?.draw();
  }, []);
  // The layers' small pictures, after their pixels changed.
  const thumbOf = useCallback((keys: ReadonlyArray<number>) => {
    const s = screen.current;
    if (!s) return;
    // A layer's painted part, as it shows (its mask too), fitted: a pasted cut-out on a large layer
    // is not lost in its emptiness, nor in the ground its mask hides.
    const shown = async (key: number, part?: { x: number; y: number; w: number; h: number }) => {
      const l = picRef.current?.layers.find((x) => x.key === key);
      const px = await s.thumbnail(key, 104, part);
      const m =
        l && l.mask !== undefined && !l.maskOff
          ? await s.thumbnail(maskKey(l.mask), 104, part)
          : null;
      if (px && m && m.w === px.w && m.h === px.h)
        for (let i = 0; i < px.w * px.h; i++)
          px.pixels[i * 4 + 3] = Math.round((px.pixels[i * 4 + 3]! * m.pixels[i * 4]!) / 255);
      return px;
    };
    const fitted = async (key: number) => {
      const whole = await shown(key);
      const l = picRef.current?.layers.find((x) => x.key === key);
      if (!whole || !l) return whole;
      let x0 = whole.w,
        y0 = whole.h,
        x1 = -1,
        y1 = -1;
      for (let y = 0; y < whole.h; y++)
        for (let x = 0; x < whole.w; x++)
          if (whole.pixels[(y * whole.w + x) * 4 + 3]! > 0) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
      if (x1 < 0 || (x1 - x0 + 1 > whole.w * 0.8 && y1 - y0 + 1 > whole.h * 0.8)) return whole;
      const kx = l.w / whole.w,
        ky = l.h / whole.h;
      const px = Math.max(0, Math.floor(x0 * kx)),
        py = Math.max(0, Math.floor(y0 * ky));
      return shown(key, {
        x: px,
        y: py,
        w: Math.min(l.w, Math.ceil((x1 + 1) * kx)) - px,
        h: Math.min(l.h, Math.ceil((y1 + 1) * ky)) - py,
      });
    };
    // A mask changed: its layer shows otherwise too.
    const layers = picRef.current?.layers ?? [];
    const all = new Set(
      keys.flatMap((k) => [
        k,
        ...layers
          .filter((l) => k < 0 && !l.adjust && l.mask !== undefined && maskKey(l.mask) === k)
          .map((l) => l.key),
      ]),
    );
    for (const key of all)
      void fitted(key).then((t) => {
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
    // Asked for and refused all the same (the card's memory spent): said as where none is drawn.
    if (!screen.current) setFailed(NO_PHOTO_DRAWING);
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
        if (l.adjust && l.adjust.kind !== "hue")
          screen.current?.putTable(l.key, adjustmentTable(l.adjust));
      // A mask turned off is kept, not used; a hue and saturation layer's amounts go with it.
      screen.current?.setLayers(
        standing(next.layers).map((l) => {
          const a = l.adjust;
          const hue = a?.kind === "hue" ? { hsl: [a.hue, a.saturation, a.lightness] as const } : {};
          return l.maskOff || a?.kind === "hue"
            ? { ...l, ...hue, ...(l.maskOff ? { mask: undefined } : {}) }
            : l;
        }),
      );
      want();
    },
    [want],
  );

  // A layer as it is drawn: one that works only on the layer below stands where that layer does.
  const stoodOf = useCallback((key: number): Layer | undefined => {
    const ls = picRef.current?.layers;
    const i = ls?.findIndex((l) => l.key === key) ?? -1;
    return ls && i >= 0 ? standing(ls)[i] : undefined;
  }, []);

  // What the layer of light in the card works on is read again after every step, and only then: a
  // pull (of its own curve, or of a layer under it) is one step when it lets go, so nothing is read
  // while it pulls.
  useEffect(() => {
    if (editing === null) return;
    const look = `${steps.back} ${steps.forward}`;
    if (under?.key === editing && under.look === look) return;
    let gone = false;
    void screen.current?.under(editing, 640).then((small) => {
      if (gone || !small) return;
      setUnder({ key: editing, look, histogram: histogramOf(small.pixels, small.weight), small });
    });
    return () => {
      gone = true;
    };
  }, [editing, steps, under]);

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
      // The marks over the picture follow through variables: a pan renders nothing.
      const m = marks.current;
      if (m) {
        m.style.setProperty("--vz", String(v.scale));
        m.style.setProperty("--vx", String(v.x));
        m.style.setProperty("--vy", String(v.y));
      }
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
  // In a design: the book of what changed since it was last kept, and a rest a second after a step.
  const book = useRef<PhotoBook | null>(null);
  const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resting = useRef<Promise<PhotoState | null>>(Promise.resolve(null));
  const restNow = useCallback(() => {
    if (restTimer.current) clearTimeout(restTimer.current);
    restTimer.current = null;
    const p = picRef.current;
    const b = book.current;
    if (!p || !b) return resting.current;
    // One rest after another: each reads the squares as the one before left them.
    resting.current = resting.current.then(() =>
      b.rest(p.w, p.h, picRef.current?.layers ?? p.layers),
    );
    return resting.current;
  }, []);
  const noted = useCallback(
    (regions: ReadonlyArray<Region>) => {
      const b = book.current;
      if (!b) return;
      b.touched(regions, (k) => {
        const l = picRef.current?.layers.find(
          (one) => one.key === k || (one.mask !== undefined && maskKey(one.mask) === k),
        );
        return l ? l.w : null;
      });
      if (restTimer.current) clearTimeout(restTimer.current);
      restTimer.current = setTimeout(() => void restNow(), 1000);
    },
    [restNow],
  );
  const pushStep = useCallback(
    (step: Step) => {
      noted(regionsOf(step));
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
    },
    [noted],
  );
  const travel = useCallback(
    (back: boolean) => {
      const p = picRef.current;
      const step = (back ? undoList.current : redoList.current).pop();
      if (!p || !step) return;
      (back ? redoList.current : undoList.current).push(step);
      noted(regionsOf(step));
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
    [noted, show, thumbOf, want],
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
  const readFor = useRef<{ key: number; at: number; place: string; done: Promise<void> } | null>(
    null,
  );
  const [reading, setReading] = useState(false);
  // A layer's pixels as the picture has them, and where they stand: its own while it stands
  // unscaled and unturned, else drawn as it is placed (the screen's arithmetic).
  const layerPixels = useCallback((l: Layer) => {
    const s = screen.current;
    if (!s || l.adjust) return null;
    if (isPlain(l)) {
      const r = s.readLayer(l.key);
      return r ? { ...r, ox: l.x, oy: l.y } : null;
    }
    const b = s.placed(l);
    return b ? { pixels: b.pixels, w: b.w, h: b.h, ox: b.x, oy: b.y } : null;
  }, []);
  const readLayer = useCallback(() => {
    const p = picRef.current;
    const s = screen.current;
    const w = work.current;
    const layer = p?.layers.find((l) => l.key === activeRef.current);
    if (!p || !s || !w || !layer || layer.adjust) return null;
    const at = pixelsAt.current.get(layer.key) ?? 0;
    const place = `${layer.x} ${layer.y} ${layer.sx} ${layer.sy} ${layer.turn}`;
    const was = readFor.current;
    if (was && was.key === layer.key && was.at === at && was.place === place) return was.done;
    const read = layerPixels(layer);
    if (!read) return null;
    let small: Uint8Array | null;
    if (isPlain(layer)) small = s.squeeze(layer.key, SAM_SIDE, SAM_SIDE);
    else {
      s.putLayer(SCRATCH, read.w, read.h, read.pixels);
      small = s.squeeze(SCRATCH, SAM_SIDE, SAM_SIDE);
      s.dropLayer(SCRATCH);
    }
    if (!small) return null;
    setReading(true);
    const done = w
      .read({
        small,
        pixels: read.pixels,
        w: read.w,
        h: read.h,
        ox: read.ox,
        oy: read.oy,
        size: { w: p.w, h: p.h },
        base: import.meta.env.BASE_URL,
      })
      // Read: the presses that wait on it go on.
      .then(() => undefined)
      .catch((error: unknown) => {
        readFor.current = null;
        setFailed(failureWords(error, "The picture could not be read"));
      })
      .finally(() => setReading(false));
    readFor.current = { key: layer.key, at, place, done };
    return done;
  }, [layerPixels]);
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
      const stands = readBox(layer);
      const here = { x: at.x - stands.x, y: at.y - stands.y };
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
        const got = await w.pick(next.presses);
        const before = selection.current;
        // An object on a layer is at most what the layer paints: where it is empty (a cut-out's
        // surroundings, which the model sees as black) is never part of it.
        const pic = picRef.current;
        const own = layerPixels(layer);
        const mask = pic && own ? new Uint8Array(got.mask.length) : got.mask;
        if (pic && own)
          for (let y = 0; y < own.h; y++) {
            const py = y + own.oy;
            if (py < 0 || py >= pic.h) continue;
            for (let x = 0; x < own.w; x++) {
              const px = x + own.ox;
              if (px < 0 || px >= pic.w) continue;
              const i = py * pic.w + px;
              mask[i] = Math.min(got.mask[i]!, own.pixels[(y * own.w + x) * 4 + 3]!);
            }
          }
        const made = await w.select(next.base?.slice() ?? null, next.op, { kind: "mask", mask });
        const after = made.some((v) => v > 0) ? made : null;
        selection.current = after;
        object.current = { ...next, gave: after };
        // The object's own border colours go with this selection while it stands as it is.
        cutColours.current =
          after && got.colours && isPlain(layer)
            ? { layer: layer.key, selection: after, ...got.colours }
            : null;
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
    [layerPixels, pressesFor, pushStep, readLayer, selecting, want],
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
          const got = await w.hover(next.presses);
          if (toolRef.current !== "pick" || !h.inside) {
            s.putHover(null);
          } else s.putHover(got.mask, got.side, readBox(layer));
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

  // A mask's edge softened: the mask as it stands, feathered by the radius, as one step back. It
  // softens inwards only: what the mask hides stays hidden (a cut-out's own ground round it never
  // shows), what it shows fades towards its edge. The edge a mask has only because its layer ends
  // there is no edge: the feather reads past it as the mask stands at it.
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
      // A copy goes: the worker takes what it is given.
      const soft = await w.select(bytes.slice(), "replace", {
        kind: "feather",
        radius,
        size: { w: surface.w, h: surface.h },
      });
      const rgba = new Uint8Array(surface.w * surface.h * 4);
      for (let i = 0; i < soft.length; i++) {
        const v = Math.min(soft[i]!, bytes[i]!);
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
    const layer = stoodOf(activeRef.current);
    if (!p || !s || !sel || !layer) return;
    const mask = new Uint8Array(layer.w * layer.h);
    const plain = isPlain(layer);
    for (let y = 0; y < layer.h; y++)
      for (let x = 0; x < layer.w; x++) {
        const q = plain
          ? { x: x + layer.x, y: y + layer.y }
          : picturePoint(layer, { x: x + 0.5, y: y + 0.5 });
        // Past the picture's end the selection knows nothing: it goes on as it stands at the end,
        // so an object that runs off the picture gets no edge there for a soft edge to fade.
        const px = Math.min(p.w - 1, Math.max(0, Math.floor(q.x))),
          py = Math.min(p.h - 1, Math.max(0, Math.floor(q.y)));
        mask[y * layer.w + x] = sel[py * p.w + px]!;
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
  }, [pushStep, show, stoodOf, thumbOf, want]);

  // A layer of light made to work only on the layer below, or on all under it again: it then stands
  // elsewhere, so its mask is drawn again in its new place's pixels, seen where it was. One step.
  const setClip = useCallback(
    (key: number, on: boolean) => {
      const p = picRef.current;
      const s = screen.current;
      if (!p || !s) return;
      const i = p.layers.findIndex((l) => l.key === key);
      const was = stoodOf(key);
      if (i < 0 || !was) return;
      const after = p.layers.map((l) =>
        l.key !== key
          ? l
          : on
            ? { ...l, clip: true }
            : { ...l, clip: false, x: 0, y: 0, w: p.w, h: p.h, sx: 1, sy: 1, turn: 0 },
      );
      const now = standing(after)[i]!;
      let mask = was.mask;
      const surface = was.mask === undefined ? null : s.readLayer(maskKey(was.mask));
      if (surface) {
        const bytes = new Uint8Array(now.w * now.h);
        for (let y = 0; y < now.h; y++)
          for (let x = 0; x < now.w; x++) {
            const u = ownPoint(was, picturePoint(now, { x: x + 0.5, y: y + 0.5 }));
            const ux = Math.floor(u.x),
              uy = Math.floor(u.y);
            if (ux >= 0 && uy >= 0 && ux < surface.w && uy < surface.h)
              bytes[y * now.w + x] = surface.pixels[(uy * surface.w + ux) * 4]!;
          }
        mask = nextMask.current++;
        s.putMask(mask, now.w, now.h, bytes);
        thumbOf([maskKey(mask)]);
      }
      // A run of nudges still open closes first (`settleLook`).
      if (lookFrom.current) changeLook((ls) => ls, true);
      changeLook(
        () =>
          after.map((l) => (l.key === key ? { ...l, ...(mask === undefined ? {} : { mask }) } : l)),
        true,
      );
    },
    [changeLook, stoodOf, thumbOf],
  );

  // ── Opening ──
  // A Photoshop file: its layers on the card, what was left out said in the layers card.
  const openPhotoshop = useCallback(
    async (file: File) => {
      const s = screen.current;
      const w = work.current;
      if (!s || !w) return;
      const opened = await w.openPsd(new Uint8Array(await file.arrayBuffer()));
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
          ...(l.clip ? { clip: true } : {}),
          ...(l.keep ? { keep: l.keep } : {}),
        };
      });
      const next: Picture = {
        name: file.name.replace(/\.[^.]+$/u, ""),
        w: opened.w,
        h: opened.h,
        layers,
        notes: opened.notes,
      };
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
        const bitmaps = await Promise.all(
          files.map((f) =>
            createImageBitmap(f, { premultiplyAlpha: "none", colorSpaceConversion: "none" }),
          ),
        );
        const before = picRef.current;
        const fresh = before === null;
        const w = fresh ? bitmaps[0]!.width : before.w;
        const h = fresh ? bitmaps[0]!.height : before.h;
        s.setPicture(w, h);
        const added: Array<Layer> = [];
        bitmaps.forEach((b, i) => {
          const key = nextKey.current++;
          s.putLayer(key, b.width, b.height, b);
          added.push({
            key,
            name: uniqueName(files[i]!.name.replace(/\.[^.]+$/u, ""), [
              ...(before?.layers ?? []),
              ...added,
            ]),
            visible: true,
            opacity: 1,
            blend: "normal",
            x: Math.round((w - b.width) / 2),
            y: Math.round((h - b.height) / 2),
            w: b.width,
            h: b.height,
          });
        });
        const next: Picture = {
          name: before?.name ?? files[0]!.name.replace(/\.[^.]+$/u, ""),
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
      } catch (error) {
        setFailed(failureWords(error, "These pictures could not be opened"));
      } finally {
        setOpening(false);
      }
    },
    [fitView, openPhotoshop, show, sizeHealFor, thumbOf],
  );

  // ── In a design: opened from the page's picture, Done puts it in ──
  // The state the photo's folder held when it was opened: Done sends only what it did not.
  const openedState = useRef<PhotoState | null>(null);
  // Said in the editor's bar: the design holds the flat picture alone, a Done that failed, a
  // picture changed meanwhile (with the flat picture that is put in, for Put mine).
  const [photoLine, setPhotoLine] = useState<
    | { readonly kind: "flat-only" }
    | { readonly kind: "failed"; readonly words: string }
    | { readonly kind: "changed"; readonly flat: string }
    | null
  >(null);
  const [doneBusy, setDoneBusy] = useState(false);
  // Opened from this browser's session: it holds work Done has not put in yet.
  const resumed = useRef(false);
  const openFromDesign = useCallback(
    async (photo: PhotoInDesign) => {
      const s = screen.current;
      if (!s) return;
      setOpening(true);
      const { key } = photo;
      const has = new Set(photo.files());
      const load = async (file: string) => {
        const url = photo.url(file);
        if (url === null) throw new Error(`${file} is not in this design`);
        return designFileBytes(url, file);
      };
      const bitmapOf = async (file: string) =>
        createImageBitmap(new Blob([(await load(file)) as BlobPart]), {
          premultiplyAlpha: "none",
          colorSpaceConversion: "none",
        });
      try {
        const inFolder =
          key.from === null ? null : stateIn(await load(flatFile(key.folder, key.from)));
        // This browser's session first: a tab that died opens where it was.
        const kept = await keptState(key);
        resumed.current = kept !== null;
        let state = kept ?? inFolder;
        const tiles = state?.layers.flatMap((l) => [...l.tiles, ...(l.mask ?? [])]) ?? [];
        let flatOnly = false;
        for (const t of tiles)
          if (!has.has(t.file) && (await keptTile(key, t.file)) === null) {
            // Copied without its tiles (into another design): its flat picture is all there is.
            state = null;
            flatOnly = true;
            break;
          }
        openedState.current = flatOnly ? null : inFolder;
        const b = makePhotoBook(s, key);
        const stem = key.folder.slice(key.folder.lastIndexOf("/") + 1).replace(/\.photo$/u, "");
        const layers: Array<Layer> = [];
        let size: { w: number; h: number };
        if (state === null) {
          // A plain picture: one layer of it, its pixels the picture's own, kept as they are.
          const bitmap = await bitmapOf(photo.src);
          size = { w: bitmap.width, h: bitmap.height };
          s.setPicture(size.w, size.h);
          const k = nextKey.current++;
          s.putLayer(k, size.w, size.h, bitmap);
          await b.sourced(k, photo.src, size.w, size.h);
          b.known(k);
          layers.push({
            key: k,
            name: stem,
            visible: true,
            opacity: 1,
            blend: "normal",
            x: 0,
            y: 0,
            ...size,
          });
        } else {
          size = { w: state.w, h: state.h };
          s.setPicture(state.w, state.h);
          for (const l of state.layers) {
            const k = nextKey.current++;
            const { tiles: own, mask: maskTiles, source, adjust, ...look } = l;
            if (adjust) {
              layers.push({ ...look, key: k, adjust, adjusts: true });
              continue;
            }
            const put = async (target: number, tile: (typeof own)[number], grey: boolean) => {
              const bytes = (await keptTile(key, tile.file)) ?? (await load(tile.file));
              const read = await tilePixels(bytes);
              if (!read) throw new Error(`${tile.file} is no tile`);
              const rgba = grey
                ? Uint8Array.from({ length: read.w * read.h * 4 }, (_, i) =>
                    i % 4 === 3 ? 255 : read.pixels[i >> 2]!,
                  )
                : read.pixels;
              const region = s.putPixels(
                target,
                tile.col * TILE,
                tile.row * TILE,
                read.w,
                read.h,
                rgba,
              );
              if (region) s.forget(region);
              b.opened(target, l.w, tile.col, tile.row, tile.file);
            };
            if (source) {
              s.putLayer(k, l.w, l.h, await bitmapOf(source));
              await b.sourced(k, source, l.w, l.h);
            } else s.putLayer(k, l.w, l.h);
            for (const t of own) await put(k, t, false);
            b.known(k);
            let mask: number | undefined;
            if (maskTiles) {
              mask = nextMask.current++;
              s.putMask(mask, l.w, l.h, new Uint8Array(l.w * l.h).fill(255));
              for (const t of maskTiles) await put(maskKey(mask), t, true);
              b.known(maskKey(mask));
              thumbOf([maskKey(mask)]);
            }
            layers.push({ ...look, key: k, ...(mask === undefined ? {} : { mask }) });
          }
        }
        book.current = b;
        const next: Picture = { name: stem, ...size, notes: [], layers };
        setActive(layers.findLast((l) => !l.adjust)?.key ?? 0);
        show(next);
        thumbOf(layers.filter((l) => !l.adjust).map((l) => l.key));
        fitView(next);
        sizeHealFor(next);
        if (flatOnly) setPhotoLine({ kind: "flat-only" });
      } catch (error) {
        setFailed(failureWords(error, "The photo could not be opened"));
      } finally {
        setOpening(false);
      }
    },
    [fitView, show, sizeHealFor, thumbOf],
  );
  const openedOnce = useRef(false);
  useEffect(() => {
    if (!photo || openedOnce.current) return;
    openedOnce.current = true;
    void openFromDesign(photo);
  }, [openFromDesign, photo]);

  // Done: what changed since it was opened goes into the photo's folder, one file after another,
  // the flat picture last; then the page's picture is pointed at it, one step on the canvas. A
  // file refused or a connection lost leaves the page as it was and the session here: Done again.
  const done = useCallback(async () => {
    const p = picRef.current;
    const s = screen.current;
    if (!photo || !p || !s || doneBusy) return;
    if (undoList.current.length === 0 && redoList.current.length === 0 && !resumed.current) {
      photo.leave();
      return;
    }
    setDoneBusy(true);
    setPhotoLine(null);
    try {
      const state = await restNow();
      if (!state) throw new Error("The photo could not be kept");
      const flatBytes = withState(await flatWebp(s.readPicture(), p.w, p.h), state);
      if (!flatBytes) throw new Error("The flat picture could not be made");
      const has = new Set(photo.files());
      let n = nextState(photo.key.folder, has);
      const sends = doneSends(openedState.current, state, flatFile(photo.key.folder, n), (f) =>
        has.has(f),
      );
      for (const file of sends.slice(0, -1)) {
        const bytes = await keptTile(photo.key, file);
        if (!bytes) throw new Error(`${file} is not kept in this browser`);
        await photo.put(file, bytes);
      }
      // A colleague's Done may have taken the number: the next one the folder shows free.
      for (;;) {
        try {
          await photo.put(flatFile(photo.key.folder, n), flatBytes);
          break;
        } catch (error) {
          const free = nextState(photo.key.folder, photo.files());
          if (free <= n) throw error;
          n = free;
        }
      }
      const flat = flatFile(photo.key.folder, n);
      await dropKept(photo.key);
      if (!photo.point(flat, false)) {
        setPhotoLine({ kind: "changed", flat });
        return;
      }
      photo.leave();
    } catch (error) {
      setPhotoLine({ kind: "failed", words: failureWords(error, "The photo could not be put in") });
    } finally {
      setDoneBusy(false);
    }
  }, [doneBusy, photo, restNow]);

  // The picture as a Photoshop file, downloaded; what could not go in is said in the layers card.
  const savePhotoshop = useCallback(async () => {
    const p = picRef.current;
    const s = screen.current;
    const w = work.current;
    if (!p || !s || !w || writing) return;
    setWriting(true);
    try {
      const layers: Array<WriteLayer> = standing(p.layers).map((l) => {
        // A layer placed larger, smaller or turned is resampled here, and only here: the file holds
        // it as the screen draws it at 100 %, its mask with it.
        const plain = isPlain(l);
        const placedPixels = plain || l.adjust ? null : s.placed(l);
        const placedMask =
          plain || l.mask === undefined ? null : s.placed({ ...l, key: maskKey(l.mask) });
        const read = l.adjust ? null : plain ? s.readLayer(l.key) : placedPixels;
        // A mask as it stands on the screen (painted since, softened), one byte a pixel.
        const surface =
          l.mask === undefined ? null : plain ? s.readLayer(maskKey(l.mask)) : placedMask;
        const mask = surface
          ? Uint8Array.from({ length: surface.w * surface.h }, (_, i) => surface.pixels[i * 4]!)
          : undefined;
        const at = placedPixels ?? placedMask ?? l;
        return {
          name: l.name,
          visible: l.visible,
          opacity: l.opacity,
          blend: l.blend,
          x: at.x,
          y: at.y,
          w: at.w,
          h: at.h,
          changed: changed.current.has(l.key) || !plain,
          ...(read ? { pixels: read.pixels } : {}),
          ...(mask ? { mask: mask.slice() } : {}),
          ...(l.adjust ? { adjust: l.adjust } : {}),
          ...(l.clip ? { clip: true } : {}),
          ...(l.keep ? { keep: l.keep } : {}),
        };
      });
      const written = await w.writePsd({ w: p.w, h: p.h, layers, composite: s.readPicture() });
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(written.bytes)], { type: "image/vnd.adobe.photoshop" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `${p.name}.psd`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const now = picRef.current;
      if (now && written.notes.length > 0) {
        const fresh = new Set(written.notes.map((n) => n.kind));
        show({ ...now, notes: [...now.notes.filter((n) => !fresh.has(n.kind)), ...written.notes] });
        setNotesSeen(false);
      }
    } catch (error) {
      setFailed(failureWords(error, "The Photoshop file could not be written"));
    } finally {
      setWriting(false);
    }
  }, [show, writing]);

  // A layer of light over the chosen one, the whole picture's size. With a selection standing it
  // is the layer's mask (the change is on that part only) and the selection goes; with none, over
  // a layer laid on the ground (a cut-out), it works only on that layer. The new layer is chosen
  // with its card open. One step back undoes it all.
  const addAdjustment = useCallback(
    (adjust: Adjustment) => {
      const p = picRef.current;
      const s = screen.current;
      if (!p || !s) return;
      const key = nextKey.current++;
      const sel = selection.current;
      const chosen = p.layers.findIndex((l) => l.key === activeRef.current);
      // A layer laid over the ground (a cut-out) chosen: it works only on that one.
      const on = chosen > 0 && !p.layers[chosen]!.adjust;
      // It goes over the chosen layer and what works only on it.
      let at = chosen;
      while (at >= 0 && clipBase(p.layers, at + 1)) at++;
      let mask: number | undefined;
      if (sel) {
        mask = nextMask.current++;
        s.putMask(mask, p.w, p.h, sel);
        thumbOf([maskKey(mask)]);
      }
      const layer: Layer = {
        key,
        name: uniqueName(
          { curves: "Curves", levels: "Levels", hue: "Hue and saturation" }[adjust.kind],
          p.layers,
        ),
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
        ...(sel === null && on ? { clip: true } : {}),
      };
      const before = p.layers;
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
      name: uniqueName(`Layer ${p.layers.length + 1}`, p.layers),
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
    | {
        kind: "move" | "turn";
        layer: Layer;
        box: OwnBox;
        seen: SeenPlace;
        from: { x: number; y: number };
      }
    | {
        kind: "scale";
        layer: Layer;
        box: OwnBox;
        seen: SeenPlace;
        from: { x: number; y: number };
        handle: ResizeHandle;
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
      tool === "move" ||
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

  const penOf = (e: PointerEvent, layer: Layer): PenSample => {
    const q = ownPoint(layer, toPicture(e));
    return {
      x: q.x,
      y: q.y,
      pressure: e.pointerType === "mouse" ? 1 : e.pressure,
    };
  };

  // ── Move a layer: the box round what it paints, as the design canvas draws a chosen thing ──
  // What a layer paints, in its own pixels (where it shows and its mask lets it), kept per state
  // of its pixels: read whole once when it is taken or first hovered.
  const painted = useRef(new Map<string, OwnBox | null>());
  const paintedBox = useCallback((l: Layer): OwnBox | null => {
    const s = screen.current;
    if (!s) return null;
    const m = l.mask === undefined || l.maskOff ? null : maskKey(l.mask);
    const tag = `${l.key} ${pixelsAt.current.get(l.key) ?? 0} ${m ?? ""} ${m === null ? "" : (pixelsAt.current.get(m) ?? 0)}`;
    const known = painted.current.get(tag);
    if (known !== undefined) return known;
    const px = l.adjust ? null : s.readLayer(l.key);
    const mk = m === null ? null : s.readLayer(m);
    let box: OwnBox | null = null;
    if (px || mk) {
      let x0 = l.w,
        y0 = l.h,
        x1 = -1,
        y1 = -1;
      for (let y = 0; y < l.h; y++)
        for (let x = 0; x < l.w; x++) {
          const i = (y * l.w + x) * 4;
          if ((px ? px.pixels[i + 3]! : 255) > 0 && (mk ? mk.pixels[i]! : 255) > 0) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      box = x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    }
    painted.current.set(tag, box);
    return box;
  }, []);
  // The layer a press on the picture takes: the topmost one showing a pixel there. The ground (the
  // bottom layer) and layers of light are taken from the layers card only.
  const layerAt = (at: { x: number; y: number }): Layer | null => {
    const p = picRef.current;
    const s = screen.current;
    if (!p || !s) return null;
    for (let i = p.layers.length - 1; i >= 1; i--) {
      const l = p.layers[i]!;
      if (!l.visible || l.opacity <= 0 || l.adjust) continue;
      const u = ownPoint(l, at);
      const ux = Math.floor(u.x),
        uy = Math.floor(u.y);
      if (ux < 0 || uy < 0 || ux >= l.w || uy >= l.h) continue;
      const m =
        l.mask === undefined || l.maskOff
          ? 255
          : (s.readRegion(maskKey(l.mask), ux, uy, 1, 1)?.[0] ?? 255);
      if (m > 0 && (s.readRegion(l.key, ux, uy, 1, 1)?.[3] ?? 0) > 0) return l;
    }
    return null;
  };
  const choose = useCallback(
    (l: Layer | null) => {
      // A layer of light that works only on the layer below moves with it: that layer is held.
      const ls = picRef.current?.layers ?? [];
      const take = l ? (clipBase(ls, ls.indexOf(l)) ?? l) : null;
      const box = take ? paintedBox(take) : null;
      if (l) {
        activeRef.current = l.key;
        setActive(l.key);
      }
      setHeld(take && box ? { key: take.key, box } : null);
      setHoverBox(null);
    },
    [paintedBox],
  );
  // A run of changes kept open (the arrow keys' nudges) closes as one step when anything else comes.
  const settleLook = useCallback(() => {
    if (lookFrom.current) changeLook((ls) => ls, true);
  }, [changeLook]);
  // A layer deleted, with the layers of light that work only on it; the one under it is chosen.
  // One step back brings them back.
  const deleteLayer = useCallback(
    (key: number) => {
      const p = picRef.current;
      if (!p) return;
      const rest = without(p.layers, key);
      if (rest.length === 0 || rest.length === p.layers.length) return;
      settleLook();
      const i = p.layers.findIndex((l) => l.key === key);
      changeLook(() => rest, true);
      const next = rest[Math.max(0, i - 1)]!;
      activeRef.current = next.key;
      setActive(next.key);
      setOnMask(false);
      if (heldRef.current) choose(toolRef.current === "move" && i > 1 ? next : null);
    },
    [changeLook, choose, settleLook],
  );
  const placeLayer = (key: number, to: ReturnType<typeof placeTo>) =>
    changeLook((ls) => ls.map((l) => (l.key === key ? { ...l, ...to } : l)), false);
  const hoverWanted = useRef<{ x: number; y: number } | null>(null);
  const hoverMove = (at: { x: number; y: number }) => {
    const waiting = hoverWanted.current !== null;
    hoverWanted.current = at;
    if (waiting) return;
    requestAnimationFrame(() => {
      const q = hoverWanted.current;
      hoverWanted.current = null;
      if (!q || toolRef.current !== "move" || drag.current) return;
      const l = layerAt(q);
      const box = l && l.key !== heldRef.current?.key ? paintedBox(l) : null;
      setHoverBox((was) =>
        l && box
          ? was?.key === l.key && was.box === box
            ? was
            : { key: l.key, box, name: l.name }
          : null,
      );
    });
  };

  // ── Copy and paste: what the chosen layer shows inside the selection, through the system's
  // clipboard, so a picture copied elsewhere pastes too. One copied here pastes back in place as
  // a cut-out with the mask it was cut by: its pixels round it kept, so its edge can be softened
  // or painted back at once ──
  const lastCopy = useRef<{
    /** What the clipboard holds, and where it stood. */
    w: number;
    h: number;
    x: number;
    y: number;
    name: string;
    /** The cut-out it pastes as: its pixels, a margin round the cut, and the mask it was cut by. */
    own: {
      x: number;
      y: number;
      w: number;
      h: number;
      pixels: Uint8Array;
      mask: Uint8Array | null;
    };
  } | null>(null);
  const copyNow = useCallback(() => {
    const p = picRef.current;
    const s = screen.current;
    const layer = p?.layers.find((l) => l.key === activeRef.current);
    if (!p || !s || !layer || layer.adjust) return;
    const src = layerPixels(layer);
    if (!src) return;
    const m =
      layer.mask === undefined || layer.maskOff
        ? null
        : isPlain(layer)
          ? s.readLayer(maskKey(layer.mask))
          : s.placed({ ...layer, key: maskKey(layer.mask) });
    const sel = selection.current;
    // An object's own border colours, found with the selection, go with it (no fringe of its ground).
    const own = cutColours.current;
    const pixels = new Uint8Array(src.pixels);
    if (own && own.layer === layer.key && own.selection === sel && isPlain(layer))
      for (let y = 0; y < own.h; y++)
        pixels.set(
          own.pixels.subarray(y * own.w * 4, (y + 1) * own.w * 4),
          ((own.y + y) * src.w + own.x) * 4,
        );
    // How much of each pixel is cut out: the selection (past the picture's end as at its end) and
    // the layer's own mask.
    const cut = sel || m ? new Uint8Array(src.w * src.h) : null;
    const out = new Uint8Array(pixels);
    let x0 = src.w,
      y0 = src.h,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const i = y * src.w + x;
        const px = Math.min(p.w - 1, Math.max(0, x + src.ox)),
          py = Math.min(p.h - 1, Math.max(0, y + src.oy));
        const k = Math.round(
          ((sel ? sel[py * p.w + px]! : 255) * (m ? m.pixels[i * 4]! : 255)) / 255,
        );
        if (cut) cut[i] = k;
        const a = Math.round((out[i * 4 + 3]! * k) / 255);
        out[i * 4 + 3] = a;
        if (a > 0) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    if (x1 < 0) return;
    const w = x1 - x0 + 1,
      h = y1 - y0 + 1;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const part = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      part.set(
        out.subarray(((y0 + y) * src.w + x0) * 4, ((y0 + y) * src.w + x1 + 1) * 4),
        y * w * 4,
      );
    c.getContext("2d")?.putImageData(new ImageData(part, w, h), 0, 0);
    // The cut-out's own box: the cut and a margin a soft edge can reach into, inside the layer.
    const ax = cut ? Math.max(0, x0 - CUT_MARGIN) : x0,
      ay = cut ? Math.max(0, y0 - CUT_MARGIN) : y0;
    const aw = (cut ? Math.min(src.w, x1 + 1 + CUT_MARGIN) : x1 + 1) - ax,
      ah = (cut ? Math.min(src.h, y1 + 1 + CUT_MARGIN) : y1 + 1) - ay;
    const ownPixels = new Uint8Array(aw * ah * 4);
    const ownMask = cut ? new Uint8Array(aw * ah) : null;
    for (let y = 0; y < ah; y++) {
      const row = (ay + y) * src.w + ax;
      ownPixels.set((cut ? pixels : out).subarray(row * 4, (row + aw) * 4), y * aw * 4);
      ownMask?.set(cut!.subarray(row, row + aw), y * aw);
    }
    // Asked inside the press, given the bytes when they are made (as Safari needs).
    const png = new Promise<Blob>((done, fail) =>
      c.toBlob((b) => (b ? done(b) : fail(new Error("no picture made"))), "image/png"),
    );
    lastCopy.current = {
      w,
      h,
      x: src.ox + x0,
      y: src.oy + y0,
      name: cutName(layer.name, cut !== null),
      own: { x: src.ox + ax, y: src.oy + ay, w: aw, h: ah, pixels: ownPixels, mask: ownMask },
    };
    void writeItemsToClipboard({ "image/png": png }, "picture").catch((error: unknown) => {
      lastCopy.current = null;
      setFailed(failureWords(error, "The clipboard did not take the picture"));
    });
  }, [layerPixels]);
  const pasteFile = useCallback(
    async (file: File) => {
      const p = picRef.current;
      const s = screen.current;
      if (!s) return;
      // Nothing open: the pasted picture is the picture.
      if (!p) {
        await open([file]);
        return;
      }
      const b = await createImageBitmap(file, {
        premultiplyAlpha: "none",
        colorSpaceConversion: "none",
      });
      const key = nextKey.current++;
      const c = lastCopy.current;
      const back = c !== null && c.w === b.width && c.h === b.height;
      const r = stage.current!.getBoundingClientRect();
      const v = view.current;
      let mask: number | undefined;
      if (back) {
        s.putLayer(key, c.own.w, c.own.h, c.own.pixels);
        if (c.own.mask) {
          mask = nextMask.current++;
          s.putMask(mask, c.own.w, c.own.h, c.own.mask);
          thumbOf([maskKey(mask)]);
        }
      } else s.putLayer(key, b.width, b.height, b);
      // Back where it was copied from; anything else in the middle of what is in view.
      const layer: Layer = {
        key,
        name: uniqueName(back ? c.name : "Pasted", p.layers),
        visible: true,
        opacity: 1,
        blend: "normal",
        x: back ? c.own.x : Math.round((r.width / 2 - v.x) / v.scale - b.width / 2),
        y: back ? c.own.y : Math.round((r.height / 2 - v.y) / v.scale - b.height / 2),
        w: back ? c.own.w : b.width,
        h: back ? c.own.h : b.height,
        ...(mask === undefined ? {} : { mask }),
      };
      settleLook();
      // Over the chosen layer and what works only on it; the selection it may have come from goes,
      // as one step back.
      let at = p.layers.findIndex((l) => l.key === activeRef.current);
      while (at >= 0 && clipBase(p.layers, at + 1)) at++;
      const before = p.layers;
      const after = [...before.slice(0, at + 1), layer, ...before.slice(at + 1)];
      show({ ...p, layers: after });
      const sel = selection.current;
      const steps: Array<Step> = [{ kind: "look", before, after }];
      if (sel) {
        selection.current = null;
        cutColours.current = null;
        setSelected(false);
        s.putSelection(null);
        steps.push({ kind: "selection", before: sel, after: null });
      }
      pushStep(steps.length === 1 ? steps[0]! : { kind: "together", steps });
      changed.current.add(key);
      thumbOf([key]);
      activeRef.current = key;
      setActive(key);
      if (toolRef.current === "move") choose(layer);
    },
    [choose, open, pushStep, settleLook, show, thumbOf],
  );
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea")) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      void pasteFile(file).catch((error: unknown) =>
        setFailed(failureWords(error, "The picture could not be pasted")),
      );
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [pasteFile]);
  // The move hand chosen: the box stands round the chosen layer (not the ground's).
  const toMove = useCallback(() => {
    settleLook();
    setTool("move");
    const p = picRef.current;
    const i = p?.layers.findIndex((l) => l.key === activeRef.current) ?? -1;
    if (p && i > 0) choose(p.layers[i]!);
  }, [choose, settleLook]);

  // A press with the move hand: on a handle it scales, beside a corner it turns, inside the box it
  // moves; elsewhere it takes the layer it lands on, or nothing.
  const placeDown = (e: React.PointerEvent) => {
    const p = picRef.current;
    if (!p) return;
    settleLook();
    const at = toPicture(e);
    const h = heldRef.current;
    const layer = h ? p.layers.find((l) => l.key === h.key) : undefined;
    const handle = (e.target as HTMLElement).closest<HTMLElement>("[data-place],[data-turn]");
    if (handle && layer && h) {
      const seen = seenPlace(layer, h.box);
      drag.current = handle.dataset.turn
        ? { kind: "turn", layer, box: h.box, seen, from: at }
        : {
            kind: "scale",
            layer,
            box: h.box,
            seen,
            from: at,
            handle: handle.dataset.place as ResizeHandle,
          };
      return;
    }
    const own = layer ? ownPoint(layer, at) : null;
    const inside =
      layer &&
      h &&
      own &&
      own.x >= h.box.x &&
      own.y >= h.box.y &&
      own.x <= h.box.x + h.box.w &&
      own.y <= h.box.y + h.box.h;
    const take = inside ? layer : layerAt(at);
    if (!take) {
      choose(null);
      return;
    }
    if (take.key !== h?.key) choose(take);
    const box = take.key === h?.key ? h.box : paintedBox(take);
    if (!box) return;
    drag.current = { kind: "move", layer: take, box, seen: seenPlace(take, box), from: at };
  };
  const placeMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || (d.kind !== "move" && d.kind !== "scale" && d.kind !== "turn")) return;
    const at = toPicture(e);
    const by = { x: at.x - d.from.x, y: at.y - d.from.y };
    const r = stage.current!.getBoundingClientRect();
    const note = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (d.kind === "move") {
      placeLayer(
        d.layer.key,
        placeTo(d.layer, d.box, { ...d.seen, cx: d.seen.cx + by.x, cy: d.seen.cy + by.y }, true),
      );
    } else if (d.kind === "scale") {
      // The shape is kept (a picture's), ⇧ frees it, ⌥ scales round the middle.
      const keep = !e.shiftKey;
      const start = {
        x: d.seen.cx - d.seen.w / 2,
        y: d.seen.cy - d.seen.h / 2,
        width: d.seen.w,
        height: d.seen.h,
      };
      const b = turnedResize(start, d.seen.turn, d.handle, by, keep, e.altKey);
      // Pulled past the opposite edge, that way it turns over: it is drawn mirrored.
      const t = (d.seen.turn * Math.PI) / 180;
      const cos = Math.cos(t),
        sin = Math.sin(t);
      const along = { x: by.x * cos + by.y * sin, y: -by.x * sin + by.y * cos };
      const twice = e.altKey ? 2 : 1;
      const dw = (d.handle.includes("e") ? along.x : d.handle.includes("w") ? -along.x : 0) * twice;
      const dh = (d.handle.includes("s") ? along.y : d.handle.includes("n") ? -along.y : 0) * twice;
      const flip = { x: d.seen.w + dw < 0, y: d.seen.h + dh < 0 };
      let seen = { cx: b.x + b.width / 2, cy: b.y + b.height / 2, w: b.width, h: b.height };
      let to = placeTo(d.layer, d.box, { ...seen, turn: d.seen.turn }, keep, flip);
      // Near its own size it catches at 100 %, round the point that stands still while it is pulled
      // (the opposite handle's, or the middle with ⌥).
      const k = Math.abs(to.sx);
      if (keep && Math.abs(k - 1) < CATCH && k > 0) {
        const [fx, fy] = HANDLE_AT[d.handle];
        const ox = ((e.altKey ? 0.5 : 1 - fx) - 0.5) * d.seen.w,
          oy = ((e.altKey ? 0.5 : 1 - fy) - 0.5) * d.seen.h;
        const still = { x: d.seen.cx + ox * cos - oy * sin, y: d.seen.cy + ox * sin + oy * cos };
        const f = 1 / k;
        seen = {
          cx: still.x + (seen.cx - still.x) * f,
          cy: still.y + (seen.cy - still.y) * f,
          w: seen.w * f,
          h: seen.h * f,
        };
        to = placeTo(d.layer, d.box, { ...seen, turn: d.seen.turn }, keep, flip);
      }
      placeLayer(d.layer.key, to);
      setPlaceNote({
        ...note,
        text: `${Math.round(seen.w)} × ${Math.round(seen.h)} · ${scaleWords(to)}`,
      });
    } else {
      const turn = turnAngle({ x: d.seen.cx, y: d.seen.cy }, d.from, at, d.seen.turn, e.shiftKey);
      placeLayer(d.layer.key, placeTo(d.layer, d.box, { ...d.seen, turn }, true));
      setPlaceNote({ ...note, text: `${turn}°` });
    }
    want();
  };

  // The grey picker's press: what the layer of light works on there (a few pixels, averaged) made
  // a grey by its channels' own curves. The card stays open.
  const pickGrey = (at: { x: number; y: number }) => {
    const p = picRef.current;
    const layer = p?.layers.find((l) => l.key === picking);
    if (!p || !under || under.key !== picking || layer?.adjust?.kind !== "curves") return;
    const { w, h, pixels, weight } = under.small;
    const cx = Math.floor((at.x * w) / p.w),
      cy = Math.floor((at.y * h) / p.h);
    let r = 0,
      g = 0,
      b = 0,
      n = 0;
    for (let y = cy - 1; y <= cy + 1; y++)
      for (let x = cx - 1; x <= cx + 1; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const i = y * w + x;
        const k = pixels[i * 4 + 3]! * (weight ? weight[i]! : 255);
        r += pixels[i * 4]! * k;
        g += pixels[i * 4 + 1]! * k;
        b += pixels[i * 4 + 2]! * k;
        n += k;
      }
    // Nothing it works on there: the press picks nothing.
    if (n === 0) return;
    setAdjust(layer.key, greyCurves(layer.adjust, [r / n / 255, g / n / 255, b / n / 255]), true);
    setPicking(null);
  };

  const onDown = (e: React.PointerEvent) => {
    const p = picRef.current;
    const s = screen.current;
    if (!p || !s || e.button !== 0) return;
    if (picking !== null) {
      pickGrey(toPicture(e));
      return;
    }
    // A press that closes an open card only closes it: one press, one outcome. A hand's standing
    // card stays while the hand works.
    if (
      document.querySelector(
        '[data-slot="popover-popup"]:not([data-stands]),[data-slot="menu-popup"],[data-slot="select-popup"]',
      )
    )
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    settleLook();
    if (tool === "move" && !spaceHeld.current) {
      placeDown(e);
      return;
    }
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
    const layer = stoodOf(activeRef.current);
    if (!layer || !layer.visible || selecting) return;
    if (tool === "wand") {
      void makeSelection("wand", opOf(e), () => {
        const read = layerPixels(layer);
        return read
          ? {
              kind: "wand",
              pixels: read.pixels,
              layer: { w: read.w, h: read.h },
              ox: read.ox,
              oy: read.oy,
              size: { w: p.w, h: p.h },
              x: at.x - read.ox,
              y: at.y - read.oy,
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
      // The reach as the layer's own pixels count it, for a layer drawn larger, smaller or turned.
      if (own.offset && !isPlain(layer)) {
        const m = ownMove(layer, { x: own.offset.dx, y: own.offset.dy });
        offsetOwn.current = { dx: Math.round(m.x), dy: Math.round(m.y) };
      } else offsetOwn.current = own.offset;
    }
    const offset = {
      current: tool === "clone" || tool === "heal" ? offsetOwn.current : null,
    };
    // A tip's size is seen on the picture: in the layer's own pixels it is that over its scale.
    const k = 1 / ownScale(layer);
    const b = brushRef.current;
    const r = retouchRef.current;
    const pen = e.pointerType === "pen";
    const brushNow: Brush =
      tool === "clone"
        ? {
            size: r.cloneSize * k,
            hardness: 1 - r.cloneSoftness,
            flow: 1,
            opacity: 1,
            color: [0, 0, 0],
            pen,
            from: offset.current ?? { dx: 0, dy: 0 },
          }
        : tool === "tone"
          ? {
              size: toneRef.current.size * k,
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
                size: r.healSize * k,
                hardness: 0.75,
                flow: 1,
                opacity: 0.45,
                color: [0.45, 0.45, 0.5],
                pen,
                marks: true,
              }
            : {
                size: b.size * k,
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
    want();
  };

  const onMove = (e: React.PointerEvent) => {
    const r = stage.current!.getBoundingClientRect();
    pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    const d = drag.current;
    if (tool === "pick" && !d && !selecting)
      hoverAt({ ...toPicture(e), shiftKey: e.shiftKey, altKey: e.altKey });
    if (tool === "move" && !d) hoverMove(toPicture(e));
    placeMove(e);
    if (d?.kind === "lasso") {
      for (const ev of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent])
        d.points.push(toPicture(ev));
    } else if (d?.kind === "pan") {
      placeView({ ...view.current, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y });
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
      want();
    }
    drawOver();
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === "move" || d?.kind === "scale" || d?.kind === "turn") {
      // Let go: one step back, however long the hand held it.
      changeLook((ls) => ls, true);
      setPlaceNote(null);
      return;
    }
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
      const from = offsetOwn.current;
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
            const q = picturePoint(d.layer, { x: x + taken.x + 0.5, y: y + taken.y + 0.5 });
            const px = Math.floor(q.x),
              py = Math.floor(q.y);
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
      const d = drag.current;
      if (e.key === "Escape") {
        // Esc lets go of what is in hand, one thing a press: a layer pulled goes back as it was, a
        // card closes (its own), a layer held is let go, the grey picker stops, a selection goes.
        // With nothing in hand, in a design, it leaves as Done does.
        if (d?.kind === "move" || d?.kind === "scale" || d?.kind === "turn") {
          const p = picRef.current;
          const before = lookFrom.current;
          drag.current = null;
          lookFrom.current = null;
          if (p && before) show({ ...p, layers: before });
          setPlaceNote(null);
        } else if (cardAtKey.current) {
          // The card's own Esc.
        } else if (heldRef.current) {
          settleLook();
          choose(null);
        } else if (pickingRef.current !== null) setPicking(null);
        else if (selection.current && picRef.current) {
          const p = picRef.current;
          void makeSelection("selection", "replace", () => ({
            kind: "lasso",
            points: [],
            size: { w: p.w, h: p.h },
          }));
        } else if (photo && !d) void done();
        return;
      }
      const arrow = (
        { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const
      )[e.key as "ArrowLeft"];
      const nudged = heldRef.current;
      if (arrow && !mod && toolRef.current === "move" && nudged) {
        // A pixel a press, ten with ⇧; a run of presses is one step back.
        e.preventDefault();
        const n = e.shiftKey ? 10 : 1;
        changeLook(
          (ls) =>
            ls.map((l) =>
              l.key === nudged.key ? { ...l, x: l.x + arrow[0] * n, y: l.y + arrow[1] * n } : l,
            ),
          false,
        );
        return;
      }
      settleLook();
      // ⌫ deletes the layer in hand, or the one chosen in the layers card while it is open.
      if ((e.key === "Backspace" || e.key === "Delete") && !mod) {
        const gone = layersOpen.current
          ? activeRef.current
          : toolRef.current === "move"
            ? heldRef.current?.key
            : undefined;
        if (gone !== undefined && picRef.current) {
          e.preventDefault();
          deleteLayer(gone);
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "c" && picRef.current) {
        e.preventDefault();
        copyNow();
        return;
      }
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
      else if (!mod && e.key === "v") toMove();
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
    // Whether a card or menu stood open as the key came (before it closes itself on Esc).
    const before = () => {
      cardAtKey.current =
        document.querySelector(
          '[data-slot="popover-popup"],[data-slot="menu-popup"],[data-slot="select-popup"]',
        ) !== null;
    };
    window.addEventListener("keydown", before, { capture: true });
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", before, { capture: true });
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [
    changeLook,
    choose,
    copyNow,
    deleteLayer,
    done,
    fitView,
    makeSelection,
    photo,
    setPicking,
    settleLook,
    show,
    toMove,
    tool,
    travel,
    zoomTo,
  ]);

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
  const stood = pic ? standing(pic.layers) : [];
  const editingLayer = editing === null ? undefined : pic?.layers.find((l) => l.key === editing);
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
        data-picture=""
        ref={stage}
        style={{
          cursor: !pic
            ? "default"
            : picking !== null
              ? "crosshair"
              : tool === "hand"
                ? "grab"
                : tool === "move"
                  ? "default"
                  : tool === "wand" || tool === "lasso" || tool === "pick"
                    ? "crosshair"
                    : "none",
        }}
      >
        <canvas className="absolute inset-0 size-full" ref={gl} />
        <canvas className="pointer-events-none absolute inset-0 size-full" ref={over} />
        <div className="pointer-events-none absolute inset-0" ref={marks}>
          {hoverBox && pic && tool === "move"
            ? (() => {
                const l = pic.layers.find((x) => x.key === hoverBox.key);
                return l ? (
                  <PlaceBox name={hoverBox.name} seen={seenPlace(l, hoverBox.box)} />
                ) : null;
              })()
            : null}
          {held && pic && tool === "move"
            ? (() => {
                const l = pic.layers.find((x) => x.key === held.key);
                return l ? <PlaceBox handles seen={seenPlace(l, held.box)} /> : null;
              })()
            : null}
          {placeNote ? (
            <div className="absolute" style={{ left: placeNote.x, top: placeNote.y }}>
              <span className="block translate-x-3.5 translate-y-4.5 rounded-mark bg-info px-1.5 py-px text-2xs font-medium whitespace-nowrap text-stage-foreground tabular-nums">
                {placeNote.text}
              </span>
            </div>
          ) : null}
        </div>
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
            current={tool}
            icon={<MoveIcon />}
            name="Move a layer"
            onTool={toMove}
            tool="move"
          />
          <ToolPress
            card={wandCard}
            current={tool}
            stands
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
            onOpenChange={(open, details) => {
              // While the grey picker waits, a press on the picture picks and the card stays.
              if (!open && keepCard.current && details.reason === "outside-press") return;
              // Closed and opened again, the card stands as it was left.
              if (open) setNotesSeen(true);
              layersOpen.current = open;
              setLayersCard(open);
              if (!open) setPicking(null);
            }}
            open={layersCard}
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
              <div className="flex w-80 flex-col gap-2 overflow-hidden" ref={easedCard}>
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
                      maskThumb={layer.mask === undefined ? undefined : thumbs[maskKey(layer.mask)]}
                      onMask={layer.key === active && onMask}
                      onPickMask={() => {
                        setActive(layer.key);
                        setOnMask(true);
                        setTool("brush");
                      }}
                      onSoften={(radius) => void softenMask(layer, radius)}
                      thumb={thumbs[layer.key]}
                      bottom={moveBy(pic!.layers, layer.key, -1) === pic!.layers}
                      clipped={stood[pic!.layers.length - 1 - i]?.clip === true}
                      key={layer.key}
                      layer={layer}
                      mayClip={mayClip(pic!.layers, pic!.layers.length - 1 - i)}
                      onClip={(on) => setClip(layer.key, on)}
                      onDelete={pic!.layers.length > 1 ? () => deleteLayer(layer.key) : null}
                      onLook={(change, done) => {
                        changeLook(
                          (ls) => ls.map((l) => (l.key === layer.key ? { ...l, ...change } : l)),
                          done,
                        );
                        if ("maskOff" in change || "mask" in change) thumbOf([layer.key]);
                      }}
                      onMove={(by) => changeLook((ls) => moveBy(ls, layer.key, by), true)}
                      onPick={() => {
                        setActive(layer.key);
                        setOnMask(false);
                        if (tool === "move") choose(layer);
                      }}
                      top={moveBy(pic!.layers, layer.key, 1) === pic!.layers}
                    />
                  ))}
                </div>
                {/* The chosen layer of light's own settings, under the list: another layer is
                        chosen from the list as it stands. */}
                {editingLayer?.adjust ? (
                  <>
                    <Separator />
                    {editingLayer.adjust.kind === "curves" ? (
                      <CurveEditor
                        curves={editingLayer.adjust}
                        key={editingLayer.key}
                        histogram={under?.key === editingLayer.key ? under.histogram : null}
                        onCurves={(curves, done) => setAdjust(editingLayer.key, curves, done)}
                        onPick={(on) => setPicking(on ? editingLayer.key : null)}
                        picking={picking === editingLayer.key}
                      />
                    ) : editingLayer.adjust.kind === "hue" ? (
                      <HueEditor
                        hue={editingLayer.adjust}
                        key={editingLayer.key}
                        onHue={(hue, done) => setAdjust(editingLayer.key, hue, done)}
                      />
                    ) : (
                      <LevelsEditor
                        key={editingLayer.key}
                        histogram={under?.key === editingLayer.key ? under.histogram : null}
                        levels={editingLayer.adjust}
                        onLevels={(levels, done) => setAdjust(editingLayer.key, levels, done)}
                      />
                    )}
                  </>
                ) : null}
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
                      <MenuItem onClick={() => addAdjustment(PLAIN_HUE)}>
                        Hue and saturation
                      </MenuItem>
                    </MenuPopup>
                  </Menu>
                  <Button onClick={() => void savePhotoshop()} size="sm" variant="secondary">
                    <SpinnerOver waitsFor={writing ? "Writing the file" : undefined}>
                      <DownloadIcon />
                      Download as PSD
                    </SpinnerOver>
                  </Button>
                </div>
              </div>
            </PopoverPopup>
          </Popover>
          {photo ? (
            <>
              <Separator className="mx-1 h-4" orientation="vertical" />
              <Button disabled={!pic || doneBusy} onClick={() => void done()} size="sm">
                <SpinnerOver waitsFor={doneBusy ? "Putting the photo in" : undefined}>
                  Done
                </SpinnerOver>
              </Button>
            </>
          ) : null}
        </Toolbar>
      </div>
      {photoLine ? (
        <div className="pointer-events-none absolute inset-x-4 top-16 flex justify-end">
          <Toolbar
            aria-label="The photo in the design"
            className="pointer-events-auto"
            size="stage"
          >
            <Text variant={photoLine.kind === "failed" ? "error" : "note"}>
              {photoLine.kind === "flat-only"
                ? "This design holds the photo's flat picture only: its layers stayed where it came from"
                : photoLine.kind === "failed"
                  ? photoLine.words
                  : "The page's picture was changed meanwhile; yours is in the design beside it"}
            </Text>
            {photoLine.kind === "changed" ? (
              <>
                <Button
                  onClick={() => {
                    photo?.point(photoLine.flat, true);
                    photo?.leave();
                  }}
                  size="xs"
                  variant="secondary"
                >
                  Put mine
                </Button>
                <Button onClick={() => photo?.leave()} size="xs" variant="ghost">
                  Leave theirs
                </Button>
              </>
            ) : null}
          </Toolbar>
        </div>
      ) : null}
    </div>
  );
}
