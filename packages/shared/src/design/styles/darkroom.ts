import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500&family=DM+Mono:wght@400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.2 0 0);
  --color-surface: oklch(0.25 0 0);
  --color-ink: oklch(0.92 0 0);
  --color-muted: oklch(0.62 0 0);
  --color-line: oklch(0.34 0 0);
  --color-brand: oklch(0.65 0.2 28);
  --color-brand-ink: oklch(0.95 0 0);
  --color-edge: oklch(0.72 0.12 70);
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
- A photographer's contact sheet: neutral grey ground so pictures read true; frames in rows on a strip of film with sprocket holes and amber edge numbers.
- Pictures drawn as tonal studies (gradients of grey), each with its frame number (14A) in the mono font.
- The red is the grease-pencil: circles and crosses over chosen frames, rough (a 2 px ring a little off round).
- Interface type tiny and quiet; the work is the only large thing.
- Captions under a chosen frame: camera, lens, film, place, in the mono font.
Never
- Colour in the interface beyond the grease-pencil red, rounded frames, or shadows.`;

const frames = ["A", "B", "C", "D", "E", "F"]
  .map(
    (letter, i) =>
      `<div class="relative"><div class="aspect-[3/2] w-56 bg-[linear-gradient(${120 + i * 20}deg,oklch(0.85_0_0),oklch(${0.3 + i * 0.05}_0_0))]" role="img" aria-label="Frame ${14 + i}${letter}"></div><p class="mt-1 font-mono text-[11px] text-edge">▸ ${14 + i}${letter}</p>${i === 2 ? `<i class="absolute -inset-3 rotate-3 rounded-[48%] border-[3px] border-brand"></i>` : ""}${i === 4 ? `<span class="absolute inset-0 grid place-items-center text-[64px] font-medium text-brand">✕</span>` : ""}</div>`,
  )
  .join("");

const sample = `<!doctype html>
<title>Roll 112 — Lofoten, March</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[14px] text-ink">
  <header data-name="Header" class="flex items-baseline justify-between px-6 py-6 lg:px-16"><p class="font-medium">Ida Strand · photographs</p><nav class="flex gap-6 text-muted"><a class="text-ink">Rolls</a><a>Prints</a><a>About</a></nav></header>
  <section data-name="Roll" class="px-6 py-8 lg:px-16"><h1 class="text-[40px] font-medium tracking-[-0.02em] lg:text-[56px]">Roll 112 · Lofoten, March</h1><p class="mt-2 font-mono text-[13px] text-muted">Tri-X 400 pushed to 1600 · 36 frames · 2 chosen</p></section>
  <section data-name="Contact sheet" class="mx-6 overflow-hidden bg-[oklch(0.1_0_0)] py-6 lg:mx-16">
    <div class="h-3 bg-[repeating-linear-gradient(90deg,transparent_0_14px,oklch(0.3_0_0)_14px_26px)]" aria-hidden="true"></div>
    <div class="flex gap-6 px-6 py-5">${frames}</div>
    <div class="h-3 bg-[repeating-linear-gradient(90deg,transparent_0_14px,oklch(0.3_0_0)_14px_26px)]" aria-hidden="true"></div>
  </section>
  <section data-name="Chosen" class="grid gap-8 px-6 py-14 lg:grid-cols-[2fr_1fr] lg:px-16">
    <div class="aspect-[3/2] w-full bg-[linear-gradient(160deg,oklch(0.88_0_0),oklch(0.42_0_0)_60%,oklch(0.25_0_0))]" role="img" aria-label="Frame 16C enlarged: a fishing rack against a pale sky"></div>
    <div class="grid content-end gap-2 font-mono text-[13px]"><p class="text-[18px] text-ink">16C · Hamnøy, 06:40</p><p class="text-muted">Leica M6 · 35 mm f/2 · 1/250 · f/8</p><p class="text-muted">Printed 30 × 40 on fibre, edition of 10</p><a class="mt-4 w-fit border-b border-ink font-body text-[14px]">Order a print</a></div>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
