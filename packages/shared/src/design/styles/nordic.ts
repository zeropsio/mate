import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600&family=Fraunces:opsz,wght@9..144,300;9..144,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.975 0.006 90);
  --color-surface: oklch(0.935 0.012 85);
  --color-ink: oklch(0.28 0.012 250);
  --color-muted: oklch(0.52 0.012 250);
  --color-line: oklch(0.88 0.01 85);
  --color-brand: oklch(0.42 0.05 160);
  --color-brand-ink: oklch(0.975 0.006 90);
  --color-birch: oklch(0.86 0.035 80);
  --color-wool: oklch(0.72 0.01 250);
  --color-lingon: oklch(0.55 0.13 20);
  --radius-soft: 18px;
  --font-display: "Fraunces", Georgia, serif;
  --font-body: "Figtree", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.21 0.01 250);
  --color-surface: oklch(0.26 0.012 250);
  --color-ink: oklch(0.93 0.008 90);
  --color-muted: oklch(0.7 0.01 250);
  --color-line: oklch(0.33 0.01 250);
  --color-brand: oklch(0.7 0.06 160);
  --color-brand-ink: oklch(0.21 0.01 250);
}
`;

const guidance = `Do
- Home goods in daylight: oat paper, birch, wool grey, a pine green for actions, one lingonberry for a sale.
- Products stand on soft rounded plinths (rounded-soft, surface or birch), drawn as calm shapes; lots of air around each.
- Headlines in the light optical serif, sentence case; everything else a friendly sans at 15 to 17 px.
- Prices plain, without decimals when whole; materials and origin under each name, muted.
- Buttons rounded-full, pine green, one per section.
Never
- Black, pure white, shadows harder than a soft 24 px blur at 6 %.
- Discount banners, countdowns or stickers.`;

const product = (name: string, detail: string, price: string, shape: string, tone: string) =>
  `<article class="flex flex-col gap-4"><div class="grid aspect-[4/5] place-items-center rounded-soft ${tone}">${shape}</div><div class="flex items-baseline justify-between gap-3"><div><p class="text-[16px] font-medium">${name}</p><p class="text-[14px] text-muted">${detail}</p></div><p class="text-[16px]">${price}</p></div></article>`;

const sample = `<!doctype html>
<title>Hjem — things for a slow house</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <header data-name="Header" class="flex items-center justify-between px-6 py-6 lg:px-16">
    <p class="font-display text-[28px]">hjem</p>
    <nav class="hidden gap-8 text-[15px] md:flex"><a>Kitchen</a><a>Living</a><a>Bedroom</a><a>Journal</a></nav>
    <a class="text-[15px]">Basket (2)</a>
  </header>

  <section data-name="Hero" class="mx-6 grid items-center gap-10 rounded-soft bg-surface p-8 lg:mx-16 lg:grid-cols-2 lg:p-16">
    <div>
      <p class="text-[14px] text-muted">The autumn edit</p>
      <h1 class="mt-3 font-display text-[48px] leading-[1.05] font-light lg:text-[76px]">Wool, oak and the first fire of the year</h1>
      <p class="mt-6 max-w-[36ch] text-[17px] leading-relaxed text-muted">Fourteen things made in small workshops between Bergen and Turku, chosen to be used every day for twenty years.</p>
      <a class="mt-8 inline-block rounded-full bg-brand px-7 py-3.5 text-[15px] font-medium text-brand-ink">See the edit</a>
    </div>
    <div class="grid aspect-[5/4] place-items-center rounded-soft bg-birch" aria-label="A wool throw folded on an oak bench"><div class="h-1/3 w-3/4 rounded-[28px] bg-wool"></div><div class="-mt-[30%] h-4 w-5/6 rounded-full bg-[oklch(0.62_0.05_65)]"></div></div>
  </section>

  <section data-name="Products" class="grid gap-10 px-6 py-20 sm:grid-cols-2 lg:grid-cols-4 lg:px-16">
    ${product("Oak stool", "Solid oak, oiled · Småland", "€240", `<div class="flex flex-col items-center"><i class="h-4 w-28 rounded-full bg-[oklch(0.62_0.05_65)]"></i><i class="flex h-24 w-20 justify-between"><b class="w-2 bg-[oklch(0.62_0.05_65)]"></b><b class="w-2 bg-[oklch(0.62_0.05_65)]"></b></i></div>`, "bg-surface")}
    ${product("Lambswool throw", "Undyed · Gotland", "€165", `<i class="h-32 w-40 rounded-[22px] bg-wool"></i>`, "bg-birch")}
    ${product("Stoneware jug", "Hand thrown · Fanø", "€58", `<i class="h-36 w-24 rounded-t-[40px] rounded-b-[18px] bg-paper"></i>`, "bg-surface")}
    ${product("Linen napkins, four", "Washed linen · Turku", `<span class="text-lingon">€36</span> <s class="text-muted">€45</s>`, `<div class="grid grid-cols-2 gap-2"><i class="size-16 rounded-lg bg-[oklch(0.82_0.03_120)]"></i><i class="size-16 rounded-lg bg-[oklch(0.82_0.03_120)]"></i><i class="size-16 rounded-lg bg-[oklch(0.82_0.03_120)]"></i><i class="size-16 rounded-lg bg-[oklch(0.82_0.03_120)]"></i></div>`, "bg-birch")}
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
