/**
 * A text's style, first in its Type: the style it stands in, chosen from a list drawn in the styles
 * themselves; "save as a style" from any text; and where the text departs from its style, a line
 * that says what departs with a press to put it back and one to make the style this (every page
 * that uses it follows).
 */
import { THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignToken } from "@t3tools/shared/design/model";
import {
  readTextStyles,
  textStyleName,
  textStyleWords,
  writeTextStyle,
  type TextStyle,
  type TextStyleProperty,
} from "@t3tools/shared/design/textStyles";
import { CopyCheckIcon, PlusIcon, Undo2Icon } from "lucide-react";
import { useContext, useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";

import { Dot } from "~/components/ui/dot";
import { Input } from "~/components/ui/input";
import {
  Menu,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { SelectButton } from "~/components/ui/select";
import { Text } from "~/components/ui/text";

import { DesignSessionContext, type DesignSessionStore } from "../designSession";
import {
  IconPress,
  InspectorLooksOnly,
  InspectorRow,
  PlainValue,
  type InspectorHands,
} from "./InspectorParts";
import {
  departedOf,
  drawnFamily,
  givenStyleEdits,
  putBackEdit,
  styleFromText,
  styleOfAll,
  styleOfText,
  themeChange,
  writeStyleChange,
} from "./textStyle.logic";

const PROPERTY_WORDS: Readonly<Record<TextStyleProperty, string>> = {
  "font-family": "font",
  "font-weight": "weight",
  "font-size": "size",
  "line-height": "line height",
  "letter-spacing": "letter spacing",
  "text-transform": "case",
};

/** The design's theme while a canvas stands; "" outside one. */
function useThemeText(session: DesignSessionStore | null): string {
  return useSyncExternalStore(
    (changed) => session?.subscribe(changed) ?? (() => undefined),
    () => session?.getState().files.get(THEME_FILE)?.text ?? "",
  );
}

/** A style's name drawn in the style, its size kept to what a list's line holds. */
export function TextStyleName({
  style,
  tokens,
}: {
  readonly style: TextStyle;
  readonly tokens: ReadonlyArray<DesignToken>;
}) {
  const size = Number.parseFloat(style.values["font-size"] ?? "");
  const px = style.values["font-size"]?.endsWith("rem") ? size * 16 : size;
  const look: CSSProperties = {
    fontFamily: drawnFamily(style.values["font-family"], tokens) || undefined,
    fontWeight: drawnFamily(style.values["font-weight"], tokens) || undefined,
    textTransform: (style.values["text-transform"] ?? undefined) as CSSProperties["textTransform"],
    fontSize: Number.isFinite(px) ? `${Math.min(18, Math.max(12, px))}px` : undefined,
    lineHeight: 1.2,
  };
  return (
    <span className="min-w-0 truncate" style={look}>
      {textStyleWords(style.name)}
    </span>
  );
}

export function TextStyleRow({ hands }: { readonly hands: InspectorHands }) {
  const session = useContext(DesignSessionContext);
  const theme = useThemeText(session);
  const styles = useMemo(() => readTextStyles(theme), [theme]);
  const looksOnly = useContext(InspectorLooksOnly);
  const [naming, setNaming] = useState(false);
  const { elements, mayEdit } = hands;
  const current = styleOfAll(elements, styles);
  const style = styles.find((each) => each.name === current) ?? null;
  const departed = style === null ? [] : departedOf(elements, theme, style);
  const single = elements.length === 1 ? elements[0] : undefined;
  if (session === null) return null;
  if (looksOnly) {
    return style === null ? null : (
      <InspectorRow row="type.style">
        <PlainValue>{textStyleWords(style.name)}</PlainValue>
      </InspectorRow>
    );
  }

  const give = (name: string | null) => {
    if (name === current) return;
    hands.edit(givenStyleEdits(elements, theme, name));
  };
  const save = (typed: string) => {
    setNaming(false);
    if (single === undefined) return;
    const name = textStyleName(typed);
    if (name === null) return;
    if (styles.some((each) => each.name === name)) {
      session.getState().say(`There is a text style named ${textStyleWords(name)} already.`);
      return;
    }
    const made = styleOfText(single, name, styles);
    // The new style is in the theme before the text takes its class: one change, one undo.
    hands.change(givenStyleEdits(elements, writeTextStyle(theme, made), name), [
      writeStyleChange(made),
    ]);
  };

  if (naming) {
    return (
      <InspectorRow row="type.style">
        <Input
          aria-label="The new text style's name"
          autoFocus
          onBlur={(event) => save(event.currentTarget.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") setNaming(false);
          }}
          placeholder="Its name: Title, Body small"
          size="field"
        />
      </InspectorRow>
    );
  }

  return (
    <>
      <InspectorRow row="type.style">
        <Menu>
          <MenuTrigger
            disabled={!mayEdit || (styles.length === 0 && current === "")}
            render={<SelectButton aria-label="Text style" size="field" variant="flat" />}
          >
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              {style !== null ? (
                <TextStyleName style={style} tokens={hands.tokens} />
              ) : (
                <span className="truncate text-muted-foreground">
                  {current === null
                    ? "Mixed styles"
                    : styles.length === 0
                      ? "No text styles yet"
                      : "No style"}
                </span>
              )}
              {departed.length > 0 ? (
                <Dot aria-label="Departs from its style" size="sm" tone="info" />
              ) : null}
            </span>
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuRadioGroup
              onValueChange={(value: unknown) => give(value === "" ? null : String(value))}
              value={current ?? undefined}
            >
              {styles.map((each) => (
                <MenuRadioItem closeOnClick key={each.name} value={each.name}>
                  <TextStyleName style={each} tokens={hands.tokens} />
                </MenuRadioItem>
              ))}
              <MenuSeparator />
              <MenuRadioItem closeOnClick value="">
                No style
              </MenuRadioItem>
            </MenuRadioGroup>
          </MenuPopup>
        </Menu>
        {single === undefined ? null : (
          <IconPress
            disabled={!mayEdit}
            icon={<PlusIcon />}
            name="Save as a text style"
            onPress={() => setNaming(true)}
          />
        )}
      </InspectorRow>
      {style === null || departed.length === 0 ? null : (
        <div className="flex min-h-7 items-center gap-1.5">
          <Dot size="sm" tone="info" />
          <Text className="min-w-0 flex-1" truncate variant="meta">
            {textStyleWords(departed.map((property) => PROPERTY_WORDS[property]).join(", "))}
          </Text>
          {single === undefined ? null : (
            <IconPress
              disabled={!mayEdit}
              icon={<CopyCheckIcon />}
              name={`Change ${textStyleWords(style.name)} to this`}
              onPress={() =>
                hands.change(
                  [putBackEdit(elements, departed)],
                  [
                    themeChange((text) =>
                      writeTextStyle(text, styleFromText(single, style, departed, styles)),
                    ),
                  ],
                )
              }
            />
          )}
          <IconPress
            disabled={!mayEdit}
            icon={<Undo2Icon />}
            name={`Put back as ${textStyleWords(style.name)}`}
            onPress={() => hands.edit(putBackEdit(elements, departed))}
          />
        </div>
      )}
    </>
  );
}
