/**
 * The design canvas over a made-up design: a small plant shop's checkout, six screens on desktop
 * and phone, four components and a dark theme, held in memory by a source that guards its writes
 * as the Mate does, and an agent that draws a seventh screen step by step. as while drawing.
 *
 * The flow's view is `DesignCanvas` itself: each state hands it a source over files held here,
 * and the scripted agent writes through the session the canvas hands back (`onSession`).
 */
import {
  fixtureIds,
  memoryMate,
  personEdit,
  toldAfter,
} from "@t3tools/client-runtime/data/fixtures";
import type { DesignText, ScreenNode } from "@t3tools/shared/design/model";
import type { MakingBox } from "~/zerops/made/madeStanding";

import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import type { DesignSessionStore } from "~/components/zerops/designs/designSession";
import { LEDGER_PAGE, LEDGER_THEME } from "./canvas.ledger.fixtures";
import { CLOSE_PHOTO } from "./close-photo.fixtures";
import { minutesAgo } from "./time.fixtures";
import {
  SYSTEM_APP_FILES,
  SYSTEM_APP_MOVED_FILES,
  SYSTEM_DESIGN_FILES,
  SYSTEM_UNREAD_FILES,
  SYSTEM_WITH_COMPONENTS,
} from "./system.fixtures";
import { SessionInspector } from "~/components/zerops/designs/inspector/SessionInspector";
import { DesignSign } from "~/components/zerops/designs/panel/DesignSign";
import { Button } from "~/components/ui/button";
import type { ToldHand } from "@t3tools/shared/design/toldHands";

import { loopRoom } from "./peopleRoom.fixtures";
import type { PageBeingWritten } from "@t3tools/client-runtime/data";
import type { DesignHand, DesignSource, PagesWriting } from "~/components/zerops/designs/source";

export const DESIGN_PATH = "app/design/checkout";

/** The design opened played from one screen: the first step of its way, nothing over it. */
const playedFrom = (screen: string): DesignCanvasProps["playing"] => ({
  kind: "play",
  state: {
    path: [{ screen, motion: "none" }],
    over: [],
    motion: "none",
    back: false,
    memory: {},
  },
});
export const PLAYED_HOME = playedFrom("home.html");
export const PLAYED_HOME_PHONE = playedFrom("home-phone.html");

/** How long the stand-in Mate takes to fetch an open font: long enough to see the line wait. */
const OPEN_FONT_FETCH_MS = 1400;

const OPEN_FONTS = [
  { id: "fraunces", family: "Fraunces", category: "serif", weights: [100, 400, 900], italic: true },
  {
    id: "cormorant-garamond",
    family: "Cormorant Garamond",
    category: "serif",
    weights: [300, 400, 500, 600, 700],
    italic: true,
  },
  { id: "gabarito", family: "Gabarito", category: "display", weights: [400, 700], italic: false },
];

/** The shop's own code beside the design: its stylesheet's theme, a shade apart from the design's. */
const APP_FILES: Readonly<Record<string, string>> = {
  "app/src/app.css": `@import "tailwindcss";

@theme {
  --color-brand: #24573e;
  --color-ground: #faf8f3;
  --color-ink: #1d2420;
  --radius-card: 16px;
}

.dark {
  --color-ground: #111513;
}
`,
  "app/src/reset.css": "*, ::before, ::after { box-sizing: border-box; }\n",
};

const THEME = `@theme {
  --color-brand: #2f6f4f;
  --color-brand-ink: #ffffff;
  --color-ground: #faf8f3;
  --color-card: #ffffff;
  --color-ink: #1d2420;
  --color-muted: #66706a;
  --color-line: #e5e1d7;
  --color-moss: #cfe3d3;
  --color-clay: #ecd3c4;
  --color-sand: #efe6cf;
  --radius-card: 14px;
  --font-display: "Iowan Old Style", "Palatino", Georgia, serif;
}

[data-theme="dark"] {
  --color-brand: #7cc79b;
  --color-brand-ink: #0c1a12;
  --color-ground: #121614;
  --color-card: #1a201d;
  --color-ink: #edf2ee;
  --color-muted: #9aa59f;
  --color-line: #2b332e;
  --color-moss: #2c4234;
  --color-clay: #4a3429;
  --color-sand: #433c2b;
}
`;

const BUTTON = `<template variant="solid | ghost" size="md | sm" label="Button">
  <button
    class="inline-flex items-center justify-center gap-2 rounded-full font-medium data-[variant=solid]:bg-brand data-[variant=solid]:text-brand-ink data-[variant=ghost]:border data-[variant=ghost]:border-line data-[variant=ghost]:text-ink data-[size=md]:h-11 data-[size=md]:px-5 data-[size=md]:text-sm data-[size=sm]:h-9 data-[size=sm]:px-4 data-[size=sm]:text-sm"
    data-variant="{variant}"
    data-size="{size}"
  ><slot>{label}</slot></button>
</template>
`;

const NAV = `<template active="shop">
  <header class="flex h-16 items-center gap-10 border-b border-line bg-card px-10">
    <a class="font-display text-xl text-ink">Fernwood</a>
    <nav class="flex gap-6 text-sm text-muted">
      <a>Shop</a>
      <a>Care guides</a>
      <a>Gifts</a>
    </nav>
    <div class="ml-auto flex items-center gap-3"><slot name="actions"></slot></div>
  </header>
</template>
`;

const HERO = `<template>
  <section class="grid grid-cols-2 items-center gap-16">
    <div class="flex flex-col gap-6">
      <h1 class="font-display text-6xl leading-[1.05] text-ink">Breakfast at <em class="text-brand">Ida's</em>.<br />Every weekend.</h1>
      <p class="max-w-md text-lg leading-8 text-muted">Fresh bread from <strong>eight</strong>, coffee until the pot is empty.</p>
      <div class="flex items-center gap-5">
        <x-button>Reserve a table</x-button>
        <a class="inline-flex items-center gap-2 font-medium text-brand" href="#menu"><svg class="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8h10M9 4l4 4-4 4" /></svg> See the menu</a>
      </div>
    </div>
    <div class="aspect-[5/6] rounded-card bg-gradient-to-br from-moss to-sand"></div>
  </section>
</template>
`;

/** Two components drawn alike, to be combined as one with a variant each. */
const BADGE_NEW = `<template>
  <span class="inline-flex h-6 items-center rounded-full bg-moss px-2.5 text-xs font-medium text-white">New</span>
</template>
`;
const BADGE_SALE = `<template>
  <span class="inline-flex h-6 items-center rounded-full bg-clay px-2.5 text-xs font-medium text-ink">Sale</span>
</template>
`;

const PRICE = `<template amount="24" note="">
  <span class="inline-flex items-baseline gap-2"><span class="font-medium text-ink">€{amount}</span><span class="text-xs text-muted">{note}</span></span>
</template>
`;

const PRODUCT_CARD = `<template name="Plant" price="24" tone="moss | clay | sand">
  <article class="flex flex-col gap-3">
    <div class="aspect-[4/5] rounded-card data-[tone=moss]:bg-moss data-[tone=clay]:bg-clay data-[tone=sand]:bg-sand" data-tone="{tone}"></div>
    <div class="flex items-baseline justify-between gap-3">
      <h3 class="text-sm font-medium text-ink">{name}</h3>
      <x-price amount="{price}"></x-price>
    </div>
  </article>
</template>
`;

const HOME = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ground font-sans text-ink">
  <x-nav active="shop">
    <x-button slot="actions" variant="ghost" size="sm">Sign in</x-button>
    <x-button slot="actions" size="sm">Cart (2)</x-button>
  </x-nav>
  <main class="mx-auto flex max-w-6xl flex-col gap-24 px-10 py-20">
    <section class="grid grid-cols-2 items-center gap-16" data-name="Hero">
      <div class="flex flex-col gap-6">
        <p class="text-sm font-medium tracking-wide text-brand uppercase">Spring arrivals</p>
        <h1 class="font-display text-6xl leading-[1.05] text-ink">Plants that settle in and stay.</h1>
        <p class="max-w-md text-lg leading-8 text-muted">Grown slowly in our greenhouse, potted in clay and sent with a care card written for your room.</p>
        <div class="flex gap-3">
          <x-button data-go="product.html">Shop the season</x-button>
          <x-button variant="ghost">Find your plant</x-button>
        </div>
      </div>
      <div class="aspect-[5/6] rounded-card bg-gradient-to-br from-moss to-sand"></div>
    </section>
    <section class="flex flex-col gap-8" data-name="Bestsellers">
      <div class="flex items-end justify-between">
        <h2 class="font-display text-3xl">Bestsellers</h2>
        <a class="text-sm text-brand">See all 48</a>
      </div>
      <div class="grid grid-cols-4 gap-6">
        <x-product-card name="Fiddle leaf fig" price="64" tone="moss"></x-product-card>
        <x-product-card name="Snake plant" price="32" tone="sand"></x-product-card>
        <x-product-card name="Terracotta pot, 18 cm" price="18" tone="clay"></x-product-card>
        <x-product-card name="Monstera" price="48" tone="moss"></x-product-card>
      </div>
    </section>
  </main>
  <footer class="border-t border-line px-10 py-10 text-sm text-muted">Fernwood Greenhouse · Free delivery over €60</footer>
</body>
`;

/** A made picture's file in the harness's design: a photo already put in the hero (`made-photo`). */
export const MADE_PHOTO_FILE = "assets/hill-at-dusk.jpg";

/**
 * Home with three empty boxes under the hero, for pictures made several at once (`made-box`);
 * with `photo`, the hero holds a picture of the design's own, for a picture's acts.
 */
function madeHome(photo: boolean): string {
  const hero = '<div class="aspect-[5/6] rounded-card bg-gradient-to-br from-moss to-sand"></div>';
  const rooms = `<section class="grid grid-cols-3 gap-6" data-name="Rooms">
      <div class="aspect-[4/3] rounded-card bg-sand/60"></div>
      <div class="aspect-[4/3] rounded-card bg-sand/60"></div>
      <div class="aspect-[4/3] rounded-card bg-sand/60"></div>
    </section>
    <section class="flex flex-col gap-8" data-name="Bestsellers">`;
  return HOME.replace(
    hero,
    photo
      ? `<img class="aspect-[5/6] w-full rounded-card object-cover" src="${MADE_PHOTO_FILE}" alt="hill at dusk" />`
      : hero,
  ).replace('<section class="flex flex-col gap-8" data-name="Bestsellers">', rooms);
}

const PRODUCT = `<!doctype html>
<title>Product</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ground font-sans text-ink">
  <x-nav>
    <x-button slot="actions" size="sm">Cart (2)</x-button>
  </x-nav>
  <main class="mx-auto grid max-w-6xl grid-cols-[1.1fr_1fr] gap-16 px-10 py-16">
    <div class="grid grid-cols-2 gap-4" data-name="Gallery">
      <div class="col-span-2 aspect-square rounded-card bg-moss"></div>
      <div class="aspect-square rounded-card bg-sand"></div>
      <div class="aspect-square rounded-card bg-clay"></div>
    </div>
    <div class="flex flex-col gap-6">
      <div class="flex gap-2"><x-badge-new></x-badge-new><x-badge-sale></x-badge-sale></div>
      <p class="text-sm text-muted">Indoor trees</p>
      <h1 class="font-display text-5xl">Fiddle leaf fig</h1>
      <x-price amount="64" note="incl. VAT"></x-price>
      <p class="leading-7 text-muted">A tall, glossy-leafed tree for bright rooms. Ours are two years old, about 90 cm, and already used to life indoors.</p>
      <div class="flex flex-col gap-3">
        <p class="text-sm font-medium">Pot</p>
        <div class="flex gap-2">
          <span class="rounded-full border border-ink px-4 py-2 text-sm">Terracotta</span>
          <span class="rounded-full border border-line px-4 py-2 text-sm text-muted">Stone</span>
          <span class="rounded-full border border-line px-4 py-2 text-sm text-muted">No pot</span>
        </div>
      </div>
      <x-button class="w-full" data-go="cart.html">Add to cart</x-button>
      <ul class="flex flex-col gap-2 border-t border-line pt-6 text-sm text-muted">
        <li>Bright, indirect light</li>
        <li>Water when the top 3 cm are dry</li>
        <li>Arrives in 2–3 days</li>
      </ul>
    </div>
  </main>
</body>
`;

const line = (
  name: string,
  detail: string,
  price: string,
  tone: string,
) => `      <li class="flex items-center gap-5 py-5">
        <div class="size-20 rounded-xl bg-${tone}"></div>
        <div class="flex flex-1 flex-col gap-1">
          <p class="font-medium">${name}</p>
          <p class="text-sm text-muted">${detail}</p>
        </div>
        <p class="font-medium">€${price}</p>
      </li>`;

const CART = `<!doctype html>
<title>Cart</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ground font-sans text-ink">
  <x-nav></x-nav>
  <main class="mx-auto grid max-w-6xl grid-cols-[1fr_380px] gap-12 px-10 py-16">
    <section class="flex flex-col gap-4">
      <h1 class="font-display text-4xl">Your cart</h1>
      <ul class="divide-y divide-line border-y border-line">
${line("Fiddle leaf fig", "Terracotta pot · 90 cm", "64", "moss")}
${line("Snake plant", "Stone pot · 60 cm", "32", "sand")}
      </ul>
    </section>
    <aside class="flex h-fit flex-col gap-4 rounded-card border border-line bg-card p-6" data-name="Summary">
      <div class="flex justify-between text-sm"><span class="text-muted">Subtotal</span><span>€96</span></div>
      <div class="flex justify-between text-sm"><span class="text-muted">Delivery</span><span>Free</span></div>
      <div class="flex justify-between border-t border-line pt-4 font-medium"><span>Total</span><span>€96</span></div>
      <x-button data-go="checkout.html" data-motion="slide">Go to checkout</x-button>
    </aside>
  </main>
</body>
`;

const field = (label: string, value: string) => `        <label class="flex flex-col gap-2 text-sm">
          <span class="text-muted">${label}</span>
          <span class="flex h-11 items-center rounded-lg border border-line bg-card px-3 text-ink">${value}</span>
        </label>`;

const CHECKOUT = `<!doctype html>
<title>Checkout</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ground font-sans text-ink">
  <x-nav></x-nav>
  <main class="mx-auto grid max-w-6xl grid-cols-[1fr_380px] gap-12 px-10 py-16">
    <form class="flex flex-col gap-10">
      <section class="flex flex-col gap-4">
        <h2 class="font-display text-2xl">Contact</h2>
${field("Email", "mira@example.com")}
      </section>
      <section class="grid grid-cols-2 gap-4" data-name="Address">
        <h2 class="col-span-2 font-display text-2xl">Delivery</h2>
${field("First name", "Mira")}
${field("Last name", "Hollis")}
${field("Street", "Linden Row 14")}
${field("City", "Utrecht")}
      </section>
      <section class="flex flex-col gap-3">
        <h2 class="font-display text-2xl">Arrives</h2>
        <div class="flex items-center justify-between rounded-lg border-2 border-brand bg-card p-4 text-sm"><span>Thursday, by courier</span><span>Free</span></div>
        <div class="flex items-center justify-between rounded-lg border border-line bg-card p-4 text-sm text-muted"><span>Tomorrow, before noon</span><span>€9</span></div>
      </section>
      <x-button>Pay €96</x-button>
    </form>
    <aside class="flex h-fit flex-col gap-3 rounded-card bg-sand/60 p-6 text-sm">
      <p class="font-medium">2 plants</p>
      <p class="text-muted">Fiddle leaf fig, Snake plant</p>
    </aside>
  </main>
</body>
`;

const HOME_PHONE = `<!doctype html>
<title>Home, phone</title>
<meta name="viewport" content="width=390" />
<body class="bg-ground font-sans text-ink">
  <header class="flex h-14 items-center justify-between border-b border-line bg-card px-5">
    <span class="font-display text-lg">Fernwood</span>
    <span class="text-sm text-brand">Cart (2)</span>
  </header>
  <section class="flex flex-col gap-4 px-5 py-8" data-name="Hero">
    <p class="text-xs font-medium tracking-wide text-brand uppercase">Spring arrivals</p>
    <h1 class="font-display text-4xl leading-tight">Plants that settle in and stay.</h1>
    <div class="aspect-[4/3] rounded-card bg-gradient-to-br from-moss to-sand"></div>
    <x-button class="w-full">Shop the season</x-button>
  </section>
  <section class="grid grid-cols-2 gap-4 px-5 pb-10">
    <x-product-card name="Fiddle leaf fig" price="64" tone="moss"></x-product-card>
    <x-product-card name="Snake plant" price="32" tone="sand"></x-product-card>
  </section>
</body>
`;

const step = (title: string, when: string, done: boolean) => `      <li class="flex gap-4">
        <span class="mt-1 size-3 shrink-0 rounded-full ${done ? "bg-brand" : "border border-line"}"></span>
        <div class="flex flex-col"><span class="${done ? "" : "text-muted"}">${title}</span><span class="text-xs text-muted">${when}</span></div>
      </li>`;

const ORDER_PHONE = `<!doctype html>
<title>Order placed, phone</title>
<meta name="viewport" content="width=390" />
<body class="bg-ground font-sans text-ink">
  <main class="flex flex-col gap-8 px-5 py-12">
    <div class="flex size-14 items-center justify-center rounded-full bg-moss text-2xl text-brand">✓</div>
    <div class="flex flex-col gap-2">
      <h1 class="font-display text-3xl">Thank you, Mira.</h1>
      <p class="text-muted">Your plants are being packed. We write when they leave the greenhouse.</p>
    </div>
    <ol class="flex flex-col gap-5 text-sm" data-name="Progress">
${step("Order placed", "Today, 10:42", true)}
${step("Packed", "Expected tomorrow", false)}
${step("On its way", "Thursday", false)}
    </ol>
    <x-button variant="ghost" class="w-full">Track delivery</x-button>
  </main>
</body>
`;

const MANIFEST = `{
  "name": "Checkout",
  "places": {
    "home.html": { "x": 0, "y": 0 },
    "product.html": { "x": 1560, "y": 0 },
    "cart.html": { "x": 3120, "y": 0 },
    "checkout.html": { "x": 4680, "y": 0 },
    "home-phone.html": { "x": 6240, "y": 0 },
    "order-phone.html": { "x": 6750, "y": 0 }
  }
}
`;

/**
 * The same six screens standing in rows, as screens a Mate drew stand: no places, a row and an
 * order each. The canvas lays them out; a screen dragged in the layers changes its row.
 */
const ROWS_MANIFEST = `{
  "name": "Checkout",
  "rows": {
    "home.html": { "at": 100, "n": 1 },
    "home-phone.html": { "at": 100, "n": 2 },
    "product.html": { "at": 100, "n": 3 },
    "cart.html": { "at": 200, "n": 1 },
    "checkout.html": { "at": 200, "n": 2 },
    "order-phone.html": { "at": 200, "n": 3 }
  }
}
`;

/**
 * Talk about the design, as its file holds it: Ana's question on the headline with Juno's answer
 * and Ben's, Juno's own note on the picture, a long one with no answer yet, one done, one by hand.
 */
const NOTES = [
  {
    id: "n1",
    text: "Could the headline be bigger than the picture? People read the words first.",
    by: "Ana",
    who: { kind: "person", id: "ana" },
    at: minutesAgo(26),
    screen: "home.html",
    x: 640,
    y: 250,
    replies: [
      {
        by: "Juno",
        who: { kind: "mate", id: "juno" },
        at: minutesAgo(24),
        text: "Trying it at 72.",
      },
      {
        by: "Ben",
        who: { kind: "person", id: "ben" },
        at: minutesAgo(4),
        text: "72 reads well on my laptop. On the phone it wraps to three lines, is that fine?",
      },
    ],
  },
  {
    id: "n2",
    text: "The picture is drawn, not a photo: say if you would rather have the greenhouse.",
    by: "Juno",
    who: { kind: "mate", id: "juno" },
    at: minutesAgo(38),
    screen: "home.html",
    x: 1180,
    y: 420,
    color: "sky",
    replies: [],
  },
  {
    id: "n3",
    text: "Free delivery over €60 should stand here too, not only in the footer.",
    by: "Mira",
    who: { kind: "person", id: "mira" },
    at: minutesAgo(130),
    screen: "cart.html",
    x: 980,
    y: 330,
    color: "rose",
    replies: [],
  },
  {
    id: "n4",
    text: "Prices in one weight everywhere.",
    by: "Ben",
    who: { kind: "person", id: "ben" },
    at: minutesAgo(1500),
    screen: "product.html",
    x: 900,
    y: 300,
    done: true,
    replies: [
      {
        by: "Juno",
        who: { kind: "mate", id: "juno" },
        at: minutesAgo(1480),
        text: "Done on all four screens.",
      },
    ],
  },
  {
    id: "n5",
    text: "Next: the gift flow.",
    by: "Kit",
    who: { kind: "person", id: "kit" },
    at: minutesAgo(200),
    screen: null,
    x: 1560,
    y: -220,
    color: "olive",
    replies: [],
  },
];

export const DESIGN_FILES: Readonly<Record<string, string>> = {
  "design.json": MANIFEST,
  "theme.css": THEME,
  "parts/button.html": BUTTON,
  "parts/nav.html": NAV,
  "parts/price.html": PRICE,
  "parts/badge-new.html": BADGE_NEW,
  "parts/badge-sale.html": BADGE_SALE,
  "parts/product-card.html": PRODUCT_CARD,
  "home.html": HOME,
  "product.html": PRODUCT,
  "cart.html": CART,
  "checkout.html": CHECKOUT,
  "home-phone.html": HOME_PHONE,
  "order-phone.html": ORDER_PHONE,
};

/** The screen the agent draws, one step at a time: each step is the whole file as it then stands. */
const ACCOUNT_PARTS = [
  `  <x-nav>
    <x-button slot="actions" size="sm">Cart (2)</x-button>
  </x-nav>`,
  `  <main class="mx-auto flex max-w-5xl flex-col gap-12 px-10 py-16">`,
  `    <div class="flex items-center gap-5">
      <div class="size-16 rounded-full bg-clay"></div>
      <div class="flex flex-col gap-1">
        <h1 class="font-display text-4xl">Hello, Mira</h1>
        <p class="text-muted">Member since March · 3 orders</p>
      </div>
    </div>`,
  `    <section class="grid grid-cols-3 gap-5" data-name="Plants at home">`,
  `      <div class="flex flex-col gap-3 rounded-card border border-line bg-card p-5"><div class="aspect-video rounded-xl bg-moss"></div><p class="font-medium">Fiddle leaf fig</p><p class="text-sm text-muted">Water on Thursday</p></div>`,
  `      <div class="flex flex-col gap-3 rounded-card border border-line bg-card p-5"><div class="aspect-video rounded-xl bg-sand"></div><p class="font-medium">Snake plant</p><p class="text-sm text-muted">Doing well</p></div>`,
  `      <div class="flex flex-col gap-3 rounded-card border border-line bg-card p-5"><div class="aspect-video rounded-xl bg-clay"></div><p class="font-medium">Calathea</p><p class="text-sm text-muted">Mist the leaves today</p></div>`,
  `    </section>`,
  `    <section class="flex items-center justify-between rounded-card bg-brand p-8 text-brand-ink" data-name="Care plan">
      <div class="flex flex-col gap-1"><p class="font-display text-2xl">Care plan</p><p class="opacity-80">A reminder before each plant needs you.</p></div>
      <span class="rounded-full bg-brand-ink/15 px-5 py-2 text-sm">On</span>
    </section>`,
  `  </main>`,
];

/** The agent's file after `count` steps; unclosed elements read closed, as HTML does. */
export function accountScreen(count: number): string {
  return `<!doctype html>
<title>Account</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ground font-sans text-ink">
${ACCOUNT_PARTS.slice(0, count).join("\n")}
</body>
`;
}
export const ACCOUNT_STEPS = ACCOUNT_PARTS.length;

export const AGENT: DesignHand & { readonly screen: string } = {
  id: "juno",
  name: "Juno",
  face: "sky",
  screen: "account.html",
  looking: false,
  words: null,
  by: "mate",
  of: null,
  copy: false,
  writing: true,
  waiting: false,
  conversation: "juno",
  alone: null,
};

// ── An in-memory design, guarded as the Mate guards its files ────────────────────────────────

export interface MemoryDesign {
  readonly files: ReadonlyMap<string, DesignText>;
  readonly hands: ReadonlyArray<DesignHand>;
}

let revisions = 0;
export const textOf = (file: string, text: string): DesignText => {
  const revision = `r${++revisions}`;
  const ids = fixtureIds(file, text, revision);
  return { file, revision, text, ...(ids === undefined ? {} : { ids }) };
};

/** The test page's Mate's place in the order: Juno, nothing heard yet. */
export const FIXTURE_ORDER = { seat: "juno", clock: 0 } as const;

export const memoryFiles = (files: Readonly<Record<string, string>>) =>
  new Map(Object.entries(files).map(([file, text]) => [file, textOf(file, text)]));

/**
 * The test page's Mate (`memoryMate`): a canvas's steps folded as every Mate folds them, answered
 * with what it took. `apply` hands the new files to the host, which makes the next source. The
 * page's `?writes=<ms>`: a busy Mate, answering every write that late.
 */
export function memoryWrite(
  current: () => ReadonlyMap<string, DesignText>,
  apply: (next: ReadonlyMap<string, DesignText>) => void,
) {
  const writes = Number(new URLSearchParams(globalThis.location?.search ?? "").get("writes"));
  return memoryMate(current, apply, {
    later: (then, ms) => setTimeout(then, ms),
    ...(writes > 0 ? { answerMs: writes } : {}),
  });
}

export const noAssets: DesignSource["assets"] = new Map();

const ASSET_TYPES: Readonly<Record<string, string>> = {
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/**
 * A harness design's pictures and fonts, kept in memory as a Mate keeps them in the design's
 * `assets/`: `put` takes a file and answers its name, `now` is the source's `assets`. Each stands
 * under a data address, which a sandboxed screen loads as it loads a Mate's (an object address of
 * this page it may not, and a font least of all). `changed` is called when one came, for the
 * source to say so. One fixture for every part that puts a file into a design.
 */
export function memoryAssets(
  changed: () => void,
  /** Files the design holds from the start, by name, as their addresses. */
  seed?: ReadonlyMap<string, string>,
): {
  readonly now: () => DesignSource["assets"];
  readonly put: DesignSource["putAsset"];
  readonly putPhoto: NonNullable<DesignSource["putPhotoFile"]>;
} {
  let assets: DesignSource["assets"] = new Map(
    [...(seed ?? [])].map(([name, url]) => [name, { revision: "seed", url }]),
  );
  let count = 0;
  const dataOf = (bytes: Uint8Array, type: string) => {
    let binary = "";
    for (let at = 0; at < bytes.length; at += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
    }
    return `data:${type};base64,${btoa(binary)}`;
  };
  return {
    now: () => assets,
    // A photo's file under its exact name, as a Mate takes it: a state there already is refused.
    putPhoto: async (file, bytes) => {
      if (file.endsWith(".webp") && assets.has(file))
        throw new Error("This state of the photo is written already");
      count += 1;
      assets = new Map(assets).set(file, {
        revision: `asset-${String(count)}`,
        url: dataOf(bytes, file.endsWith(".png") ? "image/png" : "image/webp"),
      });
      changed();
    },
    put: async (file) => {
      const name = `assets/${file.name.replace(/[^\w.-]+/gu, "-")}`;
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let at = 0; at < bytes.length; at += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
      }
      const type = file.type || ASSET_TYPES[name.split(".").at(-1)?.toLowerCase() ?? ""] || "";
      count += 1;
      assets = new Map(assets).set(name, {
        revision: `asset-${String(count)}`,
        url: `data:${type};base64,${btoa(binary)}`,
      });
      changed();
      return name;
    },
  };
}

// ── The scenes ───────────────────────────────────────────────────────────────────────────────

/** How late a slow Mate's frames answer, and how often its agent writes meanwhile. */
const SLOW_MS = 600;
const AGENT_WRITES_MS = 1500;

/** How long the agent takes between two steps of its screen. */
const STEP_MS = 650;
/** How long after the canvas comes the agent starts its new pages. */
const NEW_PAGES_AFTER_MS = 2500;

export type CanvasSceneKind =
  | "drawing"
  | "new-pages"
  | "selected"
  | "several"
  | "fonts"
  | "many"
  | "empty"
  | "away"
  | "gone"
  | "look-only"
  | "slow"
  | "slow-writes"
  | "slow-colleague"
  | "ledger"
  | "sixty-long"
  | "twelve-long"
  | "held-free"
  | "bench"
  | "row-hands"
  | "hands"
  | "rows"
  | "words"
  | "use-words"
  | "grain"
  | "tidied"
  | "notes"
  | "notes-drawing"
  | "system"
  | "system-components"
  | "system-apart"
  | "system-unread"
  | "close"
  | "bars"
  | "back-beside"
  | "helpers"
  | "theirs"
  | "opening"
  | "made-box"
  | "made-photo";

/**
 * Three pages a Mate laid out as outlines side by side, each then drawn whole in one write by a
 * helper of its own, a few seconds apart (`helpers`).
 */
const HELPER_PAGES = [
  { file: "home.html", title: "Home", face: "coral", whole: HOME },
  {
    file: "rooms.html",
    title: "Rooms",
    face: "amber",
    whole: PRODUCT.replace("<title>Product</title>", "<title>Rooms</title>"),
  },
  {
    file: "room.html",
    title: "Room",
    face: "olive",
    whole: CART.replace("<title>Cart</title>", "<title>Room</title>"),
  },
] as const;

const HELPERS_MANIFEST = `{
  "name": "Lumi",
  "places": {
    "home.html": { "x": 0, "y": 0 },
    "rooms.html": { "x": 1560, "y": 0 },
    "room.html": { "x": 3120, "y": 0 }
  }
}
`;

/**
 * With `phone=1` each helper writes its page and the page's phone twin in one write, as a script
 * that makes both does.
 */
const helperPhones = () =>
  new URLSearchParams(globalThis.location?.search ?? "").get("phone") === "1";
const phoneOf = (file: string) => file.replace(".html", "-phone.html");
const phoneWhole = (page: (typeof HELPER_PAGES)[number]) =>
  page.file === "home.html"
    ? HOME_PHONE
    : page.whole.replace("width=1440", "width=390").replace("</title>", ", phone</title>");

/** A page as a Mate's outline stands before its helper draws it: its header and empty blocks. */
const outlineOf = (title: string, width = 1440) => {
  const frame = new URLSearchParams(globalThis.location?.search ?? "").get("frame");
  // `frame=bands`: the theme came after the frame, its blocks taking the page's colours.
  const band = frame === "bands" ? ' class="bg-brand"' : "";
  return frame === "plain" || frame === "bands"
    ? // `frame=plain`: as the guide's first step has an agent write it, its blocks bare.
      `<!doctype html>
<title>${title}</title>
<meta name="viewport" content="width=${width}" />
<body>
  <header data-name="Header" style="min-height:80px"></header>
  <section data-name="Heading"${band} style="min-height:640px"></section>
  <section data-name="Content" style="min-height:900px"></section>
  <section data-name="More"${band} style="min-height:400px"></section>
</body>
`
    : `<!doctype html>
<title>${title}</title>
<meta name="viewport" content="width=${width}" />
<body class="bg-ground font-sans text-ink">
  <x-nav></x-nav>
  <section data-name="Heading" class="mx-20 my-8 h-64 rounded-3xl border border-line bg-card"></section>
  <section data-name="Content" class="mx-20 my-8 h-160 rounded-3xl border border-line bg-card"></section>
  <section data-name="More" class="mx-20 my-8 h-40 rounded-3xl border border-line bg-card"></section>
</body>
`;
};

/** Ben's page Ana deleted, with his line in it; the page an agent made under its name since. */
const BENS_MENU = HOME.replace("<title>Home</title>", "<title>Menu</title>").replace(
  "Plants that settle in and stay.",
  "Ben's menu for spring.",
);
const AGENTS_MENU = PRODUCT.replace("<title>Product</title>", "<title>Menu</title>");
const BACK_MANIFEST = `{
  "name": "Lumi",
  "rows": { "menu.html": { "at": 1, "n": 0 }, "cart.html": { "at": 1, "n": 1 } }
}
`;

/** How often a Mate tells a call's text so far. */
const WRITING_TOLD_MS = 300;

/** When each helper writes its page whole, after the canvas stands; when they start. */
const HELPERS_START_MS = 2500;
const HELPER_WRITES_MS = [5000, 8000, 11000] as const;
/** How long after the last write the turn ends. */
const HELPERS_END_MS = 6000;

/** The ledger page as a design of its own; `count` of it side by side in rows of ten. */
function ledgerFiles(count: number): Record<string, string> {
  const files: Record<string, string> = { "theme.css": LEDGER_THEME };
  const places: Record<string, { x: number; y: number }> = {};
  for (let at = 0; at < count; at += 1) {
    const file = at === 0 ? "home.html" : `home-${at + 1}.html`;
    files[file] =
      at === 0
        ? LEDGER_PAGE
        : LEDGER_PAGE.replace(/<title>([^<]*)<\/title>/u, `<title>$1 ${at + 1}</title>`);
    places[file] = { x: (at % 10) * 1560, y: Math.floor(at / 10) * 5200 };
  }
  files["design.json"] = `${JSON.stringify({ name: "Hearth Mutual", places }, null, 2)}\n`;
  return files;
}

/**
 * `hands`: real, laid-out pages for a Figma hand: Book (sections, a list of three steps, a form
 * with a field and a list to pick from), Prices (a table of prices, a card used three times from a
 * component, a grid of flex rows, a photo, an icon, a link with words, words over two lines, sizes
 * in percent, at least and at most) and its phone page beside it; the shop's theme, parts and dark
 * theme.
 */
function handsFiles(): Record<string, string> {
  const step = (n: number, title: string, words: string) =>
    `      <li class="col-span-4 flex flex-col gap-2 rounded-card bg-card p-6"><span class="text-sm text-muted">${String(n)}</span><h3 class="font-display text-2xl">${title}</h3><p class="text-muted">${words}</p></li>`;
  const row = (name: string, size: string, price: string) =>
    `        <tr class="border-b border-line"><td class="py-3">${name}</td><td class="py-3 text-muted">${size}</td><td class="py-3 text-right font-medium">€${price}</td></tr>`;
  const book = `<!doctype html>
<title>Book</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ground font-sans text-ink">
  <x-nav></x-nav>
  <main class="mx-auto flex max-w-6xl flex-col gap-16 px-10 py-16">
    <section class="flex flex-col gap-4 py-12" data-name="Hurts">
      <h1 class="font-display text-5xl">Tell us what hurts.</h1>
      <p class="max-w-xl leading-7 text-muted">Pick a day to drop it off. We text you back the same working day to confirm.</p>
    </section>
    <section class="flex flex-col gap-6 py-12" data-name="What happens next">
      <h2 class="font-display text-3xl">What happens next</h2>
      <ol class="mt-8 grid grid-cols-12 gap-6">
${step(1, "You drop it off", "Any weekday between nine and six.")}
${step(2, "We confirm", "A text the same day with a price.")}
${step(3, "You ride home", "Most fixes are done in two days.")}
      </ol>
    </section>
    <form class="grid grid-cols-2 gap-4 rounded-card bg-card p-8" data-name="Booking">
      <label class="flex flex-col gap-2 text-sm"><span class="text-muted">Name</span><input class="h-11 rounded-lg border border-line px-3" value="Mira" /></label>
      <label class="flex flex-col gap-2 text-sm"><span class="text-muted">Day</span><select class="h-11 rounded-lg border border-line px-3"><option>Monday</option><option>Tuesday</option></select></label>
    </form>
  </main>
</body>
`;
  const prices = `<!doctype html>
<title>Prices</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ground font-sans text-ink">
  <x-nav></x-nav>
  <main class="mx-auto flex max-w-6xl flex-col gap-16 px-10 py-16">
    <section class="grid grid-cols-[1fr_1fr] gap-12" data-name="Intro">
      <div class="flex flex-col gap-4">
        <h1 class="font-display text-5xl">Prices that stay put, all year round, for every plant we grow</h1>
        <a class="text-brand underline" href="product.html">See the plants</a>
        <svg class="size-6 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" data-name="Leaf"><path d="M4 20c8 0 16-8 16-16C12 4 4 12 4 20z" /></svg>
      </div>
      <img class="aspect-[3/2] w-full rounded-card object-cover" src="${CLOSE_PHOTO}" alt="A green hill under a blue sky" />
    </section>
    <section class="flex flex-col gap-4" data-name="Table">
      <h2 class="font-display text-3xl">Price list</h2>
      <table class="w-full text-sm">
        <thead><tr class="border-b border-line text-left text-muted"><th class="w-1/2 py-3">Plant</th><th class="py-3">Size</th><th class="py-3 text-right">Price</th></tr></thead>
        <tbody>
${row("Fiddle leaf fig", "90 cm", "64")}
${row("Snake plant", "60 cm", "32")}
${row("Terracotta pot", "18 cm", "18")}
        </tbody>
      </table>
    </section>
    <section class="grid grid-cols-3 gap-6" data-name="Cards">
      <x-product-card name="Fiddle leaf fig" price="64" tone="moss"></x-product-card>
      <x-product-card name="Snake plant" price="32" tone="sand"></x-product-card>
      <x-product-card name="Monstera" price="48" tone="clay"></x-product-card>
    </section>
    <section class="grid grid-cols-2 gap-6" data-name="Rows">
      <div class="flex items-center gap-4 rounded-card bg-card p-6"><div class="size-12 rounded-full bg-moss"></div><div class="flex flex-col gap-1"><p class="font-medium">Delivery</p><p class="text-sm text-muted">Free over €60</p></div></div>
      <div class="flex items-center gap-4 rounded-card bg-card p-6"><div class="size-12 rounded-full bg-clay"></div><div class="flex flex-col gap-1"><p class="font-medium">Returns</p><p class="text-sm text-muted">Thirty days</p></div></div>
      <div class="h-24 w-[50%] min-w-[200px] max-w-[480px] rounded-card bg-sand" data-name="Sized"></div>
    </section>
  </main>
</body>
`;
  const phone = `<!doctype html>
<title>Prices, phone</title>
<meta name="viewport" content="width=390" />
<body class="bg-ground font-sans text-ink">
  <main class="flex flex-col gap-8 px-5 py-10">
    <h1 class="font-display text-3xl">Prices that stay put</h1>
    <x-product-card name="Fiddle leaf fig" price="64" tone="moss"></x-product-card>
  </main>
</body>
`;
  return {
    ...Object.fromEntries(
      Object.entries(DESIGN_FILES).filter(
        ([file]) => !file.endsWith(".html") || file.startsWith("parts/"),
      ),
    ),
    "design.json": `${JSON.stringify({ name: "Hands", places: { "book.html": { x: 0, y: 0 }, "prices.html": { x: 1560, y: 0 }, "prices-phone.html": { x: 3120, y: 0 } } }, null, 2)}\n`,
    "book.html": book,
    "prices.html": prices,
    "prices-phone.html": phone,
  };
}

/**
 * An empty bench to play the everyday acts on: Home, 1440 × 900, three grey boxes standing free
 * at 122, 504 and 886 px, 345 px down, 316 × 270 each.
 */
function benchFiles(): Record<string, string> {
  const box = (left: number, at: number) =>
    `  <div data-name="Box ${String(at)}" class="absolute top-[345px] left-[${String(left)}px] h-[270px] w-[316px] bg-line"></div>\n`;
  return {
    "theme.css": LEDGER_THEME,
    "home.html": `<title>Home</title>\n<meta name="viewport" content="width=1440, height=900" />\n<body class="relative bg-paper">\n${box(122, 1)}${box(504, 2)}${box(886, 3)}</body>\n`,
    "design.json": `${JSON.stringify({ name: "Bench", places: { "home.html": { x: 0, y: 0 } } }, null, 2)}\n`,
  };
}

/**
 * A page of the rows a hand pulls items in and pads (Jobs, 1440 wide): a section padded two ways
 * (`py-16 px-20`) round a list of three in a grid of twelve columns; a flex row of three unequal,
 * a column, a wrapping row, two rows of a grid, and a row right to left.
 */
function rowHandsFiles(): Record<string, string> {
  const items = (name: string, classes: ReadonlyArray<string>) =>
    classes
      .map(
        (one, at) =>
          `      <div data-name="${name} ${String(at + 1)}" class="${one} bg-line p-4">${name} ${String(at + 1)}</div>\n`,
      )
      .join("");
  const section = (name: string, classes: string, inner: string, more = "") =>
    `  <section data-name="${name}"${more} class="${classes}">\n${inner}  </section>\n`;
  const grid = ["One", "Two", "Three"]
    .map(
      (word) =>
        `      <li data-name="${word}" class="col-span-4 bg-line p-6"><h3 class="text-xl">${word}</h3></li>\n`,
    )
    .join("");
  const body = [
    section(
      "Jobs",
      "bg-surface py-16 px-20",
      `    <h2 class="text-3xl font-semibold">Jobs</h2>\n    <ol data-name="Grid" class="mt-8 grid grid-cols-12 gap-6">\n${grid}    </ol>\n`,
    ),
    section("Row", "flex gap-6 px-20 py-4", items("Row", ["w-[200px]", "w-[320px]", "w-[120px]"])),
    section(
      "Column",
      "flex w-[520px] flex-col gap-4 px-20 py-4",
      items("Column", ["h-10", "h-10", "h-10"]),
    ),
    section(
      "Wrap",
      "flex w-[760px] flex-wrap gap-6 px-20 py-4",
      items("Wrap", Array(5).fill("w-[220px]")),
    ),
    section("Two rows", "grid grid-cols-3 gap-6 px-20 py-4", items("Cell", Array(6).fill("h-12"))),
    section(
      "Right to left",
      "flex gap-6 px-20 py-4",
      items("Rtl", ["w-[200px]", "w-[320px]", "w-[120px]"]),
      ' dir="rtl"',
    ),
  ].join("");
  return {
    "theme.css": LEDGER_THEME,
    "rows.html": `<title>Jobs</title>\n<meta name="viewport" content="width=1440" />\n<body class="bg-paper">\n${body}</body>\n`,
    "design.json": `${JSON.stringify({ name: "Rows", places: { "rows.html": { x: 0, y: 0 } } }, null, 2)}\n`,
  };
}

/**
 * The ledger opening on a hero that clips what it holds, a picture in its flow and a group placed
 * freely over it (a headline, its words and two buttons, 64 px in), a list whose rows only stand round a link each, and
 * sections under them that stand on their own ground: what is held and pulled down out of the hero
 * stays in sight in front of all of them; a link moved, copied or taken away takes its row.
 */
function heldFreeFiles(): Record<string, string> {
  const files = ledgerFiles(1);
  const hero = `<section data-name="Hero" class="relative h-[560px] overflow-hidden bg-surface">
      <div data-name="Picture" class="h-full bg-[linear-gradient(160deg,var(--color-surface),var(--color-line))]"></div>
      <div data-name="Group" class="absolute top-[64px] left-[64px] flex w-[640px] flex-col gap-5">
        <h1 class="font-display text-[64px] leading-[1.02] font-semibold">Your pension, kept plain.</h1>
        <p class="mt-7 text-[17px] text-muted">What you hold, what it may grow to, and what to do next.</p>
        <div class="flex gap-3"><a class="bg-ink px-5 py-3 text-paper">See your pot</a><a class="border border-ink px-5 py-3">Ask a question</a></div>
      </div>
    </section>
    <section data-name="Repairs" class="relative grid grid-cols-[1fr_2fr] gap-12 bg-paper py-16">
      <div data-name="Text block">
        <h2 class="font-display text-[40px] leading-tight font-semibold">Most things are done the same day</h2>
        <p class="mt-4 text-muted">Ask before noon and these are done by the evening.</p>
      </div>
      <ul class="flex flex-col border-t border-ink">
        <li><a class="grid grid-cols-[1fr_auto] gap-6 border-b border-line py-4"><div><h3 class="text-[20px] font-semibold">Statement copy</h3><p class="text-muted">While you wait</p></div><div class="text-[20px]">Free</div></a></li>
        <li><a class="grid grid-cols-[1fr_auto] gap-6 border-b border-line py-4"><div><h3 class="text-[20px] font-semibold">Address change</h3><p class="text-muted">Same day</p></div><div class="text-[20px]">Free</div></a></li>
        <li><a class="grid grid-cols-[1fr_auto] gap-6 border-b border-line py-4"><div><h3 class="text-[20px] font-semibold">Transfer in</h3><p class="text-muted">Ten days</p></div><div class="text-[20px]">£0</div></a></li>
      </ul>
    </section>
`;
  files["home.html"] = files["home.html"]!.replaceAll(
    /<section data-name="([^"]*)" class="/gu,
    '<section data-name="$1" class="relative bg-paper ',
  ).replace(/(<main [^>]*>\n)/u, `$1    ${hero}`);
  return files;
}

/**
 * A design laid in rows as Tidy up lays it: nine screens (two with a phone screen), Home with three
 * versions under it, and a page of the app with no screen, in the flow after the rest.
 */
function tidiedFiles(): Record<string, string> {
  const titled = (text: string, title: string) =>
    text.replace(/<title>[^<]*<\/title>/u, `<title>${title}</title>`);
  const screens: Array<[string, string, string]> = [
    ["home.html", HOME, "Home"],
    ["home-phone.html", HOME_PHONE, "Home, phone"],
    ["checkout.html", CHECKOUT, "Checkout"],
    ["parcel.html", CART, "Your parcel"],
    ["roastery.html", PRODUCT, "The roastery"],
    ["roastery-phone.html", HOME_PHONE, "The roastery, phone"],
    ["beans.html", PRODUCT, "The bean list"],
    ["gift.html", CART, "Gift a parcel"],
    ["account.html", CHECKOUT, "Your account"],
  ];
  const out: Record<string, string> = Object.fromEntries(
    Object.entries(DESIGN_FILES).filter(([file]) => file.includes("/") || !file.endsWith(".html")),
  );
  for (const [file, text, title] of screens) out[file] = titled(text, title);
  for (const n of [2, 3, 4]) out[`home.v${n}.html`] = titled(HOME, `Home · ${n}`);
  out["design.json"] = `${JSON.stringify(
    {
      name: "Slow Post",
      rows: Object.fromEntries(screens.map(([file], n) => [file, { at: 1, n }])),
      live: [{ id: "app", service: "app", path: "/", width: 1440, height: 900 }],
    },
    null,
    2,
  )}\n`;
  return out;
}

/**
 * The six screens with a theme that takes its two faces from another site, as nearly every design a
 * Mate draws does: Fraunces for its headings, Figtree for the rest.
 */
/** Each page with the photo at its top; the files as they are without one. */
const withPhoto = (files: Record<string, string>, photo: string | null): Record<string, string> =>
  photo === null
    ? files
    : Object.fromEntries(
        Object.entries(files).map(([file, text]) => [
          file,
          file.endsWith(".html")
            ? text.replace(
                /(<body[^>]*>)/u,
                `$1\n  <img src="${photo.replaceAll('"', "&quot;")}" alt="" class="block h-64 w-full object-cover">`,
              )
            : text,
        ]),
      );

/**
 * The design as one whose faces and pictures come late (`opening`): `?face=` the sheet its theme
 * imports its two faces from in place of theirs, every page's words set in them and Home's long
 * heading too; `?tall=` a picture on Home whose markup says it is far taller than it is;
 * `?screen=1` Home's body at least as tall as its viewport (`min-h-screen`); `?theme=none` no theme
 * at all, `?theme=plain` one that imports nothing.
 */
const withLate = (
  files: Record<string, string>,
  asked: URLSearchParams,
): Record<string, string> => {
  const face = asked.get("face");
  const tall = asked.get("tall");
  let home = files["home.html"] ?? "";
  if (asked.get("screen") === "1")
    home = home.replace(/<body class="/u, '<body class="min-h-screen ');
  if (tall !== null)
    home = home.replace(
      /(<body[^>]*>)/u,
      `$1\n  <img src="${tall.replaceAll('"', "&quot;")}" alt="" width="1440" height="4000" class="block h-auto w-full">`,
    );
  if (face !== null)
    home = home.replace(
      /(<body[^>]*>)/u,
      `$1\n  <h1 class="p-12 font-display text-7xl leading-tight">Every page stands at the height it holds once its faces and its pictures are in, and never at one it held before they came</h1>`,
    );
  const theme = asked.get("theme");
  if (theme === "none")
    return {
      ...Object.fromEntries(Object.entries(files).filter(([file]) => file !== "theme.css")),
      "home.html": home,
    };
  if (theme === "plain")
    return { ...files, "home.html": home, "theme.css": DESIGN_FILES["theme.css"]! };
  return {
    ...files,
    "home.html": home,
    ...(face === null
      ? {}
      : {
          "theme.css": (files["theme.css"] ?? "").replace(
            /@import url\("https:\/\/fonts\.googleapis\.com[^"]*"\);/u,
            `@import url("${face}");`,
          ),
        }),
  };
};

function fontsFiles(): Record<string, string> {
  const theme = DESIGN_FILES["theme.css"]!.replace(
    /--font-display:[^;]*;/u,
    '--font-display: "Fraunces", serif;\n  --font-sans: "Figtree", sans-serif;',
  ).replace(
    /^/u,
    '@import url("https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600&family=Fraunces:opsz,wght@9..144,400;9..144,600&display=swap");\n',
  );
  return { ...DESIGN_FILES, "theme.css": theme };
}

/**
 * A page to look at close up: words large and small, an icon, a border, a gradient, a shadow and
 * a photo, with the phone's home beside it.
 */
const CLOSE_PAGE = `<!doctype html>
<title>Up close</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ground font-sans text-ink">
  <main class="mx-auto flex max-w-6xl flex-col gap-12 px-10 py-16">
    <section class="grid grid-cols-2 items-center gap-12" data-name="Hero">
      <div class="flex flex-col gap-5">
        <p class="flex items-center gap-2 text-xs font-medium tracking-wide text-brand uppercase">
          <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" /><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" /></svg>
          Grown in Fernwood
        </p>
        <h1 class="font-display text-7xl leading-[1.02]">Ferns for the quiet corner.</h1>
        <p class="max-w-md text-[11px] leading-4 text-muted">Small print: each fern is potted in clay, watered on Mondays and sent with a care card written by Mira.</p>
        <div class="flex gap-3">
          <x-button>Shop ferns</x-button>
          <x-button variant="ghost">Care guide</x-button>
        </div>
      </div>
      <img class="aspect-[3/2] w-full rounded-card object-cover shadow-xl" src="${CLOSE_PHOTO}" alt="A green hill under a blue sky" />
    </section>
    <section class="grid grid-cols-3 gap-6" data-name="Cards">
      <div class="rounded-card border border-line bg-card p-6 shadow-md">
        <h2 class="font-display text-2xl">Maidenhair</h2>
        <p class="mt-2 text-sm text-muted">Fine leaves on black stems.</p>
      </div>
      <div class="rounded-card bg-gradient-to-br from-moss via-sand to-clay p-6">
        <h2 class="font-display text-2xl">Bird's nest</h2>
        <p class="mt-2 text-sm text-muted">Wide, glossy fronds.</p>
      </div>
      <div class="rounded-card border-2 border-brand p-6">
        <h2 class="font-display text-2xl">Staghorn</h2>
        <p class="mt-2 text-sm text-muted">Grows on a board.</p>
      </div>
    </section>
  </main>
</body>
`;

/** The page to look at close up, with the phone's home beside it. */
function closeFiles(): Record<string, string> {
  return {
    ...Object.fromEntries(
      Object.entries(DESIGN_FILES).filter(
        ([file]) => file.includes("/") || !file.endsWith(".html"),
      ),
    ),
    "close.html": CLOSE_PAGE,
    "home-phone.html": DESIGN_FILES["home-phone.html"]!,
    "design.json": `${JSON.stringify(
      {
        name: "Fernwood",
        places: { "close.html": { x: 0, y: 0 }, "home-phone.html": { x: 1520, y: 0 } },
      },
      null,
      2,
    )}\n`,
  };
}

/** Sixty screens: the six, ten times over, in rows. */
function manyFiles(): Record<string, string> {
  const screens = Object.entries(DESIGN_FILES).filter(
    ([file]) => !file.includes("/") && file.endsWith(".html"),
  );
  const out: Record<string, string> = { ...DESIGN_FILES };
  const places: Record<string, { x: number; y: number }> = {};
  for (const [file] of screens) delete out[file];
  for (let row = 0; row < 10; row += 1) {
    let x = 0;
    for (const [file, text] of screens) {
      const name = `${file.replace(".html", "")}-${row + 1}.html`;
      out[name] = text.replace(/<title>([^<]*)<\/title>/u, `<title>$1 ${row + 1}</title>`);
      places[name] = { x, y: row * 2400 };
      x += file.includes("phone") ? 510 : 1560;
    }
  }
  out["design.json"] = `${JSON.stringify({ name: "Checkout", places }, null, 2)}\n`;
  return out;
}

function initialFiles(kind: CanvasSceneKind): Record<string, string> {
  switch (kind) {
    case "back-beside":
      return {
        ...Object.fromEntries(
          Object.entries(DESIGN_FILES).filter(
            ([file]) => !file.endsWith(".html") || file.startsWith("parts/"),
          ),
        ),
        "design.json": BACK_MANIFEST,
        "menu.html": BENS_MENU,
        "cart.html": CART,
      };
    case "helpers":
    case "theirs": {
      // The theme and the parts stand; the pages are the three outlines alone.
      const kept = Object.entries(DESIGN_FILES).filter(
        ([file]) => !file.endsWith(".html") || file.startsWith("parts/"),
      );
      return {
        ...Object.fromEntries(kept),
        "design.json": HELPERS_MANIFEST,
        ...Object.fromEntries(HELPER_PAGES.map((page) => [page.file, outlineOf(page.title)])),
        ...(helperPhones()
          ? Object.fromEntries(
              HELPER_PAGES.map((page) => [
                phoneOf(page.file),
                outlineOf(`${page.title}, phone`, 390),
              ]),
            )
          : {}),
      };
    }
    case "empty":
      return {
        "design.json": DESIGN_FILES["design.json"]!,
        "theme.css": DESIGN_FILES["theme.css"]!,
      };
    case "gone":
    case "opening":
      return {};
    case "fonts":
      return fontsFiles();
    case "many":
      return manyFiles();
    case "ledger":
      return ledgerFiles(1);
    case "rows":
      return { ...DESIGN_FILES, "design.json": ROWS_MANIFEST };
    case "made-box":
    case "made-photo":
      return { ...DESIGN_FILES, "home.html": madeHome(kind === "made-photo") };
    case "notes":
    case "notes-drawing":
      return {
        ...DESIGN_FILES,
        "design.json": JSON.stringify({ ...JSON.parse(ROWS_MANIFEST), notes: NOTES }, null, 2),
      };
    case "use-words": {
      // The hero as a Mate draws it: a component used on the page, a slanted word and a line
      // break in its headline.
      const from = HOME.indexOf(
        '<section class="grid grid-cols-2 items-center gap-16" data-name="Hero">',
      );
      const to = HOME.indexOf("</section>", from) + "</section>".length;
      return {
        ...DESIGN_FILES,
        "parts/hero.html": HERO,
        "home.html": `${HOME.slice(0, from)}<x-hero></x-hero>${HOME.slice(to)}`,
      };
    }
    case "words":
      // The headline's words are a variable's, with other words in the dark theme.
      return {
        ...DESIGN_FILES,
        "theme.css": THEME.replace(
          "@theme {",
          '@theme {\n  --hero-line: "Plants for every room.";',
        ).replace(
          '[data-theme="dark"] {',
          '[data-theme="dark"] {\n  --hero-line: "Plants that like the dark.";',
        ),
        "home.html": HOME.replace("<h1 ", '<h1 data-words="var(--hero-line)" '),
      };
    case "sixty-long":
      return ledgerFiles(60);
    case "twelve-long":
      return ledgerFiles(12);
    case "held-free":
      return heldFreeFiles();
    case "bench":
      return benchFiles();
    case "row-hands":
      return rowHandsFiles();
    case "hands":
      return handsFiles();
    case "grain":
      // A style's grain over the whole page, as Riso lays it: it lets every press through.
      return {
        ...DESIGN_FILES,
        "home.html": HOME.replace(
          "</body>",
          '<svg aria-hidden="true" class="pointer-events-none absolute inset-0 z-50 h-full w-full opacity-25 mix-blend-multiply"><filter id="grain"><feTurbulence baseFrequency="0.9" numOctaves="2" type="fractalNoise" /></filter><rect width="100%" height="100%" filter="url(#grain)" /></svg>\n</body>',
        ),
      };
    case "tidied":
      return tidiedFiles();
    case "close":
      return closeFiles();
    case "system":
      return { ...SYSTEM_DESIGN_FILES };
    case "system-unread":
      return { ...SYSTEM_UNREAD_FILES };
    case "system-components":
    case "system-apart":
      return { ...SYSTEM_WITH_COMPONENTS };
    default:
      return { ...DESIGN_FILES };
  }
}

/**
 * The top edge as a person's canvas has it beside a conversation: the way back, the design's
 * standing, its Share, and `people` others here (the page's address says how many, 2 by default),
 * each at a Mate of their own.
 */
function barsChrome(): Partial<DesignCanvasProps> {
  const asked = new URLSearchParams(globalThis.location?.search ?? "");
  const count = Math.max(0, Math.min(8, Number(asked.get("people") ?? "2")));
  const room = loopRoom();
  const names = ["Ana", "Ben", "Mira", "Kit", "Lea", "Ola", "Tom", "Uma"];
  for (const [at, name] of names.slice(0, count).entries())
    room.join({
      personId: name.toLowerCase(),
      called: name,
      picture: null,
      mate: { id: `mate-${String(at)}`, name: `Mate ${String(at)}`, tint: "coral" },
    });
  return {
    room: room.join({ personId: "you", called: "You", picture: null, mate: null }),
    onBack: () => {},
    sign: (
      <DesignSign
        name="Checkout"
        onStep={async () => null}
        standing={{
          word: "Not merged yet",
          line: "Merging adds it to the merged code, beside the setup.",
          step: { does: "merge", label: "Merge" },
          moving: false,
          held: false,
          listed: true,
        }}
      />
    ),
    share: (
      // As the Share press stands: an icon's room, and its word only where the canvas has room.
      <Button size="xs" variant="ghost">
        <span aria-hidden className="inline-block size-4" />
        <span className="@max-md:hidden">Share</span>
      </Button>
    ),
  };
}

/**
 * One state's canvas: its files in memory, written as the Mate writes them, and in the drawing
 * states an agent that writes its screen one step at a time once the canvas is up. Selection
 * states select once every screen has measured.
 */
export function canvasScene(
  kind: CanvasSceneKind,
  /**
   * What the Mate makes into Home's boxes now (`made-…` scenes), from its elements: each box's
   * lasting id is read once the canvas holds the page.
   */
  made: {
    readonly making?: (
      idOf: (pick: (node: ScreenNode) => boolean, nth?: number) => string | null,
    ) => ReadonlyArray<MakingBox>;
  } = {},
): DesignCanvasProps {
  let files: ReadonlyMap<string, DesignText> = memoryFiles(initialFiles(kind));
  // `opening`: the Mate answers `?answer=` ms after the canvas comes (900 by default, as one did live).
  let answered = kind !== "opening";
  // `opening&mate=late`: the project's save stands first, its Mate up at `?connect=` ms and
  // answering at `?answer=` ms (5500) with one page changed; `&lost=1` hands the canvas what a
  // panel mounted anew handed it before: nothing read between the two.
  let saved = false;
  let hands: ReadonlyArray<DesignHand> = [];
  let making: ReadonlyArray<MakingBox> = [];
  let removedBy: NonNullable<DesignSource["removedBy"]> = new Map();
  const appCode =
    kind === "system-apart"
      ? SYSTEM_APP_MOVED_FILES
      : kind === "system" || kind === "system-components"
        ? SYSTEM_APP_FILES
        : APP_FILES;
  let session: DesignSessionStore | null = null;
  // `theirs`: Ben looks at Mira; Ana's Mate, Juno, draws with its helpers and tells its hands.
  const theirs = kind === "theirs" ? loopRoom() : null;
  theirs?.join({
    personId: "ana",
    called: "Ana",
    picture: null,
    mate: { id: "p-juno", name: "Juno", tint: "coral" },
  });
  // Files put into the design (a dropped picture or font) are kept and served, as a Mate's are.
  const assets = memoryAssets(
    () => session?.getState().sync(sourceNow()),
    kind === "made-photo" ? new Map([[MADE_PHOTO_FILE, CLOSE_PHOTO]]) : undefined,
  );
  const sourceNow = (): DesignSource => ({
    path: DESIGN_PATH,
    state: saved
      ? "saved"
      : !answered
        ? "reading"
        : kind === "away"
          ? "away"
          : kind === "gone"
            ? "gone"
            : "live",
    files,
    assets: assets.now(),
    mayEdit: kind !== "look-only",
    order: FIXTURE_ORDER,
    write,
    putAsset: assets.put,
    putPhotoFile: assets.putPhoto,
    // Open fonts as a Mate finds them: three families, and a take that answers after a moment.
    findFonts: async (query) =>
      OPEN_FONTS.filter((font) => font.family.toLowerCase().includes(query.toLowerCase())),
    takeFont: (id) =>
      new Promise((resolve) => {
        const font = OPEN_FONTS.find((each) => each.id === id) ?? OPEN_FONTS[0]!;
        setTimeout(
          () =>
            resolve({
              family: font.family,
              files: [
                {
                  file: `assets/${font.id}.ttf`,
                  font: { family: font.family, weight: "100 900", style: "normal" },
                },
              ],
            }),
          OPEN_FONT_FETCH_MS,
        );
      }),
    appFiles: async (query) => Object.keys(appCode).filter((file) => file.includes(query)),
    appFile: async (file) => appCode[file] ?? null,
    hands,
    removedBy,
    making,
    ...(new URLSearchParams(globalThis.location?.search ?? "").get("writing") === "1"
      ? { writing }
      : {}),
  });
  /** A page the scripted agent wrote, named as its Mate names it: what it finds again keeps its id. */
  const agentWrote = (file: string, text: string) =>
    toldAfter(files.get(file), file, text, `r${String(++revisions)}`);
  const write = memoryWrite(
    () => files,
    (next) => {
      files = next;
      session?.getState().sync(sourceNow());
    },
  );
  /**
   * Juno, another Mate, tells its hands to the room: three helpers start reading, each draws its
   * page; Home's ends while the others go on, Rooms' moves on to Home, then all end but Juno,
   * who ends last. Its writes come as another Mate's do (`by: project`).
   */
  const theirsPlay = () => {
    if (theirs === null) return;
    const helper = (
      page: (typeof HELPER_PAGES)[number],
      over: Partial<ToldHand> = {},
    ): ToldHand => ({
      id: `c1:${page.title.toLowerCase()}`,
      screen: null,
      looking: false,
      writing: false,
      waiting: false,
      copy: false,
      helper: true,
      crewmate: null,
      ...over,
    });
    const own: ToldHand = {
      ...helper(HELPER_PAGES[0]),
      id: "c1:",
      helper: false,
      waiting: true,
    };
    const [home, rooms, room] = HELPER_PAGES;
    const wrote = (page: (typeof HELPER_PAGES)[number]) => {
      files = new Map(files).set(page.file, {
        ...agentWrote(page.file, page.whole),
        by: "project",
        who: [{ kind: "mate", id: "p-juno", name: "Juno" }],
      });
      session?.getState().sync(sourceNow());
    };
    const at = (ms: number, act: () => void) => setTimeout(act, ms);
    at(HELPERS_START_MS, () =>
      theirs.tellHands("p-juno", [
        own,
        helper(home, { step: "read" }),
        helper(rooms, { step: "read" }),
        helper(room, { step: "read" }),
      ]),
    );
    at(HELPER_WRITES_MS[0] - 600, () =>
      theirs.tellHands("p-juno", [
        own,
        helper(home, { screen: home.file, writing: true, step: "edit" }),
        helper(rooms),
        helper(room),
      ]),
    );
    at(HELPER_WRITES_MS[0], () => wrote(home));
    at(HELPER_WRITES_MS[1] - 600, () =>
      theirs.tellHands("p-juno", [
        own,
        helper(rooms, { screen: rooms.file, writing: true, step: "edit" }),
        helper(room),
      ]),
    );
    at(HELPER_WRITES_MS[1], () => wrote(rooms));
    at(HELPER_WRITES_MS[2] - 600, () =>
      theirs.tellHands("p-juno", [
        own,
        helper(rooms, { screen: home.file, step: "read" }),
        helper(room, { screen: room.file, writing: true, step: "edit" }),
      ]),
    );
    at(HELPER_WRITES_MS[2], () => wrote(room));
    at(HELPER_WRITES_MS[2] + HELPERS_END_MS / 2, () =>
      theirs.tellHands("p-juno", [{ ...own, waiting: false, step: "read" }]),
    );
    at(HELPER_WRITES_MS[2] + HELPERS_END_MS, () => theirs.tellHands("p-juno", []));
  };
  const draw = () => {
    const screen = kind === "many" ? "account-1.html" : AGENT.screen;
    hands = [{ ...AGENT, screen }];
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      files = new Map(files).set(screen, agentWrote(screen, accountScreen(step)));
      session?.getState().sync(sourceNow());
      // Done: the agent leaves the screen after its last write, as a turn ends after its tools.
      if (step >= ACCOUNT_STEPS) {
        clearInterval(timer);
        hands = [];
        session?.getState().sync(sourceNow());
      }
    }, STEP_MS);
  };
  /**
   * A turn that draws three new pages one after the other, beside what stands, and ends; it
   * starts a moment after the canvas, so a look can take the view first.
   */
  const drawPages = () => {
    const pages = ["account.html", "account-2.html", "account-3.html"];
    let step = 0;
    setTimeout(() => {
      const timer = setInterval(() => {
        const screen = pages[Math.floor(step / ACCOUNT_STEPS)];
        if (screen === undefined) {
          clearInterval(timer);
          hands = [];
          session?.getState().sync(sourceNow());
          return;
        }
        hands = [{ ...AGENT, screen }];
        files = new Map(files).set(
          screen,
          agentWrote(screen, accountScreen((step % ACCOUNT_STEPS) + 1)),
        );
        step += 1;
        session?.getState().sync(sourceNow());
      }, STEP_MS / 2);
    }, NEW_PAGES_AFTER_MS);
  };
  /**
   * The canvas's top edge full, as the page's address asks: `faces` hands at work (0 to 8), their
   * Stop or not (`stop=0`), and the notice of new pages in one of its forms (`notice`: one,
   * twelve, gone (two came, one was deleted), left, right, up, down; none), the pages a moment
   * after the canvas stands, far out of view on their side.
   */
  const bars = () => {
    const asked = new URLSearchParams(globalThis.location?.search ?? "");
    const count = Math.max(0, Math.min(8, Number(asked.get("faces") ?? "3")));
    const screens = ["home.html", "product.html", "cart.html", "checkout.html"];
    const tints = ["coral", "amber", "olive", "violet", "rose", "sand", "slate", "sky"];
    hands = Array.from({ length: count }, (_, at) => ({
      ...AGENT,
      id: `juno-${String(at)}`,
      name: at === 0 ? "Juno" : `Page ${String(at)}`,
      face: tints[at % tints.length]!,
      by: at === 0 ? ("mate" as const) : ("subagent" as const),
      of: at === 0 ? null : "Juno",
      ofFace: "sky",
      screen: screens[at % screens.length]!,
      writing: false,
    }));
    session?.getState().sync(sourceNow());
    const notice = asked.get("notice") ?? "right";
    if (notice === "none") return;
    const many = notice === "twelve" ? 12 : notice === "gone" ? 2 : 1;
    const far = { left: [-40000, 0], up: [0, -40000], down: [0, 40000] }[notice] ?? [40000, 0];
    setTimeout(() => {
      const manifest = JSON.parse(files.get("design.json")!.text) as {
        places: Record<string, { x: number; y: number }>;
      };
      // Ben's, from his Mate: no hand here draws them, so the view stays where it is.
      const bens = (file: string, text: string): DesignText => ({
        ...agentWrote(file, text),
        by: "project",
        who: [{ kind: "person", id: "ben", name: "Ben" }],
      });
      let next = new Map(files);
      for (let at = 0; at < many; at += 1) {
        const file = `far-${String(at + 1)}.html`;
        manifest.places[file] = { x: far[0]! + at * 1560, y: far[1]! };
        next = next.set(file, bens(file, accountScreen(ACCOUNT_STEPS)));
      }
      next = next.set("design.json", bens("design.json", JSON.stringify(manifest, null, 2)));
      files = next;
      session?.getState().sync(sourceNow());
      if (notice !== "gone") return;
      setTimeout(() => {
        const left = new Map(files);
        left.delete("far-2.html");
        files = left;
        session?.getState().sync(sourceNow());
      }, 600);
    }, 1200);
  };
  /** The pages Juno's calls are writing now, as a Mate tells them (`writing=1`). */
  let pagesWriting: ReadonlyMap<string, PageBeingWritten> = new Map();
  const writingHeard = new Set<() => void>();
  const writing: PagesWriting = {
    now: () => ({ told: true, pages: pagesWriting }),
    hear: (listener) => {
      writingHeard.add(listener);
      return () => writingHeard.delete(listener);
    },
  };
  /**
   * A call writes `text` into `file` at a model's pace (`pace`, letters a second), told a few times
   * a second as a Mate tells it; its file is written once the call's input is whole and the call
   * ended: `done` then.
   */
  const streamWrite = (file: string, call: string, text: string, done: () => void) => {
    const pace = Number(
      new URLSearchParams(globalThis.location?.search ?? "").get("pace") ?? "300",
    );
    const began = performance.now();
    const tell = (page: PageBeingWritten) => {
      pagesWriting = new Map(pagesWriting).set(file, page);
      for (const listener of writingHeard) listener();
    };
    const timer = setInterval(() => {
      const length = Math.round(((performance.now() - began) / 1000) * pace);
      if (length < text.length) {
        tell({ call, text: text.slice(0, length), whole: false, ended: null, place: null });
        return;
      }
      clearInterval(timer);
      tell({ call, text, whole: true, ended: "written", place: null });
      setTimeout(done, 120);
    }, WRITING_TOLD_MS);
  };
  /**
   * Juno starts three helpers, one per outlined page ("Draw Lumi Rooms page"), and waits for
   * them; each writes its page whole in one write that no call of its names (a shell write), a
   * few seconds apart. Rooms' helper looks at its page first (`look=1`), as a helper may.
   */
  const helpers = (store: DesignSessionStore) => {
    const asked = new URLSearchParams(globalThis.location?.search ?? "");
    // Looked at from afar as the page's address asks (`zoom`, in per cent), all three in a row.
    const stands = store.subscribe((state) => {
      if (!state.shown || !state.screens.every((screen) => state.heights.has(screen))) return;
      stands();
      const zoom = Number(asked.get("zoom") ?? "22") / 100;
      state.setView({ zoom, x: state.insetLeft + 48, y: 140 });
    });
    const juno: DesignHand = { ...AGENT, screen: null, writing: false, waiting: true };
    const helper = (page: (typeof HELPER_PAGES)[number]): DesignHand => ({
      ...AGENT,
      id: `juno-${page.title.toLowerCase()}`,
      name: page.title,
      face: page.face,
      screen: asked.get("look") === "1" && page.file === "rooms.html" ? page.file : null,
      looking: asked.get("look") === "1" && page.file === "rooms.html",
      // `words=0`: words that name no page, so nothing says where a helper writes until it has.
      words: asked.get("words") === "0" ? "Draw a page of Lumi" : `Draw Lumi ${page.title} page`,
      by: "subagent",
      of: "Juno",
      ofFace: "sky",
      writing: false,
    });
    // `think=N`: Juno thinks N seconds first, at work but on no page, before its helpers start.
    const thinks = Number(asked.get("think") ?? "0") * 1000;
    if (thinks > 0) {
      setTimeout(() => {
        hands = [{ ...juno, waiting: false }];
        session?.getState().sync(sourceNow());
      }, HELPERS_START_MS / 2);
    }
    setTimeout(() => {
      // Each reads first (its guide, the theme), then thinks until it writes.
      hands = [juno, ...HELPER_PAGES.map((page) => ({ ...helper(page), step: "read" }))];
      session?.getState().sync(sourceNow());
      setTimeout(() => {
        hands = hands.map((hand) => {
          if (hand.by !== "subagent") return hand;
          const { step: _read, ...thinking } = hand;
          return thinking;
        });
        session?.getState().sync(sourceNow());
      }, 1500);
      // `reads=1`: each reads a part of its own page first, as its call says: Home the lines of
      // its Content block, Rooms the block a look waits on, Room the menu's component.
      if (asked.get("reads") !== "1") return;
      const places: ReadonlyArray<NonNullable<DesignHand["reading"]>> = [
        { kind: "lines", first: 7, last: 7 },
        { kind: "selector", selector: '[data-name="More"]' },
        { kind: "part", part: "nav" },
      ];
      setTimeout(() => {
        hands = hands.map((hand) => {
          const at = HELPER_PAGES.findIndex((page) => hand.id === helper(page).id);
          const page = HELPER_PAGES[at];
          return page === undefined
            ? hand
            : { ...hand, screen: page.file, step: "read", reading: places[at]! };
        });
        session?.getState().sync(sourceNow());
      }, 1600);
    }, HELPERS_START_MS + thinks);
    // `writing=1`: each page is told as its call writes it, the file written at its end; `new=1`:
    // into a page of a new name, which the design does not hold yet.
    const streams = asked.get("writing") === "1";
    const fresh = asked.get("new") === "1";
    for (const [at, page] of HELPER_PAGES.entries()) {
      setTimeout(() => {
        const pages: Array<[string, string]> = [
          [fresh ? page.file.replace(".html", "-new.html") : page.file, page.whole],
        ];
        if (helperPhones()) pages.push([phoneOf(page.file), phoneWhole(page)]);
        if (streams) {
          for (const [file, text] of pages)
            streamWrite(file, `${page.file}-call`, text, () => {
              files = new Map(files).set(file, agentWrote(file, text));
              session?.getState().sync(sourceNow());
            });
          return;
        }
        const next = new Map(files);
        for (const [file, text] of pages) next.set(file, agentWrote(file, text));
        files = next;
        session?.getState().sync(sourceNow());
      }, HELPER_WRITES_MS[at]! + thinks);
    }
    setTimeout(
      () => {
        hands = [];
        session?.getState().sync(sourceNow());
      },
      HELPER_WRITES_MS[HELPER_WRITES_MS.length - 1]! +
        HELPERS_END_MS +
        thinks +
        // Streamed, the last page's call takes its length at the model's pace first.
        (streams
          ? (Math.max(...HELPER_PAGES.map((page) => page.whole.length)) /
              Number(asked.get("pace") ?? "300")) *
            1000
          : 0),
    );
  };
  /**
   * Ana deleted Ben's Menu and an agent made a new page under its name: Ben's canvas offers his
   * back (`answerOffer`).
   */
  const backBeside = (store: DesignSessionStore) => {
    const asked = new URLSearchParams(globalThis.location?.search ?? "");
    // `new=before`: the agent's page comes after the canvas offered Ben's back; `new=after`
    // (the rest): before the offer; `gone=0`: in the same moment as the deletion, never seen gone.
    const late = asked.get("new") === "before";
    const agents = () => {
      // A new make: none of its elements are those of Ben's page.
      files = new Map(files).set("menu.html", textOf("menu.html", AGENTS_MENU));
      session?.getState().sync(sourceNow());
    };
    // Ben changes his heading by hand.
    setTimeout(() => {
      store.getState().changeDesign({
        files: [
          {
            file: "menu.html",
            apply: (text) => text?.replace("Ben's menu for spring.", "Ben's menu, by hand."),
            refused: "",
          },
        ],
      });
    }, 1200);
    // Ana deletes the page from her canvas: the Mate says her hand took it.
    setTimeout(() => {
      const left = new Map(files);
      left.delete("menu.html");
      files = left;
      removedBy = new Map([["menu.html", { who: [{ kind: "person", id: "ana", name: "Ana" }] }]]);
      if (asked.get("gone") === "0") agents();
      else session?.getState().sync(sourceNow());
    }, 2600);
    if (asked.get("gone") !== "0") setTimeout(agents, late ? 7000 : 3000);
  };
  // The boxes being made into, by their lasting ids, once the page is read.
  const makeInto = (store: DesignSessionStore) => {
    const build = made.making;
    if (build === undefined) return;
    const unsubscribe = store.subscribe((state) => {
      const tree = state.tree("home.html");
      if (!tree) return;
      unsubscribe();
      const nodes = [...tree.nodes.values()];
      // Lasting ids stand in the file in document order (the body's own aside), as every Mate
      // names them.
      const order = nodes
        .filter((node) => node.id !== tree.body)
        .toSorted((a, b) => a.range[0] - b.range[0])
        .map(({ id }) => id);
      const ids = state.files.get("home.html")?.ids ?? [];
      making = build((pick, nth = 0) => {
        const node = nodes.filter(pick)[nth];
        return node === undefined ? null : (ids[order.indexOf(node.id)] ?? null);
      });
      state.sync(sourceNow());
    });
  };
  const select = (store: DesignSessionStore) => {
    const unsubscribe = store.subscribe((state) => {
      if (!state.screens.every((s) => state.heights.has(s))) return;
      unsubscribe();
      const tree = state.tree("home.html");
      if (!tree) return;
      const nodes = [...tree.nodes.values()];
      const picked =
        kind === "selected" || kind === "words"
          ? nodes.filter((n) => n.tag === "h1").slice(0, 1)
          : kind === "made-box"
            ? nodes.filter((n) => n.attributes.get("class")?.includes("aspect-[5/6]")).slice(0, 1)
            : kind === "made-photo"
              ? nodes.filter((n) => n.tag === "img").slice(0, 1)
              : nodes.filter((n) => n.tag === "x-product-card");
      setTimeout(() => {
        store
          .getState()
          .select({ kind: "nodes", screen: "home.html", nodes: picked.map((n) => n.id) });
        // A first view never zooms past 100 %.
        store.getState().fitSelection({ upTo: 1 });
      }, 300);
      // A made scene's card opens with the canvas: the box it fills stands beside it.
      if (kind === "made-box" || kind === "made-photo")
        setTimeout(() => store.getState().fitSelection({ upTo: 0.6 }), 1500);
    });
  };
  /**
   * A Mate busy drawing: every frame answers its questions late, and Juno writes a line at the
   * top of Home again and again, so the elements a hand holds change their names meanwhile.
   * `always` (`slow-writes`): Juno writes on her beat even while a question is out, so an answer
   * comes about a page that has changed since; `colleague` (`slow-colleague`): Mira does, as a
   * person's steps come.
   */
  const slow = (store: DesignSessionStore, always = false, colleague = false) => {
    const frame = store.getState().frame;
    // As a frame busy drawing: it answers late, about its page as it stands when it answers. The
    // agent holds its writes while one is on its way (`slow`), or writes on its beat (`slow-writes`).
    let asking = 0;
    const late = <T,>(answer: () => Promise<T>) => {
      asking += 1;
      return new Promise<void>((resolve) => setTimeout(resolve, SLOW_MS))
        .then(answer)
        .finally(() => {
          asking -= 1;
        });
    };
    store.setState({
      frame: (screen) => {
        const port = frame(screen);
        return port
          ? {
              ...port,
              hit: (point) => late(() => port.hit(point)),
              looks: (nodes, options) => late(() => port.looks(nodes, options)),
            }
          : null;
      },
    });
    hands = [{ ...AGENT, screen: "home.html" }];
    let count = 0;
    setInterval(() => {
      if (asking > 0 && !always) return;
      count += 1;
      const home = files.get("home.html")!.text;
      const line = `    <p class="text-sm text-muted" data-name="Juno's note">Juno's note ${count}</p>\n`;
      const without = home.replace(
        / {4}<p class="text-sm text-muted" data-name="Juno's note">[^<]*<\/p>\n/u,
        "",
      );
      const next = without.replace(/(<main[^>]*>\n)/u, `$1${count % 2 === 0 ? "" : line}`);
      if (colleague) {
        // Mira's change, as a person's step comes: ops on the page's ids, through the Mate.
        void write([personEdit(files.get("home.html")!, next, { seat: "mira", clock: count })]);
        return;
      }
      files = new Map(files).set("home.html", agentWrote("home.html", next));
      session?.getState().sync(sourceNow());
    }, AGENT_WRITES_MS);
  };
  return {
    source: sourceNow(),
    inspector: <SessionInspector />,
    // Ask stands in the bar as it does beside a conversation.
    mate: "Juno",
    // Where the view was left is kept as the panel keeps it, so a reload opens there.
    ...(kind === "opening" ? { keeps: "harness:opening" } : {}),
    ...(kind === "bars" ? barsChrome() : {}),
    ...(theirs === null
      ? {}
      : {
          room: theirs.join({
            personId: "ben",
            called: "Ben",
            picture: null,
            mate: { id: "p-mira", name: "Mira", tint: "sky" },
          }),
        }),
    // Who reads the notes: their own say You.
    ...(kind === "notes" || kind === "notes-drawing" ? { person: "Kit", personId: "kit" } : {}),
    // What a press puts in the composer, said on the canvas: the words and what the chip carries.
    onAsk: (prepared) =>
      session
        ?.getState()
        .say(
          prepared === undefined
            ? "In the composer: the design's chip"
            : `In the composer: ${prepared.words} | behind the chip: ${prepared.forMate}`,
        ),
    // Build this stands on a screen's bar as it does beside a conversation.
    onBuild: () => session?.getState().say("In the composer: Build this, for the screen selected"),
    // Stop ends the scripted agent's turn: its hand leaves.
    ...(kind === "bars" &&
    new URLSearchParams(globalThis.location?.search ?? "").get("stop") === "0"
      ? {}
      : {
          onStopHand: () => {
            hands = [];
            session?.getState().sync(sourceNow());
          },
        }),
    onSession: (store) => {
      // The canvas hands its session once; a second hand (a remount) changes nothing.
      if (session === store) return;
      session = store;
      if (
        kind === "drawing" ||
        kind === "many" ||
        kind === "sixty-long" ||
        kind === "notes-drawing"
      )
        draw();
      if (kind === "new-pages") drawPages();
      if (
        kind === "selected" ||
        kind === "several" ||
        kind === "words" ||
        kind === "made-box" ||
        kind === "made-photo"
      )
        select(store);
      makeInto(store);
      if (kind === "slow") slow(store);
      if (kind === "slow-writes") slow(store, true);
      if (kind === "slow-colleague") slow(store, true, true);
      // `?told=1`: what this canvas's Mate tells of another person's changes, as its text, is
      // played from outside (`harnessTold(file, text)`): Ana, at another canvas, through it.
      if (new URLSearchParams(globalThis.location?.search ?? "").get("told") === "1")
        Object.assign(globalThis, {
          harnessTold: (file: string, text: string) => {
            files = new Map(files).set(file, {
              ...agentWrote(file, text),
              by: "person",
              who: [{ kind: "person", id: "p-ana", name: "Ana" }],
            });
            session?.getState().sync(sourceNow());
          },
        });
      if (kind === "opening" && !answered) {
        const asked = new URLSearchParams(globalThis.location?.search ?? "");
        if (asked.get("mate") === "late") {
          const save: Record<string, string> = { ...fontsFiles(), "design.json": ROWS_MANIFEST };
          files = memoryFiles(save);
          saved = true;
          session?.getState().sync(sourceNow());
          setTimeout(
            () => {
              if (asked.get("lost") !== "1") return;
              files = memoryFiles({});
              saved = false;
              session?.getState().sync(sourceNow());
            },
            Number(asked.get("connect") ?? "1500"),
          );
          setTimeout(
            () => {
              files = memoryFiles({
                ...save,
                "home.html": save["home.html"]!.replace(
                  "</body>",
                  '  <p class="p-8 text-2xl">Drawn since the save</p>\n</body>',
                ),
              });
              saved = false;
              answered = true;
              session?.getState().sync(sourceNow());
            },
            Number(asked.get("answer") ?? "5500"),
          );
          return;
        }
        const after = Number(asked.get("answer") ?? "900");
        // `?photo=`: a photo from another site at the top of every page, as real designs have.
        const photo = asked.get("photo");
        setTimeout(() => {
          files = memoryFiles(
            withLate(withPhoto({ ...fontsFiles(), "design.json": ROWS_MANIFEST }, photo), asked),
          );
          answered = true;
          session?.getState().sync(sourceNow());
        }, after);
      }
      if (kind === "bars") bars();
      if (kind === "back-beside") backBeside(store);
      if (kind === "helpers") helpers(store);
      if (kind === "theirs") {
        theirsPlay();
        const stands = store.subscribe((state) => {
          if (!state.shown || !state.screens.every((screen) => state.heights.has(screen))) return;
          stands();
          // As the page's address asks (`zoom`, in per cent), else far out.
          const zoom =
            Number(new URLSearchParams(globalThis.location?.search ?? "").get("zoom") ?? "22") /
            100;
          state.setView({ zoom, x: state.insetLeft + 48, y: 140 });
        });
      }
    },
  };
}
