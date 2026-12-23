import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.9 0.005 90);
  --color-surface: oklch(0.985 0.004 90);
  --color-ink: oklch(0.22 0 0);
  --color-muted: oklch(0.5 0 0);
  --color-line: oklch(0.22 0 0);
  --color-brand: oklch(0.22 0 0);
  --color-brand-ink: oklch(0.985 0.004 90);
  --font-display: "IBM Plex Mono", ui-monospace, monospace;
  --font-body: "IBM Plex Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.17 0 0);
  --color-surface: oklch(0.93 0.004 90);
  --color-ink: oklch(0.22 0 0);
  --color-muted: oklch(0.5 0 0);
}
`;

const guidance = `Do
- Everything is a thermal receipt: a narrow strip of white (380 to 440 px wide) on a grey counter, a zigzag torn edge top and bottom (conic-gradient mask).
- One monospace, 14 to 15 px; amounts right-aligned, tabular; totals in semibold with a double dashed rule above.
- Separators are rows of dashes or equals signs; headings centred in capitals.
- A barcode (repeating bars of varying width) and a short thank-you line at the end.
- Several receipts may stand side by side, slightly rotated, for a list of orders.
Never
- Colour, pictures, rounded corners or proportional type.`;

const receipt = (lines: string, rotate: string) =>
  `<article class="w-[400px] bg-surface px-8 py-10 text-[14px] text-ink shadow-[0_20px_40px_-20px_oklch(0_0_0/0.35)] ${rotate} [mask:conic-gradient(from_-45deg_at_bottom,#0000,#000_1deg_89deg,#0000_90deg)_bottom/16px_51%_repeat-x,conic-gradient(from_135deg_at_top,#0000,#000_1deg_89deg,#0000_90deg)_top/16px_51%_repeat-x]">${lines}</article>`;
const row = (left: string, right: string, extra = "") =>
  `<p class="flex justify-between ${extra}"><span>${left}</span><span class="tabular-nums">${right}</span></p>`;
const bars = Array.from(
  { length: 46 },
  (_, i) => `<i class="h-12 bg-ink" style="width:${[1, 3, 2, 1, 4, 2][i % 6]}px"></i>`,
).join("");

const sample = `<!doctype html>
<title>Corner Coffee — your orders</title>
<meta name="viewport" content="width=1440" />
<body class="min-h-screen bg-paper font-body text-ink">
  <header data-name="Header" class="px-6 pt-10 text-center lg:px-16"><h1 class="text-[28px] font-semibold tracking-[0.2em]">CORNER COFFEE</h1><p class="text-muted">your orders this week · 3</p></header>
  <main data-name="Receipts" class="flex flex-wrap items-start justify-center gap-10 px-6 py-12">
    ${receipt(
      `<p class="text-center font-semibold">CORNER COFFEE · NO. 2</p><p class="text-center text-muted">12 Mill St · Tue 14:02</p><p class="my-3 text-muted">--------------------------------</p>${row("1 × FLAT WHITE", "3.40")}${row("1 × CARDAMOM BUN", "3.10")}${row("  oat milk", "0.40", "text-muted")}<p class="my-3 text-muted">================================</p>${row("TOTAL", "€ 6.90", "text-[16px] font-semibold")}${row("PAID · CARD ···· 4421", "6.90", "text-muted")}<p class="my-3 text-muted">--------------------------------</p><p class="text-center">STAMPS ● ● ● ● ○ ○ ○ ○</p><p class="text-center text-muted">4 more for a free coffee</p><div class="mt-6 flex justify-center gap-[2px]" aria-label="Barcode">${bars}</div><p class="mt-2 text-center text-muted">#000418-2207</p>`,
      "-rotate-1",
    )}
    ${receipt(
      `<p class="text-center font-semibold">CORNER COFFEE · NO. 2</p><p class="text-center text-muted">12 Mill St · Thu 08:41</p><p class="my-3 text-muted">--------------------------------</p>${row("2 × FILTER, LARGE", "6.20")}${row("1 × RYE TOAST", "4.50")}<p class="my-3 text-muted">================================</p>${row("TOTAL", "€ 10.70", "text-[16px] font-semibold")}${row("PAID · CASH", "11.00", "text-muted")}${row("CHANGE", "0.30", "text-muted")}<p class="my-3 text-muted">--------------------------------</p><p class="text-center">THANK YOU · SEE YOU TOMORROW</p>`,
      "rotate-2 mt-10",
    )}
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
