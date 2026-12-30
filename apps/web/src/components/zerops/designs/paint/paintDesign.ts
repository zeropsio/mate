/**
 * What paint's sections read of the design beside the selection: its screen, its shaders, scripts
 * and pictures, and the one way to change the screen and a code file as one step.
 */
import type { ScreenEdit } from "@t3tools/shared/design/model";
import { codeKindOf, readCodeHead, type CodeHead } from "@t3tools/shared/design/shaders/code";
import { createContext, useContext, useMemo } from "react";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { isPhotoTile } from "../photo/photoFolder.logic";

export interface PaintDesign {
  /** The selected elements' screen; null when none stands selected. */
  readonly screen: string | null;
  readonly code: ReadonlyMap<string, { readonly text: string; readonly head: CodeHead }>;
  readonly assets: ReadonlyArray<string>;
  /** The design's file a page loads at `address` (a picture's computed url); the address itself for none. */
  readonly fileOf: (address: string) => string;
  /** A picture of the design at the address a page loads it from, for a small picture of it; null for none. */
  readonly pictureUrl: (file: string) => string | null;
  /** Puts a picture from the person's disk into the design and answers its file; null where none can. */
  readonly upload: ((file: File) => Promise<string>) | null;
  /**
   * The screen's edits and new code files as one change and one undo step. A file the design
   * already has is left as it stands: the person may have changed it.
   */
  readonly change: (
    edits: ReadonlyArray<ScreenEdit>,
    newFiles?: ReadonlyMap<string, string>,
  ) => void;
}

/** The design paint's sections read; its host provides it (the canvas's session, or a fixture). */
export const PaintDesignContext = createContext<PaintDesign | null>(null);

/** A host with no design: nothing selected on a screen, no code, no pictures, no changes. */
const NO_DESIGN: PaintDesign = {
  screen: null,
  code: new Map(),
  assets: [],
  fileOf: (address) => address,
  pictureUrl: () => null,
  upload: null,
  change: () => {},
};

export const usePaint = (): PaintDesign => useContext(PaintDesignContext) ?? NO_DESIGN;

/** The canvas's design as paint reads it, from its session. */
export function useSessionPaintDesign(): PaintDesign {
  const store = useDesignSessionStore();
  const files = useDesignSession((s) => s.files);
  const held = useDesignSession((s) => s.assets);
  // A photo's tiles are no picture to paint with: only its editor reads them.
  const assets = useMemo(
    () => [...held.keys()].filter((file) => !isPhotoTile(file)).toSorted(),
    [held],
  );
  const screen = useDesignSession((s) =>
    s.selection.kind === "nodes"
      ? s.selection.screen
      : s.selection.kind === "screens" && s.selection.screens.length === 1
        ? (s.selection.screens[0] ?? null)
        : null,
  );
  const code = useMemo(() => {
    const code = new Map<string, { text: string; head: CodeHead }>();
    for (const file of files.values()) {
      if (codeKindOf(file.file) !== null) {
        code.set(file.file, { text: file.text, head: readCodeHead(file.file, file.text) });
      }
    }
    return code;
  }, [files]);
  return {
    screen,
    code,
    assets,
    upload: (file) => store.getState().putAsset(file),
    pictureUrl: (file) => store.getState().assetUrl(file),
    fileOf: (address) => {
      if (assets.includes(address)) return address;
      const { assetUrl } = store.getState();
      const absolute = (url: string) => {
        try {
          return new URL(url, window.location.href).href;
        } catch {
          return url;
        }
      };
      const wanted = absolute(address);
      return assets.find((file) => absolute(assetUrl(file) ?? file) === wanted) ?? address;
    },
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
