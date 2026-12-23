import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;800&family=JetBrains+Mono:wght@400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.975 0.005 250);
  --color-surface: oklch(1 0 0);
  --color-ink: oklch(0.22 0.02 260);
  --color-muted: oklch(0.52 0.02 260);
  --color-line: oklch(0.88 0.01 260);
  --color-brand: oklch(0.55 0.17 270);
  --color-brand-ink: oklch(0.99 0 0);
  --color-a: oklch(0.88 0.08 150);
  --color-b: oklch(0.88 0.08 60);
  --color-c: oklch(0.86 0.08 300);
  --color-d: oklch(0.87 0.07 220);
  --font-display: "Outfit", system-ui, sans-serif;
  --font-body: "Outfit", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.18 0.02 260);
  --color-surface: oklch(0.22 0.02 260);
  --color-ink: oklch(0.95 0.005 250);
  --color-muted: oklch(0.7 0.015 260);
  --color-line: oklch(0.32 0.02 260);
  --color-a: oklch(0.42 0.07 150);
  --color-b: oklch(0.44 0.07 60);
  --color-c: oklch(0.42 0.08 300);
  --color-d: oklch(0.42 0.07 220);
}
`;

const guidance = `Do
- Everything is an element tile: a square with a number top left, a one- or two-letter symbol huge in the middle, its name and one figure under it.
- Tiles sit in a tight grid with 4 px gaps; their family decides their tint (four tints, each a kind of thing), with a legend.
- One tile is open at a time, shown large beside the grid with its facts in the mono font.
- Symbols in the extra-bold geometric sans; everything else light and small.
Never
- Tiles of different sizes in one grid, icons inside tiles, or more than four tints.`;

const tile = (
  n: number,
  symbol: string,
  name: string,
  figure: string,
  tint: string,
  open = false,
) =>
  `<div class="relative flex aspect-square flex-col justify-between p-2 bg-${tint} ${open ? "outline-3 outline-ink" : ""}"><span class="font-mono text-[11px]">${n}</span><span class="text-center text-[30px] leading-none font-extrabold">${symbol}</span><span class="text-center text-[11px] leading-tight">${name}<br /><span class="text-muted">${figure}</span></span></div>`;

const sample = `<!doctype html>
<title>The Elements of a Good Loaf</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body font-light text-ink">
  <header data-name="Header" class="px-6 pt-10 lg:px-16"><p class="text-[14px] text-muted">Bakery school · course 1</p><h1 class="mt-2 text-[44px] font-semibold tracking-[-0.02em] lg:text-[64px]">The elements of a good loaf</h1></header>
  <main class="grid gap-10 px-6 py-10 lg:grid-cols-[1fr_22rem] lg:px-16">
    <section data-name="Table" class="grid grid-cols-6 gap-1 lg:grid-cols-8">
      ${tile(1, "Fl", "Flour", "1000 g", "a")}${tile(2, "Wa", "Water", "720 g", "d", true)}${tile(3, "Sa", "Salt", "20 g", "b")}${tile(4, "Le", "Levain", "200 g", "c")}${tile(5, "Ry", "Rye", "50 g", "a")}${tile(6, "Sp", "Spelt", "100 g", "a")}${tile(7, "Au", "Autolyse", "45 min", "d")}${tile(8, "Bf", "Bulk", "4 h", "d")}
      ${tile(9, "Sh", "Shape", "2 ×", "c")}${tile(10, "Pr", "Proof", "12 h", "d")}${tile(11, "Sc", "Score", "1 cut", "c")}${tile(12, "Ov", "Oven", "250 °C", "b")}${tile(13, "St", "Steam", "20 min", "b")}${tile(14, "Cr", "Crust", "dark", "b")}${tile(15, "Cm", "Crumb", "open", "a")}${tile(16, "Co", "Cool", "2 h", "d")}
      <ul class="col-span-full mt-4 flex flex-wrap gap-6 text-[14px]"><li class="flex items-center gap-2"><i class="size-3 bg-a"></i>Grain</li><li class="flex items-center gap-2"><i class="size-3 bg-d"></i>Time and water</li><li class="flex items-center gap-2"><i class="size-3 bg-c"></i>Hands</li><li class="flex items-center gap-2"><i class="size-3 bg-b"></i>Heat and salt</li></ul>
    </section>
    <aside data-name="Open element" class="bg-surface p-8 shadow-[0_1px_0_var(--color-line)]">
      <div class="flex aspect-square w-40 flex-col justify-between bg-d p-3"><span class="font-mono text-[13px]">2</span><span class="text-center text-[64px] leading-none font-extrabold">Wa</span><span class="text-center text-[13px]">Water</span></div>
      <h2 class="mt-6 text-[28px] font-semibold">Water, 72 %</h2>
      <p class="mt-2 text-[16px] leading-relaxed text-muted">720 g for every kilo of flour. More water, a more open crumb and a stickier dough.</p>
      <dl class="mt-6 grid gap-2 font-mono text-[14px]"><div class="flex justify-between border-b border-line pb-1"><dt>Temperature</dt><dd>27 °C</dd></div><div class="flex justify-between border-b border-line pb-1"><dt>Held back</dt><dd>50 g</dd></div><div class="flex justify-between border-b border-line pb-1"><dt>Added</dt><dd>after autolyse</dd></div></dl>
    </aside>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
