/**
 * How a screen's page is composed for a frame on the canvas: the live frame of a screen and the
 * unseen frames that draw a picture of a screen no live frame shows load the same page.
 */
import { paperShown } from "../canvas/loosePages";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";

import {
  composeScreen,
  type ComposedScreen,
  type ComposeInput,
  type ComposeTailwind,
} from "@t3tools/shared/design/compose";
import { designFileKind } from "@t3tools/shared/design/format";
import { codeKindOf } from "@t3tools/shared/design/shaders/code";

import type { DesignSource } from "../source";
import { useDesignSession, useDesignSessionStore, type DesignSession } from "../designSession";
import { composeLibraryOf } from "../panel/designFiles";
import { standInFor } from "../photo/photoFile.logic";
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
  // drawn once the session knows it, and a page loads each from the address the Mate gave last.
  const assets = useDesignSession((s) => s.assets);
  const standIns = useDesignSession((s) => s.standIns);
  const assetUrl = useMemo(() => drawnFrom(assets, standIns), [assets, standIns]);
  const ownKey = useMemo(() => revisionsOf(assets), [assets]);
  // Its library's components and variables, read as they stand: a change there redraws here.
  const libraryFiles = source.library?.files;
  const theirAssets = source.library?.assets ?? NO_ASSETS;
  const theirAddresses = [...theirAssets.values()].map((asset) => asset.url).join("\n");
  const library = useMemo(
    () => (libraryFiles ? composeLibraryOf({ files: libraryFiles, assets: theirAssets }) : null),
    // Read anew when a file or an address of theirs changes, not with every reading of it.
    [libraryFiles, theirAddresses], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const theirsKey = useMemo(() => revisionsOf(theirAssets), [theirAddresses]); // eslint-disable-line react-hooks/exhaustive-deps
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
      key: composeKeyOf({ theme, partsKey, codeKey, ownKey, theirsKey, libraryKey }),
    }),
    // The words follow the others, each kept by its own key.
    [design, assetUrl, library, libraryKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
}

const NO_ASSETS: DesignSource["assets"] = new Map();
const NO_STAND_INS: ReadonlyMap<string, string> = new Map();

/**
 * A page's pictures and fonts as it draws them: from the address the Mate gave last; a picture
 * not here yet as the one that stood in its place before it, another's put in coming with their
 * save (`standIns`), a photo's state (`standInFor`), never a blank.
 */
const drawnFrom =
  (assets: DesignSource["assets"], standIns: ReadonlyMap<string, string> = NO_STAND_INS) =>
  (reference: string): string | null => {
    const file = reference.replace(/^\.\//u, "");
    const own = assets.get(file);
    if (own !== undefined) return own.url;
    const stand = standIns.get(file) ?? standInFor(file, assets.keys());
    return stand === null ? null : (assets.get(stand)?.url ?? null);
  };

/**
 * What a design's shared inputs hold, in words: the same inputs made again (a canvas mounted anew,
 * the list's card of the same design) say the same. A picture by its revision alone: a renewed
 * address is the same picture, no still drawn again.
 */
const composeKeyOf = (parts: {
  readonly theme: string | null;
  readonly partsKey: ReadonlyArray<string>;
  readonly codeKey: string;
  readonly ownKey: string;
  readonly theirsKey: string;
  readonly libraryKey: string;
}): string =>
  [
    parts.theme ?? "",
    parts.partsKey.join("\u0000"),
    parts.codeKey,
    parts.ownKey,
    parts.theirsKey,
    parts.libraryKey,
  ].join("\u0001");

/**
 * The same inputs as `useComposeInputs` gives a canvas, from a design's files as read without a
 * session (the list's card): its pages composed from them are the canvas's pages, under the same key.
 */
export function composeInputsOf(read: {
  readonly files: DesignSource["files"];
  readonly assets: DesignSource["assets"];
  readonly library?: DesignSource["library"];
}): ComposeInputs {
  const files = [...read.files.values()];
  const theme = read.files.get("theme.css")?.text ?? null;
  const parts = new Map<string, string>();
  const code = new Map<string, string>();
  for (const file of files) {
    if (file.file.startsWith("parts/")) parts.set(file.file, file.text);
    if (codeKindOf(file.file) !== null) code.set(file.file, file.text);
  }
  const theirAssets = read.library?.assets ?? NO_ASSETS;
  const libraryFiles = read.library?.files;
  return {
    design: { theme, parts, code },
    assetUrl: drawnFrom(read.assets),
    library: libraryFiles ? composeLibraryOf({ files: libraryFiles, assets: theirAssets }) : null,
    key: composeKeyOf({
      theme,
      partsKey: partsKeyOf(files),
      codeKey: files
        .filter((f) => codeKindOf(f.file) !== null)
        .map((f) => `${f.file}@${f.revision}`)
        .join("\n"),
      ownKey: revisionsOf(read.assets),
      theirsKey: revisionsOf(theirAssets),
      libraryKey: libraryFiles
        ? [...libraryFiles.values()].map((f) => `${f.file}@${f.revision}`).join("\n")
        : "",
    }),
  };
}

/** How a page is shown where nobody chose how: as designed, as a fresh canvas shows it. */
export const SHOWN_AS_DESIGNED: ShownAs = {
  theme: null,
  variant: null,
  axes: {},
  cardGround: null,
  paper: false,
};

/** Which pictures and fonts, each at its revision. */
const revisionsOf = (assets: DesignSource["assets"]) =>
  [...assets].map(([file, asset]) => `${file}@${asset.revision}`).join("\n");

/** What a screen's page shows beside its text: the theme and axes shown, its variant, a card's ground. */
export interface ShownAs {
  readonly theme: DesignSession["screenTheme"];
  readonly variant: string | null;
  readonly axes: DesignSession["screenAxes"];
  readonly cardGround: ReturnType<typeof cardGroundOf> | null;
  /** A loose thing's words keep their page's paper where this person sees them (`paperShown`). */
  readonly paper: boolean;
}

/** How the session shows a screen now. */
export const shownAsOf = (state: DesignSession, screen: string): ShownAs => ({
  theme: state.screenTheme,
  variant: state.cardVariants[screen] ?? null,
  axes: state.screenAxes,
  cardGround: designFileKind(screen) === "part" ? cardGroundOf(state, screen) : null,
  paper: paperShown(state, screen),
});

/** A screen's page as its frame loads it, the frame's runtime at its end. */
export const composeFrame = (
  text: string,
  inputs: ComposeInputs,
  tailwind: ComposeTailwind,
  built: string | undefined,
  shown: ShownAs,
  /** What a worker's page loads that the app read for it, written in as bytes (`pageBytes`). */
  bytes?: ComposeInput["bytes"],
  /** Each element's design id, where the text's are known: the frame pairs by them (`morph`). */
  ids?: ComposeInput["ids"],
): ComposedScreen =>
  composeScreen({
    ...(bytes === undefined ? {} : { bytes }),
    ...(ids === undefined ? {} : { ids }),
    text,
    design: inputs.design,
    library: inputs.library,
    assetUrl: inputs.assetUrl,
    tailwind,
    built,
    marked: true,
    script: FRAME_RUNTIME,
    // It runs in from its load, then stands until the canvas lets it move (`useFrameMotion`): a
    // picture is of its settled look.
    held: true,
    showTheme: shown.theme,
    showVariant: shown.variant,
    showAxes: shown.axes,
    cardGround: shown.cardGround,
    paper: shown.paper,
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
