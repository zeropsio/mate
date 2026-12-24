/**
 * A selected text and the design's text styles: which one it stands in, where it departs from it,
 * and the changes that give it one, put it back, make the style what the text shows, or save the
 * text's look as a new one. Each is one change of the page and the theme together.
 */
import { THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignToken, ScreenEdit } from "@t3tools/shared/design/model";
import {
  departuresOf,
  readTextStyles,
  TEXT_STYLE_PROPERTIES,
  textStyleOn,
  withTextStyle,
  writeTextStyle,
  type TextStyle,
  type TextStyleProperty,
} from "@t3tools/shared/design/textStyles";
import { aliasOf } from "@t3tools/shared/design/tokens";

import type { FileChange } from "../designSession";
import { variableOf, type InspectedElement } from "./inspector.logic";

const classesOf = (element: InspectedElement) => element.node.attributes.get("class") ?? "";

/** The style every one of the elements stands in: "" for none, null where they differ. */
export function styleOfAll(
  elements: ReadonlyArray<InspectedElement>,
  styles: ReadonlyArray<TextStyle>,
): string | null {
  const names = new Set(
    elements.map((element) => textStyleOn(classesOf(element), styles)?.name ?? ""),
  );
  return names.size === 1 ? [...names][0]! : null;
}

/** What any of the elements sets itself beside the style, in the inspector's order. */
export function departedOf(
  elements: ReadonlyArray<InspectedElement>,
  theme: string,
  style: TextStyle,
): ReadonlyArray<TextStyleProperty> {
  const found = new Set(
    elements.flatMap((element) =>
      departuresOf(classesOf(element), element.node.attributes.get("style") ?? "", theme, style),
    ),
  );
  return TEXT_STYLE_PROPERTIES.filter((property) => found.has(property));
}

/** Each element in the style `name` (null: none, its look kept as its own): one edit each. */
export function givenStyleEdits(
  elements: ReadonlyArray<InspectedElement>,
  theme: string,
  name: string | null,
): ReadonlyArray<ScreenEdit> {
  return elements.flatMap((element) => {
    const next = withTextStyle(classesOf(element), theme, name);
    return next === classesOf(element)
      ? []
      : [
          {
            kind: "attribute" as const,
            nodes: [element.node.id],
            name: "class",
            value: next === "" ? null : next,
          },
        ];
  });
}

/** The values the elements set beside their style taken away: they stand as the style is. */
export function putBackEdit(
  elements: ReadonlyArray<InspectedElement>,
  departed: ReadonlyArray<TextStyleProperty>,
): ScreenEdit {
  return {
    kind: "style",
    nodes: elements.map((element) => element.node.id),
    set: Object.fromEntries(departed.map((property) => [property, null])),
  };
}

const round = (value: number, places: number) => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

/**
 * One value of a text as a style keeps it: a face by its variable when it has one, a line height
 * as its share of the size and a letter spacing in em, so both follow a size changed later.
 */
export function lookValue(
  element: InspectedElement,
  property: TextStyleProperty,
  styles: ReadonlyArray<TextStyle>,
): string | null {
  const computed = element.computed[property] ?? "";
  const size = Number.parseFloat(element.computed["font-size"] ?? "");
  switch (property) {
    case "font-family": {
      const variable = variableOf(element, "font-family");
      // Another style's face is that style's value, never a pointer at its variable.
      const style = /^--text-(.+)--font-family$/u.exec(variable ?? "")?.[1];
      if (style !== undefined)
        return styles.find((each) => each.name === style)?.values["font-family"] ?? null;
      return variable !== null ? `var(${variable})` : computed || null;
    }
    case "font-size":
      return computed || null;
    case "line-height": {
      const line = Number.parseFloat(computed);
      return Number.isFinite(line) && size > 0 ? String(round(line / size, 2)) : null;
    }
    case "letter-spacing": {
      const spacing = Number.parseFloat(computed);
      return Number.isFinite(spacing) && spacing !== 0 && size > 0
        ? `${round(spacing / size, 3)}em`
        : null;
    }
    case "text-transform":
      return computed === "" || computed === "none" ? null : computed;
    case "font-weight":
      return computed || null;
  }
}

/** The theme's text, changed as one file change of the design's. */
export const themeChange = (apply: (theme: string) => string): FileChange => ({
  file: THEME_FILE,
  apply: (text) => apply(text ?? ""),
  refused: "The theme could not be saved.",
});

/** The style made what the element shows where it departs, every page following. */
export function styleFromText(
  element: InspectedElement,
  style: TextStyle,
  departed: ReadonlyArray<TextStyleProperty>,
  styles: ReadonlyArray<TextStyle>,
): TextStyle {
  const values = { ...style.values };
  for (const property of departed) values[property] = lookValue(element, property, styles);
  return { ...style, values };
}

/** A new style named `name` holding how the element looks now. */
export function styleOfText(
  element: InspectedElement,
  name: string,
  styles: ReadonlyArray<TextStyle>,
): TextStyle {
  return {
    name,
    values: Object.fromEntries(
      TEXT_STYLE_PROPERTIES.map((property) => [property, lookValue(element, property, styles)]),
    ) as TextStyle["values"],
  };
}

/** The theme with a style written: one change of it. */
export const writeStyleChange = (style: TextStyle): FileChange =>
  themeChange((theme) => writeTextStyle(theme, style));

/** A style's face as the app's own document can draw it: its variables followed to their value. */
export function drawnFamily(value: string | null, tokens: ReadonlyArray<DesignToken>): string {
  let family = value ?? "";
  for (let hops = 0; hops < 8; hops++) {
    const target = aliasOf(family);
    if (target === null) break;
    family = tokens.find((token) => token.name === target)?.value ?? "";
  }
  return family;
}
