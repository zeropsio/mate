/**
 * A picture's own acts that run in the browser: cropping it in place (its handles stand on the
 * canvas while it is cropped) and turning it into shapes. Neither touches the picture's file, so
 * each is taken back by Undo and the original stays in the design.
 */
import type { NodeId } from "@t3tools/shared/design/model";
import { nodeSource } from "@t3tools/shared/design/tree";
import { useSyncExternalStore } from "react";

import type { DesignSessionStore } from "../designSession";
import { trace, tracedSvg } from "./trace.logic";

// ── Cropping ─────────────────────────────────────────────────────────────────────────────────

/** The picture being cropped on each canvas: its handles stand on it until Done. */
const cropping = new WeakMap<DesignSessionStore, { screen: string; node: NodeId } | null>();
const heard = new WeakMap<DesignSessionStore, Set<() => void>>();
const tell = (store: DesignSessionStore) => {
  for (const listener of heard.get(store) ?? []) listener();
};

export function startCrop(store: DesignSessionStore, screen: string, node: NodeId) {
  cropping.set(store, { screen, node });
  tell(store);
}

export function endCrop(store: DesignSessionStore) {
  cropping.set(store, null);
  tell(store);
}

/** Whether `node` of `screen` is being cropped on this canvas. */
export function useCropping(store: DesignSessionStore, screen: string | null, node: NodeId | null) {
  const current = useSyncExternalStore(
    (listener) => {
      const set = heard.get(store) ?? new Set<() => void>();
      heard.set(store, set);
      set.add(listener);
      return () => set.delete(listener);
    },
    () => cropping.get(store) ?? null,
    () => null,
  );
  return current !== null && current.screen === screen && current.node === node;
}

// ── Turning into shapes ──────────────────────────────────────────────────────────────────────

/** The longest side a picture is traced at: enough for a clean outline, quick to trace. */
const TRACE_SIDE = 320;

/** A picture's pixels at a size the tracer takes, loaded by its address as the page loads it. */
async function pixelsOf(address: string) {
  const picture = new Image();
  // Read across origins only where the Mate allows it: otherwise its pixels stay unreadable.
  picture.crossOrigin = "anonymous";
  picture.src = address;
  await picture.decode();
  const bitmap = await createImageBitmap(picture);
  const scale = Math.min(1, TRACE_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("this browser cannot read pictures");
  pen.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return pen.getImageData(0, 0, width, height);
}

/**
 * The selected picture element as shapes: an SVG of its colours takes its place, keeping its
 * classes, name and words. One undo step; its file stays in the design. Answers why it could not.
 */
export async function turnIntoShapes(
  store: DesignSessionStore,
  screen: string,
  node: NodeId,
  colors = 5,
): Promise<string | null> {
  const session = store.getState();
  const tree = session.tree(screen);
  const text = session.files.get(screen)?.text;
  const element = tree?.nodes.get(node);
  if (!tree || text === undefined || !element || element.tag !== "img")
    return "Select one picture.";
  const parent = element.parent === null ? undefined : tree.nodes.get(element.parent);
  const file = element.attributes.get("src")?.trim() ?? "";
  if (!parent || file === "") return "This picture has no file yet.";
  const address = session.assetUrl(file) ?? file;
  let html: string;
  try {
    const pixels = await pixelsOf(address);
    html = tracedSvg(trace(pixels, { colors, tolerance: 1.1 }), {
      className: element.attributes.get("class") ?? "",
      label: element.attributes.get("alt") ?? "",
      name: element.attributes.get("data-name") ?? null,
    });
  } catch {
    return "This picture could not be read here.";
  }
  // The screen may have changed while the picture was read: the element is found again by its source.
  const now = store.getState();
  const nowTree = now.tree(screen);
  const nowText = now.files.get(screen)?.text;
  if (
    !nowTree ||
    nowText === undefined ||
    !nowTree.nodes.has(node) ||
    nodeSource(nowText, nowTree, node) !== nodeSource(text, tree, node)
  ) {
    return "The picture changed meanwhile; try again.";
  }
  now.edit(screen, [
    { kind: "remove", nodes: [node] },
    { kind: "insert", parent: parent.id, index: parent.children.indexOf(node), html },
  ]);
  return null;
}
