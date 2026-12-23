/**
 * Keeps the pages the canvas drew true: when `theme.css` gains, loses or changes a variable, a
 * component is added, changed or taken away (by a hand, a Mate, or the app's values brought in),
 * or the app's own theme moves away from the design's, every drawn page that nobody changed by
 * hand is drawn again, as part of no step of its own: where the app states a value otherwise, the
 * page says so at that value. One who may only look writes nothing.
 */
import { designFileKind, textHash, THEME_FILE } from "@t3tools/shared/design/format";
import { systemRedraws } from "@t3tools/shared/design/system";
import { useEffect } from "react";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { useAppTheme } from "./AppTheme";

const NONE: ReturnType<typeof useAppTheme>["differences"] = [];

export function SystemPages() {
  const store = useDesignSessionStore();
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const theme = useDesignSession((s) => s.files.get(THEME_FILE)?.text ?? null);
  // The components as they stand: one word that changes when any of them does.
  const parts = useDesignSession((s) => {
    let seen = "";
    for (const [file, { text }] of s.files)
      if (designFileKind(file) === "part") seen += `${file}:${textHash(text)} `;
    return seen;
  });
  // A theme that came from the app is drawn once the app's is read: never first without what
  // differs and then again with it.
  const fromApp = useDesignSession((s) => s.manifest.appTheme);
  const app = useAppTheme();
  const read = app.found.kind === "found" && app.found.file === fromApp;
  const settled = fromApp === null || app.found.kind !== "looking";
  const differences = read ? app.differences : NONE;
  useEffect(() => {
    if (!mayEdit || theme === null || !settled) return;
    const redraws = systemRedraws(store.getState().files, differences);
    if (redraws.length === 0) return;
    store.getState().changeDesign({
      files: redraws.map((page) => ({
        file: page.file,
        // Drawn from the theme as it stands when the write lands, never from an older one.
        apply: () => page.text,
        refused: "A page of the design system could not be drawn again.",
      })),
      history: false,
    });
  }, [differences, mayEdit, parts, settled, store, theme]);
  return null;
}
