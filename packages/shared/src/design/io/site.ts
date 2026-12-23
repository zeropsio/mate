/**
 * A design handed on without the Mate: one folder (a zip) that works from disk. Every screen is a
 * page with its compiled CSS (fonts inside), its pictures as files under `assets/`, and the
 * prototype's presses working as in Play (a link or `data-go` goes to the screen, back returns,
 * `data-open` opens a screen over it, `data-close` closes it); `index.html` lists the screens to
 * click through, the slides' order first.
 */
import { zipSync } from "fflate";

import { htmlFile } from "./htmlOut.ts";

export interface SiteScreen {
  readonly file: string;
  readonly title: string;
  /** Its `<body>`, whole, as the browser drew it: pictures named by their addresses there. */
  readonly body: string;
  readonly css: string;
  readonly theme: string | null;
  /** A small picture of it for the index; none leaves the index without. */
  readonly preview: Uint8Array | null;
  /** Its own size, for when it opens over another: its height null when it names none. */
  readonly size?: { readonly width: number; readonly height: number | null };
}

export interface SitePicture {
  /** Its address in the screens' markup. */
  readonly url: string;
  readonly bytes: Uint8Array;
  /** `png`, `jpg`, `webp`, `gif`, `svg`… */
  readonly extension: string;
}

/**
 * The script every page carries: the prototype's presses, from disk, with nothing else. `SIZES`
 * holds each screen's own size, which one opened over another takes.
 */
const PRESSES = `addEventListener("click", (event) => {
  const press = event.target instanceof Element ? event.target.closest("[data-go], [data-open], [data-close]") : null;
  if (!press) return;
  event.preventDefault();
  const go = press.getAttribute("data-go");
  const open = press.getAttribute("data-open");
  if (press.hasAttribute("data-close")) { parent.postMessage("design-close", "*"); return; }
  if (open) {
    const ground = document.createElement("div");
    ground.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:rgb(0 0 0 / 0.35)";
    const frame = document.createElement("iframe");
    frame.src = open;
    const size = SIZES[open] || SIZES[open + ".html"] || [480, 480];
    frame.style.cssText = "border:0;border-radius:12px;background:#fff;width:min(90vw," + size[0] + "px);height:min(90vh," + (size[1] || 480) + "px);box-shadow:0 20px 60px rgb(0 0 0 / 0.3)";
    ground.append(frame);
    const close = () => ground.remove();
    ground.addEventListener("click", (outside) => { if (outside.target === ground) close(); });
    addEventListener("message", (message) => { if (message.data === "design-close") close(); });
    document.body.append(ground);
    return;
  }
  if (go === "back") history.back();
  else if (go) location.href = go.endsWith(".html") ? go : go + ".html";
});`;

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', "&quot;");

/** Every file of the folder by its path in it. */
export function siteFiles(input: {
  readonly name: string;
  readonly screens: ReadonlyArray<SiteScreen>;
  readonly pictures: ReadonlyArray<SitePicture>;
}): ReadonlyMap<string, Uint8Array> {
  const encoder = new TextEncoder();
  const files = new Map<string, Uint8Array>();
  // Each picture once, under a name of its place in the list.
  const named = new Map<string, string>();
  input.pictures.forEach((picture, index) => {
    if (named.has(picture.url)) return;
    const file = `assets/picture-${index + 1}.${picture.extension}`;
    named.set(picture.url, file);
    files.set(file, picture.bytes);
  });
  const local = (text: string) => {
    let out = text;
    for (const [url, file] of named) out = out.replaceAll(url, file);
    return out;
  };
  const sizes = JSON.stringify(
    Object.fromEntries(
      input.screens.map((screen) => [
        screen.file,
        [screen.size?.width ?? 480, screen.size?.height ?? null],
      ]),
    ),
  );
  for (const screen of input.screens) {
    // The page runs nothing of the design's own; the presses' script goes in after.
    const page = htmlFile({
      title: screen.title,
      css: local(screen.css),
      body: local(screen.body),
      theme: screen.theme,
    }).replace(
      /<\/body>(?![\s\S]*<\/body>)/u,
      `<script>const SIZES = ${sizes.replaceAll("<", "\\u003c")};\n${PRESSES}</script></body>`,
    );
    files.set(screen.file, encoder.encode(page));
    if (screen.preview)
      files.set(`previews/${screen.file.replace(/\.html$/u, ".png")}`, screen.preview);
  }
  const cards = input.screens
    .map(
      (screen) =>
        `    <li><a href="${escapeAttribute(screen.file)}">${
          screen.preview
            ? `<img src="previews/${escapeAttribute(screen.file.replace(/\.html$/u, ".png"))}" alt="">`
            : ""
        }<span>${escapeText(screen.title)}</span></a></li>`,
    )
    .join("\n");
  files.set(
    "index.html",
    encoder.encode(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(input.name)}</title>
<style>
  body { margin: 0; padding: 48px; font: 15px/1.5 system-ui, sans-serif; background: #f4f4f5; color: #18181b; }
  h1 { margin: 0 0 32px; font-size: 22px; font-weight: 600; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 24px; }
  a { display: flex; flex-direction: column; gap: 10px; color: inherit; text-decoration: none; }
  img { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; object-position: top; border-radius: 10px; background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / 0.12); }
  a:hover img { box-shadow: 0 0 0 2px #18181b; }
</style>
</head>
<body>
  <h1>${escapeText(input.name)}</h1>
  <ul>
${cards}
  </ul>
</body>
</html>
`),
  );
  return files;
}

/** The folder as one zip file. */
export const zipSite = (files: ReadonlyMap<string, Uint8Array>): Uint8Array<ArrayBuffer> =>
  zipSync(Object.fromEntries(files), { level: 6 }) as Uint8Array<ArrayBuffer>;
