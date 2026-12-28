/**
 * The controls of code that draws: a shader's or a script's inputs as rows, and the shader gallery
 * with a live preview of each, drawn by the same painter a page uses.
 */
import { themedValue } from "@t3tools/shared/design/tokens";
import type { DesignToken } from "@t3tools/shared/design/model";
import { inputAttribute, type CodeInput } from "@t3tools/shared/design/shaders/code";
import {
  SHADER_FEELS,
  SHADER_GALLERY,
  type GalleryShader,
} from "@t3tools/shared/design/shaders/gallery";
import { makeShaderPainter, type PainterValue } from "@t3tools/shared/design/shaders/painter";
import { SHADER_PRELUDE } from "@t3tools/shared/design/shaders/prelude";
import { readCodeHead } from "@t3tools/shared/design/shaders/code";
import { use, useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { SelectButton } from "~/components/ui/select";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { parseColor } from "~/components/ui/color.logic";
import { Input } from "~/components/ui/input";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { ScrubField } from "~/components/ui/scrub-field";
import { Text } from "~/components/ui/text";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import type { InspectedElement } from "../inspector/inspector.logic";
import { sharedOf, tokenLabel } from "../inspector/inspector.logic";
import {
  ChoiceSelect,
  InspectorDrawnIn,
  InspectorRow,
  variableSwatches,
} from "../inspector/InspectorParts";

/** An input's value on the selection, as written; null when the selected elements differ. */
export const inputValueOf = (elements: ReadonlyArray<InspectedElement>, input: CodeInput) =>
  sharedOf(
    elements,
    (element) => element.node.attributes.get(inputAttribute(input.name)) ?? input.fallback,
  );

/** A colour as the design draws it: a variable's value from the theme, else the colour itself. */
export function drawnColor(
  value: string,
  tokens: ReadonlyArray<DesignToken>,
  drawnIn: Readonly<Record<string, string | null>>,
): string {
  let text = value.trim();
  for (let depth = 0; depth < 4; depth += 1) {
    const match = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/su.exec(text);
    if (match === null) break;
    const token = tokens.find((each) => each.name === match[1]);
    text = ((token && themedValue(token, drawnIn)) ?? match[2] ?? "transparent").trim();
  }
  return text;
}

const label = (input: CodeInput) =>
  input.label ??
  input.name.replaceAll(/([A-Z])/gu, " $1").replace(/^./u, (first) => first.toUpperCase());

/** One row per input of a shader or a script; a change writes the element's own attribute. */
export function CodeInputs({
  inputs,
  elements,
  tokens,
  usedColors,
  mayEdit,
  onSet,
  onPreview,
}: {
  readonly inputs: ReadonlyArray<CodeInput>;
  readonly elements: ReadonlyArray<InspectedElement>;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly usedColors: ReadonlyArray<string>;
  readonly mayEdit: boolean;
  /** null puts the input back to the file's default. */
  readonly onSet: (input: CodeInput, value: string | null) => void;
  /** A value while it is scrubbed, shown and never written; null ends it. */
  readonly onPreview: (input: CodeInput, value: string | null) => void;
}) {
  return (
    <>
      {inputs.map((input) => {
        const value = inputValueOf(elements, input);
        const set = (next: string) => onSet(input, next === input.fallback ? null : next);
        return (
          <InspectorRow key={input.name} label={label(input)}>
            {input.kind === "number" ? (
              <ScrubField
                disabled={!mayEdit}
                label={null}
                name={label(input)}
                onCommit={(next) => set(String(Number.parseFloat(next)))}
                onPreview={(next) =>
                  onPreview(input, next === null ? null : String(Number.parseFloat(next)))
                }
                value={value}
                {...(input.range === null
                  ? {}
                  : {
                      min: input.range[0],
                      max: input.range[1],
                      step: input.range[1] - input.range[0] <= 4 ? 0.05 : 1,
                    })}
              />
            ) : input.kind === "color" ? (
              <CodeColor
                disabled={!mayEdit}
                name={label(input)}
                onPreview={(next) => onPreview(input, next)}
                onSet={set}
                tokens={tokens}
                usedColors={usedColors}
                value={value}
              />
            ) : input.kind === "choice" ? (
              <ChoiceSelect
                choices={input.choices.map((choice) => ({ value: choice, label: choice }))}
                disabled={!mayEdit}
                name={label(input)}
                onChoose={set}
                value={value}
              />
            ) : (
              <CodeText
                disabled={!mayEdit}
                key={value ?? ""}
                name={label(input)}
                onSet={set}
                value={value}
              />
            )}
          </InspectorRow>
        );
      })}
    </>
  );
}

function CodeText({
  value,
  name,
  disabled,
  onSet,
}: {
  readonly value: string | null;
  readonly name: string;
  readonly disabled: boolean;
  readonly onSet: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== value) onSet(draft);
    setDraft(null);
  };
  return (
    <Input
      aria-label={name}
      disabled={disabled}
      onBlur={commit}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape") {
          event.stopPropagation();
          setDraft(null);
        }
      }}
      placeholder={value === null ? "Mixed" : undefined}
      size="field"
      spellCheck={false}
      value={draft ?? value ?? ""}
    />
  );
}

/** A colour input: its swatch opens the picker; a variable shows by its name. */
function CodeColor({
  value,
  name,
  tokens,
  usedColors,
  disabled,
  onSet,
  onPreview,
}: {
  readonly value: string | null;
  readonly name: string;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly usedColors: ReadonlyArray<string>;
  readonly disabled: boolean;
  readonly onSet: (value: string) => void;
  readonly onPreview: (value: string | null) => void;
}) {
  const drawnIn = use(InspectorDrawnIn);
  const drawn = value === null ? "transparent" : drawnColor(value, tokens, drawnIn);
  const variable = value === null ? null : (/^var\(\s*(--[\w-]+)/u.exec(value)?.[1] ?? null);
  const shown =
    value === null
      ? "Mixed"
      : variable !== null && tokens.some((token) => token.name === variable)
        ? tokenLabel(variable)
        : drawn.startsWith("#")
          ? drawn.slice(1).toUpperCase()
          : drawn;
  return (
    <Popover onOpenChange={(open) => (open ? undefined : onPreview(null))}>
      <PopoverTrigger
        disabled={disabled}
        // A field among the row's fields, on their ground: it was a bordered press beside them.
        render={
          <SelectButton
            aria-label={`${name}, pick a colour`}
            icon={null}
            size="field"
            variant="flat"
          />
        }
      >
        <ColorSwatch value={drawn} />
        <span className="truncate">{shown}</span>
      </PopoverTrigger>
      <PopoverPopup align="end" side="left" sideOffset={12}>
        <ColorPicker
          onValueChange={onPreview}
          onValueCommit={onSet}
          swatches={[
            variableSwatches(tokens, drawnIn),
            { label: "In this design", colors: usedColors.map((used) => ({ value: used })) },
          ]}
          value={drawn}
        />
      </PopoverPopup>
    </Popover>
  );
}

// ── The gallery ──────────────────────────────────────────────────────────────────────────────

/** Tiles are drawn still at this moment of their time, and move only under the pointer. */
const STILL_TIME = 7.3;
const TILE = { width: 132, height: 84 } as const;

/** The gallery's shaders as it shows them: by feel, each feel's in the gallery's own order. */
const GALLERY_BY_FEEL = SHADER_FEELS.map((feel) => ({
  ...feel,
  shaders: SHADER_GALLERY.filter((shader) => shader.feel === feel.id),
}));
/** How long one frame may spend on the tiles' first drawings. */
const FILL_BUDGET_MS = 6;

/** The gallery draws through the app's own page, as a screen's page draws through its own. */
const pagePainter = () =>
  makeShaderPainter<OffscreenCanvas | HTMLCanvasElement>(window, SHADER_PRELUDE);

/** Every input's default as the shader takes it, colours from the design's own variables. */
function valuesFor(
  text: string,
  tokens: ReadonlyArray<DesignToken>,
  drawnIn: Readonly<Record<string, string | null>>,
): Record<string, PainterValue> {
  const values: Record<string, PainterValue> = {};
  for (const input of readCodeHead("x.glsl", text).inputs) {
    if (input.kind === "number") values[input.name] = Number.parseFloat(input.fallback) || 0;
    else if (input.kind === "choice") values[input.name] = 0;
    else if (input.kind === "color") {
      const color = parseColor(drawnColor(input.fallback, tokens, drawnIn));
      values[input.name] = color === null ? [0, 0, 0, 1] : [color.r, color.g, color.b, color.a];
    }
  }
  return values;
}

/**
 * Every shader of the gallery by feel, each a live tile drawn in the design's own colours: still
 * until the pointer rests on it. A press picks it.
 */
/** How wide the gallery stands, with its popover's padding: where it opens keeps clear of it. */
export const SHADER_GALLERY_WIDTH = 436 + 2 * 12;

export function ShaderGallery({
  tokens,
  current,
  onPick,
}: {
  readonly tokens: ReadonlyArray<DesignToken>;
  /** The shader the selection has now, marked. */
  readonly current: string | null;
  readonly onPick: (shader: GalleryShader) => void;
}) {
  const drawnIn = use(InspectorDrawnIn);
  const tiles = useRef(new Map<string, HTMLCanvasElement>());
  const [moving, setMoving] = useState<string | null>(null);
  const painter = useRef<ReturnType<typeof pagePainter> | null>(null);

  useEffect(() => {
    const made = pagePainter();
    painter.current = made;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    // A shader's first drawing compiles it, about a frame's worth each: the tiles fill in from
    // the top, a few milliseconds of them a frame, so opening the gallery never holds the page.
    const waiting = GALLERY_BY_FEEL.flatMap((group) => group.shaders);
    let frame = 0;
    const fill = () => {
      const began = performance.now();
      while (performance.now() - began < FILL_BUDGET_MS) {
        const shader = waiting.shift();
        if (shader === undefined) return;
        const canvas = tiles.current.get(shader.id);
        const pen = canvas?.getContext("2d");
        if (!canvas || !pen) continue;
        canvas.width = Math.round(TILE.width * density);
        canvas.height = Math.round(TILE.height * density);
        made.draw(
          { text: shader.text, inputs: readCodeHead("x.glsl", shader.text).inputs },
          valuesFor(shader.text, tokens, drawnIn),
          {
            pen,
            width: TILE.width,
            height: TILE.height,
            pixels: [canvas.width, canvas.height],
            time: STILL_TIME,
            pointer: null,
          },
        );
      }
      frame = requestAnimationFrame(fill);
    };
    fill();
    return () => {
      cancelAnimationFrame(frame);
      made.release();
      painter.current = null;
    };
  }, [tokens, drawnIn]);

  useEffect(() => {
    if (moving === null || prefersReducedMotion()) return;
    const shader = SHADER_GALLERY.find((each) => each.id === moving);
    const canvas = tiles.current.get(moving);
    const pen = canvas?.getContext("2d");
    if (!shader || !canvas || !pen) return;
    const code = { text: shader.text, inputs: readCodeHead("x.glsl", shader.text).inputs };
    const values = valuesFor(shader.text, tokens, drawnIn);
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      painter.current?.draw(code, values, {
        pen,
        width: TILE.width,
        height: TILE.height,
        pixels: [canvas.width, canvas.height],
        time: STILL_TIME + (now - began) / 1000,
        pointer: null,
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moving, tokens, drawnIn]);

  return (
    <div className="flex max-h-[min(560px,70vh)] w-[436px] flex-col gap-4 overflow-y-auto">
      {GALLERY_BY_FEEL.map((feel) => (
        <section className="flex flex-col gap-2" key={feel.id}>
          <Text variant="heading">{feel.name}</Text>
          <div className="grid grid-cols-3 gap-2">
            {feel.shaders.map((shader) => (
              <Button
                aria-pressed={current === shader.id}
                key={shader.id}
                onBlur={() => setMoving(null)}
                onClick={() => onPick(shader)}
                onFocus={() => setMoving(shader.id)}
                onPointerEnter={() => setMoving(shader.id)}
                onPointerLeave={() => setMoving((now) => (now === shader.id ? null : now))}
                variant="bare"
              >
                <span className="flex flex-col gap-1">
                  <PictureFrame size="control">
                    <canvas
                      className="block h-[84px] w-full object-cover"
                      ref={(canvas) => {
                        if (canvas) tiles.current.set(shader.id, canvas);
                        else tiles.current.delete(shader.id);
                      }}
                    />
                  </PictureFrame>
                  <Text truncate variant="meta">
                    {current === shader.id ? `${shader.name} · in use` : shader.name}
                  </Text>
                </span>
              </Button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
