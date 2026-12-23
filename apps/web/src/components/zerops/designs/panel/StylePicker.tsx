/**
 * The styles a design starts from, each a live picture of its sample screen. A style's own file
 * (its theme and sample) loads only once its card comes into view, so the list costs only names.
 */
import { DESIGN_STYLES, loadDesignStyle, type DesignStyle } from "@t3tools/shared/design/styles";
import { useEffect, useState } from "react";

import { useNearViewport } from "~/hooks/useNearViewport";

import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";

import { ScreenPicture } from "./ScreenPicture";

const NO_PARTS: ReadonlyMap<string, string> = new Map();
const NO_ASSETS = () => null;

export function StylePicker(props: {
  readonly onPick: (style: string) => void;
  /** While a design is being written, or there is nowhere to put one. */
  readonly disabled: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
      {DESIGN_STYLES.map((style) => (
        <StyleCard
          id={style.id}
          key={style.id}
          line={style.line}
          name={style.name}
          disabled={props.disabled}
          onPick={() => props.onPick(style.id)}
        />
      ))}
    </div>
  );
}

function StyleCard(props: {
  readonly id: string;
  readonly name: string;
  readonly line: string;
  readonly onPick: () => void;
  readonly disabled: boolean;
}) {
  const { ref: place, near: seen } = useNearViewport<HTMLSpanElement>();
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
      className="overflow-hidden"
      onClick={props.onPick}
      pressable
      render={<button disabled={props.disabled} type="button" />}
    >
      <span className="block aspect-[16/10] border-b bg-foreground/4" ref={place}>
        {style === null ? null : (
          <ScreenPicture
            assetUrl={NO_ASSETS}
            className="size-full"
            parts={NO_PARTS}
            text={style.sample}
            theme={style.theme}
            title={style.name}
          />
        )}
      </span>
      <Row line={props.line} lineWraps title={props.name} />
    </Card>
  );
}
