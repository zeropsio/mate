/**
 * The selection's effects: drop and inner shadows (as many as it has), a layer blur, a background
 * blur or glass, grain, a fade, a clip by shape, and the effects that work on what it shows (ripple,
 * halftone…). Each a row with its own amount and a minus.
 */
import type { ScreenEdit } from "@t3tools/shared/design/model";
import { nodeSource } from "@t3tools/shared/design/tree";
import { isMaskGroup } from "@t3tools/shared/design/naming";
import { GRAIN_ATTRIBUTE, inputAttribute } from "@t3tools/shared/design/shaders/code";
import {
  EFFECT_ATTRIBUTE,
  EFFECTS,
  effectsOf,
  type Effect,
} from "@t3tools/shared/design/shaders/effects";
import { MinusIcon, PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { useContext, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { FieldBar, FieldBarPress } from "~/components/ui/field-bar";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { ScrubField } from "~/components/ui/scrub-field";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import {
  readBlur,
  readShadows,
  writeBlur,
  writeShadows,
  type Shadow,
} from "../inspector/css.logic";
import { attributeEdit, hasStroke, sharedOf, styleEdit } from "../inspector/inspector.logic";
import {
  ChoiceSelect,
  IconPress,
  InspectorRow,
  InspectorSection,
  PlainValue,
  type InspectorHands,
} from "../inspector/InspectorParts";
import {
  CLIP_SHAPES,
  FADE_SIDES,
  GLASS_EDGE,
  GLASS_TINT,
  readClip,
  readFade,
  readGlass,
  writeFade,
  writeGlass,
  type FadeSide,
  isShadowHolder,
  maskedShadowEdits,
  type ShadowPlace,
  masksItself,
  readDropShadows,
} from "./effects.logic";
import { CodeInputs } from "./CodeParts";
import { DesignSessionContext } from "../designSession";
import { readCrop } from "./crop.logic";
import { usePaint } from "./paintDesign";

const SHADOW = "rgb(0 0 0 / 15%)";

const SIDE_NAMES: Readonly<Record<FadeSide, string>> = {
  bottom: "Bottom",
  top: "Top",
  left: "Left",
  right: "Right",
  edges: "Edges",
};

export function PaintEffects({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const design = usePaint();
  const session = useContext(DesignSessionContext);
  const first = elements[0];
  const same = sharedOf(elements, (element) =>
    [
      element.computed["box-shadow"],
      element.computed.filter,
      element.computed["backdrop-filter"],
      element.computed["mask-image"],
      element.computed["clip-path"],
      element.node.attributes.get(GRAIN_ATTRIBUTE) ?? "",
      element.node.attributes.get(EFFECT_ATTRIBUTE) ?? "",
    ].join("|"),
  );
  if (first === undefined) return null;
  // A masked or clipped element's own mask would clip its shadow: its shadows stand on a wrapper
  // around it (`effects.logic.ts`), read here whether the element or its wrapper is selected.
  const isHolder = elements.length === 1 && isShadowHolder(first.node);
  const masked = elements.length === 1 && (isHolder || masksItself(first.computed));
  const holderFilter = isHolder
    ? (first.computed.filter ?? "none")
    : (first.parent?.filter ?? "none");
  const holder = isHolder
    ? first.node.id
    : masked && /drop-shadow\(/u.test(holderFilter)
      ? first.node.parent
      : null;
  const maskedId = isHolder ? (first.node.children[0] ?? first.node.id) : first.node.id;
  const shadows = masked
    ? readDropShadows(holder === null ? "none" : holderFilter)
    : readShadows(first.computed["box-shadow"] ?? "none");
  const filter = first.computed.filter ?? "none";
  const backdrop = first.computed["backdrop-filter"] ?? "none";
  const blur = readBlur(filter);
  const glass = readGlass(backdrop);
  const backdropBlur = glass === null ? readBlur(backdrop) : null;
  const grain = Number.parseFloat(first.node.attributes.get(GRAIN_ATTRIBUTE) ?? "");
  const shown = effectsOf(first.node.attributes.get(EFFECT_ATTRIBUTE));
  const ids = elements.map((element) => element.node.id);
  const setEffects = (next: ReadonlyArray<Effect>) =>
    hands.edit(
      attributeEdit(
        elements,
        EFFECT_ATTRIBUTE,
        next.length === 0 ? null : next.map((effect) => effect.id).join(" "),
      ),
    );
  /** Takes an effect off, its own inputs with it. */
  const removeEffect = (effect: Effect) =>
    design.change([
      ...effect.inputs.map((input) => ({
        kind: "attribute" as const,
        nodes: ids,
        name: inputAttribute(input.name),
        value: null,
      })),
      {
        kind: "attribute",
        nodes: ids,
        name: EFFECT_ATTRIBUTE,
        value:
          shown
            .filter((each) => each.id !== effect.id)
            .map((each) => each.id)
            .join(" ") || null,
      },
    ]);
  const fade = readFade(first.computed["mask-image"] ?? "none");
  // A cropped picture's inset is its crop, shown in Fill: no clip of its own.
  const cropped =
    readCrop(first.computed.scale, first.computed["transform-origin"], first.box) !== null;
  // A mask group's clip is its mask's outline: no clip of its own to choose (2/19).
  const masks = elements.every((element) =>
    isMaskGroup(element.node, (node) => hands.nodeOf?.(node)),
  );
  const clip = cropped || masks ? null : readClip(first.computed["clip-path"] ?? "none");

  /** Where the masked element and its wrapper stand in the file, read when a shadow changes. */
  const shadowPlace = (): ShadowPlace | null => {
    if (!masked || session === null) return null;
    const now = session.getState();
    const selection = now.selection;
    if (selection.kind !== "nodes") return null;
    const tree = now.tree(selection.screen);
    const text = now.files.get(selection.screen)?.text;
    if (!tree || text === undefined) return null;
    const standing = holder ?? maskedId;
    const parentId = tree.nodes.get(standing)?.parent;
    const parent = parentId == null ? undefined : tree.nodes.get(parentId);
    if (!parent) return null;
    return {
      element: maskedId,
      holder,
      parent: parent.id,
      index: parent.children.indexOf(standing),
      markup: nodeSource(text, tree, maskedId).trim(),
      holderClasses: holder === null ? "" : (tree.nodes.get(holder)?.attributes.get("class") ?? ""),
    };
  };
  const setShadows = (next: ReadonlyArray<Shadow>): ScreenEdit | ReadonlyArray<ScreenEdit> =>
    masked
      ? (() => {
          const at = shadowPlace();
          return at === null ? [] : maskedShadowEdits(at, next);
        })()
      : styleEdit(elements, { "box-shadow": writeShadows(next) });
  /** Writes shadows; a wrapper just made is selected by the edit, so the masked one is again. */
  const putShadows = (next: ReadonlyArray<Shadow>) => {
    const made = masked && holder === null && next.some((shadow) => !shadow.inset);
    hands.edit(setShadows(next));
    if (made && session !== null) {
      const now = session.getState();
      const selection = now.selection;
      if (selection.kind !== "nodes") return;
      const wrapper = now.tree(selection.screen)?.nodes.get(selection.nodes[0] ?? "");
      const inner = wrapper?.children[0];
      if (inner !== undefined)
        now.select({ kind: "nodes", screen: selection.screen, nodes: [inner] });
    }
  };
  /** A shadow scrubbed: shown on the wrapper that stands already; nothing while none does. */
  const previewShadows = (next: ReadonlyArray<Shadow>) => {
    const edits = setShadows(next);
    if (!Array.isArray(edits)) hands.preview(edits as ScreenEdit);
    else hands.preview(holder === null ? null : (edits[0] ?? null));
  };
  const setBlur = (amount: number | null) =>
    styleEdit(elements, { filter: writeBlur(filter, amount) });
  const setBackdrop = (amount: number | null) =>
    styleEdit(elements, { "backdrop-filter": writeBlur(backdrop, amount) });
  const newShadow = (inset: boolean): Shadow => ({
    inset,
    x: 0,
    y: inset ? 2 : 4,
    blur: inset ? 4 : 12,
    spread: 0,
    color: SHADOW,
  });
  const addGlass = () => {
    const tinted = elements.every(
      (element) =>
        !/^(transparent|rgba\(0, 0, 0, 0\))$/u.test(
          element.computed["background-color"] ?? "transparent",
        ),
    );
    hands.edit(
      styleEdit(elements, {
        "backdrop-filter": writeGlass(16),
        ...(tinted ? {} : { "background-color": GLASS_TINT }),
        ...(shadows.some((shadow) => shadow.inset)
          ? {}
          : {
              "box-shadow": `${GLASS_EDGE}${shadows.length > 0 ? `, ${writeShadows(shadows)}` : ""}`,
            }),
        ...(elements.every(hasStroke) ? {} : { border: "1px solid rgb(255 255 255 / 0.22)" }),
      }),
    );
  };
  const amount = (
    key: string,
    label: string,
    value: string,
    onCommit: (value: number) => void,
    onPreview: ((value: number | null) => void) | null,
    onRemove: () => void,
    options: { readonly max?: number; readonly unit?: string } = {},
  ) =>
    !mayEdit ? (
      <InspectorRow key={key} label={label}>
        <PlainValue>{value.replace(/px$/u, "")}</PlainValue>
      </InspectorRow>
    ) : (
      <InspectorRow key={key}>
        <FieldBar>
          <span className="shrink-0 ps-2 text-muted-foreground">{label}</span>
          <ScrubField
            bare
            disabled={!mayEdit}
            label={null}
            min={0}
            name={label}
            onCommit={(next) => onCommit(Number.parseFloat(next))}
            {...(onPreview === null
              ? {}
              : {
                  onPreview: (next: string | null) =>
                    onPreview(next === null ? null : Number.parseFloat(next)),
                })}
            value={value}
            {...(options.max === undefined ? {} : { max: options.max })}
            {...(options.unit === undefined ? {} : { unit: options.unit })}
          />
          <IconPress
            disabled={!mayEdit}
            icon={<MinusIcon />}
            name={`Remove the ${label.toLowerCase()}`}
            onPress={onRemove}
          />
        </FieldBar>
      </InspectorRow>
    );

  return (
    <InspectorSection
      actions={
        mayEdit ? (
          <Menu>
            <Tooltip>
              <TooltipTrigger
                render={
                  <MenuTrigger
                    render={<Button aria-label="Add an effect" size="icon-xs" variant="ghost" />}
                  />
                }
              >
                <PlusIcon />
              </TooltipTrigger>
              <TooltipPopup>Add an effect</TooltipPopup>
            </Tooltip>
            <MenuPopup align="end">
              <MenuItem onClick={() => putShadows([...shadows, newShadow(false)])}>
                Drop shadow
              </MenuItem>
              <MenuItem disabled={masked} onClick={() => putShadows([...shadows, newShadow(true)])}>
                Inner shadow
              </MenuItem>
              <MenuItem disabled={blur !== null} onClick={() => hands.edit(setBlur(4))}>
                Layer blur
              </MenuItem>
              <MenuItem
                disabled={backdropBlur !== null || glass !== null}
                onClick={() => hands.edit(setBackdrop(12))}
              >
                Background blur
              </MenuItem>
              <MenuItem disabled={glass !== null} onClick={addGlass}>
                Glass
              </MenuItem>
              <MenuItem
                disabled={Number.isFinite(grain)}
                onClick={() => hands.edit(attributeEdit(elements, GRAIN_ATTRIBUTE, "0.15"))}
              >
                Grain
              </MenuItem>
              <MenuItem
                disabled={fade !== null}
                onClick={() =>
                  hands.edit(
                    styleEdit(elements, { "mask-image": writeFade({ side: "bottom", from: 60 }) }),
                  )
                }
              >
                Fade
              </MenuItem>
              <MenuItem
                disabled={clip !== null}
                onClick={() => hands.edit(styleEdit(elements, { "clip-path": CLIP_SHAPES[0].css }))}
              >
                Clip to a shape
              </MenuItem>
              {EFFECTS.map((effect) => (
                <MenuItem
                  disabled={shown.some((each) => each.id === effect.id)}
                  key={effect.id}
                  onClick={() => setEffects([...shown, effect])}
                >
                  {effect.name}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        ) : undefined
      }
      title="Effects"
    >
      {same === null ? <Text variant="meta">Mixed: each has its own effects</Text> : null}
      {same === null
        ? null
        : shadows.map((shadow, index) => (
            <InspectorRow
              key={`shadow-${index}`}
              {...(mayEdit ? {} : { label: shadow.inset ? "Inner" : "Shadow" })}
            >
              <ShadowProp
                word={shadow.inset ? "Inner" : "Shadow"}
                end={
                  <IconPress
                    disabled={!mayEdit}
                    icon={<MinusIcon />}
                    name={`Remove the ${shadow.inset ? "inner shadow" : "shadow"}`}
                    onPress={() => putShadows(shadows.filter((_, at) => at !== index))}
                  />
                }
                disabled={!mayEdit}
                hands={hands}
                onSet={(next, final) => {
                  const all = shadows.map((each, at) => (at === index ? next : each));
                  if (final) putShadows(all);
                  else previewShadows(all);
                }}
                shadow={shadow}
              />
            </InspectorRow>
          ))}
      {same === null || blur === null
        ? null
        : amount(
            "blur",
            "Blur",
            `${blur}px`,
            (value) => hands.edit(setBlur(value)),
            (value) => hands.preview(value === null ? null : setBlur(value)),
            () => hands.edit(setBlur(null)),
          )}
      {same === null || backdropBlur === null
        ? null
        : amount(
            "backdrop",
            "Backdrop",
            `${backdropBlur}px`,
            (value) => hands.edit(setBackdrop(value)),
            (value) => hands.preview(value === null ? null : setBackdrop(value)),
            () => hands.edit(setBackdrop(null)),
          )}
      {same === null || glass === null
        ? null
        : amount(
            "glass",
            "Glass",
            `${glass}px`,
            (value) => hands.edit(styleEdit(elements, { "backdrop-filter": writeGlass(value) })),
            (value) =>
              hands.preview(
                value === null
                  ? null
                  : styleEdit(elements, { "backdrop-filter": writeGlass(value) }),
              ),
            () => hands.edit(styleEdit(elements, { "backdrop-filter": null })),
          )}
      {same === null || !Number.isFinite(grain)
        ? null
        : amount(
            "grain",
            "Grain",
            `${Math.round(grain * 100)}%`,
            (value) =>
              hands.edit(attributeEdit(elements, GRAIN_ATTRIBUTE, String(Math.round(value) / 100))),
            null,
            () => hands.edit(attributeEdit(elements, GRAIN_ATTRIBUTE, null)),
            { max: 100, unit: "%" },
          )}
      {same === null
        ? null
        : shown.map((effect) => (
            <div className="contents" key={effect.id}>
              <InspectorRow>
                <FieldBar>
                  <span className="min-w-0 flex-1 truncate ps-2">{effect.name}</span>
                  <IconPress
                    disabled={!mayEdit}
                    icon={<MinusIcon />}
                    name={`Remove the ${effect.name.toLowerCase()}`}
                    onPress={() => removeEffect(effect)}
                  />
                </FieldBar>
              </InspectorRow>
              <CodeInputs
                elements={elements}
                inputs={effect.inputs}
                mayEdit={mayEdit}
                onPreview={(input, value) =>
                  hands.preview(
                    value === null
                      ? null
                      : attributeEdit(elements, inputAttribute(input.name), value),
                  )
                }
                onSet={(input, value) =>
                  hands.edit(attributeEdit(elements, inputAttribute(input.name), value))
                }
                tokens={hands.tokens}
                usedColors={hands.usedColors}
              />
            </div>
          ))}
      {same === null || fade === null ? null : (
        <InspectorRow>
          <FieldBar>
            <span className="shrink-0 ps-2 text-muted-foreground">Fade</span>
            <span className="min-w-0 flex-1">
              <ChoiceSelect
                bare
                choices={FADE_SIDES.map((side) => ({ value: side, label: SIDE_NAMES[side] }))}
                disabled={!mayEdit}
                name="Fade toward"
                onChoose={(side) =>
                  hands.edit(styleEdit(elements, { "mask-image": writeFade({ ...fade, side }) }))
                }
                value={fade.side}
              />
            </span>
            <span className="w-11 shrink-0">
              <ScrubField
                bare
                disabled={!mayEdit}
                label={null}
                max={99}
                min={0}
                name="Fade begins at"
                onCommit={(value) =>
                  hands.edit(
                    styleEdit(elements, {
                      "mask-image": writeFade({ ...fade, from: Number.parseFloat(value) }),
                    }),
                  )
                }
                onPreview={(value) =>
                  hands.preview(
                    value === null
                      ? null
                      : styleEdit(elements, {
                          "mask-image": writeFade({ ...fade, from: Number.parseFloat(value) }),
                        }),
                  )
                }
                unit="%"
                value={`${Math.round(fade.from)}%`}
              />
            </span>
            <IconPress
              disabled={!mayEdit}
              icon={<MinusIcon />}
              name="Remove the fade"
              onPress={() => hands.edit(styleEdit(elements, { "mask-image": null }))}
            />
          </FieldBar>
        </InspectorRow>
      )}
      {same === null || clip === null ? null : (
        <InspectorRow>
          <FieldBar>
            <span className="shrink-0 ps-2 text-muted-foreground">Clip</span>
            <span className="min-w-0 flex-1">
              <ChoiceSelect
                bare
                choices={[
                  ...CLIP_SHAPES.map((shape) => ({ value: shape.value, label: shape.label })),
                  ...(clip === "custom" ? [{ value: "custom" as const, label: "As written" }] : []),
                ]}
                disabled={!mayEdit}
                name="Clip shape"
                onChoose={(value) => {
                  const shape = CLIP_SHAPES.find((each) => each.value === value);
                  if (shape) hands.edit(styleEdit(elements, { "clip-path": shape.css }));
                }}
                value={clip}
              />
            </span>
            <IconPress
              disabled={!mayEdit}
              icon={<MinusIcon />}
              name="Remove the clip"
              onPress={() => hands.edit(styleEdit(elements, { "clip-path": null }))}
            />
          </FieldBar>
        </InspectorRow>
      )}
    </InspectorSection>
  );
}

/** A shadow's swatch and offsets; its press opens all of it: offsets, blur, spread, colour. */
function ShadowProp({
  hands,
  word,
  end,
  shadow,
  disabled,
  onSet,
}: {
  readonly hands: InspectorHands;
  /** What it is, in quiet ink at its bar's start, and the bar's own press at its end. */
  readonly word: string;
  readonly end: ReactNode;
  readonly shadow: Shadow;
  readonly disabled: boolean;
  readonly onSet: (shadow: Shadow, final: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  // One who only looks reads it as it is written down: its colour, its offsets, its blur.
  if (disabled) {
    return (
      <PlainValue label={<ColorSwatch value={shadow.color} />}>
        {shadow.x}, {shadow.y} · {shadow.blur}
      </PlainValue>
    );
  }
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
    <FieldBar>
      <span className="shrink-0 ps-2 text-muted-foreground">{word}</span>
      <Popover
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) hands.preview(null);
        }}
        open={open}
      >
        <PopoverTrigger disabled={disabled} render={<FieldBarPress aria-label={word} />}>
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
      {end}
    </FieldBar>
  );
}

/** No theme of its own: a choice like the others, so it reads as one (an empty value reads as unset). */
