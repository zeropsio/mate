/**
 * A design's own fonts by hand: a font file is put among the design's files, where the Mate reads
 * what it is called and how heavy it is, and said to every page by one `@font-face` in the theme
 * file (`shared/design/fonts.ts` writes it, the one place that does). Whoever brings a font, a file
 * dropped on the canvas, the Font list's "Add a font", a page read from the web, comes here.
 */
import { THEME_FILE } from "@t3tools/shared/design/format";
import {
  addFontFace,
  FONT_BYTES_MOST,
  FONT_FILE,
  fontNamed,
  fontTooLarge,
  isFontBytes,
  removeFontFamily,
} from "@t3tools/shared/design/fonts";
import type { DesignToken } from "@t3tools/shared/design/model";
import { failureWords } from "@t3tools/shared/failureWords";

import type { DesignSessionStore } from "../designSession";

export const isFontFile = (file: { readonly name: string }) => FONT_FILE.test(file.name);

/** Whether a file nobody knows by its name is a font all the same: its first bytes say. */
export const isFontByBytes = async (file: File): Promise<boolean> =>
  isFontBytes(new Uint8Array(await file.slice(0, 4).arrayBuffer()));

/** The font files a picker offers. */
export const FONT_ACCEPT = ".woff2,.woff,.ttf,.otf";

/**
 * Puts a font into the design: its file among the design's, its face in the theme file. Answers
 * its family, or null when it was refused (too large: said to the person in a plain sentence).
 */
export async function addDesignFont(store: DesignSessionStore, file: File): Promise<string | null> {
  if (file.size > FONT_BYTES_MOST) {
    store.getState().say(fontTooLarge(file.name, file.size));
    return null;
  }
  if (!(await isFontByBytes(file))) {
    store
      .getState()
      .say(`${file.name} is not a font: a design takes .woff2, .woff, .ttf and .otf files.`);
    return null;
  }
  let put: Awaited<ReturnType<ReturnType<DesignSessionStore["getState"]>["putFont"]>>;
  try {
    put = await store.getState().putFont(file);
  } catch {
    // The Mate is away, or the person may only look: said, never silent.
    store.getState().say(`${file.name} could not be put into the design.`);
    return null;
  }
  // The Mate read the file's own tables as it took it in; a font that says nothing, or a Mate
  // that reads none, leaves the file's name to say it.
  const named = put.font ?? fontNamed(file.name);
  const asset = put.file;
  // A change of files alone answers nothing (`changeDesign` answers a screen's edit): the face
  // is written unless the person may no longer edit, which the session says itself.
  if (!store.getState().mayEdit) return null;
  store.getState().changeDesign({
    files: [
      {
        file: THEME_FILE,
        apply: (text) => addFontFace(text ?? "", { ...named, file: asset }),
        refused: "The font could not be added to the theme.",
      },
    ],
  });
  return named.family;
}

/**
 * Takes an open font into the design by its name: the Mate fetches its files (and its licence)
 * into the design, and each file's face is written into the theme, in one change. Answers the
 * family, or null when it did not come: the Mate's own words are said.
 */
export async function takeOpenFont(store: DesignSessionStore, id: string): Promise<string | null> {
  if (!store.getState().mayEdit) return null;
  try {
    const taken = await store.getState().takeFont(id);
    store.getState().changeDesign({
      files: [
        {
          file: THEME_FILE,
          apply: (text) =>
            taken.files.reduce(
              (theme, each) => addFontFace(theme, { ...each.font, file: each.file }),
              text ?? "",
            ),
          refused: "The font could not be added to the theme.",
        },
      ],
    });
    return taken.family;
  } catch (error) {
    store.getState().say(failureWords(error, "The font could not be taken into the design."));
    return null;
  }
}

/** Takes a family out of the design's fonts: its faces leave the theme file, in one change. */
export function removeDesignFont(store: DesignSessionStore, family: string) {
  store.getState().changeDesign({
    files: [
      {
        file: THEME_FILE,
        apply: (text) => removeFontFamily(text ?? "", family).theme,
        refused: "The font could not be taken out of the theme.",
      },
    ],
  });
}

/**
 * What text set in a family shows in once the family is gone: the next font of the variable that
 * lists it first (`--font-display: "Inter", Georgia, serif` falls back to Georgia), else the
 * browser's own.
 */
export function fallbackOf(family: string, tokens: ReadonlyArray<DesignToken>): string {
  for (const token of tokens) {
    if (token.kind !== "font") continue;
    const [first, next] = token.value
      .split(",")
      .map((each) => each.trim().replace(/^(["'])(.*)\1$/u, "$2"));
    if (first === family && next !== undefined && next !== "") return next;
  }
  return "the browser's own font";
}

/** The name a design's family is loaded under into this app, to draw its sample in a list. */
export const sampleFamily = (family: string) => `mate design ${family}`;
