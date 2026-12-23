import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Permanent+Marker&family=Special+Elite&family=Archivo+Black&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.93 0.005 90);
  --color-surface: oklch(0.98 0.003 90);
  --color-ink: oklch(0.15 0 0);
  --color-muted: oklch(0.4 0 0);
  --color-line: oklch(0.15 0 0);
  --color-brand: oklch(0.7 0.2 40);
  --color-brand-ink: oklch(0.15 0 0);
  --color-tape: oklch(0.88 0.08 95 / 0.75);
  --font-display: "Archivo Black", Impact, sans-serif;
  --font-body: "Special Elite", "Courier New", monospace;
  --font-hand: "Permanent Marker", cursive;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.16 0 0);
  --color-surface: oklch(0.23 0 0);
  --color-ink: oklch(0.94 0 0);
  --color-muted: oklch(0.7 0 0);
  --color-line: oklch(0.94 0 0);
}
`;

const guidance = `Do
- Photocopy and collage: scraps of paper (surface) tilted 1 to 4 degrees, held by strips of tape (tape colour, a little rotated) at their corners.
- Headlines cut out: words in heavy black blocks, each word its own box, slightly rotated, sometimes inverted (paper on ink).
- Body set on the typewriter, 16 to 18 px; notes in the marker hand, in orange, as if written on afterwards.
- Black, paper and one orange highlighter, laid behind words (bg-brand) unevenly.
- Halftone where a picture would be: radial-gradient dots in black.
- Working pages: fields are taped scraps with a typed label; tables are typed lists on one scrap; a page heading is cut-out words under 72 px.
Never
- Straight alignment everywhere: one thing on the page must be crooked.
- Clean grids, rounded corners or soft shadows (a scrap may cast a hard 3 px one).`;

const sample = `<!doctype html>
<title>NOISE FLOOR — issue 7</title>
<meta name="viewport" content="width=1440" />
<body class="overflow-hidden bg-paper font-body text-[17px] text-ink">
  <header data-name="Cover" class="relative px-6 pt-12 pb-10 lg:px-16">
    <h1 class="flex flex-wrap gap-2 font-display text-[64px] leading-none uppercase lg:text-[128px]">
      <span class="-rotate-2 bg-ink px-3 text-paper">Noise</span><span class="rotate-1 border-4 border-ink bg-surface px-3">floor</span><span class="-rotate-1 self-end bg-brand px-3 text-[40px] lg:text-[56px]">#7</span>
    </h1>
    <p class="mt-6 max-w-[40ch]">a zine about the basement shows of the north end, xeroxed at the library, 40 cents or a tape.</p>
    <p class="absolute top-10 right-10 rotate-6 font-hand text-[28px] text-brand">free if broke!</p>
  </header>

  <main class="grid gap-12 px-6 pb-20 lg:grid-cols-3 lg:px-16">
    <article data-name="Feature" class="relative rotate-[-1.5deg] bg-surface p-6 shadow-[3px_3px_0_0_var(--color-ink)] lg:col-span-2">
      <i class="absolute -top-3 left-10 h-6 w-28 -rotate-6 bg-tape" aria-hidden="true"></i>
      <i class="absolute -top-3 right-10 h-6 w-24 rotate-3 bg-tape" aria-hidden="true"></i>
      <div class="h-56 bg-[radial-gradient(var(--color-ink)_38%,transparent_40%)] bg-[size:7px_7px] opacity-80" role="img" aria-label="A halftone of a crowd under one bulb"></div>
      <h2 class="mt-5 font-display text-[36px] leading-none uppercase">the bulb on cedar st.</h2>
      <p class="mt-4">Twelve bands, one bare light, a landlord who never came down. We counted ninety people in a room for forty. The drummer of <span class="bg-brand px-1">Wet Static</span> played with one stick for the last song because the other went through the ceiling tile.</p>
      <p class="mt-3 font-hand text-[22px] text-brand">→ the tile is still up there</p>
    </article>

    <aside data-name="Shows" class="flex flex-col gap-6">
      <div class="relative rotate-2 bg-ink p-5 text-paper"><h2 class="font-display text-[24px] uppercase">shows</h2><ul class="mt-3 grid gap-2"><li>fri 3 · the laundromat · $5</li><li>sat 11 · cedar st basement · ask a punk</li><li>sun 19 · library steps · all ages</li></ul></div>
      <div class="relative -rotate-1 border-4 border-dashed border-ink bg-surface p-5"><h2 class="font-display text-[24px] uppercase">send us stuff</h2><p class="mt-2">reviews, drawings, setlists. PO box 114. no email, sorry.</p></div>
    </aside>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
