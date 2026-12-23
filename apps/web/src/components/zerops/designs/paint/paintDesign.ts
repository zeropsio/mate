/**
 * What paint's sections read of the design beside the selection: its screen, its shaders, scripts
 * and pictures, and the one way to change the screen and a code file as one step.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import type { ScreenEdit } from "@t3tools/shared/design/model";
import { codeKindOf, readCodeHead, type CodeHead } from "@t3tools/shared/design/shaders/code";
import { useMemo } from "react";

import { useDesignSession, useDesignSessionStore } from "../designSession";

export interface PaintDesign {
  /** The selected elements' screen; null when none stands selected. */
  readonly screen: string | null;
  readonly code: ReadonlyMap<string, { readonly text: string; readonly head: CodeHead }>;
  readonly assets: ReadonlyArray<string>;
  /**
   * The screen's edits and new code files as one change and one undo step. A file the design
   * already has is left as it stands: the person may have changed it.
   */
  readonly change: (
    edits: ReadonlyArray<ScreenEdit>,
    newFiles?: ReadonlyMap<string, string>,
  ) => void;
}

export function usePaintDesign(): PaintDesign {
  const store = useDesignSessionStore();
  const files = useDesignSession((s) => s.files);
  const screen = useDesignSession((s) =>
    s.selection.kind === "nodes"
      ? s.selection.screen
      : s.selection.kind === "screens" && s.selection.screens.length === 1
        ? (s.selection.screens[0] ?? null)
        : null,
  );
  const { code, assets } = useMemo(() => {
    const code = new Map<string, { text: string; head: CodeHead }>();
    const assets: string[] = [];
    for (const file of files.values()) {
      if (codeKindOf(file.file) !== null) {
        code.set(file.file, { text: file.text, head: readCodeHead(file.file, file.text) });
      } else if (designFileKind(file.file) === "asset") assets.push(file.file);
    }
    return { code, assets };
  }, [files]);
  return {
    screen,
    code,
    assets,
    change: (edits, newFiles) => {
      if (screen === null) return;
      store.getState().changeDesign({
        screen: { file: screen, edits },
        files: [...(newFiles ?? new Map<string, string>())].map(([file, text]) => ({
          file,
          apply: (current: string | null) => current ?? text,
          refused: `${file} could not be added.`,
        })),
      });
    },
  };
}
