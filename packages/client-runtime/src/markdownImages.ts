/** Bytes the browser already holds: drawing them asks no site for anything. */
const LOCAL_IMAGE_SOURCE_PATTERN = /^(?:data:|blob:)/i;
/** An address on a site: drawing it asks that site for it. */
const SITE_IMAGE_SOURCE_PATTERN = /^(?:https?:|\/\/)/i;
const URI_SCHEME_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const WINDOWS_DRIVE_PATH_PATTERN = /^[A-Za-z]:[\\/]/;

type MarkdownImageSource =
  | { readonly _tag: "Direct"; readonly uri: string }
  /** On a site of someone else's: drawn only when the person asks, so it learns nothing before. */
  | { readonly _tag: "Remote"; readonly uri: string; readonly host: string }
  | { readonly _tag: "WorkspaceFile"; readonly path: string }
  | { readonly _tag: "Blocked" };

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizeSource(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith("<") && trimmed.endsWith(">") ? trimmed.slice(1, -1) : trimmed;
}

function normalizeWindowsDrivePath(value: string): string {
  return /^\/[A-Za-z]:[\\/]/.test(value) ? value.slice(1) : value;
}

function parseFileUrl(value: string): string | null {
  try {
    const parsed = new URL(value);
    if (parsed.protocol.toLowerCase() !== "file:") return null;

    if (parsed.hostname.length > 0 && parsed.hostname.toLowerCase() !== "localhost") {
      const pathname = safeDecode(parsed.pathname).replaceAll("/", "\\");
      return `\\\\${safeDecode(parsed.hostname)}${pathname}`;
    }

    const pathname = safeDecode(parsed.pathname);
    if (pathname.length === 0) return null;
    return normalizeWindowsDrivePath(pathname);
  } catch {
    return null;
  }
}

function stripSearchAndHash(value: string): string {
  const searchIndex = value.indexOf("?");
  const hashIndex = value.indexOf("#");
  const end = [searchIndex, hashIndex]
    .filter((index) => index >= 0)
    .reduce((lowest, index) => Math.min(lowest, index), value.length);
  return value.slice(0, end);
}

function joinWorkspacePath(workspaceRoot: string, relativePath: string): string {
  const windows =
    WINDOWS_DRIVE_PATH_PATTERN.test(workspaceRoot) || workspaceRoot.startsWith("\\\\");
  const separator = windows ? "\\" : "/";
  const root = workspaceRoot.replace(/[\\/]+$/, "");
  const path = relativePath.replace(/[\\/]/g, separator).replace(/^[\\/]+/, "");
  return `${root}${separator}${path}`;
}

/**
 * An address on a site, Direct when its origin is one of the reader's own (`ownOrigins`: the
 * page's, the Mate server's), Remote on any other, whose site would learn who reads the text and
 * when the moment it were drawn.
 */
function siteImageSource(source: string, ownOrigins: ReadonlyArray<string>): MarkdownImageSource {
  const base = ownOrigins[0] ?? "https://invalid.invalid";
  try {
    const at = new URL(source, base);
    const own = ownOrigins.some((origin) => {
      try {
        return new URL(origin).origin === at.origin;
      } catch {
        return false;
      }
    });
    return own ? { _tag: "Direct", uri: source } : { _tag: "Remote", uri: source, host: at.host };
  } catch {
    return { _tag: "Blocked" };
  }
}

/**
 * The file a picture's source names, as its record names it too: its query dropped, its escapes
 * decoded, a `file://` address read as its path. A relative one stays relative.
 */
export function pictureNameOf(value: string): string | null {
  const source = normalizeSource(value);
  if (/^file:/i.test(source)) return parseFileUrl(source);
  const path = normalizeWindowsDrivePath(safeDecode(stripSearchAndHash(source)));
  return path.length === 0 ? null : path;
}

/** What a record says of the picture a text shows; an older record names it as it was written. */
export const toldOfPicture = <A extends { readonly target: string }>(
  told: ReadonlyArray<A> | null | undefined,
  { source, path }: { readonly source: string; readonly path: string },
): A | undefined => {
  const name = pictureNameOf(source);
  return told?.find(({ target }) => target === name || target === source || target === path);
};

/**
 * Classifies a markdown image or video source by where its bytes must be loaded from.
 * Filesystem paths belong to the environment host and must never reach a
 * browser or native image component without first becoming a signed asset URL.
 * An address on a site outside `ownOrigins` is Remote: nothing is asked of it before a click.
 */
export function classifyMarkdownImageSource(
  value: string | null | undefined,
  workspaceRoot?: string | null,
  ownOrigins: ReadonlyArray<string> = [],
): MarkdownImageSource {
  if (value === null || value === undefined) return { _tag: "Blocked" };

  const source = normalizeSource(value);
  if (source.length === 0 || source.startsWith("#") || source.startsWith("?")) {
    return { _tag: "Blocked" };
  }
  if (
    /^mate-asset:[a-f0-9-]{36}(?::(?:source-missing|source-changed|storage-full|unsupported|persistence-failed))?$/.test(
      source,
    )
  )
    return { _tag: "WorkspaceFile", path: source };
  if (LOCAL_IMAGE_SOURCE_PATTERN.test(source)) return { _tag: "Direct", uri: source };
  if (SITE_IMAGE_SOURCE_PATTERN.test(source)) return siteImageSource(source, ownOrigins);

  const path = pictureNameOf(source);
  if (path === null) return { _tag: "Blocked" };
  if (/^file:/i.test(source)) return { _tag: "WorkspaceFile", path };
  if (path.startsWith("/") || WINDOWS_DRIVE_PATH_PATTERN.test(path) || path.startsWith("\\\\")) {
    return { _tag: "WorkspaceFile", path };
  }
  if (URI_SCHEME_PATTERN.test(path) || path.startsWith("~/") || path.startsWith("~\\")) {
    return { _tag: "Blocked" };
  }
  if (!workspaceRoot) return { _tag: "Blocked" };

  return { _tag: "WorkspaceFile", path: joinWorkspacePath(workspaceRoot, path) };
}
