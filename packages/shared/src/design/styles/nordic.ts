import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600&family=Fraunces:opsz,wght@9..144,300;9..144,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.975 0.006 90);
  --color-surface: oklch(0.935 0.012 85);
  --color-ink: oklch(0.28 0.012 250);
  --color-muted: oklch(0.52 0.012 250);
  --color-line: oklch(0.88 0.01 85);
  --color-brand: oklch(0.42 0.05 160);
  --color-brand-ink: oklch(0.975 0.006 90);
  --color-birch: oklch(0.86 0.035 80);
  --color-wool: oklch(0.72 0.01 250);
  --color-lingon: oklch(0.55 0.13 20);
  --color-oak: oklch(0.66 0.06 70);
  --color-linen: oklch(0.84 0.03 120);
  --color-glaze: oklch(0.99 0.004 90);
  --radius-soft: 18px;
  --font-display: "Fraunces", Georgia, serif;
  --font-body: "Figtree", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.21 0.01 250);
  --color-surface: oklch(0.26 0.012 250);
  --color-ink: oklch(0.93 0.008 90);
  --color-muted: oklch(0.7 0.01 250);
  --color-line: oklch(0.33 0.01 250);
  --color-brand: oklch(0.7 0.06 160);
  --color-brand-ink: oklch(0.21 0.01 250);
  --color-lingon: oklch(0.72 0.12 20);
  --color-oak: oklch(0.6 0.06 70);
  --color-linen: oklch(0.7 0.03 120);
  --color-birch: oklch(0.31 0.02 80);
  --color-glaze: oklch(0.82 0.01 90);
  --color-wool: oklch(0.55 0.01 250);
}
`;

const guidance = `Do
- Home goods in daylight: oat paper, birch, oak, wool grey, linen green, a pine green for actions, one lingonberry for a sale.
- Products stand on soft rounded plinths (rounded-soft, surface or birch) as calm drawn objects you can name: a stool has a seat and three legs, a jug a handle and a glaze line.
- Headlines in the light optical serif, sentence case; everything else a friendly sans at 15 to 17 px.
- Prices plain, without decimals when whole; material and origin under each name, muted.
- Buttons rounded-full, pine green, one per section; secondary ones an outline in line.
- Makers by name and place, with the distance the thing travelled.
- Working pages: forms are rounded-xl fields on surface with a muted label above; tables have no outer border, rows split by line, figures right-aligned; headings stay under 40 px.
Never
- Black, pure white, shadows harder than a soft 24 px blur at 6 %.
- Discount banners, countdowns or stickers.`;

const product = (name: string, detail: string, price: string, picture: string, tone: string) =>
  `<article class="flex flex-col gap-4"><div class="grid aspect-[4/5] place-items-center rounded-soft ${tone}">${picture}</div><div class="flex items-baseline justify-between gap-3"><div><p class="text-[16px] font-medium">${name}</p><p class="text-[14px] text-muted">${detail}</p></div><p class="text-[16px] tabular-nums">${price}</p></div></article>`;

const stool = `<svg viewBox="0 0 200 220" class="w-3/5" aria-hidden="true"><ellipse cx="100" cy="206" rx="70" ry="6" class="fill-ink/5"/><path d="M58 70 L40 200 M100 74 L100 204 M142 70 L160 200" class="stroke-oak" stroke-width="9" stroke-linecap="round"/><path d="M52 140 H148" class="stroke-oak" stroke-width="6" stroke-linecap="round"/><ellipse cx="100" cy="66" rx="70" ry="16" class="fill-oak"/><ellipse cx="100" cy="60" rx="70" ry="16" class="fill-birch"/><path d="M48 58 Q100 50 152 58" class="stroke-oak/50" stroke-width="2" fill="none"/></svg>`;

const throwBlanket = `<svg viewBox="0 0 200 200" class="w-3/5" aria-hidden="true"><rect x="22" y="40" width="156" height="120" rx="18" class="fill-wool"/><rect x="22" y="40" width="156" height="44" rx="18" class="fill-paper/25"/><path d="M22 96 H178" class="stroke-paper/40" stroke-width="2"/><path d="M22 128 H178" class="stroke-paper/40" stroke-width="2"/><path d="M34 160 v14 M48 160 v14 M62 160 v14 M76 160 v14 M90 160 v14 M104 160 v14 M118 160 v14 M132 160 v14 M146 160 v14 M160 160 v14" class="stroke-wool" stroke-width="3" stroke-linecap="round"/></svg>`;

const jug = `<svg viewBox="0 0 200 230" class="w-1/2" aria-hidden="true"><ellipse cx="100" cy="216" rx="56" ry="6" class="fill-ink/5"/><path d="M150 90 C186 92 186 150 146 156" class="stroke-glaze" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M62 40 L60 30 Q100 22 140 30 L138 40 C150 70 160 110 156 160 C154 196 130 212 100 212 C70 212 46 196 44 160 C40 110 50 70 62 40 Z" class="fill-glaze"/><path d="M47 150 C80 160 120 160 153 150 L156 168 C120 178 80 178 44 168 Z" class="fill-brand/80"/><path d="M60 30 Q100 22 140 30 L146 20 Q120 26 100 25 Q72 24 54 20 Z" class="fill-glaze"/></svg>`;

const napkins = `<svg viewBox="0 0 200 200" class="w-3/5" aria-hidden="true"><rect x="30" y="120" width="140" height="34" rx="8" class="fill-linen"/><rect x="36" y="92" width="134" height="32" rx="8" class="fill-linen/80"/><rect x="26" y="64" width="140" height="32" rx="8" class="fill-linen"/><rect x="32" y="36" width="136" height="32" rx="8" class="fill-linen/85"/><path d="M48 36 v32 M48 120 v34" class="stroke-lingon/70" stroke-width="4"/></svg>`;

const sample = `<!doctype html>
<title>Hjem — things for a slow house</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <header data-name="Header" class="flex items-center justify-between px-6 py-6 lg:px-16">
    <p class="font-display text-[28px]">hjem</p>
    <nav class="hidden gap-8 text-[15px] md:flex"><a>Kitchen</a><a>Living</a><a>Bedroom</a><a>Makers</a><a>Journal</a></nav>
    <a class="text-[15px]">Basket (2)</a>
  </header>

  <section data-name="Hero" class="mx-6 grid items-center gap-10 rounded-soft bg-surface p-8 lg:mx-16 lg:grid-cols-[5fr_6fr] lg:p-16">
    <div>
      <p class="text-[14px] text-muted">The autumn edit · 14 things</p>
      <h1 class="mt-3 font-display text-[44px] leading-[1.05] font-light lg:text-[72px]">Wool, oak and the first fire of the year</h1>
      <p class="mt-6 max-w-[36ch] text-[17px] leading-relaxed text-muted">Made in small workshops between Bergen and Turku, chosen to be used every day for twenty years and mended when they are not.</p>
      <div class="mt-8 flex flex-wrap items-center gap-4"><a class="rounded-full bg-brand px-7 py-3.5 text-[15px] font-medium text-brand-ink">See the edit</a><a class="rounded-full border border-line px-6 py-3.5 text-[15px]">Meet the makers</a></div>
    </div>
    <svg data-name="Room" viewBox="0 0 640 520" class="w-full" role="img" aria-label="A corner of a room: a window onto birch trees, an oak stool with a folded wool throw, a stoneware jug holding a sprig of lingonberries">
      <rect x="0" y="0" width="640" height="440" class="fill-paper/50"/>
      <rect x="0" y="440" width="640" height="80" class="fill-birch"/>
      <path d="M0 440 H640" class="stroke-oak/40" stroke-width="2"/>
      <rect x="330" y="40" width="240" height="300" rx="8" class="fill-paper"/>
      <g class="fill-wool/60"><rect x="370" y="40" width="14" height="300"/><rect x="452" y="40" width="10" height="300"/><rect x="520" y="40" width="16" height="300"/></g>
      <g class="fill-ink/50"><rect x="370" y="90" width="9" height="3"/><rect x="375" y="160" width="9" height="3"/><rect x="370" y="250" width="12" height="3"/><rect x="452" y="120" width="7" height="3"/><rect x="455" y="210" width="7" height="3"/><rect x="520" y="70" width="10" height="3"/><rect x="524" y="180" width="12" height="3"/><rect x="520" y="290" width="9" height="3"/></g>
      <circle cx="520" cy="96" r="34" class="fill-birch/60"/>
      <rect x="330" y="40" width="240" height="300" rx="8" class="fill-none stroke-oak" stroke-width="12"/>
      <path d="M450 40 V340 M330 190 H570" class="stroke-oak" stroke-width="8"/>
      <rect x="316" y="338" width="268" height="14" rx="4" class="fill-oak"/>
      <ellipse cx="190" cy="500" rx="120" ry="10" class="fill-ink/10"/>
      <path d="M118 330 L90 496 M190 336 L190 500 M262 330 L290 496" class="stroke-oak" stroke-width="12" stroke-linecap="round"/>
      <path d="M104 420 H276" class="stroke-oak" stroke-width="8" stroke-linecap="round"/>
      <ellipse cx="190" cy="330" rx="112" ry="22" class="fill-oak"/>
      <ellipse cx="190" cy="322" rx="112" ry="22" class="fill-birch"/>
      <path d="M96 300 Q190 272 284 300 L290 336 Q190 360 90 336 Z" class="fill-wool"/>
      <path d="M96 300 Q190 272 284 300 L286 312 Q190 290 94 312 Z" class="fill-paper/30"/>
      <path d="M104 340 v16 M122 344 v16 M140 346 v16 M158 348 v16 M176 349 v16" class="stroke-wool" stroke-width="3" stroke-linecap="round"/>
      <path d="M400 440 C430 442 432 400 404 398" class="stroke-glaze" stroke-width="9" fill="none"/>
      <path d="M352 352 Q380 346 408 352 C418 380 424 410 420 440 L340 440 C336 410 342 380 352 352 Z" class="fill-glaze"/>
      <path d="M344 418 C360 424 400 424 422 418 L421 434 C400 440 360 440 341 434 Z" class="fill-brand/80"/>
      <path d="M380 352 C376 300 360 270 330 240 M380 330 C392 296 412 278 438 270 M370 300 C350 296 334 282 324 266" class="stroke-ink/70" stroke-width="3" fill="none" stroke-linecap="round"/>
      <g class="fill-brand/70"><ellipse cx="344" cy="258" rx="12" ry="6" transform="rotate(-30 344 258)"/><ellipse cx="420" cy="276" rx="12" ry="6" transform="rotate(-20 420 276)"/><ellipse cx="334" cy="282" rx="11" ry="5" transform="rotate(20 334 282)"/><ellipse cx="398" cy="300" rx="11" ry="5" transform="rotate(-40 398 300)"/></g>
      <g class="fill-lingon"><circle cx="330" cy="240" r="7"/><circle cx="340" cy="232" r="6"/><circle cx="438" cy="270" r="7"/><circle cx="446" cy="262" r="5"/><circle cx="324" cy="266" r="6"/></g>
    </svg>
  </section>

  <section data-name="Promises" class="mx-6 grid gap-6 border-b border-line py-10 text-[15px] sm:grid-cols-3 lg:mx-16">
    <p><b class="block font-medium">Made by 14 workshops</b><span class="text-muted">Every maker named, every one visited</span></p>
    <p><b class="block font-medium">Returns for 60 days</b><span class="text-muted">Collected from your door, free</span></p>
    <p><b class="block font-medium">Mended for life</b><span class="text-muted">Send it back worn; it comes home whole</span></p>
  </section>

  <section data-name="Products" class="px-6 py-20 lg:px-16">
    <div class="flex items-end justify-between gap-6"><h2 class="font-display text-[36px] font-light lg:text-[44px]">For the first cold evenings</h2><a class="hidden text-[15px] underline decoration-line underline-offset-4 sm:block">All 14 things</a></div>
    <div class="mt-10 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
      ${product("Oak stool", "Solid oak, oiled · Småland", "€240", stool, "bg-surface")}
      ${product("Lambswool throw", "Undyed · Gotland", "€165", throwBlanket, "bg-birch")}
      ${product("Stoneware jug", "Hand thrown · Fanø", "€58", jug, "bg-surface")}
      ${product("Linen napkins, four", "Washed linen · Turku", `<span class="text-lingon">€36</span> <s class="text-muted">€45</s>`, napkins, "bg-birch")}
    </div>
  </section>

  <section data-name="Maker" class="mx-6 grid gap-10 rounded-soft bg-birch p-8 lg:mx-16 lg:grid-cols-2 lg:p-16">
    <svg viewBox="0 0 520 380" class="w-full" role="img" aria-label="A wooden bowl on a lathe, shavings curling off the gouge">
      <rect x="0" y="300" width="520" height="80" class="fill-oak/30"/>
      <rect x="40" y="150" width="80" height="150" rx="10" class="fill-wool"/><circle cx="80" cy="200" r="14" class="fill-paper/60"/>
      <rect x="400" y="170" width="70" height="130" rx="10" class="fill-wool"/><path d="M200 250 H340" class="stroke-ink/50" stroke-width="8" stroke-linecap="round"/>
      <path d="M120 200 H400" class="stroke-wool" stroke-width="10"/>
      <path d="M190 120 C190 240 330 240 330 120 Z" class="fill-oak"/>
      <path d="M190 120 C190 210 330 210 330 120 Z" class="fill-birch/70"/>
      <ellipse cx="260" cy="120" rx="70" ry="12" class="fill-oak"/>
      <path d="M300 300 L250 210" class="stroke-ink" stroke-width="8" stroke-linecap="round"/>
      <path d="M252 214 C270 196 300 200 292 222 C286 236 262 230 270 216" class="stroke-paper" stroke-width="3" fill="none"/>
      <path d="M230 230 C240 220 256 226 250 238" class="stroke-paper" stroke-width="3" fill="none"/>
      <g class="fill-paper/80"><path d="M80 320 q10 -14 22 0 q-10 10 -22 0z"/><path d="M150 330 q12 -12 24 2 q-12 8 -24 -2z"/><path d="M340 326 q10 -12 22 0 q-10 10 -22 0z"/></g>
    </svg>
    <div class="flex flex-col justify-center">
      <p class="text-[14px]">Maker · Hardanger, 1,140 km to you</p>
      <h2 class="mt-3 font-display text-[36px] leading-tight font-light lg:text-[44px]">Ingrid Solberg turns a bowl from one birch, felled on her own hill</h2>
      <p class="mt-5 max-w-[46ch] text-[17px] leading-relaxed">“Green wood moves as it dries. I turn it twice, a season apart, so it settles on your table and not in the post.”</p>
      <dl class="mt-8 grid grid-cols-3 gap-6 border-t border-oak/40 pt-6 text-[15px]"><div><dt>Turning</dt><dd class="font-display text-[22px]">Since 1998</dd></div><div><dt>A bowl</dt><dd class="font-display text-[22px]">Two seasons</dd></div><div><dt>From</dt><dd class="font-display text-[22px] tabular-nums">€85</dd></div></dl>
    </div>
  </section>

  <section data-name="Care" class="grid gap-10 px-6 py-20 lg:grid-cols-[1fr_2fr] lg:px-16">
    <div><h2 class="font-display text-[36px] leading-tight font-light lg:text-[44px]">Kept for twenty years</h2><p class="mt-4 max-w-[34ch] text-[16px] leading-relaxed text-muted">Three habits do most of the work. The rest we mend.</p></div>
    <ol class="grid gap-6 sm:grid-cols-3">
      <li class="rounded-soft bg-surface p-6"><svg viewBox="0 0 48 48" class="size-10" aria-hidden="true"><path d="M18 8 h12 v6 l4 6 v20 a4 4 0 0 1 -4 4 h-12 a4 4 0 0 1 -4 -4 v-20 l4 -6z" class="fill-oak"/><rect x="18" y="4" width="12" height="5" rx="1" class="fill-ink/70"/></svg><p class="mt-4 font-medium">Oil the oak in spring</p><p class="mt-1 text-[15px] text-muted">A spoon of linseed, wiped thin, dry overnight.</p></li>
      <li class="rounded-soft bg-surface p-6"><svg viewBox="0 0 48 48" class="size-10" aria-hidden="true"><rect x="8" y="10" width="32" height="12" rx="4" class="fill-wool"/><path d="M12 22 v16 M18 22 v18 M24 22 v16 M30 22 v18 M36 22 v16" class="stroke-ink/60" stroke-width="2" stroke-linecap="round"/></svg><p class="mt-4 font-medium">Air the wool, rarely wash it</p><p class="mt-1 text-[15px] text-muted">A frosty morning on the line does more than soap.</p></li>
      <li class="rounded-soft bg-surface p-6"><svg viewBox="0 0 48 48" class="size-10" aria-hidden="true"><path d="M10 38 L34 14" class="stroke-ink/70" stroke-width="3" stroke-linecap="round"/><circle cx="36" cy="12" r="4" class="fill-none stroke-ink/70" stroke-width="2"/><path d="M8 28 q8 -6 16 0 t16 0" class="stroke-lingon" stroke-width="3" fill="none" stroke-linecap="round"/></svg><p class="mt-4 font-medium">Send it back when it wears</p><p class="mt-1 text-[15px] text-muted">Re-seated, re-glazed or darned, free for life.</p></li>
    </ol>
  </section>

  <footer data-name="Footer" class="mx-6 grid gap-8 border-t border-line py-12 lg:mx-16 lg:grid-cols-2">
    <form class="flex flex-col gap-3"><label class="text-[15px] font-medium" for="letter">A letter each season, nothing more</label><div class="flex max-w-md gap-3"><input id="letter" class="min-w-0 flex-1 rounded-full border border-line bg-surface px-5 py-3 text-[15px]" placeholder="you@home.no" /><button class="rounded-full bg-brand px-6 py-3 text-[15px] font-medium text-brand-ink">Sign up</button></div></form>
    <p class="text-[14px] text-muted lg:text-right">hjem · Strandgaten 12, Bergen · Open Thursday to Saturday</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
