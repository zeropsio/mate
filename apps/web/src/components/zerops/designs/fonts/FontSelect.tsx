/**
 * The Font list: the design's own fonts first, each family's name drawn in the family, then its
 * font variables and the fonts every machine has. On a canvas the list also takes a font file
 * ("Add a font") and takes a family away again, saying what its text falls back to.
 */
import { fontFamilies } from "@t3tools/shared/design/fonts";
import { THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignToken } from "@t3tools/shared/design/model";
import { countWords } from "@t3tools/shared/listWords";
import { useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { useStore } from "zustand";

import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { SelectButton } from "~/components/ui/select";
import { Text } from "~/components/ui/text";

import { DesignSessionContext, type DesignSessionStore } from "../designSession";
import {
  addDesignFont,
  fallbackOf,
  FONT_ACCEPT,
  removeDesignFont,
  sampleFamily,
} from "./designFonts";
import { OpenFonts } from "./OpenFonts";
import { useDesignFontFaces } from "./useDesignFontFaces";

export interface FontSelectProps {
  readonly mayEdit: boolean;
  /** The design's variables: a family taken away says which font its text falls back to. */
  readonly tokens: ReadonlyArray<DesignToken>;
  /** The design's font variables and the plain fonts, as the list had them. */
  readonly fonts: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  /** The value set now; null: the selected differ. */
  readonly value: string | null;
  readonly onChoose: (value: string) => void;
  /**
   * The press that opens the list, for a place with a press of its own look (a variable's cell):
   * a `MenuTrigger`. By default a field's press reading the chosen font.
   */
  readonly trigger?: ReactNode;
  /** Where a value can also be typed whole: the list's last line, "Type a stack". */
  readonly onType?: () => void;
}

/**
 * How many weights a family has, as its files say: a variable font's one file holds a range
 * (`300–900`), never "1 weight" beside the nine a weight list offers.
 */
const weightsWords = (weights: ReadonlyArray<string>) => {
  const range = weights
    .map((weight) => weight.trim().split(/\s+/u))
    .find((ends) => ends.length === 2);
  return range === undefined ? countWords(weights.length, "weight") : `${range[0]}–${range[1]}`;
};

/** A family as a `font-family` value. */
const valueOf = (family: string) => `"${family}"`;

export function FontSelect(props: FontSelectProps) {
  const session = useContext(DesignSessionContext);
  return session === null ? (
    <FontList {...props} families={[]} session={null} />
  ) : (
    <DesignFontList {...props} session={session} />
  );
}

function DesignFontList(props: FontSelectProps & { readonly session: DesignSessionStore }) {
  const theme = useStore(props.session, (s) => s.files.get(THEME_FILE)?.text ?? "");
  useDesignFontFaces(props.session);
  return <FontList {...props} families={fontFamilies(theme)} />;
}

/** Whether the Mate finds open fonts by name for this design; never outside a canvas. */
function useFontsFound(session: DesignSessionStore | null): boolean {
  return useSyncExternalStore(
    (changed) => session?.subscribe(changed) ?? (() => undefined),
    () => session?.getState().fontsFound ?? false,
  );
}

/** Asks for font files and puts each into the design; answers the family of the last one taken. */
function pickFonts(session: DesignSessionStore, done: (family: string) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = FONT_ACCEPT;
  input.multiple = true;
  input.addEventListener("change", () => {
    void (async () => {
      let family: string | null = null;
      for (const file of input.files ?? []) family = (await addDesignFont(session, file)) ?? family;
      if (family !== null) done(family);
    })();
  });
  input.click();
}

function FontList({
  mayEdit,
  tokens,
  fonts,
  value,
  onChoose,
  trigger,
  onType,
  families,
  session,
}: FontSelectProps & {
  readonly families: ReturnType<typeof fontFamilies>;
  readonly session: DesignSessionStore | null;
}) {
  const own = new Set(families.map((each) => valueOf(each.family)));
  const others = fonts.filter((choice) => !own.has(choice.value));
  const shown =
    value === null
      ? "Mixed"
      : (families.find((each) => valueOf(each.family) === value)?.family ??
        fonts.find((choice) => choice.value === value)?.label ??
        value);
  const held = !mayEdit;
  const [open, setOpen] = useState(false);
  const fontsFound = useFontsFound(session);
  return (
    <Menu onOpenChange={setOpen} open={open}>
      {trigger ?? (
        <MenuTrigger
          aria-label="Font"
          disabled={held}
          render={<SelectButton size="field" variant="flat" />}
        >
          <span className="truncate">{shown}</span>
        </MenuTrigger>
      )}
      <MenuPopup align="start">
        {session === null || held ? null : (
          <>
            <MenuItem onClick={() => pickFonts(session, (family) => onChoose(valueOf(family)))}>
              Add a font
              <Text variant="meta">up to 2 MB</Text>
            </MenuItem>
            {fontsFound ? (
              <MenuSub>
                <MenuSubTrigger>Find an open font</MenuSubTrigger>
                <MenuSubPopup>
                  <OpenFonts
                    onTaken={(family) => {
                      onChoose(valueOf(family));
                      setOpen(false);
                    }}
                    session={session}
                  />
                </MenuSubPopup>
              </MenuSub>
            ) : null}
            <MenuSeparator />
          </>
        )}
        {families.length === 0 ? null : (
          <>
            <MenuGroup>
              <MenuGroupLabel>This design's fonts</MenuGroupLabel>
              {families.map((each) => (
                <MenuItem key={each.family} onClick={() => onChoose(valueOf(each.family))}>
                  <span
                    className="min-w-0 flex-1 truncate"
                    style={{ fontFamily: `"${sampleFamily(each.family)}", inherit` }}
                  >
                    {each.family}
                  </span>
                  <Text variant="meta">{weightsWords(each.weights)}</Text>
                </MenuItem>
              ))}
            </MenuGroup>
            <MenuSeparator />
          </>
        )}
        {others.map((choice) => (
          <MenuItem key={choice.value} onClick={() => onChoose(choice.value)}>
            {choice.label}
          </MenuItem>
        ))}
        {onType === undefined || held ? null : (
          <>
            <MenuSeparator />
            <MenuItem onClick={onType}>Type a stack</MenuItem>
          </>
        )}
        {session === null || held || families.length === 0 ? null : (
          <>
            <MenuSeparator />
            <MenuSub>
              <MenuSubTrigger>Remove a font</MenuSubTrigger>
              <MenuSubPopup>
                {families.map((each) => (
                  <MenuItem
                    key={each.family}
                    onClick={() => removeDesignFont(session, each.family)}
                    variant="destructive"
                  >
                    {`${each.family}: its text falls back to ${fallbackOf(each.family, tokens)}`}
                  </MenuItem>
                ))}
              </MenuSubPopup>
            </MenuSub>
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}
