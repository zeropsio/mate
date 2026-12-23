/**
 * The design's variables: a row per variable of `theme.css`, a column per theme. A colour is
 * picked, a size scrubbed or typed, a font typed; while a value is dragged every screen shows it.
 * A variable is added, renamed everywhere it is used, or deleted with its uses keeping its value;
 * a theme is added as a copy of another, and a column's head shows the canvas in that theme.
 */
import { THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignToken, TokenKind } from "@t3tools/shared/design/model";
import { readTokens } from "@t3tools/shared/design/tokens";
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import { EllipsisIcon, PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { EmptyState } from "~/components/ui/empty";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { ScrubField } from "~/components/ui/scrub-field";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "~/components/ui/tooltip";

import {
  useDesignSession,
  useDesignSessionStore,
  type DesignSessionStore,
  type FileChange,
} from "../designSession";
import { AppTheme } from "./AppTheme";
import {
  deleteChanges,
  groupedTokens,
  KIND_ORDER,
  newVariable,
  renameChanges,
  themeFrom,
  themeName,
  valueChange,
  variableName,
  variableUses,
  variableWords,
} from "./variables.logic";

/** Shows a value on every screen while it is dragged: set on each body, everything under it takes it. */
const previewVariable = (store: DesignSessionStore, name: string, value: string | null) => {
  const state = store.getState();
  for (const screen of state.screens) {
    const tree = state.tree(screen);
    if (tree === null) continue;
    state.preview(
      screen,
      value === null ? null : { kind: "style", nodes: [tree.body], set: { [name]: value } },
    );
  }
};

export function VariablesPage() {
  const store = useDesignSessionStore();
  const themeText = useDesignSession((s) => s.files.get(THEME_FILE)?.text ?? null);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const shown = useDesignSession((s) => s.screenTheme);
  const { tokens, themes } = useMemo(() => readTokens(themeText ?? ""), [themeText]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [addingTheme, setAddingTheme] = useState<string | null | false>(false);
  const columns: ReadonlyArray<string | null> = [null, ...themes];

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

  const addTheme = (typed: string, from: string | null) => {
    setAddingTheme(false);
    const name = themeName(typed);
    if (name === null) return;
    if (themes.includes(name)) {
      store.getState().say(`There is a theme named ${name} already.`);
      return;
    }
    change([themeFrom(name, from, tokens)]);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-3 py-2">
        <Text className="min-w-0 flex-1" variant="label">
          Variable
        </Text>
        {columns.map((theme) => (
          <Tooltip key={theme ?? ""}>
            <TooltipTrigger
              render={
                <Button
                  aria-pressed={shown === theme}
                  className="w-16 justify-start"
                  onClick={() => store.getState().setScreenTheme(theme)}
                  size="xs"
                  variant={shown === theme ? "secondary" : "ghost"}
                />
              }
            >
              <span className="truncate">{theme === null ? "Base" : theme}</span>
            </TooltipTrigger>
            <TooltipPopup>Show the screens in this theme</TooltipPopup>
          </Tooltip>
        ))}
        <Menu>
          <Tooltip>
            <TooltipTrigger
              render={
                <MenuTrigger
                  disabled={!mayEdit}
                  render={
                    <Button
                      aria-label="Add a variable or a theme"
                      size="icon-2xs"
                      variant="ghost"
                    />
                  }
                />
              }
            >
              <PlusIcon />
            </TooltipTrigger>
            <TooltipPopup>Add a variable or a theme</TooltipPopup>
          </Tooltip>
          <MenuPopup align="end">
            {KIND_ORDER.filter((each) => each.kind !== "other").map((each) => (
              <MenuItem key={each.kind} onClick={() => add(each.kind)}>
                A {each.kind === "color" ? "colour" : each.kind === "length" ? "size" : each.kind}
              </MenuItem>
            ))}
            {columns.map((theme) => (
              <MenuItem key={`theme-${theme ?? ""}`} onClick={() => setAddingTheme(theme)}>
                A theme from {theme ?? "Base"}
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      </div>
      {addingTheme === false ? null : (
        <div className="shrink-0 border-b border-border p-2">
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
            placeholder={`A theme from ${addingTheme ?? "Base"}: its name`}
            size="field"
          />
        </div>
      )}
      {tokens.length === 0 ? (
        <div className="p-3">
          <EmptyState size="line">
            No variables yet. Add a colour or a size, and every screen can use it.
          </EmptyState>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
          {groupedTokens(tokens).map((group) => (
            <section aria-label={group.label} className="flex flex-col gap-1" key={group.kind}>
              <Text variant="label">{group.label}</Text>
              {group.tokens.map((token) => (
                <VariableRow
                  columns={columns}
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
        </div>
      )}
      <div className="shrink-0 border-t border-border p-3">
        <AppTheme />
      </div>
    </div>
  );
}

function VariableRow({
  token,
  columns,
  mayEdit,
  renaming,
  store,
  onStartRename,
  onRename,
  onCancelRename,
  onRemove,
}: {
  readonly token: DesignToken;
  readonly columns: ReadonlyArray<string | null>;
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
  return (
    <div className="flex min-h-7 min-w-0 items-center gap-1">
      {renaming ? (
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
      ) : (
        <TooltipWhole
          render={
            <span
              className="min-w-0 flex-1 truncate text-caption"
              onDoubleClick={mayEdit ? onStartRename : undefined}
            />
          }
          whole={`${token.name}, used ${countWords(uses, "time")}`}
        >
          {variableWords(token.name)}
        </TooltipWhole>
      )}
      {columns.map((theme) => (
        <span className="w-16 shrink-0" key={theme ?? ""}>
          <VariableCell mayEdit={mayEdit} store={store} theme={theme} token={token} />
        </span>
      ))}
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
          <MenuItem onClick={onStartRename}>Rename</MenuItem>
          <MenuItem onClick={onRemove} variant="destructive">
            {uses === 0
              ? "Delete"
              : `Delete: ${countWords(uses, "use")} ${oneOrMany(uses, "keeps", "keep")} its value`}
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
}

/** One variable's value in one theme; a theme that sets none shows the base value, quietly. */
function VariableCell({
  token,
  theme,
  mayEdit,
  store,
}: {
  readonly token: DesignToken;
  readonly theme: string | null;
  readonly mayEdit: boolean;
  readonly store: DesignSessionStore;
}) {
  const own = theme === null ? token.value : (token.themes[theme] ?? null);
  const value = own ?? token.value;
  const set = (next: string | null) =>
    store.getState().changeDesign({ files: [valueChange(token.name, theme, next)] });
  const name = `${variableWords(token.name)}, ${theme ?? "base"}`;
  const [open, setOpen] = useState(false);
  if (token.kind === "color") {
    return (
      <Popover
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) previewVariable(store, token.name, null);
        }}
        open={open}
      >
        <PopoverTrigger
          disabled={!mayEdit}
          render={<Button aria-label={`${name}: ${value}`} size="icon-xs" variant="ghost" />}
        >
          <ColorSwatch value={value === "" ? "transparent" : value} />
        </PopoverTrigger>
        <PopoverPopup align="start" side="right" sideOffset={12}>
          <ColorPicker
            onValueChange={(next) => previewVariable(store, token.name, next)}
            onValueCommit={(next) => {
              set(next);
              previewVariable(store, token.name, null);
            }}
            value={value === "" ? "#000000" : value}
          />
        </PopoverPopup>
      </Popover>
    );
  }
  if (token.kind === "length" || token.kind === "number") {
    return (
      <ScrubField
        disabled={!mayEdit}
        label={null}
        name={name}
        onCommit={set}
        onPreview={(next) => previewVariable(store, token.name, next)}
        unit={token.kind === "number" ? "" : "px"}
        value={value}
      />
    );
  }
  return (
    <Input
      aria-label={name}
      defaultValue={own ?? ""}
      disabled={!mayEdit}
      key={value}
      onBlur={(event) => {
        if (event.currentTarget.value !== (own ?? "")) set(event.currentTarget.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      placeholder={token.value}
      size="field"
    />
  );
}
