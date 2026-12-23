import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,500;1,400;1,500&family=Space+Mono:wght@400;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.966 0.012 105);
  --color-surface: oklch(0.937 0.018 112);
  --color-ink: oklch(0.27 0.03 145);
  --color-muted: oklch(0.47 0.03 140);
  --color-line: oklch(0.79 0.03 128);
  --color-brand: oklch(0.49 0.15 298);
  --color-brand-ink: oklch(0.97 0.01 105);
  --color-moss: oklch(0.5 0.08 135);
  --color-lichen: oklch(0.83 0.075 112);
  --color-grid: oklch(0.9 0.025 125);
  --color-grid-major: oklch(0.86 0.035 125);
  --font-display: "EB Garamond", Garamond, serif;
  --font-body: "EB Garamond", Garamond, serif;
  --font-mono: "Space Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.215 0.03 274);
  --color-surface: oklch(0.255 0.032 274);
  --color-ink: oklch(0.92 0.022 105);
  --color-muted: oklch(0.73 0.03 115);
  --color-line: oklch(0.4 0.03 268);
  --color-brand: oklch(0.75 0.12 298);
  --color-brand-ink: oklch(0.2 0.03 274);
  --color-moss: oklch(0.72 0.08 135);
  --color-lichen: oklch(0.7 0.08 112);
  --color-grid: oklch(0.26 0.03 272);
  --color-grid-major: oklch(0.3 0.034 270);
}
`;

const guidance = `Do
- Lay the page on graph paper: the body carries four CSS gradients (bg-[linear-gradient(var(--color-grid-major)_1px,transparent_1px),linear-gradient(90deg,var(--color-grid-major)_1px,transparent_1px),linear-gradient(var(--color-grid)_1px,transparent_1px),linear-gradient(90deg,var(--color-grid)_1px,transparent_1px)] with bg-[size:120px_120px,120px_120px,24px_24px,24px_24px]). Anything that holds reading text sits on bg-paper so the grid stays a ground, never behind words.
- Set names and reading text in EB Garamond: headings 400 weight at 56 to 112 px, leading 0.95; body 19 to 21 px. Every scientific name in italic, the authority (L.) roman.
- Set every code, grid reference, date, count and small label in font-mono (Space Mono) at 11 to 13 px, uppercase labels tracked 0.08em. Dates in herbarium form: 14.vii.2026.
- Frame specimens and plates like labels: a 2 px ink border, 4 px of paper, then a 1 px inner border; a typed header row (collection, number) above a ruled foot.
- Draw plants, maps and diagrams as line drawings: stroke-ink at 1 to 1.5 px, fill-paper only to hide what lies behind, the flower itself in stroke-brand, green parts in stroke-moss. Letter the parts (a, b, c) and caption them in italic.
- Number figures as plates (Plate XIV) and give a scale bar; give maps grid ticks and a north mark.
- Use the violet only for the subject: its flowers, its counts, its months, the one main action.
- Rule tables and logs with hairlines (border-line) and an ink rule at head and foot; right-align counts with tabular-nums.
- Working pages: fields are boxes on the graph paper with a mono label; tables are specimen lists, Latin names in italic, codes in mono; a page heading stays under 64 px.
Never
- Filled illustrations, gradients on pictures, photographs as decoration, rounded cards or shadows: corners are square.
- The violet as a page or panel background, or on more than the subject and one action.
- Sans-serif type, or mono for sentences longer than a label.
- A dense grid (under 20 px) or grid lines darker than --color-grid-major: graph paper is felt, not read.
- Common names without the Latin on a species, or Latin in roman.
- Emoji or icon sets for status: a typed word in a bordered label (Verified, Pending, Query).`;

const sample = `<!doctype html>
<title>Meadow clary · Meadow Count 2026</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper bg-[linear-gradient(var(--color-grid-major)_1px,transparent_1px),linear-gradient(90deg,var(--color-grid-major)_1px,transparent_1px),linear-gradient(var(--color-grid)_1px,transparent_1px),linear-gradient(90deg,var(--color-grid)_1px,transparent_1px)] bg-[size:120px_120px,120px_120px,24px_24px,24px_24px] text-ink font-body antialiased">
  <svg width="0" height="0" class="absolute" aria-hidden="true">
    <defs>
      <g id="leaf">
        <path d="M0 0 L-7 -13 Q-3.1 -19.1 2.6 -23.5 Q6.8 -27.9 12.3 -30.3 Q15.5 -35.8 21.9 -35.8 Q25.3 -41 31.5 -40.4 Q35.2 -45.3 41.2 -44.2 Q45.1 -48.7 50.8 -47.1 Q55 -51.2 60.5 -49.2 Q64.9 -53 70.1 -50.4 Q74.8 -53.8 79.7 -50.8 Q84.7 -53.9 89.4 -50.5 Q94.6 -53.1 99 -49.4 Q104.4 -51.6 108.6 -47.5 Q114.3 -49.3 118.3 -45 Q124.1 -46.4 127.9 -41.8 Q133.9 -42.9 137.5 -38 Q143.7 -38.8 147.2 -33.8 Q153.4 -34.3 156.8 -29 Q163.1 -29.3 166.5 -23.9 Q172.9 -23.9 176.1 -18.4 Q182.6 -18.2 185.7 -12.6 Q192.2 -12.3 195.4 -6.5 Q202 -5.9 205 -0 L205 0 Q200.8 4.1 195.4 6.1 Q192.2 11.7 185.7 11.8 Q182.5 17.3 176.1 17.3 Q172.8 22.7 166.5 22.4 Q163.1 27.7 156.8 27.3 Q153.3 32.4 147.2 31.7 Q143.6 36.7 137.5 35.8 Q133.8 40.5 127.9 39.3 Q124 43.8 118.3 42.3 Q114.2 46.6 108.6 44.7 Q104.4 48.7 99 46.4 Q94.5 50.1 89.4 47.5 Q84.7 50.8 79.7 47.8 Q74.8 50.8 70.1 47.4 Q64.9 50 60.5 46.2 Q55 48.4 50.8 44.3 Q45.1 46 41.2 41.5 Q35.3 42.8 31.5 38 Q25.4 38.8 21.9 33.7 Q15.6 33.9 12.3 28.5 Q5.7 28 2.6 22.1 Q-3 18 -7 12.2 L0 0 Z" />
        <path d="M0 0 C71.8 -3 143.5 -3 202 0 M20.5 -1.5 Q30.8 -19.3 56.5 -41.6 M47.1 -1.5 Q57.4 -25.3 83.2 -43.7 M73.8 -1.5 Q84 -27.9 109.8 -40.6 M100.5 -1.5 Q110.7 -27 136.5 -33.1 M127.1 -1.5 Q137.3 -23.2 163.1 -22.1 M153.8 -1.5 Q164 -16.8 189.8 -8.7 M20.5 1.5 Q30.8 19.3 56.5 41.6 M47.1 1.5 Q57.4 25.3 83.2 43.7 M73.8 1.5 Q84 27.9 109.8 40.6 M100.5 1.5 Q110.7 27 136.5 33.1 M127.1 1.5 Q137.3 23.2 163.1 22.1 M153.8 1.5 Q164 16.8 189.8 8.7" class="fill-none" stroke-width="0.8" />
        <path d="M32.9 -18.4 L58 -19.9 M44.6 -30.7 L68.1 -31.2 M59.5 -21.8 L84.7 -20.6 M71.3 -34.2 L94.7 -30.9 M86.2 -22.5 L111.3 -19 M97.9 -33.4 L121.4 -27.1 M112.8 -20.5 L138 -15.3 M124.6 -28.8 L148 -20.4 M139.5 -16.4 L164.6 -10.1 M151.2 -21.2 L174.7 -11.5 M32.9 18.4 L58 19.9 M44.6 30.7 L68.1 31.2 M59.5 21.8 L84.7 20.6 M71.3 34.2 L94.7 30.9 M86.2 22.5 L111.3 19 M97.9 33.4 L121.4 27.1 M112.8 20.5 L138 15.3 M124.6 28.8 L148 20.4 M139.5 16.4 L164.6 10.1 M151.2 21.2 L174.7 11.5" class="fill-none" stroke-width="0.5" />
      </g>
      <g id="flower">
        <path d="M0 0 C6 -2 12 -5 16 -9 M2 4 C8 3 14 0 19 -4 M16 -9 L21 -14 M19 -4 L25 -6" class="fill-none stroke-moss" />
        <path d="M24 -12 C22 -30 34 -46 52 -46 C62 -46 66 -38 64 -30 C58 -36 48 -36 40 -28 C34 -22 30 -16 28 -12 Z" class="fill-paper stroke-brand" />
        <path d="M28 -12 C36 -12 46 -6 48 2 C42 4 34 0 24 -6 Z" class="fill-paper stroke-brand" />
        <path d="M64 -30 C70 -24 72 -18 70 -12 M44 -38 C50 -40 56 -40 60 -36" class="fill-none stroke-brand" stroke-width="0.8" />
      </g>
      <g id="bud">
        <path d="M0 0 C6 -2 10 -6 13 -11 M1 3 C7 2 12 -2 16 -6 M13 -11 C16 -10 17 -8 16 -6" class="fill-none stroke-moss" />
      </g>
    </defs>
  </svg>

  <header data-name="Header" class="border-b border-ink bg-paper">
    <div class="flex items-center justify-between gap-4 px-5 py-4 lg:px-14">
      <a class="flex items-baseline gap-2.5"><span class="font-display text-[26px] leading-none tracking-tight lg:text-[30px]">Meadow Count</span><span class="font-mono text-xs text-muted">2026</span></a>
      <nav class="hidden items-baseline gap-9 text-[19px] md:flex">
        <a class="border-b border-ink">Species</a><a class="text-muted">Transects</a><a class="text-muted">My log</a><a class="text-muted">Field guide</a>
      </nav>
      <span class="hidden font-mono text-[11px] uppercase tracking-[0.08em] text-muted sm:inline">Vol. V-0417 · T. Veer</span>
    </div>
  </header>

  <main class="px-5 lg:px-14">
    <p class="flex flex-wrap gap-x-2 pt-6 font-mono text-[11px] uppercase tracking-[0.08em] text-muted lg:pt-8"><span>Species</span><span>/</span><span>Lamiaceae</span><span>/</span><span class="text-ink">Salvia pratensis</span></p>

    <section data-name="Species" class="grid gap-10 pt-6 pb-14 lg:grid-cols-12 lg:gap-14 lg:pt-8 lg:pb-20">
      <figure data-name="Plate" class="border-2 border-ink bg-paper p-1 lg:col-span-7 lg:self-start">
        <div class="border border-ink">
          <div class="flex items-baseline justify-between gap-3 border-b border-ink px-3 py-2 font-mono text-[11px] uppercase tracking-[0.08em] lg:px-5">
            <span>Plate XIV</span><span class="hidden font-display text-[17px] normal-case tracking-normal italic sm:inline">Salvia pratensis <span class="not-italic">L.</span></span><span>× 0.4</span>
          </div>
          <svg viewBox="0 0 760 760" class="block h-auto w-full" role="img" aria-label="Line drawing of meadow clary: a rosette of wrinkled leaves, a square stem and whorls of hooded violet flowers, with one flower enlarged">
            <g transform="translate(0 10)" class="stroke-ink" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
              <use href="#leaf" transform="translate(300 664) rotate(-48) scale(0.72)" class="fill-paper" />
              <use href="#leaf" transform="translate(268 664) scale(-0.72 0.72) rotate(-48)" class="fill-paper" />
              <path d="M282 690 C280 600 284 480 280 380 C277 300 281 220 279 128 M287 690 C285 600 289 480 285 380 C282 300 286 220 283 130" class="fill-none" />
              <path d="M180 690 C230 688 340 688 420 690 M200 690 L194 698 M232 690 L230 700 M262 690 L266 700 M318 690 L314 699 M356 690 L362 698 M396 690 L392 697" class="fill-none" stroke-width="0.9" />
              <path d="M284 690 C300 684 318 676 338 668" class="fill-none" />
              <use href="#leaf" transform="translate(338 668) rotate(-8)" class="fill-paper" />
              <path d="M284 690 C268 684 250 676 230 670" class="fill-none" />
              <use href="#leaf" transform="translate(230 670) scale(-1 1) rotate(-8)" class="fill-paper" />
              <use href="#leaf" transform="translate(286 470) rotate(-30) scale(0.4)" class="fill-paper" />
              <use href="#leaf" transform="translate(281 470) scale(-0.4 0.4) rotate(-30)" class="fill-paper" />
              <path d="M286 404 C292 400 298 400 304 403 C298 407 292 407 286 404 M281 404 C275 400 269 400 263 403 C269 407 275 407 281 404" class="fill-paper stroke-moss" />
              <use href="#flower" transform="translate(285 400) rotate(-6)" />
              <use href="#flower" transform="translate(280 400) scale(-1 1) rotate(-6)" />
              <use href="#flower" transform="translate(284 336) rotate(-10) scale(0.96)" />
              <use href="#flower" transform="translate(280 336) scale(-0.96 0.96) rotate(-10)" />
              <use href="#flower" transform="translate(283 274) rotate(-14) scale(0.9)" />
              <use href="#flower" transform="translate(280 274) scale(-0.9 0.9) rotate(-14)" />
              <use href="#flower" transform="translate(282 216) rotate(-18) scale(0.78)" />
              <use href="#flower" transform="translate(280 216) scale(-0.72 0.72) rotate(-20)" />
              <use href="#bud" transform="translate(282 172) rotate(-30)" />
              <use href="#bud" transform="translate(280 172) scale(-1 1) rotate(-30)" />
              <use href="#bud" transform="translate(281 146) rotate(-55) scale(0.8)" />
              <use href="#bud" transform="translate(280 146) scale(-0.8 0.8) rotate(-55)" />
              <path d="M279 128 C278 120 280 114 283 110 C284 116 284 122 283 130" class="fill-paper stroke-moss" />
            </g>
            <circle cx="586" cy="150" r="92" class="fill-paper stroke-ink" stroke-width="1" />
            <g transform="translate(520 190) scale(1.9)" class="stroke-ink" stroke-width="0.7" stroke-linecap="round" stroke-linejoin="round"><use href="#flower" /></g>
            <path d="M494 168 C440 200 380 280 352 322" class="fill-none stroke-ink" stroke-width="0.8" stroke-dasharray="2 4" />
            <g class="fill-ink font-display max-sm:hidden" font-size="17" font-style="italic">
              <text x="610" y="270">a.</text><text x="630" y="270">flower, side, × 2</text>
              <text x="74" y="358">b.</text><text x="94" y="358">calyx, two-lipped</text>
              <text x="560" y="662">c.</text><text x="580" y="662">basal leaf, wrinkled</text>
              <text x="74" y="528">d.</text><text x="94" y="528">square stem</text>
            </g>
            <path d="M222 352 L252 404 M190 524 L276 528 M556 656 L530 662" class="fill-none stroke-ink max-sm:hidden" stroke-width="0.6" />
            <g class="stroke-ink" stroke-width="1"><path d="M40 728 L120 728 M40 722 L40 734 M80 724 L80 732 M120 722 L120 734" class="fill-none" /></g>
            <text x="40" y="750" class="fill-muted font-mono" font-size="11">0 — 4 cm</text>
          </svg>
          <p class="border-t border-ink px-3 py-2 text-[16px] leading-snug italic sm:hidden">a. flower, side, × 2 · b. calyx, two-lipped · c. basal leaf, wrinkled · d. square stem</p>
          <div class="flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-ink px-3 py-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted lg:px-5">
            <span>Drawn from MC26-0147, T4</span><span>Del. H. Lusk</span>
          </div>
        </div>
      </figure>

      <div class="lg:col-span-5 lg:pt-4">
        <p class="font-mono text-[11px] uppercase tracking-[0.08em] text-moss">Indicator species 14 of 62 · Chalk grassland</p>
        <h1 class="mt-4 font-display text-6xl leading-[0.92] tracking-tight sm:text-7xl lg:text-[104px]">Meadow clary</h1>
        <p class="mt-3 font-display text-[28px] leading-tight italic lg:text-[34px]">Salvia pratensis <span class="not-italic text-muted">L.</span></p>
        <p class="mt-6 max-w-lg text-[20px] leading-[1.5] lg:text-[21px]">A tall violet sage of old, unploughed chalk turf. Its flowers open in whorls up a square stem from late May; a bee landing on the lower lip pulls the anthers down onto its back.</p>

        <dl class="mt-8 grid grid-cols-3 border-y border-ink bg-paper">
          <div class="py-3 pr-3"><dt class="font-mono text-[10px] uppercase tracking-[0.08em] text-muted sm:text-[11px]">Spikes</dt><dd class="mt-1 font-display text-3xl tabular-nums text-brand lg:text-4xl">1,284</dd></div>
          <div class="border-l border-line px-3 py-3"><dt class="font-mono text-[10px] uppercase tracking-[0.08em] text-muted sm:text-[11px]">Transects</dt><dd class="mt-1 font-display text-3xl tabular-nums lg:text-4xl">9<span class="text-xl text-muted"> / 14</span></dd></div>
          <div class="border-l border-line py-3 pl-3"><dt class="font-mono text-[10px] uppercase tracking-[0.08em] text-muted sm:text-[11px]">On 2025</dt><dd class="mt-1 font-display text-3xl tabular-nums lg:text-4xl">+18<span class="text-xl text-muted"> %</span></dd></div>
        </dl>

        <div data-name="Flowering" class="mt-8">
          <p class="flex justify-between gap-3 font-mono text-[11px] uppercase tracking-[0.08em] text-muted"><span>Flowering</span><span>Peak 21.vi.2026</span></p>
          <ol class="mt-2 grid grid-cols-12 border-t border-l border-ink bg-paper font-mono text-[11px]">
            <li class="border-r border-b border-ink"><span class="block h-9"></span><span class="block border-t border-line py-1 text-center text-muted">J</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9"></span><span class="block border-t border-line py-1 text-center text-muted">F</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9"></span><span class="block border-t border-line py-1 text-center text-muted">M</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9"></span><span class="block border-t border-line py-1 text-center text-muted">A</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9 bg-[repeating-linear-gradient(135deg,var(--color-brand)_0_1px,transparent_1px_6px)]"></span><span class="block border-t border-line py-1 text-center">M</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9 bg-brand"></span><span class="block border-t border-line py-1 text-center font-bold text-brand">J</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9 bg-brand"></span><span class="block border-t border-line py-1 text-center font-bold text-brand">J</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9 bg-[repeating-linear-gradient(135deg,var(--color-brand)_0_1px,transparent_1px_6px)]"></span><span class="block border-t border-line py-1 text-center">A</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9"></span><span class="block border-t border-line py-1 text-center text-muted">S</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9"></span><span class="block border-t border-line py-1 text-center text-muted">O</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9"></span><span class="block border-t border-line py-1 text-center text-muted">N</span></li>
            <li class="border-r border-b border-ink"><span class="block h-9"></span><span class="block border-t border-line py-1 text-center text-muted">D</span></li>
          </ol>
          <p class="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-muted"><span class="flex items-center gap-2"><span class="inline-block size-3 bg-brand"></span>in flower</span><span class="flex items-center gap-2"><span class="inline-block size-3 border border-brand bg-[repeating-linear-gradient(135deg,var(--color-brand)_0_1px,transparent_1px_4px)]"></span>first and last spikes</span><span>19.v to 2.viii</span></p>
        </div>

        <div data-name="Specimen label" class="mt-10 max-w-md border-2 border-ink bg-paper p-1">
          <div class="border border-ink px-4 py-3 font-mono text-[12px] leading-[1.75]">
            <div class="flex justify-between gap-3 border-b border-ink pb-1.5 uppercase tracking-[0.08em]"><span>Meadow Count 2026</span><span>No. 0147</span></div>
            <p class="mt-2 font-display text-2xl leading-tight italic">Salvia pratensis <span class="not-italic">L.</span></p>
            <dl class="mt-2 grid grid-cols-[52px_1fr] gap-x-3">
              <dt class="text-muted">Fam.</dt><dd>Lamiaceae</dd>
              <dt class="text-muted">Loc.</dt><dd>Fallowmere Down, S. slope, T4</dd>
              <dt class="text-muted">Grid</dt><dd>SU 4127 2236 · alt. 142 m</dd>
              <dt class="text-muted">Coll.</dt><dd>T. Veer, 14.vii.2026</dd>
              <dt class="text-muted">Det.</dt><dd>H. Lusk</dd>
            </dl>
          </div>
        </div>
      </div>
    </section>

    <section data-name="Where counted" class="grid grid-cols-1 gap-10 border-t-2 border-ink py-14 lg:grid-cols-12 lg:gap-14 lg:py-20">
      <div class="lg:col-span-8">
        <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 class="font-display text-4xl leading-none tracking-tight lg:text-[56px]">Where it was counted</h2>
          <p class="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Fallowmere Down · 14 fixed transects</p>
        </div>
        <figure class="mt-6 border-2 border-ink bg-paper p-1">
          <div class="flex flex-row-reverse overflow-x-auto border border-ink">
            <svg viewBox="0 0 760 440" class="block h-auto w-full min-w-[600px] shrink-0" role="img" aria-label="Map of Fallowmere Down with its contours and fourteen transects; circles show how many meadow clary spikes each transect held">
              <g class="fill-none stroke-moss" stroke-width="0.9" opacity="0.7">
                <path d="M140 110 C260 70 520 70 640 120 C690 190 650 320 540 360 C400 400 200 380 140 310 C100 250 100 160 140 110 Z" />
                <path d="M220 150 C320 120 500 120 580 160 C610 210 580 290 500 310 C400 335 270 320 220 280 C190 240 190 180 220 150 Z" />
                <path d="M300 185 C360 165 470 165 510 190 C530 220 510 260 460 270 C400 282 320 272 300 250 C285 230 285 200 300 185 Z" />
                <path d="M370 205 C400 198 440 198 455 210 C462 225 450 240 425 243 C400 246 375 240 368 228 C364 220 365 210 370 205 Z" />
              </g>
              <path d="M54 52 C200 18 520 8 706 64 C760 160 724 362 604 414 C420 452 160 434 66 364 C8 282 8 120 54 52 Z" class="fill-none stroke-ink" stroke-width="1.4" stroke-dasharray="10 4 2 4" />
              <path d="M0 400 C120 380 220 300 330 290 C420 282 520 320 600 300 C680 280 720 230 760 220" class="fill-none stroke-ink" stroke-width="1" stroke-dasharray="3 4" />
              <g class="fill-none stroke-moss" stroke-width="1"><circle cx="96" cy="410" r="7" /><circle cx="114" cy="414" r="9" /><circle cx="134" cy="418" r="6" /><circle cx="680" cy="396" r="8" /><circle cx="698" cy="388" r="6" /><circle cx="44" cy="300" r="8" /></g>
              <text x="410" y="226" class="fill-muted font-mono" font-size="11">142</text>
              <path d="M720 26 L720 62 M712 40 L720 26 L728 40" class="fill-none stroke-ink" stroke-width="1.2" />
              <text x="716" y="80" class="fill-ink font-mono" font-size="11">N</text>
              <g class="stroke-ink" stroke-width="2" stroke-linecap="round">
                <path d="M200 74 L320 62" /><path d="M360 64 L480 82" /><path d="M520 92 L640 122" /><path d="M240 160 L350 172" /><path d="M540 210 L620 288" /><path d="M90 272 L210 292" /><path d="M410 292 L520 322" /><path d="M300 380 L430 400" /><path d="M80 170 L200 182" />
              </g>
              <g class="stroke-muted" stroke-width="1.4" stroke-dasharray="4 4"><path d="M60 92 L170 74" /><path d="M660 160 L720 260" /><path d="M390 172 L500 192" /><path d="M250 272 L370 292" /><path d="M120 372 L250 392" /></g>
              <g class="fill-none stroke-brand" stroke-width="1.5">
                <circle cx="260" cy="68" r="6.1" /><circle cx="420" cy="73" r="13.2" /><circle cx="580" cy="107" r="17.7" /><circle cx="140" cy="176" r="11.3" /><circle cx="295" cy="166" r="8.8" /><circle cx="580" cy="249" r="10.7" /><circle cx="150" cy="282" r="7.1" /><circle cx="465" cy="307" r="9.8" /><circle cx="365" cy="390" r="7.1" />
              </g>
              <g class="fill-brand font-mono" font-size="11" font-weight="700">
                <text x="270" y="56">46</text><text x="438" y="56">212</text><text x="602" y="92">388</text><text x="156" y="160">157</text><text x="308" y="152">96</text><text x="596" y="236">141</text><text x="162" y="270">63</text><text x="480" y="294">118</text><text x="378" y="376">63</text>
              </g>
              <g class="fill-ink font-mono" font-size="10">
                <text x="184" y="90">T2</text><text x="342" y="60">T3</text><text x="504" y="88">T4</text><text x="62" y="166">T6</text><text x="222" y="156">T7</text><text x="628" y="296">T9</text><text x="70" y="270">T10</text><text x="398" y="314">T12</text><text x="282" y="378">T14</text>
              </g>
              <g class="fill-muted font-mono" font-size="10">
                <text x="40" y="88">T1</text><text x="676" y="150">T5</text><text x="372" y="168">T8</text><text x="226" y="270">T11</text><text x="112" y="364">T13</text>
              </g>
              <g class="fill-muted font-mono" font-size="9.5">
                <text x="6" y="14">SU 4090</text><text x="186" y="14">4100</text><text x="376" y="14">4110</text><text x="566" y="14">4120</text>
                <text x="6" y="132">2250</text><text x="6" y="252">2220</text><text x="6" y="372">2190</text>
              </g>
              <g class="stroke-muted" stroke-width="0.8"><path d="M190 18 L190 26 M380 18 L380 26 M570 18 L570 26 M40 128 L48 128 M40 248 L48 248 M40 368 L48 368" /></g>
            </svg>
          </div>
          <figcaption class="flex flex-wrap gap-x-6 gap-y-1 border-t border-ink px-3 py-2 font-mono text-[11px] text-muted lg:px-4">
            <span class="flex items-center gap-2"><svg viewBox="0 0 14 14" class="size-3.5"><circle cx="7" cy="7" r="5.5" class="fill-none stroke-brand" stroke-width="1.5" /></svg>spikes, area to scale</span>
            <span class="flex items-center gap-2"><svg viewBox="0 0 24 6" class="h-1.5 w-6"><path d="M0 3 L24 3" class="stroke-muted" stroke-width="1.4" stroke-dasharray="4 4" /></svg>walked, none found</span>
            <span class="flex items-center gap-2"><svg viewBox="0 0 24 6" class="h-1.5 w-6"><path d="M0 3 L24 3" class="stroke-ink" stroke-width="1.2" stroke-dasharray="7 3 2 3" /></svg>reserve boundary</span>
          </figcaption>
        </figure>
      </div>

      <div data-name="Transect counts" class="lg:col-span-4 lg:pt-[72px]">
        <table class="w-full bg-paper text-left">
          <thead class="border-y-2 border-ink font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
            <tr><th class="py-2 font-normal">Transect</th><th class="py-2 font-normal">Start</th><th class="py-2 text-right font-normal">Spikes</th></tr>
          </thead>
          <tbody class="divide-y divide-line text-[18px] tabular-nums">
            <tr><td class="py-2 font-mono text-[13px]">T4</td><td class="py-2 font-mono text-[12px] text-muted">SU 4127 2236</td><td class="py-2 text-right">388</td></tr>
            <tr><td class="py-2 font-mono text-[13px]">T3</td><td class="py-2 font-mono text-[12px] text-muted">SU 4110 2251</td><td class="py-2 text-right">212</td></tr>
            <tr><td class="py-2 font-mono text-[13px]">T6</td><td class="py-2 font-mono text-[12px] text-muted">SU 4098 2230</td><td class="py-2 text-right">157</td></tr>
            <tr><td class="py-2 font-mono text-[13px]">T9</td><td class="py-2 font-mono text-[12px] text-muted">SU 4152 2218</td><td class="py-2 text-right">141</td></tr>
            <tr><td class="py-2 font-mono text-[13px]">T12</td><td class="py-2 font-mono text-[12px] text-muted">SU 4139 2195</td><td class="py-2 text-right">118</td></tr>
            <tr><td class="py-2 font-mono text-[13px]">T7</td><td class="py-2 font-mono text-[12px] text-muted">SU 4116 2226</td><td class="py-2 text-right">96</td></tr>
            <tr><td class="py-2 font-mono text-[13px]">T10</td><td class="py-2 font-mono text-[12px] text-muted">SU 4096 2207</td><td class="py-2 text-right">63</td></tr>
            <tr><td class="py-2 font-mono text-[13px]">T14</td><td class="py-2 font-mono text-[12px] text-muted">SU 4124 2188</td><td class="py-2 text-right">63</td></tr>
            <tr><td class="py-2 font-mono text-[13px]">T2</td><td class="py-2 font-mono text-[12px] text-muted">SU 4101 2254</td><td class="py-2 text-right">46</td></tr>
            <tr><td class="py-2 font-mono text-[13px] text-muted" colspan="2">T1 T5 T8 T11 T13</td><td class="py-2 text-right text-muted">0</td></tr>
          </tbody>
          <tfoot class="border-y-2 border-ink">
            <tr><td class="py-2 font-mono text-[11px] uppercase tracking-[0.08em]" colspan="2">Total, 14 transects</td><td class="py-2 text-right font-display text-2xl tabular-nums text-brand">1,284</td></tr>
          </tfoot>
        </table>
        <p class="mt-4 text-[17px] leading-snug text-muted italic">Counted between 19.v and 2.viii.2026 by 23 volunteers on 31 visits.</p>
      </div>
    </section>

    <section data-name="Similar species" class="border-t-2 border-ink py-14 lg:py-20">
      <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 class="font-display text-4xl leading-none tracking-tight lg:text-[56px]">How to tell it apart</h2>
        <p class="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Three violet hoods on the same slope</p>
      </div>
      <div class="mt-8 grid gap-8 lg:mt-10 lg:grid-cols-[180px_repeat(3,minmax(0,1fr))] lg:grid-rows-[auto_repeat(4,auto)] lg:gap-x-0 lg:gap-y-0">
        <div class="hidden bg-paper lg:row-span-5 lg:grid lg:grid-rows-subgrid font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
          <span></span>
          <span class="border-t border-ink py-4">Flower</span><span class="border-t border-line py-4">Upper lip</span><span class="border-t border-line py-4">Leaves</span><span class="border-t border-line border-b py-4">In flower</span>
        </div>
        <article class="border-t-2 border-brand bg-paper lg:row-span-5 lg:grid lg:grid-rows-subgrid lg:border-t-0 lg:px-6">
          <header class="flex items-end justify-between gap-4 pt-3 pb-4 lg:pt-0">
            <span><span class="block font-display text-[26px] leading-tight">Meadow clary</span><span class="block text-[19px] italic text-muted">Salvia pratensis</span></span>
            <svg viewBox="-4 -52 84 64" class="h-14 w-20 shrink-0 stroke-ink" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#flower" /></svg>
          </header>
          <p class="border-t border-ink py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">Flower</span>20 to 30 mm, deep violet</p>
          <p class="border-t border-line py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">Upper lip</span>A tall sickle hood; the style sticks out past it</p>
          <p class="border-t border-line py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">Leaves</span>Mostly in a basal rosette, long-stalked, wrinkled</p>
          <p class="border-t border-b border-line py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">In flower</span>Late May to July</p>
        </article>
        <article class="border-t-2 border-ink bg-paper lg:row-span-5 lg:grid lg:grid-rows-subgrid lg:border-t-0 lg:border-l lg:border-line lg:px-6">
          <header class="flex items-end justify-between gap-4 pt-3 pb-4 lg:pt-0">
            <span><span class="block font-display text-[26px] leading-tight">Wild clary</span><span class="block text-[19px] italic text-muted">Salvia verbenaca</span></span>
            <svg viewBox="-4 -40 84 52" class="h-14 w-20 shrink-0 fill-none stroke-ink" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M0 0 C6 -2 12 -5 16 -9 M2 4 C8 3 14 0 19 -4" class="stroke-moss" /><path d="M20 -10 C22 -22 30 -28 38 -26 C36 -20 30 -14 24 -10 Z M24 -8 C30 -8 36 -4 36 2 C30 2 26 -2 22 -5" class="fill-paper stroke-brand" /></svg>
          </header>
          <p class="border-t border-ink py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">Flower</span>6 to 15 mm, paler, often barely open</p>
          <p class="border-t border-line py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">Upper lip</span>Short and nearly straight</p>
          <p class="border-t border-line py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">Leaves</span>Deeply toothed, climbing the stem in pairs</p>
          <p class="border-t border-b border-line py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">In flower</span>May to October</p>
        </article>
        <article class="border-t-2 border-ink bg-paper lg:row-span-5 lg:grid lg:grid-rows-subgrid lg:border-t-0 lg:border-l lg:border-line lg:px-6">
          <header class="flex items-end justify-between gap-4 pt-3 pb-4 lg:pt-0">
            <span><span class="block font-display text-[26px] leading-tight">Selfheal</span><span class="block text-[19px] italic text-muted">Prunella vulgaris</span></span>
            <svg viewBox="0 0 60 60" class="h-14 w-14 shrink-0 fill-none stroke-ink" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M30 58 L30 42 M18 26 C18 18 42 18 42 26 L42 40 C42 44 18 44 18 40 Z" class="stroke-moss" /><path d="M18 30 L42 30 M18 35 L42 35 M30 22 L30 42" class="stroke-moss" stroke-width="0.6" /><path d="M22 22 C20 12 30 8 32 16 M34 20 C36 10 46 12 42 22 M26 18 C24 8 34 2 36 12" class="fill-paper stroke-brand" /></svg>
          </header>
          <p class="border-t border-ink py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">Flower</span>10 to 15 mm, on a dense square head</p>
          <p class="border-t border-line py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">Upper lip</span>A small hood over purple-edged bracts</p>
          <p class="border-t border-line py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">Leaves</span>Untoothed, in pairs on creeping stems</p>
          <p class="border-t border-b border-line py-4 text-[18px] leading-snug"><span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted lg:hidden">In flower</span>June to September, mown turf</p>
        </article>
      </div>
    </section>

    <section data-name="Observations" class="border-t-2 border-ink py-14 lg:py-20">
      <div class="grid gap-6 lg:grid-cols-12 lg:items-end">
        <div class="lg:col-span-8">
          <h2 class="font-display text-4xl leading-none tracking-tight lg:text-[56px]">Your recent observations</h2>
          <p class="mt-3 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">T. Veer · V-0417 · 31 visits, 412 records this season</p>
        </div>
        <div class="flex flex-wrap items-center gap-3 lg:col-span-4 lg:justify-end">
          <div class="flex border border-ink bg-paper font-mono text-[11px] uppercase tracking-[0.08em]">
            <a class="bg-ink px-3 py-2 text-paper">All</a><a class="border-l border-ink px-3 py-2">Pending 1</a><a class="border-l border-ink px-3 py-2">Query 1</a>
          </div>
          <a class="bg-brand px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-brand-ink">Add a record</a>
        </div>
      </div>

      <div class="mt-8 hidden border-y-2 border-ink py-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted lg:grid lg:grid-cols-[112px_44px_124px_minmax(0,1.2fr)_minmax(0,1fr)_64px_96px] lg:gap-x-5">
        <span>Date</span><span>Tr.</span><span>Grid ref</span><span>Taxon</span><span>Note</span><span class="text-right">Count</span><span>Status</span>
      </div>
      <ol class="mt-6 border-t-2 border-ink bg-paper lg:mt-0 lg:border-t-0">
        <li class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 border-b border-line py-4 lg:grid-cols-[112px_44px_124px_minmax(0,1.2fr)_minmax(0,1fr)_64px_96px] lg:gap-x-5 lg:py-3">
          <span class="order-3 col-span-2 flex flex-wrap gap-x-3 font-mono text-[12px] text-muted lg:contents"><span class="lg:order-none">14.vii · 07:40</span><span class="lg:order-none">T4</span><span class="lg:order-none">SU 4127 2236</span></span>
          <span class="order-1 lg:order-none"><i class="text-[19px]">Salvia pratensis</i> <span class="text-[16px] text-muted">meadow clary</span></span>
          <span class="order-4 col-span-2 text-[16px] leading-snug text-muted italic lg:order-none lg:col-span-1">Peak; bumblebees on the lower whorls</span>
          <span class="order-2 text-right font-display text-[22px] tabular-nums text-brand lg:order-none">61</span>
          <span class="order-5 col-span-2 lg:order-none lg:col-span-1"><span class="inline-block border border-moss px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-moss">Verified</span></span>
        </li>
        <li class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 border-b border-line py-4 lg:grid-cols-[112px_44px_124px_minmax(0,1.2fr)_minmax(0,1fr)_64px_96px] lg:gap-x-5 lg:py-3">
          <span class="order-3 col-span-2 flex flex-wrap gap-x-3 font-mono text-[12px] text-muted lg:contents"><span class="lg:order-none">14.vii · 07:55</span><span class="lg:order-none">T4</span><span class="lg:order-none">SU 4131 2240</span></span>
          <span class="order-1 lg:order-none"><i class="text-[19px]">Anthyllis vulneraria</i> <span class="text-[16px] text-muted">kidney vetch</span></span>
          <span class="order-4 col-span-2 text-[16px] leading-snug text-muted italic lg:order-none lg:col-span-1">Small blues laying</span>
          <span class="order-2 text-right font-display text-[22px] tabular-nums lg:order-none">230</span>
          <span class="order-5 col-span-2 lg:order-none lg:col-span-1"><span class="inline-block border border-moss px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-moss">Verified</span></span>
        </li>
        <li class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 border-b border-line py-4 lg:grid-cols-[112px_44px_124px_minmax(0,1.2fr)_minmax(0,1fr)_64px_96px] lg:gap-x-5 lg:py-3">
          <span class="order-3 col-span-2 flex flex-wrap gap-x-3 font-mono text-[12px] text-muted lg:contents"><span class="lg:order-none">11.vii · 18:10</span><span class="lg:order-none">T9</span><span class="lg:order-none">SU 4152 2218</span></span>
          <span class="order-1 lg:order-none"><i class="text-[19px]">Salvia pratensis</i> <span class="text-[16px] text-muted">meadow clary</span></span>
          <span class="order-4 col-span-2 text-[16px] leading-snug text-muted italic lg:order-none lg:col-span-1">Two white-flowered spikes by the post</span>
          <span class="order-2 text-right font-display text-[22px] tabular-nums text-brand lg:order-none">24</span>
          <span class="order-5 col-span-2 lg:order-none lg:col-span-1"><span class="inline-block border border-dashed border-ink px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]">Pending</span></span>
        </li>
        <li class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 border-b border-line py-4 lg:grid-cols-[112px_44px_124px_minmax(0,1.2fr)_minmax(0,1fr)_64px_96px] lg:gap-x-5 lg:py-3">
          <span class="order-3 col-span-2 flex flex-wrap gap-x-3 font-mono text-[12px] text-muted lg:contents"><span class="lg:order-none">11.vii · 18:40</span><span class="lg:order-none">T9</span><span class="lg:order-none">SU 4150 2215</span></span>
          <span class="order-1 lg:order-none"><i class="text-[19px]">Gymnadenia conopsea</i> <span class="text-[16px] text-muted">fragrant orchid</span></span>
          <span class="order-4 col-span-2 text-[16px] leading-snug text-muted italic lg:order-none lg:col-span-1">Mostly over; counted the stems</span>
          <span class="order-2 text-right font-display text-[22px] tabular-nums lg:order-none">17</span>
          <span class="order-5 col-span-2 lg:order-none lg:col-span-1"><span class="inline-block border border-moss px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-moss">Verified</span></span>
        </li>
        <li class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 border-b border-line py-4 lg:grid-cols-[112px_44px_124px_minmax(0,1.2fr)_minmax(0,1fr)_64px_96px] lg:gap-x-5 lg:py-3">
          <span class="order-3 col-span-2 flex flex-wrap gap-x-3 font-mono text-[12px] text-muted lg:contents"><span class="lg:order-none">06.vii · 09:15</span><span class="lg:order-none">T12</span><span class="lg:order-none">SU 4141 2196</span></span>
          <span class="order-1 lg:order-none"><i class="text-[19px]">Salvia verbenaca</i> <span class="text-[16px] text-muted">wild clary?</span></span>
          <span class="order-4 col-span-2 text-[16px] leading-snug text-muted italic lg:order-none lg:col-span-1">Small flowers, toothed leaves; photo attached</span>
          <span class="order-2 text-right font-display text-[22px] tabular-nums lg:order-none">3</span>
          <span class="order-5 col-span-2 lg:order-none lg:col-span-1"><span class="inline-block border border-brand px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-brand">Query</span></span>
        </li>
        <li class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 border-b-2 border-ink py-4 lg:grid-cols-[112px_44px_124px_minmax(0,1.2fr)_minmax(0,1fr)_64px_96px] lg:gap-x-5 lg:py-3">
          <span class="order-3 col-span-2 flex flex-wrap gap-x-3 font-mono text-[12px] text-muted lg:contents"><span class="lg:order-none">29.vi · 08:20</span><span class="lg:order-none">T3</span><span class="lg:order-none">SU 4110 2251</span></span>
          <span class="order-1 lg:order-none"><i class="text-[19px]">Campanula glomerata</i> <span class="text-[16px] text-muted">clustered bellflower</span></span>
          <span class="order-4 col-span-2 text-[16px] leading-snug text-muted italic lg:order-none lg:col-span-1">First of the year on the top bank</span>
          <span class="order-2 text-right font-display text-[22px] tabular-nums lg:order-none">42</span>
          <span class="order-5 col-span-2 lg:order-none lg:col-span-1"><span class="inline-block border border-moss px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-moss">Verified</span></span>
        </li>
      </ol>
      <p class="mt-4 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Showing 6 of 412 · <a class="text-ink underline underline-offset-4">Whole log</a></p>
    </section>
  </main>

  <footer data-name="Colophon" class="border-t-2 border-ink bg-paper px-5 py-6 lg:px-14">
    <p class="max-w-3xl text-[17px] leading-snug text-muted italic">Meadow Count is a volunteer survey of the chalk downs, walked on the same fourteen lines every summer since 2019. Records are checked by the county recorder before they count.</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
