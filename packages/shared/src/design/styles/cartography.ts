import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Barlow+Condensed:wght@400;500;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.95 0.025 95);
  --color-surface: oklch(0.91 0.035 110);
  --color-ink: oklch(0.3 0.03 240);
  --color-muted: oklch(0.5 0.03 230);
  --color-line: oklch(0.72 0.04 80);
  --color-brand: oklch(0.55 0.15 30);
  --color-brand-ink: oklch(0.96 0.02 95);
  --color-sea: oklch(0.82 0.05 220);
  --color-land: oklch(0.88 0.06 120);
  --color-high: oklch(0.8 0.07 85);
  --font-display: "Libre Caslon Text", Georgia, serif;
  --font-body: "Libre Caslon Text", Georgia, serif;
  --font-label: "Barlow Condensed", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.22 0.02 240);
  --color-surface: oklch(0.27 0.025 240);
  --color-ink: oklch(0.92 0.02 95);
  --color-muted: oklch(0.72 0.02 95);
  --color-line: oklch(0.45 0.03 80);
  --color-sea: oklch(0.32 0.04 230);
  --color-land: oklch(0.36 0.04 130);
  --color-high: oklch(0.42 0.05 85);
}
`;

const guidance = `Do
- An atlas page: the map is the hero, drawn in SVG with sea, land and high ground tints, contours as thin lines, places as small circles with labels.
- Labels in the condensed sans, uppercase, letter-spaced; water names in italic serif, spaced wide along the water.
- A scale bar and a north arrow on every map; coordinates in the margins (52°N, 4°E).
- Text in the Caslon at 17 px; legends as small swatches with words.
- One red for the route or the place the page is about.
- Working pages: fields have a 1 px line and a condensed uppercase label; tables are the map's legend and key style: swatch, name, figure; a page heading stays under 48 px and the map keeps its scale bar.
Never
- Satellite looks, drop shadows, gradients or pins shaped like teardrops.`;

const sample = `<!doctype html>
<title>The Wadden Islands — an atlas for walkers</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[17px] text-ink">
  <header data-name="Header" class="flex items-end justify-between border-b border-line px-6 py-6 lg:px-16"><div><p class="font-label text-[14px] tracking-[0.25em] uppercase">Plate 4 of 12</p><h1 class="font-display text-[40px] lg:text-[56px]">The Wadden at low water</h1></div><p class="hidden font-label text-[14px] tracking-[0.2em] text-muted uppercase md:block">53°20′N · 5°10′E</p></header>

  <section data-name="Map" class="grid gap-10 px-6 py-10 lg:grid-cols-[2fr_1fr] lg:px-16">
    <svg viewBox="0 0 800 480" class="h-auto w-full border border-line" role="img" aria-label="Map of three islands across the tidal flats, a walking route in red from the mainland to the middle island">
      <rect width="800" height="480" class="fill-sea"/>
      <path d="M0 400 C 120 380 220 420 320 400 S 560 380 800 410 V480 H0Z" class="fill-land"/>
      <path d="M90 170 C 150 130 260 140 300 170 S 260 220 180 215 S 60 210 90 170Z" class="fill-land"/>
      <path d="M360 200 C 420 160 540 170 560 200 S 520 250 440 245 S 330 235 360 200Z" class="fill-land"/>
      <path d="M400 205 C 430 190 490 192 505 205 S 480 225 440 224 S 390 218 400 205Z" class="fill-high"/>
      <path d="M610 150 C 660 120 760 130 780 160 S 740 200 680 196 S 590 185 610 150Z" class="fill-land"/>
      <g class="fill-none stroke-line" stroke-width="1"><path d="M350 205 C 410 150 550 160 575 200 S 525 262 440 258 S 315 245 350 205Z"/><path d="M75 172 C 140 115 275 125 315 170"/></g>
      <path d="M300 400 C 330 340 380 300 440 245" class="fill-none stroke-brand" stroke-width="3" stroke-dasharray="8 6"/>
      <g class="fill-ink"><circle cx="300" cy="400" r="5"/><circle cx="450" cy="215" r="5"/></g>
      <g class="fill-ink font-label" font-size="14" letter-spacing="3"><text x="312" y="425">HOLWERD</text><text x="460" y="212">AMELAND</text><text x="120" y="185">TERSCHELLING</text><text x="640" y="170">SCHIERMONNIKOOG</text></g>
      <text x="280" y="320" class="fill-muted font-display italic" font-size="18" letter-spacing="10">Waddenzee</text>
      <g class="fill-ink"><path d="M740 40 L748 70 L740 64 L732 70Z"/><text x="736" y="34" class="font-label" font-size="13">N</text></g>
      <g class="fill-ink"><rect x="40" y="40" width="60" height="5"/><rect x="100" y="40" width="60" height="5" class="fill-paper stroke-ink"/><text x="40" y="62" class="font-label" font-size="12">0</text><text x="150" y="62" class="font-label" font-size="12">5 KM</text></g>
    </svg>
    <aside class="flex flex-col gap-6">
      <div><h2 class="font-display text-[24px]">Walking to Ameland</h2><p class="mt-2">At spring low tide the sea floor dries for four hours. With a guide, the walk from Holwerd takes three and a half, through mud to the knee.</p></div>
      <dl class="grid gap-2 font-label text-[15px] tracking-[0.08em] uppercase">
        <div class="flex justify-between border-b border-line pb-1"><dt>Distance</dt><dd>11 km</dd></div>
        <div class="flex justify-between border-b border-line pb-1"><dt>Time</dt><dd>3 h 30</dd></div>
        <div class="flex justify-between border-b border-line pb-1"><dt>Season</dt><dd>May – Sept</dd></div>
      </dl>
      <ul class="grid gap-2 text-[15px]"><li class="flex items-center gap-3"><i class="h-1 w-6 bg-brand"></i>Guided route</li><li class="flex items-center gap-3"><i class="size-4 bg-high"></i>Dunes above high water</li><li class="flex items-center gap-3"><i class="size-4 bg-sea"></i>Channels, never dry</li></ul>
    </aside>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
