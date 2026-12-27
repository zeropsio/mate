/**
 * Pictures of pages by what they are drawn from, one place for the tab: the canvas's stills, the
 * list's cards and the browser's memory (`designMemory`) all name a page's picture by its content
 * key, so a page pictured once (on a card, on a canvas, in an earlier visit) is not drawn again by
 * any of them, and a page changed since has another name and never shows the old picture as its
 * own. Held in memory for the account's lifetime, at most `PICTURES_HELD`, the oldest going first;
 * kept in the browser where the account's memory has room.
 */
import type { ComposeTailwind } from "@t3tools/shared/design/compose";

import { accountMemory } from "~/zerops/accountMemory";
import { keepPage, recallPage, type PageMemory } from "~/zerops/designs/designMemory";

import type { ComposeInputs, ShownAs } from "../frame/composeFrame";

/** About the pages of the designs a person moves between, each a small encoded picture. */
const PICTURES_HELD = 600;

const held = accountMemory<string, PageMemory>(PICTURES_HELD);

/** Tailwind's build as part of a page's content key: hashed once a build. */
const tailwindNames = new WeakMap<ComposeTailwind, Promise<string>>();

const hashOf = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

/**
 * One name for all a page is drawn from (its text, the design's theme and parts, Tailwind's build,
 * how it is shown), the same in every opening and on every surface: a picture under it is of exactly
 * this page. Null where the browser cannot hash. A picture from another address is in it by its
 * address only: changed there, the page's kept picture shows the old one until the page itself
 * changes, as the pictures held in memory do (accepted, 27 Dec).
 */
export async function pageContentKey(
  text: string,
  inputs: Pick<ComposeInputs, "key">,
  tailwind: ComposeTailwind,
  built: string | undefined,
  shown: ShownAs,
): Promise<string | null> {
  try {
    let build = tailwindNames.get(tailwind);
    if (build === undefined) {
      build = hashOf("script" in tailwind ? tailwind.script : tailwind.url);
      tailwindNames.set(tailwind, build);
    }
    return await hashOf(
      [
        text,
        inputs.key,
        await build,
        JSON.stringify([built, shown.theme, shown.variant, shown.axes, shown.cardGround]),
      ].join("\u0000"),
    );
  } catch {
    return null;
  }
}

/** The page's picture under its content key: held in memory, else kept in the browser; null for none. */
export async function pagePicture(content: string): Promise<PageMemory | null> {
  const known = held.get(content);
  if (known !== undefined) return known;
  const kept = await recallPage(content);
  if (kept !== null) held.set(content, kept);
  return kept;
}

/** A page's picture, held and kept under its content key; a narrower one never replaces a wider. */
export function holdPagePicture(content: string, picture: PageMemory): void {
  const known = held.get(content);
  if (known !== undefined && known.width >= picture.width) return;
  held.set(content, picture);
  void keepPage(content, picture);
}

/** A picture made at most `width` wide, encoded as the browser keeps it; null where it cannot. */
export async function encodedPicture(bitmap: ImageBitmap, width: number): Promise<Blob | null> {
  try {
    const scale = Math.min(1, width / bitmap.width);
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    );
    const draw = canvas.getContext("2d");
    if (draw === null) return null;
    draw.imageSmoothingQuality = "high";
    draw.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
  } catch {
    return null;
  }
}
