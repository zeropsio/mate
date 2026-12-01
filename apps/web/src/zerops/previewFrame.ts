/** Public services keep their own origin for storage and API requests. A Mate-origin
 * document stays opaque so its scripts cannot remove the sandbox. */
export function previewFrameSandbox(url: string): string {
  const crossOrigin =
    typeof window !== "undefined" &&
    new URL(url, window.location.href).origin !== window.location.origin;
  return (
    "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads" +
    (crossOrigin ? " allow-same-origin" : "")
  );
}

/**
 * Remount at the new version or manual reload on the address as shown.
 *
 * A `_mate_preview` query once avoided Chrome's heuristic cache for cross-site
 * static pages with Last-Modified and no Cache-Control. It was removed on
 * 2026-09-30 after a live page that matched its exact URL answered that query
 * with 404. Remounting, setting the source again, using a fragment and fetching
 * from the parent with cache: "reload" all reused the iframe's cached response
 * in Chrome. The parent cannot call location.reload() across origins.
 */
export function previewKey(version: string | undefined, revision: number): string {
  return `${version ?? "none"}.${revision}`;
}
