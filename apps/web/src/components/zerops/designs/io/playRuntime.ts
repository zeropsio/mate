/**
 * The script inside a played screen (`PLAY_RUNTIME`): the page is itself, scrolling, hovering and
 * taking words, and a press that leads beyond it (a link, `data-go`, `data-open`, `data-close`)
 * is told to the player instead of followed: the player knows the design's screens. Keys the player
 * answers (Escape, arrows) are told too, unless words are being typed. Two fingers zoom the page
 * itself about their middle and move it, as a phone's browser does, and never the app around it.
 * It says when it has drawn.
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
import type { PlayMemory } from "@t3tools/shared/design/io/conditions";
import {
  CONDITIONS_RUNTIME,
  PRESS_SELECTOR,
  type ConditionsRuntime,
  type StartsRuntime,
} from "@t3tools/shared/design/io/conditionsRuntime";
import {
  MOTION_CSS,
  MOTION_ROOT,
  MOVE_ATTRIBUTE,
  type PlayMotion,
} from "@t3tools/shared/design/io/play";
import { WHOLE_PAGE_RUNTIME } from "@t3tools/shared/design/io/wholePage";

export const PLAY_PROTOCOL = "mate-design-play/1";

/** What a played screen tells the player. */
export type FromPlayed =
  | { readonly kind: "ready" }
  | {
      readonly kind: "press";
      readonly tag: string;
      /** The press that happens: its own, or its otherwise when its condition does not hold. */
      readonly attributes: Readonly<Record<string, string>>;
      readonly memory: PlayMemory;
      /** How far the page stands scrolled: a step back to it finds it there. */
      readonly scroll: number;
      /** Where the pressed element stands in the page, what a screen opened by it stands by. */
      readonly box: {
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
      };
    }
  /** A press whose condition did not hold stayed: said by the browser itself, or not. */
  | {
      readonly kind: "stay";
      readonly attributes: Readonly<Record<string, string>>;
      readonly explained: boolean;
      readonly memory: PlayMemory;
    }
  /** What the page remembers now: a field changed, a named button pressed. */
  | { readonly kind: "remember"; readonly memory: PlayMemory }
  | { readonly kind: "key"; readonly key: string }
  | { readonly kind: "moved" };

/**
 * What the player asks of a played screen: to move to the next page, as the step says, the next
 * page's fields filled in from what is remembered; or to hear what another page remembered.
 */
export type ToPlayed =
  | {
      readonly kind: "move";
      readonly page: string;
      readonly motion: PlayMotion;
      readonly back: boolean;
      readonly memory: PlayMemory;
      /** How far the next page stands scrolled once it came: as it was left, going back. */
      readonly scroll: number;
    }
  | { readonly kind: "memory"; readonly memory: PlayMemory }
  /** It is the screen seen: its delays count from now (`starts.ts`). */
  | { readonly kind: "shown" }
  /** A key pressed beside it, which a press of it may start by. */
  | { readonly kind: "key"; readonly key: string };

function playRuntime(
  protocol: string,
  motionCss: string,
  root: { readonly motion: string; readonly back: string },
  moveAttribute: string,
  presses: string,
  conditions: ConditionsRuntime,
  starts: StartsRuntime,
  /** How far the page stands scrolled once drawn: as it was left, when the play came back to it. */
  scroll: number,
) {
  const post = (message: unknown) => parent.postMessage({ protocol, message }, "*");

  const motionStyle = document.createElement("style");
  motionStyle.textContent = motionCss;
  document.head.append(motionStyle);
  const moving = (where: ParentNode) => [...where.querySelectorAll(`[${moveAttribute}]`)];
  const move = (asked: {
    page: string;
    motion: string;
    back: boolean;
    memory: PlayMemory;
    scroll: number;
  }) => {
    // Left: none of its delays presses any more.
    starts.end();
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
      reachable();
      // What the next page shows by what is remembered, as it will stand.
      conditions.arrive(asked.memory);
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
      if (asked.scroll > 0) scrollTo(0, asked.scroll);
    });
    void transition.finished.finally(moved);
  };
  addEventListener("message", (event) => {
    if (event.source !== parent) return;
    const data = event.data as { protocol?: unknown; message?: { kind?: unknown } } | null;
    if (data?.protocol !== protocol) return;
    if (data.message?.kind === "memory")
      conditions.hear((data.message as unknown as { memory: PlayMemory }).memory);
    if (data.message?.kind === "shown") starts.begin();
    if (data.message?.kind === "key") starts.key(String((data.message as { key?: unknown }).key));
    if (data.message?.kind !== "move") return;
    move(
      data.message as {
        page: string;
        motion: string;
        back: boolean;
        memory: PlayMemory;
        scroll: number;
      },
    );
  });
  const NAMES = [
    "href",
    "data-go",
    "data-open",
    "data-close",
    "data-motion",
    "data-if",
    "data-if-not",
    "data-else",
    "data-else-open",
    "data-place",
    "data-keep",
    "data-on",
  ];
  const NAMED_BUTTON = "button[name], input[type=submit][name], input[type=button][name]";

  // A press the page draws as words or a box (a headline that leads on) is reached by Tab as a
  // link is and pressed by Enter; reached by the keys, a press wears a ring unless the page draws
  // its own.
  const ringStyle = document.createElement("style");
  ringStyle.textContent = `:where(${presses}):focus-visible{outline:2px solid Highlight;outline-offset:2px}`;
  document.head.append(ringStyle);
  const reachable = () => {
    for (const element of document.querySelectorAll(presses)) {
      if (
        !(element instanceof HTMLElement) ||
        element.matches("a[href], button, input, select, textarea")
      )
        continue;
      if (!element.hasAttribute("tabindex")) element.tabIndex = 0;
      if (!element.hasAttribute("role")) element.setAttribute("role", "link");
    }
  };
  reachable();
  addEventListener("keydown", (event) => {
    const target = event.target;
    if (
      event.key === "Enter" &&
      target instanceof HTMLElement &&
      target.matches(presses) &&
      !target.matches("a[href], button, input, select, textarea")
    ) {
      event.preventDefault();
      target.click();
    }
  });

  addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target.closest(presses) : null;
      if (!target) {
        // A named button that leads nowhere is remembered as pressed (Add to cart).
        const named = event.target instanceof Element ? event.target.closest(NAMED_BUTTON) : null;
        if (named) post({ kind: "remember", memory: conditions.remember(named) });
        return;
      }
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
      const { taken, explained, memory } = conditions.press(target, attributes);
      if (taken === null) {
        post({ kind: "stay", attributes, explained, memory });
        return;
      }
      const box = target.getBoundingClientRect();
      post({
        kind: "press",
        tag: target.localName,
        attributes: starts.played(taken),
        memory,
        scroll: scrollY,
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
      });
    },
    true,
  );
  addEventListener("change", () => post({ kind: "remember", memory: conditions.remember(null) }));
  // The pointer left what opened a screen on hover: that screen closes.
  addEventListener("design-unhover", () =>
    post({
      kind: "press",
      tag: "div",
      attributes: { "data-close": "" },
      memory: conditions.remember(null),
      scroll: scrollY,
      box: { x: 0, y: 0, width: 0, height: 0 },
    }),
  );
  // A form sends nothing. Enter in a field of a form whose way is no submit button presses its
  // way, as the submit button would be pressed.
  addEventListener(
    "submit",
    (event) => {
      event.preventDefault();
      if ((event as SubmitEvent).submitter) return;
      const way =
        event.target instanceof HTMLFormElement ? event.target.querySelector(presses) : null;
      if (way instanceof HTMLElement) way.click();
    },
    true,
  );
  // Two fingers zoom the page as it stands up to four times, the point between them staying
  // between them, and move it; one finger scrolls it, zoomed too. The browser's own pinch would
  // zoom the whole app around the frame: it is never left to it (`touch-action`, and Safari's
  // gesture events).
  const html = document.documentElement;
  html.style.touchAction = "pan-x pan-y";
  const MOST = 4;
  let zoom = 1;
  const between = (touches: TouchList) => ({
    x: (touches[0]!.clientX + touches[1]!.clientX) / 2,
    y: (touches[0]!.clientY + touches[1]!.clientY) / 2,
    spread: Math.hypot(
      touches[0]!.clientX - touches[1]!.clientX,
      touches[0]!.clientY - touches[1]!.clientY,
    ),
  });
  /** Where the fingers began: their middle on the page as it stood unzoomed, their spread, the zoom. */
  let pinch: { x: number; y: number; spread: number; zoom: number } | null = null;
  addEventListener("touchstart", (event) => {
    if (event.touches.length !== 2) return;
    const at = between(event.touches);
    pinch = {
      x: (scrollX + at.x) / zoom,
      y: (scrollY + at.y) / zoom,
      spread: Math.max(1, at.spread),
      zoom,
    };
  });
  addEventListener(
    "touchmove",
    (event) => {
      if (pinch === null || event.touches.length < 2) return;
      event.preventDefault();
      const at = between(event.touches);
      zoom = Math.min(MOST, Math.max(1, (pinch.zoom * at.spread) / pinch.spread));
      html.style.transformOrigin = "0 0";
      html.style.scale = zoom > 1 ? String(zoom) : "";
      scrollTo(pinch.x * zoom - at.x, pinch.y * zoom - at.y);
    },
    { passive: false },
  );
  addEventListener("touchend", (event) => {
    if (event.touches.length < 2) pinch = null;
  });
  addEventListener("touchcancel", () => {
    pinch = null;
  });
  addEventListener("gesturestart", (event) => event.preventDefault());
  addEventListener("gesturechange", (event) => event.preventDefault());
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
    conditions.again();
    reachable();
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
      // A page that paints no ground stands on white, as on the canvas, never on the player's dark.
      const clear = (element: Element) => {
        const style = getComputedStyle(element);
        return (
          style.backgroundImage === "none" &&
          /^(?:transparent|rgba\(0, 0, 0, 0\))$/u.test(style.backgroundColor)
        );
      };
      if (clear(document.documentElement) && clear(document.body))
        document.documentElement.style.backgroundColor = "#ffffff";
      void document.fonts.ready.then(() => {
        if (scroll > 0) scrollTo(0, scroll);
        post({ kind: "ready" });
      });
      return;
    }
    setTimeout(tell, 30);
  };
  tell();
}

const PLAY_RUNTIME = `${CONDITIONS_RUNTIME}\n(${playRuntime.toString()})(${[
  PLAY_PROTOCOL,
  MOTION_CSS,
  MOTION_ROOT,
  MOVE_ATTRIBUTE,
  PRESS_SELECTOR,
]
  .map((value) => JSON.stringify(value))
  .join(", ")}, designConditions, designStarts, `;

/**
 * The runtime as a page's script, the page coming in with what the play remembers, scrolled as far
 * as `scroll` once drawn.
 */
export const playScript = (memory: PlayMemory, scroll = 0) =>
  `${PLAY_RUNTIME}${String(scroll)});\n${WHOLE_PAGE_RUNTIME}\ndesignConditions.arrive(${JSON.stringify(memory)});`;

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
  const memory = memoryOf(record.memory);
  if (record.kind === "remember") return { kind: "remember", memory };
  const attributes = stringsOf(record.attributes);
  if (record.kind === "stay")
    return { kind: "stay", attributes, explained: record.explained === true, memory };
  if (record.kind === "press" && typeof record.tag === "string") {
    const box = (record.box ?? {}) as Record<string, unknown>;
    const at = (key: string) => (typeof box[key] === "number" ? box[key] : 0);
    return {
      kind: "press",
      tag: record.tag,
      attributes,
      memory,
      scroll: typeof record.scroll === "number" ? record.scroll : 0,
      box: { x: at("x"), y: at("y"), width: at("width"), height: at("height") },
    };
  }
  return null;
}

const stringsOf = (value: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (typeof value !== "object" || value === null) return out;
  for (const [name, each] of Object.entries(value)) if (typeof each === "string") out[name] = each;
  return out;
};

const memoryOf = (value: unknown): PlayMemory => {
  const out: Record<string, ReadonlyArray<string>> = {};
  if (typeof value !== "object" || value === null) return out;
  for (const [name, values] of Object.entries(value)) {
    if (Array.isArray(values)) out[name] = values.filter((each) => typeof each === "string");
  }
  return out;
};
