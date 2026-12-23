/**
 * A Figma file dropped or Figma's clipboard pasted, brought into the design as one change: its
 * frames new screens, its components parts, its variables the theme (added to the design's own),
 * its pictures put in first so the files name them; layers copied outside a frame go where the
 * paste goes. The person is told what came and what could not.
 */
import { FIGMA_PICTURE, figmaToDesign, type FigmaDocument } from "@t3tools/shared/design/io/figma";
import { THEME_FILE } from "@t3tools/shared/design/format";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";

import type { DesignSessionStore, FileChange } from "../designSession";

type Place = {
  readonly screen: string;
  readonly parent: string;
  readonly index: number;
} | null;

/** A picture's kind by its first bytes: Figma names pictures by hash alone. */
function pictureType(bytes: Uint8Array): { type: string; extension: string } {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { type: "image/jpeg", extension: "jpg" };
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return { type: "image/gif", extension: "gif" };
  if (bytes[8] === 0x57 && bytes[9] === 0x45) return { type: "image/webp", extension: "webp" };
  return { type: "image/png", extension: "png" };
}

/** The design's theme with Figma's added: its imports first, as CSS needs them, then the rest. */
function joinTheme(current: string | null, added: string): string {
  if (current === null || current.trim() === "") return added;
  const imports = added.match(/^@import[^\n]*\n?/gmu) ?? [];
  const rest = added.replace(/^@import[^\n]*\n?/gmu, "").trim();
  const fresh = imports.filter((line) => !current.includes(line.trim()));
  return `${fresh.join("")}${current.trimEnd()}\n\n${rest}\n`;
}

export async function bringFigma(
  store: DesignSessionStore,
  place: Place,
  document: FigmaDocument,
): Promise<boolean> {
  const s = () => store.getState();
  const design = figmaToDesign(document, (file) => s().files.has(file));
  // Its pictures first: the files name them by the design's own file names.
  const names = new Map<string, string>();
  for (const [hash, bytes] of design.pictures) {
    const { type, extension } = pictureType(bytes);
    const copy = new Uint8Array(bytes);
    names.set(
      hash,
      await s().putAsset(new File([copy], `figma-${hash.slice(0, 8)}.${extension}`, { type })),
    );
  }
  const named = (text: string) =>
    text.replace(
      new RegExp(`${FIGMA_PICTURE}([0-9a-f]{40})`, "gu"),
      (whole, hash: string) => names.get(hash) ?? whole,
    );

  const screens = design.files.filter(
    (file) => !file.file.includes("/") && file.file !== THEME_FILE,
  );
  const parts = design.files.filter((file) => file.file.startsWith("parts/"));
  const changes: FileChange[] = design.files.map((entry) => ({
    file: entry.file,
    apply: (current: string | null) =>
      entry.file === THEME_FILE
        ? joinTheme(current, named(entry.text))
        : current === null
          ? named(entry.text)
          : undefined,
    refused: `${entry.file} was made meanwhile by someone else, so Figma's was not saved.`,
  }));
  const loose = design.loose === null ? null : named(design.loose);
  const screen =
    place === null || loose === null
      ? undefined
      : {
          file: place.screen,
          edits: [
            { kind: "insert" as const, parent: place.parent, index: place.index, html: loose },
          ],
        };
  if (changes.length === 0 && screen === undefined) {
    s().say("That Figma copy holds nothing this can draw.");
    return false;
  }
  s().changeDesign({ files: changes, ...(screen ? { screen } : {}) });
  if (screens.length > 0) {
    s().select({ kind: "screens", screens: screens.map((entry) => entry.file) });
    s().fitSelection();
  }

  const came = [
    ...(screens.length > 0 ? [countWords(screens.length, "screen")] : []),
    ...(parts.length > 0 ? [countWords(parts.length, "component")] : []),
    ...(names.size > 0 ? [countWords(names.size, "picture")] : []),
  ];
  const lost = [
    ...(design.missing > 0
      ? [
          `${countWords(design.missing, "layer")} could not be carried and ${oneOrMany(design.missing, "stands", "stand")} as an empty box`,
        ]
      : []),
    ...(design.picturesMissing > 0
      ? [
          `${countWords(design.picturesMissing, "picture")} Figma did not put in its copy (drop the .fig file to keep them)`,
        ]
      : []),
  ];
  s().say(
    `From Figma: ${came.length > 0 ? listWords(came) : "layers"}.${lost.length > 0 ? ` ${listWords(lost)}.` : ""}`,
  );
  return true;
}
