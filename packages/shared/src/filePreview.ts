import { videoMimeType } from "./video.ts";

export const WORKSPACE_BROWSER_PREVIEW_EXTENSIONS = [".htm", ".html", ".pdf"] as const;

export const WORKSPACE_IMAGE_PREVIEW_EXTENSIONS = [
  ".avif",
  ".gif",
  ".ico",
  ".jpeg",
  ".jpg",
  ".png",
  ".svg",
  ".webp",
] as const;

/** The films a message plays in its place: what a browser plays by itself. */
export const WORKSPACE_FILM_PREVIEW_EXTENSIONS = [".m4v", ".mov", ".mp4", ".webm"] as const;

const IMAGE_MIME_TYPE_BY_EXTENSION = new Map([
  [".avif", "image/avif"],
  [".gif", "image/gif"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
]);

/** Classifies a literal filesystem extension, without URL decoding or suffix removal. */
export function mediaMimeTypeFromExtension(extension: string): string | null {
  if (!/^\.[a-z0-9]+$/i.test(extension)) return null;
  return (
    IMAGE_MIME_TYPE_BY_EXTENSION.get(extension.toLowerCase()) ??
    videoMimeType({ name: `media${extension}`, mimeType: "" })
  );
}

function hasPreviewExtension(path: string, extensions: ReadonlyArray<string>): boolean {
  const literalPath = path.toLowerCase();
  return extensions.some((extension) => literalPath.endsWith(extension));
}

export function isWorkspaceBrowserPreviewPath(path: string): boolean {
  return hasPreviewExtension(path, WORKSPACE_BROWSER_PREVIEW_EXTENSIONS);
}

export function isWorkspaceImagePreviewPath(path: string): boolean {
  return hasPreviewExtension(path, WORKSPACE_IMAGE_PREVIEW_EXTENSIONS);
}

export function isWorkspaceFilmPreviewPath(path: string): boolean {
  return hasPreviewExtension(path, WORKSPACE_FILM_PREVIEW_EXTENSIONS);
}

/** The id zcp gives a picture it keeps, as an answer shows it: `![x](shot-3)`. */
export const KEPT_PICTURE_ID = /^shot-[1-9][0-9]*$/;

/** A path whose last part is a kept picture's id: how the chat asks for `![x](shot-3)`. */
export function isKeptPicturePath(path: string): boolean {
  return KEPT_PICTURE_ID.test(
    path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1),
  );
}

/**
 * Whether a picture's target names something only the Mate that wrote the words can read: a picture
 * it keeps (`shot-3`), one of its assets (`mate-asset:…`), a file (`file:` or a path, relative or
 * absolute). Another Mate's words are never read for such a picture here: whoever reads them has a
 * Mate of its own, whose picture of that name is another. An address (`https:`, `data:`, `blob:`)
 * is the same picture wherever it is read.
 */
export function namesWritersOwnPicture(target: string): boolean {
  const source = target.trim().replace(/^<|>$/gu, "");
  if (source === "") return false;
  if (/^(?:file|mate-asset):/iu.test(source) || /^[a-z]:[\\/]/iu.test(source)) return true;
  return !/^[a-z][a-z0-9+.-]*:/iu.test(source) && !source.startsWith("//");
}

export function isWorkspacePreviewEntryPath(path: string): boolean {
  return (
    isWorkspaceBrowserPreviewPath(path) ||
    isWorkspaceImagePreviewPath(path) ||
    isWorkspaceFilmPreviewPath(path)
  );
}
