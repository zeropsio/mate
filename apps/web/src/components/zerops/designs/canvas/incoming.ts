/**
 * What arrives on the canvas from elsewhere, a paste or a drop, offered first to whoever reads
 * such things (`takeIncoming`: SVG, a web page's HTML, pictures, a Figma file); what nobody takes
 * the canvas puts in as it is (`useCanvasHands`). What arrived is read at once into plain data:
 * a browser's own transfer object empties as its event ends.
 */
import { DESIGN_ASSET_MAX_BYTES } from "@t3tools/contracts";
import type { NodeId, Point, ScreenEdit } from "@t3tools/shared/design/model";

import type { DesignSessionStore } from "../designSession";

/** A paste or a drop as it arrived: its files, and every kind of words it carried. */
export interface IncomingTransfer {
  readonly files: ReadonlyArray<File>;
  /** By its kind: `text/html`, `text/plain`, `text/uri-list`, `image/svg+xml`… */
  readonly words: Readonly<Record<string, string>>;
}

/** Where something lands in a screen: a parent and a gap among its children as they stand. */
export interface IncomingPlace {
  readonly screen: string;
  readonly parent: NodeId;
  readonly index: number;
  /**
   * The point it was dropped at, in the parent's own pixels, where the parent does not lay its
   * children out: what lands stands there, as a shape drawn there does. `anchor`: the parent is
   * not yet what its children are placed against.
   */
  readonly free?: { readonly x: number; readonly y: number; readonly anchor: boolean };
}

/** A place said in classes (`left-[852px]`, `top-[21px]`); null where it says none in pixels. */
const placeOf = (classes: string, side: "left" | "top"): number | null => {
  const found = new RegExp(`(?:^|\\s)${side}-\\[(-?[\\d.]+)px\\](?=\\s|$)`, "u").exec(classes);
  return found ? Number(found[1]) : null;
};

/**
 * Markup with its first element put at a point of its parent (`IncomingPlace.free`). Several things
 * that all stand free (copied together) keep where they stand to each other: the corner of them
 * all goes to the point.
 */
export function putAtPoint(html: string, free: { readonly x: number; readonly y: number }): string {
  const holder = document.createElement("template");
  holder.innerHTML = html;
  const things = [...holder.content.children];
  const placed = things.map((thing) => {
    const classes = thing.getAttribute("class") ?? "";
    const left = placeOf(classes, "left");
    const top = placeOf(classes, "top");
    return /(?:^|\s)absolute(?=\s|$)/u.test(classes) && left !== null && top !== null
      ? { thing, classes, left, top }
      : null;
  });
  if (things.length > 1 && placed.every((each) => each !== null)) {
    const all = placed as ReadonlyArray<NonNullable<(typeof placed)[number]>>;
    const dx = Math.round(free.x) - Math.min(...all.map((each) => each.left));
    const dy = Math.round(free.y) - Math.min(...all.map((each) => each.top));
    for (const { thing, classes, left, top } of all) {
      thing.setAttribute(
        "class",
        classes
          .replace(/(^|\s)left-\[-?[\d.]+px\](?=\s|$)/u, `$1left-[${String(left + dx)}px]`)
          .replace(/(^|\s)top-\[-?[\d.]+px\](?=\s|$)/u, `$1top-[${String(top + dy)}px]`),
      );
    }
    return holder.innerHTML;
  }
  return putFirstAtPoint(html, free);
}

/** Markup with its first element put at a point of its parent. */
function putFirstAtPoint(html: string, free: { readonly x: number; readonly y: number }): string {
  const classes = `absolute left-[${String(Math.round(free.x))}px] top-[${String(Math.round(free.y))}px]`;
  const first = /^\s*<[a-zA-Z][^>]*>/u.exec(html)?.[0];
  if (first === undefined) return html;
  const placed = /\sclass="[^"]*"/u.test(first)
    ? first.replace(
        /\sclass="([^"]*)"/u,
        (_, own: string) =>
          ` class="${`${own.replace(/(?:^|\s)(?:block|static|relative)(?=\s|$)/gu, " ").trim()} ${classes}`.trim()}"`,
      )
    : first.replace(/^(\s*<[a-zA-Z][\w-]*)/u, `$1 class="${classes}"`);
  return placed + html.slice(first.length);
}

/** The edits that put markup at a place: at its point where it has one, else in its gap. */
export function landingEdits(place: IncomingPlace, html: string): ReadonlyArray<ScreenEdit> {
  if (place.free === undefined) {
    return [{ kind: "insert", parent: place.parent, index: place.index, html }];
  }
  return [
    ...(place.free.anchor
      ? [{ kind: "style" as const, nodes: [place.parent], set: { position: "relative" } }]
      : []),
    {
      kind: "insert",
      parent: place.parent,
      index: place.index,
      html: putAtPoint(html, place.free),
    },
  ];
}

export interface Incoming {
  readonly kind: "paste" | "drop";
  readonly transfer: IncomingTransfer;
  /**
   * Where it lands in a screen: a parent and a gap among its children as they stand. Null on the
   * canvas's own ground, where a whole page or a frame of another tool becomes a screen.
   */
  readonly place: IncomingPlace | null;
  /** The world point it was dropped at, or the view's middle for a paste. */
  readonly at: Point;
}

/**
 * Whether a file is a picture a page shows as it is: by its name first, since some browsers hand
 * a dropped file over without saying what it is, then by what the browser names it.
 */
export const isPictureFile = (file: { readonly name: string; readonly type: string }): boolean =>
  /\.(?:png|jpe?g|gif|webp|avif)$/iu.test(file.name) ||
  (file.type.startsWith("image/") && file.type !== "image/svg+xml");

/** A film the design plays as a page's video: MP4, MOV or WebM. */
export const isVideoFile = (file: { readonly name: string; readonly type: string }): boolean =>
  /\.(?:mp4|m4v|mov|webm)$/iu.test(file.name) || /^video\/(?:mp4|quicktime|webm)$/u.test(file.type);

/** What a picture or a video is said as where it cannot go in. */
const megabytes = (bytes: number) => `${String(Math.round((bytes / (1024 * 1024)) * 10) / 10)} MB`;

/**
 * Why a file cannot go into the design, said at the drop before anything is sent; null when it can.
 * Its files live in the project's Git, each up to the design's own limit.
 */
export function tooLargeWords(file: File): string | null {
  if (file.size <= DESIGN_ASSET_MAX_BYTES) return null;
  const what = isVideoFile(file) ? "Videos" : "Pictures";
  return `${what} go in up to ${megabytes(DESIGN_ASSET_MAX_BYTES)}: ${file.name} is ${megabytes(file.size)}.`;
}

/**
 * A video's first frame and its size, read in this page: the frame is the poster it stands at
 * wherever it does not play (a page's picture, a PNG, reduced motion). Null when the browser
 * cannot open it.
 */
export async function firstFrameOf(
  file: Blob,
): Promise<{ readonly poster: Blob; readonly width: number; readonly height: number } | null> {
  const address = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    const shown = new Promise<boolean>((resolve) => {
      video.addEventListener("seeked", () => resolve(true), { once: true });
      video.addEventListener("error", () => resolve(false), { once: true });
      video.addEventListener(
        "loadeddata",
        () => {
          // A frame past the very start: some films open on black.
          video.currentTime = Math.min(0.1, video.duration / 2 || 0);
        },
        { once: true },
      );
    });
    video.src = address;
    if (!(await shown) || video.videoWidth === 0) return null;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    const poster = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.86),
    );
    return poster === null ? null : { poster, width: video.videoWidth, height: video.videoHeight };
  } finally {
    video.removeAttribute("src");
    URL.revokeObjectURL(address);
  }
}

/**
 * A video's element: its file and first frame, playing by itself, muted, looping and inline (each
 * a switch in its properties), filling its size as a picture does.
 */
export function videoHtml(
  src: string,
  poster: string | null,
  size: { readonly width: number; readonly height: number },
): string {
  return `<video src="${src}"${poster === null ? "" : ` poster="${poster}"`} autoplay muted loop playsinline class="block h-[${String(size.height)}px] w-[${String(size.width)}px] max-w-full object-cover"></video>`;
}

/**
 * A video put into the design with its first frame as its poster: its element at the size it goes
 * in at (`pictureSize`), or null with the reason said to the person (too large, or a film this
 * browser cannot open).
 */
export async function putVideo(
  store: DesignSessionStore,
  file: File,
  page: number,
  box?: { readonly width: number; readonly height: number },
): Promise<{ readonly html: string; readonly width: number; readonly height: number } | null> {
  const state = store.getState();
  const tooLarge = tooLargeWords(file);
  if (tooLarge !== null) {
    state.say(tooLarge);
    return null;
  }
  const frame = await firstFrameOf(file);
  if (frame === null) {
    state.say(`${file.name} cannot be played here: MP4 (H.264) or WebM plays everywhere.`);
    return null;
  }
  const stem = file.name.replace(/\.[^.]+$/u, "");
  const [src, poster] = await Promise.all([
    state.putAsset(file),
    state.putAsset(new File([frame.poster], `${stem}-poster.jpg`, { type: "image/jpeg" })),
  ]);
  const size = pictureSize(frame, page, box);
  return { html: videoHtml(src, poster, size), ...size };
}

/** Takes what arrived and answers true, or leaves it to the next and answers false. */
export type IncomingTaker = (store: DesignSessionStore, incoming: Incoming) => boolean;

const takers = new Set<IncomingTaker>();

/** Offers the canvas's pastes and drops to `taker` until the answered function is called. */
export function takeIncoming(taker: IncomingTaker): () => void {
  takers.add(taker);
  return () => {
    takers.delete(taker);
  };
}

/** The first taker that takes it; false when none does. */
export function offerIncoming(store: DesignSessionStore, incoming: Incoming): boolean {
  for (const taker of takers) if (taker(store, incoming)) return true;
  return false;
}

/** A browser's transfer read whole, while its event lasts. */
export function readTransfer(transfer: DataTransfer | null): IncomingTransfer {
  if (!transfer) return { files: [], words: {} };
  const words: Record<string, string> = {};
  for (const type of transfer.types) {
    if (type === "Files") continue;
    const value = transfer.getData(type);
    if (value !== "") words[type] = value;
  }
  return { files: Array.from(transfer.files), words };
}

/** A picture's own size as the browser decodes it; null when it cannot say (a format it lacks). */
export async function naturalSizeOf(
  file: Blob,
): Promise<{ readonly width: number; readonly height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size.width > 0 && size.height > 0 ? size : null;
  } catch {
    return null;
  }
}

/** What a picture's own size is taken for when the browser cannot say it. */
const UNKNOWN_PICTURE = { width: 400, height: 300 };

/**
 * The size a picture is put in at: the box drawn for it; else its own shape, no wider than the page
 * it goes on (a size of 0 by 0 never stands).
 */
export function pictureSize(
  natural: { readonly width: number; readonly height: number } | null,
  page: number,
  box?: { readonly width: number; readonly height: number },
): { readonly width: number; readonly height: number } {
  if (box && box.width >= 1 && box.height >= 1) {
    return { width: Math.round(box.width), height: Math.round(box.height) };
  }
  const own = natural ?? UNKNOWN_PICTURE;
  const scale = Math.min(1, Math.max(1, page) / own.width);
  return {
    width: Math.max(1, Math.round(own.width * scale)),
    height: Math.max(1, Math.round(own.height * scale)),
  };
}

/** A picture's element: its file, words from its name, its size, filling it as a cover. */
export function pictureHtml(
  src: string,
  name: string,
  size: { readonly width: number; readonly height: number },
): string {
  const words = name
    .replace(/\.[^.]+$/u, "")
    .replace(/[-_]+/gu, " ")
    .trim();
  const alt = (words === "image" ? "" : words).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return `<img src="${src}" alt="${alt}" class="block h-[${String(size.height)}px] w-[${String(size.width)}px] max-w-full object-cover" />`;
}

/**
 * Where pictures picked with Picture go: into the frame selected, as its last; into the middle of
 * the screen selected (of its first view's height); else held, for the next press to place.
 */
export type PictureAim =
  | {
      readonly kind: "into";
      readonly screen: string;
      readonly parent: NodeId;
      readonly index: number;
    }
  | { readonly kind: "middle"; readonly at: Point }
  | { readonly kind: "held" };

export function aimPictures(input: {
  readonly selection:
    | { readonly kind: "nodes"; readonly screen: string; readonly nodes: ReadonlyArray<NodeId> }
    | { readonly kind: "screens"; readonly screens: ReadonlyArray<string> }
    | { readonly kind: "none" };
  /** Whether an element takes things in (a frame, a section), and how many it holds. */
  readonly holder: (screen: string, node: NodeId) => { readonly children: number } | null;
  readonly screenBox: (screen: string) => {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null;
}): PictureAim {
  const { selection } = input;
  if (selection.kind === "nodes" && selection.nodes.length === 1) {
    const node = selection.nodes[0]!;
    const holder = input.holder(selection.screen, node);
    if (holder)
      return { kind: "into", screen: selection.screen, parent: node, index: holder.children };
  }
  if (selection.kind === "screens" && selection.screens.length === 1) {
    const box = input.screenBox(selection.screens[0]!);
    if (box) {
      return {
        kind: "middle",
        at: { x: box.x + box.width / 2, y: box.y + Math.min(box.height, FIRST_VIEW) / 2 },
      };
    }
  }
  return { kind: "held" };
}

/** The height of a page's first view, whose middle a picture put into the whole screen goes to. */
const FIRST_VIEW = 900;
