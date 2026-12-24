/**
 * The design player over a small shop's prototype, for `play.flow.tsx`: Home leads to Product by a
 * slide, and by its fig's card smartly (the fig and its name move to their places on Product), and
 * opens a menu over itself from below, Product goes on to Checkout with a fade and back,
 * a phone screen plays at its own width, and the three desktop screens are the slides. Its
 * Menu opens as a sheet at the right, Care by its press. Its
 * presses wait on what a person did: Cart opens Checkout once Add to cart was pressed, else the
 * empty cart; Buy now skips Sign in once an email was given; Place order goes on only with the
 * form filled in, and Thank you greets by the name typed.
 */
import type { DesignText } from "@t3tools/shared/design/model";

import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import { SessionInspector } from "~/components/zerops/designs/inspector/SessionInspector";
import type { Playing } from "~/components/zerops/designs/io/playing";

import { memoryFiles, memoryWrite, noAssets, FIXTURE_ORDER } from "./canvas.fixtures";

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
    <div class="flex items-center gap-2">
      <button data-go="checkout.html" data-if="cart" data-else="empty-cart.html" class="rounded-full border border-stone-300 px-4 py-1.5 text-sm hover:bg-stone-100">Cart</button>
      <button data-open="menu.html" data-place="right" class="rounded-full border border-stone-300 px-4 py-1.5 text-sm hover:bg-stone-100">Menu</button>
    </div>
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
      <div class="flex items-center gap-3">
        <p class="text-2xl">€64</p>
        <button data-open="care.html" data-place="by" class="rounded-full border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100">Care</button>
      </div>
      <div class="flex gap-3">
        <button name="cart" value="fig" class="rounded-full border border-emerald-800 px-6 py-3 text-emerald-900 hover:bg-emerald-50">Add to cart</button>
        <button data-go="checkout.html" data-motion="fade" data-if="email" data-else="sign-in.html" class="rounded-full bg-emerald-800 px-6 py-3 text-white hover:bg-emerald-700">Buy now</button>
      </div>
      <p data-if="cart" class="text-sm text-emerald-800">In your cart</p>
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
    <form class="flex flex-col gap-4">
      <input name="name" required placeholder="Your name" class="rounded-lg border border-stone-300 px-4 py-3 user-invalid:border-rose-500" />
      <input name="email" type="email" required placeholder="Email" class="rounded-lg border border-stone-300 px-4 py-3 user-invalid:border-rose-500" />
      <input name="address" required placeholder="Where it goes" class="rounded-lg border border-stone-300 px-4 py-3 user-invalid:border-rose-500" />
      <label class="flex items-center gap-2 text-sm"><input type="checkbox" name="gift" /> Gift wrap</label>
      <button data-go="thanks.html" data-motion="slide" data-if="form" class="rounded-full bg-emerald-800 px-6 py-3 text-white">Place order</button>
    </form>
  </main>`,
  ),
  "sign-in.html": screen(
    "Sign in",
    1440,
    `${NAV}
  <main class="mx-auto flex max-w-md flex-col gap-4 px-10 py-24">
    <h1 class="font-serif text-4xl">Sign in</h1>
    <form class="flex flex-col gap-4">
      <input name="email" type="email" required placeholder="Email" class="rounded-lg border border-stone-300 px-4 py-3 user-invalid:border-rose-500" />
      <button data-go="checkout.html" data-motion="fade" data-if="form" class="rounded-full bg-emerald-800 px-6 py-3 text-white">Continue</button>
    </form>
  </main>`,
  ),
  "empty-cart.html": screen(
    "Empty cart",
    1440,
    `${NAV}
  <main class="mx-auto flex max-w-md flex-col items-start gap-4 px-10 py-24">
    <h1 class="font-serif text-4xl">Your cart is empty</h1>
    <a href="product.html" data-motion="slide" class="text-emerald-800 hover:underline">See the fiddle leaf fig</a>
  </main>`,
  ),
  "thanks.html": screen(
    "Thank you",
    1440,
    `  <main class="mx-auto flex max-w-xl flex-col gap-4 px-10 py-24">
    <h1 class="font-serif text-5xl">Thank you, <output name="name">friend</output>.</h1>
    <p class="text-stone-600" data-if="gift">Your fig comes gift-wrapped.</p>
    <a href="home.html" class="text-emerald-800 hover:underline">Back to the shop</a>
  </main>`,
  ),
  "care.html": screen(
    "Care",
    280,
    `  <div class="flex flex-col gap-2 p-5 text-sm">
    <p class="font-medium">Bright, indirect light</p>
    <p class="text-stone-600">Water when the top 3 cm are dry.</p>
    <button data-close class="self-start text-emerald-800 hover:underline">Got it</button>
  </div>`,
    132,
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
    state: {
      path: [on(screen)],
      over: over.map((each) => ({
        ...on(each),
        place: "center",
        keep: false,
        by: null,
        passing: false,
      })),
      motion: "none",
      back: false,
      memory: {},
    },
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
      order: FIXTURE_ORDER,
      write,
      putAsset: async (file) => `assets/${file.name}`,
      appFiles: async () => [],
      appFile: async () => null,
      hands: [],
    },
    playing: startOf(kind),
    // Left, the canvas behind shows what each press and element waits on.
    inspector: <SessionInspector />,
  };
}
