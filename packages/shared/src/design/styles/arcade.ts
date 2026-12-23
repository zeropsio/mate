import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.14 0.03 285);
  --color-surface: oklch(0.2 0.05 285);
  --color-ink: oklch(0.96 0.02 100);
  --color-muted: oklch(0.7 0.06 290);
  --color-line: oklch(0.4 0.12 290);
  --color-brand: oklch(0.82 0.2 145);
  --color-brand-ink: oklch(0.14 0.03 285);
  --color-coin: oklch(0.86 0.17 90);
  --color-hit: oklch(0.68 0.24 15);
  --color-sky: oklch(0.7 0.16 240);
  --font-display: "Press Start 2P", ui-monospace, monospace;
  --font-body: "VT323", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.93 0.03 100);
  --color-surface: oklch(0.88 0.05 100);
  --color-ink: oklch(0.2 0.04 285);
  --color-muted: oklch(0.42 0.06 290);
  --color-line: oklch(0.55 0.12 290);
  --color-brand: oklch(0.48 0.18 145);
  --color-brand-ink: oklch(0.97 0.02 100);
  --color-coin: oklch(0.47 0.17 90);
  --color-hit: oklch(0.52 0.24 15);
  --color-sky: oklch(0.5 0.16 240);
}
`;

const guidance = `Do
- Night-first, a cabinet's black-violet. Titles in the pixel font at multiples of 8 px (16, 24, 32, 48), body in the terminal font at 22 to 26 px.
- Everything sits on an 8 px grid: borders 4 px, offset shadows 4 px or 8 px straight down-right, no blur.
- Buttons look pressable: a 4 px border, a hard shadow, and the press moves them 4 px into it.
- Sprites are drawn with grids of square cells (CSS grid of 8 px squares); never smooth curves.
- Scores and coins in yellow with leading zeros (000420); lives as hearts.
- Blink only one thing: the INSERT COIN line.
- Working pages: fields are 4 px-bordered boxes on the 8 px grid in the terminal font, the label in the pixel font above; tables are high-score lists, rank, name and score in columns; a page heading stays at 48 px.
Never
- Anti-aliased curves, gradients, rounded corners or thin lines.
- Real photographs.
- More than four colours on one panel.`;

const sprite = (rows: ReadonlyArray<string>, colour: Record<string, string>) =>
  `<div class="grid w-fit" style="grid-template-columns:repeat(${rows[0]!.length},8px)" aria-hidden="true">${rows
    .join("")
    .split("")
    .map((cell) =>
      cell === "." ? `<i class="size-2"></i>` : `<i class="size-2 ${colour[cell]}"></i>`,
    )
    .join("")}</div>`;

const hero = sprite(
  [
    "...hhhh...",
    "..hhhhhh..",
    "..ssfsfs..",
    "..ssssss..",
    "...bbbb...",
    "..bbbbbb..",
    ".bbbbbbbb.",
    ".s.bbbb.s.",
    "...b..b...",
    "..ff..ff..",
  ],
  { h: "bg-hit", s: "bg-coin", f: "bg-ink", b: "bg-sky" },
);

const sample = `<!doctype html>
<title>Moonbase Tumble — play in the browser</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[24px] text-ink">
  <header data-name="Top bar" class="flex items-center justify-between border-b-4 border-line px-5 py-4 font-display text-[12px] lg:px-12">
    <span class="text-brand">1UP 000420</span><span class="text-coin">HI 019850</span><span class="flex gap-2 text-hit">♥ ♥ ♥</span>
  </header>

  <section data-name="Title screen" class="flex flex-col items-center gap-10 px-5 py-20 text-center lg:py-28">
    ${hero}
    <h1 class="font-display text-[32px] leading-[1.4] lg:text-[64px]">MOONBASE<br /><span class="text-brand">TUMBLE</span></h1>
    <p class="max-w-[30ch] text-muted">Bounce a lost astronaut home across 32 crumbling moons. One button. No mercy.</p>
    <div class="flex flex-wrap justify-center gap-6">
      <button class="border-4 border-ink bg-brand px-8 py-4 font-display text-[16px] text-brand-ink shadow-[8px_8px_0_0_var(--color-line)]">PLAY FREE</button>
      <button class="border-4 border-ink bg-surface px-8 py-4 font-display text-[16px] shadow-[8px_8px_0_0_var(--color-line)]">WATCH</button>
    </div>
    <p class="font-display text-[12px] text-coin">INSERT COIN · PRESS SPACE</p>
  </section>

  <section data-name="Leaderboard" class="mx-auto mb-24 max-w-[44rem] border-4 border-line bg-surface p-6 shadow-[8px_8px_0_0_var(--color-line)]">
    <h2 class="font-display text-[16px] text-coin">HIGH SCORES</h2>
    <ol class="mt-6 grid gap-2">
      <li class="grid grid-cols-[3rem_1fr_auto]"><span class="text-muted">1ST</span><span>ZOE</span><span class="text-coin">019850</span></li>
      <li class="grid grid-cols-[3rem_1fr_auto]"><span class="text-muted">2ND</span><span>KAI</span><span class="text-coin">017200</span></li>
      <li class="grid grid-cols-[3rem_1fr_auto]"><span class="text-muted">3RD</span><span>AMI</span><span class="text-coin">015040</span></li>
      <li class="grid grid-cols-[3rem_1fr_auto] text-brand"><span>YOU</span><span>???</span><span>000420</span></li>
    </ol>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
