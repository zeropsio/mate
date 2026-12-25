/**
 * What leaves the design: the selection (screens or elements; nothing selected, every screen)
 * exported as files, or copied as a picture, a drawing, HTML or its Tailwind source. Every picture
 * is the browser's own drawing of the screen (`exportFrame.ts`).
 */
import { composeScreen } from "@t3tools/shared/design/compose";
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import { sessionPages } from "../sessionPages";
import { htmlFile, stylesAsClasses } from "@t3tools/shared/design/io/htmlOut";
import { writePdf, type PdfPage } from "@t3tools/shared/design/io/pdf";
import { screenOf, withMoves } from "@t3tools/shared/design/io/play";
import { toReact } from "@t3tools/shared/design/io/react";
import {
  siteFiles,
  siteScreens,
  TAILWIND_FILE,
  zipSite,
  type SiteScreen,
  pressScripts,
} from "@t3tools/shared/design/io/site";
import { waysNamed } from "@t3tools/shared/design/io/ways";
import type { NodeId } from "@t3tools/shared/design/model";
import { MASK_ATTRIBUTE } from "@t3tools/shared/design/naming";
import { nodeSource } from "@t3tools/shared/design/tree";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import { viewerScript, viewerStyle } from "virtual:design-viewer";

import { writeItemsToClipboard, writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import type { CanvasAct } from "../canvas/canvasActs";
import type { DesignSession, DesignSessionStore } from "../designSession";
import { askDrawn } from "../paint/usePaintFrame";
import { composeLibraryOf, pageFilesOf } from "../panel/designFiles";
import { designNameOf } from "../panel/designPointing";
import { designTailwindUrl } from "../panel/designTailwind";
import {
  drawScreen,
  pageWithFilesInside,
  rulesBroughtIn,
  pictureScale,
  rasterize,
  type PictureType,
} from "./exportFrame";
import { screensInOrder, slidesOf } from "./playing";
import { designFileAsData, type Drawn } from "./exportRuntime";

export const EXPORT_FORMATS = [
  "png",
  "jpeg",
  "webp",
  "svg",
  "pdf",
  "html",
  "react",
  "folder",
] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const FORMAT_NAMES: Readonly<Record<ExportFormat, string>> = {
  png: "PNG",
  jpeg: "JPEG",
  webp: "WebP",
  svg: "SVG",
  pdf: "PDF",
  html: "HTML",
  react: "React",
  folder: "Folder",
};

/**
 * What the Export list offers for what is chosen: a page's or an element's files; with nothing
 * chosen, the whole design as a folder too (`siteOf`), which is of no page.
 */
export const formatsFor = (session: DesignSession): ReadonlyArray<ExportFormat> =>
  session.selection.kind === "none" ? EXPORT_FORMATS : PAGE_FORMATS;
const PAGE_FORMATS = EXPORT_FORMATS.filter((format) => format !== "folder");

/** Formats drawn as pixels, which take a scale. */
export const isPictureFormat = (format: ExportFormat) =>
  format === "png" || format === "jpeg" || format === "webp";

export interface ExportSetting {
  readonly format: ExportFormat;
  /** 1–3: pixels per CSS pixel. */
  readonly scale: number;
}

/** Whose Export rows: the whole design's (nothing chosen) or the things chosen in it. */
export type ExportRowsOf = "design" | "things";
export const exportRowsOf = (session: DesignSession): ExportRowsOf =>
  session.selection.kind === "none" ? "design" : "things";

/**
 * The files an export makes, as the person last set them (the inspector's Export rows, ⇧⌘E):
 * one person's habit for the page's life, not the design's. The design's own list (a folder, its
 * pages as one PDF) and the one for what is chosen are each their own: setting one never
 * changes the other.
 */
let exportRows: Readonly<Record<ExportRowsOf, ReadonlyArray<ExportSetting>>> = {
  design: [{ format: "png", scale: 2 }],
  things: [{ format: "png", scale: 2 }],
};
const rowListeners = new Set<() => void>();
export const readExportRows = (of: ExportRowsOf) => exportRows[of];
export const setExportRows = (of: ExportRowsOf, next: ReadonlyArray<ExportSetting>) => {
  exportRows = { ...exportRows, [of]: next };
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

/** What an export takes: the selected elements, screens or component cards, else every screen. */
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
  const screens = selection.kind === "screens" ? selection.screens : screensInOrder(session);
  // A component's card selected exports as a screen does; with nothing selected, the screens alone.
  const kinds = selection.kind === "screens" ? ["screen", "part"] : ["screen"];
  return screens
    .filter((screen) => kinds.includes(designFileKind(screen)))
    .map((screen) => ({ screen, node: null, name: session.screenName(screen) }));
}

/** What an export of several says beside Export: `3 screens`; null for one. */
export function exportedWords(session: DesignSession): string | null {
  // As many as `exportedOf` takes, counted without reading them in order: it is asked at every
  // change of the canvas, a view step too.
  const { selection } = session;
  const count =
    selection.kind === "nodes"
      ? selection.nodes.length
      : selection.kind === "screens"
        ? selection.screens.filter((screen) => ["screen", "part"].includes(designFileKind(screen)))
            .length
        : session.screens.filter((screen) => designFileKind(screen) === "screen").length;
  // One is named by the inspector's head already: the press says Export alone.
  if (count <= 1) return null;
  return countWords(count, selection.kind === "nodes" ? "element" : "page");
}

/** A name as a file's: small letters, words joined by `-`, as every server finds it. */
const fileStem = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[^\w\s-]+/gu, "")
    .trim()
    .replace(/[\s_]+/gu, "-")
    .toLowerCase()
    .slice(0, 60) || "design";

/**
 * Each exported thing's name in its files: a whole page's is its title, a number after a second
 * page of the same title (the design's links between pages lead by this name, so to the right
 * one); an element's is its layer's.
 */
function stemsOf(exported: ReadonlyArray<Exported>): (item: Exported) => string {
  const pages = new Map<string, string>();
  const taken = new Set<string>();
  for (const item of exported) {
    if (item.node !== null || pages.has(item.screen)) continue;
    const stem = fileStem(item.name);
    let named = stem;
    for (let n = 2; taken.has(named); n++) named = `${stem}-${String(n)}`;
    taken.add(named);
    pages.set(item.screen, named);
  }
  return (item) =>
    item.node === null ? (pages.get(item.screen) ?? fileStem(item.name)) : fileStem(item.name);
}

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
    pixelWidth: Math.max(1, Math.round(drawn.width * pictureScale(drawn, scale))),
    pixelHeight: Math.max(1, Math.round(drawn.height * pictureScale(drawn, scale))),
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

/**
 * Each setting's files for what is selected; one PDF holds them all, a page each; a folder is the
 * whole design. One file comes as it is, several as one zip.
 */
export async function exportSelection(
  store: DesignSessionStore,
  rows: ReadonlyArray<ExportSetting>,
  only?: ReadonlyArray<Exported>,
  deckName?: string,
): Promise<void> {
  const session = store.getState();
  const offered = formatsFor(session);
  const settings = only ? rows : rows.filter((row) => offered.includes(row.format));
  const exported = only ?? exportedOf(session);
  const stemOf = stemsOf(exported);
  if (settings.length === 0) return;
  if (exported.length === 0 && !settings.some((setting) => setting.format === "folder")) return;
  const missing = new Set<string>();
  /** What an SVG for a drawing tool could not carry: effects, masks. */
  const leftOut = new Set<string>();
  /** What moves on the page and stands still in a picture or a PDF: shaders, effects. */
  const stilled = new Set<string>();
  /** Screens too long for a browser canvas at the scale asked, drawn smaller. */
  const finer = new Set<string>();
  /** The files made, by name, in the order made: one is handed as it is, several as one zip. */
  const made = new Map<string, Uint8Array>();
  const add = async (name: string, content: Blob | string | Uint8Array) => {
    const bytes =
      typeof content === "string"
        ? new TextEncoder().encode(content)
        : content instanceof Uint8Array
          ? content
          : await bytesOf(content);
    // Two elements of one name keep both: the second is `-2`.
    const dot = name.lastIndexOf(".");
    let file = name;
    for (let n = 2; made.has(file); n++) file = `${name.slice(0, dot)}-${n}${name.slice(dot)}`;
    made.set(file, bytes);
  };
  /** Screens whose SVG of shapes would not have opened: given as their picture instead. */
  const pictured = new Set<string>();
  const designStem = fileStem(designNameOf(session));
  /** The folder's own words: how many pages, with its front page; the live pages left out. */
  let folder: {
    readonly screens: number;
    readonly left: number;
    readonly live: number;
  } | null = null;
  try {
    const drawings: Drawn[] = [];
    if (settings.some((setting) => setting.format !== "react" && setting.format !== "folder")) {
      for (const item of exported) {
        const drawn = await drawScreen(session, item.screen, item.node, {
          vector: settings.some((setting) => setting.format === "svg"),
        });
        for (const url of drawn.missing) missing.add(missingName(url));
        drawings.push(drawn);
      }
    }
    // Each whole page's HTML by its file's name: a link to one of them leads there; a link to a
    // page that does not come along leads nowhere.
    const pagesOut = new Map(
      settings.some((setting) => setting.format === "html")
        ? exported
            .filter((item) => item.node === null)
            .map((item) => [item.screen.toLowerCase(), `${stemOf(item)}.html`] as const)
        : [],
    );
    // Those pages as their files and sizes, for their presses.
    const pagesPlayed = exported.flatMap((item, index) => {
      const head = item.node === null ? session.tree(item.screen)?.head : undefined;
      const drawn = drawings[index];
      return head && drawn && pagesOut.size > 0
        ? [
            {
              file: `${stemOf(item)}.html`,
              width: head.width,
              height: head.height,
              page: drawn.html,
            },
          ]
        : [];
    });
    for (const setting of settings) {
      const suffix =
        isPictureFormat(setting.format) && setting.scale !== 1 ? `@${setting.scale}x` : "";
      if (setting.format === "folder") {
        const site = await siteOf(store);
        if (site === null) continue;
        for (const file of site.missing) missing.add(file);
        folder = {
          screens: site.screens,
          left: site.left,
          live: session.manifest.live.length,
        };
        // Alone, the zip is the folder; beside other files, it is a folder in it.
        const alone = settings.length === 1;
        for (const [file, bytes] of site.files)
          made.set(alone ? file : `${designStem}/${file}`, bytes);
        continue;
      }
      if (setting.format === "pdf") {
        for (const drawn of drawings) for (const each of drawn.moving) stilled.add(each);
        const pages = await Promise.all(
          drawings.map((drawn) => pdfPage(drawn, Math.max(2, setting.scale))),
        );
        const name = deckName
          ? fileStem(deckName)
          : exported.length === 1
            ? stemOf(exported[0]!)
            : designStem;
        await add(`${name}.pdf`, writePdf(pages));
        continue;
      }
      for (const [index, item] of exported.entries()) {
        const stem = `${stemOf(item)}${suffix}`;
        if (setting.format === "react") {
          const source = await reactFor(
            session,
            item.screen,
            item.node === null ? null : [item.node],
          );
          if (source === null) continue;
          await add(`${stem}.tsx`, source);
          // The pictures and fonts it names go beside it, where it names them: one that names
          // none stays one file.
          for (const file of namedFiles(source)) {
            if (made.has(file)) continue;
            const asset = session.assets.get(file);
            const data = asset === undefined ? null : await designFileAsData(asset.url);
            if (data === null) missing.add(file);
            else made.set(file, scriptBytes(data));
          }
          continue;
        }
        const drawn = drawings[index]!;
        if (setting.format === "svg") {
          const svg = svgToHand(drawn, item.name, pictured);
          await add(`${stem}.svg`, svg);
          // What a drawing tool's SVG could not say; one picture of the page keeps it.
          if (svg === drawn.vector) for (const left of drawn.vectorLacks) leftOut.add(left);
        } else if (setting.format === "html") {
          await add(
            `${stem}.html`,
            htmlFile({
              title: item.name,
              css: drawn.css,
              body: drawn.html,
              theme: drawn.theme,
              way: (to) => pagesOut.get(to.toLowerCase()) ?? null,
              // A whole page plays among those handed on with it, as the folder's pages do.
              ...(item.node === null
                ? {
                    scripts: pressScripts({
                      name: designNameOf(session),
                      here: `${stemOf(item)}.html`,
                      pages: pagesPlayed,
                    }),
                  }
                : {}),
            }),
          );
        } else {
          const picture = await rasterize(drawn, setting.scale, PICTURE_TYPES[setting.format]);
          for (const each of drawn.moving) stilled.add(each);
          const drawnAt = pictureScale(drawn, setting.scale);
          // Drawn smaller than asked (too long for a browser's picture): its name says the scale it is.
          const at = Math.round(drawnAt * 100) / 100;
          const named = drawnAt < setting.scale ? `${stemOf(item)}@${at}x` : stem;
          if (drawnAt < setting.scale) finer.add(`${item.name} at ${at}×`);
          await add(`${named}.${setting.format === "jpeg" ? "jpg" : setting.format}`, picture);
        }
      }
    }
    if (made.size === 0) return;
    const [first] = made;
    const saved =
      made.size === 1 && folder === null
        ? first![0]
        : `${exported.length === 1 && folder === null ? stemOf(exported[0]!) : designStem}.zip`;
    download(
      made.size === 1 && folder === null
        ? new Blob([first![1] as Uint8Array<ArrayBuffer>])
        : new Blob([zipSite(made)], { type: "application/zip" }),
      saved,
    );
    // What was saved, by its name: a download is otherwise silent.
    const notes = [
      folder !== null && settings.length === 1
        ? `Downloaded ${saved}: ${countWords(folder.screens, "page")}, with a front page${folder.left > 0 ? `; ${String(folder.left)} that nothing leads to stayed out` : ""}.`
        : `Downloaded ${saved}${saved.endsWith(".zip") ? `: ${countWords(made.size, "file")}` : ""}.`,
      ...(finer.size > 0
        ? [`Too long to draw at that scale, so drawn smaller: ${listWords([...finer])}.`]
        : []),
      ...(leftOut.size > 0 ? [leftOutWords([...leftOut])] : []),
      ...(pictured.size > 0
        ? [
            `${listWords([...pictured])} came as one picture in the SVG: its shapes could not be written for a drawing tool.`,
          ]
        : []),
      ...(stilled.size > 0
        ? [
            `The ${listWords([...stilled])} stand still at one moment in a picture or a PDF; they move in the page and the folder.`,
          ]
        : []),
      // What could not be put in, in the same line: an export says what it cannot show.
      ...(missing.size > 0
        ? [
            `${listWords([...missing])} could not be put in: the export lacks ${oneOrMany(missing.size, "it", "them")}.`,
          ]
        : []),
      ...(folder !== null && folder.live > 0
        ? [
            `${oneOrMany(folder.live, "The live page stays", "The live pages stay")} out of the folder: ${oneOrMany(folder.live, "it is", "they are")} the app's own.`,
          ]
        : []),
    ];
    store.getState().say(notes.join("\n"));
  } catch (error) {
    store.getState().say(failureWords(error, "The export did not finish."));
  }
}

/** The design's own files a module names (`assets/bakery-box.jpg`), each once. */
const namedFiles = (source: string): ReadonlyArray<string> => [
  ...new Set(
    [...source.matchAll(/(?<=["'(\s])(?:\.\/)?(assets\/[^"'()\s?#]+)/gu)].map((found) =>
      decodeURI(found[1]!),
    ),
  ),
];

/** Whether a text is an SVG a program opens: well-formed XML with an svg at its root. */
const opens = (svg: string) => {
  const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  return (
    parsed.getElementsByTagName("parsererror").length === 0 &&
    parsed.documentElement.localName === "svg"
  );
};

/**
 * The SVG to hand out: the drawing tool's, of shapes and words, when it opens; else the screen's
 * exact picture (`name` said in `pictured`); never a file that does not open.
 */
function svgToHand(drawn: Drawn, name: string, pictured: Set<string>): string {
  if (drawn.vector !== null && opens(drawn.vector)) return drawn.vector;
  if (drawn.vector !== null) pictured.add(name);
  if (opens(drawn.svg)) return drawn.svg;
  throw new Error(`${name}'s SVG came out as no file a program opens.`);
}

export type CopyFormat = "png" | "svg" | "html" | "tailwind" | "react";

export const COPY_NAMES: Readonly<Record<CopyFormat, string>> = {
  png: "Copy as PNG",
  svg: "Copy as SVG",
  html: "Copy as HTML",
  tailwind: "Copy as Tailwind",
  react: "Copy as React",
};

/**
 * The selection's own markup with its components drawn in: Tailwind classes as the file writes
 * them, which another Tailwind page shows as they are here.
 */
export function tailwindOf(session: DesignSession): string | null {
  const selection = session.selection;
  const design = pageFilesOf(session.files);
  // Said in Tailwind only: an inline style (a pasted piece's, a page's) becomes its classes.
  const compose = (text: string) =>
    stylesAsClasses(
      composeScreen({
        text,
        design,
        library: composeLibraryOf(session.library),
        assetUrl: () => null,
        tailwindUrl: "",
        marked: false,
      }).live.body.trim(),
      session.files.get(THEME_FILE)?.text ?? null,
    );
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

/**
 * The selection as a React module: its markup as the file writes it, its components as
 * components, the theme as CSS variables (`toReact`), and the masks the page drew for its text and
 * drawing masks, asked of the screen's page.
 */
export function reactOf(session: DesignSession): Promise<string | null> {
  const selection = session.selection;
  if (selection.kind === "nodes") return reactFor(session, selection.screen, selection.nodes);
  if (selection.kind === "screens" && selection.screens.length === 1)
    return reactFor(session, selection.screens[0]!, null);
  return Promise.resolve(null);
}

/** One screen as a React module, or the elements `nodes` of it (null: the whole screen). */
async function reactFor(
  session: DesignSession,
  screen: string,
  nodes: ReadonlyArray<NodeId> | null,
): Promise<string | null> {
  const parts = new Map<string, string>();
  for (const [file, entry] of session.files) {
    if (designFileKind(file) === "part") parts.set(file, entry.text);
  }
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  /** The drawn `<mask>` of every outline mask group under `roots`, in reading order. */
  const masksUnder = (screen: string, roots: ReadonlyArray<string>) => {
    const tree = session.tree(screen);
    if (!tree) return Promise.resolve([]);
    const groups: string[] = [];
    const visit = (id: string) => {
      const node = tree.nodes.get(id);
      if (!node) return;
      const first = tree.nodes.get(node.children[0] ?? "");
      if (first?.attributes.has(MASK_ATTRIBUTE)) groups.push(node.id);
      for (const child of node.children) visit(child);
    };
    for (const root of roots) visit(root);
    return Promise.all(groups.map((group) => askDrawn(screen, group)));
  };
  if (nodes !== null) {
    const text = session.files.get(screen)?.text;
    const tree = session.tree(screen);
    if (!text || !tree) return null;
    // The screen's own rules come with a piece of it: what it is leans on them.
    const rules = text.match(/<style\b[^>]*>[\s\S]*?<\/style>/giu) ?? [];
    const markup = [...rules, ...nodes.map((node) => nodeSource(text, tree, node).trim())].join(
      "\n",
    );
    const first = tree.nodes.get(nodes[0]!);
    const masks = await masksUnder(screen, nodes);
    return toReact({ name: first?.label ?? "Element", markup, parts, theme, masks });
  }
  const text = session.files.get(screen)?.text;
  if (text === undefined) return null;
  // A component's own card copies as the component, used once.
  const name =
    designFileKind(screen) === "part" ? screen.slice("parts/".length, -".html".length) : null;
  const tree = session.tree(screen);
  const masks = name === null && tree ? await masksUnder(screen, [tree.body]) : [];
  return toReact({
    name: session.screenName(screen),
    // A screen carries what of it moves to the next by its name (`withMoves`).
    markup: name !== null ? `<x-${name}></x-${name}>` : tree ? withMoves(text, tree) : text,
    parts,
    theme,
    masks,
  });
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
  if (format === "react") {
    void reactOf(session).then((source) =>
      source === null
        ? undefined
        : writeTextToClipboard(source).then(() => say("Copied as React.")),
    );
    return;
  }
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
      () =>
        void drawing.then((drawings) => {
          const moving = drawings[0]?.moving ?? [];
          say(
            moving.length === 0
              ? "Copied as a picture."
              : `Copied as a picture. The ${listWords(moving)} stand still at one moment in it.`,
          );
        }),
      failed,
    );
    return;
  }
  if (format === "svg") {
    const handed = drawing.then((drawings) => {
      const drawn = drawings[0]!;
      const svg = svgToHand(drawn, "The selection", new Set());
      // A drawing tool's SVG carries no filter or mask; one picture of the page keeps them.
      return { svg, lacks: svg === drawn.vector ? drawn.vectorLacks : [] };
    });
    writeItemsToClipboard(
      {
        "text/plain": blob(
          handed.then((each) => each.svg),
          "text/plain",
        ),
      },
      "a drawing",
    ).then(
      () =>
        void handed.then(({ lacks }) =>
          say(lacks.length === 0 ? "Copied as SVG." : `Copied as SVG. ${leftOutWords(lacks)}`),
        ),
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

/** What an SVG for a drawing tool left out, said once: they draw only in a browser. */
const leftOutWords = (left: ReadonlyArray<string>) =>
  `The SVG leaves out the ${listWords(left)}, which it cannot say; PNG and PDF keep ${oneOrMany(left.length, "it", "them")}.`;

/**
 * The whole design as one folder of files (`siteFiles`): every screen the page Play runs, its
 * files inside, the slides' order first, and an index; with the names of the files that would not
 * come. Null for a design with no screen. A zip of it is the export; a public link takes it as it
 * is (`siteForLink`).
 */
/**
 * The screens the folder and a link hold (`siteScreens`): the slides and what their presses lead
 * to, each page read with its components drawn in; every screen where no slides are listed.
 */
export function siteScreensOf(session: DesignSession) {
  const screens = screensInOrder(session);
  const design = pageFilesOf(session.files);
  const library = composeLibraryOf(session.library);
  const leadsTo = (screen: string) => {
    const text = session.files.get(screen)?.text;
    if (text === undefined) return [];
    const page = composeScreen({
      text,
      design,
      library,
      assetUrl: session.assetUrl,
      tailwindUrl: "",
      marked: false,
    }).document;
    return waysNamed(page).flatMap((way) => {
      const to = screenOf(way, screens);
      return to === null ? [] : [to];
    });
  };
  return siteScreens({
    slides: session.manifest.slides,
    screens,
    leadsTo,
    pages: sessionPages(session),
  });
}

export async function siteOf(store: DesignSessionStore): Promise<{
  readonly files: ReadonlyMap<string, Uint8Array>;
  readonly missing: ReadonlyArray<string>;
  /** How many screens it holds, and how many nothing leads to stayed out. */
  readonly screens: number;
  readonly left: number;
} | null> {
  const session = store.getState();
  const { held: screens, left } = siteScreensOf(session);
  if (screens.length === 0) return null;
  const name = designNameOf(session);
  const missing = new Set<string>();
  const tailwind = await designFileAsData(designTailwindUrl());
  if (tailwind === null) throw new Error("Tailwind could not be put in the folder.");
  const viewer = await designViewer();
  // The pictures and fonts the screens name, by their names in the design, as data.
  const own = new Map<string, string>();
  const theirs = new Map<string, string>();
  // Three screens drawn at a time: each is a page of its own to lay out and compile.
  const drawn: SiteScreen[] = Array.from({ length: screens.length });
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(3, screens.length) }, async () => {
      while (next < screens.length) {
        const index = next++;
        drawn[index] = await drawSite(screens[index]!);
      }
    }),
  );
  async function drawSite(screen: string): Promise<SiteScreen> {
    // The page Play runs, as the folder runs it: the press runtime is the folder's own.
    const composed = await pageWithFilesInside(session, screen, {
      marked: false,
      moving: true,
      moves: true,
      tailwindUrl: TAILWIND_FILE,
    });
    if (composed === null) throw new Error("That page is gone.");
    for (const file of composed.left) missing.add(file);
    for (const [file, data] of composed.own) own.set(file, data);
    for (const [file, data] of composed.theirs) theirs.set(file, data);
    const head = session.tree(screen)?.head;
    // Where and how tall it stands on the canvas; a screen the canvas does not show stands alone.
    const stands = session.places.get(screen);
    // Its rules as its frame on the canvas built them, so a visitor's canvas builds nothing.
    // A page that is its picture wakes to hand its rules on, and stays awake while it is drawn.
    const release = session.keepAwake(screen);
    let still: string | null;
    let picture: Awaited<ReturnType<typeof screenPicture>>;
    try {
      still = (await (await session.wake(screen))?.page()) ?? null;
      picture = await screenPicture(await drawScreen(session, screen, null));
    } finally {
      release();
    }
    const built = still === null ? null : await rulesBroughtIn(still);
    for (const file of built?.missing ?? []) missing.add(file);
    return {
      file: screen,
      title: session.screenName(screen),
      page: composed.page,
      rules: built?.rules ?? null,
      picture,
      place: {
        x: stands?.x ?? 0,
        y: stands?.y ?? 0,
        width: stands?.width ?? head?.width ?? 1440,
        height: session.heights.get(screen) ?? stands?.height ?? 900,
      },
      ...(head ? { size: { width: head.width, height: head.height } } : {}),
    };
  }
  const texts = (files: ReadonlyMap<string, { readonly text: string }>) =>
    new Map([...files].map(([file, each]) => [file, each.text]));
  return {
    files: siteFiles({
      name,
      screens: drawn,
      tailwind: scriptBytes(tailwind),
      viewer,
      design: {
        files: texts(session.files),
        assets: own,
        library: session.library && {
          name: session.library.name,
          files: texts(session.library.files),
          assets: theirs,
        },
      },
    }),
    missing: [...missing],
    screens: screens.length,
    left,
  };
}

/** How many pixels across a screen's picture in its folder is: a phone's page, sharp on a phone. */
const PICTURE_WIDTH = 780;

/**
 * The colour a page stands on, read at its foot's left edge, where whatever follows the page
 * begins (what stands for it until its picture is in, what a page shown whole leaves under it);
 * null where it cannot be.
 */
async function groundOf(picture: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(picture);
  const canvas = new OffscreenCanvas(1, 1);
  const pen = canvas.getContext("2d");
  pen?.drawImage(bitmap, 1, Math.max(0, bitmap.height - 2), 1, 1, 0, 0, 1, 1);
  bitmap.close();
  const [red, green, blue] = pen?.getImageData(0, 0, 1, 1).data ?? [];
  return red === undefined ? null : `rgb(${String(red)} ${String(green)} ${String(blue)})`;
}

/**
 * A screen's picture for its folder: the page whole, PICTURE_WIDTH pixels across (a phone's page
 * at twice its size, which a phone shows sharp; a desktop's at about half of its), as WebP where
 * the browser makes one (a tenth of a PNG's weight for a page with a photograph; a link takes 20
 * MiB).
 */
async function screenPicture(drawn: Drawn): Promise<NonNullable<SiteScreen["picture"]>> {
  const scale = Math.min(2, Math.max(0.5, PICTURE_WIDTH / Math.max(1, drawn.width)));
  const picture = await rasterize(drawn, scale, "image/webp", 0.8);
  const ground = await groundOf(picture);
  return {
    ...(ground === null ? {} : { ground }),
    bytes: new Uint8Array(await picture.arrayBuffer()),
    extension: picture.type === "image/webp" ? "webp" : "png",
  };
}

/**
 * The design viewer as this web client packs it (`scripts/designViewer.ts`): the two files a
 * design handed on carries, copied as they stand.
 */
async function designViewer(): Promise<{
  readonly script: Uint8Array;
  readonly style: Uint8Array;
}> {
  const file = async (address: string) => {
    const data = await designFileAsData(new URL(address, window.location.href).href);
    if (data === null) throw new Error("The design's canvas could not be put in the folder.");
    return scriptBytes(data);
  };
  const [script, style] = await Promise.all([file(viewerScript), file(viewerStyle)]);
  return { script, style };
}

/** A data address's bytes, whatever its kind (a script's). */
function scriptBytes(url: string): Uint8Array {
  const match = /^data:[^,]*?(;base64)?,(.*)$/su.exec(url);
  if (!match) return new Uint8Array();
  if (!match[1]) return new TextEncoder().encode(decodeURIComponent(match[2]!));
  const binary = atob(match[2]!);
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at++) bytes[at] = binary.charCodeAt(at);
  return bytes;
}

/** The whole design as one folder that works from disk (a zip), as `siteOf` makes it. */
export const exportSite = (store: DesignSessionStore): Promise<void> =>
  exportSelection(store, [{ format: "folder", scale: 1 }], []);

/** The slides, in their order, as one PDF: a page each. */
export function exportDeck(store: DesignSessionStore): Promise<void> {
  const session = store.getState();
  const slides = slidesOf(session);
  return exportSelection(
    store,
    [{ format: "pdf", scale: 2 }],
    slides.map((screen) => ({
      screen,
      node: null,
      name: session.screenName(screen),
    })),
    `${designNameOf(session)} slides`,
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

export const COPY_ACT_IDS = [
  "copy-png",
  "copy-svg",
  "copy-html",
  "copy-tailwind",
  "copy-react",
] as const;

export const EXPORT_ACTS: ReadonlyArray<CanvasAct> = [
  {
    id: "export",
    name: "Export",
    group: "Export",
    keys: "⇧⌘E",
    can: (session) => exportsSomething(session) && readExportRows(exportRowsOf(session)).length > 0,
    run: (store) => void exportSelection(store, readExportRows(exportRowsOf(store.getState()))),
  },
  ...EXPORT_FORMATS.filter((format) => format !== "folder").map(exportAs),
  {
    id: "export-deck",
    name: "Export the slides as a PDF",
    group: "Export",
    keys: null,
    can: (session) => session.screens.some((screen) => designFileKind(screen) === "screen"),
    run: (store) => void exportDeck(store),
  },
  {
    id: "export-site",
    name: "Export the design as a folder",
    group: "Export",
    keys: null,
    can: (session) => session.screens.some((screen) => designFileKind(screen) === "screen"),
    run: (store) => void exportSite(store),
  },
  copyAs("png"),
  copyAs("svg"),
  copyAs("html"),
  copyAs("tailwind"),
  copyAs("react"),
];
