/** How the selection looks: its words, fill, stroke, effects, opacity and whether it shows. */
import type { DesignToken, ScreenEdit } from "@t3tools/shared/design/model";
import { use, useContext } from "react";
import { SHOW_ATTRIBUTE } from "@t3tools/shared/design/compose";
import { partWords } from "@t3tools/shared/design/parts";
import { aliasOf, themedValue } from "@t3tools/shared/design/tokens";
import type { MarkedProperty } from "@t3tools/shared/design/wordMarks";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  ALargeSmallIcon,
  BlendIcon,
  ContrastIcon,
  CaseLowerIcon,
  CaseSensitiveIcon,
  CaseUpperIcon,
  EyeIcon,
  EyeOffIcon,
  MinusIcon,
  PlusIcon,
  SeparatorHorizontalIcon,
  HexagonIcon,
  StarIcon,
  SpaceIcon,
  SquareIcon,
  StrikethroughIcon,
  UnderlineIcon,
  DiamondIcon,
  UnfoldHorizontalIcon,
  UnfoldVerticalIcon,
  UnlinkIcon,
  SquareRoundCornerIcon,
} from "lucide-react";

import { Button } from "~/components/ui/button";
import { ScrubField } from "~/components/ui/scrub-field";
import { MenuTrigger } from "~/components/ui/menu";
import { ratioWords } from "~/components/ui/color.logic";
import { Text } from "~/components/ui/text";
import { keepTextLook } from "../canvas/textLook";
import { lookOnChoice, useFieldChoice } from "../canvas/TextEditor";
import { LinkRow } from "./LinkRow";
import { DesignSessionContext } from "../designSession";

import {
  attributeEdit,
  BLEND_MODES,
  FONT_WEIGHTS,
  fontChoices,
  fontNameOf,
  fontWords,
  hasStroke,
  isHidden,
  sharedOf,
  strokeWidthsOf,
  styleEdit,
  TEXT_ALIGN_NAMES,
  textContrastOf,
  tokenLabel,
  variableOf,
  addPathStrokeEdit,
  addStrokeEdit,
  isDrawn,
  removeStrokeEdit,
} from "./inspector.logic";
import {
  ChoiceSelect,
  Choices,
  ColorProp,
  IconPress,
  InspectorLooksOnly,
  InspectorRow,
  InspectorSection,
  NumberProp,
  PlainValue,
  TogglePress,
  VariableMenu,
  type InspectorHands,
} from "./InspectorParts";
import { FontSelect } from "../fonts/FontSelect";
import { useDesignSession } from "../designSession";
import type { InspectedElement } from "./inspector.logic";
import { drawnGradientEdits, drawnGradientOf } from "./drawnGradient.logic";
import { GradientEditor } from "./GradientEditor";
import { useSides } from "./GeometrySections";
import { shapePoints } from "../canvas/geometry";
import { WordsFollowPress, WordsFollowRow } from "./WordsFollow";
import { TextStyleRow } from "./TextStyleRow";

const TEXT_ALIGNS = [
  { value: "left", label: TEXT_ALIGN_NAMES.left, icon: <AlignLeftIcon /> },
  { value: "center", label: TEXT_ALIGN_NAMES.center, icon: <AlignCenterIcon /> },
  { value: "right", label: TEXT_ALIGN_NAMES.right, icon: <AlignRightIcon /> },
  { value: "justify", label: TEXT_ALIGN_NAMES.justify, icon: <AlignJustifyIcon /> },
] as const;

const TEXT_LINES = [
  { value: "none", label: "No line", icon: <MinusIcon /> },
  { value: "underline", label: "Underline", icon: <UnderlineIcon /> },
  { value: "line-through", label: "Strike through", icon: <StrikethroughIcon /> },
] as const;

const CASES = [
  { value: "none", label: "As typed", icon: <CaseSensitiveIcon /> },
  { value: "uppercase", label: "Upper case", icon: <CaseUpperIcon /> },
  { value: "lowercase", label: "Lower case", icon: <CaseLowerIcon /> },
  { value: "capitalize", label: "Title case", icon: <ALargeSmallIcon /> },
] as const;

/**
 * A line height nobody set follows the size: one the element takes from its parent (20 px from
 * a page's text-sm) or from its old size's class goes as its share of the size, which every later
 * size keeps. One the element sets itself (`leading-7`) stays.
 */
function followingLeading(elements: ReadonlyArray<InspectedElement>): Record<string, string> {
  const unset = elements.every((element) => {
    // A text in a style takes its line height from the style: a size set beside it departs alone.
    if (element.declared["line-height"]?.includes("var(--text-") === true) return false;
    const own = (element.node.attributes.get("class") ?? "")
      .split(/\s+/u)
      .some((token) => token.slice(token.lastIndexOf(":") + 1).startsWith("leading-"));
    return !own && !/(?:^|;)\s*line-height\s*:/u.test(element.node.attributes.get("style") ?? "");
  });
  const first = elements[0];
  if (!unset || first === undefined) return {};
  const line = Number.parseFloat(first.computed["line-height"] ?? "");
  const size = Number.parseFloat(first.computed["font-size"] ?? "");
  if (!Number.isFinite(line) || !Number.isFinite(size) || size <= 0) return {};
  return { "line-height": String(Math.round((line / size) * 100) / 100) };
}

/** The rows of the type whose look goes on part of a text's words. */
const PART_PROPERTIES = ["color", "font-weight", "font-size"] as const;

/** A text's own look, as the panel reads it: what part of its words is set against. */
const ownLookOfText = (element: InspectedElement) => {
  const variable = variableOf(element, "color");
  return {
    color: variable === null ? (element.computed.color ?? "") : `var(${variable})`,
    "font-weight": element.computed["font-weight"] ?? "400",
    "font-size": element.computed["font-size"] ?? "",
  };
};

/**
 * Part of a text's words read as the rows read an element: the text, with what their own elements
 * say (`looksIn`) in place of its own values.
 */
function lookAs(
  holder: InspectedElement,
  look: Partial<Record<MarkedProperty, string>>,
  tokens: ReadonlyArray<DesignToken>,
): InspectedElement {
  const variable = (value: string) => /^var\((--[\w-]+)\)$/u.exec(value)?.[1];
  const drawn = (value: string) => {
    const name = variable(value);
    const token = name === undefined ? undefined : tokens.find((one) => one.name === name);
    return name === undefined ? value : token === undefined ? undefined : themedValue(token, {});
  };
  const computed: Record<string, string> = { ...holder.computed };
  const declared: Record<string, string> = {};
  for (const [property, value] of Object.entries(holder.declared))
    if (value !== undefined) declared[property] = value;
  for (const property of PART_PROPERTIES) {
    const value = look[property];
    if (value === undefined) continue;
    declared[property] = value;
    const shown = drawn(value);
    if (shown !== undefined) computed[property] = shown;
  }
  return { ...holder, computed, declared };
}

export function TypeSection({
  hands: given,
  usedFonts,
}: {
  readonly hands: InspectorHands;
  readonly usedFonts: ReadonlyArray<string>;
}) {
  const session = useContext(DesignSessionContext);
  const choice = useFieldChoice(session);
  const screenOfSelection = useDesignSession((state) =>
    state.selection.kind === "nodes" ? state.selection.screen : null,
  );
  const holder = given.elements.length === 1 ? given.elements[0] : undefined;
  // Part of the open field's words chosen (or only its caret): its colour, weight and size go on
  // those words alone, and read as theirs.
  const part =
    choice !== null && choice.part && holder !== undefined && choice.node === holder.node.id
      ? { choice, holder }
      : null;
  const onPart = (edit: ScreenEdit | ReadonlyArray<ScreenEdit>) => {
    if (part === null || session === null || Array.isArray(edit)) return false;
    const one = edit as ScreenEdit;
    if (one.kind !== "style" || one.when !== undefined) return false;
    const property = PART_PROPERTIES.find((each) => each in one.set);
    if (property === undefined) return false;
    return lookOnChoice(
      session,
      { property, value: one.set[property] ?? null },
      ownLookOfText(part.holder),
    );
  };
  // What the person sets here is the type the next new text starts in.
  const hands: InspectorHands = {
    ...given,
    ...(part === null
      ? {}
      : { elements: part.choice.looks.map((look) => lookAs(part.holder, look, given.tokens)) }),
    edit: (edit, run) => {
      if (onPart(edit)) return;
      if (session !== null) keepTextLook(session, given.elements[0], edit);
      given.edit(edit, run);
    },
    preview: (edit) => given.preview(part !== null && edit !== null ? null : edit),
  };
  const { elements, mayEdit } = hands;
  const fonts = fontChoices(hands.tokens, usedFonts);
  const font = sharedOf(elements, (element) => {
    const variable = variableOf(element, "font-family");
    if (variable !== null) return `var(${variable})`;
    const name = fontNameOf(element.computed["font-family"] ?? "");
    // The system's own stack (`-apple-system, …`) is the one System choice, never its code.
    return (
      fonts.find((choice) => choice.value === name || choice.value === `"${name}"`)?.value ??
      fonts.find((choice) => choice.label === fontWords(name))?.value ??
      name
    );
  });
  // The words on their ground, by the one contrast rule; said only where they fall below AA.
  const contrast = elements.length === 1 && elements[0] ? textContrastOf(elements[0]) : null;
  const decoration = (line: "underline" | "line-through") =>
    elements.every((element) => (element.computed["text-decoration-line"] ?? "").includes(line));
  const align = sharedOf(elements, (element) => {
    const value = element.computed["text-align"] ?? "left";
    return value === "start" ? "left" : value === "end" ? "right" : value;
  });
  const looksOnly = use(InspectorLooksOnly);
  return (
    <InspectorSection actions={<WordsFollowPress hands={hands} />} title="Type">
      <TextStyleRow hands={hands} />
      <WordsFollowRow hands={hands} />
      <InspectorRow row="type.font">
        {/* One who only looks reads the face by its name, as every other value. */}
        {looksOnly ? (
          <PlainValue>
            {font === null
              ? "Mixed"
              : (fonts.find((choice) => choice.value === font)?.label ?? fontWords(font))}
          </PlainValue>
        ) : (
          <FontSelect
            fonts={fonts}
            mayEdit={mayEdit}
            onChoose={(value) => hands.edit(styleEdit(elements, { "font-family": value }))}
            onPreview={(value) =>
              hands.preview(value === null ? null : styleEdit(elements, { "font-family": value }))
            }
            tokens={hands.tokens}
            value={font}
          />
        )}
      </InspectorRow>
      <InspectorRow>
        <ChoiceSelect
          choices={[
            // The design's weights first, as the fonts list its font variables.
            ...hands.tokens
              .filter((token) => token.kind === "number" && token.name.startsWith("--font-weight-"))
              .map((token) => ({ value: `var(${token.name})`, label: tokenLabel(token.name) })),
            ...FONT_WEIGHTS.map(([value, label]) => ({ value, label })),
          ]}
          disabled={!mayEdit}
          name="Weight"
          onChoose={(value) => hands.edit(styleEdit(elements, { "font-weight": value }))}
          value={sharedOf(elements, (element) => {
            // Tailwind's own weights (`font-medium`) are variables too, but not the design's.
            const variable = variableOf(element, "font-weight");
            return variable !== null && hands.tokens.some((token) => token.name === variable)
              ? `var(${variable})`
              : (element.computed["font-weight"] ?? "400");
          })}
        />
        <span className="min-w-0" data-row="type.size">
          <NumberProp
            hands={hands}
            label={null}
            min={1}
            name="Size"
            property="font-size"
            variables="length"
            write={(value) =>
              styleEdit(elements, { "font-size": value, ...followingLeading(elements) })
            }
          />
        </span>
      </InspectorRow>
      <InspectorRow>
        <NumberProp
          hands={hands}
          keywords={["normal"]}
          label={<UnfoldVerticalIcon />}
          min={0}
          name="Line height"
          property="line-height"
          variables="number"
        />
        <NumberProp
          hands={hands}
          keywords={["normal"]}
          label={<UnfoldHorizontalIcon />}
          name="Letter spacing"
          property="letter-spacing"
          read={(element) => {
            const value = element.computed["letter-spacing"] ?? "normal";
            return value === "normal" ? "0px" : value;
          }}
          rest="0px"
        />
      </InspectorRow>
      <InspectorRow apart row="type.align">
        <Choices
          choices={TEXT_ALIGNS}
          disabled={!mayEdit}
          name="Text alignment"
          onChoose={(value) =>
            hands.edit(styleEdit(elements, { "text-align": value === "left" ? null : value }))
          }
          value={TEXT_ALIGNS.find((choice) => choice.value === align)?.value ?? null}
        />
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
      </InspectorRow>
      <InspectorRow>
        <Choices
          choices={TEXT_LINES}
          disabled={!mayEdit}
          name="Lines through the words"
          onChoose={(value) =>
            hands.edit(
              styleEdit(elements, { "text-decoration-line": value === "none" ? null : value }),
            )
          }
          value={
            decoration("underline") && decoration("line-through")
              ? null
              : decoration("underline")
                ? "underline"
                : decoration("line-through")
                  ? "line-through"
                  : "none"
          }
        />
        <span />
      </InspectorRow>
      {
        // Words in a drawing are painted by their fill, which the Fill says: no colour of their own.
        elements.every((element) => isDrawn(element.node.tag)) ? null : (
          <InspectorRow row="type.colour">
            <ColorProp hands={hands} name="Text colour" property="color" />
          </InspectorRow>
        )
      }
      {
        // Where its words lead: a text that writes words, never one that is a link itself (its
        // press says where it goes) nor words a drawing paints.
        session !== null &&
        holder !== undefined &&
        holder.node.typable &&
        holder.node.tag !== "a" &&
        !isDrawn(holder.node.tag) &&
        screenOfSelection !== null ? (
          <LinkRow
            mayEdit={mayEdit}
            node={holder.node.id}
            part={part?.choice ?? null}
            screen={screenOfSelection}
            store={session}
          />
        ) : null
      }
      {contrast === null || contrast.passes ? null : (
        <Text variant="note">
          {`${ratioWords(contrast.ratio)} on what stands behind it: text this size wants ${ratioWords(contrast.needs)} (WCAG AA).`}
        </Text>
      )}
    </InspectorSection>
  );
}

const STROKE_STYLES = [
  { value: "solid", label: "Solid" },
  { value: "dashed", label: "Dashed" },
  { value: "dotted", label: "Dotted" },
] as const;

/** A line's dash and gap as it draws them (`6px, 4px`), a lone dash its own gap. */
const dashOf = (element: InspectedElement): readonly [string, string] => {
  const [dash = "6px", gap = dash] = (element.computed["stroke-dasharray"] ?? "")
    .split(/[\s,]+/u)
    .filter((part) => part !== "" && part !== "none");
  return [dash, gap];
};
const dashNumber = (value: string) => String(Number.parseFloat(value) || 0);

/**
 * A drawn path (a pen's, an icon): its stroke's colour, width and dashes, and its fill, written as
 * the drawing's style (over its attributes, and a variable can stand there); each one's minus
 * leaves it off, as a box's does.
 */
export function PathSection({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const shapes = elements.filter((element) => element.node.attributes.has("data-shape"));
  const filled = elements.every((element) => {
    const fill = element.computed["fill"] ?? "none";
    return fill !== "none" && !/rgba\(.*,\s*0\)$/u.test(fill);
  });
  const stroked = elements.every(
    (element) =>
      (element.computed["stroke"] ?? "none") !== "none" &&
      Number.parseFloat(element.computed["stroke-width"] ?? "1") > 0,
  );
  const dashed = elements.every((element) => {
    const dashes = element.computed["stroke-dasharray"] ?? "none";
    return dashes !== "none" && dashes !== "";
  });
  // A shape painted by one of the drawing's own gradients shows that gradient, and changes it.
  const tree = useDesignSession((s) =>
    s.selection.kind === "nodes" ? s.tree(s.selection.screen) : null,
  );
  const only = elements.length === 1 ? elements[0] : undefined;
  const drawnGradient =
    only === undefined || tree === null
      ? null
      : drawnGradientOf(
          tree,
          only.declared.fill ?? only.node.attributes.get("fill") ?? only.computed["fill"] ?? "",
        );
  return (
    <>
      {shapes.length === elements.length ? <ShapeRows hands={hands} /> : null}
      <InspectorSection
        actions={
          !mayEdit ? undefined : stroked ? (
            <IconPress
              icon={<MinusIcon />}
              name="Remove the stroke"
              onPress={() => hands.edit(styleEdit(elements, { stroke: "none" }))}
            />
          ) : (
            <IconPress
              icon={<PlusIcon />}
              name="Add a stroke"
              onPress={() => hands.edit(addPathStrokeEdit(elements))}
            />
          )
        }
        title="Stroke"
      >
        {stroked ? (
          <>
            <InspectorRow>
              <ColorProp
                hands={hands}
                name="Stroke colour"
                property="stroke"
                write={(value) => styleEdit(elements, { stroke: value })}
              />
            </InspectorRow>
            <InspectorRow>
              <NumberProp
                after={
                  <TogglePress
                    disabled={!mayEdit}
                    icon={<SeparatorHorizontalIcon />}
                    name="Dashed"
                    onPressedChange={(pressed) =>
                      hands.edit(
                        styleEdit(elements, { "stroke-dasharray": pressed ? "6 4" : null }),
                      )
                    }
                    pressed={dashed}
                  />
                }
                hands={hands}
                label={<MinusIcon />}
                min={0}
                name="Stroke width"
                property="stroke-width"
                write={(value) => styleEdit(elements, { "stroke-width": value })}
              />
              <span />
            </InspectorRow>
            {dashed ? (
              // A dash and the gap after it, as a design tool sets them; the line repeats the pair.
              <InspectorRow>
                <NumberProp
                  hands={hands}
                  label="—"
                  min={0}
                  name="Dash length"
                  property="stroke-dasharray"
                  read={(element) => dashOf(element)[0]}
                  write={(value) =>
                    styleEdit(elements, {
                      "stroke-dasharray": `${dashNumber(value)} ${dashNumber(dashOf(elements[0]!)[1])}`,
                    })
                  }
                />
                <NumberProp
                  hands={hands}
                  label={<SpaceIcon />}
                  min={0}
                  name="Gap"
                  property="stroke-dasharray"
                  read={(element) => dashOf(element)[1]}
                  write={(value) =>
                    styleEdit(elements, {
                      "stroke-dasharray": `${dashNumber(dashOf(elements[0]!)[0])} ${dashNumber(value)}`,
                    })
                  }
                />
              </InspectorRow>
            ) : null}
          </>
        ) : null}
      </InspectorSection>
      <InspectorSection
        actions={
          !mayEdit ? undefined : filled ? (
            <IconPress
              icon={<MinusIcon />}
              name="Remove the fill"
              onPress={() => hands.edit(styleEdit(elements, { fill: "none" }))}
            />
          ) : (
            <IconPress
              icon={<PlusIcon />}
              name="Add a fill"
              onPress={() => hands.edit(styleEdit(elements, { fill: "currentColor" }))}
            />
          )
        }
        title="Fill"
      >
        {drawnGradient !== null ? (
          <GradientEditor
            gradient={drawnGradient.gradient}
            onSet={(next, final) => {
              if (final && mayEdit) hands.edit(drawnGradientEdits(drawnGradient, next));
            }}
            swatches={hands.usedColors}
            tokens={hands.tokens}
          />
        ) : filled ? (
          <InspectorRow>
            <ColorProp
              hands={hands}
              name="Fill colour"
              property="fill"
              write={(value) => styleEdit(elements, { fill: value })}
            />
          </InspectorRow>
        ) : null}
      </InspectorSection>
    </>
  );
}

const numbersIn = (text: string) => (text.match(/-?[\d.]+(?:e[-+]?\d+)?/giu) ?? []).map(Number);

/** The box a polygon's points span. */
function pointsBox(points: string) {
  const n = numbersIn(points);
  const xs = n.filter((_, index) => index % 2 === 0);
  const ys = n.filter((_, index) => index % 2 === 1);
  if (xs.length === 0) return null;
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

const movedPoints = (points: string, dx: number, dy: number) => {
  const n = numbersIn(points);
  const out: string[] = [];
  for (let i = 0; i + 1 < n.length; i += 2) {
    out.push(`${Math.round((n[i]! + dx) * 100) / 100},${Math.round((n[i + 1]! + dy) * 100) / 100}`);
  }
  return out.join(" ");
};

/** A joined shape's part: a polygon's or a star's corners, a rectangle's radius. */
export function ShapeSection({ hands }: { readonly hands: InspectorHands }) {
  const { elements } = hands;
  if (elements.every((element) => element.node.attributes.has("data-shape"))) {
    return <ShapeRows hands={hands} />;
  }
  if (elements.every((element) => element.node.tag === "rect"))
    return <RectCorners hands={hands} />;
  return null;
}

/** A joined shape's rectangle: its corners, one radius for all four, as SVG rounds them. */
function RectCorners({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  // Said and written in the page's pixels, whatever the joined shape was resized to.
  const scaleOf = (element: InspectedElement) => {
    const own = Number.parseFloat(element.node.attributes.get("width") ?? "");
    return own > 0 && element.box.width > 0 ? element.box.width / own : 1;
  };
  const radius = sharedOf(elements, (element) =>
    String(
      Math.round(
        Number.parseFloat(element.node.attributes.get("rx") ?? "0") * scaleOf(element) * 100,
      ) / 100,
    ),
  );
  return (
    <InspectorSection title="Shape">
      <InspectorRow>
        <ScrubField
          disabled={!mayEdit}
          label={<SquareRoundCornerIcon />}
          min={0}
          name="Corner radius"
          onPreview={(value) => {
            if (value === null) {
              hands.preview(null);
              return;
            }
            const next = Math.max(0, Number.parseFloat(value) || 0);
            const [first] = elements;
            if (first === undefined) return;
            hands.preview(
              attributeEdit(
                elements,
                "rx",
                String(Math.round((next / scaleOf(first)) * 100) / 100),
              ),
            );
          }}
          onCommit={(value) => {
            const next = Math.max(0, Number.parseFloat(value) || 0);
            hands.edit(
              elements.flatMap((element) => {
                const own = Math.round((next / scaleOf(element)) * 100) / 100;
                return [
                  attributeEdit([element], "rx", own === 0 ? null : String(own)),
                  attributeEdit([element], "ry", null),
                ];
              }),
            );
          }}
          unit=""
          value={radius}
        />
        <span />
      </InspectorRow>
    </InspectorSection>
  );
}

/**
 * A polygon's or a star's own count of corners, and a star's inner reach (how far out its inner
 * corners stand, 0 to 100 %): the drawing keeps them and its points follow, as one change.
 */
function ShapeRows({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const stars = elements.every((element) => element.node.attributes.get("data-shape") === "star");
  const corners = sharedOf(
    elements,
    (element) => element.node.attributes.get("data-corners") ?? "5",
  );
  const inner = sharedOf(elements, (element) => element.node.attributes.get("data-inner") ?? "0.5");
  const reshape = (next: { readonly corners?: number; readonly inner?: number }) =>
    hands.edit(
      elements.flatMap((element) => {
        // A drawing of one polygon, or a polygon that is a joined shape's part: its points span
        // the box they span now, in its own units.
        const part = element.node.tag === "polygon";
        const polygon = part ? element.node.id : element.node.children[0];
        const own = part ? pointsBox(element.node.attributes.get("points") ?? "") : null;
        const box = part
          ? [own?.x ?? 0, own?.y ?? 0, own?.width ?? Number.NaN, own?.height ?? Number.NaN]
          : (element.node.attributes.get("viewBox") ?? "").split(/\s+/u).map(Number);
        const width = box[2] ?? element.box.width;
        const height = box[3] ?? element.box.height;
        const count = next.corners ?? Number(element.node.attributes.get("data-corners") ?? 5);
        const star = element.node.attributes.get("data-shape") === "star";
        const reach = star
          ? (next.inner ?? Number(element.node.attributes.get("data-inner") ?? 0.5))
          : null;
        if (polygon === undefined || !Number.isFinite(width) || !Number.isFinite(height)) return [];
        return [
          attributeEdit([element], "data-corners", String(Math.max(3, Math.round(count)))),
          ...(reach === null ? [] : [attributeEdit([element], "data-inner", String(reach))]),
          {
            kind: "attribute" as const,
            nodes: [polygon],
            name: "points",
            value: part
              ? movedPoints(shapePoints(width, height, count, reach), box[0] ?? 0, box[1] ?? 0)
              : shapePoints(width, height, count, reach),
          },
        ];
      }),
    );
  return (
    <InspectorSection title="Shape">
      <InspectorRow>
        <ScrubField
          disabled={!mayEdit}
          label={<HexagonIcon />}
          max={60}
          min={3}
          name="Corners"
          onCommit={(value) => reshape({ corners: Number.parseFloat(value) })}
          unit=""
          value={corners}
        />
        {stars ? (
          <ScrubField
            disabled={!mayEdit}
            label={<StarIcon />}
            max={100}
            min={0}
            name="How far out the inner corners stand"
            onCommit={(value) => reshape({ inner: Number.parseFloat(value) / 100 })}
            unit="%"
            value={inner === null ? null : `${Math.round(Number(inner) * 100)}%`}
          />
        ) : (
          <span />
        )}
      </InspectorRow>
    </InspectorSection>
  );
}

export function StrokeSection({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const has = elements.every(hasStroke);
  const width = useSides(hands, "stroke");
  const looksOnly = use(InspectorLooksOnly);
  const style = sharedOf(elements, (element) => {
    const own = element.computed["border-top-style"] ?? "solid";
    return STROKE_STYLES.find((choice) => choice.value === own)?.value ?? "solid";
  });
  // One who only looks reads the width on one line: one number, or each side's after its letter.
  const widths = sharedOf(elements, (element) =>
    strokeWidthsOf(element)
      .map((side) => side.replace(/px$/u, ""))
      .join(" "),
  );
  const widthWords =
    widths === null
      ? "Mixed"
      : new Set(widths.split(" ")).size === 1
        ? widths.split(" ")[0]!
        : widths
            .split(" ")
            .map((side, index) => `${"TRBL"[index]!} ${side}`)
            .join("  ");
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
          <InspectorRow>
            <ColorProp
              hands={hands}
              name="Stroke colour"
              property="border-top-color"
              write={(value) => styleEdit(elements, { "border-color": value })}
            />
          </InspectorRow>
          {looksOnly ? (
            <InspectorRow>
              <PlainValue label={<SquareIcon />}>{widthWords}</PlainValue>
              <PlainValue>
                {STROKE_STYLES.find((choice) => choice.value === style)?.label ?? "Mixed"}
              </PlainValue>
            </InspectorRow>
          ) : (
            <>
              <InspectorRow>
                {width.all}
                <ChoiceSelect
                  choices={STROKE_STYLES}
                  disabled={!mayEdit}
                  name="Stroke style"
                  onChoose={(value) => hands.edit(styleEdit(elements, { "border-style": value }))}
                  value={style}
                />
              </InspectorRow>
              {width.each ? <InspectorRow>{width.four}</InspectorRow> : null}
            </>
          )}
        </>
      ) : null}
    </InspectorSection>
  );
}

const SCREENS_THEME = "(screen)";

export function LayerSection({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const hidden = elements.every(isHidden);
  // Shown only while a switch variable is on: the theme shown decides, as for a followed variant.
  const switches = hands.tokens.filter((token) => token.kind === "switch");
  const shownBy = sharedOf(elements, (element) => {
    const said = element.node.attributes.get(SHOW_ATTRIBUTE);
    return said === undefined ? null : aliasOf(said);
  });
  const showWhile = (name: string | null) =>
    hands.edit(attributeEdit(elements, SHOW_ATTRIBUTE, name === null ? null : `var(${name})`));
  return (
    <InspectorSection
      actions={
        <>
          {switches.length === 0 || !mayEdit || shownBy !== null ? null : (
            <VariableMenu
              onPick={(token) => showWhile(token.name)}
              tokens={switches}
              trigger={
                <MenuTrigger
                  render={
                    <Button
                      aria-label="Show while a variable is on"
                      size="icon-xs"
                      variant="ghost"
                    />
                  }
                >
                  <DiamondIcon />
                </MenuTrigger>
              }
            />
          )}
          <TogglePress
            disabled={!mayEdit}
            icon={hidden ? <EyeOffIcon /> : <EyeIcon />}
            name={hidden ? "Show" : "Hide"}
            onPressedChange={(pressed) =>
              hands.edit(attributeEdit(elements, "hidden", pressed ? "" : null))
            }
            pressed={hidden}
          />
        </>
      }
      title="Layer"
    >
      {shownBy === null ? null : (
        <InspectorRow>
          <Text className="min-w-0 flex-1" truncate variant="meta">
            Shown while {tokenLabel(shownBy)} is on
          </Text>
          <IconPress
            disabled={!mayEdit}
            icon={<UnlinkIcon />}
            name="Detach the variable"
            onPress={() => showWhile(null)}
          />
        </InspectorRow>
      )}
      <InspectorRow>
        <NumberProp
          hands={hands}
          label={<ContrastIcon />}
          max={100}
          min={0}
          name="Opacity"
          property="opacity"
          read={(element) =>
            `${Math.round(Number.parseFloat(element.computed.opacity ?? "1") * 100)}%`
          }
          rest="100%"
          unit="%"
          variables="number"
          write={(value): ScreenEdit => {
            // A number variable is its fraction already: written as it is.
            if (value.startsWith("var(")) return styleEdit(elements, { opacity: value });
            const percent = Number.parseFloat(value);
            return styleEdit(elements, {
              opacity: percent >= 100 ? null : String(percent / 100),
            });
          }}
        />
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
          rest="normal"
          sign={<BlendIcon />}
          value={sharedOf(elements, (element) => {
            const mode = element.computed["mix-blend-mode"] ?? "normal";
            return BLEND_MODES.find((each) => each === mode) ?? "normal";
          })}
        />
      </InspectorRow>
      {hands.themes.length === 0 ? null : (
        <InspectorRow>
          <ChoiceSelect
            choices={[
              { value: SCREENS_THEME, label: "Same as the page" },
              ...hands.themes.map((theme) => ({ value: theme, label: partWords(theme) })),
            ]}
            disabled={!mayEdit}
            name="Theme"
            onChoose={(theme) =>
              hands.edit(
                attributeEdit(elements, "data-theme", theme === SCREENS_THEME ? null : theme),
              )
            }
            rest={SCREENS_THEME}
            word="Theme"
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
