/**
 * The wall a design starts from: live pictures, each a style's own sample screen with its name and
 * its feel under it, and on the line over the wall the feels to narrow it by, one at a time. A style's own file
 * (its theme and sample) loads only once its card comes into view, so the wall costs only names.
 */
import { DESIGN_STYLES, loadDesignStyle, type DesignStyle } from "@t3tools/shared/design/styles";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useNearViewport } from "~/hooks/useNearViewport";

import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { ScreenPicture } from "./ScreenPicture";
import { feelsOf, STYLE_FEELS, type StyleFeel } from "./styleFeels";

const NO_PARTS: ReadonlyMap<string, string> = new Map();
const NO_ASSETS = () => null;
const EVERY = "every";

/** A style as picked: what its picture needs to grow into the canvas, and where it stood. */
export interface PickedStyle {
  readonly id: string;
  readonly name: string;
  /** Loaded: its picture can be drawn again; null when it was picked before it loaded. */
  readonly body: DesignStyle | null;
  /** Its picture's box in the window when it was pressed. */
  readonly from: DOMRect;
}

export function StylePicker(props: {
  readonly onPick: (picked: PickedStyle) => void;
  /** While a design is being written, or there is nowhere to put one. */
  readonly disabled: boolean;
  /** What stands before the feels on the wall's one line: the new design's name. */
  readonly lead?: ReactNode;
  /** Said between that line and the wall: why a start did not go. */
  readonly said?: ReactNode;
  /** The wall's first cards, before the styles: the ways to start that are no style. */
  readonly first?: ReactNode;
}) {
  const [feel, setFeel] = useState<StyleFeel | null>(null);
  const styles = useMemo(
    () => DESIGN_STYLES.map((style) => ({ ...style, feels: feelsOf(style.tags) })),
    [],
  );
  // Only the feels some style has: a feel that would empty the wall is not offered.
  const offered = STYLE_FEELS.filter((each) => styles.some((style) => style.feels.includes(each)));
  const shown = feel === null ? styles : styles.filter((style) => style.feels.includes(feel));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-4">
        {props.lead}
        <div className="ms-auto max-w-full overflow-x-auto">
          <ToggleGroup
            aria-label="Feel"
            onValueChange={(values: ReadonlyArray<unknown>) => {
              const picked = values[0];
              if (picked === EVERY) setFeel(null);
              else setFeel(STYLE_FEELS.find((each) => each === picked) ?? feel);
            }}
            value={[feel ?? EVERY]}
          >
            <ToggleGroupItem value={EVERY}>All</ToggleGroupItem>
            {offered.map((each) => (
              <ToggleGroupItem key={each} value={each}>
                {each}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
      {props.said}
      <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3 @7xl:grid-cols-4">
        {feel === null ? props.first : null}
        {shown.map((style) => (
          <StyleCard
            disabled={props.disabled}
            feel={style.feels[0] ?? null}
            id={style.id}
            key={style.id}
            name={style.name}
            onPick={props.onPick}
          />
        ))}
      </div>
    </div>
  );
}

function StyleCard(props: {
  readonly id: string;
  readonly name: string;
  readonly feel: StyleFeel | null;
  readonly onPick: (picked: PickedStyle) => void;
  readonly disabled: boolean;
}) {
  const { ref: place, near: seen } = useNearViewport<HTMLSpanElement>();
  const picture = useRef<HTMLSpanElement | null>(null);
  const [style, setStyle] = useState<DesignStyle | null>(null);
  useEffect(() => {
    if (!seen) return;
    let current = true;
    void loadDesignStyle(props.id).then((loaded) => {
      if (current) setStyle(loaded);
    });
    return () => {
      current = false;
    };
  }, [props.id, seen]);
  return (
    <Card
      onClick={() => {
        const from = picture.current?.getBoundingClientRect();
        if (from) props.onPick({ id: props.id, name: props.name, body: style, from });
      }}
      pressable
      render={<button disabled={props.disabled} type="button" />}
    >
      <span
        className="block aspect-[16/10] overflow-hidden rounded-t-card border-b border-rule bg-foreground/4"
        ref={(element) => {
          place.current = element;
          picture.current = element;
        }}
      >
        {style === null ? null : (
          <ScreenPicture
            assetUrl={NO_ASSETS}
            className="size-full"
            parts={NO_PARTS}
            text={style.sample}
            theme={style.theme}
            title={props.name}
          />
        )}
      </span>
      <Row meta={props.feel} title={props.name} />
    </Card>
  );
}
