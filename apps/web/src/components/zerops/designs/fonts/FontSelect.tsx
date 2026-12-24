/**
 * The Font list: one press opens it with its field taking the keys. The design's font variables
 * come first, then its own fonts and the fonts every machine has, each name drawn in its face;
 * what is typed narrows them, and from two letters on the open fonts of that name follow in the
 * same list (an Enter before they come takes the first of them). The arrows walk it, the face under the highlight shows on what is chosen, Escape
 * takes it back and Enter keeps it. On a canvas the list also takes a font file ("Add a font")
 * and takes a family away again, saying what its text falls back to.
 */
import { fontFamilies } from "@t3tools/shared/design/fonts";
import { THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignToken } from "@t3tools/shared/design/model";
import { countWords } from "@t3tools/shared/listWords";
import { DiamondIcon } from "lucide-react";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import { useStore } from "zustand";

import {
  Combobox,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "~/components/ui/combobox";
import { SelectButton } from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

import { DesignSessionContext, type DesignSessionStore } from "../designSession";
import {
  addDesignFont,
  fallbackOf,
  FONT_ACCEPT,
  removeDesignFont,
  sampleFamily,
  takeOpenFont,
} from "./designFonts";
import { FamilyName, OpenFontName, useOpenFonts, type OpenFont } from "./OpenFonts";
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
   * The face under the highlight, shown on what is chosen before it is kept; null: what stands
   * again. Absent where nothing is chosen to show it on (a variable).
   */
  readonly onPreview?: (value: string | null) => void;
  /**
   * The press that opens the list, for a place with a press of its own look (a variable's cell):
   * a `ComboboxTrigger`. By default a field's press reading the chosen font.
   */
  readonly trigger?: ReactElement;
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

const unquoted = (family: string) => family.trim().replace(/^(["'])(.*)\1$/u, "$2");

/** Whether a name holds what was typed, capitals and spaces aside. */
const plain = (words: string) => words.toLowerCase().replace(/\s+/gu, "");
const holds = (name: string, typed: string) => plain(name).includes(plain(typed));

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

/** One line of the list, by what a press on it does. */
type Line =
  | { readonly kind: "face"; readonly key: string; readonly value: string }
  | { readonly kind: "open"; readonly key: string; readonly font: OpenFont }
  | { readonly kind: "remove"; readonly key: string; readonly family: string }
  | { readonly kind: "add" | "type" | "removing"; readonly key: string };

function FontList({
  mayEdit,
  tokens,
  fonts,
  value,
  onChoose,
  onPreview,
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
  const edits = session !== null && !held;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [removing, setRemoving] = useState(false);
  const [taking, setTaking] = useState<string | null>(null);
  /** Enter pressed while the open fonts were sought: the first found is taken as it comes (1.2). */
  const enterWaits = useRef(false);
  const fontsFound = useFontsFound(session);
  const found = useOpenFonts(edits && fontsFound && !removing ? session : null, typed);

  /** The stack a variable or a plain font names, and its first family. */
  const stackOf = (choice: string) => {
    const token = /^var\((--[\w-]+)\)$/u.exec(choice)?.[1];
    return token === undefined ? choice : tokens.find((each) => each.name === token)?.value;
  };
  const firstOf = (stack: string) => unquoted(stack.split(",")[0] ?? "");
  const ownLines: Line[] = removing
    ? []
    : families
        .filter((each) => holds(each.family, typed))
        .map((each) => ({ kind: "face", key: `own:${each.family}`, value: valueOf(each.family) }));
  const isVariable = (value: string) => value.startsWith("var(");
  const offered: Line[] = removing
    ? []
    : others
        .filter(
          (choice) =>
            holds(choice.label, typed) || holds(firstOf(stackOf(choice.value) ?? ""), typed),
        )
        .map((choice) => ({ kind: "face", key: `font:${choice.value}`, value: choice.value }));
  // The design's own font variables first, marked as its colours are: its families, then the rest (1.6).
  const variableLines = offered.filter((line) => line.kind === "face" && isVariable(line.value));
  const otherLines = offered.filter((line) => !variableLines.includes(line));
  // An open family the design already names (its own file, or a variable's import) is not offered again.
  const ownNames = new Set([
    ...families.map((each) => plain(each.family)),
    ...others.map((choice) => plain(firstOf(stackOf(choice.value) ?? ""))),
  ]);
  const openLines: Line[] =
    found.state === "found"
      ? found.fonts
          .filter((font) => !ownNames.has(plain(font.family)))
          .map((font) => ({ kind: "open", key: `open:${font.id}`, font }))
      : [];
  const removeLines: Line[] = removing
    ? families.map((each) => ({
        kind: "remove",
        key: `remove:${each.family}`,
        family: each.family,
      }))
    : [];
  // While the open fonts are still sought, nothing else stands first for Enter to take.
  const seeking =
    found.state === "looking" && variableLines.length + ownLines.length + otherLines.length === 0;
  const actLines: Line[] = !edits
    ? []
    : removing || seeking
      ? []
      : [
          { kind: "add", key: "act:add" },
          ...(onType === undefined ? [] : [{ kind: "type" as const, key: "act:type" }]),
          ...(families.length === 0 ? [] : [{ kind: "removing" as const, key: "act:removing" }]),
        ];
  const lines = [
    ...variableLines,
    ...ownLines,
    ...otherLines,
    ...openLines,
    ...removeLines,
    ...actLines,
  ];
  const byKey = new Map(lines.map((line) => [line.key, line]));
  const indexOf = new Map(lines.map((line, index) => [line.key, index]));
  const keys = lines.map((line) => line.key);

  const close = () => {
    setOpen(false);
    setTyped("");
    setRemoving(false);
    enterWaits.current = false;
    onPreview?.(null);
  };
  const choose = (line: Line) => {
    switch (line.kind) {
      case "face":
        onPreview?.(null);
        onChoose(line.value);
        close();
        return;
      case "open": {
        if (session === null || taking !== null) return;
        setTaking(line.font.id);
        void takeOpenFont(session, line.font.id).then((family) => {
          setTaking(null);
          if (family !== null) onChoose(valueOf(family));
          close();
        });
        return;
      }
      case "remove":
        if (session !== null) removeDesignFont(session, line.family);
        close();
        return;
      case "add":
        close();
        if (session !== null) pickFonts(session, (family) => onChoose(valueOf(family)));
        return;
      case "type":
        close();
        onType?.();
        return;
      case "removing":
        setRemoving(true);
        setTyped("");
        return;
    }
  };

  // The Enter that waited takes the first open font as it is found, once.
  const firstFound = openLines[0];
  useEffect(() => {
    if (!enterWaits.current || firstFound === undefined) return;
    enterWaits.current = false;
    choose(firstFound);
  });

  const group = (label: string, of: ReadonlyArray<Line>) =>
    of.length === 0 ? null : (
      <div role="group" aria-label={label}>
        <Text className="px-2 pt-2 pb-1" render={<div />} variant="label">
          {label}
        </Text>
        {of.map(row)}
      </div>
    );
  const row = (line: Line) => (
    <ComboboxItem index={indexOf.get(line.key)} key={line.key} value={line.key}>
      {line.kind === "face" && isVariable(line.value) ? (
        <DiamondIcon aria-hidden className="size-3 shrink-0 text-info" />
      ) : null}
      {line.kind === "face" ? (
        <FaceLine
          family={
            own.has(line.value) ? unquoted(line.value) : firstOf(stackOf(line.value) ?? line.value)
          }
          meta={
            own.has(line.value)
              ? weightsWords(
                  families.find((each) => valueOf(each.family) === line.value)?.weights ?? [],
                )
              : undefined
          }
          name={
            families.find((each) => valueOf(each.family) === line.value)?.family ??
            fonts.find((choice) => choice.value === line.value)?.label ??
            line.value
          }
          own={families.some((each) => each.family === firstOf(stackOf(line.value) ?? line.value))}
          session={fontsFound ? session : null}
        />
      ) : line.kind === "open" ? (
        <>
          <OpenFontName font={line.font} />
          {taking === line.font.id ? (
            <Spinner />
          ) : (
            <Text variant="meta">
              {[
                line.font.category.replaceAll("-", " "),
                countWords(line.font.weights.length, "weight"),
              ]
                .filter(Boolean)
                .join(", ")}
            </Text>
          )}
        </>
      ) : line.kind === "remove" ? (
        <span className="min-w-0 flex-1 truncate text-destructive-foreground">
          {`${line.family}: its text falls back to ${fallbackOf(line.family, tokens)}`}
        </span>
      ) : line.kind === "add" ? (
        <>
          <span className="min-w-0 flex-1 truncate">Add a font</span>
          <Text variant="meta">up to 2 MB</Text>
        </>
      ) : line.kind === "type" ? (
        <span className="min-w-0 flex-1 truncate">Type a stack</span>
      ) : (
        <span className="min-w-0 flex-1 truncate">Remove a font</span>
      )}
    </ComboboxItem>
  );

  return (
    <Combobox<string>
      autoHighlight
      filteredItems={keys}
      items={keys}
      onItemHighlighted={(key) => {
        const line = key === undefined ? undefined : byKey.get(key);
        onPreview?.(line?.kind === "face" ? line.value : null);
      }}
      onOpenChange={(next) => {
        // A family being fetched keeps the list standing: it closes once it stands chosen.
        if (next) setOpen(true);
        else if (taking === null) close();
      }}
      onValueChange={(key) => {
        const line = key === null ? undefined : byKey.get(key);
        if (line !== undefined) choose(line);
      }}
      open={open}
      value={null}
    >
      {trigger ?? (
        <ComboboxTrigger
          aria-label="Font"
          disabled={held}
          render={<SelectButton size="field" variant="flat" />}
        >
          <span className="truncate">{shown}</span>
        </ComboboxTrigger>
      )}
      <ComboboxPopup align="start" className="flex w-72 flex-col">
        <div className="relative">
          <ComboboxSearchInput
            aria-label={removing ? "A font to take out" : "Find a font"}
            onChange={(event) => {
              setTyped(event.currentTarget.value);
              enterWaits.current = false;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && seeking) {
                // Not the list's own Enter, which closes it with nothing highlighted.
                event.preventBaseUIHandler();
                enterWaits.current = true;
              }
            }}
            placeholder={removing ? "Take out…" : fontsFound && edits ? "Find a font" : "Font"}
            value={typed}
          />
          {found.state === "looking" ? (
            <span className="pointer-events-none absolute end-3 top-2.5 flex h-6.5 items-center">
              <Spinner />
            </span>
          ) : null}
        </div>
        <ComboboxList>
          {group("Variables", variableLines)}
          {group("This design's fonts", ownLines)}
          {group(ownLines.length > 0 || variableLines.length > 0 ? "Others" : "Fonts", otherLines)}
          {group("Open fonts", openLines)}
          {group("Take out of the design", removeLines)}
          {found.state === "away" ? (
            <Text className="px-2 py-1" render={<div />} variant="meta">
              {found.said}
            </Text>
          ) : null}
          {actLines.length > 0 ? (
            <div className="mt-1 border-t border-border/70 pt-1">{actLines.map(row)}</div>
          ) : null}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}

/** Faces every machine has, or the browser names itself: drawn as they are. */
const LOCAL =
  /^(?:serif|sans-serif|monospace|cursive|fantasy|math|system-ui|ui-[\w-]+|-apple-system|blinkmacsystemfont|georgia|arial|helvetica(?: neue)?|times(?: new roman)?|courier(?: new)?|verdana|tahoma|trebuchet ms|menlo|monaco|segoe ui)$/iu;

/**
 * A face's line: its name in the face itself (a file of the design as this app loaded it, a face
 * every machine has as it is), then what it holds. A family the design only imports stands in
 * the list's face: this app loads nothing of another site.
 */
function FaceLine({
  name,
  family,
  own,
  meta,
  session,
}: {
  readonly name: string;
  readonly family: string;
  readonly own: boolean;
  readonly meta: string | undefined;
  /** Where the Mate finds open fonts: a family the design only imports is drawn by its sample. */
  readonly session: DesignSessionStore | null;
}) {
  const face = own
    ? `"${sampleFamily(family)}", var(--font-sans)`
    : LOCAL.test(family.trim())
      ? `${/\s/u.test(family) ? `"${family}"` : family}, var(--font-sans)`
      : undefined;
  if (face === undefined && session !== null && family !== "") {
    // A variable says its family beside its name; a family named plainly is its own name.
    return name.toLowerCase() === family.toLowerCase() ? (
      <span className="flex min-w-0 flex-1">
        <FamilyName family={family} session={session} />
      </span>
    ) : (
      <>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <Text variant="meta">
          <FamilyName family={family} session={session} />
        </Text>
      </>
    );
  }
  return (
    <>
      <span
        className="min-w-0 flex-1 truncate"
        style={face === undefined ? undefined : { fontFamily: face }}
      >
        {name}
      </span>
      {meta === undefined ? null : <Text variant="meta">{meta}</Text>}
    </>
  );
}
