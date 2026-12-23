import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Jost:wght@400;500;700;900&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.95 0.015 90);
  --color-surface: oklch(0.9 0.02 88);
  --color-ink: oklch(0.17 0.005 60);
  --color-muted: oklch(0.45 0.01 60);
  --color-line: oklch(0.17 0.005 60);
  --color-brand: oklch(0.55 0.22 28);
  --color-brand-ink: oklch(0.96 0.015 90);
  --color-yellow: oklch(0.85 0.17 92);
  --color-blue: oklch(0.45 0.17 262);
  --color-on-yellow: oklch(0.17 0.005 60);
  --font-display: "Jost", "Futura", system-ui, sans-serif;
  --font-body: "Jost", "Futura", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.17 0.005 60);
  --color-surface: oklch(0.22 0.008 60);
  --color-ink: oklch(0.95 0.015 90);
  --color-muted: oklch(0.7 0.01 80);
  --color-line: oklch(0.95 0.015 90);
}
`;

const guidance = `Do
- Compose with the three primaries and the three shapes: a red square, a yellow triangle, a blue circle; the composition is the picture.
- One geometric sans: 900 for headlines in lower case, 500 for labels, 400 for text.
- A strict grid of 12 with thick black bars (8 to 16 px) dividing it; headlines may turn 90°.
- Number sections in big figures; labels small, uppercase, tracked.
- Flat colour only: each colour a field, edges hard.
- Working pages: fields are white boxes framed by a 4 px black bar, labels lower-case 500; tables are rows split by black bars with one primary for the head row; a page heading stays under 72 px, and only the first may turn 90°.
Never
- Gradients, shadows, rounded rectangles (a circle is a circle), serif type, or a fourth colour.`;

const sample = `<!doctype html>
<title>Werkstatt 1927 — summer school</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="grid grid-cols-12 border-b-[12px] border-line">
    <p class="col-span-8 px-6 py-5 text-[13px] font-medium tracking-[0.2em] uppercase lg:px-12">Werkstatt 1927 · Dessau · summer school</p>
    <nav class="col-span-4 flex items-center justify-end gap-6 px-6 text-[13px] font-medium tracking-[0.2em] uppercase lg:px-12"><a>Courses</a><a>Apply</a></nav>
  </header>

  <section data-name="Poster" class="grid min-h-[640px] grid-cols-12 border-b-[12px] border-line">
    <div class="relative col-span-12 overflow-hidden lg:col-span-7" aria-label="A red square, a yellow triangle and a blue circle overlapping on a black bar">
      <div class="absolute top-12 left-12 size-64 bg-brand lg:size-80"></div>
      <div class="absolute right-16 bottom-0 size-0 border-x-[150px] border-b-[260px] border-x-transparent border-b-yellow"></div>
      <div class="absolute top-40 left-56 size-72 rounded-full bg-blue mix-blend-multiply lg:size-96 dark:mix-blend-screen"></div>
      <div class="absolute bottom-24 left-0 h-6 w-3/4 bg-ink"></div>
    </div>
    <div class="col-span-12 flex flex-col justify-between border-t-[12px] border-line p-8 lg:col-span-5 lg:border-t-0 lg:border-l-[12px] lg:p-12">
      <h1 class="text-[72px] leading-[0.9] font-black lg:text-[112px]">form<br />follows<br />hand</h1>
      <p class="max-w-[28ch] text-[18px] leading-relaxed">Six weeks in the workshops: metal, weaving, type and the stage. Twelve students in each. No grades.</p>
    </div>
  </section>

  <section data-name="Courses" class="grid grid-cols-1 lg:grid-cols-4">
    ${[
      ["1", "Metal", "bg-brand text-brand-ink"],
      ["2", "Weaving", "bg-yellow text-on-yellow"],
      ["3", "Type", "bg-blue text-brand-ink"],
      ["4", "Stage", "bg-paper"],
    ]
      .map(
        ([n, name, tone]) =>
          `<article class="flex min-h-72 flex-col justify-between border-b-[12px] border-line p-8 lg:border-r-[12px] lg:last:border-r-0 ${tone}"><p class="text-[96px] leading-none font-black">${n}</p><div><h2 class="text-[32px] font-bold lowercase">${name}</h2><p class="mt-1 text-[13px] font-medium tracking-[0.2em] uppercase">6 weeks · 12 places</p></div></article>`,
      )
      .join("\n    ")}
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
