/**
 * The script inside a played screen (`PLAY_RUNTIME`): the page is itself, scrolling, hovering and
 * taking words, and a press that leads beyond it (a link, `data-go`, `data-open`, `data-close`)
 * is told to the player instead of followed: the player knows the design's screens. Keys the player
 * answers (Escape, arrows) are told too, unless words are being typed, and so is two fingers
 * spreading or closing, which never zooms the app around it. It says when it has drawn.
 * The design saved meanwhile comes in as the page's new body and styles, where the page stands:
 * its scroll stays.
 *
 * `playRuntime` is sent as its own source text: it must reference nothing outside itself.
 */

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
  | { readonly kind: "pinch"; readonly nearer: boolean };

function playRuntime(protocol: string) {
  const post = (message: unknown) => parent.postMessage({ protocol, message }, "*");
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
export const PLAY_RUNTIME = `(${playRuntime.toString()})(${JSON.stringify(PLAY_PROTOCOL)});`;

/** A played screen's message, or null when it is not one. */
export function readPlayed(data: unknown): FromPlayed | null {
  if (typeof data !== "object" || data === null) return null;
  const { protocol, message } = data as { protocol?: unknown; message?: unknown };
  if (protocol !== PLAY_PROTOCOL || typeof message !== "object" || message === null) return null;
  const record = message as Record<string, unknown>;
  if (record.kind === "ready") return { kind: "ready" };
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
