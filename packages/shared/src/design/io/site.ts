/**
 * A design handed on without the Mate: one folder (a zip) that works from disk, or at a public
 * link. Every screen is the page Play runs (`composeScreen`), the design's own scripts, shaders
 * and scripts by name in it, but for the press runtime: here a link or `data-go` goes to the
 * screen's page, back returns, `data-open` opens a screen over it, `data-close` closes it, and a
 * form sends nothing, as in Play. Its pictures are files under `assets/`, Tailwind's browser build
 * one file beside them. `index.html` is the design whole, for somebody who was sent it: its pages
 * as sheets in their own shapes at one scale, a phone's page beside its desktop one under its sign
 * and a page's versions with it (`siteSets`), and Play, which starts at the first. Every page
 * carries a way to the page before it, the one after it and back to them all, so nobody needs the
 * browser's back. The index stands as plain HTML and CSS.
 */
import { zipSync } from "fflate";

import { desktopOf, deviceHeight, versionOfFile } from "../format.ts";

export interface SiteScreen {
  readonly file: string;
  readonly title: string;
  /**
   * Its page as Play composes it, every design file inside as data, Tailwind named as
   * `TAILWIND_FILE`, no press runtime of its own: the folder puts its own in.
   */
  readonly page: string;
  /**
   * Its picture for the index, down to its fold and twice as wide as a sheet is ever drawn there
   * (`sheetMostPx`); none leaves the index without. `ground`: the colour its page stands on at
   * the picture's foot, where the page goes on under it: the sheet fades into it.
   */
  readonly preview: {
    readonly bytes: Uint8Array;
    /** `webp`, `png`. */
    readonly extension: string;
    readonly ground?: string | null;
    /** How high its page is drawn: one shorter than its device's fold is a sheet that short. */
    readonly height?: number;
  } | null;
  /** Its own size, for when it opens over another: its height null when it names none. */
  readonly size?: { readonly width: number; readonly height: number | null };
}

/** Where a page of the folder finds Tailwind's browser build, which compiles its classes there. */
export const TAILWIND_FILE = "assets/tailwind.js";

/**
 * The press runtime every page carries, read as Play reads a press: before the page's own, a
 * link to a screen or `data-go` goes to that screen's page, a place on the page (`#cakes`)
 * scrolls there, back returns, `data-open` opens a screen over it and `data-close` closes it; a
 * form sends nothing. `SIZES` holds each screen's own size, which one opened over another takes.
 */
const PRESSES = `const screenOf = (way) => {
  const name = way.trim().replace(/^[.][/]/, "");
  if (SIZES[name]) return name;
  if (SIZES[name + ".html"]) return name + ".html";
  return null;
};
addEventListener("click", (event) => {
  const press = event.target instanceof Element ? event.target.closest("a[href], [data-go], [data-open], [data-close]") : null;
  if (!press) return;
  const href = press.localName === "a" ? press.getAttribute("href") : null;
  const go = press.getAttribute("data-go") ?? href;
  const open = press.getAttribute("data-open");
  const place = go !== null && go.trim().startsWith("#") ? decodeURIComponent(go.trim().slice(1)) : null;
  // A link out of the design is the browser's own.
  if (href !== null && !press.hasAttribute("data-go") && open === null && !press.hasAttribute("data-close") && place === null && screenOf(href) === null) return;
  event.preventDefault();
  if (press.hasAttribute("data-close")) { parent.postMessage("design-close", "*"); return; }
  if (place !== null) {
    const target = place === "" ? null : document.getElementById(place) || document.querySelector('[name="' + CSS.escape(place) + '"]');
    if (place === "") scrollTo({ top: 0, behavior: "smooth" });
    else if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (open) {
    const ground = document.createElement("div");
    ground.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:rgb(0 0 0 / 0.35)";
    const frame = document.createElement("iframe");
    // A page opened over another: it says so to the page in it, which then has no way of its own.
    frame.name = "design-over";
    frame.src = screenOf(open) || open;
    const size = SIZES[screenOf(open)] || [480, 480];
    frame.style.cssText = "border:0;border-radius:12px;background:#fff;width:min(90vw," + size[0] + "px);height:min(90vh," + (size[1] || 480) + "px);box-shadow:0 20px 60px rgb(0 0 0 / 0.3)";
    ground.append(frame);
    const close = () => ground.remove();
    ground.addEventListener("click", (outside) => { if (outside.target === ground) close(); });
    addEventListener("message", (message) => { if (message.data === "design-close") close(); });
    document.body.append(ground);
    return;
  }
  if (go === "back") history.back();
  else if (go) location.href = screenOf(go) || go;
}, true);
addEventListener("submit", (event) => event.preventDefault(), true);`;

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', "&quot;");

/** A picture or a font inside a page as data (as the export puts it in): its kind and its bytes. */
const PICTURE_DATA = /data:(image|font|application)\/([\w.+-]+);base64,([A-Za-z0-9+/=]+)/gu;
/** A font's kind of data as the extension its file takes; null for no font. */
const fontExtension = (kind: string, subtype: string): string | null => {
  if (kind === "font") return subtype.replace(/^x-font-/u, "").replace("sfnt", "ttf");
  const named = /^(?:x-)?font-(woff2?|ttf|otf|truetype|opentype)$/u.exec(subtype)?.[1];
  return named === undefined ? null : named.replace("truetype", "ttf").replace("opentype", "otf");
};

const bytesOf = (base64: string) => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at++) bytes[at] = binary.charCodeAt(at);
  return bytes;
};

const DESKTOP_PX = 1440;

/**
 * The index's sets: a page with what belongs to it, in the order of the pages given. A desktop
 * page's phone or tablet page stands right after it, and a page's versions after those, each with
 * its own phone's page; a page whose desktop one or first version is not among them leads a set of
 * its own.
 */
export function siteSets(files: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> {
  const present = new Set(files);
  const desktop = (file: string) => desktopOf(file, present) ?? file;
  const lead = (file: string) => {
    const base = versionOfFile(desktop(file))?.base;
    return base !== undefined && present.has(base) ? base : desktop(file);
  };
  const sets = new Map<string, string[]>();
  for (const file of files) sets.set(lead(file), [...(sets.get(lead(file)) ?? []), file]);
  const rank = (file: string) =>
    (versionOfFile(desktop(file))?.n ?? 1) * 2 + (desktop(file) === file ? 0 : 1);
  return [...sets.values()].map((set) => set.toSorted((a, b) => rank(a) - rank(b)));
}

/**
 * The widest a desktop page's sheet is drawn in the index of these pages, in px; its picture is
 * twice that. A design of one page or two stands large, since it is all there is to see; one of
 * many stands as on the canvas, four across a laptop.
 */
export const sheetMostPx = (files: ReadonlyArray<string>): number => {
  const sets = siteSets(files).length;
  return sets <= 2 ? 640 : sets <= 4 ? 480 : 360;
};

const SIGN = {
  phone:
    '<svg viewBox="0 0 24 24" aria-label="Phone page"><rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/></svg>',
  tablet:
    '<svg viewBox="0 0 24 24" aria-label="Tablet page"><rect width="16" height="20" x="4" y="2" rx="2"/><path d="M12 18h.01"/></svg>',
};

/** The index's own look: light and dark by the visitor's setting, down to a phone's width. */
const indexStyle = (most: number) => `
  :root { color-scheme: light dark; --ground: #fafaf9; --ink: #18181b; --quiet: #71717a; --line: rgb(0 0 0 / 0.1); --pad: 56px; --gap: 12px; --most: ${most / DESKTOP_PX}px; }
  @media (prefers-color-scheme: dark) { :root { --ground: #0c0c0d; --ink: #f4f4f5; --quiet: #a1a1aa; --line: rgb(255 255 255 / 0.14); } }
  /* Between a laptop and a phone two desktop pages stand side by side; on a phone one fills it. */
  @media (max-width: 960px) { :root { --pad: 32px; --most: calc((100vw - 2 * var(--pad) - 44px) / ${DESKTOP_PX * 2}); } }
  @media (max-width: 720px) { :root { --pad: 20px; --most: ${most / DESKTOP_PX}px; } }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 48px var(--pad) 96px; font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: var(--ground); color: var(--ink); -webkit-font-smoothing: antialiased; }
  header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px 24px; margin: 0 0 40px; }
  h1 { margin: 0; font-size: 28px; line-height: 1.2; font-weight: 600; letter-spacing: -0.01em; text-wrap: balance; }
  .play { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 18px 0 14px; border-radius: 999px; background: var(--ink); color: var(--ground); font-weight: 500; text-decoration: none; transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1); }
  .play::before { content: ""; border-style: solid; border-width: 6px 0 6px 10px; border-color: transparent transparent transparent currentColor; }
  .play:active { transform: scale(0.97); }
  .pages { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 44px; }
  .set { display: flex; max-width: 100%; align-items: flex-end; gap: var(--gap); --s: min(var(--most), (100vw - 2 * var(--pad) - var(--gaps)) / var(--gw)); }
  /* A name wider than its narrow sheet (a phone's page) takes the row's free room; at the window's
     edge it is cut, its whole words in its title. */
  .set a { display: flex; flex-direction: column; gap: 8px; min-width: calc(var(--w) * var(--s)); color: inherit; text-decoration: none; }
  .pic { position: relative; display: block; width: calc(var(--w) * var(--s)); aspect-ratio: var(--w) / var(--h); overflow: hidden; border-radius: 8px; background: rgb(128 128 128 / 0.12); box-shadow: 0 1px 2px rgb(0 0 0 / 0.06), 0 12px 28px -16px rgb(0 0 0 / 0.28); transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1); }
  .pic img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top left; }
  .pic::before { content: ""; position: absolute; inset: 0; z-index: 1; border-radius: inherit; box-shadow: inset 0 0 0 1px var(--line); }
  .pic[data-on]::after { content: ""; position: absolute; inset: auto 0 0; height: 10%; background: linear-gradient(to bottom, transparent, var(--on)); }
  .set a:hover .pic, .set a:focus-visible .pic { transform: translateY(-2px); }
  .name { display: flex; align-items: center; gap: 5px; min-width: 0; font-size: 13px; line-height: 18px; color: var(--quiet); }
  .name span { max-width: 26ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name svg { flex: none; width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  @media (prefers-reduced-motion: reduce) { .play, .pic { transition: none; } }
`;

/**
 * The way every page carries, at its foot: to the pages together, the page before it and the one
 * after, with its own name between. It has room of its own. It stands in a closed shadow root, so
 * a design's own script that walks every link or button never meets it and the page's styles do
 * not reach it; the page's foot is padded by its height; and where the page pins something to the
 * window's foot (a Reserve bar on a phone), it stands over that, never on it. Not in a page opened
 * over another (`data-open`), which has its own way back.
 */
const wayOf = (screens: ReadonlyArray<SiteScreen>, index: number): string => {
  const link = (to: SiteScreen | undefined, words: string, mark: string) =>
    to === undefined
      ? `<span aria-hidden="true">${mark}</span>`
      : `<a href="${escapeAttribute(to.file)}" aria-label="${escapeAttribute(`${words}: ${to.title}`)}">${mark}</a>`;
  return `<div id="design-way"><template shadowrootmode="closed"><style>:host{position:fixed;left:50%;bottom:var(--over,14px);z-index:2147483646;transform:translateX(-50%);transition:bottom 150ms cubic-bezier(0.23,1,0.32,1)}nav{display:flex;align-items:center;gap:2px;padding:4px;border-radius:999px;background:rgb(24 24 27 / 0.88);color:#fafafa;font:500 13px/1 ui-sans-serif,system-ui,sans-serif;box-shadow:0 6px 24px rgb(0 0 0 / 0.25);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}a,span{display:grid;place-items:center;min-width:32px;height:32px;padding:0 10px;border-radius:999px;color:inherit;text-decoration:none;white-space:nowrap}a:hover{background:rgb(255 255 255 / 0.14)}span[aria-hidden]{opacity:0.35}b{max-width:40vw;overflow:hidden;text-overflow:ellipsis;font-weight:500}@media (prefers-reduced-motion:reduce){:host{transition:none}}</style><nav aria-label="This design"><a href="index.html">All pages</a>${link(screens[index - 1], "The page before", "‹")}<span><b>${escapeText(screens[index]!.title)}</b></span>${link(screens[index + 1], "The next page", "›")}</nav></template></div><style id="design-way-room">html{padding-bottom:64px}</style><script>${WAY_STANDS}</script>`;
};

/**
 * Run in each page: in a frame named as one that holds it (a page opened over another, the canvas)
 * the way goes. Else it stands over whatever
 * the page pins to the window's foot under it, found where the way would stand, as the page loads,
 * is resized and is scrolled (a sticky foot comes and goes).
 */
const WAY_STANDS = `(() => {
  const way = document.getElementById("design-way");
  if (!way) return;
  // A frame that holds a page says so by its name; at a link every page stands in the service's
  // own frame, so the page never guesses from \`top\`.
  if (window.name === "design-over" || window.name === "design-canvas") { way.remove(); document.getElementById("design-way-room")?.remove(); return; }
  const stand = () => {
    let over = 14;
    for (const found of document.elementsFromPoint(innerWidth / 2, innerHeight - 6)) {
      if (found === way) continue;
      for (let at = found; at && at !== document.body && at !== document.documentElement; at = at.parentElement) {
        const pinned = getComputedStyle(at).position;
        if (pinned !== "fixed" && pinned !== "sticky") continue;
        const top = at.getBoundingClientRect().top;
        if (top > innerHeight / 2) over = Math.max(over, innerHeight - top + 10);
        break;
      }
    }
    way.style.setProperty("--over", over + "px");
  };
  addEventListener("load", stand);
  addEventListener("resize", stand);
  addEventListener("scroll", stand, { passive: true });
  setTimeout(stand, 400);
})();`;

/** Every file of the folder by its path in it. */
export function siteFiles(input: {
  readonly name: string;
  readonly screens: ReadonlyArray<SiteScreen>;
  /** Tailwind's browser build, which each page loads from `TAILWIND_FILE`. */
  readonly tailwind: Uint8Array;
}): ReadonlyMap<string, Uint8Array> {
  const encoder = new TextEncoder();
  const files = new Map<string, Uint8Array>();
  files.set(TAILWIND_FILE, input.tailwind);
  // Each picture once, under a name of its place: the same picture in every page is one file.
  const named = new Map<string, string>();
  // A picture or a font (a font sheet's faces, brought in) once each, as a file of its own.
  let fonts = 0;
  let pictures = 0;
  const local = (text: string) =>
    text.replace(PICTURE_DATA, (whole, kind: string, subtype: string, base64: string) => {
      const font = fontExtension(kind, subtype);
      if (kind !== "image" && font === null) return whole;
      let file = named.get(whole);
      if (file === undefined) {
        file =
          font !== null
            ? `assets/font-${String(++fonts)}.${font}`
            : `assets/picture-${String(++pictures)}.${subtype.replace("jpeg", "jpg").replace("svg+xml", "svg")}`;
        named.set(whole, file);
        files.set(file, bytesOf(base64));
      }
      return file;
    });
  const sizes = JSON.stringify(
    Object.fromEntries(
      input.screens.map((screen) => [
        screen.file,
        [screen.size?.width ?? 480, screen.size?.height ?? null],
      ]),
    ),
  );
  const previewOf = (screen: SiteScreen) =>
    screen.preview === null
      ? null
      : `previews/${screen.file.replace(/\.html$/u, "")}.${screen.preview.extension}`;
  input.screens.forEach((screen, index) => {
    // The page as Play runs it; the folder's press runtime and its way go in after its own scripts.
    const page = local(screen.page).replace(
      /<\/body>(?![\s\S]*<\/body>)/u,
      `<script>const SIZES = ${sizes.replaceAll("<", "\\u003c")};\n${PRESSES}</script>${wayOf(input.screens, index)}</body>`,
    );
    files.set(screen.file, encoder.encode(page));
    const preview = previewOf(screen);
    if (preview !== null && screen.preview !== null) files.set(preview, screen.preview.bytes);
  });
  const byFile = new Map(input.screens.map((screen) => [screen.file, screen]));
  const present = new Set(byFile.keys());
  const sheet = (file: string) => {
    const screen = byFile.get(file)!;
    const width = screen.size?.width ?? DESKTOP_PX;
    // Its own shape down to its device's fold, as a sheet stands everywhere.
    const height = Math.min(
      screen.size?.height ?? screen.preview?.height ?? deviceHeight(width),
      deviceHeight(width),
    );
    const preview = previewOf(screen);
    const of = desktopOf(file, present);
    const on = screen.preview?.ground ?? null;
    return `<a href="${escapeAttribute(file)}" style="--w:${width};--h:${height}"><span class="pic"${
      on === null ? "" : ` data-on style="--on:${escapeAttribute(on)}"`
    }>${
      preview === null ? "" : `<img src="${escapeAttribute(preview)}" alt="" loading="lazy">`
    }</span><span class="name">${
      of === null ? "" : /-tablet\.html?$/iu.test(file) ? SIGN.tablet : SIGN.phone
    }<span title="${escapeAttribute((of === null ? screen : byFile.get(of)!).title)}">${escapeText((of === null ? screen : byFile.get(of)!).title)}</span></span></a>`;
  };
  const sets = siteSets(input.screens.map((screen) => screen.file))
    .map((set) => {
      const widths = set.reduce(
        (sum, file) => sum + (byFile.get(file)!.size?.width ?? DESKTOP_PX),
        0,
      );
      return `    <div class="set" style="--gw:${widths};--gaps:${(set.length - 1) * 12}px">\n${set
        .map((file) => `      ${sheet(file)}`)
        .join("\n")}\n    </div>`;
    })
    .join("\n");
  const first = input.screens[0];
  files.set(
    "index.html",
    encoder.encode(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(input.name)}</title>
<style>${indexStyle(sheetMostPx(input.screens.map((screen) => screen.file)))}</style>
</head>
<body>
  <header>
    <h1>${escapeText(input.name)}</h1>
${first === undefined ? "" : `    <a class="play" href="${escapeAttribute(first.file)}">Play</a>\n`}  </header>
  <main class="pages">
${sets}
  </main>
</body>
</html>
`),
  );
  return files;
}

/** The folder as one zip file. */
export const zipSite = (files: ReadonlyMap<string, Uint8Array>): Uint8Array<ArrayBuffer> =>
  zipSync(Object.fromEntries(files), { level: 6 }) as Uint8Array<ArrayBuffer>;
