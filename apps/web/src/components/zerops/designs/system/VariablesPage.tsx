/**
 * The design's variables: a row per variable of `theme.css`, a column per theme. A colour is
 * picked, a size scrubbed or typed, a font typed; while a value is dragged every screen shows it.
 * A variable is added, renamed everywhere it is used, or deleted with its uses keeping its value;
 * a theme is added as a copy of another, and a column's head shows the canvas in that theme.
 */
import { fontStackWith } from "@t3tools/shared/design/fonts";
import { THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignToken, TokenKind } from "@t3tools/shared/design/model";
import {
  aliasOf,
  readTokens,
  sideOf,
  baseThemeWords,
  themeAxes,
  themeKeyParts,
  type ThemeDifference,
} from "@t3tools/shared/design/tokens";
import { partWords } from "@t3tools/shared/design/parts";
import {
  readTextStyles,
  textStyleName,
  textStyleUses,
  textStyleWords,
  type TextStyle,
} from "@t3tools/shared/design/textStyles";
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  ChevronRightIcon,
  CopyPlusIcon,
  DiamondIcon,
  EllipsisIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { FieldBar } from "~/components/ui/field-bar";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { Dot } from "~/components/ui/dot";
import { formatColor, parseColor, ratioWords } from "~/components/ui/color.logic";
import { EmptyState } from "~/components/ui/empty";
import { Input } from "~/components/ui/input";
import {
  Menu,
  MenuItem,
  MenuItemText,
  MenuPopup,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { ComboboxTrigger } from "~/components/ui/combobox";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { ScrubField } from "~/components/ui/scrub-field";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "~/components/ui/tooltip";

import {
  useDesignSession,
  useDesignSessionStore,
  type DesignSessionStore,
  type FileChange,
} from "../designSession";
import { libraryStanding } from "../libraries/library.logic";
import { IconPress } from "../inspector/InspectorParts";
import { FontSelect } from "../fonts/FontSelect";
import { fontChoices, fontWords } from "../inspector/inspector.logic";
import { TextStyleName } from "../inspector/TextStyleRow";
import { AppTheme, useAppTheme } from "./AppTheme";
import { VariablesInOut } from "./VariablesInOut";
import {
  deleteChanges,
  groupedTokens,
  KIND_ORDER,
  NEW_WORDS,
  contrastPairs,
  resolved,
  newVariable,
  APP_SIDE_WORDS,
  renameChanges,
  takenInVariable,
  themeFrom,
  themeName,
  valueChange,
  variableName,
  variableUses,
  variableWords,
  isStyleVariable,
  newTextStyle,
  styleDeleteChanges,
  styleRenameChanges,
} from "./variables.logic";

/**
 * Shows a value on every screen standing in that theme while it is dragged: set on each such
 * screen's body, everything under it takes it. A screen's own theme, else the canvas's, decides.
 */
const previewVariable = (
  store: DesignSessionStore,
  name: string,
  theme: string | null,
  value: string | null,
) => {
  const state = store.getState();
  for (const screen of state.screens) {
    const tree = state.tree(screen);
    if (tree === null) continue;
    const shown = tree.nodes.get(tree.body)?.attributes.get("data-theme") ?? state.screenTheme;
    if (value !== null && shown !== theme) continue;
    state.preview(
      screen,
      value === null ? null : { kind: "style", nodes: [tree.body], set: { [name]: value } },
    );
  }
};

export function VariablesPage({
  onWidth,
}: {
  /** How wide the column must be for this page's themes; 0 when the width it has will do. */
  readonly onWidth?: (width: number) => void;
}) {
  const store = useDesignSessionStore();
  const themeText = useDesignSession((s) => s.files.get(THEME_FILE)?.text ?? null);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const shown = useDesignSession((s) => s.screenTheme);
  const { tokens, themes } = useMemo(() => readTokens(themeText ?? ""), [themeText]);
  const styles = useMemo(() => readTextStyles(themeText ?? ""), [themeText]);
  const styleNames = styles.map((style) => style.name);
  const library = useDesignSession((s) => s.library);
  // Its library said by its own name, as the library press says it: "Fernwood brand", not "brand".
  const libraryName = useDesignSession((s) => {
    const standing = libraryStanding(s);
    return standing.kind === "none" ? null : standing.name;
  });
  const libraryText = library?.files.get(THEME_FILE)?.text ?? null;
  const appTheme = useAppTheme();
  const appDifferences = useMemo(
    () => Map.groupBy(appTheme.differences, (difference) => difference.name),
    [appTheme.differences],
  );
  // The library's variables the design does not set itself: its own of the same name wins.
  const fromLibrary = useMemo(() => {
    if (libraryText === null) return [];
    const own = new Set(readTokens(themeText ?? "").tokens.map((token) => token.name));
    return readTokens(libraryText).tokens.filter((token) => !own.has(token.name));
  }, [libraryText, themeText]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [addingTheme, setAddingTheme] = useState<string | null | false>(false);
  const [find, setFind] = useState("");
  const head = useRef<HTMLSpanElement>(null);
  const found = (token: DesignToken) =>
    find.trim() === "" ||
    variableWords(token.name).toLowerCase().includes(find.trim().toLowerCase());
  // A text style's values stand in its own group, never also among the sizes and numbers.
  const shownTokens = tokens.filter(
    (token) => found(token) && !isStyleVariable(token.name, styleNames),
  );
  const shownStyles = styles.filter(
    (style) =>
      find.trim() === "" ||
      textStyleWords(style.name).toLowerCase().includes(find.trim().toLowerCase()),
  );
  const [openStyles, setOpenStyles] = useState<ReadonlySet<string>>(new Set());
  const [renamingStyle, setRenamingStyle] = useState<string | null>(null);
  const shownLibrary = fromLibrary.filter(found);
  // A second axis (brand, density…) shows only once the theme names one: then one axis's values
  // are the columns at a time, and the blocks where two meet are an axis of their own.
  const axes = useMemo(() => themeAxes(themes), [themes]);
  const base = baseThemeWords(axes.find((each) => each.axis === "theme")?.values ?? []);
  const meetings = themes.filter((key) => key.includes("+"));
  const manyAxes = axes.some((each) => each.axis !== "theme") || meetings.length > 0;
  const [axisChosen, setAxisChosen] = useState("theme");
  const axis = manyAxes
    ? axisChosen === MEETINGS || axes.some((each) => each.axis === axisChosen)
      ? axisChosen
      : (axes[0]?.axis ?? "theme")
    : "theme";
  const columns: ReadonlyArray<string | null> = !manyAxes
    ? [null, ...themes]
    : [
        null,
        ...(axis === MEETINGS
          ? meetings
          : (axes.find((each) => each.axis === axis)?.values ?? []).map((value) =>
              axis === "theme" ? value : `${axis}=${value}`,
            )),
      ];
  const screenAxes = useDesignSession((s) => s.screenAxes);
  const themeCount = columns.length;
  /** Whether the screens show a column's key: every value it names is the one shown. */
  const showing = (key: string | null) => {
    if (key === null) {
      return axis === "theme" ? shown === null : axis === MEETINGS ? false : !screenAxes[axis];
    }
    return Object.entries(themeKeyParts(key)).every(([each, value]) =>
      each === "theme" ? shown === value : screenAxes[each] === value,
    );
  };
  const show = (key: string | null) => {
    const state = store.getState();
    if (key === null) {
      if (axis === "theme") state.setScreenTheme(null);
      else if (axis !== MEETINGS) state.setScreenAxis(axis, null);
      return;
    }
    for (const [each, value] of Object.entries(themeKeyParts(key))) {
      if (each === "theme") state.setScreenTheme(value);
      else state.setScreenAxis(each, value);
    }
  };
  const [addingAxis, setAddingAxis] = useState(false);
  // Text on its ground below WCAG AA, by theme: said quietly on the text's own cell.
  const failing = useMemo(
    () =>
      new Map(
        [null, ...themes].map((theme) => [
          theme,
          contrastPairs(tokens, theme).filter((pair) => !pair.passes),
        ]),
      ),
    [tokens, themes],
  );
  // A colour's six characters and a contrast figure beside it are both read whole. Once a
  // figure was shown the page stays that wide, so picking colours never moves the column.
  const [wasMarked, setWasMarked] = useState(false);
  const marked = wasMarked || columns.some((theme) => (failing.get(theme)?.length ?? 0) > 0);
  if (marked && !wasMarked) setWasMarked(true);
  useEffect(() => {
    onWidth?.(variablesWidth(themeCount, marked));
    return () => onWidth?.(0);
  }, [marked, onWidth, themeCount]);

  const change = (files: ReadonlyArray<FileChange>) => store.getState().changeDesign({ files });

  const add = (kind: TokenKind) => {
    const made = newVariable(kind, tokens);
    change([valueChange(made.name, null, made.value)]);
    setRenaming(made.name);
  };

  const rename = (token: DesignToken, typed: string) => {
    setRenaming(null);
    const to = variableName(typed, token.name);
    if (to === null || to === token.name) return;
    if (tokens.some((each) => each.name === to)) {
      store.getState().say(`There is a variable named ${variableWords(to)} already.`);
      return;
    }
    change(renameChanges(token.name, to, store.getState().files));
  };

  const remove = (token: DesignToken) => change(deleteChanges(token, store.getState().files));

  const addStyle = () => {
    const made = newTextStyle(styleNames);
    change([made]);
    setRenamingStyle(made.name);
  };
  const renameStyle = (style: TextStyle, typed: string) => {
    setRenamingStyle(null);
    const to = textStyleName(typed);
    if (to === null || to === style.name) return;
    if (styleNames.includes(to)) {
      store.getState().say(`There is a text style named ${textStyleWords(to)} already.`);
      return;
    }
    change(styleRenameChanges(style.name, to, store.getState().files));
  };

  const addTheme = (typed: string, from: string | null) => {
    setAddingTheme(false);
    const name = themeName(typed);
    if (name === null) return;
    // On another axis's page a new value is that axis's: `brand=forest`.
    const key = axis === "theme" || axis === MEETINGS ? name : `${axis}=${name}`;
    if (themes.includes(key)) {
      store.getState().say(`There is a theme named ${name} already.`);
      return;
    }
    change([themeFrom(key, from, tokens)]);
  };

  /** A second axis, with its first value: `brand kiln` → [data-brand="kiln"], empty. */
  const addAxis = (typed: string) => {
    setAddingAxis(false);
    const [first, ...rest] = typed.trim().split(/\s+/u);
    const name = themeName(first ?? "");
    const value = themeName(rest.join(" "));
    if (name === null || value === null) return;
    const key = name === "theme" ? value : `${name}=${value}`;
    if (themes.includes(key)) {
      store.getState().say(`There is a ${name} ${value} already.`);
      return;
    }
    change([themeFrom(key, null, [])]);
    setAxisChosen(name);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FieldBar className="mx-3 mt-1.5 mb-2 w-auto shrink-0" holds="find" ref={head}>
        <SearchIcon aria-hidden className="size-3.5 shrink-0 text-icon-muted" />
        <Input
          aria-label="Find a variable"
          className="min-w-0 flex-1"
          onChange={(event) => setFind(event.target.value)}
          onKeyDown={(event) => {
            // Typed words stay in the field: the canvas's keys are letters too.
            event.stopPropagation();
            if (event.key === "Escape") setFind("");
          }}
          placeholder="Find a variable"
          size="field"
          type="search"
          unstyled
          value={find}
        />
        <span className="ms-auto flex shrink-0">
          {mayEdit ? (
            <Menu>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <MenuTrigger
                      render={
                        <Button
                          aria-label="Add a variable or a theme"
                          size="icon-xs"
                          variant="ghost"
                        />
                      }
                    />
                  }
                >
                  <PlusIcon aria-hidden />
                </TooltipTrigger>
                <TooltipPopup>Add a variable or a theme</TooltipPopup>
              </Tooltip>
              <MenuPopup align="end">
                {KIND_ORDER.filter((each) => each.kind !== "other").map((each) => (
                  <MenuItem key={each.kind} onClick={() => add(each.kind)}>
                    {NEW_WORDS[each.kind]}
                  </MenuItem>
                ))}
                <MenuItem onClick={addStyle}>A text style</MenuItem>
                {axis === MEETINGS
                  ? null
                  : columns.map((theme) => (
                      <MenuItem key={`theme-${theme ?? ""}`} onClick={() => setAddingTheme(theme)}>
                        {axis === "theme" ? "A theme" : `A ${axis}`} from{" "}
                        {theme === null ? base : keyWords(theme)}
                      </MenuItem>
                    ))}
                <MenuItem onClick={() => setAddingAxis(true)}>
                  Another axis, as brand or density
                </MenuItem>
              </MenuPopup>
            </Menu>
          ) : null}
          <VariablesInOut anchor={head} />
        </span>
      </FieldBar>
      <AppTheme read={appTheme} />
      {manyAxes ? (
        <div className="flex h-7 shrink-0 items-center gap-1 px-3">
          {[...axes.map((each) => each.axis), ...(meetings.length > 0 ? [MEETINGS] : [])].map(
            (each) => (
              <Button
                aria-pressed={axis === each}
                key={each}
                onClick={() => setAxisChosen(each)}
                size="xs"
                variant={axis === each ? "secondary" : "ghost"}
              >
                {each === MEETINGS
                  ? "Where they meet"
                  : each === "theme"
                    ? "Theme"
                    : partWords(each)}
              </Button>
            ),
          )}
        </div>
      ) : null}
      {/* The themes, one column each: a press shows the screens in it. */}
      <div className="flex h-7 shrink-0 items-center gap-1 px-3">
        <span className={NAME_COLUMN} />
        {columns.map((theme) => (
          <span className={VALUE_COLUMN} key={theme ?? ""}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-pressed={showing(theme)}
                    className="w-full justify-start"
                    onClick={() => show(theme)}
                    size="xs"
                    variant={showing(theme) ? "secondary" : "ghost"}
                  />
                }
              >
                <span className="truncate">{theme === null ? base : keyWords(theme)}</span>
              </TooltipTrigger>
              <TooltipPopup>Show the screens in this theme</TooltipPopup>
            </Tooltip>
          </span>
        ))}
      </div>
      {addingAxis ? (
        <div className="shrink-0 px-3 pb-2">
          <Input
            aria-label="New axis and its first value"
            autoFocus
            onBlur={(event) => addAxis(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                event.stopPropagation();
                setAddingAxis(false);
              }
            }}
            placeholder="Its name and first value: brand kiln"
            size="field"
          />
        </div>
      ) : null}
      {addingTheme === false ? null : (
        <div className="shrink-0 px-3 pb-2">
          <Input
            aria-label="New theme's name"
            autoFocus
            onBlur={(event) => addTheme(event.currentTarget.value, addingTheme)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                event.stopPropagation();
                setAddingTheme(false);
              }
            }}
            placeholder={`A theme from ${addingTheme ?? base}: its name`}
            size="field"
          />
        </div>
      )}
      {tokens.length === 0 && styles.length === 0 ? (
        <div className="p-3">
          <EmptyState size="line">
            No variables yet. Add a colour or a size, and every screen can use it.
          </EmptyState>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pt-1 pb-3">
          {shownTokens.length === 0 && shownLibrary.length === 0 && shownStyles.length === 0 ? (
            <EmptyState size="line">No variable is called that.</EmptyState>
          ) : null}
          {groupedTokens(shownTokens).map((group) => (
            <section aria-label={group.label} className="flex flex-col" key={group.kind}>
              <h3 className="flex h-7 items-center font-semibold text-caption text-foreground">
                {group.label}
              </h3>
              {group.tokens.map((token) => (
                <VariableRow
                  app={appDifferences.get(token.name) ?? NO_DIFFERENCES}
                  base={base}
                  columns={columns}
                  failing={failing}
                  tokens={tokens}
                  key={token.name}
                  mayEdit={mayEdit}
                  onCancelRename={() => setRenaming(null)}
                  onRemove={() => remove(token)}
                  onRename={(typed) => rename(token, typed)}
                  onStartRename={() => setRenaming(token.name)}
                  renaming={renaming === token.name}
                  store={store}
                  token={token}
                />
              ))}
            </section>
          ))}
          {shownStyles.length === 0 ? null : (
            <section aria-label="Text styles" className="flex flex-col">
              <h3 className="flex h-7 items-center font-semibold text-caption text-foreground">
                Text styles
              </h3>
              {shownStyles.map((style) => {
                const open = openStyles.has(style.name);
                const own = tokens.filter((token) => isStyleVariable(token.name, [style.name]));
                return (
                  <div className="flex flex-col" key={style.name}>
                    <TextStyleHead
                      mayEdit={mayEdit}
                      onCancelRename={() => setRenamingStyle(null)}
                      onRemove={() =>
                        change(styleDeleteChanges(style.name, store.getState().files))
                      }
                      onRename={(typed) => renameStyle(style, typed)}
                      onStartRename={() => setRenamingStyle(style.name)}
                      onToggle={() =>
                        setOpenStyles((was) => {
                          const next = new Set(was);
                          if (!next.delete(style.name)) next.add(style.name);
                          return next;
                        })
                      }
                      open={open}
                      renaming={renamingStyle === style.name}
                      style={style}
                      tokens={tokens}
                    />
                    {open
                      ? own.map((token) => (
                          <VariableRow
                            app={appDifferences.get(token.name) ?? NO_DIFFERENCES}
                            base={base}
                            columns={columns}
                            failing={failing}
                            key={token.name}
                            mayEdit={mayEdit}
                            onCancelRename={() => setRenaming(null)}
                            onRemove={() => remove(token)}
                            onRename={() => setRenaming(null)}
                            onStartRename={() => undefined}
                            renaming={false}
                            store={store}
                            token={token}
                            tokens={tokens}
                            words={styleValueWords(token.name, style.name)}
                          />
                        ))
                      : null}
                  </div>
                );
              })}
            </section>
          )}
          {library === null || shownLibrary.length === 0 ? null : (
            <section aria-label={`From ${libraryName ?? library.name}`} className="flex flex-col">
              <div className="flex h-7 items-center">
                <Text variant="label">From {libraryName ?? library.name}</Text>
              </div>
              {shownLibrary.map((token) => (
                <LibraryVariableRow
                  columns={columns}
                  key={token.name}
                  mayEdit={mayEdit}
                  onTakeIn={() => change(takenInVariable(token, columns))}
                  token={token}
                  tokens={[...tokens, ...fromLibrary]}
                />
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

/** A library's variable as it stands there: its values, and a press that makes it the design's own. */
function LibraryVariableRow({
  token,
  tokens,
  columns,
  mayEdit,
  onTakeIn,
}: {
  readonly token: DesignToken;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly columns: ReadonlyArray<string | null>;
  readonly mayEdit: boolean;
  readonly onTakeIn: () => void;
}) {
  return (
    <div className="flex min-h-7 min-w-0 items-center gap-1">
      <TooltipWhole
        render={<Text className={NAME_COLUMN} truncate variant="note" />}
        whole={variableWords(token.name)}
      >
        {variableWords(token.name)}
      </TooltipWhole>
      {columns.map((theme) => {
        const value = resolved(tokens, token, theme);
        return (
          <span className={`${VALUE_COLUMN} gap-1 px-1`} key={theme ?? ""}>
            {token.kind === "color" ? (
              <ColorSwatch value={value === "" ? "transparent" : value} />
            ) : (
              <TooltipWhole
                render={<Text className="min-w-0" truncate variant="note" />}
                whole={value}
              >
                {value}
              </TooltipWhole>
            )}
          </span>
        );
      })}
      {mayEdit ? (
        <IconPress icon={<CopyPlusIcon />} name="Make it your own" onPress={onTakeIn} />
      ) : null}
    </div>
  );
}

const NO_DIFFERENCES: ReadonlyArray<ThemeDifference> = [];

/** A text style's value as its row under the style says it: size, line height, case. */
const styleValueWords = (variable: string, style: string): string => {
  const rest = variable.slice(`--text-${style}`.length).replace(/^--/u, "");
  return rest === ""
    ? "size"
    : rest === "font-family"
      ? "font"
      : rest === "font-weight"
        ? "weight"
        : rest === "text-transform"
          ? "case"
          : rest.replaceAll("-", " ");
};

/** A text style's own line in its group: its name drawn in it, a press that opens its values. */
function TextStyleHead({
  style,
  tokens,
  open,
  mayEdit,
  renaming,
  onToggle,
  onStartRename,
  onRename,
  onCancelRename,
  onRemove,
}: {
  readonly style: TextStyle;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly open: boolean;
  readonly mayEdit: boolean;
  readonly renaming: boolean;
  readonly onToggle: () => void;
  readonly onStartRename: () => void;
  readonly onRename: (typed: string) => void;
  readonly onCancelRename: () => void;
  readonly onRemove: () => void;
}) {
  const files = useDesignSession((s) => s.files);
  const uses = [...files.values()].reduce(
    (sum, file) => sum + (file.file === THEME_FILE ? 0 : textStyleUses(file.text, style.name)),
    0,
  );
  if (renaming) {
    return (
      <div className="flex min-h-9 items-center">
        <Input
          aria-label="Text style name"
          autoFocus
          defaultValue={textStyleWords(style.name)}
          onBlur={(event) => onRename(event.currentTarget.value)}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              event.stopPropagation();
              onCancelRename();
            }
          }}
          size="field"
        />
      </div>
    );
  }
  return (
    <div className="group/row flex min-h-9 min-w-0 items-center gap-1">
      <span className="flex min-w-0 flex-1 *:max-w-full">
        <Button
          aria-expanded={open}
          aria-label={`${textStyleWords(style.name)}: its values`}
          onClick={onToggle}
          onDoubleClick={mayEdit ? onStartRename : undefined}
          size="md"
          variant="ghost"
        >
          <ChevronRightIcon
            aria-hidden
            className={`transition-transform duration-150 ${open ? "rotate-90" : ""}`}
          />
          <TextStyleName style={style} tokens={tokens} />
        </Button>
      </span>
      {mayEdit ? (
        <span className="hidden shrink-0 group-hover/row:flex group-focus-within/row:flex has-data-popup-open:flex pointer-coarse:flex">
          <Menu>
            <MenuTrigger
              render={
                <Button
                  aria-label={`${textStyleWords(style.name)}: more`}
                  size="icon-2xs"
                  variant="ghost-muted"
                />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={onStartRename}>Rename</MenuItem>
              <MenuItem onClick={onRemove} variant="destructive">
                {uses === 0 ? (
                  "Delete"
                ) : (
                  <MenuItemText
                    description={`Its ${countWords(uses, "text")} ${oneOrMany(uses, "keeps", "keep")} its look`}
                    descriptionId={`${style.name}-delete`}
                    label="Delete"
                  />
                )}
              </MenuItem>
            </MenuPopup>
          </Menu>
        </span>
      ) : null}
    </div>
  );
}

function VariableRow({
  app,
  base,
  token,
  columns,
  failing,
  mayEdit,
  renaming,
  store,
  onStartRename,
  onRename,
  onCancelRename,
  onRemove,
  tokens,
  words,
}: {
  /**
   * What its row calls it where its group names it already: a text style's `line height`. Such a
   * value is the style's, so it is not renamed on its own.
   */
  readonly words?: string;
  /** Where its values differ from the app's theme, and which side changed each. */
  readonly app: ReadonlyArray<ThemeDifference>;
  readonly token: DesignToken;
  readonly tokens: ReadonlyArray<DesignToken>;
  /** What the base theme is called (`baseThemeWords`). */
  readonly base: string;
  readonly columns: ReadonlyArray<string | null>;
  readonly failing: ReadonlyMap<string | null, ReturnType<typeof contrastPairs>>;
  readonly mayEdit: boolean;
  readonly renaming: boolean;
  readonly store: DesignSessionStore;
  readonly onStartRename: () => void;
  readonly onRename: (typed: string) => void;
  readonly onCancelRename: () => void;
  readonly onRemove: () => void;
}) {
  const files = useDesignSession((s) => s.files);
  const uses = variableUses(token.name, files).reduce((sum, use) => sum + use.count, 0);
  // Any variable can point at another of its kind, in its base value; never at one that leads back.
  const pointable = tokens.filter(
    (each) =>
      each.kind === token.kind && each.name !== token.name && !leadsTo(tokens, each, token.name),
  );
  // A value that is the same in every theme is said once, across the themes' columns: a font's
  // name whole, where each theme's column would cut the same words. The row's menu parts it into
  // a value for each theme again.
  const [apart, setApart] = useState(false);
  const same =
    columns.length > 1 &&
    columns[0] === null &&
    columns.every(
      (theme) =>
        (theme === null ? token.value : (token.themes[theme] ?? token.value)) === token.value,
    );
  const once = same && !apart;
  const menu = (
    <Menu>
      <MenuTrigger
        disabled={!mayEdit}
        render={
          <Button
            aria-label={`${variableWords(token.name)}: more`}
            size="icon-2xs"
            variant="ghost-muted"
          />
        }
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end">
        {words === undefined ? <MenuItem onClick={onStartRename}>Rename</MenuItem> : null}
        {/* Said once across the themes: from here it stands as a value for each again. */}
        {once ? <MenuItem onClick={() => setApart(true)}>A value for each theme</MenuItem> : null}
        {pointable.length === 0 ? null : (
          <MenuSub>
            <MenuSubTrigger>Point at another</MenuSubTrigger>
            <MenuSubPopup>
              {pointable.map((each) => (
                <MenuItem
                  key={each.name}
                  onClick={() =>
                    store.getState().changeDesign({
                      files: [valueChange(token.name, null, `var(${each.name})`)],
                    })
                  }
                >
                  {variableWords(each.name)}
                </MenuItem>
              ))}
            </MenuSubPopup>
          </MenuSub>
        )}
        <MenuItem onClick={onRemove} variant="destructive">
          {uses === 0 ? (
            "Delete"
          ) : (
            <MenuItemText
              description={`Its ${countWords(uses, "use")} ${oneOrMany(uses, "keeps", "keep")} its value`}
              descriptionId={`${token.name}-delete`}
              label="Delete"
            />
          )}
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
  return (
    <div className="group/row flex min-h-7 min-w-0 items-center gap-1">
      {renaming ? (
        // The name is typed in its own column: the values beside it stay where they stand.
        <span className={`${NAME_COLUMN} flex`}>
          <Input
            aria-label="Variable name"
            autoFocus
            defaultValue={variableWords(token.name)}
            onBlur={(event) => onRename(event.currentTarget.value)}
            onFocus={(event) => event.currentTarget.select()}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                event.stopPropagation();
                onCancelRename();
              }
            }}
            size="field"
          />
        </span>
      ) : (
        <span className={`${NAME_COLUMN} flex items-center gap-0.5`}>
          <TooltipWhole
            render={
              <span
                className={`min-w-0 truncate text-caption ${words === undefined ? "" : "ps-4 text-muted-foreground"}`}
                onDoubleClick={mayEdit && words === undefined ? onStartRename : undefined}
              />
            }
            whole={
              words === undefined ? `${token.name}, used ${countWords(uses, "time")}` : token.name
            }
          >
            {words ?? variableWords(token.name)}
          </TooltipWhole>
          <AppSideMark base={base} differences={app} name={token.name} />
          {/* Its menu shows under the pointer, as a layer's eye does; under a finger from the
              start. It stands with the name, so every value ends on the column's own line, and
              takes no room at rest, so the name has its whole column. */}
          {mayEdit ? (
            <span className="ms-auto hidden shrink-0 group-hover/row:flex group-focus-within/row:flex has-data-popup-open:flex pointer-coarse:flex">
              {menu}
            </span>
          ) : null}
        </span>
      )}
      {(once ? [null] : columns).map((theme) => (
        <span className={`${VALUE_COLUMN} gap-0.5`} key={theme ?? ""}>
          <VariableCell
            mayEdit={mayEdit}
            store={store}
            theme={theme}
            token={token}
            tokens={tokens}
          />
          {/* The figure keeps its room: the value's six characters are counted beside it. */}
          <span className="flex shrink-0">
            <ContrastMark
              pairs={(failing.get(theme) ?? []).filter((pair) => pair.text === token.name)}
            />
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * A variable's name stands in a column of its own width whatever the themes' count, so the first
 * value starts at one place with one theme and with three; it widens a little with the column.
 */
const NAME_COLUMN = "w-[clamp(5.25rem,32%,10rem)] min-w-0 shrink-0";
/** A theme's column: the rest of the row, shared evenly; the header and the rows share it. */
const VALUE_COLUMN = "flex min-w-0 flex-1 basis-0 items-center";
/** The least a theme's column is: a swatch and a colour's six characters. */
const VALUE_LEAST = 72;
/** What a contrast figure beside a value takes: its own button and the gap before it. */
const MARK_LEAST = 30;
/**
 * How wide the column must be for its themes' values to be read whole: two fit the width it has
 * from the start; from three on, or with a contrast figure beside a value, it opens wider, by a
 * value's least width for each.
 */
const variablesWidth = (themes: number, marked: boolean): number =>
  themes < 3 && !marked
    ? 0
    : 24 + Math.ceil(((VALUE_LEAST + (marked ? MARK_LEAST : 0) + 4) * themes) / 0.68);

/** A colour as its cell says it: six characters, or the variable it points at. */
const colourWords = (value: string): string => {
  const pointed = /^var\((--[^)]+)\)$/u.exec(value.trim());
  if (pointed) return variableWords(pointed[1]!);
  const parsed = parseColor(value);
  return parsed === null
    ? value
    : formatColor({ ...parsed, a: 1 }, "hex")
        .slice(1)
        .toUpperCase();
};

/** The blocks where two axes meet, as a page of the axis switch. */
const MEETINGS = "+";

/** A theme key as a column says it: `brand=kiln` → kiln, `dark+brand=kiln` → dark · kiln. */
const keyWords = (key: string) => Object.values(themeKeyParts(key)).map(partWords).join(" · ");

/** A text colour's lowest contrast on its grounds in one theme, where it falls below AA. */
function ContrastMark({ pairs }: { readonly pairs: ReturnType<typeof contrastPairs> }) {
  const worst = pairs.toSorted((a, b) => a.ratio - b.ratio)[0];
  if (worst === undefined) return null;
  // What is wrong is said where it is: the ratio stands, and a tap opens its grounds as a hover does.
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Contrast ${ratioWords(worst.ratio)}, below AA`}
        delay={150}
        openOnHover
        render={<Button size="2xs" variant="ghost" />}
      >
        {ratioWords(worst.ratio).replace(" : 1", "")}
      </PopoverTrigger>
      <PopoverPopup className="max-w-72" initialFocus={false} variant="tooltip">
        {pairs
          .map(
            (pair) =>
              `On ${variableWords(pair.ground)}: ${ratioWords(pair.ratio)}, text wants ${ratioWords(pair.needs)} (WCAG AA)`,
          )
          .join(". ")}
      </PopoverPopup>
    </Popover>
  );
}

/** Whether a variable's base value leads, alias by alias, to `name`. */
const leadsTo = (tokens: ReadonlyArray<DesignToken>, from: DesignToken, name: string): boolean => {
  const seen = new Set<string>();
  for (let at: DesignToken | undefined = from; at !== undefined && !seen.has(at.name);) {
    seen.add(at.name);
    const next = aliasOf(at.value);
    if (next === name) return true;
    at = next === null ? undefined : tokens.find((each) => each.name === next);
  }
  return false;
};

/** A value that is one number, with or without its unit. */
const ONE_NUMBER = /^-?(?:\d+\.?\d*|\.\d+)[a-z%]*$/u;

/** One variable's value in one theme; a theme that sets none shows the base value, quietly. */
/** A variable's value for one who only looks: its colour and words, the base's said quietly. */
function ReadValue({
  token,
  value,
  shown,
  target,
  own,
}: {
  readonly token: DesignToken;
  readonly value: string;
  readonly shown: string;
  readonly target: string | null;
  readonly own: boolean;
}) {
  const words =
    target !== null
      ? variableWords(target)
      : token.kind === "color"
        ? colourWords(value)
        : token.kind === "font"
          ? fontWords(value)
          : token.kind === "switch"
            ? value.trim() === "1"
              ? "On"
              : "Off"
            : token.kind === "word"
              ? value.replace(/^(["'])(.*)\1$/su, "$2")
              : token.kind === "length"
                ? value.replace(/^(-?[\d.]+)px$/u, "$1")
                : value;
  return (
    <TooltipWhole
      render={
        <span
          className={`flex w-full min-w-0 items-center gap-1 ${token.kind === "color" ? "h-5 px-1.5" : "min-h-6 px-2"}`}
        />
      }
      whole={target === null ? value : `${variableWords(target)}: ${shown}`}
    >
      {token.kind === "color" ? (
        <ColorSwatch value={shown === "" ? "transparent" : shown} />
      ) : target !== null ? (
        <DiamondIcon aria-hidden className="size-3 shrink-0 text-icon-muted" />
      ) : null}
      <span
        className={`min-w-0 truncate ${token.kind === "color" && target === null ? "font-mono text-2xs" : "text-line"} ${own ? "text-foreground" : "text-muted-foreground"}`}
      >
        {words}
      </span>
    </TooltipWhole>
  );
}

function VariableCell({
  token,
  tokens,
  theme,
  mayEdit,
  store,
}: {
  readonly token: DesignToken;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly theme: string | null;
  readonly mayEdit: boolean;
  readonly store: DesignSessionStore;
}) {
  const own = theme === null ? token.value : (token.themes[theme] ?? null);
  const value = own ?? token.value;
  const set = (next: string | null) =>
    store.getState().changeDesign({ files: [valueChange(token.name, theme, next)] });
  const name = `${variableWords(token.name)}, ${theme ?? "base"}`;
  const preview = (next: string | null) => previewVariable(store, token.name, theme, next);
  const [open, setOpen] = useState(false);
  const target = aliasOf(value);
  const others = tokens.filter((each) => each.kind === token.kind && each.name !== token.name);
  const shown = resolved(tokens, token, theme);
  // Looked at, never changed: the value as calm words at the place a press would stand, in its
  // true colour; nothing that looks dead.
  if (!mayEdit)
    return (
      <ReadValue own={own !== null} target={target} token={token} value={value} shown={shown} />
    );
  if (target !== null) {
    // Pointing at another: its name, a press to point elsewhere or to take a value of its own.
    return (
      <Menu>
        <TooltipWhole
          render={
            <MenuTrigger
              disabled={!mayEdit}
              render={
                <Button className="w-full min-w-0 shrink justify-start" size="xs" variant="ghost" />
              }
            />
          }
          whole={`${variableWords(target)}: ${shown}`}
        >
          {token.kind === "color" ? <ColorSwatch value={shown} /> : <DiamondIcon />}
          <span className="truncate">{variableWords(target)}</span>
        </TooltipWhole>
        <MenuPopup align="start">
          {others.map((each) => (
            <MenuItem key={each.name} onClick={() => set(`var(${each.name})`)}>
              {variableWords(each.name)}
            </MenuItem>
          ))}
          <MenuItem onClick={() => set(shown)}>Its own value, {shown}</MenuItem>
        </MenuPopup>
      </Menu>
    );
  }
  if (token.kind === "color") {
    return (
      <Popover
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) preview(null);
        }}
        open={open}
      >
        <PopoverTrigger
          disabled={!mayEdit}
          render={
            <Button
              aria-label={`${name}: ${value}`}
              className="w-full min-w-0 shrink justify-start"
              size="2xs"
              variant="ghost"
            />
          }
        >
          <ColorSwatch value={value === "" ? "transparent" : value} />
          {/* Its six characters beside it; a theme that sets none says the base's, quietly. */}
          <span
            className={`min-w-0 truncate font-mono text-2xs ${own === null ? "text-muted-foreground" : "text-foreground"}`}
          >
            {colourWords(value)}
          </span>
        </PopoverTrigger>
        <PopoverPopup align="start" side="right" sideOffset={12}>
          <ColorPicker
            onValueChange={(next) => preview(next)}
            onValueCommit={(next) => {
              set(next);
              preview(null);
            }}
            swatches={[
              {
                label: "Point at another",
                colors: others.map((each) => ({
                  value: `var(${each.name})`,
                  drawn: resolved(tokens, each, theme),
                  name: variableWords(each.name),
                })),
              },
            ]}
            value={value === "" ? "#000000" : value}
          />
        </PopoverPopup>
      </Popover>
    );
  }
  // One length or number is scrubbed; an uneven one (`22px 14px 26px 12px / …`) is typed whole.
  if ((token.kind === "length" || token.kind === "number") && ONE_NUMBER.test(value.trim())) {
    return (
      <ScrubField
        disabled={!mayEdit}
        label={null}
        name={name}
        onCommit={set}
        onPreview={preview}
        quiet={own === null}
        unit={token.kind === "number" ? "" : "px"}
        value={value}
      />
    );
  }
  if (token.kind === "switch") {
    return (
      <Switch
        aria-label={name}
        checked={value.trim() === "1"}
        disabled={!mayEdit}
        onCheckedChange={(on) => set(on ? "1" : "0")}
      />
    );
  }
  // A word, a font or any other value: on one line, whole under the pointer, typed in its popover.
  // A font shows its first family, as a person names it; its whole stack is under the pointer.
  const words = token.kind === "word" ? value.replace(/^(["'])(.*)\1$/su, "$2") : value;
  const said = token.kind === "font" ? fontWords(value) : words;
  // A font is picked from the Font list, the same one an element's font is picked from: the
  // design's own fonts, the other font variables, the fonts every machine has. Its whole stack
  // can still be typed ("Type a stack"), which opens the field below.
  if (token.kind === "font" && !open) {
    return (
      <FontSelect
        fonts={fontChoices(
          tokens.filter((each) => each.name !== token.name),
          [],
        )}
        mayEdit={mayEdit}
        onChoose={(picked) => set(fontStackWith(value, picked))}
        onType={() => setOpen(true)}
        tokens={tokens}
        trigger={
          <TooltipWhole
            render={
              <ComboboxTrigger
                aria-label={name}
                disabled={!mayEdit}
                render={
                  <Button
                    className="w-full min-w-0 shrink justify-start"
                    size="xs"
                    variant="ghost"
                  />
                }
              />
            }
            whole={words}
          >
            <span className={own === null ? "truncate text-muted-foreground" : "truncate"}>
              {said}
            </span>
          </TooltipWhole>
        }
        value={value}
      />
    );
  }
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <TooltipWhole
        render={
          <PopoverTrigger
            disabled={!mayEdit}
            render={
              <Button className="w-full min-w-0 shrink justify-start" size="xs" variant="ghost" />
            }
          />
        }
        whole={words}
      >
        <span className={own === null ? "truncate text-muted-foreground" : "truncate"}>{said}</span>
      </TooltipWhole>
      <PopoverPopup align="start" side="right" sideOffset={12}>
        <Input
          aria-label={name}
          autoFocus
          defaultValue={words}
          onBlur={(event) => {
            const typed = event.currentTarget.value;
            const next = token.kind === "word" ? JSON.stringify(typed) : typed;
            if (typed !== words) set(next);
            setOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          size="field"
        />
      </PopoverPopup>
    </Popover>
  );
}

/**
 * Quietly after a variable's name: a dot where its value differs from the app's, and under it which
 * side changed it and both values, as the contrast mark opens its grounds.
 */
function AppSideMark({
  base,
  name,
  differences,
}: {
  readonly base: string;
  readonly name: string;
  readonly differences: ReadonlyArray<ThemeDifference>;
}) {
  const side = sideOf(differences);
  if (side === null) return null;
  const words = APP_SIDE_WORDS[side];
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`${variableWords(name)}: ${words}`}
        delay={150}
        openOnHover
        render={<Button size="icon-2xs" variant="ghost" />}
      >
        <Dot size="sm" tone="info" />
      </PopoverTrigger>
      <PopoverPopup className="max-w-72" initialFocus={false} variant="tooltip">
        {`${words.charAt(0).toUpperCase()}${words.slice(1)}. `}
        {differences
          .map(
            (each) =>
              `${each.theme === null ? base : keyWords(each.theme)}: ${each.design ?? "not in the design"} here, ${each.app} in the app`,
          )
          .join(". ")}
      </PopoverPopup>
    </Popover>
  );
}
