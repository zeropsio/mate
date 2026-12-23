/**
 * The design player over a small shop's prototype, for `play.flow.tsx`: Home leads to Product by a
 * slide, and by its fig's card smartly (the fig and its name move to their places on Product), and
 * opens a menu over itself from below, Product goes on to Checkout with a fade and back,
 * a phone screen plays at its own width, and the three desktop screens are the slides.
 */
import type { DesignText } from "@t3tools/shared/design/model";

import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import type { Playing } from "~/components/zerops/designs/io/playing";

import { memoryFiles, memoryWrite, noAssets } from "./canvas.fixtures";

const screen = (title: string, width: number, body: string, height?: number) => `<!doctype html>
<title>${title}</title>
<meta name="viewport" content="width=${width}${height ? `, height=${height}` : ""}" />
<body class="bg-stone-50 text-stone-900">
${body}
</body>
`;

/** A slide's speaker notes, as its file carries them. */
const noted = (text: string, notes: string) =>
  text.replace(/(<meta name="viewport"[^>]*>\n)/u, `$1<meta name="notes" content="${notes}" />\n`);

const NAV = `  <header class="flex items-center justify-between border-b border-stone-200 px-10 py-5">
    <a href="home.html" class="font-serif text-xl">Fernwood</a>
    <button data-open="menu.html" data-motion="up" class="rounded-full border border-stone-300 px-4 py-1.5 text-sm hover:bg-stone-100">Menu</button>
  </header>`;

const FILES: Readonly<Record<string, string>> = {
  "design.json": `${JSON.stringify({ name: "Fernwood", slides: ["home.html", "product.html", "checkout.html"] }, null, 2)}\n`,
  "home.html": screen(
    "Home",
    1440,
    `${NAV}
  <main class="mx-auto flex max-w-5xl flex-col gap-6 px-10 py-24">
    <h1 class="font-serif text-6xl">Plants that settle in and stay.</h1>
    <p class="max-w-xl text-lg text-stone-600">Grown slowly in our greenhouse, potted in clay and sent with a care card.</p>
    <div class="flex gap-3">
      <button data-go="product.html" data-motion="slide" class="rounded-full bg-emerald-800 px-6 py-3 text-white hover:bg-emerald-700 active:scale-95">Shop the season</button>
      <input placeholder="Find your plant" class="rounded-full border border-stone-300 px-5 py-3" />
    </div>
    <div class="grid grid-cols-3 gap-6 pt-10">
      <button data-name="Fig card" data-go="product.html" data-motion="smart" class="flex flex-col gap-3 text-left">
        <div data-name="Fig" class="aspect-[4/5] w-full rounded-2xl bg-emerald-100"></div>
        <p class="font-serif text-xl">Fiddle leaf fig</p>
      </button>
      <div class="aspect-[4/5] rounded-2xl bg-amber-100"></div>
      <div class="aspect-[4/5] rounded-2xl bg-rose-100"></div>
    </div>
  </main>`,
  ),
  "product.html": noted(
    screen(
      "Product",
      1440,
      `${NAV}
  <main class="mx-auto grid max-w-5xl grid-cols-2 gap-12 px-10 py-20">
    <div data-name="Fig" class="aspect-square rounded-2xl bg-emerald-100"></div>
    <div class="flex flex-col gap-5">
      <a data-go="back" class="text-sm text-stone-500 hover:underline">← Back</a>
      <h1 class="font-serif text-5xl">Fiddle leaf fig</h1>
      <p class="text-2xl">€64</p>
      <button data-go="checkout.html" data-motion="fade" class="self-start rounded-full bg-emerald-800 px-6 py-3 text-white hover:bg-emerald-700">Add to cart</button>
    </div>
  </main>`,
    ),
    "The fig sells itself: say it is grown here, then show the price.\nPause on Add to cart.",
  ),
  "checkout.html": screen(
    "Checkout",
    1440,
    `${NAV}
  <main class="mx-auto flex max-w-xl flex-col gap-4 px-10 py-20">
    <h1 class="font-serif text-4xl">Checkout</h1>
    <input placeholder="Your name" class="rounded-lg border border-stone-300 px-4 py-3" />
    <input placeholder="Where it goes" class="rounded-lg border border-stone-300 px-4 py-3" />
    <button data-go="home.html" data-motion="slide" class="rounded-full bg-emerald-800 px-6 py-3 text-white">Place order</button>
  </main>`,
  ),
  "menu.html": screen(
    "Menu",
    420,
    `  <nav class="flex flex-col gap-1 p-6 text-lg">
    <a href="home.html" class="rounded-lg px-4 py-3 hover:bg-stone-100">Shop</a>
    <a href="product.html" data-motion="slide" class="rounded-lg px-4 py-3 hover:bg-stone-100">Fiddle leaf fig</a>
    <button data-close class="mt-4 rounded-full border border-stone-300 px-4 py-2 text-sm">Close</button>
  </nav>`,
    300,
  ),
  "home-phone.html": screen(
    "Home, phone",
    390,
    `  <main class="flex flex-col gap-5 p-6">
    <h1 class="font-serif text-4xl">Plants that settle in.</h1>
    <button data-open="menu.html" data-motion="up" class="rounded-full bg-emerald-800 px-5 py-3 text-white">Menu</button>
    <div class="aspect-[4/5] rounded-2xl bg-emerald-100"></div>
  </main>`,
    844,
  ),
};

export type PlaySceneKind = "home" | "open" | "phone" | "present" | "presenter" | "slides";

const on = (screen: string) => ({ screen, motion: "none" as const });

const startOf = (kind: PlaySceneKind): Playing => {
  const at = (screen: string, over: ReadonlyArray<string> = []): Playing => ({
    kind: "play",
    state: { path: [on(screen)], over: over.map(on), motion: "none", back: false },
  });
  switch (kind) {
    case "home":
      return at("home.html");
    case "open":
      return at("home.html", ["menu.html"]);
    case "phone":
      return at("home-phone.html");
    case "present":
    case "presenter":
      return {
        kind: "present",
        slides: ["home.html", "product.html", "checkout.html"],
        index: 1,
        presenter: kind === "presenter",
      };
    case "slides":
      return { kind: "slides" };
  }
};

/** The canvas over the prototype, opened playing from the state's start. */
export function playScene(kind: PlaySceneKind): DesignCanvasProps {
  let files: ReadonlyMap<string, DesignText> = memoryFiles(FILES);
  const write = memoryWrite(
    () => files,
    (next) => {
      files = next;
    },
  );
  return {
    source: {
      path: "app/design/fernwood",
      state: "live",
      files,
      assets: noAssets,
      mayEdit: true,
      write,
      putAsset: async (file) => `assets/${file.name}`,
      appFiles: async () => [],
      appFile: async () => null,
      hands: [],
    },
    playing: startOf(kind),
  };
}
