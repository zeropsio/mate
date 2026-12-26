/**
 * Draws a screen, or one element of it, for an export: in a frame of its own, out of sight, with
 * the same page the canvas shows (`composeScreen`), then asks it for its drawing (`exportRuntime`).
 * A picture is that drawing put on a canvas by this browser at the scale asked: the browser lays
 * the page out once and draws it again from its own markup, so the picture is the screen.
 */
import {
  composeScreen,
  NODE_ATTRIBUTE,
  type ComposeTailwind,
} from "@t3tools/shared/design/compose";
import { builtRulesOf, importedRulesOf } from "@t3tools/shared/design/io/handedOn";
import { bringOutsideIn } from "@t3tools/shared/design/io/outside";
import { withMoves } from "@t3tools/shared/design/io/play";
import type { NodeId } from "@t3tools/shared/design/model";

import { screenBox, type DesignSession } from "../designSession";
import { composeLibraryOf, pageFilesOf } from "../panel/designFiles";
import { designTailwind } from "../panel/designTailwind";
import {
  designFileAsData,
  EXPORT_PROTOCOL,
  outsideText,
  exportRuntimeScript,
  type Drawn,
} from "./exportRuntime";

/** How long a screen may take to draw before the export gives up. */
const DRAW_TIMEOUT_MS = 60_000;

export type PictureType = "image/png" | "image/jpeg" | "image/webp";

/**
 * A screen's page with every design file it names (a picture, a font, the library's too) inside
 * as data, and what its styles load from other sites (a font sheet's faces) too (`bringOutsideIn`): what leaves the Mate carries no address of ours, so a file is in it or left out.
 * `how`: the page as the export frame draws it (marked, its runtime at its end), or as it runs on
 * its own in a folder or at a link, exactly as Play composes it but for the press runtime.
 * `left`: the files that would not come, by their names.
 */
export async function pageWithFilesInside(
  session: DesignSession,
  screen: string,
  how: {
    readonly marked: boolean;
    readonly moving: boolean;
    readonly tailwind: ComposeTailwind;
    readonly script?: string;
    /** Its elements that move to the next screen marked (`withMoves`): a page that plays. */
    readonly moves?: boolean;
  },
): Promise<{
  readonly page: string;
  readonly left: ReadonlyArray<string>;
  /** The pictures and fonts the page names, by their names in the design, each as data. */
  readonly own: ReadonlyMap<string, string>;
  /** The same of the design's library. */
  readonly theirs: ReadonlyMap<string, string>;
} | null> {
  const file = session.files.get(screen)?.text;
  if (file === undefined) return null;
  const tree = how.moves === true ? session.tree(screen) : null;
  const text = tree ? withMoves(file, tree) : file;
  const library = composeLibraryOf(session.library);
  const compose = (
    own: (file: string) => string | null,
    theirs: ((file: string) => string | null) | null,
  ) =>
    composeScreen({
      text,
      design: pageFilesOf(session.files),
      library: library && theirs ? { ...library, assetUrl: theirs } : library,
      assetUrl: own,
      tailwind: how.tailwind,
      marked: how.marked,
      moving: how.moving,
      showTheme: session.screenTheme,
      ...(how.script === undefined ? {} : { script: how.script }),
    }).document;
  // Which files the page names: composed once to hear them asked for.
  const named = new Map<string, string>();
  const ownNamed = new Map<string, string>();
  const theirNamed = new Map<string, string>();
  const hear =
    (source: (file: string) => string | null, heard: Map<string, string>) => (file: string) => {
      const url = source(file);
      if (url !== null) {
        named.set(url, file);
        heard.set(file.replace(/^\.\//u, ""), url);
      }
      return url;
    };
  compose(hear(session.assetUrl, ownNamed), library ? hear(library.assetUrl, theirNamed) : null);
  const data = new Map(
    await Promise.all(
      [...named.keys()].map(async (url) => [url, await designFileAsData(url)] as const),
    ),
  );
  const left = new Set<string>();
  // One that will not come draws nothing and is named.
  const inside = (source: (file: string) => string | null) => (file: string) => {
    const url = source(file);
    if (url === null) return null;
    const bytes = data.get(url) ?? null;
    if (bytes === null) left.add(file.split("/").at(-1) ?? file);
    return bytes ?? "data:,";
  };
  // What its styles load from other sites comes in too: a link and an offline folder reach none.
  const brought = await bringOutsideIn(
    compose(inside(session.assetUrl), library ? inside(library.assetUrl) : null),
    { text: outsideText, data: designFileAsData },
  );
  for (const name of brought.missing) left.add(name);
  const asData = (heard: ReadonlyMap<string, string>) =>
    new Map(
      [...heard].flatMap(([file, url]) => {
        const bytes = data.get(url) ?? null;
        return bytes === null ? [] : [[file, bytes] as const];
      }),
    );
  return { page: brought.page, left: [...left], own: asData(ownNamed), theirs: asData(theirNamed) };
}

/**
 * A screen's finished rules for a design handed on, out of its frame's still page: what its
 * styles import, brought inside as the folder's pages have it (a font sheet from another site
 * becomes its faces as data), then what Tailwind built. Null where the frame built none.
 */
export async function rulesBroughtIn(
  still: string,
): Promise<{ readonly rules: string; readonly missing: ReadonlyArray<string> } | null> {
  const built = builtRulesOf(still);
  if (built === null) return null;
  const imported = importedRulesOf(still);
  if (imported === "") return { rules: built, missing: [] };
  const brought = await bringOutsideIn(`<style>${imported}</style>`, {
    text: outsideText,
    data: designFileAsData,
  });
  const inside = /^<style>([\s\S]*)<\/style>$/u.exec(brought.page)?.[1] ?? "";
  return { rules: `${inside}\n${built}`, missing: brought.missing };
}

let nextId = 0;

/** The screen, or one element of it, as the browser draws it. */
export async function drawScreen(
  session: DesignSession,
  screen: string,
  /** An element, several drawn together as one picture of their union, or null for the screen. */
  node: NodeId | ReadonlyArray<NodeId> | null,
  options: { readonly plain?: boolean; readonly vector?: boolean } = {},
): Promise<Drawn> {
  const composed = await pageWithFilesInside(session, screen, {
    marked: true,
    moving: false,
    tailwind: await designTailwind(),
    script: exportRuntimeScript(NODE_ATTRIBUTE),
  });
  const tree = session.tree(screen);
  if (composed === null || tree === null) throw new Error("That page is gone.");
  const { page, left } = composed;
  const width = tree.head.width;
  // The frame the canvas shows: the height the screen names, else the one the canvas gives it (what
  // it holds, at least its device's height), never what its flowing content alone measures.
  const height = tree.head.height ?? screenBox(session, screen)?.height ?? 900;

  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Laid out at the screen's own size, unseen; in the window, where the browser keeps it drawing.
  Object.assign(frame.style, {
    position: "fixed",
    left: "0",
    top: "0",
    opacity: "0",
    zIndex: "-1",
    width: `${width}px`,
    height: `${height}px`,
    border: "0",
    pointerEvents: "none",
  });
  frame.srcdoc = page;
  const id = ++nextId;
  try {
    return await new Promise<Drawn>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("The page took too long to draw.")),
        DRAW_TIMEOUT_MS,
      );
      const onMessage = (event: MessageEvent) => {
        if (event.source !== frame.contentWindow) return;
        const data = event.data as {
          protocol?: string;
          message?: { ready?: boolean; id?: number; drawn?: Drawn; error?: string };
        };
        if (data?.protocol !== EXPORT_PROTOCOL || !data.message) return;
        const message = data.message;
        if (message.ready) {
          frame.contentWindow?.postMessage(
            {
              protocol: EXPORT_PROTOCOL,
              message: {
                id,
                nodes: node === null ? null : typeof node === "string" ? [node] : node,
                height,
                plain: options.plain === true,
                vector: options.vector === true,
              },
            },
            "*",
          );
          return;
        }
        if (message.id !== id) return;
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        if (message.drawn)
          resolve({ ...message.drawn, missing: [...left, ...message.drawn.missing] });
        else reject(new Error(message.error ?? "The page could not be drawn."));
      };
      window.addEventListener("message", onMessage);
      document.body.append(frame);
    });
  } finally {
    frame.remove();
  }
}

/** The drawing as a picture at `scale` (1–3); JPEG gets a white ground. */
/** The largest side and area a browser's canvas draws (Chrome's and Safari's lower bounds). */
const CANVAS_SIDE = 16_384;
const CANVAS_AREA = 268_000_000;

/**
 * The scale a picture is drawn at: the one asked, or less for a page so long that the browser's
 * canvas could not hold it, so a long page still comes out whole, only finer than asked.
 */
export function pictureScale(drawn: Pick<Drawn, "width" | "height">, scale: number): number {
  return Math.min(
    scale,
    CANVAS_SIDE / Math.max(1, drawn.width),
    CANVAS_SIDE / Math.max(1, drawn.height),
    Math.sqrt(CANVAS_AREA / Math.max(1, drawn.width * drawn.height)),
  );
}

/**
 * The drawing with its page laid out `scale` times as large (its root zoomed, the drawing as
 * large), for a picture finer than 1x: a browser lays a drawing's page out on its own CSS pixels
 * and scales the result, so drawn at 2x every box edge would land on a 1x grid, a device pixel
 * off the page's own (which lays out at the screen's grain), and a long page drifts by several.
 * Coarser pictures are drawn at 1x and made smaller. What the zoom would change besides is
 * written back (`zoomedCss`).
 */
export function laidOutAt(svg: string, scale: number): string {
  if (scale <= 1) return svg;
  const head =
    /^<svg([^>]*?) width="([\d.]+)" height="([\d.]+)" viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/u.exec(
      svg,
    );
  const object = /<foreignObject x="0" y="0" width="([\d.]+)" height="([\d.]+)">/u.exec(svg);
  if (!head || !object) return svg;
  const [, rest, width, height, left, top, boxWidth, boxHeight] = head;
  const times = (value: string | undefined) => String(Number(value) * scale);
  return svg
    .replace(
      head[0],
      `<svg${rest} width="${times(width)}" height="${times(height)}" viewBox="${times(left)} ${times(top)} ${times(boxWidth)} ${times(boxHeight)}"`,
    )
    .replace(
      object[0],
      `<foreignObject x="0" y="0" width="${times(object[1])}" height="${times(object[2])}">`,
    )
    .replace(
      /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gu,
      (_whole, open: string, css: string, close: string) =>
        `${open}${zoomedCss(css, scale)}${close}`,
    )
    .replace(/\sstyle="([^"]*)"/gu, (_whole, css: string) => ` style="${zoomedCss(css, scale)}"`)
    .replace(
      /<html\b([^>]*?)(\sstyle="([^"]*)")?>/u,
      (_whole, attributes: string, _style, style?: string) =>
        `<html${attributes} style="zoom:${scale};${style ?? ""}">`,
    );
}

/**
 * A page's styles for its root zoomed `scale` times inside a drawing as many times as large: a
 * viewport unit, which the zoom would count twice, measures the page's own window again, and a
 * backdrop filter's lengths, which zoom leaves alone, grow with it.
 */
function zoomedCss(css: string, scale: number): string {
  // A font's or a picture's bytes inside, written as words, are never read as lengths.
  return css
    .split(/(url\([^)]*\))/u)
    .map((part, index) => (index % 2 === 1 ? part : zoomedLengths(part, scale)))
    .join("");
}

function zoomedLengths(css: string, scale: number): string {
  const times = (value: string) => String(Number(value) * scale);
  return css
    .replace(
      /(-?\d*\.?\d+)([sld]?(?:vw|vh|vi|vb|vmin|vmax))\b/gu,
      (_whole, value: string, unit: string) => `${Number(value) / scale}${unit}`,
    )
    .replace(/((?:-webkit-)?backdrop-filter|--tw-backdrop-[\w-]+)\s*:[^;}"]*/gu, (declaration) =>
      declaration.replace(
        /\b(blur|drop-shadow)\(([^()]*)\)/gu,
        (_whole, name: string, inside: string) =>
          `${name}(${inside.replace(/(-?\d*\.?\d+)px\b/gu, (_length, value: string) => `${times(value)}px`)})`,
      ),
    );
}

export async function rasterize(
  drawn: Drawn,
  scale: number,
  type: PictureType,
  quality = 0.92,
): Promise<Blob> {
  const drawnAt = pictureScale(drawn, scale);
  const image = new Image();
  image.decoding = "async";
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(laidOutAt(drawn.svg, drawnAt))}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(drawn.width * drawnAt));
  canvas.height = Math.max(1, Math.round(drawn.height * drawnAt));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw pictures.");
  if (type === "image/jpeg") {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made."))),
      type,
      quality,
    ),
  );
}
