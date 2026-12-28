/**
 * What the composer's `@` offers of the Mate's designs: a whole design, one of its screens or one of
 * its components, each by its name with a picture, and the pointing a pick makes of it, the same
 * chip as pointing at it on the canvas.
 */
import type { DesignPageFiles } from "@t3tools/shared/design/compose";
import type { DesignText } from "@t3tools/shared/design/model";
import { designFileKind } from "@t3tools/shared/design/format";
import { nameOfFile, partWords, readPart } from "@t3tools/shared/design/parts";

import type { PointedDesign } from "../pointed";
import { variantsScreen } from "../system/components.logic";
import { assetUrlOf, pageFilesOf } from "./designFiles";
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
export const MENTIONS_SHOWN = 6;

/** A design as `@` reads it: its folder, its name, its files once they are read. */
export interface MentionedDesign {
  readonly path: string;
  readonly name: string;
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
}

/** A mention before it is shown: its picture is made only for the few that stand in the menu. */
type Found = Omit<DesignMention, "picture"> & {
  readonly rank: number;
  readonly picture: () => DesignMention["picture"];
};

/**
 * What `@` offers for what is typed after it: with nothing typed, the designs themselves; else every
 * design, screen and component whose name starts a word with it, a name that starts with it first,
 * then designs before screens before components. Only names are read to find them (a screen's from
 * its head, once per text; a component's from its file); only the few shown get their pictures.
 */
export function designMentions(
  designs: ReadonlyArray<MentionedDesign>,
  query: string,
): ReadonlyArray<DesignMention> {
  const typed = query.trim().toLowerCase();
  const all: Array<Found> = [];
  const rankOf = (name: string): number | null => {
    if (typed === "") return 0;
    const words = name.toLowerCase();
    if (words.startsWith(typed)) return 0;
    return words.split(/[\s·,/-]+/u).some((word) => word.startsWith(typed)) ? 1 : null;
  };
  designs.forEach((design) => {
    const named = { design: design.path, designName: design.name };
    const designRank = rankOf(design.name);
    if (designRank !== null)
      all.push({
        id: `design:${design.path}`,
        kind: "design",
        ...named,
        file: null,
        name: design.name,
        picture: () => {
          const first = [...design.files.values()]
            .filter((each) => designFileKind(each.file) === "screen")
            .toSorted((a, b) => a.file.localeCompare(b.file))[0];
          return first === undefined ? null : pictureOf(design, first.text);
        },
        rank: designRank * 3,
      });
    if (typed === "") return;
    // Its screens by their files, as the design lists them.
    const files = [...design.files.values()].toSorted((a, b) => a.file.localeCompare(b.file));
    for (const each of files) {
      const kind = designFileKind(each.file);
      if (kind === "screen") {
        const name = screenNameIn(design.files, each.file);
        const rank = rankOf(name);
        if (rank === null) continue;
        all.push({
          id: `design:${design.path}:${each.file}`,
          kind: "screen",
          ...named,
          file: each.file,
          name,
          picture: () => pictureOf(design, each.text),
          rank: rank * 3 + 1,
        });
      } else if (kind === "part") {
        const name = partWords(nameOfFile(each.file));
        const rank = rankOf(name);
        if (rank === null) continue;
        all.push({
          id: `design:${design.path}:${each.file}`,
          kind: "component",
          ...named,
          file: each.file,
          name,
          picture: () => pictureOf(design, variantsOf(each)),
          rank: rank * 3 + 2,
        });
      }
    }
  });
  return all
    .toSorted((a, b) => a.rank - b.rank)
    .slice(0, MENTIONS_SHOWN)
    .map(({ rank: _rank, picture, ...mention }) => ({ ...mention, picture: picture() }));
}

/**
 * A picture's inputs, made once per read of a design's files and pictures: a picture shown again,
 * at the next letter or as another design arrives, is the same picture, never composed anew.
 */
const pageFiles = new WeakMap<ReadonlyMap<string, DesignText>, DesignPageFiles>();
const addresses = new WeakMap<
  ReadonlyMap<string, { readonly url: string }>,
  (file: string) => string | null
>();

function pictureOf(design: MentionedDesign, text: string): NonNullable<DesignMention["picture"]> {
  let page = pageFiles.get(design.files);
  if (page === undefined) {
    page = pageFilesOf(design.files);
    pageFiles.set(design.files, page);
  }
  let assetUrl = addresses.get(design.assets);
  if (assetUrl === undefined) {
    assetUrl = assetUrlOf(design.assets);
    addresses.set(design.assets, assetUrl);
  }
  return { text, design: page, assetUrl };
}

/** A component's picture, its variants side by side: its template read once per text of it. */
const variants = new WeakMap<DesignText, string>();

function variantsOf(part: DesignText): string {
  let text = variants.get(part);
  if (text === undefined) {
    text = variantsScreen(readPart(part.file, part.text));
    variants.set(part, text);
  }
  return text;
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
