import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.88 0.005 90);
  --color-surface: oklch(0.985 0.004 90);
  --color-ink: oklch(0.22 0 0);
  --color-muted: oklch(0.45 0 0);
  --color-line: oklch(0.22 0 0);
  --color-brand: oklch(0.22 0 0);
  --color-brand-ink: oklch(0.985 0.004 90);
  --color-shade: oklch(0 0 0 / 0.3);
  --font-display: "IBM Plex Mono", ui-monospace, monospace;
  --font-body: "IBM Plex Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.16 0 0);
  --color-surface: oklch(0.27 0.004 90);
  --color-ink: oklch(0.93 0.004 90);
  --color-muted: oklch(0.72 0 0);
  --color-line: oklch(0.93 0.004 90);
  --color-brand: oklch(0.93 0.004 90);
  --color-brand-ink: oklch(0.16 0 0);
  --color-shade: oklch(0 0 0 / 0.6);
}
`;

const guidance = `Do
- Everything is a thermal receipt: a narrow strip of surface (360 to 440 px wide) on the counter, a zigzag torn edge top and bottom (conic-gradient mask), a soft shade under it.
- One monospace, 14 to 15 px; amounts right-aligned, tabular; totals in semibold under a row of equals signs.
- Separators are rows of dashes or equals signs; headings centred in capitals.
- A barcode (bars of 1 to 4 px) and a short thank-you line at the end.
- Old orders hang on a spike: receipts stacked on one vertical line, each turned a few degrees.
- Several receipts may stand side by side, slightly rotated, for a list of orders.
- Working pages: a form is a receipt being printed: each field a dotted leader to a boxed blank, quantities as [−] 1 [+]; a table is item lines with the amount right-aligned; headings are capitals at 15 to 28 px, never larger.
Never
- Colour, pictures, rounded corners or proportional type.`;

const torn =
  "[mask:conic-gradient(from_-45deg_at_bottom,#0000,#000_1deg_89deg,#0000_90deg)_bottom/16px_51%_repeat-x,conic-gradient(from_135deg_at_top,#0000,#000_1deg_89deg,#0000_90deg)_top/16px_51%_repeat-x]";
const receipt = (lines: string, place = "") =>
  `<article class="w-full max-w-[400px] bg-surface px-8 py-10 text-[14px] shadow-[0_18px_30px_-18px_var(--color-shade)] ${torn} ${place}">${lines}</article>`;
const row = (left: string, right: string, extra = "") =>
  `<p class="flex justify-between gap-4 ${extra}"><span>${left}</span><span class="tabular-nums">${right}</span></p>`;
const rule = (char: "-" | "=") =>
  `<p class="my-3 overflow-hidden whitespace-nowrap text-muted" aria-hidden="true">${char.repeat(44)}</p>`;
const bars = (seed: number) =>
  Array.from(
    { length: 44 },
    (_, i) =>
      `<i class="h-12 bg-ink ${["w-px", "w-[3px]", "w-0.5", "w-px", "w-1", "w-0.5"][(i + seed) % 6]}"></i>`,
  ).join("");
const menuLine = (item: string, price: string, note = "") =>
  `<li><p class="flex items-baseline gap-2"><span>${item}</span><span class="w-0 flex-1 overflow-hidden whitespace-nowrap text-muted" aria-hidden="true">................................</span><span class="tabular-nums">${price}</span></p>${note ? `<p class="pl-4 text-muted">${note}</p>` : ""}</li>`;
const spiked = (place: string, lines: string) =>
  `<div class="absolute left-1/2 w-72 -translate-x-1/2 bg-surface px-6 pt-8 pb-5 text-[12px] before:absolute before:top-2.5 before:left-1/2 before:size-2 before:-translate-x-1/2 before:rounded-full before:bg-ink shadow-[0_10px_20px_-12px_var(--color-shade)] ${place}">${lines}</div>`;

const sample = `<!doctype html>
<title>Corner Coffee — order at the counter</title>
<meta name="viewport" content="width=1440" />
<body class="min-h-screen bg-paper font-body text-ink">
  <header data-name="Header" class="flex flex-wrap items-baseline justify-between gap-4 px-6 pt-8 lg:px-16">
    <p class="text-[22px] font-semibold tracking-[0.2em]">CORNER COFFEE</p>
    <nav class="flex flex-wrap gap-x-6 gap-y-1 text-[14px] whitespace-nowrap"><a class="font-semibold">[ ORDER ]</a><a>[ STAMPS ]</a><a>[ PAST ORDERS ]</a></nav>
    <p class="text-[14px]">12 MILL ST · OPEN 07:00–16:00</p>
  </header>

  <main class="grid grid-cols-1 items-start justify-items-center gap-12 px-6 py-12 lg:grid-cols-3 lg:px-16">
    <section data-name="Menu" class="w-full max-w-[400px] lg:-rotate-1">
      ${receipt(`<p class="text-center font-semibold">TODAY AT THE COUNTER</p><p class="text-center text-muted">WED 18 MARCH · SHIFT 2 · ANA</p>${rule("-")}<p class="font-semibold">COFFEE</p><ul class="mt-2 grid gap-1">${menuLine("ESPRESSO", "2.40")}${menuLine("FLAT WHITE", "3.40", "oat or whole, same price")}${menuLine("FILTER, LARGE", "3.10", "refills free before 10")}${menuLine("CORTADO", "3.00")}</ul>${rule("-")}<p class="font-semibold">FROM THE OVEN</p><ul class="mt-2 grid gap-1">${menuLine("CARDAMOM BUN", "3.10", "out by 11, usually")}${menuLine("RYE TOAST, BUTTER", "4.50")}${menuLine("CHEESE SCONE", "3.60")}</ul>${rule("=")}<p class="text-center">PRICES INCL. VAT · NO TIPS, WE ARE PAID</p>`)}
    </section>

    <section data-name="Order" class="w-full max-w-[400px] lg:mt-16 lg:rotate-1">
      ${receipt(`<p class="text-center font-semibold">YOUR ORDER · NO. 3</p><p class="text-center text-muted">PRINTING…</p>${rule("-")}<form class="grid gap-3"><div class="flex items-center justify-between"><span>FLAT WHITE</span><span class="flex items-center gap-2"><button class="border border-line px-1.5">−</button><span class="tabular-nums">1</span><button class="border border-line px-1.5">+</button></span></div><div class="flex items-center justify-between"><span>CARDAMOM BUN</span><span class="flex items-center gap-2"><button class="border border-line px-1.5">−</button><span class="tabular-nums">2</span><button class="border border-line px-1.5">+</button></span></div><label class="flex items-baseline gap-2">MILK<span class="w-0 flex-1 overflow-hidden whitespace-nowrap text-muted" aria-hidden="true">..........................</span><select class="border border-line bg-surface px-1"><option>OAT</option><option>WHOLE</option></select></label><label class="flex items-baseline gap-2">NAME<span class="w-0 flex-1 overflow-hidden whitespace-nowrap text-muted" aria-hidden="true">..........................</span><input class="w-32 border border-line bg-surface px-1" value="TOM" /></label><label class="flex items-center gap-2"><input type="checkbox" checked /> FOR HERE, IN A CUP</label>${rule("=")}${row("TOTAL", "€ 9.60", "text-[16px] font-semibold")}${row("STAMPS AFTER THIS", "5 OF 8", "text-muted")}<button class="mt-4 w-full bg-brand py-3 font-semibold tracking-[0.15em] text-brand-ink">PRINT AND PAY</button></form>`)}
    </section>

    <section data-name="Spike" class="relative h-[640px] w-full max-w-[400px]" aria-label="Last week's receipts on the spike">
      <div class="absolute top-0 left-1/2 h-[560px] w-[3px] -translate-x-1/2 bg-ink"></div>
      <div class="absolute top-[556px] left-1/2 h-4 w-44 -translate-x-1/2 bg-ink"></div>
      ${spiked("top-28 rotate-3", `<p class="text-center font-semibold">NO. 2 · TUE 14:02</p>${row("1 × FLAT WHITE", "3.40")}${row("1 × CARDAMOM BUN", "3.10")}${row("TOTAL", "€ 6.90", "font-semibold")}`)}
      ${spiked("top-56 -rotate-2", `<p class="text-center font-semibold">NO. 1 · MON 08:41</p>${row("2 × FILTER, LARGE", "6.20")}${row("1 × RYE TOAST", "4.50")}${row("TOTAL", "€ 10.70", "font-semibold")}`)}
      ${spiked("top-[360px] rotate-1", `<p class="text-center font-semibold">NO. 0 · FRI 07:55</p>${row("1 × ESPRESSO", "2.40")}${row("TOTAL", "€ 2.40", "font-semibold")}`)}
      <p class="absolute bottom-0 left-1/2 -translate-x-1/2 text-[13px] whitespace-nowrap">THIS WEEK · 3 ORDERS · € 20.00</p>
    </section>
  </main>

  <section data-name="Stamps" class="flex justify-center px-6 pb-16">
    ${receipt(`<p class="text-center font-semibold">STAMP CARD · TOM</p>${rule("-")}<p class="text-center text-[22px] tracking-[0.3em]">● ● ● ● ● ○ ○ ○</p><p class="mt-2 text-center">3 MORE FOR A FREE COFFEE</p>${rule("=")}<p class="text-center">THANK YOU · SEE YOU TOMORROW</p><div class="mt-6 flex justify-center gap-[2px]" aria-label="Barcode">${bars(1)}</div><p class="mt-2 text-center text-muted">#000418-2207</p>`, "max-w-[440px]")}
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
