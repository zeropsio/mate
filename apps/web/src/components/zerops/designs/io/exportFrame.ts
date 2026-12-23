/**
 * Draws a screen, or one element of it, for an export: in a frame of its own, out of sight, with
 * the same page the canvas shows (`composeScreen`), then asks it for its drawing (`exportRuntime`).
 * A picture is that drawing put on a canvas by this browser at the scale asked: the browser lays
 * the page out once and draws it again from its own markup, so the picture is the screen.
 */
import { composeScreen, NODE_ATTRIBUTE } from "@t3tools/shared/design/compose";
import type { NodeId } from "@t3tools/shared/design/model";

import type { DesignSession } from "../designSession";
import { composeLibraryOf, pageFilesOf } from "../panel/designFiles";
import { designTailwindUrl } from "../panel/designTailwind";
import { EXPORT_PROTOCOL, exportRuntimeScript, type Drawn } from "./exportRuntime";

/** How long a screen may take to draw before the export gives up. */
const DRAW_TIMEOUT_MS = 60_000;

export type PictureType = "image/png" | "image/jpeg" | "image/webp";

/** The screen's page as an export frame loads it. */
function exportPage(session: DesignSession, screen: string): string | null {
  const text = session.files.get(screen)?.text;
  if (text === undefined) return null;
  return composeScreen({
    text,
    design: pageFilesOf(session.files),
    library: composeLibraryOf(session.library),
    assetUrl: session.assetUrl,
    tailwindUrl: designTailwindUrl(),
    marked: true,
    showTheme: session.screenTheme,
    script: exportRuntimeScript(NODE_ATTRIBUTE),
  }).document;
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
  const page = exportPage(session, screen);
  const tree = session.tree(screen);
  if (page === null || tree === null) throw new Error("That screen is gone.");
  const width = tree.head.width;
  const height = tree.head.height ?? session.heights.get(screen) ?? 900;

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
        () => reject(new Error("The screen took too long to draw.")),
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
        if (message.drawn) resolve(message.drawn);
        else reject(new Error(message.error ?? "The screen could not be drawn."));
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

export async function rasterize(
  drawn: Drawn,
  scale: number,
  type: PictureType,
  quality = 0.92,
): Promise<Blob> {
  const image = new Image();
  image.decoding = "async";
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawn.svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  const drawnAt = pictureScale(drawn, scale);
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
