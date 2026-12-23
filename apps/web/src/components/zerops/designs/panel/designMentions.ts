/**
 * What the composer's `@` offers of the Mate's designs: a whole design, one of its screens or one of
 * its components, each by its name with a picture, and the pointing a pick makes of it, the same
 * chip as pointing at it on the canvas.
 */
import type { DesignPageFiles } from "@t3tools/shared/design/compose";
import type { DesignText } from "@t3tools/shared/design/model";
import { designFileKind } from "@t3tools/shared/design/format";
import { partWords, readPart } from "@t3tools/shared/design/parts";

import type { PointedDesign } from "../pointed";
import { variantsScreen } from "../system/components.logic";
import { assetUrlOf, designScreens } from "./designFiles";
import { screenNameIn } from "../screenName";

/** One thing `@` offers: what it is, its name, and the screen its picture draws. */
export interface DesignMention {
  readonly id: string;
  readonly kind: "design" | "screen" | "component";
  /** The design's folder: `app/design/checkout`. */
  readonly design: string;
  readonly designName: string;
  /** Its file in the design; null for the whole design. */
  readonly file: string | null;
  /** "Checkout", "Home", "Button". */
  readonly name: string;
  /** What its picture draws: a screen's own text, a component's variants, a design's first screen. */
  readonly picture: {
    readonly text: string;
    readonly design: DesignPageFiles;
    /** Its pictures' addresses, as the canvas loads them. */
    readonly assetUrl: (file: string) => string | null;
  } | null;
}

/** At most this many of the designs stand in the menu, so the files stay in sight under them. */
const MENTIONS_SHOWN = 6;

/** A design as `@` reads it: its folder, its name, its files once they are read. */
export interface MentionedDesign {
  readonly path: string;
  readonly name: string;
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
}

/**
 * What `@` offers for what is typed after it: with nothing typed, the designs themselves; else every
 * design, screen and component whose name starts a word with it, a name that starts with it first,
 * then designs before screens before components.
 */
export function designMentions(
  designs: ReadonlyArray<MentionedDesign>,
  query: string,
): ReadonlyArray<DesignMention> {
  const typed = query.trim().toLowerCase();
  const all: Array<DesignMention & { readonly rank: number }> = [];
  const rankOf = (name: string): number | null => {
    if (typed === "") return 0;
    const words = name.toLowerCase();
    if (words.startsWith(typed)) return 0;
    return words.split(/[\s·,/-]+/u).some((word) => word.startsWith(typed)) ? 1 : null;
  };
  designs.forEach((design) => {
    const inputs = designScreens(design.files);
    const assetUrl = assetUrlOf(design.assets);
    const screens = [...design.files.values()]
      .filter((each) => designFileKind(each.file) === "screen")
      .toSorted((a, b) => a.file.localeCompare(b.file));
    const first = screens[0];
    const designRank = rankOf(design.name);
    if (designRank !== null)
      all.push({
        id: `design:${design.path}`,
        kind: "design",
        design: design.path,
        designName: design.name,
        file: null,
        name: design.name,
        picture: first === undefined ? null : { text: first.text, design: inputs.page, assetUrl },
        rank: designRank * 3,
      });
    if (typed === "") return;
    for (const screen of screens) {
      const name = screenNameIn(design.files, screen.file);
      const rank = rankOf(name);
      if (rank === null) continue;
      all.push({
        id: `design:${design.path}:${screen.file}`,
        kind: "screen",
        design: design.path,
        designName: design.name,
        file: screen.file,
        name,
        picture: { text: screen.text, design: inputs.page, assetUrl },
        rank: rank * 3 + 1,
      });
    }
    for (const each of design.files.values()) {
      if (designFileKind(each.file) !== "part") continue;
      const part = readPart(each.file, each.text);
      const name = partWords(part.name);
      const rank = rankOf(name);
      if (rank === null) continue;
      all.push({
        id: `design:${design.path}:${each.file}`,
        kind: "component",
        design: design.path,
        designName: design.name,
        file: each.file,
        name,
        picture: { text: variantsScreen(part), design: inputs.page, assetUrl },
        rank: rank * 3 + 2,
      });
    }
  });
  return all
    .toSorted((a, b) => a.rank - b.rank)
    .slice(0, MENTIONS_SHOWN)
    .map(({ rank: _rank, ...mention }) => mention);
}

/** What a pick of a mention points at, as pointing at it on the canvas would. */
export function mentionPointed(mention: DesignMention): PointedDesign {
  if (mention.kind === "design" || mention.file === null)
    return { design: mention.design, name: mention.designName, at: [] };
  return {
    design: mention.design,
    at: [{ kind: mention.kind, file: mention.file, title: mention.name }],
  };
}
