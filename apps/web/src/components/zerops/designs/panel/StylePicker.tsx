/**
 * The wall a design starts from: live pictures, each a style's own sample screen with its name and
 * its feel under it, and on the line over the wall the feels to narrow it by, one at a time. A style's own file
 * (its theme and sample) loads only once its card comes into view, so the wall costs only names.
 */
import {
  DESIGN_STYLES,
  loadDesignStyle,
  surpriseStyle,
  type DesignStyle,
} from "@t3tools/shared/design/styles";
import type { DesignPageFiles } from "@t3tools/shared/design/compose";
import { ShuffleIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useNearViewport } from "~/hooks/useNearViewport";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { ScreenPicture } from "./ScreenPicture";
import { stylePageFiles } from "./designFiles";
import { feelsOf, STYLE_FEELS, type StyleFeel } from "./styleFeels";

const NO_ASSETS = () => null;
const EVERY = "every";

/**
 * A design of the project whose look was saved as a style: drawn by its first screen, with its own
 * theme and components. Picked, a new design starts from its theme, components and that screen.
 */
export interface ProjectLook {
  /** The design's path. */
  readonly path: string;
  readonly name: string;
  readonly design: DesignPageFiles;
  readonly sample: string;
}

/** The id a project look is picked by, beside the built-in styles' own ids. */
export const lookId = (path: string) => `look:${path}`;

/** A style as picked: what its picture needs to grow into the canvas, and where it stood. */
export interface PickedStyle {
  readonly id: string;
  readonly name: string;
  /** Loaded: its picture can be drawn again; null when it was picked before it loaded. */
  readonly body: Pick<DesignStyle, "theme" | "sample"> | null;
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
  /** The project's own saved looks: shown first, before the styles Mate brings. */
  readonly looks?: ReadonlyArray<ProjectLook>;
}) {
  const [feel, setFeel] = useState<StyleFeel | null>(null);
  const styles = useMemo(
    () => DESIGN_STYLES.map((style) => ({ ...style, feels: feelsOf(style.tags) })),
    [],
  );
  // Only the feels some style has: a feel that would empty the wall is not offered.
  const offered = STYLE_FEELS.filter((each) => styles.some((style) => style.feels.includes(each)));
  const shown = feel === null ? styles : styles.filter((style) => style.feels.includes(feel));
  // Each card's own press, so Surprise me presses one of those shown as a person would.
  const presses = useRef(new Map<string, () => void>());
  const register = useCallback((id: string, press: (() => void) | null) => {
    if (press === null) presses.current.delete(id);
    else presses.current.set(id, press);
  }, []);
  const surprised = useRef<string | null>(null);
  const surprise = () => {
    const picked = surpriseStyle(Math.random, shown, surprised.current);
    if (picked === null) return;
    surprised.current = picked.id;
    presses.current.get(picked.id)?.();
  };
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-4">
        {props.lead}
        {/* Narrow (a phone), the feels wrap onto a second row: every one stays in sight. */}
        <div className="ms-auto flex max-w-full flex-wrap items-center gap-2">
          <Button disabled={props.disabled} onClick={surprise} size="sm" variant="ghost">
            <ShuffleIcon aria-hidden />
            Surprise me
          </Button>
          <ToggleGroup
            aria-label="Feel"
            className="max-w-full flex-wrap"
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
        {feel === null
          ? (props.looks ?? []).map((look) => (
              <LookCard
                disabled={props.disabled}
                key={look.path}
                look={look}
                onPick={props.onPick}
              />
            ))
          : null}
        {shown.map((style) => (
          <StyleCard
            disabled={props.disabled}
            feel={style.feels[0] ?? null}
            id={style.id}
            key={style.id}
            name={style.name}
            onPick={props.onPick}
            register={register}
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
  /** Where the card leaves its own press, for Surprise me; null takes it back. */
  readonly register: (id: string, press: (() => void) | null) => void;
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
  const press = (fromAfar: boolean) => {
    const element = picture.current;
    if (!element) return;
    // Picked from the wall's head, the card comes into view first: it grows from where it is seen.
    if (fromAfar) element.scrollIntoView({ block: "center" });
    props.onPick({
      id: props.id,
      name: props.name,
      body: style,
      from: element.getBoundingClientRect(),
    });
  };
  const { register, id } = props;
  useEffect(() => {
    register(id, () => press(true));
    return () => register(id, null);
  });
  return (
    <Card
      onClick={() => press(false)}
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
            design={stylePageFiles(style.theme)}
            text={style.sample}
            title={props.name}
          />
        )}
      </span>
      <Row meta={props.feel} title={props.name} />
    </Card>
  );
}

/** A project's saved look on the wall: its first screen in its own theme, marked as the project's. */
function LookCard(props: {
  readonly look: ProjectLook;
  readonly onPick: (picked: PickedStyle) => void;
  readonly disabled: boolean;
}) {
  const picture = useRef<HTMLSpanElement | null>(null);
  const { look } = props;
  return (
    <Card
      onClick={() => {
        const from = picture.current?.getBoundingClientRect();
        if (from) props.onPick({ id: lookId(look.path), name: look.name, body: null, from });
      }}
      pressable
      render={<button disabled={props.disabled} type="button" />}
    >
      <span
        className="block aspect-[16/10] overflow-hidden rounded-t-card border-b border-rule bg-foreground/4"
        ref={picture}
      >
        <ScreenPicture
          assetUrl={NO_ASSETS}
          className="size-full"
          design={look.design}
          text={look.sample}
          title={look.name}
        />
      </span>
      <Row meta="This project" title={look.name} />
    </Card>
  );
}
