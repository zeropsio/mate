import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Fira+Sans+Condensed:wght@400;500;600&family=Gelasio:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.925 0.045 50);
  --color-surface: oklch(0.885 0.055 48);
  --color-ink: oklch(0.21 0.025 30);
  --color-muted: oklch(0.41 0.035 35);
  --color-line: oklch(0.76 0.055 45);
  --color-brand: oklch(0.4 0.075 205);
  --color-brand-ink: oklch(0.96 0.03 55);
  --color-up: oklch(0.4 0.075 205);
  --color-down: oklch(0.41 0.15 22);
  --color-band: oklch(0.21 0.025 30);
  --color-band-ink: oklch(0.925 0.045 50);
  --color-band-up: oklch(0.83 0.1 190);
  --color-band-down: oklch(0.8 0.12 28);
  --font-display: "Gelasio", Georgia, serif;
  --font-body: "Gelasio", Georgia, serif;
  --font-label: "Fira Sans Condensed", "Arial Narrow", sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.03 15);
  --color-surface: oklch(0.255 0.04 18);
  --color-ink: oklch(0.91 0.04 52);
  --color-muted: oklch(0.73 0.045 45);
  --color-line: oklch(0.38 0.045 22);
  --color-brand: oklch(0.8 0.1 190);
  --color-brand-ink: oklch(0.2 0.03 15);
  --color-up: oklch(0.8 0.1 190);
  --color-down: oklch(0.76 0.14 28);
  --color-band: oklch(0.86 0.075 48);
  --color-band-ink: oklch(0.2 0.03 15);
  --color-band-up: oklch(0.36 0.075 205);
  --color-band-down: oklch(0.38 0.15 22);
}
`;

const guidance = `Do
- Everything stands on the salmon paper; a well (a chart's area, a table's head, a notice) is the darker salmon surface, never white. Square corners, no shadows.
- Headlines in Gelasio 600: the lead 40 to 46 px on a 1.05 line, others 20 to 24 px; standfirsts in 18 px italic; body 15.5 px on 1.5, set in two columns where a story runs.
- Every figure and label in Fira Sans Condensed with tabular figures: tables at 13 px with 3 px of row padding and a hairline under each row, heads 11 to 12 px uppercase, tracked, between two ink rules.
- A move is said twice: a filled triangle and the colour, deep teal up, oxblood down; unchanged is a dash in muted. Those two colours mean nothing else, except teal on the one action.
- Columns are parted by 1 px rules, sections by a double ink rule; the index strip across the top is the dark band, names bold, moves in the band's own up and down.
- Charts are drawn plain: a 2 px ink line on a hairline grid, the area under it in the darker salmon, the previous close dashed, the last value flagged at the right edge.
- Working pages: a form is a ruled column, labels in the condensed face above square fields on surface with an ink bottom rule; a data table is the share table (name left, figures right, tabular, a group head between two rules); a dashboard is an index strip, one chart and tables of movers, never tiles.
Never
- White cards, rounded corners, coloured fills behind figures, or green and red.
- A serif figure in a table, or a sans headline.
- Icons where a triangle or a word does it.`;

const move = (change: number) => (change > 0 ? "text-up" : change < 0 ? "text-down" : "text-muted");
const mark = (change: number) => (change > 0 ? "▲" : change < 0 ? "▼" : "–");
/** A move as the tables print it: the triangle and the size, or a lone dash for unchanged. */
const moved = (change: number, digits: number, unit = "") =>
  change === 0 ? "–" : `${mark(change)} ${Math.abs(change).toFixed(digits)}${unit}`;

const quote = (name: string, level: string, change: number) =>
  `<li class="flex items-baseline gap-2 whitespace-nowrap"><span class="font-semibold">${name}</span><span>${level}</span><span class="${change > 0 ? "text-band-up" : "text-band-down"}">${moved(change, 2, "%")}</span></li>`;

const mover = ([name, price, change]: readonly [string, string, number]) =>
  `<tr class="border-b border-line"><th class="py-[5px] text-left font-normal">${name}</th><td class="text-right">${price}</td><td class="w-[4.5rem] text-right font-medium ${move(change)}">${moved(change, 1, "%")}</td></tr>`;

const movers = (title: string, rows: ReadonlyArray<readonly [string, string, number]>) =>
  `<div><h3 class="border-y border-ink py-1 font-label text-[12px] font-semibold tracking-[0.09em] uppercase">${title}</h3><table class="w-full font-label text-[14px] tabular-nums"><tbody>${rows.map(mover).join("")}</tbody></table></div>`;

type Share = readonly [name: string, price: string, change: number, yield_: string, pe: string];

const sector = (name: string, rows: ReadonlyArray<Share>) =>
  `<div><h3 class="border-y border-ink py-1 font-label text-[12px] font-semibold tracking-[0.09em] uppercase">${name}</h3><table class="w-full font-label text-[13px] tabular-nums"><thead><tr class="border-b border-line text-[11px] text-muted uppercase"><th class="py-[3px] text-left font-normal">Share</th><th class="text-right font-normal">Price</th><th class="text-right font-normal">+ / −</th><th class="hidden text-right font-normal sm:table-cell">Yld</th><th class="hidden text-right font-normal sm:table-cell">P/E</th></tr></thead><tbody>${rows
    .map(
      ([share, price, change, yield_, pe]) =>
        `<tr class="border-b border-line"><th class="py-[3px] text-left font-normal">${share}</th><td class="text-right">${price}</td><td class="w-[4rem] text-right ${move(change)}">${moved(change, 2)}</td><td class="hidden w-[2.6rem] text-right text-muted sm:table-cell">${yield_}</td><td class="hidden w-[2.6rem] text-right text-muted sm:table-cell">${pe}</td></tr>`,
    )
    .join("")}</tbody></table></div>`;

const rate = ([name, level, change]: readonly [string, string, number]) =>
  `<tr class="border-b border-line"><th class="py-[4px] text-left font-normal">${name}</th><td class="text-right">${level}</td><td class="w-[4.2rem] text-right ${move(change)}">${moved(change, 2, "%")}</td></tr>`;

const drift = ([name, change]: readonly [string, number]) =>
  `<li class="grid grid-cols-[6.5rem_1fr_3.2rem] items-center gap-2 border-b border-line py-[4px]"><span>${name}</span><span class="relative h-2.5" aria-hidden="true"><i class="absolute inset-y-[-3px] left-1/2 w-px bg-ink"></i><i class="absolute inset-y-0 w-[${(Math.abs(change) * 12.5).toFixed(1)}%] ${change >= 0 ? "left-1/2 bg-up" : "right-1/2 bg-down"}"></i></span><span class="text-right ${move(change)}">${moved(change, 1, "%")}</span></li>`;

const traded = ([name, shares, change]: readonly [string, string, number]) =>
  `<tr class="border-b border-line"><th class="py-[5px] text-left font-normal">${name}</th><td class="text-right text-muted">${shares}</td><td class="w-[4.5rem] text-right font-medium ${move(change)}">${moved(change, 1, "%")}</td></tr>`;

const brief = (kicker: string, head: string, text: string) =>
  `<article class="border-b border-line py-3 first:pt-0 last:border-b-0"><p class="font-label text-[11px] font-semibold tracking-[0.09em] text-brand uppercase">${kicker}</p><h3 class="mt-0.5 font-display text-[20px] leading-[1.15] font-semibold">${head}</h3><p class="mt-1 text-[15px] leading-[1.45] text-muted">${text}</p></article>`;

// The Velde 100 through the day, as points above 7,300: the chart runs from 7,340 to 7,420.
const day = [
  52, 50, 47, 44, 46, 43, 41, 45, 49, 48, 53, 57, 55, 60, 63, 61, 66, 70, 69, 73, 71, 76, 80, 79,
  84, 88, 86, 91, 95, 93, 98, 104, 101, 106, 110, 108, 112, 109, 113, 112.6,
];
const height = (points: number) => (100 - ((points - 40) / 80) * 100).toFixed(2);
const line = day
  .map(
    (points, index) =>
      `${index === 0 ? "M" : "L"}${((index / (day.length - 1)) * 100).toFixed(2)} ${height(points)}`,
  )
  .join(" ");

const sample = `<!doctype html>
<title>Front page</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <div data-name="Index strip" class="overflow-hidden bg-band text-band-ink">
    <ul class="mx-auto flex max-w-[1360px] gap-x-7 px-4 py-2 font-label text-[13px] tabular-nums lg:px-10">
      ${quote("Velde 100", "7,412.6", 0.79)}${quote("Velde Mid 250", "19,804.1", 0.42)}${quote("Harbour Freight", "1,286", 3.1)}${quote("Wheat, Dec", "€211.50", -1.24)}${quote("Copper", "€8,940", 0.36)}${quote("10-yr bond", "3.41%", -0.05)}${quote("Euro / krone", "11.42", -0.18)}${quote("Gas, Jan", "€31.80", -2.02)}
    </ul>
  </div>

  <header data-name="Masthead" class="mx-auto max-w-[1360px] px-4 lg:px-10">
    <div class="grid items-end gap-x-6 gap-y-1 pt-5 pb-3 lg:grid-cols-[1fr_auto_1fr]">
      <p class="font-label text-[12px] tracking-[0.09em] text-muted uppercase">Port Velde · Wednesday 23 December 2026</p>
      <p class="font-display text-[34px] leading-none font-bold tracking-[-0.01em] sm:text-[56px] lg:text-[72px]">The Velde Bourse</p>
      <p class="font-label text-[12px] tracking-[0.09em] text-muted uppercase lg:text-right">Closing edition · No. 18,412 · €3.20</p>
    </div>
    <nav class="flex flex-wrap items-center gap-x-6 gap-y-1 border-y-[3px] border-double border-ink py-2 font-label text-[14px] font-medium uppercase tracking-[0.06em]">
      <a class="font-semibold underline decoration-2 underline-offset-[5px]">Markets</a><a>Companies</a><a>Commodities</a><a>Currencies</a><a>Shipping</a><a>Opinion</a><a>Share service</a>
      <a class="ms-auto bg-brand px-3 py-1 text-[13px] font-semibold text-brand-ink">Subscribe</a>
    </nav>
  </header>

  <main class="mx-auto max-w-[1360px] px-4 lg:px-10">
    <div class="grid gap-y-8 py-6 lg:grid-cols-12">
      <article data-name="Lead story" class="lg:col-span-5 lg:border-r lg:border-line lg:pr-8">
        <p class="font-label text-[12px] font-semibold tracking-[0.09em] text-brand uppercase">Markets · the close</p>
        <h1 class="mt-2 font-display text-[32px] leading-[1.06] font-semibold tracking-[-0.01em] lg:text-[44px]">Shipping lifts the Velde to a two-year high as freight rates turn</h1>
        <p class="mt-3 text-[18px] leading-[1.35] italic">Hearth &amp; Hull adds 6.2 per cent on its first full order book since 2023; cement and grain are left on the quay</p>
        <p class="mt-3 font-label text-[12px] tracking-[0.06em] text-muted uppercase">By Ana Lindqvist, markets correspondent</p>
        <div class="mt-4 gap-6 text-[15.5px] leading-[1.5] sm:columns-2 [&>p+p]:indent-4">
          <p><span class="font-label text-[13px] font-semibold tracking-[0.06em] uppercase">The Velde 100 closed</span> at 7,412.6 on Wednesday, up 58.4 points, its highest finish since November 2024. Nine of the ten largest risers carry cargo for a living.</p>
          <p>Hearth &amp; Hull, the exchange's largest shipowner, said every berth on its spring sailings was sold and raised its dividend to 41 cents. Brokers on Quay Street had pencilled in 36.</p>
          <p>Not everything floated. North Mole Cement lost 4.8 per cent after a second kiln stoppage, and wheat for December slipped under €212 a tonne as rain reached the lowland farms.</p>
          <p>The rally is narrow. Without its five largest carriers the index is up 0.2 per cent on the month, and the Mid 250, with fewer ships in it, has gained half as much as its senior.</p>
          <p>“Freight is doing the work of forty companies,” said Mira Okafor of Quay Street Bank. “That is fine until it isn't.”</p>
          <p>Traders now wait for Friday's harbour dues, the last figures before the exchange shuts for the year.</p>
        </div>
      </article>

      <section data-name="Index chart" class="lg:col-span-4 lg:border-r lg:border-line lg:px-8">
        <div class="flex items-baseline justify-between border-y border-ink py-1 font-label text-[12px] font-semibold tracking-[0.09em] uppercase"><h2>Velde 100 · today</h2><p class="font-normal text-muted">Points</p></div>
        <p class="mt-3 flex flex-wrap items-baseline gap-x-3 font-label tabular-nums"><span class="text-[44px] leading-none font-medium">7,412.6</span><span class="text-[17px] font-medium text-up">▲ 58.4 · 0.79%</span></p>
        <div class="mt-4 grid grid-cols-[1fr_auto] gap-x-2">
          <div class="relative h-[236px] border-b border-ink">
            <svg class="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path d="${line} L100 100 L0 100 Z" class="fill-surface" />
              <path d="M0 0 H100 M0 25 H100 M0 50 H100 M0 75 H100 M25 0 V100 M50 0 V100 M75 0 V100" class="fill-none stroke-line" stroke-width="1" vector-effect="non-scaling-stroke" />
              <path d="M0 82.25 H100" class="fill-none stroke-muted" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
              <path d="${line}" class="fill-none stroke-ink" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute top-[9.25%] right-0 size-2 translate-x-1/2 -translate-y-1/2 bg-up"></span>
            <span class="absolute top-[82.25%] right-2 -translate-y-full font-label text-[11px] text-muted">Previous close 7,354.2</span>
          </div>
          <div class="relative w-10 font-label text-[11px] text-muted tabular-nums">
            <span class="absolute top-0 -translate-y-1/2">7,420</span><span class="absolute top-1/4 -translate-y-1/2">7,400</span><span class="absolute top-1/2 -translate-y-1/2">7,380</span><span class="absolute top-3/4 -translate-y-1/2">7,360</span><span class="absolute top-full -translate-y-1/2">7,340</span>
          </div>
          <div class="mt-1.5 flex justify-between font-label text-[11px] text-muted tabular-nums"><span>08:00</span><span>10:00</span><span>12:00</span><span>14:00</span><span>16:30</span></div>
        </div>
        <dl class="mt-4 grid grid-cols-4 divide-x divide-line border-y border-line font-label tabular-nums">
          <div class="py-1.5 pr-2"><dt class="text-[11px] text-muted uppercase">Open</dt><dd class="text-[15px]">7,352.0</dd></div>
          <div class="px-2 py-1.5"><dt class="text-[11px] text-muted uppercase">High</dt><dd class="text-[15px]">7,413.4</dd></div>
          <div class="px-2 py-1.5"><dt class="text-[11px] text-muted uppercase">Low</dt><dd class="text-[15px]">7,341.0</dd></div>
          <div class="py-1.5 pl-2"><dt class="text-[11px] text-muted uppercase">Shares</dt><dd class="text-[15px]">412m</dd></div>
        </dl>
        <h3 class="mt-5 border-y border-ink py-1 font-label text-[12px] font-semibold tracking-[0.09em] uppercase">Sectors today</h3>
        <ul class="font-label text-[13px] tabular-nums">${[
          ["Shipping", 3.1],
          ["Ports", 1.9],
          ["Rail", 1.2],
          ["Banks", 0.3],
          ["Food and drink", -0.6],
          ["Building", -2.4],
        ]
          .map((row) => drift(row as [string, number]))
          .join("")}</ul>
      </section>

      <aside data-name="Movers" class="grid content-start gap-5 lg:col-span-3 lg:pl-8">
        ${movers("Risers", [
          ["Hearth &amp; Hull", "38.40", 6.2],
          ["Oudmeer Ferries", "12.86", 4.9],
          ["Dockside Cranes", "71.10", 3.7],
          ["Juno Navigation", "9.42", 3.3],
          ["Lowland Rail", "24.75", 2.1],
        ])}
        ${movers("Fallers", [
          ["North Mole Cement", "17.92", -4.8],
          ["Ben &amp; Sons Brewers", "44.05", -2.6],
          ["Saltmarsh Grain", "6.31", -2.2],
          ["Mira Optics", "112.40", -1.4],
          ["Tidewater Insurance", "29.18", -0.9],
        ])}
        <div><h3 class="border-y border-ink py-1 font-label text-[12px] font-semibold tracking-[0.09em] uppercase">Most traded, shares</h3><table class="w-full font-label text-[14px] tabular-nums"><tbody>${[
          ["Hearth &amp; Hull", "41.2m", 6.2],
          ["Quay Street Bank", "28.7m", 0.8],
          ["Lowland Rail", "19.3m", 2.1],
        ]
          .map((row) => traded(row as [string, string, number]))
          .join("")}</tbody></table></div>
      </aside>
    </div>

    <section data-name="Share service" class="border-t-[3px] border-double border-ink py-5">
      <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 class="font-display text-[26px] font-semibold">Velde share service</h2>
        <p class="font-label text-[12px] tracking-[0.06em] text-muted uppercase">Closing prices in euros · yields gross · 148 shares listed, 18 shown</p>
      </div>
      <div class="mt-3 grid gap-x-8 gap-y-6 lg:grid-cols-3 lg:[&>div+div]:border-l lg:[&>div+div]:border-line lg:[&>div+div]:pl-8">
        ${sector("Shipping and ports", [
          ["Hearth &amp; Hull", "38.40", 2.24, "4.3", "11.2"],
          ["Oudmeer Ferries", "12.86", 0.6, "3.1", "14.8"],
          ["Juno Navigation", "9.42", 0.3, "–", "22.5"],
          ["Dockside Cranes", "71.10", 2.54, "2.2", "17.0"],
          ["Velde Pilotage", "15.20", 0, "5.0", "9.6"],
          ["North Quay Stores", "4.87", -0.04, "6.1", "8.3"],
        ])}
        ${sector("Food, drink and land", [
          ["Ben &amp; Sons Brewers", "44.05", -1.18, "3.8", "15.1"],
          ["Saltmarsh Grain", "6.31", -0.14, "2.9", "12.4"],
          ["Fernwood Timber", "58.60", 0.95, "3.3", "13.7"],
          ["Kettle Junction Tea", "21.44", 0.12, "1.8", "24.0"],
          ["Lowland Dairies", "8.09", -0.02, "4.6", "10.9"],
          ["Polder Seed", "33.15", 0.4, "2.0", "19.2"],
        ])}
        ${sector("Banks, rail and industry", [
          ["Quay Street Bank", "26.30", 0.22, "5.2", "7.9"],
          ["Tidewater Insurance", "29.18", -0.26, "4.9", "9.1"],
          ["Lowland Rail", "24.75", 0.51, "3.6", "12.0"],
          ["North Mole Cement", "17.92", -0.9, "4.1", "10.3"],
          ["Mira Optics", "112.40", -1.6, "0.9", "31.4"],
          ["Harbour Light &amp; Power", "13.66", 0.08, "5.8", "11.7"],
        ])}
      </div>
    </section>

    <section data-name="Rates and briefs" class="grid gap-y-8 border-t-[3px] border-double border-ink py-6 lg:grid-cols-12">
      <div class="grid content-start gap-5 sm:grid-cols-2 sm:gap-x-8 lg:col-span-7 lg:border-r lg:border-line lg:pr-8">
        <div><h3 class="border-y border-ink py-1 font-label text-[12px] font-semibold tracking-[0.09em] uppercase">Currencies</h3><table class="w-full font-label text-[13px] tabular-nums"><tbody>${[
          ["Euro / krone", "11.42", -0.18],
          ["Euro / dollar", "1.084", 0.21],
          ["Euro / sterling", "0.861", 0],
          ["Euro / franc", "0.943", -0.07],
        ]
          .map((row) => rate(row as [string, string, number]))
          .join("")}</tbody></table></div>
        <div><h3 class="border-y border-ink py-1 font-label text-[12px] font-semibold tracking-[0.09em] uppercase">Commodities</h3><table class="w-full font-label text-[13px] tabular-nums"><tbody>${[
          ["Wheat, Dec, tonne", "€211.50", -1.24],
          ["Rapeseed, Feb", "€468.00", 0.52],
          ["Copper, tonne", "€8,940", 0.36],
          ["Gas, Jan, MWh", "€31.80", -2.02],
        ]
          .map((row) => rate(row as [string, string, number]))
          .join("")}</tbody></table></div>
        <div class="bg-surface p-4 sm:col-span-2">
          <p class="font-label text-[12px] font-semibold tracking-[0.09em] uppercase">The closing edition, at your door by six</p>
          <p class="mt-1 text-[17px] leading-[1.35]">Every share on the Velde, six evenings a week, for €3.20. The first four weeks are free.</p>
          <a class="mt-3 inline-block bg-brand px-4 py-2 font-label text-[14px] font-semibold tracking-[0.06em] text-brand-ink uppercase">Start the four weeks</a>
        </div>
      </div>
      <div data-name="In brief" class="lg:col-span-5 lg:pl-8">
        ${brief("Companies", "Fernwood Timber to split in two", "The forester will list its sawmills apart from its land in March. Brokers put the mills at about €310m.")}
        ${brief("Currencies", "Krone steadies as the bank holds at 3.25%", "The fifth hold in a row. Two of the nine governors voted for a cut.")}
        ${brief("Shipping", "Lowland Rail orders 14 freight engines", "The €96m order doubles the line's capacity from the grain quay by 2028.")}
      </div>
    </section>
  </main>

  <footer data-name="Footer" class="mx-auto max-w-[1360px] px-4 pb-10 lg:px-10">
    <p class="border-t border-ink pt-2 font-label text-[12px] tracking-[0.06em] text-muted uppercase">Prices at the close, 16:30 Port Velde time · Printed on Quay Street since 1961</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
