/**
 * The styles a design starts from, as a wall of live pictures: each a style's own sample screen,
 * its name and its feel under it, and over the wall the feels to narrow it by. A style's own file
 * (its theme and sample) loads only once its card comes into view, so the wall costs only names.
 */
import { DESIGN_STYLES, loadDesignStyle, type DesignStyle } from "@t3tools/shared/design/styles";
import { useEffect, useMemo, useRef, useState } from "react";

import { useNearViewport } from "~/hooks/useNearViewport";

import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Row } from "~/components/ui/row";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";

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
}) {
  const [feels, setFeels] = useState<ReadonlyArray<StyleFeel>>([]);
  const styles = useMemo(
    () => DESIGN_STYLES.map((style) => ({ ...style, feels: feelsOf(style.tags) })),
    [],
  );
  // Only the feels some style has: a filter that would empty the wall is not offered.
  const offered = STYLE_FEELS.filter((feel) => styles.some((style) => style.feels.includes(feel)));
  const shown =
    feels.length === 0
      ? styles
      : styles.filter((style) => feels.some((feel) => style.feels.includes(feel)));
  return (
    <div className="flex flex-col gap-4">
      <ToggleGroup
        aria-label="Feel"
        className="flex-wrap"
        multiple
        onValueChange={(value) => {
          // Every lets go of each feel; the last feel let go of gives Every back.
          const all = feels.length > 0 && value.includes(EVERY);
          setFeels(all ? [] : STYLE_FEELS.filter((feel) => value.includes(feel)));
        }}
        value={feels.length === 0 ? [EVERY] : [...feels]}
        variant="pill"
      >
        <Toggle value={EVERY}>All {styles.length}</Toggle>
        {offered.map((feel) => (
          <Toggle key={feel} value={feel}>
            {feel}
          </Toggle>
        ))}
      </ToggleGroup>
      {shown.length === 0 ? (
        <Card>
          <EmptyState size="row">No style feels like all of these.</EmptyState>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 @md:grid-cols-2 @4xl:grid-cols-3">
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
      )}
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
