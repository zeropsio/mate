import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Bitter:wght@400;600;800&family=Overpass:wght@400;600;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.95 0.025 90);
  --color-surface: oklch(0.91 0.035 95);
  --color-ink: oklch(0.27 0.03 60);
  --color-muted: oklch(0.47 0.03 60);
  --color-line: oklch(0.8 0.03 80);
  --color-brand: oklch(0.38 0.06 55);
  --color-brand-ink: oklch(0.95 0.025 90);
  --color-pine: oklch(0.42 0.07 150);
  --color-trail: oklch(0.62 0.15 45);
  --font-display: "Bitter", Georgia, serif;
  --font-body: "Overpass", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.22 0.02 60);
  --color-surface: oklch(0.27 0.025 60);
  --color-ink: oklch(0.93 0.025 90);
  --color-muted: oklch(0.72 0.025 85);
  --color-line: oklch(0.36 0.025 60);
  --color-brand: oklch(0.72 0.06 70);
  --color-brand-ink: oklch(0.22 0.02 60);
}
`;

const guidance = `Do
- A park-service trail page: earth brown band at the top with the name in a heavy slab, routed-wood feel; pine green and trail orange as the only colours.
- The elevation profile (an SVG area) is the hero picture, with the summit and water marked.
- Difficulty in words with a mark: Easy ●, Moderate ■, Strenuous ◆.
- Facts as a row of signposts: distance, climb, time, season, each with its unit.
- Rules short and plain: carry water, stay on the trail, dogs on a lead.
- Working pages: fields are cream boxes with a 2 px brown line and a slab label; tables are signpost facts, label small and value big; a page heading stays under 56 px.
Never
- Stock landscape photos, gradients, or more than two colours besides brown.`;

const sample = `<!doctype html>
<title>Ridgeback Trail — Hollow Pine National Park</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[17px] text-ink">
  <header data-name="Band" class="bg-brand px-6 py-8 text-brand-ink lg:px-16"><p class="text-[13px] font-semibold tracking-[0.2em] uppercase">Hollow Pine National Park · Trail 7</p><h1 class="mt-2 font-display text-[48px] leading-none font-extrabold lg:text-[72px]">Ridgeback Trail</h1></header>
  <section data-name="Facts" class="grid grid-cols-2 border-b border-line lg:grid-cols-5">${[
    ["Distance", "14.2 km"],
    ["Climb", "↑ 860 m"],
    ["Time", "5–6 h"],
    ["Season", "May–Oct"],
    ["Difficulty", "◆ Strenuous"],
  ]
    .map(
      ([k, v]) =>
        `<div class="border-r border-line px-6 py-5 last:border-r-0"><p class="text-[13px] font-semibold tracking-[0.15em] text-muted uppercase">${k}</p><p class="mt-1 font-display text-[26px] font-semibold">${v}</p></div>`,
    )
    .join("")}</section>
  <section data-name="Profile" class="px-6 py-12 lg:px-16"><h2 class="font-display text-[28px] font-semibold">Elevation</h2>
    <svg viewBox="0 0 1000 260" class="mt-6 h-auto w-full" role="img" aria-label="Elevation profile rising from 420 m to the summit at 1,280 m at 8 km, then down to the lake">
      <path d="M0 230 L80 220 L160 190 L260 175 L340 130 L440 100 L520 60 L580 30 L640 50 L720 110 L800 150 L880 170 L1000 200 V260 H0Z" class="fill-pine/25"/>
      <path d="M0 230 L80 220 L160 190 L260 175 L340 130 L440 100 L520 60 L580 30 L640 50 L720 110 L800 150 L880 170 L1000 200" class="fill-none stroke-pine" stroke-width="3"/>
      <circle cx="580" cy="30" r="7" class="fill-trail"/><text x="595" y="26" class="fill-ink font-body" font-size="16" font-weight="600">Summit 1,280 m</text>
      <circle cx="880" cy="170" r="6" class="fill-ink"/><text x="840" y="200" class="fill-ink font-body" font-size="14">Tarn · water</text>
      <g class="fill-muted font-body" font-size="13"><text x="0" y="255">0 km</text><text x="560" y="255">8 km</text><text x="950" y="255">14.2 km</text></g>
    </svg>
  </section>
  <section data-name="Rules" class="mx-6 mb-16 grid gap-6 bg-surface p-8 lg:mx-16 lg:grid-cols-3"><p><b class="font-display text-pine">Carry water.</b> None before the tarn at 12 km.</p><p><b class="font-display text-pine">Stay on the trail.</b> The ridge moss takes forty years to grow back.</p><p><b class="font-display text-pine">Dogs on a lead.</b> Ground-nesting birds from April to July.</p></section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
