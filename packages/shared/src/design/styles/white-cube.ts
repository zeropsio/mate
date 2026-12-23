import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Inter+Tight:wght@300;400;500&family=Newsreader:ital,opsz@1,6..72&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.99 0 0);
  --color-surface: oklch(0.965 0.002 90);
  --color-ink: oklch(0.18 0 0);
  --color-muted: oklch(0.53 0 0);
  --color-line: oklch(0.9 0 0);
  --color-brand: oklch(0.18 0 0);
  --color-brand-ink: oklch(0.99 0 0);
  --color-ochre: oklch(0.72 0.12 75);
  --color-oxide: oklch(0.52 0.14 35);
  --color-slate: oklch(0.45 0.03 240);
  --font-display: "Inter Tight", system-ui, sans-serif;
  --font-body: "Inter Tight", system-ui, sans-serif;
  --font-note: "Newsreader", Georgia, serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.17 0 0);
  --color-surface: oklch(0.21 0 0);
  --color-ink: oklch(0.95 0 0);
  --color-muted: oklch(0.65 0 0);
  --color-line: oklch(0.3 0 0);
  --color-brand: oklch(0.95 0 0);
  --color-brand-ink: oklch(0.17 0 0);
}
`;

const guidance = `Do
- The white cube: each work floats alone in a lot of white, at its own size; never a grid of equal cards.
- Wall labels: artist 14 px medium, title in italic serif, then year, medium and size, and the accession number, 12 px muted, level with the work's bottom edge.
- One light sans; sizes stay small; the only large type is the exhibition's title.
- Rooms as numbered sections, Room 1, Room 2, with the years of their works.
- Draw works with CSS and SVG shapes in the theme's few pigments: ochre, oxide, slate, ink.
- Working pages: fields are bottom-ruled with a small label; tables are wall-label lists, artist, title in italic, year; headings stay small except the exhibition title.
Never
- Colour in the interface itself, filled buttons, shadows on works, rounded corners.
- Captions over a work, or two works touching.
- More than one sentence of wall text beside a work.`;

const label = (artist: string, title: string, rest: string, number: string) =>
  `<div class="text-[14px] leading-snug"><p class="font-medium">${artist}</p><p class="font-note text-[16px] italic">${title}</p><p class="mt-1 text-[12px] text-muted">${rest}<br />${number}</p></div>`;

const sample = `<!doctype html>
<title>Slow Ground — Kunsthal Vierhout</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body font-light text-ink antialiased">
  <header data-name="Header" class="flex items-baseline justify-between px-6 pt-6 text-[13px] lg:px-16">
    <span class="font-medium">Kunsthal Vierhout</span>
    <nav class="flex gap-6 text-muted"><a class="text-ink">Now on</a><a>Collection</a><a>Visit</a></nav>
  </header>

  <section data-name="Exhibition" class="px-6 pt-24 pb-16 lg:px-16 lg:pt-40">
    <p class="text-[13px] text-muted">Until 28 February 2028 · Rooms 1–4</p>
    <h1 class="mt-3 text-[56px] leading-none font-light tracking-[-0.03em] lg:text-[120px]">Slow Ground</h1>
    <p class="mt-6 max-w-[30rem] text-[16px] leading-relaxed">Forty works on earth, erosion and patience, from 1958 to now, most of them never shown together.</p>
  </section>

  <section data-name="Room 1" class="border-t border-line px-6 py-16 lg:px-16 lg:py-24">
    <p class="text-[13px] text-muted">Room 1 · 1958–1974</p>
    <div class="mt-16 grid items-end gap-24 lg:grid-cols-12 lg:gap-0">
      <figure class="flex flex-col gap-6 lg:col-span-4 lg:col-start-2">
        <div class="aspect-[3/4] w-full bg-ochre" role="img" aria-label="A field of ochre with one band of oxide near the bottom"><div class="h-[72%]"></div><div class="h-[9%] bg-oxide"></div></div>
        ${label("Hanne Aerts", "Field after rain", "1961 · pigment and clay on linen · 160 × 120 cm", "VH 1961.04")}
      </figure>
      <figure class="flex flex-col gap-6 lg:col-span-2 lg:col-start-8">
        <svg viewBox="0 0 100 100" class="aspect-square w-full" role="img" aria-label="Concentric slate circles, the outer ones broken"><g class="fill-none stroke-slate" stroke-width="1.4"><circle cx="50" cy="50" r="10"/><circle cx="50" cy="50" r="20"/><circle cx="50" cy="50" r="30" stroke-dasharray="40 6"/><circle cx="50" cy="50" r="40" stroke-dasharray="18 10"/><circle cx="50" cy="50" r="49" stroke-dasharray="6 14"/></g></svg>
        ${label("Jun Okada", "Ring of a dry year", "1968 · graphite on paper · 40 × 40 cm", "VH 1980.11")}
      </figure>
      <figure class="flex flex-col gap-6 lg:col-span-1 lg:col-start-11">
        <div class="grid aspect-[2/5] w-full grid-rows-5 gap-1" role="img" aria-label="Five stacked slabs of earth tones"><i class="bg-ink"></i><i class="bg-oxide"></i><i class="bg-ochre"></i><i class="bg-slate"></i><i class="bg-surface"></i></div>
        ${label("Mo Lindqvist", "Core sample (Öland)", "1974 · five fired tiles · 100 × 40 cm", "VH 1975.02")}
      </figure>
    </div>
  </section>

  <section data-name="Visit" class="grid gap-10 border-t border-line px-6 py-16 text-[14px] lg:grid-cols-4 lg:px-16">
    <p><span class="block text-muted">Open</span>Tue–Sun, 10–18 · Thu until 21</p>
    <p><span class="block text-muted">Admission</span>€14 · under 26 free</p>
    <p><span class="block text-muted">Guided walk</span>Sundays 11:00, with a curator</p>
    <a class="self-start border-b border-ink pb-0.5 lg:justify-self-end">Book a time slot</a>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
