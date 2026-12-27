/**
 * What the properties column says with nothing in hand: the design itself. Its colours as
 * swatches, in each of its themes, and its faces in their own letters. They are the design's
 * variables: a colour changed here changes everywhere it is used, in one step that Undo takes
 * back. One who only looks reads the same, with nothing to press.
 */
import { fontStackWith } from "@t3tools/shared/design/fonts";
import { THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignToken } from "@t3tools/shared/design/model";
import { baseThemeWords, readTokens, themeAxes } from "@t3tools/shared/design/tokens";
import { useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { ComboboxTrigger } from "~/components/ui/combobox";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { sampleFamily } from "../fonts/designFonts";
import { FontSelect } from "../fonts/FontSelect";
import { useDesignFontFaces } from "../fonts/useDesignFontFaces";
import { valueChange } from "../system/variables.logic";
import { fontChoices, tokenLabel } from "./inspector.logic";
import { InspectorSection } from "./InspectorParts";

/** A theme's name as a person reads it: `dark` is Dark. */
const themeWords = (theme: string) => theme.charAt(0).toUpperCase() + theme.slice(1);

/** A font variable's first family, without its quotes: `"Fraunces", serif` is Fraunces. */
const familyOf = (value: string) =>
  (value.split(",")[0] ?? value).trim().replaceAll(/^["']|["']$/gu, "");

export function DesignLevel() {
  const store = useDesignSessionStore();
  useDesignFontFaces(store);
  const themeText = useDesignSession((s) => s.files.get(THEME_FILE)?.text ?? "");
  // What it takes from the design system it stands on is its look too; its own of a name wins, and
  // a value changed here becomes its own.
  const libraryText = useDesignSession((s) => s.library?.files.get(THEME_FILE)?.text ?? null);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const theme = useMemo(() => {
    const own = readTokens(themeText);
    if (libraryText === null) return own;
    const under = readTokens(libraryText);
    const named = new Set(own.tokens.map((token) => token.name));
    return {
      tokens: [...own.tokens, ...under.tokens.filter((token) => !named.has(token.name))],
      themes: [...new Set([...own.themes, ...under.themes])],
    };
  }, [libraryText, themeText]);
  const colours = theme.tokens.filter((token) => token.kind === "color");
  // The fonts people chose, each once: a variable that only points at another (`var(--font-display)`)
  // is no font of its own.
  const faces = theme.tokens.filter(
    (token, at, all) =>
      token.kind === "font" &&
      !token.value.trim().startsWith("var(") &&
      all.findIndex(
        (other) =>
          other.kind === "font" &&
          !other.value.trim().startsWith("var(") &&
          familyOf(other.value) === familyOf(token.value),
      ) === at,
  );
  // Light and dark; another axis's themes (a brand's) are chosen among the variables.
  const themes = themeAxes(theme.themes).find((each) => each.axis === "theme")?.values ?? [];
  // A theme's row holds the colours that theme sets its own value for.
  const rows = [
    { theme: null as string | null, colours },
    ...themes.map((name) => ({
      theme: name as string | null,
      colours: colours.filter((token) => token.themes[name] !== undefined),
    })),
  ].filter((row) => row.colours.length > 0);
  if (colours.length === 0 && faces.length === 0) return null;
  return (
    <>
      {rows.length === 0 ? null : (
        <InspectorSection title="Colours">
          {rows.map((row) => (
            <div className="flex flex-col gap-1.5 pb-1" key={row.theme ?? ""}>
              {rows.length > 1 ? (
                <Text variant="meta">
                  {row.theme === null ? baseThemeWords(themes) : themeWords(row.theme)}
                </Text>
              ) : null}
              <div className="-ms-1 flex flex-wrap gap-0.5">
                {row.colours.map((token) => (
                  <DesignColour
                    key={token.name}
                    mayEdit={mayEdit}
                    onSet={(value) =>
                      store
                        .getState()
                        .changeDesign({ files: [valueChange(token.name, row.theme, value)] })
                    }
                    theme={row.theme}
                    token={token}
                  />
                ))}
              </div>
            </div>
          ))}
        </InspectorSection>
      )}
      {faces.length === 0 ? null : (
        <InspectorSection title="Type">
          {faces.map((token) => {
            const family = familyOf(token.value);
            const face = (
              <>
                <span
                  aria-hidden
                  className="w-9 shrink-0 text-start text-emphasis text-foreground"
                  style={{ fontFamily: `"${sampleFamily(family)}", ${token.value}` }}
                >
                  Aa
                </span>
                <span className="min-w-0 flex-1 truncate text-start text-line text-foreground">
                  {family}
                </span>
                <Text variant="meta">{tokenLabel(token.name)}</Text>
              </>
            );
            // A face is changed everywhere from here, as a colour is: the same Font list as an
            // element's, one step that Undo takes back.
            return mayEdit ? (
              // The press's ground reaches past the column's words; its letters stand on them.
              <div className="-mx-3 flex flex-col" key={token.name}>
                <FontSelect
                  fonts={fontChoices(
                    theme.tokens.filter((each) => each.name !== token.name),
                    [],
                  )}
                  mayEdit
                  onChoose={(picked) =>
                    store.getState().changeDesign({
                      files: [valueChange(token.name, null, fontStackWith(token.value, picked))],
                    })
                  }
                  tokens={theme.tokens}
                  trigger={
                    <ComboboxTrigger
                      aria-label={`${family}, change it everywhere`}
                      render={<Button className="justify-start" variant="ghost" />}
                    >
                      <span className="flex min-h-7 min-w-0 flex-1 items-baseline gap-3">
                        {face}
                      </span>
                    </ComboboxTrigger>
                  }
                  value={token.value}
                />
              </div>
            ) : (
              <div className="flex min-h-9 items-baseline gap-3" key={token.name}>
                {face}
              </div>
            );
          })}
        </InspectorSection>
      )}
    </>
  );
}

/** One of the design's colours: its swatch, named under the pointer; a press changes it everywhere. */
function DesignColour({
  token,
  theme,
  mayEdit,
  onSet,
}: {
  readonly token: DesignToken;
  /** The theme whose value it shows; null: the base. */
  readonly theme: string | null;
  readonly mayEdit: boolean;
  readonly onSet: (value: string) => void;
}) {
  const store = useDesignSessionStore();
  const [open, setOpen] = useState(false);
  // While a thumb is dragged the value shows on every page that uses it and on this swatch, the
  // thing in hand; it is written, one step, once let go, and the picker closed without it (Escape)
  // puts each back as it was.
  const [dragged, setDragged] = useState<string | null>(null);
  const preview = (next: string | null) => {
    setDragged(next);
    store.getState().previewToken(token.name, theme, next);
  };
  const value = theme === null ? token.value : (token.themes[theme] ?? token.value);
  const name = tokenLabel(token.name);
  const swatch = <ColorSwatch size="md" value={dragged ?? value} />;
  if (!mayEdit) {
    return (
      <Tooltip>
        <TooltipTrigger render={<span className="flex size-7 items-center justify-center" />}>
          {swatch}
        </TooltipTrigger>
        <TooltipPopup>{`${name} · ${value}`}</TooltipPopup>
      </Tooltip>
    );
  }
  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) preview(null);
      }}
      open={open}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  aria-label={`${name}, change it everywhere`}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            />
          }
        >
          {swatch}
        </TooltipTrigger>
        <TooltipPopup>{name}</TooltipPopup>
      </Tooltip>
      <PopoverPopup align="end" side="left" sideOffset={12}>
        <ColorPicker
          onValueChange={preview}
          onValueBack={() => preview(null)}
          onValueCommit={(next) => {
            onSet(next);
            preview(null);
          }}
          value={value}
        />
      </PopoverPopup>
    </Popover>
  );
}
