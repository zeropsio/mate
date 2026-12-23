import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Graduate&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Barlow:wght@500;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.96 0.015 85);
  --color-surface: oklch(0.92 0.025 85);
  --color-ink: oklch(0.24 0.02 30);
  --color-muted: oklch(0.47 0.02 30);
  --color-line: oklch(0.82 0.03 80);
  --color-brand: oklch(0.38 0.12 20);
  --color-brand-ink: oklch(0.96 0.015 85);
  --color-gold: oklch(0.75 0.12 80);
  --font-display: "Graduate", Georgia, serif;
  --font-body: "Libre Baskerville", Georgia, serif;
  --font-label: "Barlow", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.03 20);
  --color-surface: oklch(0.26 0.05 20);
  --color-ink: oklch(0.94 0.02 85);
  --color-muted: oklch(0.74 0.02 80);
  --color-line: oklch(0.36 0.04 20);
  --color-brand: oklch(0.7 0.11 75);
  --color-brand-ink: oklch(0.2 0.03 20);
}
`;

const guidance = `Do
- An old college: maroon and gold on cream, a crest (shield drawn in SVG) beside the name, the varsity slab for headings in capitals.
- Body in Baskerville at 18 px; labels in a sturdy sans, uppercase, 13 px.
- Year and founding dates matter: "Founded 1824", class of, term names (Michaelmas, Lent, Easter).
- Stripes of maroon and gold, like a scarf, divide the page (a 12 px band of four stripes).
- Notices as pinned cards with a gold top edge.
Never
- Bright modern colours, rounded friendly shapes, or emoji.`;

const crest = `<svg viewBox="0 0 64 76" class="h-20 w-auto" role="img" aria-label="College crest: a gold book on a maroon shield"><path d="M4 4 H60 V36 C60 56 44 68 32 72 C20 68 4 56 4 36 Z" class="fill-brand stroke-gold" stroke-width="3"/><path d="M18 26 H31 V48 H18 Z M33 26 H46 V48 H33 Z" class="fill-gold"/><path d="M32 22 V50" class="stroke-brand" stroke-width="2"/></svg>`;
const scarf = `<div class="flex h-3" aria-hidden="true"><i class="flex-1 bg-brand"></i><i class="flex-1 bg-gold"></i><i class="flex-1 bg-brand"></i><i class="flex-1 bg-gold"></i></div>`;

const sample = `<!doctype html>
<title>St Aldric's College — Lent term</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[18px] text-ink">
  <header data-name="Header" class="flex items-center gap-6 px-6 py-8 lg:px-16">${crest}<div><h1 class="font-display text-[32px] leading-none lg:text-[48px]">St Aldric's College</h1><p class="mt-2 font-label text-[13px] tracking-[0.2em] text-muted uppercase">Founded 1824 · Lent term 2028</p></div></header>
  ${scarf}
  <main class="grid gap-12 px-6 py-14 lg:grid-cols-3 lg:px-16">
    <section data-name="Welcome" class="lg:col-span-2"><h2 class="font-display text-[28px] text-brand">Welcome back</h2><p class="mt-4 max-w-[60ch] leading-[1.8]">The bells ring at eight for chapel and at seven for dinner in Hall. The library stays open until two in the morning through the eighth week, and the boathouse lights go on at six for the Lent bumps crews.</p><p class="mt-4 max-w-[60ch] leading-[1.8] italic text-muted">— The Master</p></section>
    <aside data-name="Notices" class="grid content-start gap-5">${[
      ["Formal Hall", "Thursday, gowns, guests welcome"],
      ["Lent bumps", "Crews on the river from 10 March"],
      ["Library", "New reading room in the old stables"],
    ]
      .map(
        ([title, text]) =>
          `<article class="border-t-4 border-gold bg-surface p-5"><h3 class="font-label text-[14px] font-semibold tracking-[0.15em] uppercase">${title}</h3><p class="mt-1 text-[16px]">${text}</p></article>`,
      )
      .join("")}</aside>
  </main>
  ${scarf}
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
