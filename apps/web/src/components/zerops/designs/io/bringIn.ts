/**
 * What comes onto the canvas from elsewhere, pasted or dropped (`canvas/incoming.ts` offers it):
 * a drawing (SVG) becomes an editable `<svg>`, a page's address an ask of the Mate to draw it, a
 * picture's address a picture shown from there. On the canvas's ground, with no place in a screen,
 * a drawing, a picture or markup becomes a screen of its own.
 */
import { drawAddressAsk, type PreparedAsk } from "../asks";
import { useEffect } from "react";

import { isFigmaClipboard } from "@t3tools/shared/design/io/figma";
import { copyName } from "@t3tools/shared/design/naming";
import { isSvgText, svgIn } from "@t3tools/shared/design/io/svgIn";
import { failureWords } from "@t3tools/shared/failureWords";

import { screenBox, type DesignSessionStore, type FileChange } from "../designSession";
import { bringFigma } from "./bringFigma";
import { bringPen } from "./bringPen";
import { designFileOf, fileStem } from "./fileChoice";
import { openBringPage } from "./BringPage";
import { cleanPastedHtml } from "./cleanHtml";
import {
  isPictureFile,
  isVideoFile,
  landingEdits,
  putVideo,
  takeIncoming,
  type Incoming as IncomingOffer,
  type IncomingTaker,
  type IncomingTransfer,
} from "../canvas/incoming";
import { addDesignFont, isFontByBytes, isFontFile } from "../fonts/designFonts";

/** Where a paste or a drop goes in: a parent element and a gap among its children. */
type BringInPlace = IncomingOffer["place"];

type Incoming =
  | { readonly kind: "svg"; readonly text: string; readonly name: string | null }
  | { readonly kind: "svg-file"; readonly file: File }
  | { readonly kind: "picture"; readonly file: File }
  | { readonly kind: "video"; readonly file: File }
  /** A font file: it joins the design's own fonts (`fonts/designFonts.ts`), it is no element. */
  | { readonly kind: "font"; readonly file: File }
  /**
   * A file nothing knows by its name or kind: a font when its first bytes say so, else the
   * person is told it was not taken. A drop never ends in silence.
   */
  | { readonly kind: "file"; readonly file: File }
  | { readonly kind: "picture-url"; readonly url: string }
  | { readonly kind: "page"; readonly url: string }
  /** `own`: the canvas's own copy (its source as both HTML and words), put in as it is. */
  | { readonly kind: "html"; readonly html: string; readonly own: boolean }
  | { readonly kind: "figma-file"; readonly file: File }
  /** A page's file (`page.html`): it comes in as the same page pasted would. */
  | { readonly kind: "html-file"; readonly file: File }
  | { readonly kind: "pen-file"; readonly file: File }
  | { readonly kind: "figma"; readonly html: string };

export interface BringInHost {
  /** Puts a prepared ask in the composer for the person to send. */
  readonly ask?: ((ask: PreparedAsk) => void) | undefined;
}

/** A whole HTML file: its doctype, its root or its head first. */
const WHOLE_PAGE = /^(?:<!--[\s\S]*?-->\s*)*<(?:!doctype\s+html|html[\s>]|head[\s>])/iu;

/** The words of a page's own `<title>`, when it names itself. */
const titleOf = (html: string): string | null => {
  const words = /<title[^>]*>([\s\S]*?)<\/title>/iu
    .exec(html)?.[1]
    ?.replace(/<[^>]*>/gu, "")
    .replace(/&amp;/gu, "&")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/\s+/gu, " ")
    .trim();
  return words ? words : null;
};

/** The width a page that names none is laid out at: a desktop window's. */
const PAGE_WIDTH = 1440;

/** The width a page's viewport names in pixels (`width=390`); null for `device-width` or none. */
const viewportWidthOf = (html: string): number | null => {
  const meta = /<meta\b[^>]*\bname\s*=\s*["']?viewport["']?[^>]*>/iu.exec(html)?.[0] ?? "";
  const width = /\bcontent\s*=\s*["'][^"']*\bwidth\s*=\s*(\d{2,5})\b/iu.exec(meta)?.[1];
  const value = width === undefined ? Number.NaN : Number(width);
  return value >= 200 && value <= 4000 ? value : null;
};

const PICTURE_ADDRESS = /\.(?:png|jpe?g|gif|webp|avif|svg)(?:[?#].*)?$/iu;

/**
 * What a paste or a drop carries, the richest reading first: drawings (files or SVG text), pictures,
 * an address, then markup and words.
 */
export function readIncoming(transfer: IncomingTransfer): Incoming[] {
  const files = transfer.files.flatMap((file): Incoming[] => {
    const design = designFileOf(file);
    if (design === "figma") return [{ kind: "figma-file", file }];
    if (design === "pen") return [{ kind: "pen-file", file }];
    if (/\.html?$/iu.test(file.name) || file.type === "text/html")
      return [{ kind: "html-file", file }];
    if (isFontFile(file)) return [{ kind: "font", file }];
    if (file.type === "image/svg+xml" || /\.svg$/iu.test(file.name)) {
      return [{ kind: "svg-file", file }];
    }
    if (isVideoFile(file)) return [{ kind: "video", file }];
    return isPictureFile(file) ? [{ kind: "picture", file }] : [];
  });
  if (files.length > 0) return files;
  const html = transfer.words["text/html"] ?? "";
  if (isFigmaClipboard(html)) return [{ kind: "figma", html }];
  const text = (transfer.words["text/plain"] ?? transfer.words["text/uri-list"] ?? "").trim();
  // The canvas's own copy (its source as both HTML and words) goes in whole as it is, a drawing
  // first among several things too.
  if (html.trim() !== "" && html.trim() === text) return [{ kind: "html", html: text, own: true }];
  if (isSvgText(text)) return [{ kind: "svg", text, name: null }];
  if (/^https?:\/\/\S+$/u.test(text) && !/<(?!img|a\b|meta)\w/iu.test(html)) {
    return [
      { kind: PICTURE_ADDRESS.test(new URL(text).pathname) ? "picture-url" : "page", url: text },
    ];
  }
  // A whole page's file (its source pasted as words) is a page from elsewhere, never the canvas's
  // own copy of an element: it is cleaned as one, its own rules turned into the screen's words.
  if (WHOLE_PAGE.test(text)) return [{ kind: "html", html: text, own: false }];
  // The same handed over as HTML: a page's file, not a browser's copy of a part of a page (which
  // marks where its part starts).
  if (WHOLE_PAGE.test(html.trim()) && !html.includes("<!--StartFragment-->"))
    return [{ kind: "html", html: html.trim(), own: false }];
  if (html.trim() !== "") {
    return [{ kind: "html", html: cleanCopiedHtml(html), own: html.trim() === text }];
  }
  if (text.startsWith("<")) return [{ kind: "html", html: text, own: true }];
  // Nothing readable came but files: each is looked at, and answered.
  return transfer.files.map((file) => ({ kind: "file", file }));
}

/**
 * The canvas's reader of drawings, addresses, and pictures or markup dropped on its ground: what
 * the canvas would put in as it is (a picture or markup into an element) it leaves to the canvas.
 */
export function incomingTaker(host: BringInHost): IncomingTaker {
  return (store, incoming) => {
    // What was just brought in stands chosen so it can be seen; a paste goes beside it, never
    // into it, until the person chooses something themselves.
    const place =
      incoming.kind === "paste" &&
      incoming.place !== null &&
      justMade.get(store) === store.getState().selection
        ? null
        : incoming.place;
    const mine = readIncoming(incoming.transfer).filter(
      (entry) =>
        entry.kind === "svg" ||
        entry.kind === "svg-file" ||
        entry.kind === "figma" ||
        entry.kind === "figma-file" ||
        entry.kind === "pen-file" ||
        entry.kind === "html-file" ||
        // A font is the design's, wherever on the canvas it was dropped.
        entry.kind === "font" ||
        entry.kind === "file" ||
        entry.kind === "page" ||
        entry.kind === "picture-url" ||
        (entry.kind === "html" && !entry.own) ||
        place === null,
    );
    if (mine.length === 0 || !store.getState().mayEdit) return false;
    void bringIn(store, place, mine, host);
    return true;
  };
}

/**
 * Pasted fields whose group (`name`) the screen already uses take a name of their own: a choice
 * from elsewhere never joins one of the page's by accident.
 */
function ownGroups(html: string, screen: string): string {
  const named = (text: string) =>
    new Set(
      [...text.matchAll(/<(?:input|select|textarea)\b[^>]*?\sname="([^"]+)"/giu)].map(
        (found) => found[1]!,
      ),
    );
  const taken = named(screen);
  const renamed = new Map<string, string>();
  for (const name of named(html)) {
    if (!taken.has(name)) continue;
    let next = 2;
    while (taken.has(`${name}-${next}`)) next++;
    renamed.set(name, `${name}-${next}`);
    taken.add(`${name}-${next}`);
  }
  if (renamed.size === 0) return html;
  return html.replace(
    /(<(?:input|select|textarea)\b[^>]*?\sname=")([^"]+)"/giu,
    (whole, start: string, name: string) =>
      renamed.has(name) ? `${start}${renamed.get(name)!}"` : whole,
  );
}

/**
 * A new page's name no page of the design has yet: the second "Northwind trips" pasted is
 * "Northwind trips 2", told apart wherever pages are named.
 */
function freeTitle(store: DesignSessionStore, title: string): string {
  const state = store.getState();
  const taken = new Set(state.screens.map((screen) => state.screenName(screen)));
  return taken.has(title) ? copyName(title, taken) : title;
}

/** The selection that bringing something in left on the screen it made, while it stands. */
const justMade = new WeakMap<DesignSessionStore, unknown>();

/** Copied markup without a document's wrapping or the copying browser's own marks. */
function cleanCopiedHtml(html: string): string {
  const body = /<body[^>]*>([\s\S]*)<\/body>/iu.exec(html)?.[1] ?? html;
  return body
    .replace(/<!--StartFragment-->|<!--EndFragment-->/gu, "")
    .replace(/<meta[^>]*>/giu, "")
    .replace(/<script[\s\S]*?<\/script>/giu, "")
    .trim();
}

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', "&quot;");

/** An id prefix no id of the screen starts with: `d1-`, `d2-`… */
function freePrefix(text: string): string {
  for (let index = 1; ; index++) {
    const prefix = `d${index}-`;
    if (!text.includes(`id="${prefix}`)) return prefix;
  }
}

/**
 * A screen file the design does not have yet, named after what it holds and the tab that makes it
 * (`tail`, `fileTail`): `rectangle--7f3k.html`, then `rectangle--7f3k-2.html` where the canvas knows
 * that one already. A name made of words never holds `--`, so the tail is read off again wherever a
 * file is said in words (`fileWords`). The page's title stays what it says.
 */
export function freeScreenFile(
  name: string,
  tail: string,
  taken: (file: string) => boolean,
): string {
  const stem =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 40) || "pasted";
  const named = tail === "" ? stem : `${stem}--${tail}`;
  for (let index = 1; ; index++) {
    const file = `${index === 1 ? named : `${named}-${index}`}.html`;
    if (!taken(file)) return file;
  }
}

/** A new screen's whole file: a title, a width and what it holds. */
export function screenFile(input: {
  readonly title: string;
  readonly width: number;
  readonly height?: number | null;
  readonly body: string;
  readonly bodyClass?: string;
}): string {
  const size = `width=${Math.max(1, Math.ceil(input.width))}${
    input.height ? `, height=${Math.ceil(input.height)}` : ""
  }`;
  const inner = input.body
    .split("\n")
    .map((line) => (line === "" ? line : `  ${line}`))
    .join("\n");
  return `<!doctype html>
<title>${escapeText(input.title)}</title>
<meta name="viewport" content="${size}" />
<body${input.bodyClass ? ` class="${input.bodyClass}"` : ""}>
${inner}
</body>
`;
}

/** A picture's own size, as the browser decodes it. */
async function pictureSize(file: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

/** Reads the canvas's pastes and drops while the canvas stands. */
export function useBringIn(host: BringInHost) {
  const { ask } = host;
  useEffect(() => takeIncoming(incomingTaker({ ask })), [ask]);
}

/**
 * Brings what came in into the design: at `place`, or as new screens when there is none. Answers
 * whether anything was taken.
 */
async function bringIn(
  store: DesignSessionStore,
  place: BringInPlace | null,
  incoming: ReadonlyArray<Incoming>,
  host: BringInHost,
): Promise<boolean> {
  const session = store.getState();
  if (!session.mayEdit || incoming.length === 0) return false;
  let taken = false;
  for (const entry of incoming) {
    try {
      taken = (await bringOne(store, place, entry, host)) || taken;
    } catch (error) {
      store.getState().say(failureWords(error, "That could not be brought in."));
    }
  }
  return taken;
}

async function bringOne(
  store: DesignSessionStore,
  place: BringInPlace | null,
  entry: Incoming,
  host: BringInHost,
): Promise<boolean> {
  const s = () => store.getState();
  // What comes with it into the design's other files (a pasted page's variables): one change.
  const insert = (html: string, files: ReadonlyArray<FileChange> = []) => {
    if (!place) return false;
    const edits = landingEdits(place, html);
    const done =
      files.length === 0
        ? s().edit(place.screen, edits)
        : s().changeDesign({ screen: { file: place.screen, edits }, files });
    if (!done) s().say("That cannot go in here.");
    return done !== null;
  };
  const newScreen = (name: string, text: string, files: ReadonlyArray<FileChange> = []) => {
    const file = freeScreenFile(name, s().fileTail(), (candidate) => s().files.has(candidate));
    if (files.length === 0) s().createFile(file, text);
    else
      s().changeDesign({
        files: [
          {
            file,
            apply: (current) => (current === null ? text : undefined),
            refused: `A page named ${file} was made meanwhile, so the pasted one was not.`,
          },
          ...files,
        ],
      });
    s().select({ kind: "screens", screens: [file] });
    justMade.set(store, s().selection);
    // A new screen goes after the others, often out of view: it comes into sight, never flown to.
    const made = screenBox(s(), file);
    s().see(made === null ? [] : [made]);
    return true;
  };

  switch (entry.kind) {
    case "figma-file":
      return bringFigma(store, place, { kind: "file", bytes: await entry.file.arrayBuffer() });
    case "figma":
      return bringFigma(store, place, { kind: "clipboard", html: entry.html });
    case "pen-file":
      return bringPen(store, entry.file);
    case "html-file":
      return bringOne(
        store,
        place,
        { kind: "html", html: await entry.file.text(), own: false },
        host,
      );
    case "svg-file":
      return bringOne(
        store,
        place,
        { kind: "svg", text: await entry.file.text(), name: fileStem(entry.file.name) || null },
        host,
      );
    case "svg": {
      const screenText = place ? (s().files.get(place.screen)?.text ?? "") : "";
      const width = place ? (s().tree(place.screen)?.head.width ?? undefined) : undefined;
      const drawing = svgIn(entry.text, {
        idPrefix: freePrefix(screenText),
        name: entry.name,
        ...(width === undefined ? {} : { maxWidth: width }),
      });
      if (!drawing) {
        s().say("That drawing could not be read.");
        return false;
      }
      if (place) return insert(drawing.markup);
      const title = freeTitle(store, drawing.name ?? "Drawing");
      return newScreen(
        title,
        screenFile({ title, width: drawing.width, height: drawing.height, body: drawing.markup }),
      );
    }
    case "picture":
      return bringPicture(store, place, entry.file, insert, newScreen);
    case "video": {
      const page = place ? (s().tree(place.screen)?.head.width ?? 1440) : 1440;
      const video = await putVideo(store, entry.file, page);
      if (video === null) return false;
      if (place) return insert(video.html);
      const name = fileStem(entry.file.name) || "Video";
      return newScreen(
        name,
        screenFile({ title: name, width: video.width, height: video.height, body: video.html }),
      );
    }
    case "file":
      if (!(await isFontByBytes(entry.file))) {
        s().say(
          `${entry.file.name} was not added: a design takes pictures, drawings, pages, fonts and Figma files.`,
        );
        return false;
      }
      // A font under another name.
      return bringOne(store, place, { kind: "font", file: entry.file }, host);
    case "font": {
      // Nothing is drawn for a font: the line says where it went.
      const family = await addDesignFont(store, entry.file);
      if (family !== null)
        s().say(`${family} is one of this design's fonts now: pick it under Font.`);
      return family !== null;
    }
    case "picture-url": {
      // The screen shows it from its own address: the design keeps no copy of it.
      const tag = `<img src="${escapeAttribute(entry.url)}" alt="" class="block max-w-full" />`;
      if (place) return insert(tag);
      return newScreen("Picture", screenFile({ title: "Picture", width: 800, body: tag }));
    }
    case "page":
      // The Mate's own browser draws it, when it has one; else the Mate is asked to.
      if (s().pagesOffered) {
        openBringPage(entry.url);
        return true;
      }
      if (host.ask) {
        host.ask(drawAddressAsk({ url: entry.url }));
        return true;
      }
      return insert(`<a href="${escapeAttribute(entry.url)}">${escapeText(entry.url)}</a>`);
    case "html": {
      // A whole page is a page of its own wherever it is pasted, as wide as the window it names
      // (`<meta name="viewport" content="width=390">`), else a desktop's.
      const page = !entry.own && WHOLE_PAGE.test(entry.html);
      const at = page ? null : place;
      const width = page
        ? (viewportWidthOf(entry.html) ?? PAGE_WIDTH)
        : at
          ? (s().tree(at.screen)?.head.width ?? PAGE_WIDTH)
          : PAGE_WIDTH;
      // From elsewhere it is cleaned as a page is, said while it is; the canvas's own copy is its
      // words already.
      let cleaned = null;
      if (!entry.own) {
        const work = cleanPastedHtml(store, entry.html, width, page);
        s().sayWhile("Bringing in what you pasted", work);
        cleaned = await work;
      }
      const html = entry.own ? entry.html : (cleaned?.html ?? entry.html);
      // Its page's variables come into the design's with it.
      const theme = cleaned?.theme ? [cleaned.theme] : [];
      if (at)
        return insert(
          entry.own ? html : ownGroups(html, s().files.get(at.screen)?.text ?? ""),
          theme,
        );
      // A piece's screen is of its own size; a page's is the window's width and flows: it names
      // no height, so it grows as it is changed. Called as the page calls itself.
      const title = freeTitle(store, titleOf(entry.html) ?? "Pasted");
      return newScreen(
        title,
        screenFile({
          title,
          width: page ? width : cleaned ? Math.max(40, cleaned.width) : PAGE_WIDTH,
          height: !page && cleaned && cleaned.height > 0 ? cleaned.height : null,
          body: html,
          ...(cleaned?.ground ? { bodyClass: cleaned.ground } : {}),
        }),
        theme,
      );
    }
  }
}

async function bringPicture(
  store: DesignSessionStore,
  place: BringInPlace | null,
  file: File,
  insert: (html: string) => boolean,
  newScreen: (name: string, text: string) => boolean,
): Promise<boolean> {
  const [asset, size] = await Promise.all([store.getState().putAsset(file), pictureSize(file)]);
  const stem = fileStem(file.name) || "Picture";
  const name = freeTitle(store, stem);
  const alt = escapeAttribute(stem === "image" ? "" : stem);
  if (place) return insert(`<img src="${asset}" alt="${alt}" class="block max-w-full" />`);
  const width = size?.width ?? 800;
  return newScreen(
    name,
    screenFile({
      title: name,
      width,
      height: size?.height ?? null,
      body: `<img src="${asset}" alt="${alt}" class="block w-full" />`,
    }),
  );
}
