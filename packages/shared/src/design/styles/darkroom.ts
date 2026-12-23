import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500&family=DM+Mono:wght@400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.2 0 0);
  --color-surface: oklch(0.25 0 0);
  --color-ink: oklch(0.92 0 0);
  --color-muted: oklch(0.645 0 0);
  --color-line: oklch(0.34 0 0);
  --color-brand: oklch(0.555 0.2 28);
  --color-brand-ink: oklch(0.95 0 0);
  --color-edge: oklch(0.72 0.12 70);
  --color-film: oklch(0.1 0 0);
  --color-sprocket: oklch(0.3 0 0);
  --color-t1: oklch(0.94 0 0);
  --color-t2: oklch(0.8 0 0);
  --color-t3: oklch(0.64 0 0);
  --color-t4: oklch(0.48 0 0);
  --color-t5: oklch(0.32 0 0);
  --color-t6: oklch(0.16 0 0);
  --font-display: "Inter", system-ui, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
  --font-mono: "DM Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.96 0 0);
  --color-surface: oklch(0.99 0 0);
  --color-ink: oklch(0.2 0 0);
  --color-muted: oklch(0.45 0 0);
  --color-line: oklch(0.86 0 0);
}
`;

const guidance = `Do
- A photographer's contact sheet: neutral grey ground so pictures read true; frames in rows on a strip of film (film black) with sprocket holes and amber edge numbers.
- Pictures are tonal studies in six greys (t1 lightest to t6 darkest), drawn as flat bands and silhouettes like a print from a hard negative; they never change with the theme.
- The red is the grease-pencil: circles and crosses over chosen frames, rough (a 3 px ring a little off round, turned a few degrees).
- Interface type tiny and quiet; the work is the only large thing.
- Captions under a chosen frame: camera, lens, film, place, in the mono font.
- A loupe over the enlargement shows the grain: a ring with a magnified piece of the picture.
- Working pages: forms are square fields on surface with a 1 px line, labels in the mono font; tables are mono figures with rows split by line; a page heading stays under 56 px.
Never
- Colour in the interface beyond the grease-pencil red, rounded frames, or shadows.`;

const scenes: Record<string, string> = {
  peak: `<rect width="300" height="200" class="fill-t2"/><path d="M0 120 L70 60 L110 90 L160 30 L230 100 L300 80 V130 H0 Z" class="fill-t4"/><path d="M160 30 L180 50 L170 52 L160 44 L150 56 L140 54 Z" class="fill-t1"/><rect y="130" width="300" height="70" class="fill-t3"/><path d="M0 130 L70 170 L110 150 L160 190 L230 140 L300 150 V130 Z" class="fill-t5/40"/>`,
  racks: `<rect width="300" height="200" class="fill-t1"/><rect y="150" width="300" height="50" class="fill-t3"/><g class="fill-t6"><path d="M30 150 L70 70 L110 150 H100 L70 92 L40 150 Z"/><path d="M130 150 L170 70 L210 150 H200 L170 92 L140 150 Z"/><path d="M60 74 H240 V80 H60 Z"/></g><g class="fill-t5">${Array.from({ length: 14 }, (_, i) => `<rect x="${66 + i * 12}" y="80" width="6" height="${22 + (i % 3) * 6}"/>`).join("")}</g>`,
  cabins: `<rect width="300" height="200" class="fill-t2"/><path d="M0 110 L60 40 L120 90 L180 20 L260 80 L300 60 V120 H0 Z" class="fill-t5"/><path d="M180 20 L200 40 L186 44 L178 34 L166 46 Z" class="fill-t1"/><rect y="140" width="300" height="60" class="fill-t3"/><g class="fill-t6"><path d="M40 140 V110 L65 92 L90 110 V140 Z"/><path d="M100 140 V104 L128 84 L156 104 V140 Z"/><path d="M166 140 V112 L188 96 L210 112 V140 Z"/></g><g class="fill-t1"><rect x="58" y="118" width="10" height="10"/><rect x="122" y="112" width="12" height="12"/><rect x="182" y="120" width="9" height="9"/></g><g class="stroke-t6" stroke-width="3"><path d="M48 140 V162 M82 140 V162 M108 140 V164 M148 140 V164 M174 140 V160 M204 140 V160"/></g><path d="M40 160 H90 M100 166 H156 M166 162 H210" class="stroke-t5/50" stroke-width="5"/>`,
  gulls: `<rect width="300" height="200" class="fill-t1"/><rect y="160" width="300" height="40" class="fill-t4"/><g class="fill-none stroke-t6" stroke-width="3" stroke-linecap="round"><path d="M60 70 q10 -10 20 0 q10 -10 20 0"/><path d="M150 50 q8 -8 16 0 q8 -8 16 0"/><path d="M210 96 q12 -12 24 0 q12 -12 24 0"/><path d="M110 112 q6 -6 12 0 q6 -6 12 0"/></g>`,
  tilt: `<rect width="300" height="200" class="fill-t3"/><path d="M0 70 L300 150 V200 H0 Z" class="fill-t5"/><path d="M0 70 L300 150" class="stroke-t2" stroke-width="2"/>`,
  boat: `<rect width="300" height="200" class="fill-t2"/><rect y="110" width="300" height="90" class="fill-t3"/><path d="M110 110 H200 L188 126 H122 Z" class="fill-t6"/><path d="M150 110 V54 L176 104 Z" class="fill-t6"/><path d="M122 126 H188 L196 140 H114 Z" class="fill-t5/50"/><path d="M0 150 H300" class="stroke-t4" stroke-width="2"/>`,
};

const picture = (scene: string, label: string, extra = "") =>
  `<svg viewBox="0 0 300 200" class="block ${extra || "w-full"}" role="img" aria-label="${label}">${scenes[scene]}</svg>`;

const frame = (n: string, scene: string, label: string, mark = "") =>
  `<div class="relative w-56 shrink-0">${picture(scene, label)}<p class="mt-1 font-mono text-[11px] text-edge">▸ ${n}</p>${mark}</div>`;

const ring = `<i class="pointer-events-none absolute -inset-3 -top-4 rotate-3 rounded-[48%_52%_50%_46%] border-[3px] border-brand"></i>`;
const cross = `<span class="pointer-events-none absolute inset-x-0 top-0 grid aspect-[3/2] place-items-center text-[72px] font-medium text-brand">✕</span>`;
const sprockets = `<div class="h-3 bg-[repeating-linear-gradient(90deg,transparent_0_14px,var(--color-sprocket)_14px_26px)]" aria-hidden="true"></div>`;

const strip = (frames: string) =>
  `<div class="overflow-hidden bg-film py-5">${sprockets}<div class="flex gap-6 px-6 py-5">${frames}</div>${sprockets}</div>`;

const size = (name: string, paper: string, price: string, left: string) =>
  `<tr><td class="py-2.5 pr-4">${name}</td><td class="py-2.5 pr-4 text-muted">${paper}</td><td class="py-2.5 pr-4 text-right tabular-nums">${price}</td><td class="py-2.5 text-right text-muted tabular-nums">${left}</td></tr>`;

const sample = `<!doctype html>
<title>Roll 112 — Lofoten, March</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[14px] text-ink">
  <header data-name="Header" class="flex items-baseline justify-between px-6 py-6 lg:px-16"><p class="font-medium">Ida Strand · photographs</p><nav class="flex gap-6 text-muted"><a class="text-ink">Rolls</a><a>Prints</a><a>About</a></nav></header>
  <section data-name="Roll" class="flex flex-wrap items-end justify-between gap-4 px-6 py-8 lg:px-16"><div><h1 class="text-[40px] font-medium tracking-[-0.02em] lg:text-[56px]">Roll 112 · Lofoten, March</h1><p class="mt-2 font-mono text-[13px] text-muted">Tri-X 400 pushed to 1600 · 36 frames · 2 chosen</p></div><p class="font-mono text-[13px] text-muted">← Roll 111 · Roll 113 →</p></section>

  <section data-name="Contact sheet" class="mx-6 grid gap-2 lg:mx-16">
    ${strip(frame("14A", "peak", "Frame 14A: Olstind over the fjord") + frame("15B", "racks", "Frame 15B: drying racks of stockfish") + frame("16C", "cabins", "Frame 16C: red cabins on stilts at Hamnøy", ring) + frame("17D", "gulls", "Frame 17D: gulls over the harbour") + frame("18E", "tilt", "Frame 18E: a tilted horizon", cross) + frame("19F", "boat", "Frame 19F: a boat at the quay"))}
    ${strip(frame("20A", "boat", "Frame 20A: the boat leaving") + frame("21B", "peak", "Frame 21B: the peak in cloud") + frame("22C", "racks", "Frame 22C: racks from below") + frame("23D", "gulls", "Frame 23D: one gull", ring) + frame("24E", "tilt", "Frame 24E: blurred") + frame("25F", "cabins", "Frame 25F: cabins at dusk"))}
  </section>

  <section data-name="Chosen" class="grid gap-10 px-6 py-14 lg:grid-cols-[2fr_1fr] lg:px-16">
    <div class="relative">
      ${picture("cabins", "Frame 16C enlarged: red cabins on stilts at Hamnøy under Olstind")}
      <div class="absolute top-[18%] left-[38%] size-40 overflow-hidden rounded-full border-[6px] border-ink bg-t3" aria-label="Loupe on the cabin windows">${picture("cabins", "", "w-[600px] max-w-none -translate-x-[176px] -translate-y-[156px] [filter:contrast(1.25)]")}<i class="absolute inset-0 bg-[radial-gradient(var(--color-t6)_0.6px,transparent_0.8px)] bg-[size:3px_3px] opacity-40"></i></div>
    </div>
    <div class="grid content-end gap-2 font-mono text-[13px]"><p class="text-[18px] text-ink">16C · Hamnøy, 06:40</p><p class="text-muted">Leica M6 · 35 mm f/2 · 1/250 · f/8</p><p class="text-muted">Developed in Rodinal 1+50, 13 min</p><p class="text-muted">Printed on fibre, grade 3, edition of 10</p></div>
  </section>

  <section data-name="Prints" class="grid gap-10 border-t border-line px-6 py-14 lg:grid-cols-[2fr_1fr] lg:px-16">
    <div><h2 class="text-[24px] font-medium">Prints of 16C</h2>
      <table class="mt-5 w-full font-mono text-[13px]"><thead class="text-left text-muted"><tr><th class="pr-4 pb-2 font-normal">Size</th><th class="pr-4 pb-2 font-normal">Paper</th><th class="pr-4 pb-2 text-right font-normal">Price</th><th class="pb-2 text-right font-normal">Left</th></tr></thead><tbody class="divide-y divide-line border-t border-line">${size("18 × 24 cm", "Fibre, matt", "€180", "6 of 10")}${size("30 × 40 cm", "Fibre, matt", "€340", "3 of 10")}${size("50 × 60 cm", "Fibre, gloss", "€620", "1 of 5")}</tbody></table>
    </div>
    <form class="grid content-start gap-4">
      <label class="grid gap-1.5 font-mono text-[12px] text-muted">Size<select class="border border-line bg-surface px-3 py-2 font-body text-[14px] text-ink"><option>30 × 40 cm · €340</option><option>18 × 24 cm · €180</option></select></label>
      <label class="grid gap-1.5 font-mono text-[12px] text-muted">Name for the certificate<input class="border border-line bg-surface px-3 py-2 font-body text-[14px] text-ink" value="Johan Berg" /></label>
      <button class="w-fit border border-ink px-5 py-2.5 text-[14px] font-medium">Order a print</button>
    </form>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
