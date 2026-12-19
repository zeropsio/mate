import { isPublicFaviconHost } from "./hostClassification.ts";

/**
 * Return a public favicon URL without disclosing private or reserved hosts. Only the hostname is
 * sent: a port breaks the lookup. Google's `s2/favicons` answers a site without a favicon with a
 * 404 carrying a globe picture, which an `<img>` shows as loaded; the endpoint it redirects to,
 * with `nfrp=2`, answers that 404 empty, so the image fails and the caller draws its own mark.
 */
export function faviconUrlForOrigin(rawUrl: string | null | undefined, size = 32): string | null {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    if (!url.hostname) return null;
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!isPublicFaviconHost(url.hostname)) return null;
    return `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&nfrp=2&url=${encodeURIComponent(`http://${url.hostname}`)}&size=${size}`;
  } catch {
    return null;
  }
}
