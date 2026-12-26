/**
 * A Figma file dropped or Figma's clipboard pasted, brought into the design as one change: its
 * frames new screens, its components parts, its variables the theme (added to the design's own),
 * its pictures put in first so the files name them; layers copied outside a frame go where the
 * paste goes. The person is told what came and what could not.
 */
import { FIGMA_PICTURE, type FigmaImport } from "@t3tools/shared/design/io/figma";
import {
  canvasesNamed,
  designFileKind,
  MANIFEST_FILE,
  readManifest,
  rowUnder,
  THEME_FILE,
  writeManifest,
} from "@t3tools/shared/design/format";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import { madeMeanwhileLine } from "../people/clashLines";

import { screenBox, type DesignSessionStore, type FileChange } from "../designSession";
import type { FigmaAsk, FigmaTold } from "./figmaWorker";
import { lighterPicture } from "./lighterPicture";

type Place = {
  readonly screen: string;
  readonly parent: string;
  readonly index: number;
} | null;

/** A picture's or a film's kind by its first bytes: Figma names them by hash alone. */
function pictureType(bytes: Uint8Array): { type: string; extension: string } {
  const at = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (at(4, 8) === "ftyp")
    return at(8, 10) === "qt"
      ? { type: "video/quicktime", extension: "mov" }
      : { type: "video/mp4", extension: "mp4" };
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)
    return { type: "video/webm", extension: "webm" };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { type: "image/jpeg", extension: "jpg" };
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return { type: "image/gif", extension: "gif" };
  if (bytes[8] === 0x57 && bytes[9] === 0x45) return { type: "image/webp", extension: "webp" };
  if (bytes[0] === 0x3c && bytes[1] === 0x73) return { type: "image/svg+xml", extension: "svg" };
  return { type: "image/png", extension: "png" };
}

/**
 * Where the screens a file brings stand: to each other as on its own canvas, under what stands on
 * the design already (`rowUnder`), so nothing comes over a page. Both readers' (Figma, pen.dev).
 */
export function broughtPlaces(
  store: DesignSessionStore,
  places: Readonly<Record<string, { readonly x: number; readonly y: number }>>,
): Record<string, { x: number; y: number }> {
  const entries = Object.entries(places);
  if (entries.length === 0) return {};
  const state = store.getState();
  const standing = state.screens.flatMap((screen) => screenBox(state, screen) ?? []);
  const left = Math.min(...entries.map(([, at]) => at.x));
  const top = Math.min(...entries.map(([, at]) => at.y));
  const under = standing.length === 0 ? { x: 0, y: 0 } : rowUnder(standing);
  return Object.fromEntries(
    entries.map(([file, at]) => [file, { x: at.x - left + under.x, y: at.y - top + under.y }]),
  );
}

/**
 * The design's canvases with a file's own: a canvas of the same name takes its pages in, the rest
 * come after. A design on one canvas has it named first with its pages on it, as when a second
 * canvas is made by hand (`canvasesNamed`). Both readers' (Figma, pen.dev).
 */
export function joinCanvases(
  store: DesignSessionStore,
  current: ReadonlyArray<{ readonly name: string; readonly screens: ReadonlyArray<string> }>,
  brought: ReadonlyArray<{ readonly name: string; readonly screens: ReadonlyArray<string> }>,
): Array<{ name: string; screens: string[] }> {
  const standing =
    brought.length === 0
      ? []
      : store.getState().screens.filter((file) => designFileKind(file) === "screen");
  const pages = (standing.length > 0 ? canvasesNamed(current, standing) : current).map((page) => ({
    name: page.name,
    screens: [...page.screens],
  }));
  for (const page of brought) {
    const same = pages.find((each) => each.name === page.name);
    if (same) same.screens.push(...page.screens.filter((file) => !same.screens.includes(file)));
    else pages.push({ name: page.name, screens: [...page.screens] });
  }
  return pages;
}

/** The design's theme with Figma's added: its imports first, as CSS needs them, then the rest. */
export function joinTheme(current: string | null, added: string): string {
  if (current === null || current.trim() === "") return added;
  const imports = added.match(/^@import[^\n]*\n?/gmu) ?? [];
  const rest = added.replace(/^@import[^\n]*\n?/gmu, "").trim();
  const fresh = imports.filter((line) => !current.includes(line.trim()));
  return `${fresh.join("")}${current.trimEnd()}\n\n${rest}\n`;
}

/**
 * The design files of a Figma file or copy, made in a worker; `told` hears how far it is. A
 * worker per bringing: it holds the whole document, and ends with its answer.
 */
function convertFigma(
  ask: FigmaAsk,
  told: (stage: "components" | "screens", done: number, total: number) => void,
): Promise<FigmaImport> {
  const worker = new Worker(new URL("./figmaWorker.ts", import.meta.url), { type: "module" });
  return new Promise<FigmaImport>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<FigmaTold>) => {
      const message = event.data;
      if (message.kind === "progress") {
        told(message.stage, message.done, message.total);
        return;
      }
      worker.terminate();
      if (message.kind === "done") resolve(message.design);
      else reject(new Error(message.message));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || "That Figma file could not be read."));
    };
    worker.postMessage(ask, ask.kind === "file" ? [ask.bytes] : []);
  });
}

/** What a Figma file or copy is asked as, before the design's own file names are known. */
export type FigmaSource =
  | { readonly kind: "file"; readonly bytes: ArrayBuffer }
  | { readonly kind: "clipboard"; readonly html: string };

export async function bringFigma(
  store: DesignSessionStore,
  place: Place,
  source: FigmaSource,
  /**
   * Where how far it is goes: the canvas's notice, or the sheet that says a new design's file
   * comes (`StartFromFile`), its words the one place.
   */
  howFar: (words: string) => void = (words) => store.getState().say(words),
): Promise<boolean> {
  const s = () => store.getState();
  // How far it is, said at most four times a second: "Bringing in 12 of 40 screens".
  let saidAt = 0;
  const tell = (words: string, done: number, total: number) => {
    const now = performance.now();
    if (now - saidAt < 250 && done < total) return;
    saidAt = now;
    howFar(words);
  };
  const told = (stage: "components" | "screens", done: number, total: number) =>
    tell(
      stage === "screens"
        ? `Bringing in ${done} of ${countWords(total, "page")}`
        : `Bringing in the components: ${done} of ${total}`,
      done,
      total,
    );
  const taken = [...s().files.keys()];
  let design: FigmaImport;
  try {
    design = await convertFigma({ ...source, taken }, told);
  } catch (error) {
    s().say(failureWords(error, "That Figma file could not be read."));
    return false;
  }
  // Its pictures first: the files name them by the design's own file names. Each is made lighter
  // (`lighterPicture`, as the door it goes through would) while the one before it travels.
  const names = new Map<string, string>();
  const files = [...design.pictures].map(([hash, bytes]) => {
    const { type, extension } = pictureType(bytes);
    const file = new File([new Uint8Array(bytes)], `figma-${hash.slice(0, 8)}.${extension}`, {
      type,
    });
    return { hash, file };
  });
  let coming = files[0] ? lighterPicture(files[0].file) : null;
  for (const [index, { hash }] of files.entries()) {
    const ready = await coming!;
    coming = files[index + 1] ? lighterPicture(files[index + 1]!.file) : null;
    names.set(hash, await s().putAsset(ready));
    const all = files.length;
    tell(`Putting in ${String(index + 1)} of ${countWords(all, "picture")}`, index + 1, all);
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
    refused: madeMeanwhileLine(s().files, entry.file, entry.text),
  }));
  // Its screens stand as on Figma's canvas; Figma's pages are the design's pages beside its own:
  // a page of the same name takes them in.
  const placed = broughtPlaces(store, design.places);
  if (design.pages.length > 0 || Object.keys(placed).length > 0) {
    changes.push({
      file: MANIFEST_FILE,
      apply: (current: string | null) => {
        const manifest = readManifest(current);
        const pages = joinCanvases(store, manifest.pages, design.pages);
        return writeManifest(current, {
          ...manifest,
          pages,
          places: { ...manifest.places, ...placed },
        });
      },
      refused: "The design's pages changed meanwhile, so Figma's were not added.",
    });
  }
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
  // Shown whole, nothing chosen: no card or sheet comes over what just came.
  if (screens.length > 0) s().see(screens.flatMap((entry) => screenBox(s(), entry.file) ?? []));

  const came = [
    ...(screens.length > 0 ? [countWords(screens.length, "page")] : []),
    ...(parts.length > 0 ? [countWords(parts.length, "component")] : []),
    ...(names.size > 0 ? [countWords(names.size, "picture")] : []),
  ];
  // What could not come, said by what it was: "2 shapes filled with a picture".
  const lost = [
    ...(design.missing > 0
      ? [
          `${listWords([...design.left].map(([one, { many, count }]) => countWords(count, one, many)))} could not come and ${oneOrMany(design.missing, "stands", "stand")} as an empty box`,
        ]
      : []),
    ...(design.skipped.size > 0
      ? [
          `${listWords([...design.skipped].map(([one, { many, count }]) => countWords(count, one, many)))} did not come`,
        ]
      : []),

    ...(design.picturesMissing > 0
      ? [
          `${countWords(design.picturesMissing, "picture")} Figma did not put in its copy (drop the .fig file to keep them)`,
        ]
      : []),
  ];
  // What came simplified is said too: nothing is drawn otherwise than the file has it unsaid.
  const near =
    design.near.size > 0
      ? ` Drawn simpler: ${listWords([...design.near].map(([one, { many, count }]) => countWords(count, one, many)))}.`
      : "";
  s().say(
    `From Figma: ${came.length > 0 ? listWords(came) : "layers"}.${lost.length > 0 ? ` ${listWords(lost)}.` : ""}${near}`,
  );
  return true;
}
