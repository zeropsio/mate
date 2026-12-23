import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Sora:wght@300;400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.97 0.01 230);
  --color-surface: oklch(0.99 0.004 230);
  --color-ink: oklch(0.26 0.04 250);
  --color-muted: oklch(0.52 0.03 250);
  --color-line: oklch(0.88 0.015 240);
  --color-brand: oklch(0.56 0.16 25);
  --color-brand-ink: oklch(0.99 0.004 230);
  --color-fold-light: oklch(0.75 0.13 30);
  --color-fold-dark: oklch(0.52 0.15 25);
  --color-sky-light: oklch(0.8 0.08 230);
  --color-sky-dark: oklch(0.6 0.1 240);
  --font-display: "Sora", system-ui, sans-serif;
  --font-body: "Sora", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.03 250);
  --color-surface: oklch(0.25 0.035 250);
  --color-ink: oklch(0.95 0.01 230);
  --color-muted: oklch(0.72 0.02 240);
  --color-line: oklch(0.33 0.03 250);
}
`;

const guidance = `Do
- Folded paper: shapes made of flat triangles (clip-path polygons), each face a light or dark tone of one colour, as if lit from the top left.
- Two families only: coral and sky, each with a light and a dark face.
- Panels are paper too: a corner folded down (a small dark triangle on one corner) instead of a shadow.
- Clean light type, generous spacing; headline 56 to 80 px, weight 300.
- Steps as numbered folds: 1, 2, 3, each a small origami shape.
- Working pages: fields are paper with a folded corner and a 1 px line; tables are rows on one folded panel; a page heading stays under 56 px.
Never
- Gradients, rounded shapes, drop shadows or outlines.`;

const crane = `<div class="relative h-[360px] w-[480px]" aria-label="An origami crane made of coral and sky triangles">
  <i class="absolute inset-0 bg-fold-light [clip-path:polygon(50%_30%,95%_5%,62%_55%)]"></i>
  <i class="absolute inset-0 bg-fold-dark [clip-path:polygon(50%_30%,62%_55%,40%_70%)]"></i>
  <i class="absolute inset-0 bg-sky-light [clip-path:polygon(50%_30%,5%_15%,40%_70%)]"></i>
  <i class="absolute inset-0 bg-sky-dark [clip-path:polygon(40%_70%,62%_55%,55%_95%)]"></i>
  <i class="absolute inset-0 bg-fold-dark [clip-path:polygon(5%_15%,0%_0%,18%_20%)]"></i>
</div>`;
const card = (n: string, title: string, text: string) =>
  `<article class="relative bg-surface p-8"><i class="absolute top-0 right-0 size-8 bg-line [clip-path:polygon(0_0,100%_100%,0_100%)]"></i><i class="absolute top-0 right-0 size-8 bg-paper [clip-path:polygon(0_0,100%_0,100%_100%)]"></i><p class="text-[48px] font-light text-brand">${n}</p><h3 class="mt-2 text-[20px] font-semibold">${title}</h3><p class="mt-2 text-[15px] leading-relaxed text-muted">${text}</p></article>`;

const sample = `<!doctype html>
<title>Fold — a paper studio for children's rooms</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body font-light text-ink">
  <header data-name="Header" class="flex items-center justify-between px-6 py-6 lg:px-16"><p class="text-[22px] font-semibold">fold</p><nav class="flex gap-8 text-[15px] text-muted"><a>Mobiles</a><a>Workshops</a><a>Studio</a></nav></header>
  <section data-name="Hero" class="grid items-center gap-10 px-6 py-12 lg:grid-cols-2 lg:px-16 lg:py-20"><div><h1 class="text-[56px] leading-[1.04] font-light tracking-[-0.02em] lg:text-[80px]">A thousand cranes, folded slowly</h1><p class="mt-6 max-w-[36ch] text-[17px] leading-relaxed text-muted">Paper mobiles for children's rooms, folded by hand from washi and hung on fishing line that never tangles.</p><a class="mt-8 inline-block bg-brand px-7 py-3.5 text-[15px] font-semibold text-brand-ink">Choose a mobile</a></div><div class="justify-self-center">${crane}</div></section>
  <section data-name="Workshop" class="grid gap-6 px-6 pb-20 lg:grid-cols-3 lg:px-16">${card("1", "Pick your paper", "Twelve washi patterns, or bring a page of a book that matters.")}${card("2", "Fold with us", "A Saturday morning at the studio; children from six, tea for grown-ups.")}${card("3", "Hang it home", "We balance it on the spot so it turns in the slightest breath.")}</section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
