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
  SpaceIcon,
  StrikethroughIcon,
  UnderlineIcon,
} from "lucide-react";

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
