import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Cormorant+SC:wght@500;700&family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Karla:wght@400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.95 0.02 100);
  --color-surface: oklch(0.91 0.03 110);
  --color-ink: oklch(0.27 0.03 150);
  --color-muted: oklch(0.48 0.03 140);
  --color-line: oklch(0.27 0.03 150);
  --color-brand: oklch(0.5 0.06 150);
  --color-brand-ink: oklch(0.96 0.02 100);
  --color-amber: oklch(0.62 0.12 60);
  --color-glass: oklch(0.42 0.05 160);
  --font-display: "Cormorant SC", Georgia, serif;
  --font-body: "Cormorant Garamond", Georgia, serif;
  --font-label: "Karla", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.21 0.02 150);
  --color-surface: oklch(0.26 0.025 150);
  --color-ink: oklch(0.92 0.02 100);
  --color-muted: oklch(0.72 0.02 110);
  --color-line: oklch(0.92 0.02 100);
}
`;

const guidance = `Do
- Every product is a label: a bordered box (1 px inside 3 px, inset), a number (No. 12), a name in small capitals, the plant's Latin name in italic, then volume and use.
- Sage, cream and one amber for bottles; bottles drawn as rounded shapes with a darker glass tint and a paper label on them.
- Body 19 to 20 px in the Garamond; tiny practical facts (ml, batch, price) in the sans, 12 px uppercase.
- Lists of ingredients with dotted leaders to their share.
- Working pages: fields are cream boxes with the inset double border and a 12 px uppercase sans label; tables read like a label's contents, Garamond names and sans figures, a dotted leader between; a page heading stays under 44 px.
Never
- Medical claims or cures in copy; the shop advises, it does not promise.
- Bright colours, shadows, rounded cards or icons.`;

const bottle = (tone: string) =>
  `<div class="flex flex-col items-center" aria-hidden="true"><i class="h-5 w-7 rounded-t bg-ink"></i><i class="h-4 w-10 bg-${tone}"></i><div class="flex h-44 w-28 items-center justify-center rounded-b-[26px] rounded-t-[18px] bg-${tone}"><i class="h-16 w-20 border border-ink bg-paper"></i></div></div>`;

const remedy = (n: string, name: string, latin: string, use: string, size: string, tone: string) =>
  `<article class="flex flex-col items-center gap-6 text-center">${bottle(tone)}<div class="w-full border border-line p-1"><div class="border-[3px] border-line px-4 py-4"><p class="font-label text-[11px] tracking-[0.2em] uppercase">No. ${n}</p><h3 class="mt-1 font-display text-[24px]">${name}</h3><p class="italic text-muted">${latin}</p><p class="mt-2 text-[17px]">${use}</p><p class="mt-2 font-label text-[11px] tracking-[0.2em] uppercase">${size}</p></div></div></article>`;

const sample = `<!doctype html>
<title>Salt &amp; Sorrel Apothecary</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[20px] text-ink">
  <header data-name="Header" class="border-b border-line px-6 py-8 text-center lg:px-16">
    <p class="font-label text-[11px] tracking-[0.3em] uppercase">Est. 1998 · Harbour Lane · Whitby</p>
    <h1 class="mt-2 font-display text-[52px] leading-none lg:text-[76px]">Salt &amp; Sorrel</h1>
    <p class="mt-2 italic text-muted">Tinctures, balms and teas from the cliff-top garden</p>
  </header>

  <section data-name="Remedies" class="grid gap-12 px-6 py-16 sm:grid-cols-2 lg:grid-cols-4 lg:px-16">
    ${remedy("12", "Night Tea", "Melissa officinalis", "Lemon balm, chamomile, lime flower", "50 g · £9", "glass")}
    ${remedy("07", "Hand Balm", "Calendula officinalis", "Marigold and beeswax, for gardeners", "60 ml · £14", "amber")}
    ${remedy("21", "Sea Salt Soak", "Laminaria digitata", "Kelp and Whitby salt, for the bath", "300 g · £11", "glass")}
    ${remedy("03", "Cough Syrup", "Thymus vulgaris", "Thyme, honey, a little ginger", "100 ml · £12", "amber")}
  </section>

  <section data-name="Recipe" class="mx-6 mb-20 grid gap-10 border-t border-line pt-12 lg:mx-16 lg:grid-cols-2">
    <div><h2 class="font-display text-[36px]">What is in the Night Tea</h2><p class="mt-3 max-w-[36ch] text-muted">Picked in June, dried in the loft for three weeks, blended by hand in batches of forty tins.</p></div>
    <ul class="grid gap-3">
      ${[
        ["Lemon balm", "40 %"],
        ["Chamomile flowers", "30 %"],
        ["Lime flower", "20 %"],
        ["Lavender buds", "10 %"],
      ]
        .map(
          ([herb, share]) =>
            `<li class="flex items-baseline gap-3"><span>${herb}</span><span class="flex-1 border-b border-dotted border-line"></span><span class="font-label text-[14px]">${share}</span></li>`,
        )
        .join("")}
    </ul>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
