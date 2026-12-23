/** How the selection looks: its words, fill, stroke, effects, opacity and whether it shows. */
import type { ScreenEdit } from "@t3tools/shared/design/model";
import { partWords } from "@t3tools/shared/design/parts";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  ALargeSmallIcon,
  CaseLowerIcon,
  CaseSensitiveIcon,
  CaseUpperIcon,
  EyeIcon,
  EyeOffIcon,
  MinusIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  SpaceIcon,
  StrikethroughIcon,
  UnderlineIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { SelectButton } from "~/components/ui/select";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { ScrubField } from "~/components/ui/scrub-field";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import {
  firstLayer,
  readBlur,
  readGradient,
  readPicture,
  readShadows,
  writeBlur,
  writeGradient,
  writeShadows,
  type Gradient,
  type GradientKind,
  type Shadow,
} from "./css.logic";
import { GradientEditor } from "./GradientEditor";
import {
  attributeEdit,
  BLEND_MODES,
  FONT_WEIGHTS,
  fontChoices,
  fontNameOf,
  hasStroke,
  isHidden,
  sharedOf,
  styleEdit,
  variableOf,
  addStrokeEdit,
  removeStrokeEdit,
} from "./inspector.logic";
import {
  ChoiceSelect,
  Choices,
  ColorProp,
  IconPress,
  InspectorRow,
  InspectorSection,
  NumberProp,
  TogglePress,
  type InspectorHands,
} from "./InspectorParts";
import { SidesRow } from "./GeometrySections";

const TEXT_ALIGNS = [
  { value: "left", label: "Align text left", icon: <AlignLeftIcon /> },
  { value: "center", label: "Centre text", icon: <AlignCenterIcon /> },
  { value: "right", label: "Align text right", icon: <AlignRightIcon /> },
  { value: "justify", label: "Justify text", icon: <AlignJustifyIcon /> },
] as const;

const CASES = [
  { value: "none", label: "As typed", icon: <CaseSensitiveIcon /> },
  { value: "uppercase", label: "Upper case", icon: <CaseUpperIcon /> },
  { value: "lowercase", label: "Lower case", icon: <CaseLowerIcon /> },
  { value: "capitalize", label: "Title case", icon: <ALargeSmallIcon /> },
] as const;

/** Menu of what a section adds, at its head's end. */
function AddMenu({
  name,
  items,
}: {
  readonly name: string;
  readonly items: ReadonlyArray<{
    readonly label: string;
    readonly onPick: () => void;
    readonly disabled?: boolean;
  }>;
}) {
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger render={<Button aria-label={name} size="icon-xs" variant="ghost" />} />
          }
        >
          <PlusIcon />
        </TooltipTrigger>
        <TooltipPopup>{name}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="end">
        {items.map((item) => (
          <MenuItem disabled={item.disabled ?? false} key={item.label} onClick={item.onPick}>
            {item.label}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

export function TypeSection({
  hands,
  usedFonts,
}: {
  readonly hands: InspectorHands;
  readonly usedFonts: ReadonlyArray<string>;
}) {
  const { elements, mayEdit } = hands;
  const fonts = fontChoices(hands.tokens, usedFonts);
  const font = sharedOf(elements, (element) => {
    const variable = variableOf(element, "font-family");
    if (variable !== null) return `var(${variable})`;
    const name = fontNameOf(element.computed["font-family"] ?? "");
    return fonts.find((choice) => choice.label === name)?.value ?? name;
  });
  const decoration = (line: "underline" | "line-through") =>
    elements.every((element) => (element.computed["text-decoration-line"] ?? "").includes(line));
  const align = sharedOf(elements, (element) => {
    const value = element.computed["text-align"] ?? "left";
    return value === "start" ? "left" : value === "end" ? "right" : value;
  });
  return (
    <InspectorSection title="Type">
      <InspectorRow label="Font">
        <ChoiceSelect
          choices={
            font === null || fonts.some((choice) => choice.value === font)
              ? fonts
              : [{ value: font, label: font }, ...fonts]
          }
          disabled={!mayEdit}
          name="Font"
          onChoose={(value) => hands.edit(styleEdit(elements, { "font-family": value }))}
          value={font}
        />
      </InspectorRow>
      <InspectorRow label="Weight">
        <ChoiceSelect
          choices={FONT_WEIGHTS.map(([value, label]) => ({ value, label }))}
          disabled={!mayEdit}
          name="Weight"
          onChoose={(value) => hands.edit(styleEdit(elements, { "font-weight": value }))}
          value={sharedOf(elements, (element) => element.computed["font-weight"] ?? "400")}
        />
        <span className="w-20 shrink-0">
          <NumberProp
            hands={hands}
            label={null}
            min={1}
            name="Size"
            property="font-size"
            variables="length"
          />
        </span>
      </InspectorRow>
      <InspectorRow label="Spacing">
        <NumberProp
          hands={hands}
          keywords={["normal"]}
          label="↕"
          min={0}
          name="Line height"
          property="line-height"
        />
        <NumberProp
          hands={hands}
          keywords={["normal"]}
          label={<SpaceIcon />}
          name="Letter spacing"
          property="letter-spacing"
          read={(element) => {
            const value = element.computed["letter-spacing"] ?? "normal";
            return value === "normal" ? "0px" : value;
          }}
        />
      </InspectorRow>
      <InspectorRow label="Align">
        <Choices
          choices={TEXT_ALIGNS}
          disabled={!mayEdit}
          name="Text alignment"
          onChoose={(value) =>
            hands.edit(styleEdit(elements, { "text-align": value === "left" ? null : value }))
          }
          value={TEXT_ALIGNS.find((choice) => choice.value === align)?.value ?? null}
        />
      </InspectorRow>
      <InspectorRow label="Case">
        <Choices
          choices={CASES}
          disabled={!mayEdit}
          name="Letter case"
          onChoose={(value) =>
            hands.edit(styleEdit(elements, { "text-transform": value === "none" ? null : value }))
          }
          value={sharedOf(elements, (element) => {
            const value = element.computed["text-transform"] ?? "none";
            return CASES.find((choice) => choice.value === value)?.value ?? "none";
          })}
        />
        {(["underline", "line-through"] as const).map((line) => (
          <TogglePress
            disabled={!mayEdit}
            icon={line === "underline" ? <UnderlineIcon /> : <StrikethroughIcon />}
            key={line}
            name={line === "underline" ? "Underline" : "Strike through"}
            onPressedChange={(pressed) =>
              hands.edit(styleEdit(elements, { "text-decoration-line": pressed ? line : null }))
            }
            pressed={decoration(line)}
          />
        ))}
      </InspectorRow>
      <InspectorRow label="Colour">
        <ColorProp hands={hands} name="Text colour" property="color" />
      </InspectorRow>
    </InspectorSection>
  );
}

const FITS = [
  { value: "cover", label: "Fill" },
  { value: "contain", label: "Fit" },
  { value: "fill", label: "Stretch" },
] as const;
type Fit = (typeof FITS)[number]["value"];

const backgroundSizeOf = (fit: Fit) => (fit === "fill" ? "100% 100%" : fit);
const fitOfBackground = (size: string): Fit =>
  size === "cover" ? "cover" : size === "contain" ? "contain" : "fill";

/** A new gradient's ends: the screen's own colours, which the person then picks. */
const WHITE = "#ffffff";
/** A new shadow's colour: black at 15 %. */
const SHADOW = "rgb(0 0 0 / 15%)";
const BLACK = "#000000";
const NEW_GRADIENT: Gradient = {
  kind: "linear",
  angle: 180,
  stops: [
    { color: WHITE, at: 0 },
    { color: BLACK, at: 100 },
  ],
};

export function FillSection({
  hands,
  assets,
}: {
  readonly hands: InspectorHands;
  readonly assets: ReadonlyArray<string>;
}) {
  const { elements, mayEdit } = hands;
  const solid = elements.every((element) => {
    const color = element.computed["background-color"] ?? "transparent";
    return !/^(transparent|rgba\(0, 0, 0, 0\)|#0000)$/u.test(color);
  });
  const image = sharedOf(
    elements,
    (element) => firstLayer(element.computed["background-image"] ?? "none") ?? "",
  );
  const gradient = image === null || image === "" ? null : readGradient(image);
  const picture = image === null || image === "" ? null : readPicture(image);
  const pictures = elements.every((element) => element.node.tag === "img");
  const setImage = (value: string | null) =>
    styleEdit(elements, {
      "background-image": value,
      ...(value === null ? { "background-size": null, "background-position": null } : {}),
    });
  const addPicture = (file: string) =>
    hands.edit(
      styleEdit(elements, {
        "background-image": `url("${file}")`,
        "background-size": "cover",
        "background-position": "center",
      }),
    );
  return (
    <InspectorSection
      actions={
        mayEdit ? (
          <AddMenu
            items={[
              {
                label: "Colour",
                disabled: solid,
                onPick: () => hands.edit(styleEdit(elements, { "background-color": "#ffffff" })),
              },
              {
                label: "Gradient",
                onPick: () => hands.edit(setImage(writeGradient(NEW_GRADIENT))),
              },
              {
                label: assets.length === 0 ? "Picture (the design has none yet)" : "Picture",
                disabled: assets.length === 0,
                onPick: () => {
                  const first = assets[0];
                  if (first !== undefined) addPicture(first);
                },
              },
            ]}
            name="Add a fill"
          />
        ) : undefined
      }
      title="Fill"
    >
      {pictures ? (
        <>
          <InspectorRow label="Picture">
            <ChoiceSelect
              choices={assets.map((file) => ({
                value: file,
                label: file.replace(/^assets\//u, ""),
              }))}
              disabled={!mayEdit}
              name="Picture"
              onChoose={(file) => hands.edit(attributeEdit(elements, "src", file))}
              value={sharedOf(elements, (element) => element.node.attributes.get("src") ?? "")}
            />
          </InspectorRow>
          <InspectorRow label="Fit">
            <Choices
              choices={FITS}
              disabled={!mayEdit}
              name="How the picture fits"
              onChoose={(fit) =>
                hands.edit(styleEdit(elements, { "object-fit": fit === "fill" ? null : fit }))
              }
              value={sharedOf(elements, (element) => {
                const fit = element.computed["object-fit"] ?? "fill";
                return FITS.find((choice) => choice.value === fit)?.value ?? "fill";
              })}
            />
          </InspectorRow>
        </>
      ) : null}
      {gradient !== null ? (
        <InspectorRow label="Gradient">
          <GradientProp
            disabled={!mayEdit}
            gradient={gradient}
            hands={hands}
            onSet={(next, final) =>
              final
                ? hands.edit(setImage(writeGradient(next)))
                : hands.preview(setImage(writeGradient(next)))
            }
          />
          <IconPress
            disabled={!mayEdit}
            icon={<MinusIcon />}
            name="Remove the gradient"
            onPress={() => hands.edit(setImage(null))}
          />
        </InspectorRow>
      ) : null}
      {picture !== null ? (
        <>
          <InspectorRow label="Picture">
            <ChoiceSelect
              choices={(assets.includes(picture) ? assets : [picture, ...assets]).map((file) => ({
                value: file,
                label: file.replace(/^assets\//u, ""),
              }))}
              disabled={!mayEdit}
              name="Picture"
              onChoose={addPicture}
              value={picture}
            />
            <IconPress
              disabled={!mayEdit}
              icon={<MinusIcon />}
              name="Remove the picture"
              onPress={() => hands.edit(setImage(null))}
            />
          </InspectorRow>
          <InspectorRow label="Fit">
            <Choices
              choices={FITS}
              disabled={!mayEdit}
              name="How the picture fits"
              onChoose={(fit) =>
                hands.edit(styleEdit(elements, { "background-size": backgroundSizeOf(fit) }))
              }
              value={sharedOf(elements, (element) =>
                fitOfBackground(element.computed["background-size"] ?? "auto"),
              )}
            />
          </InspectorRow>
        </>
      ) : null}
      {image === null ? (
        <Text variant="meta">Mixed: each has its own picture or gradient</Text>
      ) : null}
      {solid ? (
        <InspectorRow label="Colour">
          <ColorProp hands={hands} name="Fill colour" property="background-color" />
          <IconPress
            disabled={!mayEdit}
            icon={<MinusIcon />}
            name="Remove the colour"
            onPress={() => hands.edit(styleEdit(elements, { "background-color": null }))}
          />
        </InspectorRow>
      ) : null}
    </InspectorSection>
  );
}

const GRADIENT_NAMES: Readonly<Record<GradientKind, string>> = {
  linear: "Linear",
  radial: "Radial",
  conic: "Angular",
};

/** A gradient's swatch and kind; the swatch opens its editor. */
function GradientProp({
  hands,
  gradient,
  disabled,
  onSet,
}: {
  readonly hands: InspectorHands;
  readonly gradient: Gradient;
  readonly disabled: boolean;
  readonly onSet: (gradient: Gradient, final: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) hands.preview(null);
      }}
      open={open}
    >
      <PopoverTrigger
        disabled={disabled}
        render={<SelectButton icon={null} size="field" variant="flat" />}
      >
        <ColorSwatch value={writeGradient(gradient)} />
        <span className="truncate">{GRADIENT_NAMES[gradient.kind]}</span>
      </PopoverTrigger>
      <PopoverPopup align="end" side="left" sideOffset={12}>
        <GradientEditor
          gradient={gradient}
          onSet={onSet}
          swatches={hands.usedColors}
          tokens={hands.tokens}
        />
      </PopoverPopup>
    </Popover>
  );
}

const STROKE_STYLES = [
  { value: "solid", label: "Solid" },
  { value: "dashed", label: "Dashed" },
  { value: "dotted", label: "Dotted" },
] as const;

export function StrokeSection({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const has = elements.every(hasStroke);
  return (
    <InspectorSection
      actions={
        !mayEdit ? undefined : has ? (
          <IconPress
            icon={<MinusIcon />}
            name="Remove the stroke"
            onPress={() => hands.edit(removeStrokeEdit(elements))}
          />
        ) : (
          <IconPress
            icon={<PlusIcon />}
            name="Add a stroke"
            onPress={() => hands.edit(addStrokeEdit(elements))}
          />
        )
      }
      title="Stroke"
    >
      {has ? (
        <>
          <InspectorRow label="Colour">
            <ColorProp
              hands={hands}
              name="Stroke colour"
              property="border-top-color"
              write={(value) => styleEdit(elements, { "border-color": value })}
            />
          </InspectorRow>
          <SidesRow hands={hands} kind="stroke" />
          <InspectorRow label="Style">
            <ChoiceSelect
              choices={STROKE_STYLES}
              disabled={!mayEdit}
              name="Stroke style"
              onChoose={(value) => hands.edit(styleEdit(elements, { "border-style": value }))}
              value={sharedOf(elements, (element) => {
                const style = element.computed["border-top-style"] ?? "solid";
                return STROKE_STYLES.find((choice) => choice.value === style)?.value ?? "solid";
              })}
            />
          </InspectorRow>
        </>
      ) : null}
    </InspectorSection>
  );
}

type Effect =
  | { readonly kind: "shadow"; readonly index: number; readonly shadow: Shadow }
  | { readonly kind: "blur" | "backdrop"; readonly amount: number };

const EFFECT_NAMES = {
  drop: "Drop shadow",
  inner: "Inner shadow",
  blur: "Layer blur",
  backdrop: "Background blur",
} as const;

export function EffectsSection({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const first = elements[0];
  const same = sharedOf(
    elements,
    (element) =>
      `${element.computed["box-shadow"]}|${element.computed.filter}|${element.computed["backdrop-filter"]}`,
  );
  if (first === undefined) return null;
  const shadows = readShadows(first.computed["box-shadow"] ?? "none");
  const filter = first.computed.filter ?? "none";
  const backdrop = first.computed["backdrop-filter"] ?? "none";
  const blur = readBlur(filter);
  const backdropBlur = readBlur(backdrop);
  const effects: Effect[] = [
    ...shadows.map((shadow, index) => ({ kind: "shadow" as const, index, shadow })),
    ...(blur === null ? [] : [{ kind: "blur" as const, amount: blur }]),
    ...(backdropBlur === null ? [] : [{ kind: "backdrop" as const, amount: backdropBlur }]),
  ];
  const setShadows = (next: ReadonlyArray<Shadow>) =>
    styleEdit(elements, { "box-shadow": writeShadows(next) });
  const setBlur = (kind: "blur" | "backdrop", amount: number | null) =>
    kind === "blur"
      ? styleEdit(elements, { filter: writeBlur(filter, amount) })
      : styleEdit(elements, { "backdrop-filter": writeBlur(backdrop, amount) });
  const newShadow = (inset: boolean): Shadow => ({
    inset,
    x: 0,
    y: inset ? 2 : 4,
    blur: inset ? 4 : 12,
    spread: 0,
    color: SHADOW,
  });
  return (
    <InspectorSection
      actions={
        mayEdit ? (
          <AddMenu
            items={[
              {
                label: EFFECT_NAMES.drop,
                onPick: () => hands.edit(setShadows([...shadows, newShadow(false)])),
              },
              {
                label: EFFECT_NAMES.inner,
                onPick: () => hands.edit(setShadows([...shadows, newShadow(true)])),
              },
              {
                label: EFFECT_NAMES.blur,
                disabled: blur !== null,
                onPick: () => hands.edit(setBlur("blur", 4)),
              },
              {
                label: EFFECT_NAMES.backdrop,
                disabled: backdropBlur !== null,
                onPick: () => hands.edit(setBlur("backdrop", 12)),
              },
            ]}
            name="Add an effect"
          />
        ) : undefined
      }
      title="Effects"
    >
      {same === null ? <Text variant="meta">Mixed: each has its own effects</Text> : null}
      {same === null
        ? null
        : effects.map((effect) =>
            effect.kind === "shadow" ? (
              <InspectorRow
                key={`shadow-${effect.index}`}
                label={effect.shadow.inset ? "Inner" : "Shadow"}
              >
                <ShadowProp
                  disabled={!mayEdit}
                  hands={hands}
                  onSet={(shadow, final) => {
                    const next = shadows.map((each, index) =>
                      index === effect.index ? shadow : each,
                    );
                    if (final) hands.edit(setShadows(next));
                    else hands.preview(setShadows(next));
                  }}
                  shadow={effect.shadow}
                />
                <IconPress
                  disabled={!mayEdit}
                  icon={<MinusIcon />}
                  name={`Remove the ${effect.shadow.inset ? "inner shadow" : "shadow"}`}
                  onPress={() =>
                    hands.edit(setShadows(shadows.filter((_, index) => index !== effect.index)))
                  }
                />
              </InspectorRow>
            ) : (
              <InspectorRow key={effect.kind} label={effect.kind === "blur" ? "Blur" : "Backdrop"}>
                <ScrubField
                  disabled={!mayEdit}
                  label={null}
                  min={0}
                  name={EFFECT_NAMES[effect.kind]}
                  onCommit={(value) => hands.edit(setBlur(effect.kind, Number.parseFloat(value)))}
                  onPreview={(value) =>
                    hands.preview(
                      value === null ? null : setBlur(effect.kind, Number.parseFloat(value)),
                    )
                  }
                  value={`${effect.amount}px`}
                />
                <IconPress
                  disabled={!mayEdit}
                  icon={<MinusIcon />}
                  name={`Remove the ${EFFECT_NAMES[effect.kind].toLowerCase()}`}
                  onPress={() => hands.edit(setBlur(effect.kind, null))}
                />
              </InspectorRow>
            ),
          )}
    </InspectorSection>
  );
}

/** A shadow's swatch and offsets; its press opens all of it: offsets, blur, spread, colour. */
export function ShadowProp({
  hands,
  shadow,
  disabled,
  onSet,
}: {
  readonly hands: InspectorHands;
  readonly shadow: Shadow;
  readonly disabled: boolean;
  readonly onSet: (shadow: Shadow, final: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const field = (key: "x" | "y" | "blur" | "spread", name: string, label: ReactNode) => (
    <ScrubField
      key={key}
      label={label}
      name={name}
      onCommit={(value) => onSet({ ...shadow, [key]: Number.parseFloat(value) }, true)}
      onPreview={(value) =>
        value === null
          ? hands.preview(null)
          : onSet({ ...shadow, [key]: Number.parseFloat(value) }, false)
      }
      value={`${shadow[key]}px`}
      {...(key === "blur" ? { min: 0 } : {})}
    />
  );
  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) hands.preview(null);
      }}
      open={open}
    >
      <PopoverTrigger
        disabled={disabled}
        render={<SelectButton icon={null} size="field" variant="flat" />}
      >
        <ColorSwatch value={shadow.color} />
        <span className="min-w-0 flex-1 truncate tabular-nums">
          {shadow.x}, {shadow.y} · {shadow.blur}
        </span>
        <SlidersHorizontalIcon />
      </PopoverTrigger>
      <PopoverPopup align="end" side="left" sideOffset={12}>
        <div className="flex w-60 flex-col gap-3">
          <div className="grid grid-cols-2 gap-1.5">
            {field("x", "X offset", "X")}
            {field("y", "Y offset", "Y")}
            {field("blur", "Blur", "B")}
            {field("spread", "Spread", "S")}
          </div>
          <ColorPicker
            onValueChange={(color) => onSet({ ...shadow, color }, false)}
            onValueCommit={(color) => onSet({ ...shadow, color }, true)}
            swatches={[
              { label: "In this design", colors: hands.usedColors.map((value) => ({ value })) },
            ]}
            value={shadow.color}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** No theme of its own: a choice like the others, so it reads as one (an empty value reads as unset). */
const SCREENS_THEME = "(screen)";

export function LayerSection({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const hidden = elements.every(isHidden);
  return (
    <InspectorSection
      actions={
        <TogglePress
          disabled={!mayEdit}
          icon={hidden ? <EyeOffIcon /> : <EyeIcon />}
          name={hidden ? "Show" : "Hide"}
          onPressedChange={(pressed) =>
            hands.edit(attributeEdit(elements, "hidden", pressed ? "" : null))
          }
          pressed={hidden}
        />
      }
      title="Layer"
    >
      <InspectorRow label="Opacity">
        <span className="w-20 shrink-0">
          <NumberProp
            hands={hands}
            label={null}
            max={100}
            min={0}
            name="Opacity"
            property="opacity"
            read={(element) =>
              `${Math.round(Number.parseFloat(element.computed.opacity ?? "1") * 100)}%`
            }
            unit="%"
            write={(value): ScreenEdit => {
              const percent = Number.parseFloat(value);
              return styleEdit(elements, {
                opacity: percent >= 100 ? null : String(percent / 100),
              });
            }}
          />
        </span>
        <ChoiceSelect
          choices={BLEND_MODES.map((mode) => ({
            value: mode,
            label: mode[0]!.toUpperCase() + mode.slice(1).replaceAll("-", " "),
          }))}
          disabled={!mayEdit}
          name="Blend"
          onChoose={(mode) =>
            hands.edit(styleEdit(elements, { "mix-blend-mode": mode === "normal" ? null : mode }))
          }
          value={sharedOf(elements, (element) => {
            const mode = element.computed["mix-blend-mode"] ?? "normal";
            return BLEND_MODES.find((each) => each === mode) ?? "normal";
          })}
        />
      </InspectorRow>
      {hands.themes.length === 0 ? null : (
        <InspectorRow label="Theme">
          <ChoiceSelect
            choices={[
              { value: SCREENS_THEME, label: "Same as the screen" },
              ...hands.themes.map((theme) => ({ value: theme, label: partWords(theme) })),
            ]}
            disabled={!mayEdit}
            name="Theme"
            onChoose={(theme) =>
              hands.edit(
                attributeEdit(elements, "data-theme", theme === SCREENS_THEME ? null : theme),
              )
            }
            value={sharedOf(
              elements,
              (element) => element.node.attributes.get("data-theme") ?? SCREENS_THEME,
            )}
          />
        </InspectorRow>
      )}
    </InspectorSection>
  );
}
