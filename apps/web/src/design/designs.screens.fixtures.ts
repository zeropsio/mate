/**
 * Three made-up designs of a made-up coffee roaster, as their files stand in a Mate's code: the
 * checkout (three screens, one a phone's, a component and a dark theme), the onboarding and the
 * pricing page. Literal files, read by `designs.fixtures.tsx`.
 */
import type { DesignText } from "@t3tools/shared/design/model";

const THEME = `@theme {
  --color-page: oklch(0.975 0.008 80);
  --color-card: oklch(0.995 0.004 80);
  --color-ink: oklch(0.24 0.02 50);
  --color-muted: oklch(0.52 0.02 55);
  --color-line: oklch(0.88 0.012 75);
  --color-brand: oklch(0.52 0.13 45);
  --color-brand-ink: oklch(0.98 0.01 80);
  --font-display: "Iowan Old Style", "Palatino Linotype", Georgia, serif;
  --font-body: ui-sans-serif, system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-page: oklch(0.19 0.012 50);
  --color-card: oklch(0.23 0.014 50);
  --color-ink: oklch(0.94 0.01 80);
  --color-muted: oklch(0.7 0.015 70);
  --color-line: oklch(0.34 0.014 55);
  --color-brand: oklch(0.7 0.12 55);
  --color-brand-ink: oklch(0.19 0.012 50);
}
`;

const BUTTON = `<template variant="solid | ghost" size="md | sm" label="Add to bag">
  <button
    class="rounded-full font-medium data-[size=md]:px-6 data-[size=md]:py-3 data-[size=sm]:px-4 data-[size=sm]:py-2 data-[size=sm]:text-sm data-[variant=solid]:bg-brand data-[variant=solid]:text-brand-ink data-[variant=ghost]:border data-[variant=ghost]:border-line"
    data-variant="{variant}" data-size="{size}"
  ><slot>{label}</slot></button>
</template>
`;

const NAV = `  <nav data-name="Nav" class="flex items-center justify-between border-b border-line px-12 py-5">
    <a class="font-display text-2xl">Hearth &amp; Hull</a>
    <div class="flex gap-8 text-sm text-muted"><a>Coffee</a><a>Brewing</a><a>Subscriptions</a><a>Journal</a></div>
    <x-button variant="ghost" size="sm" label="Bag · 2"></x-button>
  </nav>`;

const HOME = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="bg-page font-body text-ink">
${NAV}
  <section data-name="Hero" class="grid grid-cols-[1.1fr_1fr] items-end gap-16 px-12 pt-20 pb-16">
    <div>
      <p class="text-sm uppercase tracking-[0.2em] text-brand">Roasted on Tuesdays</p>
      <h1 class="mt-5 font-display text-7xl leading-[1.02]">Small lots from farms we visit every harvest.</h1>
      <p class="mt-6 max-w-md text-lg text-muted">Three coffees a season, roasted the week they ship. Ground for your brewer if you ask.</p>
      <div class="mt-9 flex gap-3"><x-button label="Shop this season"></x-button><x-button variant="ghost" label="How we buy"></x-button></div>
    </div>
    <div class="aspect-[4/5] rounded-[2rem] bg-[radial-gradient(circle_at_30%_25%,oklch(0.78_0.09_70),oklch(0.45_0.11_40)_70%)]"></div>
  </section>
  <section data-name="This season" class="grid grid-cols-3 gap-6 px-12 pb-20">
    <article class="rounded-2xl border border-line bg-card p-6"><div class="h-40 rounded-xl bg-[oklch(0.86_0.06_85)]"></div><h3 class="mt-5 font-display text-2xl">Kiamabara</h3><p class="text-sm text-muted">Kenya · blackcurrant, raw sugar</p><p class="mt-4 text-lg">€18 · 250 g</p></article>
    <article class="rounded-2xl border border-line bg-card p-6"><div class="h-40 rounded-xl bg-[oklch(0.8_0.07_40)]"></div><h3 class="mt-5 font-display text-2xl">La Primavera</h3><p class="text-sm text-muted">Guatemala · cocoa, red apple</p><p class="mt-4 text-lg">€15 · 250 g</p></article>
    <article class="rounded-2xl border border-line bg-card p-6"><div class="h-40 rounded-xl bg-[oklch(0.74_0.05_140)]"></div><h3 class="mt-5 font-display text-2xl">Gedeb</h3><p class="text-sm text-muted">Ethiopia · jasmine, peach</p><p class="mt-4 text-lg">€17 · 250 g</p></article>
  </section>
</body>
`;

const CART = `<!doctype html>
<title>Bag</title>
<meta name="viewport" content="width=1440" />
<body class="bg-page font-body text-ink">
${NAV}
  <main data-name="Bag" class="grid grid-cols-[1fr_420px] gap-12 px-12 py-14">
    <section>
      <h1 class="font-display text-5xl">Your bag</h1>
      <div class="mt-8 divide-y divide-line border-y border-line">
        <div class="flex items-center gap-6 py-6"><div class="size-24 rounded-xl bg-[oklch(0.86_0.06_85)]"></div><div class="flex-1"><p class="font-display text-2xl">Kiamabara</p><p class="text-sm text-muted">Whole bean · 250 g</p></div><p class="text-lg">€18</p></div>
        <div class="flex items-center gap-6 py-6"><div class="size-24 rounded-xl bg-[oklch(0.74_0.05_140)]"></div><div class="flex-1"><p class="font-display text-2xl">Gedeb</p><p class="text-sm text-muted">Ground for filter · 250 g</p></div><p class="text-lg">€17</p></div>
      </div>
    </section>
    <aside data-name="Summary" class="h-fit rounded-2xl border border-line bg-card p-8">
      <div class="flex justify-between text-muted"><span>Coffee</span><span>€35</span></div>
      <div class="mt-3 flex justify-between text-muted"><span>Shipping</span><span>Free over €30</span></div>
      <div class="mt-6 flex justify-between border-t border-line pt-6 text-xl"><span>Total</span><span>€35</span></div>
      <x-button class="mt-8 w-full" label="Check out"></x-button>
    </aside>
  </main>
</body>
`;

const PHONE = `<!doctype html>
<title>Pay, phone</title>
<meta name="viewport" content="width=390, height=844" />
<body class="bg-page font-body text-ink">
  <header class="flex items-center justify-between px-5 py-4"><span class="font-display text-xl">Hearth &amp; Hull</span><span class="text-sm text-muted">Step 2 of 2</span></header>
  <main data-name="Pay" class="px-5">
    <h1 class="font-display text-4xl">Pay</h1>
    <div class="mt-6 rounded-2xl border border-line bg-card p-5"><p class="text-sm text-muted">Card</p><p class="mt-2 font-mono text-lg">•••• 4242</p></div>
    <div class="mt-3 rounded-2xl border border-line bg-card p-5"><p class="text-sm text-muted">Ships to</p><p class="mt-2">Nora Lind, Tegelbruksvägen 4, Malmö</p></div>
    <div class="mt-6 flex justify-between text-xl"><span>Total</span><span>€35</span></div>
    <x-button class="mt-6 w-full" label="Pay €35"></x-button>
  </main>
</body>
`;

const WELCOME = `<!doctype html>
<title>Welcome</title>
<meta name="viewport" content="width=1440" />
<body class="grid min-h-[900px] place-items-center bg-[oklch(0.3_0.04_45)] font-body text-[oklch(0.96_0.01_80)]">
  <main data-name="Welcome" class="max-w-xl text-center">
    <p class="text-sm uppercase tracking-[0.25em] opacity-70">Your first box</p>
    <h1 class="mt-6 font-display text-6xl leading-tight">How do you brew in the morning?</h1>
    <div class="mt-10 grid grid-cols-3 gap-3 text-left"><div class="rounded-2xl bg-white/10 p-5">Filter</div><div class="rounded-2xl bg-white/10 p-5">Espresso</div><div class="rounded-2xl bg-white/10 p-5">French press</div></div>
  </main>
</body>
`;

const TASTE = `<!doctype html>
<title>Taste</title>
<meta name="viewport" content="width=1440" />
<body class="bg-page px-24 py-20 font-body text-ink">
  <h1 class="font-display text-5xl">Bright, or deep?</h1>
  <div class="mt-10 grid grid-cols-2 gap-6"><div class="h-72 rounded-3xl bg-[oklch(0.85_0.09_90)] p-8 font-display text-3xl">Bright and fruity</div><div class="h-72 rounded-3xl bg-[oklch(0.4_0.08_40)] p-8 font-display text-3xl text-white">Deep and sweet</div></div>
</body>
`;

const PRICING = `<!doctype html>
<title>Subscriptions</title>
<meta name="viewport" content="width=1440" />
<body class="bg-card px-24 py-20 font-body text-ink">
  <h1 class="font-display text-6xl">Coffee every two weeks.</h1>
  <div class="mt-12 grid grid-cols-3 gap-6">
    <div class="rounded-3xl border border-line p-8"><p class="text-muted">One bag</p><p class="mt-4 font-display text-5xl">€16</p></div>
    <div class="rounded-3xl bg-brand p-8 text-brand-ink"><p>Two bags</p><p class="mt-4 font-display text-5xl">€29</p></div>
    <div class="rounded-3xl border border-line p-8"><p class="text-muted">Office</p><p class="mt-4 font-display text-5xl">€74</p></div>
  </div>
</body>
`;

const text = (file: string, body: string): [string, DesignText] => [
  file,
  { file, revision: `${file}@1`, text: body },
];

const manifest = (name: string) => JSON.stringify({ name }, null, 2);

export const CHECKOUT_PATH = "app/design/checkout";

export const PANEL_DESIGN_FILES: Readonly<Record<string, ReadonlyMap<string, DesignText>>> = {
  [CHECKOUT_PATH]: new Map([
    text("design.json", manifest("Checkout")),
    text("theme.css", THEME),
    text("parts/button.html", BUTTON),
    text("home.html", HOME),
    text("cart.html", CART),
    text("pay-phone.html", PHONE),
  ]),
  "app/design/onboarding": new Map([
    text("design.json", manifest("Onboarding")),
    text("theme.css", THEME),
    text("welcome.html", WELCOME),
    text("taste.html", TASTE),
  ]),
  "app/design/pricing": new Map([
    text("design.json", manifest("Pricing")),
    text("theme.css", THEME),
    text("subscriptions.html", PRICING),
  ]),
};

/** Where the Hero stands in `home.html`, as the canvas points at it. */
export const HERO_LINES: readonly [number, number] = [10, 18];
export const HERO_SOURCE = HOME.split("\n")
  .slice(HERO_LINES[0] - 1, HERO_LINES[0] + 5)
  .join("\n");
