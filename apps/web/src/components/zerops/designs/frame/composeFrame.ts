/**
 * How a screen's page is composed for a frame on the canvas: the live frame of a screen and the
 * unseen frames that draw a picture of a screen no live frame shows load the same page.
 */
import { useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";

import { composeScreen, type ComposedScreen } from "@t3tools/shared/design/compose";
import { designFileKind } from "@t3tools/shared/design/format";
import { codeKindOf } from "@t3tools/shared/design/shaders/code";

import type { DesignSource } from "../source";
import { useDesignSession, useDesignSessionStore, type DesignSession } from "../designSession";
import { composeLibraryOf } from "../panel/designFiles";
import { cardGroundOf, partsKeyOf } from "../system/components.logic";
import { FRAME_RUNTIME } from "./runtime";

export type ComposeInputs = ReturnType<typeof useComposeInputs>;

/**
 * The design's shared inputs to every page: theme, parts and pictures. Each keeps its identity until
 * its own files change, so one screen's change recomposes that screen alone.
 */
export function useComposeInputs(source: DesignSource) {
  const theme = useDesignSession((s) => s.files.get("theme.css")?.text ?? null);
  // By the parts as shown, the person's own edits too: an edit in a component's card reaches
  // every instance at once, not when the Mate's write comes back.
  const partsKey = useDesignSession(useShallow((s) => partsKeyOf(s.files.values())));
  const codeKey = useDesignSession((s) =>
    [...s.files.values()]
      .filter((f) => codeKindOf(f.file) !== null)
      .map((f) => `${f.file}@${f.revision}`)
      .join("\n"),
  );
  const store = useDesignSessionStore();
  const parts = useMemo(() => {
    const map = new Map<string, string>();
    for (const file of store.getState().files.values()) {
      if (file.file.startsWith("parts/")) map.set(file.file, file.text);
    }
    return map;
    // Rebuilt only when a part's text changes.
  }, [partsKey, store]); // eslint-disable-line react-hooks/exhaustive-deps
  // The design's shaders and scripts, which a page carries when it names them.
  const code = useMemo(() => {
    const map = new Map<string, string>();
    for (const file of store.getState().files.values()) {
      if (codeKindOf(file.file) !== null) map.set(file.file, file.text);
    }
    return map;
  }, [codeKey, store]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its pictures and fonts as its session holds them, like its files: one put into the design is
  // drawn once the session knows it.
  const own = useKeptAssets(useDesignSession((s) => s.assets));
  const assetUrl = useMemo(() => {
    const assets = own.assets;
    return (reference: string) => assets.get(reference.replace(/^\.\//u, ""))?.url ?? null;
    // The addresses as kept when the revisions last changed.
  }, [own.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its library's components and variables, read as they stand: a change there redraws here.
  const libraryFiles = source.library?.files;
  const theirs = useKeptAssets(source.library?.assets ?? NO_ASSETS);
  const library = useMemo(
    () => (libraryFiles ? composeLibraryOf({ files: libraryFiles, assets: theirs.assets }) : null),
    [libraryFiles, theirs.key], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // One whole set of page files, rebuilt only when one of them changes.
  const design = useMemo(() => ({ theme, parts, code }), [theme, parts, code]);
  const libraryKey = useMemo(
    () =>
      libraryFiles
        ? [...libraryFiles.values()].map((f) => `${f.file}@${f.revision}`).join("\n")
        : "",
    [libraryFiles],
  );
  return useMemo(
    () => ({
      design,
      assetUrl,
      library,
      // What they hold, in words: the same inputs made again (a canvas mounted anew) say the same.
      key: [theme ?? "", partsKey.join("\u0000"), codeKey, own.key, theirs.key, libraryKey].join(
        "\u0001",
      ),
    }),
    // The words follow the others, each kept by its own key.
    [design, assetUrl, library, libraryKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
}

const NO_ASSETS: DesignSource["assets"] = new Map();

/**
 * Pictures by the address each first loaded from, kept while its revision stands: the Mate renews
 * addresses, and a new one would load the picture again. `key` changes only with a revision.
 */
function useKeptAssets(assets: DesignSource["assets"]) {
  const kept = useRef(new Map<string, { readonly revision: string; readonly url: string }>());
  return useMemo(() => {
    const next = new Map<string, { readonly revision: string; readonly url: string }>();
    for (const [file, asset] of assets) {
      const before = kept.current.get(file);
      next.set(file, before && before.revision === asset.revision ? before : asset);
    }
    kept.current = next;
    return {
      assets: next as ReadonlyMap<string, { readonly url: string }>,
      key: [...next].map(([file, a]) => `${file}@${a.revision}`).join("\n"),
    };
  }, [assets]);
}

/** What a screen's page shows beside its text: the theme and axes shown, its variant, a card's ground. */
export interface ShownAs {
  readonly theme: DesignSession["screenTheme"];
  readonly variant: string | null;
  readonly axes: DesignSession["screenAxes"];
  readonly cardGround: ReturnType<typeof cardGroundOf> | null;
}

/** How the session shows a screen now. */
export const shownAsOf = (state: DesignSession, screen: string): ShownAs => ({
  theme: state.screenTheme,
  variant: state.cardVariants[screen] ?? null,
  axes: state.screenAxes,
  cardGround: designFileKind(screen) === "part" ? cardGroundOf(state, screen) : null,
});

/** A screen's page as its frame loads it, the frame's runtime at its end. */
export const composeFrame = (
  text: string,
  inputs: ComposeInputs,
  tailwindUrl: string,
  built: string | undefined,
  shown: ShownAs,
): ComposedScreen =>
  composeScreen({
    text,
    design: inputs.design,
    library: inputs.library,
    assetUrl: inputs.assetUrl,
    tailwindUrl,
    built,
    marked: true,
    script: FRAME_RUNTIME,
    showTheme: shown.theme,
    showVariant: shown.variant,
    showAxes: shown.axes,
    cardGround: shown.cardGround,
  });

/**
 * The page's own `data-` attributes on `<html>`, as compose wrote them: the theme shown and any
 * other axis (`data-theme="dark"`, `data-brand="kiln"`).
 */
export const htmlDataOf = (document: string): Readonly<Record<string, string>> => {
  const tag = /<html\b([^>]*)>/iu.exec(document)?.[1] ?? "";
  const data: Record<string, string> = {};
  for (const [, name, value] of tag.matchAll(/\s(data-[\w-]+)(?:="([^"]*)")?/gu)) {
    data[name!] = (value ?? "").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  }
  return data;
};
