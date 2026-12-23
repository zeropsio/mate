/**
 * The app's files the design's components are linked to, read while the design is open: again
 * whenever the Components page is shown, and when a turn of the conversation ended that wrote one
 * of them while a link's line can be seen (the Components page, the inspector), so a change on
 * either side is seen. A link the Mate just wrote is recorded as in step the first time both sides
 * are read, by a person who may edit.
 */
import { wroteAppFile } from "@t3tools/shared/design/model";
import { useEffect, useRef } from "react";
import { create } from "zustand";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { linkAt } from "./code.logic";

interface AppTexts {
  /** `<design>\n<app file>` → its text; null when it cannot be read whole. */
  readonly texts: ReadonlyMap<string, string | null>;
  readonly set: (design: string, file: string, text: string | null) => void;
}

const keyOf = (design: string, file: string) => `${design}\n${file}`;

export const useAppTexts = create<AppTexts>()((set) => ({
  texts: new Map(),
  set: (design, file, text) =>
    set((state) => ({ texts: new Map(state.texts).set(keyOf(design, file), text) })),
}));

/** The app's file's text as last read; undefined while it is not read. */
export function useAppText(file: string | null): string | null | undefined {
  const design = useDesignSession((s) => s.path);
  return useAppTexts((state) => (file === null ? undefined : state.texts.get(keyOf(design, file))));
}

/** Reads the linked files and records new links as in step. Draws nothing. */
export function CodeLinks() {
  const store = useDesignSessionStore();
  const design = useDesignSession((s) => s.path);
  const files = useDesignSession((s) =>
    [...new Set(Object.values(s.manifest.links).map((link) => link.app))].toSorted().join("\n"),
  );
  const showing = useDesignSession((s) => s.layersOpen && s.columnPage === "components");
  const texts = useAppTexts((state) => state.texts);
  const set = useAppTexts((state) => state.set);

  useEffect(() => {
    if (files === "") return;
    let current = true;
    for (const file of files.split("\n")) {
      void store
        .getState()
        .appFile(file)
        .then((text) => {
          if (current) set(design, file, text);
        });
    }
    return () => {
      current = false;
    };
  }, [design, files, set, showing, store]);

  // A turn's writes are read once a line that says them can be seen, at its end or later.
  const writes = useDesignSession((s) => s.appWrites);
  const looking = useDesignSession(
    (s) => (s.layersOpen && s.columnPage === "components") || s.selection.kind === "nodes",
  );
  const readFor = useRef<string | null>(null);
  useEffect(() => {
    if (!looking || writes === null || readFor.current === writes.run) return;
    readFor.current = writes.run;
    for (const file of files.split("\n")) {
      if (file === "" || !wroteAppFile(writes, file)) continue;
      void store
        .getState()
        .appFile(file)
        .then((text) => set(design, file, text));
    }
  }, [design, files, looking, set, store, writes]);

  // A link without its record gets one once both sides are read: one write for all of them.
  const unseen = useDesignSession((s) =>
    s.mayEdit
      ? Object.entries(s.manifest.links)
          .filter(([part, link]) => link.at === null && s.files.has(part))
          .map(([part]) => part)
          .join("\n")
      : "",
  );
  useEffect(() => {
    if (unseen === "") return;
    const state = store.getState();
    const seen = unseen.split("\n").flatMap((part) => {
      const link = state.manifest.links[part];
      const partText = state.files.get(part)?.text;
      const appText = link === undefined ? undefined : texts.get(keyOf(design, link.app));
      return link === undefined || partText === undefined || typeof appText !== "string"
        ? []
        : [[part, { ...link, at: linkAt(partText, appText) }] as const];
    });
    if (seen.length === 0) return;
    state.changeManifest(
      (manifest) => ({ ...manifest, links: { ...manifest.links, ...Object.fromEntries(seen) } }),
      { history: false },
    );
  }, [design, store, texts, unseen]);

  return null;
}
