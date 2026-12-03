import { typeWord, type AppAddress } from "@t3tools/client-runtime/zerops";

/** Public services keep their own origin for storage and API requests. A Mate-origin
 * document stays opaque so its scripts cannot remove the sandbox. */
export function previewFrameSandbox(
  url: string,
  mode: "picture" | "interactive" = "picture",
): string {
  const crossOrigin =
    typeof window !== "undefined" &&
    new URL(url, window.location.href).origin !== window.location.origin;
  return (
    "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads" +
    (crossOrigin ? " allow-same-origin" : "") +
    (mode === "interactive" ? " allow-modals allow-storage-access-by-user-activation" : "")
  );
}

export function previewKey(version: string | undefined, revision: number): string {
  return `${version ?? "none"}.${revision}`;
}

/**
 * A distinct URL per version and reload bypasses Chrome's heuristic cache for static and nginx
 * documents. These services ignore extra query parameters. Other services get their exact URL
 * because a page that matches the full URL can return 404 for an added query.
 */
export function previewFrameNavigation(
  { url, serviceType, versionKey }: Pick<AppAddress, "url" | "serviceType" | "versionKey">,
  revision: number,
): { readonly src: string; readonly key: string } {
  const key = previewKey(versionKey, revision);
  const type = typeWord(serviceType?.replace(/^(?:alpine|ubuntu)\//u, "") ?? null);
  if (type !== "static" && type !== "nginx") return { src: url, key: `${url}:${key}` };

  const src = new URL(url);
  src.searchParams.set("_mate_preview", key);
  return { src: src.href, key: url };
}
