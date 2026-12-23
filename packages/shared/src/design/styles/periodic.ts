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
- Everything is an element tile: a square with its number top left, a one- or two-letter symbol huge in the middle, its name and one figure under it.
- The tiles keep the periodic table's silhouette: two tall columns on the left, a block of six on the right, a low middle block and a detached row of extras below; the empty corner holds the key.
- Tiles sit in a tight grid with 4 px gaps (content-start, so rows never spread); their family decides their tint (four tints, each a kind of thing), named in the key.
- One tile is open at a time, shown large with its facts in the mono font.
- Steps are written as reactions: Fl + Wa → Au, the time over the arrow.
- Symbols in the extra-bold geometric sans; everything else light and small, numbers in mono.
- Working pages: a form is a row of tiles, each field a tile with its label as the symbol's name; tables are tile rows with the figure in mono; headings stay under 44 px.
Never
- Tiles of different sizes in one grid, icons inside tiles, or more than four tints.`;

type Family = "a" | "b" | "c" | "d";

const tile = (
  n: number,
  symbol: string,
  name: string,
  figure: string,
  tint: Family | "surface",
  place = "",
  open = false,
) =>
  `<div class="flex aspect-square flex-col justify-between p-1.5 bg-${tint} ${place} ${open ? "outline-3 outline-ink -outline-offset-3" : ""}"><span class="font-mono text-[10px] leading-none">${n}</span><span class="text-center text-[26px] leading-none font-extrabold tracking-[-0.02em]">${symbol}</span><span class="text-center text-[10px] leading-tight">${name}<br /><span class="font-mono">${figure}</span></span></div>`;

const reaction = (left: string, right: string, over: string, note: string) =>
  `<li class="grid gap-1 border-b border-line py-4 sm:grid-cols-[1fr_auto] sm:items-baseline"><p class="flex items-end gap-3 font-mono text-[20px]">${left}<span class="inline-flex flex-col items-stretch gap-1.5 pb-2.5"><span class="px-1 text-center text-[11px] whitespace-nowrap">${over}</span><span class="relative h-0.5 min-w-12 bg-ink after:absolute after:-top-[5px] after:right-0 after:size-3 after:rotate-45 after:border-t-2 after:border-r-2 after:border-ink"></span></span>${right}</p><p class="text-[15px] text-muted">${note}</p></li>`;

const sample = `<!doctype html>
<title>The Elements of a Good Loaf</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body font-light text-ink">
  <header data-name="Header" class="flex items-center justify-between border-b border-line px-6 py-4 lg:px-16">
    <p class="flex items-center gap-3 text-[15px] font-semibold"><span class="grid size-9 place-items-center bg-b text-[15px] font-extrabold">Bk</span>Bakehouse school</p>
    <nav class="hidden gap-8 text-[15px] sm:flex"><a>Courses</a><a>Table</a><a>Teachers</a><a class="font-semibold">Enrol</a></nav>
  </header>

  <section data-name="Title" class="grid gap-6 px-6 pt-12 lg:grid-cols-[1fr_24rem] lg:px-16">
    <div><p class="font-mono text-[13px]">Course 1 · six Saturdays · 8 seats</p><h1 class="mt-3 text-[44px] leading-[1.02] font-semibold tracking-[-0.03em] lg:text-[72px]">The elements of a good loaf</h1></div>
    <p class="self-end text-[17px] leading-relaxed text-muted">Thirty things decide a sourdough loaf. Learn them one tile at a time; by the sixth Saturday you can read the whole table.</p>
  </section>

  <section data-name="Table" class="overflow-x-auto px-6 py-10 lg:px-16">
    <div class="min-w-[760px]">
      <div class="grid grid-cols-12 content-start gap-1">
        ${tile(1, "Fl", "Flour", "1000 g", "a", "col-start-1")}
        <div class="col-span-4 col-start-3 row-span-2 row-start-1 flex gap-4 border border-line p-3">
          <div class="flex aspect-square h-full flex-col justify-between bg-d p-2"><span class="font-mono text-[10px]">number</span><span class="text-center text-[30px] leading-none font-extrabold">Sy</span><span class="text-center text-[10px] leading-tight">name<br /><span class="font-mono">figure</span></span></div>
          <ul class="flex flex-col justify-center gap-1.5 text-[13px]"><li class="flex items-center gap-2"><i class="size-3 bg-a"></i>Grain</li><li class="flex items-center gap-2"><i class="size-3 bg-d"></i>Ferment and time</li><li class="flex items-center gap-2"><i class="size-3 bg-c"></i>Hands</li><li class="flex items-center gap-2"><i class="size-3 bg-b"></i>Heat and salt</li></ul>
        </div>
        ${tile(2, "Co", "Cool", "2 h", "d", "col-start-12 row-start-1")}
        ${tile(3, "Wa", "Water", "720 g", "d", "col-start-1", true)}${tile(4, "Sa", "Salt", "20 g", "b")}
        ${tile(5, "Le", "Levain", "200 g", "d", "col-start-7")}${tile(6, "Ry", "Rye", "50 g", "a")}${tile(7, "Sp", "Spelt", "100 g", "a")}${tile(8, "Em", "Emmer", "50 g", "a")}${tile(9, "Ma", "Malt", "10 g", "a")}${tile(10, "Hy", "Hydration", "72 %", "d")}
        ${tile(11, "Au", "Autolyse", "45 min", "d", "col-start-1")}${tile(12, "Fo", "Fold", "4 ×", "c")}
        ${tile(13, "Bf", "Bulk", "4 h", "d", "col-start-7")}${tile(14, "Te", "Dough", "26 °C", "b")}${tile(15, "Pk", "Poke", "springs", "c")}${tile(16, "Rt", "Retard", "12 h", "d")}${tile(17, "Pr", "Proof", "1 h", "d")}${tile(18, "Bn", "Banneton", "round", "c")}
        ${tile(19, "St", "Steam", "20 min", "b", "col-start-1")}${tile(20, "Ov", "Oven", "250 °C", "b")}
        ${tile(21, "Ps", "Pre-shape", "loose", "c")}${tile(22, "Be", "Bench", "20 min", "d")}${tile(23, "Sh", "Shape", "tight", "c")}${tile(24, "Sm", "Seam", "up", "c")}
        ${tile(25, "Sc", "Score", "1 cut", "c")}${tile(26, "Lo", "Load", "fast", "c")}${tile(27, "Ve", "Vent", "15 min", "b")}${tile(28, "Cr", "Crust", "dark", "b")}${tile(29, "Cm", "Crumb", "open", "a")}${tile(30, "Sl", "Slice", "next day", "c")}
      </div>
      <p class="mt-6 ml-[calc(2/12*100%)] font-mono text-[12px]">31–38 · additions, folded in at the second fold</p>
      <div class="mt-2 ml-[calc(2/12*100%)] grid w-[calc(8/12*100%)] grid-cols-8 content-start gap-1">
        ${[
          ["Se", "Seeds", "80 g"],
          ["Oa", "Oats", "60 g"],
          ["Ol", "Olive", "90 g"],
          ["Wn", "Walnut", "100 g"],
          ["Ch", "Cheddar", "120 g"],
          ["Ra", "Raisin", "90 g"],
          ["Hn", "Honey", "30 g"],
          ["Rm", "Rosemary", "2 sprigs"],
        ]
          .map(([sym, name, figure], i) =>
            tile(
              31 + i,
              sym!,
              name!,
              figure!,
              "surface",
              "outline-1 outline-line -outline-offset-1",
            ),
          )
          .join("")}
      </div>
    </div>
  </section>

  <section data-name="Open element" class="grid gap-10 bg-surface px-6 py-14 lg:grid-cols-[18rem_1fr_1fr] lg:px-16">
    <div class="flex aspect-square w-56 flex-col justify-between bg-d p-4 lg:w-full"><span class="font-mono text-[14px]">3</span><span class="text-center text-[96px] leading-none font-extrabold tracking-[-0.03em]">Wa</span><span class="text-center text-[15px]">Water<br /><span class="font-mono">720 g</span></span></div>
    <div>
      <p class="font-mono text-[13px]">Element 3 · ferment and time</p>
      <h2 class="mt-2 text-[36px] leading-tight font-semibold tracking-[-0.02em]">Water, 72 % of the flour</h2>
      <p class="mt-4 max-w-[44ch] text-[17px] leading-relaxed text-muted">More water opens the crumb and makes the dough harder to hold. Start at 68 %; we add a point each Saturday until your hands keep up.</p>
      <dl class="mt-6 grid max-w-sm gap-2 font-mono text-[14px]"><div class="flex justify-between border-b border-line pb-1"><dt>Temperature</dt><dd>27 °C</dd></div><div class="flex justify-between border-b border-line pb-1"><dt>Held back</dt><dd>50 g</dd></div><div class="flex justify-between border-b border-line pb-1"><dt>Added</dt><dd>after autolyse</dd></div></dl>
    </div>
    <figure>
      <figcaption class="font-mono text-[13px]">Crumb by hydration, our loaves of 2027</figcaption>
      <div class="mt-4 grid grid-cols-5 items-end gap-1" aria-label="Open crumb rises from 2 at 64 % to 9 at 80 %">
        ${[
          ["64", "h-8", "2"],
          ["68", "h-16", "4"],
          ["72", "h-28", "7"],
          ["76", "h-32", "8"],
          ["80", "h-36", "9"],
        ]
          .map(
            ([at, h, score]) =>
              `<div class="flex flex-col gap-1"><div class="${h} bg-d ${at === "72" ? "outline-3 outline-ink -outline-offset-3" : ""}"></div><p class="text-center font-mono text-[12px]">${at} %</p><p class="text-center text-[11px] text-muted">open ${score}</p></div>`,
          )
          .join("")}
      </div>
    </figure>
  </section>

  <section data-name="Reactions" class="grid gap-10 px-6 py-16 lg:grid-cols-[1fr_2fr] lg:px-16">
    <div><h2 class="text-[36px] leading-tight font-semibold tracking-[-0.02em]">The bake, as reactions</h2><p class="mt-3 text-[16px] text-muted">Read left to right. Over each arrow, how long it takes.</p></div>
    <ol>
      ${reaction("Fl + Wa", "Au", "45 min", "Flour drinks the water before anything else.")}
      ${reaction("Au + Le + Sa", "Bf", "4 h · 26 °C", "Four folds in the first two hours, then leave it.")}
      ${reaction("Bf + Sh", "Pr", "12 h · 4 °C", "Overnight in the fridge, seam up in the banneton.")}
      ${reaction("Pr + Sc + St", "Cr", "40 min · 250 °C", "Lid on for twenty, off for twenty.")}
    </ol>
  </section>

  <section data-name="Enrol" class="border-t border-line px-6 py-14 lg:px-16">
    <h2 class="text-[28px] font-semibold tracking-[-0.02em]">Take a seat · 3 of 8 left</h2>
    <form class="mt-6 grid gap-1 sm:grid-cols-4">
      <label class="flex flex-col justify-between gap-6 bg-a p-3 text-[12px]">Name<input class="bg-paper px-2 py-2 text-[15px]" value="Ada Lindqvist" /></label>
      <label class="flex flex-col justify-between gap-6 bg-a p-3 text-[12px]">E-mail<input class="bg-paper px-2 py-2 text-[15px]" placeholder="ada@example.com" /></label>
      <label class="flex flex-col justify-between gap-6 bg-c p-3 text-[12px]">Saturdays<select class="bg-paper px-2 py-2 text-[15px]"><option>From 7 March</option><option>From 18 April</option></select></label>
      <button class="flex flex-col justify-between bg-ink p-3 text-left text-paper"><span class="font-mono text-[12px]">€340</span><span class="text-[28px] font-extrabold">Enrol →</span></button>
    </form>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
