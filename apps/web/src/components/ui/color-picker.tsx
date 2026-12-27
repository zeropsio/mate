"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

import { cn } from "~/lib/utils";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import {
  COLOR_FORMATS,
  formatColor,
  hsvaToRgb,
  parseColor,
  typedColor,
  rgbToHsva,
  type ColorFormat,
  type Hsva,
} from "./color.logic";
import { TOUCH_FIELD_TEXT } from "./field-styles";

/** The squares under a colour that is partly see-through. */
const CHECKS: CSSProperties = {
  backgroundImage:
    "repeating-conic-gradient(var(--color-muted-foreground) 0 25%, transparent 0 50%)",
  backgroundSize: "8px 8px",
};

/**
 * A colour drawn as a small square on its see-through checks, with a hairline so white shows on
 * white. `sm` sits inside a field (14 px), `md` is a swatch to pick (20 px).
 */
export function ColorSwatch({
  value,
  size = "sm",
}: {
  /** Any CSS colour, a variable's `var(--…)` included. */
  readonly value: string;
  readonly size?: "sm" | "md";
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-block shrink-0 overflow-hidden rounded-mark",
        size === "sm" ? "size-3.5" : "size-5",
      )}
      data-slot="color-swatch"
    >
      <span className="absolute inset-0 opacity-25" style={CHECKS} />
      <span className="absolute inset-0" style={{ background: value }} />
      {/* Over the colour, so white shows on white. */}
      <span className="absolute inset-0 rounded-mark inset-ring inset-ring-foreground/48" />
    </span>
  );
}

export interface ColorSwatchGroup {
  /** "Variables", "In this design". */
  readonly label: string;
  readonly colors: ReadonlyArray<{
    /** What a pick sets: `#2563eb`, or `var(--color-brand)` for a variable. */
    readonly value: string;
    /** What it draws as, when `value` cannot (a variable outside the page that defines it). */
    readonly drawn?: string;
    /** A variable's name, said by its tooltip. */
    readonly name?: string;
  }>;
}

export interface ColorPickerProps {
  /** Any CSS colour, or a swatch's variable. One the picker cannot read starts it on black. */
  readonly value: string;
  /** Each value while a thumb is dragged, in the format shown. */
  readonly onValueChange?: (value: string) => void;
  /**
   * Escape while a thumb is held: what it showed is taken back, nothing set. Absent: the value it
   * began at is shown again through `onValueChange`.
   */
  readonly onValueBack?: () => void;
  /** The value set: a thumb let go, a field's Enter, a swatch picked. */
  readonly onValueCommit: (value: string) => void;
  /** Colours to pick from in one press, in groups: a design's variables first. */
  readonly swatches?: ReadonlyArray<ColorSwatchGroup>;
}

const FORMAT_LABEL: Readonly<Record<ColorFormat, string>> = {
  hex: "Hex",
  rgb: "RGB",
  hsl: "HSL",
  oklch: "OKLCH",
};

const BLACK: Hsva = { h: 0, s: 0, v: 0, a: 1 };

const readHsva = (value: string): Hsva | null => {
  const parsed = parseColor(value);
  return parsed === null ? null : rgbToHsva(parsed);
};

/** The format the person last picked, for every picker opened after; hex until they pick. */
let chosenFormat: ColorFormat = "hex";

/** Where a pointer stands on an element, 0–1 on each axis. */
function fractionAt(event: PointerEvent<HTMLElement>): { x: number; y: number } {
  const box = event.currentTarget.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
    y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)),
  };
}

/**
 * A colour picked by eye or typed: a saturation and brightness area, a hue strip and an alpha
 * strip, the value in hex, RGB, HSL or OKLCH with its alpha, and swatch groups under it. The hue
 * stays where it was when the colour goes grey. Arrows move a focused thumb (⇧ by ten).
 */
export function ColorPicker({
  value,
  onValueChange,
  onValueCommit,
  onValueBack,
  swatches,
}: ColorPickerProps) {
  // Hex until the person picks another format, and that one from then on: never the format the
  // page computed (`oklch(…)` for most of Tailwind's colours).
  const [format, setFormat] = useState<ColorFormat>(() => chosenFormat);
  // `seen` is the value last passed in, `said` the one the picker last gave out. A value from
  // outside (another element picked, an undo) moves the thumbs; the picker's own, passed back,
  // leaves them, so the hue stays where the person put it while the colour is grey.
  // A variable's value is read as a swatch draws it: the picker stands outside its page.
  const readOf = (color: string) =>
    readHsva(
      swatches?.flatMap((group) => group.colors).find((swatch) => swatch.value === color)?.drawn ??
        color,
    );
  const [held, setHeld] = useState(() => ({
    seen: value,
    said: value,
    hsva: readOf(value) ?? BLACK,
  }));
  if (value !== held.seen) {
    setHeld({
      seen: value,
      said: held.said,
      hsva: value === held.said ? held.hsva : (readOf(value) ?? held.hsva),
    });
  }
  const { hsva } = held;

  const text = formatColor(hsvaToRgb(hsva), format);
  const [typed, setTyped] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  // What was typed could not be read as a colour: it stands, ringed, until it is put right.
  const [unread, setUnread] = useState(false);

  const say = (next: Hsva, written: string) =>
    setHeld((before) => ({ seen: before.seen, said: written, hsva: next }));
  const show = (next: Hsva, final: boolean) => {
    const written = formatColor(hsvaToRgb(next), format);
    say(next, written);
    if (final) onValueCommit(written);
    else onValueChange?.(written);
  };

  /**
   * What was typed becomes the colour; false while it cannot be read as one, which stays as
   * typed, said so, to be put right.
   */
  const keepTyped = () => {
    if (typed === null) return true;
    const parsed = parseColor(typedColor(typed));
    if (parsed === null) {
      setUnread(true);
      return false;
    }
    setTyped(null);
    setUnread(false);
    show(rgbToHsva(parsed), true);
    return true;
  };

  // Escape while a thumb is held gives the colour back: nothing is set, no step is made.
  const holding = useRef<{ readonly back: () => void } | null>(null);
  useEffect(() => () => holding.current?.back(), []);
  const dragged = (place: (at: { x: number; y: number }) => Hsva) => ({
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const target = event.currentTarget;
      const pointer = event.pointerId;
      target.setPointerCapture(pointer);
      target.focus();
      const began = { hsva, said: held.said };
      const onKey = (key: globalThis.KeyboardEvent) => {
        if (key.key !== "Escape") return;
        key.preventDefault();
        key.stopPropagation();
        holding.current?.back();
        setHeld((before) => ({ seen: before.seen, said: began.said, hsva: began.hsva }));
        if (onValueBack) onValueBack();
        else onValueChange?.(began.said);
        if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
      };
      window.addEventListener("keydown", onKey, true);
      holding.current = {
        back: () => {
          window.removeEventListener("keydown", onKey, true);
          holding.current = null;
        },
      };
      show(place(fractionAt(event)), false);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      show(place(fractionAt(event)), false);
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      // Given back by Escape: the release sets nothing.
      if (holding.current === null) return;
      holding.current.back();
      show(place(fractionAt(event)), true);
    },
  });

  const keyed =
    (move: (dx: number, dy: number) => Hsva) => (event: KeyboardEvent<HTMLDivElement>) => {
      const by = event.shiftKey ? 10 : 1;
      const step = {
        ArrowLeft: [-by, 0],
        ArrowRight: [by, 0],
        ArrowUp: [0, by],
        ArrowDown: [0, -by],
      }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      show(move(step[0] ?? 0, step[1] ?? 0), true);
    };

  const hueColor = formatColor(hsvaToRgb({ h: hsva.h, s: 1, v: 1, a: 1 }), "hex");
  const solid = formatColor(hsvaToRgb({ ...hsva, a: 1 }), "hex");
  const clampUnit = (n: number) => Math.min(1, Math.max(0, n));

  return (
    <div
      className="flex w-60 flex-col gap-3 pointer-coarse:gap-5"
      data-slot="color-picker"
      // A colour typed with the keys on the area or a strip (as the picker opens) goes into the
      // value: the first letter of a hex starts it there.
      onKeyDown={(event) => {
        const target = event.target as HTMLElement;
        if (
          target === field.current ||
          target.closest("input, textarea, select, button, [role=combobox]") !== null ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          !/^[\da-f#]$/iu.test(event.key)
        )
          return;
        event.preventDefault();
        field.current?.focus();
        setTyped(event.key);
        setUnread(false);
      }}
    >
      <div
        aria-label="Saturation and brightness"
        aria-valuetext={text}
        className="relative h-40 cursor-crosshair touch-none rounded-control outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onKeyDown={keyed((dx, dy) => ({
          ...hsva,
          s: clampUnit(hsva.s + dx / 100),
          v: clampUnit(hsva.v + dy / 100),
        }))}
        role="slider"
        aria-valuenow={Math.round(hsva.s * 100)}
        style={{
          backgroundColor: hueColor,
          backgroundImage:
            "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
        }}
        tabIndex={0}
        {...dragged(({ x, y }) => ({ ...hsva, s: x, v: 1 - y }))}
      >
        <span
          className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-md ring-2 ring-slide-handle"
          style={{ left: `${hsva.s * 100}%`, top: `${(1 - hsva.v) * 100}%`, background: solid }}
        />
      </div>
      <Strip
        label="Hue"
        onKeyDown={keyed((dx, dy) => ({ ...hsva, h: (hsva.h + dx + dy + 360) % 360 }))}
        position={hsva.h / 360}
        thumb={hueColor}
        track="linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)"
        valueNow={Math.round(hsva.h)}
        {...dragged(({ x }) => ({ ...hsva, h: Math.min(359.9, x * 360) }))}
      />
      <Strip
        checks
        label="Opacity"
        onKeyDown={keyed((dx, dy) => ({ ...hsva, a: clampUnit(hsva.a + (dx + dy) / 100) }))}
        position={hsva.a}
        thumb={formatColor(hsvaToRgb(hsva), "rgb")}
        track={`linear-gradient(to right, transparent, ${solid})`}
        valueNow={Math.round(hsva.a * 100)}
        {...dragged(({ x }) => ({ ...hsva, a: Math.round(x * 100) / 100 }))}
      />
      <div className="flex items-center gap-1.5">
        <Select
          onValueChange={(next) => {
            if (next === null) return;
            setFormat(next);
            chosenFormat = next;
            const written = formatColor(hsvaToRgb(hsva), next);
            say(hsva, written);
            onValueCommit(written);
          }}
          value={format}
        >
          <SelectTrigger aria-label="Format" className="w-20 shrink-0" size="field" variant="flat">
            <SelectValue>{(picked: ColorFormat) => FORMAT_LABEL[picked]}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {COLOR_FORMATS.map((each) => (
              <SelectItem key={each} value={each}>
                {FORMAT_LABEL[each]}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <span className="flex h-7 min-w-0 flex-1 items-center rounded-control bg-dense-field pointer-coarse:h-11 text-caption focus-within:inset-ring focus-within:inset-ring-ring hover:inset-ring hover:inset-ring-border has-aria-invalid:inset-ring has-aria-invalid:inset-ring-destructive/64">
          <input
            aria-invalid={unread || undefined}
            aria-label="Colour"
            ref={field}
            className={cn(
              "h-full w-full min-w-0 bg-transparent px-2 font-mono text-2xs outline-none",
              TOUCH_FIELD_TEXT,
            )}
            onBlur={() => keepTyped()}
            onChange={(event) => {
              setTyped(event.target.value);
              setUnread(false);
            }}
            // One press chooses the whole value, to be typed over.
            onFocus={(event) => event.currentTarget.select()}
            onKeyDown={(event) => {
              // Enter keeps the colour and the keys stay here: the next Escape closes the picker,
              // never a field it left them to (1.1).
              if (event.key === "Enter") {
                if (keepTyped()) event.currentTarget.select();
              }
              // Escape drops what was typed; with nothing typed it closes the picker.
              if (event.key === "Escape" && typed !== null) {
                event.stopPropagation();
                setTyped(null);
                setUnread(false);
              }
            }}
            spellCheck={false}
            value={typed ?? text}
          />
        </span>
      </div>
      {swatches
        ?.filter((group) => group.colors.length > 0)
        .map((group) => (
          <div className="flex flex-col gap-1.5" key={group.label}>
            <Text variant="label">{group.label}</Text>
            {group.colors.every((swatch) => swatch.name !== undefined) ? (
              // Named colours (variables) stand as rows with their names: two alike greens are
              // told apart by what they are called, under a finger as under a pointer.
              <div className="-mx-1 flex max-h-48 flex-col overflow-y-auto">
                {group.colors.map((swatch) => (
                  <button
                    className="flex h-7 shrink-0 cursor-pointer items-center gap-2 rounded-mark px-1 text-start text-caption outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
                    key={swatch.value}
                    onClick={() => {
                      say(readHsva(swatch.drawn ?? swatch.value) ?? hsva, swatch.value);
                      onValueCommit(swatch.value);
                    }}
                    type="button"
                  >
                    <ColorSwatch value={swatch.drawn ?? swatch.value} />
                    <span className="min-w-0 truncate">{swatch.name}</span>
                  </button>
                ))}
              </div>
            ) : (
              // Under a finger each swatch is a whole target, its colour drawn as small within it.
              <div className="flex flex-wrap gap-1.5 pointer-coarse:-m-3 pointer-coarse:gap-0">
                {group.colors.map((swatch) => (
                  <Tooltip key={swatch.value}>
                    <TooltipTrigger
                      render={
                        <button
                          aria-label={swatch.name ?? swatch.value}
                          className="flex cursor-pointer rounded-mark outline-none transition-transform duration-150 ease-out-strong hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:p-3 pointer-coarse:hover:scale-100"
                          onClick={() => {
                            say(readHsva(swatch.drawn ?? swatch.value) ?? hsva, swatch.value);
                            onValueCommit(swatch.value);
                          }}
                          type="button"
                        />
                      }
                    >
                      <ColorSwatch size="md" value={swatch.drawn ?? swatch.value} />
                    </TooltipTrigger>
                    <TooltipPopup>{swatch.value}</TooltipPopup>
                  </Tooltip>
                ))}
              </div>
            )}
          </div>
        ))}
    </div>
  );
}

/** A strip a thumb slides along: the hue, the opacity. */
function Strip({
  label,
  track,
  thumb,
  position,
  valueNow,
  checks = false,
  ...handlers
}: {
  readonly label: string;
  readonly track: string;
  readonly thumb: string;
  readonly position: number;
  readonly valueNow: number;
  readonly checks?: boolean;
  readonly onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      aria-label={label}
      aria-valuenow={valueNow}
      className="relative h-3 cursor-pointer touch-none rounded-full outline-none inset-ring inset-ring-foreground/12 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-6 pointer-coarse:before:absolute pointer-coarse:before:-inset-y-2.5 pointer-coarse:before:inset-x-0"
      role="slider"
      tabIndex={0}
      {...handlers}
    >
      {checks ? <span className="absolute inset-0 rounded-full opacity-25" style={CHECKS} /> : null}
      <span className="absolute inset-0 rounded-full" style={{ background: track }} />
      <span
        className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-md ring-2 ring-slide-handle pointer-coarse:size-6"
        style={{ left: `${position * 100}%`, background: thumb }}
      />
    </div>
  );
}
