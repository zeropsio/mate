/**
 * A design handed on without the Mate: one folder (a zip) that works from disk, or at a public
 * link. Every screen is the page Play runs (`composeScreen`), the design's own scripts, shaders
 * and scripts by name in it, but for the press runtime: here a link or `data-go` goes to the
 * screen's page, moving as its press says (`MOVES_IN`), back returns, `data-open` opens a screen
 * over it, `data-close` closes it, and a form sends nothing, as in Play. Its pictures are files under `assets/`, Tailwind's browser build
 * one file beside them. `index.html` is the design whole, for somebody who was sent it: the design
 * tool's own canvas, looked at (the viewer the web client packs, `viewer/`, and this design as its
 * one data file, `design.js`: `HandedDesign`), every screen where it stands, where a press on a
 * screen and Play open its page. Every page carries a way to the page before it, the one after it
 * and back to the canvas, which then stands where it was left, so nobody needs the browser's
 * back.
 */
import { zipSync } from "fflate";

import { MANIFEST_FILE } from "../format.ts";
import type { Box } from "../model.ts";
import {
  HANDED_FILE,
  HANDED_VIEW,
  handedFiles,
  handedLibraryFiles,
  handedScript,
  VIEWER_SCRIPT,
  VIEWER_STYLE,
} from "./handedOn.ts";
import { MOTION_CSS, MOTION_ROOT, MOVE_ATTRIBUTE } from "./play.ts";

/** Carries the canvas's view from a page's address to the page it goes to (`?at=`). */
const VIEW_QUERY = "at";

/** Where the folder holds the viewer's two files. */
const VIEWER_FOLDER = "viewer/";

/**
 * What the index shows at once, while the viewer comes: the canvas's own ground, light and dark
 * by the visitor's setting; the design's name in its middle; and, as each comes, the picture of
 * every screen the opening view holds, where the canvas will show that screen
 * (`OPENING_SCRIPT`), a link to its page, so a visitor on a slow line need not wait for the canvas
 * to press one. It lies over the canvas, which draws under it and takes it away as it
 * stands. Its stylesheet stands after it in the page, so none of it waits for that.
 */
const OPENING_STYLE = `html, body, #design { height: 100%; margin: 0; } body { background: #f2f5f7; color: #5f6a72; } @media (prefers-color-scheme: dark) { body { background: #151b1a; color: #9faea9; } } #design-opening { position: fixed; inset: 0; z-index: 1; overflow: hidden; background: inherit; pointer-events: none; } #design-opening p { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; padding: 24px; font: 500 14px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center; } #design-opening div { position: absolute; left: 0; top: 0; transform-origin: 0 0; } #design-opening a { position: absolute; pointer-events: auto; background: #ffffff; } #design-opening img { display: block; width: 100%; height: 100%; }`;

/**
 * Stands the screens' pictures where the canvas will show the screens: the view the address holds
 * (back from a page), else the one the design opens on, by the rule the viewer asks too
 * (`HANDED_VIEW`). Only the pictures in the window are asked for; the first one in takes the
 * name away.
 */
const OPENING_SCRIPT = `(() => {
  const opening = document.getElementById("design-opening");
  const world = opening.lastElementChild;
  const screens = [...world.children].map((link) => ({
    x: link.offsetLeft,
    y: link.offsetTop,
    width: link.offsetWidth,
    height: link.offsetHeight,
  }));
  const place = () => {
    const size = { width: innerWidth, height: innerHeight };
    const view = designView.heard(decodeURIComponent(location.hash.slice(1)), size) || designView.opening(screens, size);
    if (!view) return;
    world.style.transform = "translate(" + view.x + "px, " + view.y + "px) scale(" + view.zoom + ")";
    // Only the pictures the window shows are asked for: the rest are the canvas's to ask.
    [...world.children].forEach((link, at) => {
      const picture = link.firstElementChild;
      const screen = screens[at];
      const left = view.x + screen.x * view.zoom;
      const top = view.y + screen.y * view.zoom;
      const seen = left < size.width && top < size.height && left + screen.width * view.zoom > 0 && top + screen.height * view.zoom > 0;
      if (seen && picture.dataset.src && !picture.src) picture.src = picture.dataset.src;
    });
  };
  addEventListener("resize", place);
  world.addEventListener("load", () => opening.firstElementChild.remove(), { capture: true, once: true });
  place();
})();`;

/**
 * Loads the design's data and the viewer, in that order, once the first picture is in or could not
 * come: together with it they share a slow line, and the visitor looks at an empty sheet for longer.
 * At most `VIEWER_WAITS_MS`.
 */
const VIEWER_WAITS_MS = 1500;
const LOADING_SCRIPT = `(() => {
  const files = ${JSON.stringify([HANDED_FILE, `${VIEWER_FOLDER}${VIEWER_SCRIPT}`])};
  let begun = false;
  const begin = () => {
    if (begun) return;
    begun = true;
    for (const file of files) {
      const script = document.createElement("script");
      script.async = false;
      script.src = file;
      document.body.append(script);
    }
  };
  const world = document.getElementById("design-opening").lastElementChild;
  const asked = [...world.querySelectorAll("img")].filter((picture) => picture.src !== "");
  if (asked.length === 0 || asked.some((picture) => picture.complete)) return begin();
  for (const told of ["load", "error"]) world.addEventListener(told, begin, { capture: true, once: true });
  setTimeout(begin, ${String(VIEWER_WAITS_MS)});
})();`;

export interface SiteScreen {
  readonly file: string;
  readonly title: string;
  /**
   * Its page as Play composes it, every design file inside as data, Tailwind named as
   * `TAILWIND_FILE`, no press runtime of its own: the folder puts its own in.
   */
  readonly page: string;
  /** Where it stands on the design's canvas, as tall as it shows there. */
  readonly place: Box;
  /** Its rules as Tailwind built them on the canvas (`builtRulesOf`); null where none were read. */
  readonly rules: string | null;
  /** Its picture, the page whole: what stands for it where its page is not alive; null: none. */
  readonly picture: {
    readonly bytes: Uint8Array;
    /** `webp`, `png`. */
    readonly extension: string;
    /** The colour the page stands on (`rgb(251 245 236)`): what stands there until it is in. */
    readonly ground?: string;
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
  // How the next page comes in goes with the step (\`designMoves\`); back, as this one came.
  const motion = press.getAttribute("data-motion");
  if (go === "back") {
    designMoves.leave(null, designMoves.came(), true);
    history.back();
  }
  // On to another screen the canvas's view goes along, for the way back.
  else if (go) {
    designMoves.leave(screenOf(go), motion, false);
    location.href = screenOf(go) ? screenOf(go) + location.search : go;
  }
}, true);
addEventListener("submit", (event) => event.preventDefault(), true);`;

/**
 * How a page goes to the next as the press says (`data-motion`), by the browser's own view
 * transitions between two pages of one site (`MOTION_CSS`, `@view-transition`), in the head so
 * it hears the page come in before it is drawn. The page left says how and from where; the next
 * reads it as it comes in, and marks it on its root while it moves. Smart names what both pages
 * hold under one name (`MOVES`, each page's moving elements), and nothing else. A page the
 * browser's own back, a reload or the way at its foot brings, a browser that has no such
 * transitions, less motion asked for, or a page whose classes are not yet built comes at once.
 */
const MOVES_IN = `const designMoves = (() => {
  const KEY = "design-move";
  const root = document.documentElement;
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const moving = () => document.querySelectorAll("[${MOVE_ATTRIBUTE}]");
  const name = (other) => {
    const shared = new Set(MOVES[other] || []);
    for (const element of moving()) {
      const name = element.getAttribute("${MOVE_ATTRIBUTE}");
      element.style.viewTransitionName = shared.has(name) && getComputedStyle(element).display !== "inline" ? name : "";
    }
  };
  const unname = () => { for (const element of moving()) element.style.viewTransitionName = ""; };
  const styled = () => [...document.querySelectorAll("style")].some((style) => style.type !== "text/tailwindcss" && /tailwindcss/.test(style.textContent));
  addEventListener("pagereveal", (event) => {
    unname();
    let said = null;
    try { said = JSON.parse(sessionStorage.getItem(KEY) || "null"); sessionStorage.removeItem(KEY); } catch {}
    if (said && !said.back) { try { history.replaceState({ ...history.state, designMotion: said.motion, designFrom: said.from }, ""); } catch {} }
    const transition = event.viewTransition;
    if (!transition) return;
    if (!said || !said.motion || said.motion === "none" || still() || !styled()) { transition.skipTransition(); return; }
    root.setAttribute("${MOTION_ROOT.motion}", said.motion);
    if (said.back) root.setAttribute("${MOTION_ROOT.back}", "");
    if (said.motion === "smart") name(said.from);
    transition.finished.finally(() => { root.removeAttribute("${MOTION_ROOT.motion}"); root.removeAttribute("${MOTION_ROOT.back}"); unname(); });
  });
  return {
    leave(to, motion, back) {
      try { sessionStorage.setItem(KEY, JSON.stringify({ motion, back, from: HERE })); } catch {}
      if (motion === "smart" && !still()) name(back ? history.state?.designFrom : to);
    },
    came: () => history.state?.designMotion || "none",
  };
})();`;

/** A page's moving elements by their names, as the page holds them. */
const movesOf = (page: string): ReadonlyArray<string> =>
  [...page.matchAll(new RegExp(` ${MOVE_ATTRIBUTE}="([^"]+)"`, "gu"))].map((found) => found[1]!);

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

/**
 * The way every page carries, at its foot: to the pages together, the page before it and the one
 * after, with its own name between. It has room of its own, and stands still while a page moves
 * to the next. It stands in a closed shadow root, so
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
  // One page has no page before or after it: its arrows would lead nowhere.
  const turns = screens.length > 1;
  return `<div id="design-way"><template shadowrootmode="closed"><style>:host{position:fixed;left:50%;bottom:var(--over,14px);z-index:2147483646;view-transition-name:design-way;width:max-content;max-width:calc(100vw - 24px);transform:translateX(-50%) translateY(var(--away,0px));transition:bottom 150ms cubic-bezier(0.23,1,0.32,1),transform 220ms cubic-bezier(0.23,1,0.32,1)}nav{display:flex;box-sizing:border-box;align-items:center;gap:2px;padding:4px;border-radius:999px;background:rgb(24 24 27 / 0.88);color:#fafafa;font:500 13px/1 ui-sans-serif,system-ui,sans-serif;box-shadow:0 6px 24px rgb(0 0 0 / 0.25);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}a,span{display:grid;flex:none;place-items:center;min-width:32px;height:32px;padding:0 10px;border-radius:999px;color:inherit;text-decoration:none;white-space:nowrap}a:hover{background:rgb(255 255 255 / 0.14)}span[aria-hidden]{opacity:0.35}span:has(b){flex:0 1 auto;min-width:0}b{max-width:min(40vw,320px);overflow:hidden;text-overflow:ellipsis;font-weight:500}@media (prefers-reduced-motion:reduce){:host{transition:none}}</style><nav aria-label="This design" onclick="${WAY_CARRIES}"><a href="index.html">All pages</a>${turns ? link(screens[index - 1], "The page before", "‹") : ""}<span><b>${escapeText(screens[index]!.title)}</b></span>${turns ? link(screens[index + 1], "The next page", "›") : ""}</nav></template></div><style id="design-way-room">html{padding-bottom:64px}</style><script>${WAY_STANDS}</script>`;
};

/**
 * On the way's own presses: the view of the canvas this page was opened from (`?${VIEW_QUERY}=`)
 * goes on to the page before and after, and back to the canvas as its address (`#`), so the
 * canvas stands where it was left. Inside the way's closed root, where only its own handler
 * reaches its links; the press itself stays the link's.
 */
const WAY_CARRIES = `const way=event.target.closest('a'),at=new URLSearchParams(location.search).get('${VIEW_QUERY}');if(way&&at&&/^[-\\d.,]+$/.test(at)&&!way.search&&!way.hash)way.href=way.getAttribute('href')==='index.html'?'index.html#'+at:way.getAttribute('href')+'?${VIEW_QUERY}='+at`;

/**
 * Run in each page: in a frame named as one that holds it (a page opened over another) the way
 * goes. Else it stands over whatever
 * the page pins to the window's foot under it, found where the way would stand, as the page loads,
 * is resized and is scrolled (a sticky foot comes and goes).
 */
const WAY_STANDS = `(() => {
  const way = document.getElementById("design-way");
  if (!way) return;
  // A frame that holds a page says so by its name; at a link every page stands in the service's
  // own frame, so the page never guesses from \`top\`.
  if (window.name === "design-over") { way.remove(); document.getElementById("design-way-room")?.remove(); return; }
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
  // It steps aside while the page is read downwards and comes back as it is scrolled up, or at
  // the page's end, where the page has room for it.
  let last = 0;
  const aside = () => {
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 8;
    const down = scrollY > last + 4 && scrollY > 80;
    const up = scrollY < last - 4;
    if (end || up) way.style.setProperty("--away", "0px");
    else if (down) way.style.setProperty("--away", "calc(100% + 32px)");
    last = scrollY;
  };
  addEventListener("load", stand);
  addEventListener("resize", stand);
  addEventListener("scroll", () => { stand(); aside(); }, { passive: true });
  // Escape goes back to the pages together, where the canvas was left.
  addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const at = new URLSearchParams(location.search).get("${VIEW_QUERY}");
    location.href = at && /^[-\\d.,]+$/.test(at) ? "index.html#" + at : "index.html";
  });
  setTimeout(stand, 400);
})();`;

/** Every file of the folder by its path in it. */
export function siteFiles(input: {
  readonly name: string;
  readonly screens: ReadonlyArray<SiteScreen>;
  /** Tailwind's browser build, which each page loads from `TAILWIND_FILE`. */
  readonly tailwind: Uint8Array;
  /** The design viewer as the web client packs it: the canvas `index.html` opens. */
  readonly viewer: { readonly script: Uint8Array; readonly style: Uint8Array };
  /**
   * The design's own files by name, as they stand, and the pictures and fonts its screens name,
   * each as data; of its library the same. What of them goes with it is `handedFiles`' to say.
   */
  readonly design: {
    readonly files: ReadonlyMap<string, string>;
    readonly assets: ReadonlyMap<string, string>;
    readonly library: {
      readonly name: string;
      readonly files: ReadonlyMap<string, string>;
      readonly assets: ReadonlyMap<string, string>;
    } | null;
  };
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
  const pictureOf = (screen: SiteScreen) =>
    screen.picture === null
      ? null
      : `previews/${screen.file.replace(/\.html$/u, "")}.${screen.picture.extension}`;
  const moves = JSON.stringify(
    Object.fromEntries(input.screens.map((screen) => [screen.file, movesOf(screen.page)])),
  ).replaceAll("<", "\\u003c");
  input.screens.forEach((screen, index) => {
    const picture = pictureOf(screen);
    if (picture !== null && screen.picture !== null) files.set(picture, screen.picture.bytes);
    // The page as Play runs it; how it moves to the next in its head, the folder's press runtime
    // and its way after its own scripts.
    const page = local(screen.page)
      .replace(
        /<\/head>/u,
        `<style>@view-transition{navigation:auto}\n${MOTION_CSS}</style><script>const HERE = ${JSON.stringify(screen.file).replaceAll("<", "\\u003c")};\nconst MOVES = ${moves};\n${MOVES_IN}</script></head>`,
      )
      .replace(
        /<\/body>(?![\s\S]*<\/body>)/u,
        `<script>const SIZES = ${sizes.replaceAll("<", "\\u003c")};\n${PRESSES}</script>${wayOf(input.screens, index)}</body>`,
      );
    files.set(screen.file, encoder.encode(page));
  });
  // The design as the viewer's canvas reads it: its files by the allow-list, `design.json` written
  // anew with nothing but its name and where each screen stands, its pictures and fonts as the
  // folder's own files (the same ones its pages load).
  const shown = input.screens.map((screen) => screen.file);
  const round = (box: Box) => ({ x: Math.round(box.x), y: Math.round(box.y) });
  const manifest = `${JSON.stringify({
    name: input.name,
    places: Object.fromEntries(input.screens.map((screen) => [screen.file, round(screen.place)])),
  })}\n`;
  files.set(
    HANDED_FILE,
    encoder.encode(
      local(
        handedScript({
          name: input.name,
          files: {
            ...handedFiles(input.design.files, shown),
            [MANIFEST_FILE]: manifest,
          },
          assets: Object.fromEntries(input.design.assets),
          library: input.design.library && {
            name: input.design.library.name,
            files: handedLibraryFiles(input.design.library.files),
            assets: Object.fromEntries(input.design.library.assets),
          },
          rules: Object.fromEntries(
            input.screens.flatMap((screen) =>
              screen.rules === null ? [] : [[screen.file, screen.rules]],
            ),
          ),
          pictures: Object.fromEntries(
            input.screens.flatMap((screen) => {
              const picture = pictureOf(screen);
              return picture === null ? [] : [[screen.file, picture]];
            }),
          ),
          heights: Object.fromEntries(
            input.screens.map((screen) => [screen.file, Math.round(screen.place.height)]),
          ),
          pages: Object.fromEntries(shown.map((file) => [file, file])),
          tailwind: TAILWIND_FILE,
        }),
      ),
    ),
  );
  files.set(`${VIEWER_FOLDER}${VIEWER_SCRIPT}`, input.viewer.script);
  files.set(`${VIEWER_FOLDER}${VIEWER_STYLE}`, input.viewer.style);
  files.set(
    "index.html",
    encoder.encode(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeText(input.name)}</title>
<style>${OPENING_STYLE}</style>
</head>
<body>
  <div id="design-opening"><p>${escapeText(input.name)}</p><div>${input.screens
    .map((screen) => {
      const picture = pictureOf(screen);
      const { x, y } = round(screen.place);
      return `<a href="${escapeAttribute(encodeURI(screen.file))}" aria-label="${escapeAttribute(screen.title)}" style="left:${String(x)}px;top:${String(y)}px;width:${String(Math.round(screen.place.width))}px;height:${String(Math.round(screen.place.height))}px${screen.picture?.ground === undefined ? "" : `;background:${escapeAttribute(screen.picture.ground)}`}"><img${picture === null ? "" : ` data-src="${escapeAttribute(picture)}"`} alt=""></a>`;
    })
    .join("")}</div></div>
  <script>${HANDED_VIEW}\n${OPENING_SCRIPT}</script>
  <div id="design"></div>
  <link rel="stylesheet" href="${VIEWER_FOLDER}${VIEWER_STYLE}">
  <script>${LOADING_SCRIPT}</script>
</body>
</html>
`),
  );
  return files;
}

/** The folder as one zip file. */
export const zipSite = (files: ReadonlyMap<string, Uint8Array>): Uint8Array<ArrayBuffer> =>
  zipSync(Object.fromEntries(files), { level: 6 }) as Uint8Array<ArrayBuffer>;
