/**
 * What leaves the design: the selection (screens or elements; nothing selected, every screen)
 * exported as files, or copied as a picture, a drawing, HTML or its Tailwind source. Every picture
 * is the browser's own drawing of the screen (`exportFrame.ts`).
 */
import { composeScreen } from "@t3tools/shared/design/compose";
import { designFileKind } from "@t3tools/shared/design/format";
import { htmlFile } from "@t3tools/shared/design/io/htmlOut";
import { writePdf, type PdfPage } from "@t3tools/shared/design/io/pdf";
import { deckOf } from "@t3tools/shared/design/io/slides";
import type { NodeId } from "@t3tools/shared/design/model";
import { nodeSource } from "@t3tools/shared/design/tree";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";

import { writeItemsToClipboard, writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import type { CanvasAct } from "../canvas/canvasActs";
import type { DesignSession, DesignSessionStore } from "../designSession";
import { composeLibraryOf, pageFilesOf } from "../panel/designFiles";
import { drawScreen, rasterize, type PictureType } from "./exportFrame";
import type { Drawn } from "./exportRuntime";

export const EXPORT_FORMATS = ["png", "jpeg", "webp", "svg", "pdf", "html"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const FORMAT_NAMES: Readonly<Record<ExportFormat, string>> = {
  png: "PNG",
  jpeg: "JPEG",
  webp: "WEBP",
  svg: "SVG",
  pdf: "PDF",
  html: "HTML",
};

/** Formats drawn as pixels, which take a scale. */
export const isPictureFormat = (format: ExportFormat) =>
  format === "png" || format === "jpeg" || format === "webp";

export interface ExportSetting {
  readonly format: ExportFormat;
  /** 1–3: pixels per CSS pixel. */
  readonly scale: number;
}

/**
 * The files an export makes, as the person last set them (the inspector's Export rows, ⇧⌘E):
 * one person's habit for the page's life, not the design's.
 */
let exportRows: ReadonlyArray<ExportSetting> = [{ format: "png", scale: 2 }];
const rowListeners = new Set<() => void>();
export const readExportRows = () => exportRows;
export const setExportRows = (next: ReadonlyArray<ExportSetting>) => {
  exportRows = next;
  for (const listener of rowListeners) listener();
};
export const watchExportRows = (listener: () => void) => {
  rowListeners.add(listener);
  return () => {
    rowListeners.delete(listener);
  };
};

const PICTURE_TYPES: Readonly<Record<"png" | "jpeg" | "webp", PictureType>> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/** One thing to export: a screen, or an element of one. */
interface Exported {
  readonly screen: string;
  readonly node: NodeId | null;
  /** Its name in a file name: the screen's title, the layer's name. */
  readonly name: string;
}

/** What an export takes: the selected elements or screens, else every screen. */
export function exportedOf(session: DesignSession): ReadonlyArray<Exported> {
  const selection = session.selection;
  if (selection.kind === "nodes") {
    const tree = session.tree(selection.screen);
    return selection.nodes.map((node) => ({
      screen: selection.screen,
      node,
      name: tree?.nodes.get(node)?.label ?? "element",
    }));
  }
  const screens = selection.kind === "screens" ? selection.screens : session.screens;
  return screens
    .filter((screen) => designFileKind(screen) === "screen")
    .map((screen) => ({ screen, node: null, name: session.screenName(screen) }));
}

/** The words an export's press says: `Home`, `3 screens`, `Hero`. */
export function exportedWords(session: DesignSession): string {
  const exported = exportedOf(session);
  if (exported.length === 1) return exported[0]!.name;
  return countWords(exported.length, session.selection.kind === "nodes" ? "element" : "screen");
}

const fileStem = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[^\w\s-]+/gu, "")
    .trim()
    .replace(/\s+/gu, "-")
    .slice(0, 60) || "design";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** A PDF page from a drawing: a JPEG of it at `scale`, its words over it. */
async function pdfPage(drawn: Drawn, scale: number): Promise<PdfPage> {
  const jpeg = await rasterize(drawn, scale, "image/jpeg", 0.9);
  return {
    width: drawn.width,
    height: drawn.height,
    jpeg: await bytesOf(jpeg),
    pixelWidth: Math.max(1, Math.round(drawn.width * scale)),
    pixelHeight: Math.max(1, Math.round(drawn.height * scale)),
    words: drawn.words,
  };
}

/** What a missing address is to the person: a font's family, a picture's file name. */
function missingName(url: string): string {
  const font = /family=([^:&]+)/u.exec(url)?.[1];
  if (font) return decodeURIComponent(font.replaceAll("+", " "));
  try {
    return decodeURIComponent(new URL(url).pathname.split("/").at(-1) ?? "") || url;
  } catch {
    return url;
  }
}

/** Each setting's files for what is selected; one PDF holds them all, a page each. */
export async function exportSelection(
  store: DesignSessionStore,
  settings: ReadonlyArray<ExportSetting>,
  only?: ReadonlyArray<Exported>,
  deckName?: string,
): Promise<void> {
  const session = store.getState();
  const exported = only ?? exportedOf(session);
  if (exported.length === 0 || settings.length === 0) return;
  const missing = new Set<string>();
  try {
    const drawings: Drawn[] = [];
    for (const item of exported) {
      const drawn = await drawScreen(session, item.screen, item.node, {
        vector: settings.some((setting) => setting.format === "svg"),
      });
      for (const url of drawn.missing) missing.add(missingName(url));
      drawings.push(drawn);
    }
    for (const setting of settings) {
      const suffix =
        isPictureFormat(setting.format) && setting.scale !== 1 ? `@${setting.scale}x` : "";
      if (setting.format === "pdf") {
        const pages = await Promise.all(
          drawings.map((drawn) => pdfPage(drawn, Math.max(2, setting.scale))),
        );
        const name =
          deckName ??
          (exported.length === 1 ? exported[0]!.name : (session.manifest.name ?? "Design"));
        download(new Blob([writePdf(pages)], { type: "application/pdf" }), `${fileStem(name)}.pdf`);
        continue;
      }
      for (const [index, drawn] of drawings.entries()) {
        const item = exported[index]!;
        const stem = `${fileStem(item.name)}${suffix}`;
        if (setting.format === "svg") {
          download(new Blob([drawn.vector ?? drawn.svg], { type: "image/svg+xml" }), `${stem}.svg`);
        } else if (setting.format === "html") {
          download(
            new Blob(
              [
                htmlFile({
                  title: item.name,
                  css: drawn.css,
                  body: drawn.html,
                  theme: drawn.theme,
                }),
              ],
              {
                type: "text/html",
              },
            ),
            `${stem}.html`,
          );
        } else {
          const picture = await rasterize(drawn, setting.scale, PICTURE_TYPES[setting.format]);
          download(picture, `${stem}.${setting.format === "jpeg" ? "jpg" : setting.format}`);
        }
      }
    }
    if (missing.size > 0) {
      const names = [...missing];
      store
        .getState()
        .say(
          `${listWords(names)} could not be put in: the export lacks ${oneOrMany(names.length, "it", "them")}.`,
        );
    }
  } catch (error) {
    store.getState().say(failureWords(error, "The export did not finish."));
  }
}

export type CopyFormat = "png" | "svg" | "html" | "tailwind";

export const COPY_NAMES: Readonly<Record<CopyFormat, string>> = {
  png: "Copy as PNG",
  svg: "Copy as SVG",
  html: "Copy as HTML",
  tailwind: "Copy as Tailwind",
};

/**
 * The selection's own markup with its components drawn in: Tailwind classes as the file writes
 * them, which another Tailwind page shows as they are here.
 */
export function tailwindOf(session: DesignSession): string | null {
  const selection = session.selection;
  const design = pageFilesOf(session.files);
  const compose = (text: string) =>
    composeScreen({
      text,
      design,
      library: composeLibraryOf(session.library),
      assetUrl: () => null,
      tailwindUrl: "",
      marked: false,
    }).live.body.trim();
  if (selection.kind === "nodes") {
    const text = session.files.get(selection.screen)?.text;
    const tree = session.tree(selection.screen);
    if (!text || !tree) return null;
    const source = selection.nodes.map((node) => nodeSource(text, tree, node).trim()).join("\n");
    return compose(`<body>${source}</body>`);
  }
  if (selection.kind === "screens" && selection.screens.length === 1) {
    const text = session.files.get(selection.screens[0]!)?.text;
    return text === undefined ? null : compose(text);
  }
  return null;
}

/** Whether a copy can be made of what is selected: one screen or elements of one. */
export const canCopy = (session: DesignSession) =>
  session.selection.kind === "nodes" ||
  (session.selection.kind === "screens" && session.selection.screens.length === 1);

/** Puts the selection on the clipboard; the picture is made while the clipboard waits for it. */
export function copySelection(store: DesignSessionStore, format: CopyFormat): void {
  const session = store.getState();
  if (!canCopy(session)) return;
  const say = (text: string) => store.getState().say(text);
  if (format === "tailwind") {
    const source = tailwindOf(session);
    if (source !== null) void writeTextToClipboard(source).then(() => say("Copied as Tailwind."));
    return;
  }
  const exported = exportedOf(session);
  // Several elements of one screen are one picture or one drawing of their union, as they stand.
  const selection = session.selection;
  const drawing =
    (format === "png" || format === "svg") &&
    selection.kind === "nodes" &&
    selection.nodes.length > 1
      ? drawScreen(session, selection.screen, selection.nodes, { vector: format === "svg" }).then(
          (drawn) => [drawn],
        )
      : Promise.all(
          exported.map((item) =>
            drawScreen(session, item.screen, item.node, {
              plain: format === "html",
              vector: format === "svg",
            }),
          ),
        );
  const failed = (error: unknown) => say(failureWords(error, "That could not be copied."));
  const blob = (text: Promise<string>, type: string) =>
    text.then((value) => new Blob([value], { type }));
  if (format === "png") {
    const png = drawing.then((drawings) => rasterize(drawings[0]!, 2, "image/png"));
    writeItemsToClipboard({ "image/png": png }, "a picture").then(
      () => say("Copied as a picture."),
      failed,
    );
    return;
  }
  if (format === "svg") {
    const svg = drawing.then((drawings) => drawings[0]!.vector ?? drawings[0]!.svg);
    writeItemsToClipboard({ "text/plain": blob(svg, "text/plain") }, "a drawing").then(
      () => say("Copied as SVG."),
      failed,
    );
    return;
  }
  const html = drawing.then((drawings) =>
    drawings.map((drawn) => drawn.plain ?? drawn.html).join("\n"),
  );
  writeItemsToClipboard(
    { "text/html": blob(html, "text/html"), "text/plain": blob(html, "text/plain") },
    "HTML",
  ).then(() => say("Copied as HTML."), failed);
}

/** The slides, in their order, as one PDF: a page each. */
export function exportDeck(store: DesignSessionStore): Promise<void> {
  const session = store.getState();
  const slides = deckOf(
    session.manifest.slides,
    session.screens.filter((screen) => designFileKind(screen) === "screen"),
  );
  return exportSelection(
    store,
    [{ format: "pdf", scale: 2 }],
    slides.map((screen) => ({
      screen,
      node: null,
      name: session.screenName(screen),
    })),
    `${session.manifest.name ?? "Design"} slides`,
  );
}

// ── As acts of the canvas: ⌘P and the menu under a right press ───────────────────────────────

const exportsSomething = (session: DesignSession) => exportedOf(session).length > 0;

const exportAs = (format: ExportFormat): CanvasAct => ({
  id: `export-${format}`,
  name: `Export as ${FORMAT_NAMES[format]}`,
  group: "Export",
  keys: null,
  can: exportsSomething,
  run: (store) => void exportSelection(store, [{ format, scale: isPictureFormat(format) ? 2 : 1 }]),
});

const copyAs = (format: CopyFormat): CanvasAct => ({
  id: `copy-${format}`,
  name: COPY_NAMES[format],
  group: "Export",
  keys: null,
  can: canCopy,
  run: (store) => copySelection(store, format),
});

export const COPY_ACT_IDS = ["copy-png", "copy-svg", "copy-html", "copy-tailwind"] as const;

export const EXPORT_ACTS: ReadonlyArray<CanvasAct> = [
  {
    id: "export",
    name: "Export",
    group: "Export",
    keys: "⇧⌘E",
    can: (session) => exportsSomething(session) && readExportRows().length > 0,
    run: (store) => void exportSelection(store, readExportRows()),
  },
  ...EXPORT_FORMATS.map(exportAs),
  {
    id: "export-deck",
    name: "Export the slides as a PDF",
    group: "Export",
    keys: null,
    can: (session) => session.screens.some((screen) => designFileKind(screen) === "screen"),
    run: (store) => void exportDeck(store),
  },
  copyAs("png"),
  copyAs("svg"),
  copyAs("html"),
  copyAs("tailwind"),
];
