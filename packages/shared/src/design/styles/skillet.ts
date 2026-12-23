import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=Instrument+Serif:ital@0;1&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.972 0.006 80);
  --color-surface: oklch(0.935 0.007 75);
  --color-ink: oklch(0.25 0.006 60);
  --color-muted: oklch(0.48 0.008 60);
  --color-line: oklch(0.85 0.006 70);
  --color-brand: oklch(0.67 0.185 42);
  --color-brand-ink: oklch(0.17 0.01 40);
  --color-iron: oklch(0.2 0.005 50);
  --color-iron-hi: oklch(0.38 0.006 60);
  --color-iron-deep: oklch(0.14 0.004 50);
  --color-sheen: oklch(0.93 0.01 70);
  --color-draft: oklch(0.58 0.01 60);
  --color-glow: oklch(0.99 0.004 80);
  --font-display: "Instrument Serif", Georgia, serif;
  --font-body: "Instrument Sans", "Helvetica Neue", sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.155 0.005 50);
  --color-surface: oklch(0.19 0.007 50);
  --color-ink: oklch(0.94 0.006 75);
  --color-muted: oklch(0.72 0.008 70);
  --color-line: oklch(0.31 0.008 55);
  --color-brand: oklch(0.72 0.18 45);
  --color-brand-ink: oklch(0.15 0.01 40);
  --color-iron: oklch(0.25 0.006 50);
  --color-iron-hi: oklch(0.44 0.008 55);
  --color-iron-deep: oklch(0.17 0.005 50);
  --color-sheen: oklch(0.9 0.025 60);
  --color-draft: oklch(0.56 0.012 60);
  --color-glow: oklch(0.31 0.07 42);
}
`;

const guidance = `Do
- Product first: a quiet stage (bg-surface with a soft radial glow from --color-glow) takes 8 of 12 columns; the buy box takes 4 and is lg:sticky lg:top-8.
- Draw the product in SVG with gradients made from the iron colours (stop colours via [stop-color:var(--color-iron-hi)]), and lay an engineering drawing over it: dash-dot centre lines, dimension lines with arrowheads and extension lines in stroke-draft, figures in millimetres.
- Specs read like a drawing's title block: a grid of hairline cells (border-line inside a border-ink frame), an 10.5 px uppercase label tracked 0.1em above a 17 to 20 px tabular figure with its unit.
- Instrument Serif only at 40 px and up (product names, prices, section heads), with italic for one word of emphasis; everything else Instrument Sans 14 to 17 px.
- Ember (bg-brand with text-brand-ink) is the buy action and nothing else: Add to basket, Checkout.
- Choices are bordered tiles (border border-line); the chosen one gets border-ink plus an inset ring, [box-shadow:inset_0_0_0_1px_var(--color-ink)], so nothing shifts. Never a colour.
- Give each big block generous room: 96 to 128 px between sections on desktop, whitespace around the product, not decoration.
- Ratings are drawn as bars (counts and five-segment meters), never stars.
- Working pages: fields are hairline cells of the title block with the 10.5 px label above; tables are the spec grid; a page heading stays under 56 px.
Never
- Ember anywhere but the buy action: not links, not badges, not the chosen option.
- Lifestyle-photo clichés, badges like BESTSELLER, countdown timers or fake scarcity.
- Rounded pill buttons or soft shadows; corners are square, edges are 1 px rules.
- Serif below 40 px or for running text.
- A spec without its unit, or a figure in a proportional face in a table.`;

const sample = `<!doctype html>
<title>No. 10 Skillet · Ferrous &amp; Co.</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper text-ink font-body text-[16px] antialiased">
  <header data-name="Header" class="border-b border-line">
    <div class="mx-auto flex max-w-[1440px] items-center justify-between gap-6 px-5 py-4 lg:px-12 lg:py-5">
      <a class="font-display text-[26px] leading-none tracking-tight whitespace-nowrap lg:text-[30px]">Ferrous <i>&amp;</i> Co.</a>
      <nav class="hidden items-center gap-9 text-[15px] lg:flex"><a class="font-medium">Skillets</a><a class="text-muted">Dutch ovens</a><a class="text-muted">Griddles</a><a class="text-muted">Care</a><a class="text-muted">The foundry</a></nav>
      <a class="flex items-center gap-2 text-[15px] font-medium">Basket <span class="inline-flex h-6 min-w-6 items-center justify-center border border-ink px-1 text-[13px] tabular-nums">0</span></a>
    </div>
  </header>

  <main class="mx-auto max-w-[1440px] px-5 lg:px-12">
    <p class="py-4 text-[13px] text-muted lg:py-5">Shop <span class="px-1.5">/</span> Skillets <span class="px-1.5">/</span> <span class="text-ink">No. 10</span></p>

    <div class="grid gap-10 lg:grid-cols-12 lg:gap-12">
      <div class="lg:col-span-8">
        <section data-name="Stage" class="relative bg-surface bg-[radial-gradient(ellipse_at_42%_50%,var(--color-glow),transparent_64%)]">
          <div class="flex items-start justify-between px-4 pt-4 text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted lg:px-6 lg:pt-6">
            <span>View A · Top</span><span class="hidden sm:inline">Drg. F-10-26 · Scale 1 : 2.6</span>
          </div>
          <svg viewBox="0 0 900 600" class="block h-auto w-full px-2 pb-6 lg:px-6 lg:pb-12" role="img" aria-label="The No. 10 skillet from above, with its dimensions">
            <defs>
              <linearGradient id="wall" x1="0.15" y1="0.1" x2="0.85" y2="0.9"><stop offset="0" class="[stop-color:var(--color-iron-hi)]" /><stop offset="0.55" class="[stop-color:var(--color-iron)]" /><stop offset="1" class="[stop-color:var(--color-iron-deep)]" /></linearGradient>
              <radialGradient id="floor" cx="0.38" cy="0.34" r="0.75"><stop offset="0" class="[stop-color:var(--color-iron-hi)]" /><stop offset="0.45" class="[stop-color:var(--color-iron)]" /><stop offset="1" class="[stop-color:var(--color-iron-deep)]" /></radialGradient>
              <linearGradient id="handle" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="[stop-color:var(--color-iron-hi)]" /><stop offset="0.5" class="[stop-color:var(--color-iron)]" /><stop offset="1" class="[stop-color:var(--color-iron-deep)]" /></linearGradient>
              <radialGradient id="glint" cx="0.5" cy="0.5" r="0.5"><stop offset="0" class="[stop-color:var(--color-sheen)]" stop-opacity="0.22" /><stop offset="1" class="[stop-color:var(--color-sheen)]" stop-opacity="0" /></radialGradient>
              <marker id="tip" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 1.5 L10 5 L0 8.5 Z" class="fill-draft" /></marker>
              <marker id="tip-light" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 1.5 L10 5 L0 8.5 Z" class="fill-sheen" /></marker>
            </defs>
            <path d="M520 287 L790 294 C818 295 831 302 831 310 C831 318 818 325 790 326 L520 333 Z" fill="url(#handle)" />
            <path d="M545 297 L788 302 C805 303 813 306 813 310 C813 314 805 317 788 318 L545 323" class="fill-none stroke-iron-hi" stroke-width="2" />
            <circle cx="800" cy="310" r="7" class="fill-surface" />
            <path d="M142 287 C104 288 70 296 70 310 C70 324 104 332 142 333 Z" fill="url(#handle)" />
            <path d="M88 300 C81 304 81 316 88 320" class="fill-none stroke-iron-hi" stroke-width="2" />
            <path d="M297 114 Q331 88 365 114 Z" class="fill-iron-hi" />
            <path d="M297 506 Q331 532 365 506 Z" class="fill-iron-deep" />
            <circle cx="331" cy="310" r="200" fill="url(#wall)" />
            <circle cx="331" cy="310" r="199" class="fill-none stroke-sheen/25" stroke-width="1.5" />
            <circle cx="331" cy="310" r="171" fill="url(#floor)" />
            <circle cx="331" cy="310" r="171" class="fill-none stroke-iron-deep" stroke-width="3" />
            <path d="M156 246 A186 186 0 0 1 267 135" class="fill-none stroke-sheen/35" stroke-width="9" stroke-linecap="round" />
            <path d="M505 374 A186 186 0 0 1 452 453" class="fill-none stroke-sheen/10" stroke-width="6" stroke-linecap="round" />
            <ellipse cx="270" cy="240" rx="120" ry="70" fill="url(#glint)" transform="rotate(-32 270 240)" />

            <g class="hidden md:inline">
              <path d="M40 310 H880 M331 70 V560" class="fill-none stroke-draft" stroke-width="1" stroke-dasharray="18 5 3 5" />
              <path d="M131 278 V34 M531 270 V34 M831 296 V250 M70 344 V588 M831 330 V588" class="fill-none stroke-draft" stroke-width="1" />
              <path d="M131 46 H531" class="fill-none stroke-draft" stroke-width="1" marker-start="url(#tip)" marker-end="url(#tip)" />
              <path d="M531 262 H831" class="fill-none stroke-draft" stroke-width="1" marker-start="url(#tip)" marker-end="url(#tip)" />
              <path d="M70 576 H831" class="fill-none stroke-draft" stroke-width="1" marker-start="url(#tip)" marker-end="url(#tip)" />
              <path d="M191 408 L471 212" class="fill-none stroke-sheen/70" stroke-width="1" marker-start="url(#tip-light)" marker-end="url(#tip-light)" />
              <g class="font-body" font-size="15" text-anchor="middle">
                <text x="331" y="36" class="fill-ink">Ø 260</text>
                <text x="681" y="252" class="fill-ink">195 handle</text>
                <text x="450" y="566" class="fill-ink">495 overall</text>
                <text x="331" y="300" class="fill-sheen" transform="rotate(-35 331 310)">Ø 222 cooking surface</text>
              </g>
            </g>
          </svg>
          <div class="flex flex-wrap items-end justify-between gap-4 border-t border-line px-4 py-4 lg:absolute lg:inset-x-0 lg:bottom-0 lg:border-0 lg:px-6 lg:py-6">
            <p class="leading-none"><span class="font-display text-[44px]">2.7</span> <span class="text-[15px] text-muted">kg, one piece of iron</span></p>
            <p class="text-[13px] tabular-nums text-muted md:hidden">Ø 260 · 495 overall · 52 deep, mm</p>
          </div>
        </section>

        <div data-name="Views" class="mt-3 grid grid-cols-3 gap-3">
          <button class="border-2 border-ink bg-surface p-2 text-left lg:p-3">
            <svg viewBox="0 0 200 110" class="h-auto w-full" aria-hidden="true"><path d="M118 50 L182 52 C188 52 190 54 190 55 C190 56 188 58 182 58 L118 60 Z" class="fill-iron" /><circle cx="75" cy="55" r="46" class="fill-iron" /><circle cx="75" cy="55" r="39" class="fill-iron-hi/60" /><path d="M10 55 H195" class="stroke-draft" stroke-dasharray="6 2 1 2" /></svg>
            <span class="mt-1 block text-[12px] font-medium lg:text-[13px]">A · Top</span>
          </button>
          <button class="border border-line p-2 text-left lg:p-3">
            <svg viewBox="0 0 200 110" class="h-auto w-full" aria-hidden="true"><path d="M14 44 L26 74 L124 74 L136 44 Z" class="fill-iron" /><path d="M136 46 L190 40 L191 46 L137 52 Z" class="fill-iron" /><path d="M14 44 H136" class="stroke-iron-hi" stroke-width="2" /><path d="M150 44 V74 M146 44 H154 M146 74 H154" class="stroke-draft" /><text x="160" y="64" font-size="11" class="fill-muted font-body">52</text></svg>
            <span class="mt-1 block text-[12px] font-medium text-muted lg:text-[13px]">B · Profile</span>
          </button>
          <button class="border border-line p-2 text-left lg:p-3">
            <svg viewBox="0 0 200 110" class="h-auto w-full" aria-hidden="true"><circle cx="100" cy="55" r="46" class="fill-iron" /><circle cx="100" cy="55" r="30" class="fill-none stroke-iron-hi" stroke-width="1.5" /><circle cx="100" cy="55" r="44" class="fill-none stroke-iron-hi" stroke-width="1" /><text x="100" y="52" font-size="10" text-anchor="middle" class="fill-iron-hi font-body" letter-spacing="1">FERROUS</text><text x="100" y="66" font-size="10" text-anchor="middle" class="fill-iron-hi font-body">No 10</text></svg>
            <span class="mt-1 block text-[12px] font-medium text-muted lg:text-[13px]">C · Base</span>
          </button>
        </div>
      </div>

      <aside data-name="Buy box" class="lg:col-span-4 lg:sticky lg:top-8 lg:self-start">
        <p class="text-[13px] text-muted">Skillet · cast iron · No. 10</p>
        <h1 class="mt-1 font-display text-[3.4rem] leading-[0.95] tracking-tight lg:text-[4.5rem]">No. 10 <i>Skillet</i></h1>
        <p class="mt-4 max-w-[24rem] text-[16px] leading-relaxed text-muted">Sears a steak edge to edge, bakes a loaf, goes on the fire. Poured, ground and seasoned in Hollin Vale.</p>
        <p class="mt-6 flex items-baseline gap-3"><span class="font-display text-[2.75rem] leading-none tabular-nums">€129</span><span class="text-[14px] text-muted">incl. VAT, free delivery</span></p>

        <fieldset class="mt-8">
          <legend class="flex w-full justify-between text-[14px] font-medium"><span>Size</span><span class="font-normal text-muted">Top diameter</span></legend>
          <div class="mt-3 grid grid-cols-3 gap-2">
            <label class="border border-line px-3 py-3"><span class="block font-display text-[32px] leading-none">8</span><span class="mt-1 block text-[13px] tabular-nums text-muted">20 cm<span class="hidden sm:inline"> · </span><span class="block sm:inline">€89</span></span></label>
            <label class="border border-ink px-3 py-3 [box-shadow:inset_0_0_0_1px_var(--color-ink)]"><span class="block font-display text-[32px] leading-none">10</span><span class="mt-1 block text-[13px] tabular-nums">26 cm<span class="hidden sm:inline"> · </span><span class="block sm:inline">€129</span></span></label>
            <label class="border border-line px-3 py-3"><span class="block font-display text-[32px] leading-none">12</span><span class="mt-1 block text-[13px] tabular-nums text-muted">30 cm<span class="hidden sm:inline"> · </span><span class="block sm:inline">€159</span></span></label>
          </div>
        </fieldset>

        <fieldset class="mt-6">
          <legend class="text-[14px] font-medium">Finish</legend>
          <div class="mt-3 grid gap-2">
            <label class="flex items-center gap-3 border border-ink px-4 py-3 [box-shadow:inset_0_0_0_1px_var(--color-ink)]"><span class="grid size-4 shrink-0 place-items-center rounded-full border-2 border-ink"><span class="size-1.5 rounded-full bg-ink"></span></span><span class="flex-1"><span class="block text-[15px] font-medium">Seasoned</span><span class="block text-[13px] text-muted">Three coats of rapeseed oil at 240 °C. Cook tonight.</span></span></label>
            <label class="flex items-center gap-3 border border-line px-4 py-3"><span class="size-4 shrink-0 rounded-full border border-muted"></span><span class="flex-1"><span class="block text-[15px] font-medium">Raw</span><span class="block text-[13px] text-muted">Bare grey iron, for seasoning your own way.</span></span><span class="text-[14px] tabular-nums text-muted">€119</span></label>
          </div>
        </fieldset>

        <div class="mt-6 flex gap-2">
          <div class="flex h-14 shrink-0 items-center border border-line text-[17px] tabular-nums"><button class="h-full w-9 text-muted sm:w-11" aria-label="One fewer">−</button><span class="w-6 text-center">1</span><button class="h-full w-9 sm:w-11" aria-label="One more">+</button></div>
          <button class="flex h-14 flex-1 items-center justify-between bg-brand px-5 text-[16px] font-semibold text-brand-ink"><span>Add to basket</span><span class="hidden tabular-nums sm:inline">€129</span></button>
        </div>

        <dl class="mt-6 divide-y divide-line border-y border-line text-[14px]">
          <div class="flex gap-4 py-3"><dt class="w-20 shrink-0 text-muted">Delivery</dt><dd>Leaves the foundry Monday 28 December, with you Tuesday 29 or Wednesday 30.</dd></div>
          <div class="flex gap-4 py-3"><dt class="w-20 shrink-0 text-muted">Returns</dt><dd>Free for 60 days, even if you have cooked in it.</dd></div>
          <div class="flex gap-4 py-3"><dt class="w-20 shrink-0 text-muted">Guarantee</dt><dd>One hundred years. If it cracks, we recast it.</dd></div>
        </dl>
      </aside>
    </div>

    <section data-name="Specification" class="mt-24 grid gap-8 lg:mt-32 lg:grid-cols-12 lg:gap-12">
      <div class="lg:col-span-4">
        <h2 class="font-display text-[2.75rem] leading-[1.0] tracking-tight lg:text-[3.5rem]">The numbers</h2>
        <p class="mt-4 max-w-[22rem] text-[16px] leading-relaxed text-muted">Measured on the 1,000th pan off this pattern, not on the drawing. Every pan is within half a millimetre.</p>
      </div>
      <div class="grid grid-cols-2 border border-ink tabular-nums sm:grid-cols-4 lg:col-span-8">
        <div class="border-r border-b border-line p-3 lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Top</p><p class="mt-2 text-[19px]">260 <span class="text-[13px] text-muted">mm</span></p></div>
        <div class="border-b border-line p-3 sm:border-r lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Cooking surface</p><p class="mt-2 text-[19px]">222 <span class="text-[13px] text-muted">mm</span></p></div>
        <div class="border-r border-b border-line p-3 lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Depth</p><p class="mt-2 text-[19px]">52 <span class="text-[13px] text-muted">mm</span></p></div>
        <div class="border-b border-line p-3 lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Overall</p><p class="mt-2 text-[19px]">495 <span class="text-[13px] text-muted">mm</span></p></div>
        <div class="border-r border-b border-line p-3 lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Wall</p><p class="mt-2 text-[19px]">4.5 <span class="text-[13px] text-muted">mm</span></p></div>
        <div class="border-b border-line p-3 sm:border-r lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Base</p><p class="mt-2 text-[19px]">5.5 <span class="text-[13px] text-muted">mm</span></p></div>
        <div class="border-r border-b border-line p-3 lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Weight</p><p class="mt-2 text-[19px]">2.70 <span class="text-[13px] text-muted">kg</span></p></div>
        <div class="border-b border-line p-3 lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Holds</p><p class="mt-2 text-[19px]">2.1 <span class="text-[13px] text-muted">l</span></p></div>
        <div class="col-span-2 border-b border-line p-3 sm:border-r sm:border-b-0 lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Material</p><p class="mt-2 text-[17px]">Grey iron, EN-GJL-200, from 61 % recycled rail and radiators</p></div>
        <div class="col-span-2 p-3 lg:p-4"><p class="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">Works on</p><p class="mt-2 text-[17px]">Gas, electric, induction, oven to 300 °C, open fire</p></div>
      </div>
    </section>

    <section data-name="Made in 41 steps" class="mt-24 border-t border-ink pt-10 lg:mt-32 lg:pt-12">
      <div class="flex flex-wrap items-baseline justify-between gap-4">
        <h2 class="font-display text-[2.75rem] leading-[1.0] tracking-tight lg:text-[3.5rem]">Made in <i>41</i> steps</h2>
        <p class="text-[14px] text-muted">Eleven people, two days, one pan</p>
      </div>
      <div aria-hidden="true" class="mt-10 flex h-8 items-end justify-between border-b border-ink"><span class="h-8 w-px bg-ink"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-8 w-px bg-ink"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-4 w-px bg-muted/70"></span><span class="h-8 w-px bg-ink"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-8 w-px bg-ink"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-4 w-px bg-muted/70"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-8 w-px bg-ink"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-4 w-px bg-muted/70"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-2.5 w-px bg-muted/50"></span><span class="h-8 w-px bg-ink"></span></div>
      <ol class="mt-0 grid gap-x-8 gap-y-7 pt-6 sm:grid-cols-2 lg:relative lg:block lg:h-44 lg:pt-0">
        <li class="lg:absolute lg:top-0 lg:h-full lg:left-0 lg:w-[11%] lg:border-l lg:border-ink lg:pt-3 lg:pl-3"><p class="text-[13px] font-medium tabular-nums text-muted">Step 01</p><p class="mt-1 text-[17px] font-medium">The pattern</p><p class="mt-1.5 text-[15px] leading-relaxed text-muted">A brass master, cut in 1958, pressed into green sand.</p></li>
        <li class="lg:absolute lg:top-0 lg:h-full lg:left-[15%] lg:w-[11%] lg:border-l lg:border-ink lg:pt-3 lg:pl-3"><p class="text-[13px] font-medium tabular-nums text-muted">Step 07</p><p class="mt-1 text-[17px] font-medium">The pour</p><p class="mt-1.5 text-[15px] leading-relaxed text-muted">Iron at 1,420 °C, eleven seconds from ladle to full mould.</p></li>
        <li class="lg:absolute lg:top-0 lg:h-full lg:left-[27.5%] lg:w-[11%] lg:border-l lg:border-ink lg:pt-3 lg:pl-3"><p class="text-[13px] font-medium tabular-nums text-muted">Step 12</p><p class="mt-1 text-[17px] font-medium">Shake-out</p><p class="mt-1.5 text-[15px] leading-relaxed text-muted">Cooled for four hours, then broken out of its sand by hand.</p></li>
        <li class="lg:absolute lg:top-0 lg:h-full lg:left-[45%] lg:w-[11%] lg:border-l lg:border-ink lg:pt-3 lg:pl-3"><p class="text-[13px] font-medium tabular-nums text-muted">Step 19</p><p class="mt-1 text-[17px] font-medium">Milling</p><p class="mt-1.5 text-[15px] leading-relaxed text-muted">The cooking surface ground flat to 0.1 mm, then polished.</p></li>
        <li class="lg:absolute lg:top-0 lg:h-full lg:left-[67.5%] lg:w-[11%] lg:border-l lg:border-ink lg:pt-3 lg:pl-3"><p class="text-[13px] font-medium tabular-nums text-muted">Step 28</p><p class="mt-1 text-[17px] font-medium">Seasoning</p><p class="mt-1.5 text-[15px] leading-relaxed text-muted">Three thin coats, an hour at 240 °C each.</p></li>
        <li class="lg:absolute lg:top-0 lg:h-full lg:right-0 lg:w-[11%] lg:border-r lg:border-ink lg:pt-3 lg:pr-3 lg:text-right"><p class="text-[13px] font-medium tabular-nums text-muted">Step 41</p><p class="mt-1 text-[17px] font-medium">The stamp</p><p class="mt-1.5 text-[15px] leading-relaxed text-muted">Weighed, checked against the drawing, numbered by the inspector.</p></li>
      </ol>
    </section>

    <section data-name="Reviews" class="mt-24 grid gap-12 border-t border-ink pt-10 pb-24 lg:mt-32 lg:grid-cols-12 lg:pt-12 lg:pb-32">
      <div class="lg:col-span-4">
        <h2 class="font-display text-[2.75rem] leading-[1.0] tracking-tight lg:text-[3.5rem]">From owners</h2>
        <p class="mt-6 flex items-baseline gap-3"><span class="font-display text-[5rem] leading-none tabular-nums">4.8</span><span class="text-[15px] text-muted">of 5, from 1,284 reviews</span></p>
        <dl class="mt-6 grid grid-cols-[1.5rem_1fr_3rem] items-center gap-x-3 gap-y-2.5 text-[14px] tabular-nums">
          <dt>5</dt><dd class="h-2 bg-line"><span class="block h-full w-[83.4%] bg-ink"></span></dd><dd class="text-right text-muted">1,071</dd>
          <dt>4</dt><dd class="h-2 bg-line"><span class="block h-full w-[12.1%] bg-ink"></span></dd><dd class="text-right text-muted">156</dd>
          <dt>3</dt><dd class="h-2 bg-line"><span class="block h-full w-[3%] bg-ink"></span></dd><dd class="text-right text-muted">38</dd>
          <dt>2</dt><dd class="h-2 bg-line"><span class="block h-full w-[0.9%] bg-ink"></span></dd><dd class="text-right text-muted">12</dd>
          <dt>1</dt><dd class="h-2 bg-line"><span class="block h-full w-[0.5%] bg-ink"></span></dd><dd class="text-right text-muted">7</dd>
        </dl>
      </div>
      <div class="divide-y divide-line border-y border-line lg:col-span-8">
        <article class="grid gap-3 py-7 sm:grid-cols-[11rem_1fr] sm:gap-8">
          <div><div class="flex gap-0.5" aria-label="5 of 5"><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span></div><p class="mt-3 text-[15px] font-medium">Maren T.</p><p class="text-[13px] text-muted">Ostby · No. 10, seasoned<br />12 November 2026</p></div>
          <div><h3 class="text-[17px] font-medium">The pour spouts actually pour</h3><p class="mt-2 max-w-[38rem] text-[16px] leading-relaxed text-muted">Heavier than my old pan and it shows: the sear is even right to the edge. After six weeks of eggs most mornings it is properly slick, and the spouts drain fat without a drip down the side.</p></div>
        </article>
        <article class="grid gap-3 py-7 sm:grid-cols-[11rem_1fr] sm:gap-8">
          <div><div class="flex gap-0.5" aria-label="4 of 5"><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-line"></span></div><p class="mt-3 text-[15px] font-medium">Joaquim R.</p><p class="text-[13px] text-muted">Calder Bay · No. 10, raw<br />2 October 2026</p></div>
          <div><h3 class="text-[17px] font-medium">Use the helper handle</h3><p class="mt-2 max-w-[38rem] text-[16px] leading-relaxed text-muted">Smoother casting than anything I have owned. One mark off because 2.7 kg with a full pan is a lot for one hand. Bought it raw and seasoned it myself; it took an afternoon and four coats.</p></div>
        </article>
        <article class="grid gap-3 py-7 sm:grid-cols-[11rem_1fr] sm:gap-8">
          <div><div class="flex gap-0.5" aria-label="5 of 5"><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span><span class="h-1.5 w-5 bg-ink"></span></div><p class="mt-3 text-[15px] font-medium">Priya N.</p><p class="text-[13px] text-muted">Wexmoor · No. 10, seasoned<br />19 August 2026</p></div>
          <div><h3 class="text-[17px] font-medium">Our third, and they fixed a rough rim</h3><p class="mt-2 max-w-[38rem] text-[16px] leading-relaxed text-muted">The No. 8 from 2019 is black as a stove by now. This one had a rough spot on the rim; I sent a photo and a new pan arrived before I had posted the old one back.</p></div>
        </article>
        <p class="py-5 text-[15px] font-medium underline decoration-line decoration-2 underline-offset-4">Read all 1,284 reviews</p>
      </div>
    </section>
  </main>

  <footer data-name="Footer" class="bg-surface">
    <div class="mx-auto flex max-w-[1440px] flex-col gap-3 px-5 py-8 text-[14px] text-muted sm:flex-row sm:justify-between lg:px-12">
      <p><span class="font-display text-[20px] text-ink">Ferrous <i>&amp;</i> Co.</span> · Iron founders in Hollin Vale since 1907</p>
      <p class="tabular-nums">Foundry shop open Thu–Sat, 9–17 · Mill Lane 4</p>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
