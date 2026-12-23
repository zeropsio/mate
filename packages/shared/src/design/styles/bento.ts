import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Host+Grotesk:wght@400;500;600;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.953 0.004 265);
  --color-surface: oklch(0.997 0.001 265);
  --color-ink: oklch(0.17 0.012 265);
  --color-muted: oklch(0.47 0.014 265);
  --color-line: oklch(0.9 0.005 265);
  --color-brand: oklch(0.17 0.012 265);
  --color-brand-ink: oklch(0.985 0.002 265);
  --color-night: oklch(0.17 0.012 265);
  --color-night-ink: oklch(0.975 0.002 265);
  --color-night-muted: oklch(0.74 0.012 265);
  --color-ember: oklch(0.88 0.11 78);
  --color-ember-deep: oklch(0.71 0.18 42);
  --color-ember-ink: oklch(0.23 0.06 40);
  --color-sky: oklch(0.9 0.06 222);
  --color-sky-deep: oklch(0.75 0.12 256);
  --color-sky-ink: oklch(0.21 0.07 262);
  --color-moss: oklch(0.91 0.1 128);
  --color-moss-deep: oklch(0.78 0.14 158);
  --color-moss-ink: oklch(0.22 0.06 160);
  --color-plum: oklch(0.56 0.22 352);
  --color-dial: oklch(0.992 0.003 80);
  --color-dial-ink: oklch(0.23 0.06 40);
  --font-display: "Host Grotesk", system-ui, sans-serif;
  --font-body: "Host Grotesk", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.09 0.003 265);
  --color-surface: oklch(0.205 0.006 265);
  --color-ink: oklch(0.965 0.003 265);
  --color-muted: oklch(0.71 0.01 265);
  --color-line: oklch(0.31 0.008 265);
  --color-brand: oklch(0.975 0.002 265);
  --color-brand-ink: oklch(0.13 0.008 265);
  --color-night: oklch(0.975 0.002 265);
  --color-night-ink: oklch(0.15 0.01 265);
  --color-night-muted: oklch(0.43 0.014 265);
  --color-ember: oklch(0.88 0.11 78);
  --color-ember-deep: oklch(0.71 0.18 42);
  --color-ember-ink: oklch(0.23 0.06 40);
  --color-sky: oklch(0.9 0.06 222);
  --color-sky-deep: oklch(0.75 0.12 256);
  --color-sky-ink: oklch(0.21 0.07 262);
  --color-moss: oklch(0.91 0.1 128);
  --color-moss-deep: oklch(0.78 0.14 158);
  --color-moss-ink: oklch(0.22 0.06 160);
  --color-plum: oklch(0.66 0.21 352);
}
`;

const guidance = `Do
- The page is one grid of tiles on the soft grey paper: 12 columns, rows of about 132 px, 16 px gaps, every tile with 28 px corners and no border or shadow. Spans differ (5 x 4, 4 x 2, 3 x 1, 3 x 3, 2 x 2, 2 x 1): never three equal tiles in a row.
- One fact per tile, said big: a numeral at 96 to 168 px (600, tracking -0.06em, leading 0.85) over a 17 px line that finishes the sentence ("% less gas in its first winter"). A tile holds at most two text sizes.
- Vary the tiles: most are surface white; exactly one is night (black, in the dark theme it turns white); two or three are colour, each a diagonal gradient of its own pair (ember to ember-deep, sky to sky-deep, moss to moss-deep) with that pair's dark ink for text.
- One drawn object in a tile where a number will not do: the product from the front, two cells, a window; flat shapes, the tile's own colours.
- One word in a gradient of two colours (ember-deep to plum, clipped to the text) on a white or night tile, at most twice a page.
- Type: Host Grotesk only; 600 for numerals and headings, 500 for the small lines; figures tabular in tables.
- The one action is a black pill (brand) inside the price tile; nothing else on the page is a filled button.
- Working pages: a form or a table is itself a tile; fields are paper-grey wells with 14 px corners and no border, the label 15 px above; table rows are 52 px with a hairline between, the column that matters in 600; a dashboard is the same grid with the numbers live, charts small and unlabelled beyond one line.
Never
- Borders, drop shadows, glass blur or a glow behind the hero; an icon in a circle over a heading and a paragraph; a tile with three text sizes; equal thirds.
- Text in ember, sky or moss on white: the colours are grounds.`;

/** One tile: where it stands in the grid, its ground, what it says. */
const tile = (name: string, span: string, ground: string, inner: string) =>
  `<div data-name="${name}" class="relative flex flex-col overflow-hidden rounded-[28px] p-6 lg:p-7 ${span} ${ground}">${inner}</div>`;

const numeral = (value: string, size = "text-[88px] lg:text-[168px]") =>
  `<p class="font-display ${size} leading-[0.85] font-semibold tracking-[-0.06em] tabular-nums">${value}</p>`;

const small = (text: string, tone = "text-muted") =>
  `<p class="mt-3 text-[17px] leading-snug font-medium ${tone}">${text}</p>`;

const white = "bg-surface";
const night = "bg-night text-night-ink";
const ember = "bg-linear-to-br from-ember to-ember-deep text-ember-ink";
const sky = "bg-linear-to-br from-sky to-sky-deep text-sky-ink";
const moss = "bg-linear-to-br from-moss to-moss-deep text-moss-ink";
const word = "bg-linear-to-r from-ember-deep to-plum bg-clip-text text-transparent";

/** The dial from the front: a knurled ring of ticks, the set arc, the reading. */
const dial = () => {
  const at = (angle: number, radius: number) => {
    const radians = ((angle - 90) * Math.PI) / 180;
    return `${(160 + radius * Math.cos(radians)).toFixed(1)} ${(160 + radius * Math.sin(radians)).toFixed(1)}`;
  };
  const ticks = Array.from({ length: 60 }, (_value, index) => {
    const angle = -135 + (index * 270) / 59;
    return `M${at(angle, 118)}L${at(angle, index % 5 === 0 ? 100 : 108)}`;
  }).join("");
  return `<svg viewBox="0 0 320 330" class="mx-auto h-auto w-[78%] max-w-[330px]" role="img" aria-label="The dial set to 21.5 degrees"><ellipse cx="160" cy="176" rx="150" ry="148" class="fill-ember-ink opacity-15"/><circle cx="160" cy="160" r="150" class="fill-dial"/><circle cx="160" cy="160" r="134" class="fill-none stroke-ember-ink opacity-10" stroke-width="1.5"/><path d="${ticks}" class="fill-none stroke-dial-ink opacity-35" stroke-width="2" stroke-linecap="round"/><path d="M${at(-135, 134)}A134 134 0 0 1 ${at(48, 134)}" class="fill-none stroke-ember-deep" stroke-width="9" stroke-linecap="round"/><circle cx="${at(48, 134).split(" ")[0]}" cy="${at(48, 134).split(" ")[1]}" r="9" class="fill-dial stroke-ember-deep" stroke-width="5"/><text x="160" y="184" text-anchor="middle" class="fill-dial-ink font-display text-[76px] font-semibold tracking-[-0.05em]">21.5°</text><text x="160" y="222" text-anchor="middle" class="fill-dial-ink font-display text-[15px] font-medium opacity-60">until 22:30</text></svg>`;
};

const cells = `<svg viewBox="0 0 150 150" class="h-28 w-auto self-start lg:h-36" role="img" aria-label="Two AA cells"><rect x="24" y="2" width="14" height="10" rx="3" class="fill-muted"/><rect x="6" y="10" width="50" height="136" rx="10" class="fill-ink"/><rect x="6" y="10" width="50" height="44" rx="10" class="fill-ember-deep"/><rect x="6" y="40" width="50" height="14" class="fill-ember-deep"/><rect x="92" y="2" width="14" height="10" rx="3" class="fill-muted"/><rect x="74" y="10" width="50" height="136" rx="10" class="fill-ink"/><rect x="74" y="10" width="50" height="44" rx="10" class="fill-ember-deep"/><rect x="74" y="40" width="50" height="14" class="fill-ember-deep"/></svg>`;

const windowOpen = `<svg viewBox="0 0 220 200" class="absolute right-5 bottom-5 hidden h-[62%] w-auto sm:block" role="img" aria-label="An open window"><rect x="70" y="10" width="140" height="180" rx="10" class="fill-none stroke-night-ink" stroke-width="6"/><path d="M70 10 L20 34 V178 L70 190 Z" class="fill-sky-deep"/><path d="M70 10 L20 34 V178 L70 190 Z" class="fill-none stroke-night-ink" stroke-width="6" stroke-linejoin="round"/><path d="M95 62 q14 -12 28 0 t28 0 t28 0 M95 100 q14 -12 28 0 t28 0 t28 0 M95 138 q14 -12 28 0 t28 0 t28 0" class="fill-none stroke-sky-deep" stroke-width="5" stroke-linecap="round"/></svg>`;

const week = [
  ["M", "h-[46%]"],
  ["T", "h-[58%]"],
  ["W", "h-[52%]"],
  ["T", "h-[70%]"],
  ["F", "h-[64%]"],
  ["S", "h-[96%]"],
  ["S", "h-[88%]"],
] as const;

const chart = `<div class="flex min-h-20 flex-1 items-end gap-1.5" role="img" aria-label="Heating by day, most at the weekend">${week.map(([_day, height], index) => `<i class="block flex-1 rounded-md ${height} ${index === 5 ? "bg-ember-deep" : "bg-ink"}"></i>`).join("")}</div>`;

const versus = (what: string, before: string, now: string) =>
  `<tr class="h-[52px] border-t border-line"><th scope="row" class="pr-4 text-left font-medium text-muted">${what}</th><td class="pr-4 text-right text-muted tabular-nums">${before}</td><td class="text-right font-semibold tabular-nums">${now}</td></tr>`;

const boxed = (span: string, ground: string, count: string, what: string, tone: string) =>
  tile(what, span, ground, `${numeral(count, "text-[72px] lg:text-[96px]")}${small(what, tone)}`);

const sample = `<!doctype html>
<title>What's new</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="mx-auto flex max-w-[1312px] items-center justify-between gap-6 px-4 py-5 lg:px-6">
    <a class="text-[19px] font-semibold tracking-[-0.02em]">Hearth &amp; Hull</a>
    <nav class="hidden items-center gap-8 text-[16px] font-medium text-muted md:flex"><a class="text-ink">Hearth 2</a><a>Fitting</a><a>Compare</a><a>Help</a></nav>
    <p class="text-[16px] font-medium text-muted">Ships 14 January</p>
  </header>
  <main class="mx-auto max-w-[1312px] px-4 pb-16 lg:px-6">
    <div data-name="Title" class="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 pt-4 pb-7 lg:pt-6">
      <h1 class="font-display text-[40px] leading-none font-semibold tracking-[-0.03em] lg:text-[64px]">Everything new in Hearth 2.</h1>
      <p class="max-w-xs text-[17px] leading-snug font-medium text-muted">The radiator dial, second edition. Eleven things changed. Here they are.</p>
    </div>
    <section data-name="New" class="grid grid-cols-2 gap-3 lg:grid-cols-12 lg:gap-4 lg:[grid-auto-rows:132px]">
      ${tile(
        "Dial",
        "col-span-2 min-h-[420px] lg:col-span-5 lg:row-span-4",
        ember,
        `<p class="text-[17px] font-medium">Hearth 2</p><div class="flex flex-1 items-center">${dial()}</div><p class="font-display text-[44px] leading-none font-semibold tracking-[-0.03em] lg:text-[56px]">Turns itself.</p>`,
      )}
      ${tile(
        "Gas",
        "col-span-2 lg:col-span-4 lg:row-span-2 justify-end",
        white,
        `${numeral("−31")}${small("% less gas in its first winter, measured in 1,200 homes")}`,
      )}
      ${tile(
        "Silent",
        "col-span-2 lg:col-span-3 justify-center",
        night,
        `<p class="font-display text-[56px] leading-none font-semibold tracking-[-0.03em] lg:text-[60px]"><span class="${word}">Silent.</span></p>`,
      )}
      ${tile(
        "Cells",
        "col-span-1 lg:col-span-3 lg:row-span-3 justify-between gap-4",
        white,
        `${cells}<div>${numeral("2")}${small("years on two AA cells")}</div>`,
      )}
      ${tile(
        "Steps",
        "col-span-1 lg:col-span-2 lg:row-span-2 justify-end",
        sky,
        `${numeral("0.1°", "text-[56px] lg:text-[84px]")}${small("steps, where the old one took half a degree", "")}`,
      )}
      ${tile("Week", "col-span-1 lg:col-span-2 justify-end", white, chart)}
      ${tile(
        "Fitting",
        "col-span-1 lg:col-span-2 justify-end",
        white,
        `<p class="flex flex-col gap-2 font-display text-[56px] leading-[0.85] font-semibold tracking-[-0.06em] tabular-nums lg:flex-row lg:items-baseline lg:text-[64px]">12<span class="text-[17px] leading-snug font-medium tracking-normal whitespace-nowrap text-muted">min to fit</span></p>`,
      )}
      ${tile(
        "Brass",
        "col-span-2 sm:col-span-1 lg:col-span-3 lg:row-span-2 justify-end",
        moss,
        `${numeral("100", "text-[88px] lg:text-[128px]")}${small("% recycled brass, and it comes apart with one key", "")}`,
      )}
      ${tile(
        "Window",
        "col-span-2 sm:col-span-1 lg:col-span-5 lg:row-span-2 justify-end",
        night,
        `${windowOpen}${numeral("40", "text-[88px] lg:text-[128px]")}${small("seconds from an open window<br class='hidden lg:block' /> to a closed valve", "text-night-muted")}`,
      )}
      ${tile(
        "Price",
        "col-span-2 lg:col-span-4 flex-row items-center justify-between gap-4",
        white,
        `<p class="flex flex-col gap-2 font-display text-[56px] leading-none font-semibold tracking-[-0.05em] tabular-nums lg:flex-row lg:items-baseline lg:gap-3 lg:text-[64px]">€79<span class="text-[17px] leading-snug font-medium tracking-normal whitespace-nowrap text-muted">three for €219</span></p><a class="shrink-0 rounded-full bg-brand px-6 py-3 text-[17px] font-medium whitespace-nowrap text-brand-ink">Order</a>`,
      )}
      ${tile(
        "Offline",
        "col-span-2 lg:col-span-4 justify-center",
        white,
        `<p class="font-display text-[40px] leading-none font-semibold tracking-[-0.03em] lg:text-[48px]"><span class="${word}">No app needed.</span></p>`,
      )}
    </section>
    <div data-name="Compare title" class="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 pt-16 pb-7">
      <h2 class="font-display text-[34px] leading-none font-semibold tracking-[-0.03em] lg:text-[48px]">First edition, second edition.</h2>
      <p class="max-w-xs text-[17px] leading-snug font-medium text-muted">Your Hearth 1 keeps working. We take it back for €20 off.</p>
    </div>
    <section data-name="Compare and order" class="grid grid-cols-2 gap-3 lg:grid-cols-12 lg:gap-4">
      ${tile(
        "Compare",
        "col-span-2 lg:col-span-7 lg:row-span-2",
        white,
        `<table class="w-full text-[17px]"><thead><tr class="h-11 text-[15px]"><th class="text-left font-medium text-muted">What</th><th class="pr-4 text-right font-medium text-muted">Hearth 1</th><th class="text-right font-semibold">Hearth 2</th></tr></thead><tbody>${versus("Cells last", "1 year", "2 years")}${versus("Loudest turn", "31 dB", "18 dB")}${versus("Smallest step", "0.5°", "0.1°")}${versus("Time to fit", "25 min", "12 min")}${versus("Open window", "not noticed", "off in 40 s")}${versus("Body", "zinc", "recycled brass")}${versus("Price", "€69", "€79")}</tbody></table>`,
      )}
      ${tile(
        "Order",
        "col-span-2 lg:col-span-5 lg:row-span-2 gap-5",
        white,
        `<h3 class="font-display text-[28px] leading-none font-semibold tracking-[-0.03em]">Order yours</h3><div class="grid grid-cols-2 gap-3"><label class="block text-[15px] font-medium text-muted">Radiators<input class="mt-1.5 block w-full rounded-[14px] bg-paper px-4 py-3 text-[17px] font-medium text-ink tabular-nums" value="3" /></label><label class="block text-[15px] font-medium text-muted">Postcode<input class="mt-1.5 block w-full rounded-[14px] bg-paper px-4 py-3 text-[17px] font-medium text-ink" value="FW4 2HL" /></label></div><fieldset><legend class="text-[15px] font-medium text-muted">Ring</legend><p class="mt-2 flex flex-wrap gap-2 text-[17px] font-medium"><span class="flex items-center gap-2 rounded-full bg-night py-2 pr-4 pl-2 text-night-ink"><i class="block size-6 rounded-full bg-ember-deep"></i>Ember</span><span class="flex items-center gap-2 rounded-full bg-paper py-2 pr-4 pl-2"><i class="block size-6 rounded-full bg-sky-deep"></i>Sky</span><span class="flex items-center gap-2 rounded-full bg-paper py-2 pr-4 pl-2"><i class="block size-6 rounded-full bg-moss-deep"></i>Moss</span></p></fieldset><label class="flex items-center justify-between gap-4 rounded-[14px] bg-paper px-4 py-3 text-[17px] font-medium">Take back my Hearth 1<span class="flex shrink-0 items-center gap-3 whitespace-nowrap text-muted tabular-nums">−€20<i class="flex h-7 w-12 items-center justify-end rounded-full bg-brand p-1"><i class="block size-5 rounded-full bg-brand-ink"></i></i></span></label><div class="mt-auto flex items-end justify-between gap-4 border-t border-line pt-5"><p class="font-display text-[44px] leading-[0.85] font-semibold tracking-[-0.06em] tabular-nums lg:text-[56px]">€199</p><button type="button" class="shrink-0 rounded-full bg-brand px-6 py-3 text-[17px] font-medium whitespace-nowrap text-brand-ink">Order three</button></div>`,
      )}
      ${boxed("col-span-1 lg:col-span-3", sky, "6", "valve adapters in the box", "")}
      ${boxed("col-span-1 lg:col-span-2", white, "1", "key, for everything", "text-muted")}
      ${boxed("col-span-1 lg:col-span-4", white, "30", "days to send it back, used", "text-muted")}
      ${boxed("col-span-1 lg:col-span-3", night, "0", "accounts to make", "text-night-muted")}
    </section>
  </main>
  <footer data-name="Footer" class="mx-auto flex max-w-[1312px] flex-wrap justify-between gap-3 px-4 pb-10 text-[15px] font-medium text-muted lg:px-6"><p>Hearth &amp; Hull, Fernwood. Made to be opened and mended.</p><p>Gas saving against the same homes' winter before; yours will differ.</p></footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
