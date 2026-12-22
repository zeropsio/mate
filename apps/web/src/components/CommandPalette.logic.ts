import type { ReactNode } from "react";

/**
 * The global search overlay hosts four mutually exclusive surfaces: the
 * jump box (⌘K), the project file picker (⌘P), project content search (⇧⌘F),
 * and which Mate gets the files shared to the app (`share`, opened by them). One reducer
 * owns open/mode state so the surfaces can never stack and re-triggering a mode's shortcut
 * toggles it closed.
 */
export type SearchOverlayMode = "command" | "files" | "content" | "share";

interface CommandPaletteUiState {
  readonly open: boolean;
  readonly mode: SearchOverlayMode;
}

type CommandPaletteUiAction =
  | { readonly _tag: "SetOpen"; readonly open: boolean }
  | { readonly _tag: "ToggleMode"; readonly mode: SearchOverlayMode };

export function reduceCommandPaletteUiState(
  state: CommandPaletteUiState,
  action: CommandPaletteUiAction,
): CommandPaletteUiState {
  switch (action._tag) {
    case "SetOpen":
      return action.open ? { open: true, mode: "command" } : { ...state, open: false };
    case "ToggleMode":
      return state.open && state.mode === action.mode
        ? { ...state, open: false }
        : { open: true, mode: action.mode };
  }
}

/** A row of the file picker's list (`CommandPaletteResults`). */
export interface CommandPaletteActionItem {
  readonly kind: "action";
  readonly value: string;
  readonly searchTerms: ReadonlyArray<string>;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly icon: ReactNode;
  readonly run: () => Promise<void>;
}

export interface CommandPaletteGroup {
  readonly value: string;
  readonly label: string;
  readonly items: ReadonlyArray<CommandPaletteActionItem>;
}
