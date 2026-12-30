/**
 * A design handed on without the Mate: one folder (a zip) that works from disk, or at a public
 * link. Every screen is the page Play runs (`composeScreen`), the design's own scripts, shaders
 * and scripts by name in it, but for the press runtime: here a link or `data-go` goes to the
 * screen's page, moving as its press says (`MOVES_IN`), back returns, `data-open` opens a screen
 * over it, `data-close` closes it, and a form sends nothing, as in Play. Its pictures are files under `assets/`, Tailwind's browser build
 * one file beside them. `index.html` is the design whole, for somebody who was sent it: the design
 * tool's own canvas, looked at (the viewer the web client packs, `viewer/`, and this design as its
 * one data file, `design.js`: `HandedDesign`), every screen where it stands, where a press on a
 * screen and Play open its page, as an address naming a page to play does at once (`PLAY_QUERY`).
 * Every page carries a way to the page before it, the one after it and back to the canvas, which
 * then stands where it was left, so nobody needs the browser's back.
 */
import { zipSync } from "fflate";

import {
  desktopOf,
  deviceOfPage,
  MANIFEST_FILE,
  type DesignPages,
  type PageDevice,
} from "../format.ts";
import type { Box } from "../model.ts";
import {
  HANDED_FILE,
  HANDED_VIEW,
  handedFiles,
  handedLibraryFiles,
  handedScript,
  PLAY_QUERY,
  VIEWER_SCRIPT,
  VIEWER_STYLE,
} from "./handedOn.ts";
import { keepsMemory, MEMORY_NAME, readMemoryName } from "./conditions.ts";
import { CONDITIONS_RUNTIME, PRESS_SELECTOR } from "./conditionsRuntime.ts";
import { WHOLE_PAGE_RUNTIME } from "./wholePage.ts";
import {
  besidePress,
  MOTION_CSS,
  MOTION_EASE,
  MOTION_MS,
  MOTION_ROOT,
  MOVE_ATTRIBUTE,
  pageOf,
} from "./play.ts";

/** Carries the canvas's view from a page's address to the page it goes to (`?at=`). */
const VIEW_QUERY = "at";

/** A window narrower than this is a phone's: its ways go to the pages drawn for a phone. */
const PHONE_WINDOW = 600;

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
const OPENING_STYLE = `html, body, #design { height: 100%; margin: 0; } body { background: #f2f5f7; color: #5f6a72; } @media (prefers-color-scheme: dark) { body { background: #151b1a; color: #9faea9; } } #design-opening { position: fixed; inset: 0; z-index: 1; overflow: hidden; background: inherit; pointer-events: none; } #design-opening p { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; padding: 24px; font: 500 14px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center; } #design-opening div { position: absolute; left: 0; top: 0; transform-origin: 0 0; } #design-opening a { position: absolute; pointer-events: auto; background: #ffffff; } #design-opening img { display: block; width: 100%; height: 100%; } .design-plays body { visibility: hidden; }`;

/**
 * Opens the page the address names playing (`?play=`, `PLAY_QUERY`), first of all in the index:
 * its own file in the folder, which is Play there, in the window's place, so the browser's back
 * leaves the design as it came. Until the page paints, the window stands on that page's ground,
 * the index's canvas neither drawn nor asked for (`designPlays`); a page of no known ground on the
 * browser's own, light or dark. Any other address opens the canvas. `plays`: each page the folder holds, by its
 * name in the design, as its file and its ground.
 */
const playingScript = (
  plays: Readonly<Record<string, { readonly file: string; readonly ground?: string }>>,
) => `(() => {
  const plays = ${JSON.stringify(plays).replaceAll("<", "\\u003c")};
  const asked = new URLSearchParams(location.search).get(${JSON.stringify(PLAY_QUERY)});
  if (asked === null || !Object.hasOwn(plays, asked)) return;
  window.designPlays = true;
  const root = document.documentElement;
  root.classList.add("design-plays");
  root.style.colorScheme = "light dark";
  root.style.background = plays[asked].ground || "Canvas";
  // Once the ground has been painted: the browser holds that frame until the page paints its own.
  requestAnimationFrame(() => setTimeout(() => location.replace(plays[asked].file)));
})();`;

/**
 * Stands the screens' pictures where the canvas will show the screens: the view the address holds
 * (back from a page), else the one the design opens on, by the rule the viewer asks too
 * (`HANDED_VIEW`). Only the pictures in the window are asked for; the first one in takes the
 * name away.
 */
const OPENING_SCRIPT = `(() => {
  if (window.designPlays) return;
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
  if (window.designPlays) return;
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
 * The press runtime every page carries, read as Play reads a press and deciding its conditions
 * by the same code (`CONDITIONS_RUNTIME`): before the page's own, a link to a screen or
 * `data-go` goes to that screen's page, a place on the page (`#cakes`) scrolls there, back
 * returns, `data-open` opens a screen over it and `data-close` closes it; a form sends nothing,
 * and Enter in a field presses its way. What starts a press but a click (`starts.ts`) presses it
 * through the same runtime, and a screen opened on hover closes as the pointer leaves its press. `SIZES` holds each screen's own size, which one opened
 * over another takes.
 *
 * What a page remembers stands in its own step of the history, and goes to the next page in the
 * window's name, marked as this design's (`MEMORY_NAME`, `MARK`), for the step alone and only
 * along the design's own ways (`keepsMemory`): whatever else the window goes to (a typed address,
 * the browser's back out of the design, the canvas's index) finds nothing in it, and a way to
 * another site opens in a tab of its own, never in this window.
 */
const PRESSES = `const fileOf = (screen) => FILES[screen] || screen;
const screenOf = (way) => {
  const screen = pageOf(way, (page) => Object.hasOwn(SIZES, page));
  // On the device being played: from a phone's page, or on a phone's window, a page that has one
  // for the phone goes to that one.
  return screen && (ON_DEVICE.always || innerWidth < ${String(PHONE_WINDOW)}) ? ON_DEVICE.pages[screen] || screen : screen;
};
const pageOf = ${pageOf.toString()};
const designMemory = (() => {
  const keeps = ${keepsMemory.toString()};
  // Handed on by the page before, in the window's name for the step alone: read, then taken
  // away, so the name never holds it while the page stands. A name without this design's mark is
  // somebody else's, never read and never written over.
  const handed = (${readMemoryName.toString()})(window.name, MARK);
  const over = handed !== null ? handed.over : window.name === "${MEMORY_NAME.over}";
  if (handed !== null) window.name = over ? "${MEMORY_NAME.over}" : "";
  const mine = window.name === "" || window.name === "${MEMORY_NAME.over}";
  const named = (memory, asOver) => (asOver ? "${MEMORY_NAME.over}" : "${MEMORY_NAME.page}") + ":" + MARK + ":" + JSON.stringify(memory);
  // While it stands, the page keeps it in its own step of the history: a reload, and the browser's
  // own back and forward to this step, find it again; no other page reads it there.
  const stood = () => { const state = history.state && history.state.designMemory; return state && typeof state === "object" ? state : {}; };
  let memory = { ...stood(), ...(handed === null ? {} : handed.memory) };
  const store = (extra) => { try { history.replaceState({ ...history.state, designMemory: memory, ...extra }, ""); } catch {} };
  // A page that came by a way of the design: back from it stays in the design.
  store(handed !== null && !over ? { designOwn: true } : {});
  designConditions.arrive(memory);
  // Back to a page the browser kept whole: what the press back handed on comes in.
  addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    const back = (${readMemoryName.toString()})(window.name, MARK);
    if (back === null) return;
    window.name = "";
    memory = { ...memory, ...back.memory };
    store({});
    designConditions.hear(memory);
  });
  return {
    named,
    keep(now) {
      memory = now;
      store({});
      if (over) parent.postMessage({ designMemory: now }, "*");
    },
    /** On by a way of the design to one of its own pages: what is remembered goes along. */
    leave(way) {
      // The way at the page's foot names a page by its file.
      const leads = (each) => pageOf(each, (page) => Object.hasOwn(SIZES, page) || Object.values(FILES).includes(page)) !== null;
      if (mine && keeps(way, leads, Boolean(history.state && history.state.designOwn)))
        window.name = named(memory, false);
    },
    get: () => memory,
  };
})();
addEventListener("message", (message) => {
  if (message.data && typeof message.data === "object" && message.data.designMemory) {
    designConditions.hear(message.data.designMemory);
    designMemory.keep({ ...designMemory.get(), ...message.data.designMemory });
  }
});
addEventListener("change", () => designMemory.keep(designConditions.remember(null)));
// Escape in a page opened over another closes it, as Escape beside it does.
addEventListener("keydown", (key) => { if (key.key === "Escape" && window.name === "${MEMORY_NAME.over}") { key.preventDefault(); parent.postMessage("design-close", "*"); } });
addEventListener("click", (event) => {
  const element = event.target instanceof Element ? event.target : null;
  const press = element ? element.closest(${JSON.stringify(PRESS_SELECTOR)}) : null;
  if (!press) {
    // A named button that leads nowhere is remembered as pressed (Add to cart).
    const named = element ? element.closest("button[name], input[type=submit][name], input[type=button][name]") : null;
    if (named) designMemory.keep(designConditions.remember(named));
    return;
  }
  const attributes = {};
  for (const attribute of press.attributes) attributes[attribute.name] = attribute.value;
  const href = press.localName === "a" ? press.getAttribute("href") : null;
  // A link out of the design opens in a tab of its own, which never sees this window.
  if (href !== null && !press.hasAttribute("data-go") && !press.hasAttribute("data-open") && !press.hasAttribute("data-close") && !href.trim().startsWith("#") && screenOf(href) === null) {
    press.target = "_blank";
    press.rel = "noopener noreferrer";
    return;
  }
  event.preventDefault();
  const decided = designConditions.press(press, attributes);
  designMemory.keep(decided.memory);
  const taken = decided.taken;
  if (taken === null) return;
  const way = taken["data-go"] ?? (press.localName === "a" ? taken.href ?? null : null);
  const open = taken["data-open"];
  const place = way != null && way.trim().startsWith("#") ? decodeURIComponent(way.trim().slice(1)) : null;
  if ("data-close" in taken) { parent.postMessage("design-close", "*"); return; }
  if (place !== null) {
    const target = place === "" ? null : document.getElementById(place) || document.querySelector('[name="' + CSS.escape(place) + '"]');
    if (place === "") scrollTo({ top: 0, behavior: "smooth" });
    else if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (open) {
    // Where it stands (\`data-place\`): in the middle, a sheet at a side, the top or the bottom,
    // or by its press, undimmed; it comes in from there, at once where less motion is asked for.
    const said = (taken["data-place"] || "").trim().toLowerCase();
    const place = ["left", "right", "top", "bottom", "by"].includes(said) ? said : "center";
    const size = SIZES[screenOf(open)] || [480, 480];
    // The window as the page counts it: a wide page shown whole on a phone counts its own width.
    const innerWidth = window.innerWidth / designWhole.zoom;
    const innerHeight = window.innerHeight / designWhole.zoom;
    // A sheet leaves room beside it to press, as one in the middle does.
    const width = Math.min(size[0], innerWidth * 0.9);
    const height = Math.min(size[1] || 480, innerHeight * 0.9);
    const ground = document.createElement("div");
    ground.style.cssText = "position:fixed;inset:0;z-index:2147483647" + (place === "by" ? "" : ";background:rgb(0 0 0 / 0.35)");
    const frame = document.createElement("iframe");
    // A page opened over another: it says so to the page in it, which then has no way of its own,
    // and hands it what is remembered.
    frame.name = designMemory.named(designMemory.get(), true);
    frame.src = screenOf(open) ? fileOf(screenOf(open)) : open;
    const box = (() => {
      if (place === "left") return [0, 0, width, innerHeight];
      if (place === "right") return [innerWidth - width, 0, width, innerHeight];
      if (place === "top") return [0, 0, innerWidth, height];
      if (place === "bottom") return [0, innerHeight - height, innerWidth, height];
      if (place === "by") {
        const at = (${besidePress.toString()})(press.getBoundingClientRect(), { width, height }, { width: innerWidth, height: innerHeight });
        return [at.x, at.y, width, height];
      }
      return [(innerWidth - width) / 2, (innerHeight - height) / 2, width, height];
    })();
    const sheet = place !== "center" && place !== "by";
    // Opened on hover, it stands while the pointer stays and lets it through to the page beneath.
    const hover = designStarts.over(designStarts.played(taken));
    if (hover === "passes") ground.style.pointerEvents = "none";
    frame.style.cssText = "position:absolute;border:0;background:#fff;box-shadow:0 20px 60px rgb(0 0 0 / 0.3);left:" + box[0] + "px;top:" + box[1] + "px;width:" + box[2] + "px;height:" + box[3] + "px;border-radius:" + (sheet ? "0" : "12px") + (hover === "passes" ? ";pointer-events:none" : "");
    ground.append(frame);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const from = { left: "translateX(-100%)", right: "translateX(100%)", top: "translateY(-100%)", bottom: "translateY(100%)" }[place];
      const timing = { duration: ${String(MOTION_MS)}, easing: "${MOTION_EASE}" };
      frame.animate(from ? [{ transform: from }, { transform: "none" }] : [{ opacity: 0 }, { opacity: 1 }], timing);
      ground.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    }
    const close = () => { ground.remove(); removeEventListener("keydown", escape, true); removeEventListener("design-unhover", close); };
    // Escape closes it, and a press beside it unless its press keeps it.
    const escape = (key) => { if (key.key === "Escape") { key.preventDefault(); close(); } };
    addEventListener("keydown", escape, true);
    if (hover === "passes") addEventListener("design-unhover", close);
    if (!("data-keep" in taken) || hover === "stays") ground.addEventListener("click", (outside) => { if (outside.target === ground) close(); });
    addEventListener("message", (message) => { if (message.data === "design-close") close(); });
    document.body.append(ground);
    return;
  }
  // How the next page comes in goes with the step (\`designMoves\`); back, as this one came.
  const motion = taken["data-motion"] ?? null;
  if (way === "back") {
    designMemory.leave("back");
    designMoves.leave(null, designMoves.came(), true);
    history.back();
  }
  // On to another screen the canvas's view goes along, for the way back; anywhere else opens in
  // a tab of its own.
  else if (way && screenOf(way)) {
    designMemory.leave(way);
    designMoves.leave(screenOf(way), motion, false);
    location.href = fileOf(screenOf(way)) + location.search;
  } else if (way) window.open(way, "_blank", "noopener,noreferrer");
}, true);
// A form sends nothing. Enter in a field of a form whose way is no submit button presses its way.
addEventListener("submit", (event) => {
  event.preventDefault();
  if (event.submitter) return;
  const way = event.target instanceof HTMLFormElement ? event.target.querySelector(${JSON.stringify(PRESS_SELECTOR)}) : null;
  if (way instanceof HTMLElement) way.click();
}, true);
// The page is shown as it loads, and again as the browser brings it back whole; left, no delay
// of it presses any more.
designStarts.begin();
addEventListener("pageshow", (event) => { if (event.persisted) designStarts.begin(); });
addEventListener("pagehide", () => designStarts.end());`;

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
    // Skipped, its promises refuse: heard here, so the page reports no fault of its own.
    if (!said || !said.motion || said.motion === "none" || still() || !styled()) { transition.ready.catch(() => {}); transition.finished.catch(() => {}); transition.skipTransition(); return; }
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

/** A short mark of a text (FNV-1a), the same for the same text. */
const markOf = (text: string) => {
  let hash = 2166136261;
  for (const char of text) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(36);
};

/**
 * What makes a page of the design play where it lies beside its others as files (the folder's
 * pages, HTML of several pages): how it moves to the next, in its head, and the press runtime
 * with its conditions, at its body's end. `pages`: every page that comes along, by the file it is
 * and its own size; `here`: this page's file; `name`: the design's, which marks what its pages
 * remember as its own.
 */
export function pressScripts(input: {
  readonly name: string;
  readonly here: string;
  /** The colour this page stands on, as its picture shows it: what a page shown whole leaves. */
  readonly ground?: string | undefined;
  readonly pages: ReadonlyArray<{
    readonly file: string;
    readonly width: number;
    readonly height: number | null;
    /** The page itself, which says what of it moves to the next by name. */
    readonly page: string;
    /** Its own name and the width it is drawn at, where known: "Home, phone" at 390 is Home's. */
    readonly name?: string;
    readonly drawn?: number;
    /** The file it is beside the others, where that is not its own (`folderFiles`). */
    readonly at?: string;
  }>;
}): { readonly head: string; readonly body: string } {
  const safe = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");
  const sizes = Object.fromEntries(
    input.pages.map((each) => [each.file, [each.width, each.height]]),
  );
  const moves = Object.fromEntries(input.pages.map((each) => [each.file, movesOf(each.page)]));
  const files = Object.fromEntries(
    input.pages.flatMap((each) => (each.at === undefined ? [] : [[each.file, each.at]])),
  );
  const mark = markOf(`${input.name}\n${input.pages.map((each) => each.file).join("\n")}`);
  // A phone's page leads to phone pages on any window; a desktop page on a phone's window.
  const all = sitePages(
    input.pages.map((each) => ({
      file: each.file,
      width: each.drawn ?? each.width,
      name: each.name,
    })),
  );
  const device = deviceOfPage(input.here, all);
  const onDevice = {
    always: device !== "desktop",
    pages: devicePagesOf(input.pages, all)[device === "desktop" ? "phone" : device],
  };
  // A desktop page that has a phone page is that one on a phone's window, however it is reached.
  const phonePage = device === "desktop" ? onDevice.pages[input.here] : undefined;
  const toPhone =
    phonePage === undefined
      ? ""
      : `if (innerWidth < ${String(PHONE_WINDOW)}) location.replace(${safe(files[phonePage] ?? phonePage)} + location.hash);\n`;
  return {
    head: `<style>@view-transition{navigation:auto}\n${MOTION_CSS}</style><script>${toPhone}const HERE = ${safe(input.here)};\nconst MOVES = ${safe(moves)};\n${input.ground === undefined ? "" : `const DESIGN_GROUND = ${safe(input.ground)};\n`}${MOVES_IN}\n${WHOLE_PAGE_RUNTIME}</script>`,
    body: `<script>const SIZES = ${safe(sizes)};\nconst FILES = ${safe(files)};\nconst ON_DEVICE = ${safe(onDevice)};\nconst MARK = ${JSON.stringify(mark)};\n${CONDITIONS_RUNTIME.replaceAll("</", "<\\/")}\n${PRESSES}</script>`,
  };
}

/** A page's moving elements by their names, as the page holds them. */
const movesOf = (page: string): ReadonlyArray<string> =>
  [...page.matchAll(new RegExp(` ${MOVE_ATTRIBUTE}="([^"]+)"`, "gu"))].map((found) => found[1]!);

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', "&quot;");

/** A picture or a font inside a page as data (as the export puts it in): its kind and its bytes. */
const PICTURE_DATA = /data:(image|font|application|video)\/([\w.+-]+);base64,([A-Za-z0-9+/=]+)/gu;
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

type SiteDevice = PageDevice;

/** The pages a folder or a link holds as `desktopOf` reads them: by file, own name and width. */
const sitePages = (
  list: ReadonlyArray<{
    readonly file: string;
    readonly width: number;
    readonly name?: string | undefined;
  }>,
): DesignPages => {
  const selves = new Map(
    list.map((each) => [each.file, { name: each.name ?? "", width: each.width }] as const),
  );
  return {
    has: (file) => selves.has(file),
    keys: () => selves.keys(),
    self: (file) => selves.get(file) ?? null,
  };
};
const pagesOfScreens = (screens: ReadonlyArray<SiteScreen>) =>
  sitePages(
    screens.map((screen) => ({ file: screen.file, width: screen.place.width, name: screen.title })),
  );

/**
 * The pages a visitor goes through on a device, in the design's order: each page's own page for
 * that device where it has one, else the page itself. A phone goes phone page to phone page and
 * through a page drawn for no phone, never through the desktop page of one that has its own.
 */
function pagesOn(
  screens: ReadonlyArray<SiteScreen>,
  device: SiteDevice,
): ReadonlyArray<SiteScreen> {
  const all = pagesOfScreens(screens);
  return screens.flatMap((screen) => {
    if (desktopOf(screen.file, all) !== null) return [];
    const own =
      device === "desktop"
        ? undefined
        : screens.find(
            (each) =>
              desktopOf(each.file, all) === screen.file && deviceOfPage(each.file, all) === device,
          );
    // Said by the page's own name: on the phone it is the page, not its phone's copy.
    return [own === undefined ? screen : { ...own, title: screen.title }];
  });
}

/** Each desktop page's own page for a device, where it has one: `home.html` → `home-phone.html`. */
function devicePagesOf(
  screens: ReadonlyArray<{ readonly file: string }>,
  all: DesignPages,
): Record<SiteDevice, Record<string, string>> {
  const pages: Record<SiteDevice, Record<string, string>> = { desktop: {}, phone: {}, tablet: {} };
  for (const screen of screens) {
    const desktop = desktopOf(screen.file, all);
    if (desktop === null) continue;
    pages[deviceOfPage(screen.file, all)][desktop] ??= screen.file;
  }
  return pages;
}

/**
 * The way every page carries, at its foot: to the pages together, the page before it and the one
 * after, with its own name between, among the pages of its device (`pagesOn`): a phone's page among
 * the phone's, a desktop page on a phone's window among the phone's too. It has room of its own,
 * and stands still while a page moves to the next. It stands in a closed shadow root, so a design's
 * own script that walks every link or button never meets it and the page's styles do not reach it;
 * the page's foot is padded by its height; where the page pins something to the window's foot (a
 * Reserve bar on a phone) it stands over that, and where a press of the page lies under it, it steps
 * aside (`WAY_STANDS`). Not in a page opened over another (`data-open`), which has its own way back.
 */
const wayOf = (
  screens: ReadonlyArray<SiteScreen>,
  file: string,
  fileOf: (screen: string) => string,
): string => {
  const all = pagesOfScreens(screens);
  const desktop = desktopOf(file, all) ?? file;
  const device = deviceOfPage(file, all);
  const link = (to: SiteScreen | undefined, words: string, mark: string) =>
    to === undefined
      ? `<span aria-hidden="true">${mark}</span>`
      : `<a href="${escapeAttribute(fileOf(to.file))}" aria-label="${escapeAttribute(`${words}: ${to.title}`)}">${mark}</a>`;
  const nav = (on: SiteDevice, shown: string) => {
    const pages = pagesOn(screens, on);
    const index = pages.findIndex(
      (page) => page.file === file || (desktopOf(page.file, all) ?? page.file) === desktop,
    );
    const here = pages[index] ?? screens.find((screen) => screen.file === file)!;
    // One page has no page before or after it: its arrows would lead nowhere.
    const turns = pages.length > 1;
    return `<nav${shown === "" ? "" : ` class="${shown}"`} aria-label="This design"><a href="index.html">All pages</a>${turns ? link(pages[index - 1], "The page before", "‹") : ""}<span><b>${escapeText(here.title)}</b></span>${turns ? link(pages[index + 1], "The next page", "›") : ""}</nav>`;
  };
  // A desktop page has two: its own among the desktop's, and on a phone's window the phone's.
  const wide = nav(device, "wide");
  const narrow = nav(device === "desktop" ? "phone" : device, "narrow");
  const navs =
    narrow === wide.replace(' class="wide"', ' class="narrow"') ? nav(device, "") : wide + narrow;
  return `<div id="design-way"><template shadowrootmode="closed"><style>:host{position:fixed;left:50%;bottom:var(--over,14px);z-index:2147483646;view-transition-name:design-way;width:max-content;max-width:calc(100vw - 24px);transform:translateX(-50%) translateY(var(--away,0px));transition:bottom 150ms cubic-bezier(0.23,1,0.32,1),transform 220ms cubic-bezier(0.23,1,0.32,1)}nav{display:flex;box-sizing:border-box;align-items:center;gap:2px;padding:4px;border-radius:999px;background:rgb(24 24 27 / 0.88);color:#fafafa;font:500 13px/1 ui-sans-serif,system-ui,sans-serif;box-shadow:0 6px 24px rgb(0 0 0 / 0.25);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}a,span{display:grid;flex:none;place-items:center;min-width:32px;height:32px;padding:0 10px;border-radius:999px;color:inherit;text-decoration:none;white-space:nowrap}a:hover{background:rgb(255 255 255 / 0.14)}span[aria-hidden]{opacity:0.35}span:has(b){flex:0 1 auto;min-width:0}b{max-width:min(40vw,320px);overflow:hidden;text-overflow:ellipsis;font-weight:500;line-height:1.3}.narrow{display:none}@media (max-width:${String(PHONE_WINDOW - 1)}px){.wide{display:none}.narrow{display:flex}}@media (prefers-reduced-motion:reduce){:host{transition:none}}</style><div onclick="${WAY_CARRIES}">${navs}</div></template></div><style id="design-way-room">html{padding-bottom:64px}</style><script>${WAY_STANDS}</script>`;
};

/**
 * On the way's own presses: the view of the canvas this page was opened from (`?${VIEW_QUERY}=`)
 * goes on to the page before and after, and back to the canvas as its address (`#`), so the
 * canvas stands where it was left. Inside the way's closed root, where only its own handler
 * reaches its links; the press itself stays the link's.
 */
const WAY_CARRIES = `const way=event.target.closest('a'),at=new URLSearchParams(location.search).get('${VIEW_QUERY}');if(way&&way.getAttribute('href')!=='index.html')designMemory.leave(way.getAttribute('href'));if(way&&at&&/^[-\\d.,]+$/.test(at)&&!way.search&&!way.hash)way.href=way.getAttribute('href')==='index.html'?'index.html#'+at:way.getAttribute('href')+'?${VIEW_QUERY}='+at`;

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
  // What of the page a visitor presses: never under the way.
  const PRESS = 'a[href],button,input,select,textarea,label,summary,[role="button"],[data-go],[data-open],[data-close],[tabindex]:not([tabindex="-1"])';
  let over = 14;
  let down = false;
  const covers = () => {
    const box = way.getBoundingClientRect();
    const bottom = innerHeight - over;
    const top = bottom - box.height;
    const step = Math.max(16, (box.width - 16) / 8);
    for (const y of [top + 2, (top + bottom) / 2, bottom - 2])
      for (let x = box.left + 8; x <= box.right - 8; x += step)
        for (const found of document.elementsFromPoint(x, y))
          if (found !== way && found.closest(PRESS)) return true;
    return false;
  };
  const place = () => way.style.setProperty("--away", down || covers() ? "calc(100% + 32px)" : "0px");
  const stand = () => {
    over = 14;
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
    place();
  };
  // It steps aside while the page is read downwards and comes back as it is scrolled up, or at
  // the page's end, where the page has room for it; and wherever a press of the page lies under it.
  let last = 0;
  const aside = () => {
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 8;
    if (end || scrollY < last - 4) down = false;
    else if (scrollY > last + 4 && scrollY > 80) down = true;
    last = scrollY;
  };
  addEventListener("load", stand);
  addEventListener("resize", stand);
  // Once a frame: what lies under it is asked at a few points of it.
  let framed = 0;
  addEventListener("scroll", () => { aside(); framed ||= requestAnimationFrame(() => { framed = 0; stand(); }); }, { passive: true });
  // Escape goes back to the pages together, where the canvas was left.
  addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const at = new URLSearchParams(location.search).get("${VIEW_QUERY}");
    location.href = at && /^[-\\d.,]+$/.test(at) ? "index.html#" + at : "index.html";
  });
  // Again whenever the page's own layout changes: its classes built, its letters in, shown whole.
  new ResizeObserver(() => stand()).observe(document.body);
})();`;

/**
 * The screens a folder or a link holds: with slides listed, the slides in their order, then every
 * screen a press or a link leads to from them and the phone or tablet page of each (the same page
 * at another width), followed to the end, in the canvas's order; with none, every screen. A
 * screen nothing leads to (a draft, a version) stays out: a person who chose slides kept it back.
 * `leadsTo` names the screens a screen's page leads to, its components drawn in.
 */
export function siteScreens(input: {
  readonly slides: ReadonlyArray<string>;
  /** Every screen, in the canvas's order. */
  readonly screens: ReadonlyArray<string>;
  readonly leadsTo: (screen: string) => ReadonlyArray<string>;
  /** What each page says of itself (`desktopOf`); by the files' names alone without it. */
  readonly pages?: DesignPages;
}): { readonly held: ReadonlyArray<string>; readonly left: number } {
  const slides = input.slides.filter((slide) => input.screens.includes(slide));
  if (slides.length === 0) return { held: input.screens, left: 0 };
  const all = new Set(input.screens);
  const pages = input.pages ?? all;
  const reached = new Set(slides);
  const waiting = [...slides];
  for (let screen = waiting.shift(); screen !== undefined; screen = waiting.shift()) {
    const widths = input.screens.filter((each) => desktopOf(each, pages) === screen);
    for (const next of [...widths, ...input.leadsTo(screen)]) {
      if (reached.has(next) || !all.has(next)) continue;
      reached.add(next);
      waiting.push(next);
    }
  }
  const held = [
    ...slides,
    ...input.screens.filter((screen) => reached.has(screen) && !slides.includes(screen)),
  ];
  return { held, left: input.screens.length - held.length };
}

/**
 * The file each page is in the folder: its own name, but for a page whose name is the folder's
 * opening page (`index.html`, in any case: one file on a disk that does not tell cases apart),
 * which is `index-page.html`, or the first free name after it.
 */
const folderFiles = (screens: ReadonlyArray<string>): ((screen: string) => string) => {
  const taken = new Set(screens.map((screen) => screen.toLowerCase()));
  const named = new Map<string, string>();
  for (const screen of screens) {
    if (screen.toLowerCase() !== "index.html") continue;
    const stem = screen.slice(0, -".html".length);
    let free = `${stem}-page.html`;
    for (let index = 2; taken.has(free.toLowerCase()); index++)
      free = `${stem}-page-${String(index)}.html`;
    taken.add(free.toLowerCase());
    named.set(screen, free);
  }
  return (screen) => named.get(screen) ?? screen;
};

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
  // A picture, a video or a font (a font sheet's faces, brought in) once each, as a file of its own.
  let fonts = 0;
  let pictures = 0;
  let videos = 0;
  const local = (text: string) =>
    text.replace(PICTURE_DATA, (whole, kind: string, subtype: string, base64: string) => {
      const font = fontExtension(kind, subtype);
      if (kind !== "image" && kind !== "video" && font === null) return whole;
      let file = named.get(whole);
      if (file === undefined) {
        file =
          font !== null
            ? `assets/font-${String(++fonts)}.${font}`
            : kind === "video"
              ? `assets/video-${String(++videos)}.${subtype.replace("quicktime", "mov")}`
              : `assets/picture-${String(++pictures)}.${subtype.replace("jpeg", "jpg").replace("svg+xml", "svg")}`;
        named.set(whole, file);
        files.set(file, bytesOf(base64));
      }
      return file;
    });
  const pictureOf = (screen: SiteScreen) =>
    screen.picture === null
      ? null
      : `previews/${screen.file.replace(/\.html$/u, "")}.${screen.picture.extension}`;
  const fileOf = folderFiles(input.screens.map((screen) => screen.file));
  // This design's pages by their files and sizes: what each page's presses lead to.
  const pages = input.screens.map((screen) => ({
    ...(fileOf(screen.file) === screen.file ? {} : { at: fileOf(screen.file) }),
    file: screen.file,
    width: screen.size?.width ?? 480,
    height: screen.size?.height ?? null,
    page: screen.page,
    name: screen.title,
    drawn: screen.place.width,
  }));
  input.screens.forEach((screen) => {
    const picture = pictureOf(screen);
    if (picture !== null && screen.picture !== null) files.set(picture, screen.picture.bytes);
    // The page as Play runs it; how it moves to the next in its head, the folder's press runtime
    // and its way after its own scripts.
    const scripts = pressScripts({
      name: input.name,
      here: screen.file,
      pages,
      ground: screen.picture?.ground,
    });
    const page = local(screen.page)
      .replace(/<\/head>/u, () => `${scripts.head}</head>`)
      .replace(
        /<\/body>(?![\s\S]*<\/body>)/u,
        () => `${scripts.body}${wayOf(input.screens, screen.file, fileOf)}</body>`,
      );
    files.set(fileOf(screen.file), encoder.encode(page));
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
          pages: Object.fromEntries(shown.map((file) => [file, fileOf(file)])),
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
<script>${playingScript(
      Object.fromEntries(
        input.screens.map((screen) => [
          screen.file,
          {
            file: encodeURI(fileOf(screen.file)),
            ...(screen.picture?.ground === undefined ? {} : { ground: screen.picture.ground }),
          },
        ]),
      ),
    )}</script>
<title>${escapeText(input.name)}</title>
<style>${OPENING_STYLE}</style>
</head>
<body>
  <div id="design-opening"><p>${escapeText(input.name)}</p><div>${input.screens
    .map((screen) => {
      const picture = pictureOf(screen);
      const { x, y } = round(screen.place);
      return `<a href="${escapeAttribute(encodeURI(fileOf(screen.file)))}" aria-label="${escapeAttribute(screen.title)}" style="left:${String(x)}px;top:${String(y)}px;width:${String(Math.round(screen.place.width))}px;height:${String(Math.round(screen.place.height))}px${screen.picture?.ground === undefined ? "" : `;background:${escapeAttribute(screen.picture.ground)}`}"><img${picture === null ? "" : ` data-src="${escapeAttribute(picture)}"`} alt=""></a>`;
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
