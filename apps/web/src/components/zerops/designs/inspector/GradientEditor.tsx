/**
 * A gradient edited by its stops: its kind and angle, a bar with a handle per stop (drag to move,
 * press the bar to add, the minus to remove), and the chosen stop's colour.
 */
import type { DesignToken } from "@t3tools/shared/design/model";
import { MinusIcon, RotateCwIcon } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";

import { Button } from "~/components/ui/button";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { ScrubField } from "~/components/ui/scrub-field";
import { Text } from "~/components/ui/text";

import { GRADIENT_KINDS, writeGradient, type Gradient, type GradientStop } from "./css.logic";
import { colorNames, drawnColors, tokenLabel } from "./inspector.logic";
import { Choices, IconPress } from "./InspectorParts";

const KIND_NAMES = { linear: "Linear", radial: "Radial", conic: "Angular" } as const;

export function GradientEditor({
  gradient,
  tokens,
  swatches,
  onSet,
}: {
  readonly gradient: Gradient;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly swatches: ReadonlyArray<string>;
  /** `final` false while something is dragged: a preview. */
  readonly onSet: (gradient: Gradient, final: boolean) => void;
}) {
  const [chosen, setChosen] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ index: number; moved: Gradient | null } | null>(null);
  const stop = gradient.stops[Math.min(chosen, gradient.stops.length - 1)];
  const withStop = (index: number, next: Partial<GradientStop>): Gradient => ({
    ...gradient,
    stops: gradient.stops.map((each, at) => (at === index ? { ...each, ...next } : each)),
  });
  const placeAt = (event: PointerEvent<HTMLElement>) => {
    const box = bar.current?.getBoundingClientRect();
    if (box === undefined) return 0;
    return Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * 100);
  };
  // Its variables are drawn by their values: the card stands outside the page that defines them.
  const along = drawnColors(
    writeGradient({ kind: "linear", angle: 90, stops: gradient.stops }),
    tokens,
  );
  return (
    <div className="flex w-60 flex-col gap-3">
      <div className="flex items-center gap-1.5">
        <Choices
          choices={GRADIENT_KINDS.map((kind) => ({ value: kind, label: KIND_NAMES[kind] }))}
          name="Gradient kind"
          onChoose={(kind) => onSet({ ...gradient, kind }, true)}
          value={gradient.kind}
        />
      </div>
      {gradient.kind === "radial" ? null : (
        <span className="w-24">
          <ScrubField
            label={<RotateCwIcon />}
            name="Angle"
            onCommit={(value) => onSet({ ...gradient, angle: Number.parseFloat(value) }, true)}
            onPreview={(value) =>
              value === null
                ? undefined
                : onSet({ ...gradient, angle: Number.parseFloat(value) }, false)
            }
            unit="deg"
            value={`${gradient.angle}deg`}
          />
        </span>
      )}
      <div
        aria-label="Gradient stops; press to add one"
        className="relative h-6 cursor-copy rounded-control inset-ring inset-ring-foreground/12"
        onPointerDown={(event) => {
          if (event.target !== event.currentTarget) return;
          const at = placeAt(event);
          const color = stop?.color ?? gradient.stops[0]?.color ?? "";
          const stops = [...gradient.stops, { color, at }];
          setChosen(stops.length - 1);
          onSet({ ...gradient, stops }, true);
        }}
        ref={bar}
        role="group"
        style={{ background: along }}
      >
        {gradient.stops.map((each, index) => (
          <Button
            aria-label={`Stop at ${Math.round(each.at)}%`}
            aria-pressed={index === chosen}
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none"
            key={index}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              setChosen(index);
              dragging.current = { index, moved: null };
            }}
            onPointerMove={(event) => {
              const held = dragging.current;
              if (held === null) return;
              held.moved = withStop(held.index, { at: placeAt(event) });
              onSet(held.moved, false);
            }}
            onPointerUp={() => {
              const held = dragging.current;
              dragging.current = null;
              if (held?.moved != null) onSet(held.moved, true);
            }}
            style={{ left: `${each.at}%` }}
            variant="bare"
          >
            <ColorSwatch
              size={index === chosen ? "md" : "sm"}
              value={drawnColors(each.color, tokens)}
            />
          </Button>
        ))}
      </div>
      {stop === undefined ? null : (
        <>
          <div className="flex items-center gap-1.5">
            <span className="w-20">
              <ScrubField
                label={null}
                max={100}
                min={0}
                name="Stop position"
                onCommit={(value) =>
                  onSet(withStop(chosen, { at: Number.parseFloat(value) }), true)
                }
                unit="%"
                value={`${Math.round(stop.at)}%`}
              />
            </span>
            <span className="min-w-0 flex-1 truncate">
              <Text variant="note">{colorNames(stop.color)[0] ?? ""}</Text>
            </span>
            <IconPress
              disabled={gradient.stops.length <= 2}
              icon={<MinusIcon />}
              name="Remove the stop"
              onPress={() => {
                setChosen(0);
                onSet(
                  { ...gradient, stops: gradient.stops.filter((_, at) => at !== chosen) },
                  true,
                );
              }}
              reason="A gradient keeps two stops at least"
            />
          </div>
          <ColorPicker
            key={chosen}
            onValueChange={(color) => onSet(withStop(chosen, { color }), false)}
            onValueCommit={(color) => onSet(withStop(chosen, { color }), true)}
            swatches={[
              {
                label: "Variables",
                colors: tokens
                  .filter((token) => token.kind === "color")
                  .map((token) => ({
                    value: `var(${token.name})`,
                    drawn: token.value,
                    name: tokenLabel(token.name),
                  })),
              },
              { label: "In this design", colors: swatches.map((value) => ({ value })) },
            ]}
            value={stop.color}
          />
        </>
      )}
    </div>
  );
}
