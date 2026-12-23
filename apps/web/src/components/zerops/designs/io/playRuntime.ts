/**
 * The script inside a played screen (`PLAY_RUNTIME`): the page is itself, scrolling, hovering and
 * taking words, and a press that leads beyond it (a link, `data-go`, `data-open`, `data-close`)
 * is told to the player instead of followed: the player knows the design's screens. Keys the player
 * answers (Escape, arrows) are told too, unless words are being typed, and so is two fingers
 * spreading or closing, which never zooms the app around it. It says when it has drawn.
 * The design saved meanwhile comes in as the page's new body and styles, where the page stands:
 * its scroll stays.
 *
 * Going on to the next screen, the player has the next page drawn beside this one, then asks this
 * one to move to it (`move`): by the browser's own view transition inside this page, it becomes
 * the next for as long as the motion takes (`MOTION_CSS`, what both hold under one name moving
 * where it is smart), and says when it has moved; the player then shows the next page in its
 * place, alike to the pixel. Where the browser has no view transitions it says so at once; where
 * less motion is asked for the player does not ask.
 *
 * `playRuntime` is sent as its own source text: it must reference nothing outside itself.
 */
import {
  MOTION_CSS,
  MOTION_ROOT,
  MOVE_ATTRIBUTE,
  type PlayMotion,
} from "@t3tools/shared/design/io/play";

export const PLAY_PROTOCOL = "mate-design-play/1";

/** What a played screen tells the player. */
export type FromPlayed =
  | { readonly kind: "ready" }
  | {
      readonly kind: "press";
      readonly tag: string;
      readonly attributes: Readonly<Record<string, string>>;
    }
  | { readonly kind: "key"; readonly key: string }
  /** Two fingers spread (`nearer`) or closed on the page. */
  | { readonly kind: "pinch"; readonly nearer: boolean }
  | { readonly kind: "moved" };

/** What the player asks of a played screen: to move to the next page, as the step says. */
export interface ToPlayed {
  readonly kind: "move";
  readonly page: string;
  readonly motion: PlayMotion;
  readonly back: boolean;
}

function playRuntime(
  protocol: string,
  motionCss: string,
  root: { readonly motion: string; readonly back: string },
  moveAttribute: string,
) {
  const post = (message: unknown) => parent.postMessage({ protocol, message }, "*");

  const motionStyle = document.createElement("style");
  motionStyle.textContent = motionCss;
  document.head.append(motionStyle);
  const moving = (where: ParentNode) => [...where.querySelectorAll(`[${moveAttribute}]`)];
  const move = (asked: { page: string; motion: string; back: boolean }) => {
    const moved = () => post({ kind: "moved" });
    if (asked.motion === "none" || typeof document.startViewTransition !== "function") {
      moved();
      return;
    }
    const next = new DOMParser().parseFromString(asked.page, "text/html");
    // Smart: what both pages hold under one name, and nothing else, moves as itself.
    const shared = new Set<string>();
    if (asked.motion === "smart") {
      const theirs = new Set(moving(next).map((element) => element.getAttribute(moveAttribute)));
      for (const element of moving(document)) {
        const name = element.getAttribute(moveAttribute)!;
        if (!theirs.has(name) || getComputedStyle(element).display === "inline") continue;
        (element as HTMLElement).style.viewTransitionName = name;
        shared.add(name);
      }
    }
    const html = document.documentElement;
    html.setAttribute(root.motion, asked.motion);
    if (asked.back) html.setAttribute(root.back, "");
    const transition = document.startViewTransition(async () => {
      // The next page's styles, its root's and its body's attributes, and its body without its
      // scripts: for the motion's length this page looks as the next one does.
      const have = new Set([...document.head.children].map((element) => element.outerHTML));
      for (const element of next.head.querySelectorAll("style, link[rel=stylesheet]")) {
        if (!have.has(element.outerHTML)) document.head.append(document.importNode(element, true));
      }
      for (const attribute of [...html.attributes]) {
        if (attribute.name !== root.motion && attribute.name !== root.back)
          html.removeAttribute(attribute.name);
      }
      for (const attribute of next.documentElement.attributes)
        html.setAttribute(attribute.name, attribute.value);
      const body = document.importNode(next.body, true);
      for (const script of body.querySelectorAll("script")) script.remove();
      document.body.replaceWith(body);
      scrollTo(0, 0);
      for (const element of moving(document)) {
        const name = element.getAttribute(moveAttribute)!;
        if (shared.has(name) && getComputedStyle(element).display !== "inline")
          (element as HTMLElement).style.viewTransitionName = name;
      }
      // Tailwind builds the new classes' rules in a task of its own; pictures are given a moment.
      await new Promise((done) => setTimeout(done, 0));
      await Promise.race([
        Promise.allSettled([...document.images].map((image) => image.decode())),
        new Promise((done) => setTimeout(done, 200)),
      ]);
    });
    void transition.finished.finally(moved);
  };
  addEventListener("message", (event) => {
    if (event.source !== parent) return;
    const data = event.data as { protocol?: unknown; message?: { kind?: unknown } } | null;
    if (data?.protocol !== protocol || data.message?.kind !== "move") return;
    move(data.message as { page: string; motion: string; back: boolean });
  });
  const PRESSES = "a[href], [data-go], [data-open], [data-close]";
  const NAMES = ["href", "data-go", "data-open", "data-close", "data-motion"];

  addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target.closest(PRESSES) : null;
      if (!target) return;
      // Followed, a link would load another page into this frame: the player goes instead.
      event.preventDefault();
      // A place on this page (`#cakes`): the page scrolls to it, as a browser would.
      const way =
        target.getAttribute("data-go") ??
        (target.localName === "a" ? target.getAttribute("href") : null);
      if (way !== null && way.trim().startsWith("#")) {
        const id = decodeURIComponent(way.trim().slice(1));
        const place =
          id === ""
            ? null
            : (document.getElementById(id) ?? document.querySelector(`[name="${CSS.escape(id)}"]`));
        if (id === "") scrollTo({ top: 0, behavior: "smooth" });
        else place?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const attributes: Record<string, string> = {};
      for (const name of NAMES) {
        const value = target.getAttribute(name);
        if (value !== null) attributes[name] = value;
      }
      post({ kind: "press", tag: target.localName, attributes });
    },
    true,
  );
  addEventListener("submit", (event) => event.preventDefault(), true);
  // A pinch is the player's (the page at its actual size, or fitted again); a finger still
  // scrolls the page.
  document.documentElement.style.touchAction = "pan-x pan-y";
  const spread = (touches: TouchList) =>
    touches.length < 2
      ? 0
      : Math.hypot(
          touches[0]!.clientX - touches[1]!.clientX,
          touches[0]!.clientY - touches[1]!.clientY,
        );
  let pinch: { from: number; now: number } | null = null;
  addEventListener("touchstart", (event) => {
    if (event.touches.length === 2) pinch = { from: spread(event.touches), now: 0 };
  });
  addEventListener(
    "touchmove",
    (event) => {
      if (pinch === null || event.touches.length < 2) return;
      event.preventDefault();
      pinch.now = spread(event.touches);
    },
    { passive: false },
  );
  addEventListener("touchend", () => {
    if (pinch === null) return;
    const ratio = pinch.now / Math.max(1, pinch.from);
    pinch = null;
    if (ratio > 1.15 || (ratio > 0 && ratio < 0.87)) post({ kind: "pinch", nearer: ratio > 1 });
  });
  addEventListener("message", (event) => {
    if (event.source !== parent) return;
    const data = event.data as { protocol?: unknown; message?: Record<string, unknown> } | null;
    const page = data?.protocol === protocol ? data.message : undefined;
    if (page?.kind !== "page" || typeof page.body !== "string" || typeof page.styles !== "string")
      return;
    const style = document.querySelector('style[type="text/tailwindcss"]');
    if (style && style.textContent !== page.styles) style.textContent = page.styles;
    const attributes = (page.bodyAttributes ?? {}) as Record<string, string>;
    for (const [name, value] of Object.entries(attributes)) document.body.setAttribute(name, value);
    for (const attribute of Array.from(document.body.attributes)) {
      if (!(attribute.name in attributes)) document.body.removeAttribute(attribute.name);
    }
    const y = scrollY;
    document.body.innerHTML = page.body;
    scrollTo({ top: y });
  });
  addEventListener("keydown", (event) => {
    const typing =
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable || /^(input|textarea|select)$/u.test(event.target.localName));
    if (
      event.key === "Escape" ||
      (!typing && /^(ArrowLeft|ArrowRight| |PageDown|PageUp)$/u.test(event.key))
    ) {
      post({ kind: "key", key: event.key });
    }
  });

  const compiled = () =>
    [...document.querySelectorAll("style")].some(
      (style) => style.type !== "text/tailwindcss" && /tailwindcss/u.test(style.textContent),
    );
  const began = Date.now();
  const tell = () => {
    if (compiled() || Date.now() - began > 4000) {
      void document.fonts.ready.then(() => post({ kind: "ready" }));
      return;
    }
    setTimeout(tell, 30);
  };
  tell();
}

/** The runtime as a page's script. */
export const PLAY_RUNTIME = `(${playRuntime.toString()})(${[
  PLAY_PROTOCOL,
  MOTION_CSS,
  MOTION_ROOT,
  MOVE_ATTRIBUTE,
]
  .map((value) => JSON.stringify(value))
  .join(", ")});`;

/** The player's ask of a played screen, as the screen hears it. */
export const toPlayed = (message: ToPlayed) => ({ protocol: PLAY_PROTOCOL, message });

/** A played screen's message, or null when it is not one. */
export function readPlayed(data: unknown): FromPlayed | null {
  if (typeof data !== "object" || data === null) return null;
  const { protocol, message } = data as { protocol?: unknown; message?: unknown };
  if (protocol !== PLAY_PROTOCOL || typeof message !== "object" || message === null) return null;
  const record = message as Record<string, unknown>;
  if (record.kind === "ready") return { kind: "ready" };
  if (record.kind === "moved") return { kind: "moved" };
  if (record.kind === "key" && typeof record.key === "string")
    return { kind: "key", key: record.key };
  if (record.kind === "pinch" && typeof record.nearer === "boolean")
    return { kind: "pinch", nearer: record.nearer };
  if (
    record.kind === "press" &&
    typeof record.tag === "string" &&
    typeof record.attributes === "object" &&
    record.attributes !== null
  ) {
    const attributes: Record<string, string> = {};
    for (const [name, value] of Object.entries(record.attributes)) {
      if (typeof value === "string") attributes[name] = value;
    }
    return { kind: "press", tag: record.tag, attributes };
  }
  return null;
}
