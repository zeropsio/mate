import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Sofia+Sans+Semi+Condensed:wght@400;600;800;900&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.93 0.004 90);
  --color-surface: oklch(0.995 0 0);
  --color-ink: oklch(0.15 0 0);
  --color-muted: oklch(0.38 0 0);
  --color-line: oklch(0.15 0 0);
  --color-brand: oklch(0.84 0.2 140);
  --color-brand-ink: oklch(0.15 0 0);
  --font-display: "Sofia Sans Semi Condensed", "Arial Narrow", system-ui, sans-serif;
  --font-body: "Sofia Sans Semi Condensed", "Arial Narrow", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.26 0.008 70);
  --color-surface: oklch(0.11 0 0);
  --color-ink: oklch(0.97 0 0);
  --color-muted: oklch(0.78 0.004 80);
  --color-line: oklch(0.97 0 0);
  --color-brand: oklch(0.86 0.2 140);
  --color-brand-ink: oklch(0.15 0 0);
}
`;

const guidance = `Do
- Everything is a facts panel: a box with a 2 px ink border on the label's white (bg-surface), 10 px of padding, square corners, standing on the grey carton (bg-paper).
- A panel's title is one heavy line (weight 900) sized to fill the panel's width: put @container on the panel and size the title in cqw.
- Bars of three thicknesses carry all structure, always in ink: a hairline (1 px) between rows, 4 px between groups, 10 px under the head and above the last group. Never a grey rule, never a gap in place of a bar.
- A row is "name amount … %": the name in weight 800, the amount beside it in 400, the percentage hard right in 900 with tabular figures. Sub-rows are indented 20 px a level and lose the bold.
- One figure per panel is huge (44 to 56 px, weight 900), set on the baseline of its label.
- Small print lives under the last bar: a footnote at 12.5 px, ingredients as one paragraph in capitals with allergens in 900, a barcode, a best-before stamp in a dashed box turned a few degrees.
- Black and white only. The one colour (bg-brand, with text-brand-ink) is kept for a single claim badge a screen, a circle turned a few degrees. Buttons are ink boxes with the label's white text; the best value in a comparison is an inverted chip.
- Working pages: a form is a panel whose rows are fields (2 px ink box, 44 px tall, label above in 800 capitals at 13 px); a choice is a row with a square that fills ink; a table is a panel with a 10 px bar under its head and hairlines between rows, figures right; a dashboard is panels side by side, each with its one huge figure.
Never
- Rounded corners, shadows, gradients, grey borders or a second colour.
- Regular weight for a title, centred text, or icons where a word would do.
- The brand colour on text, links or buttons.`;

const hair = `<div class="h-px bg-ink"></div>`;
const mid = `<div class="h-1 bg-ink"></div>`;
const thick = `<div class="h-2.5 bg-ink"></div>`;

/** One row of a facts panel: level 0 is bold, 1 and 2 are indented sub-rows. */
const row = (name: string, amount: string, percent: string, level: 0 | 1 | 2 = 0) =>
  `<p class="flex items-baseline gap-2 border-t border-ink py-[3px] text-[17px] ${["", "pl-5", "pl-10"][level]}"><span class="${level === 0 ? "font-extrabold" : ""}">${name}</span><span>${amount}</span><span class="ml-auto font-black tabular-nums">${percent}</span></p>`;

/** A barcode drawn from digits: bar and gap widths follow each digit. */
const barcode = (digits: string, height = "h-14") =>
  `<span class="inline-flex ${height} items-stretch" aria-hidden="true">${[...digits]
    .map(
      (digit, index) =>
        `<i class="bg-ink ${["w-px", "w-0.5", "w-[3px]", "w-1"][Number(digit) % 4]} ${["mr-px", "mr-0.5", "mr-[3px]"][(Number(digit) + index) % 3]}"></i>`,
    )
    .join("")}</span>`;

type Cell = readonly [amount: string, percent: string, best?: boolean];

/** One row of the comparison: the same nutrient in three bags, the best one as an inverted chip. */
const compare = (name: string, cells: ReadonlyArray<Cell>, level: 0 | 1 = 0) =>
  `<div class="col-span-4 grid grid-cols-subgrid border-t border-ink text-[17px]"><p class="py-1 ${level === 0 ? "font-extrabold" : "pl-5"}">${name}</p>${cells
    .map(
      ([amount, percent, best]) =>
        `<p class="flex items-baseline justify-between gap-2 border-l border-ink py-1 pl-3"><span>${amount}</span><span class="font-black tabular-nums ${best ? "bg-ink px-1.5 text-surface" : ""}">${percent}</span></p>`,
    )
    .join("")}</div>`;

const choice = (label: string, note: string, chosen = false) =>
  `<p class="flex items-center gap-3 border-t border-ink py-1.5 text-[17px]"><i class="size-4 border-2 border-ink ${chosen ? "bg-ink" : ""}"></i><span class="${chosen ? "font-extrabold" : ""}">${label}</span><span class="ml-auto font-black tabular-nums">${note}</span></p>`;

const sample = `<!doctype html>
<title>Granola</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="mx-auto max-w-[1280px] px-5 pt-5 lg:px-12">
    ${thick}
    <div class="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 py-2">
      <p class="text-[28px] leading-none font-black uppercase">Tall Pantry</p>
      <nav class="flex flex-wrap gap-x-6 text-[15px] font-extrabold uppercase"><a class="underline decoration-4 underline-offset-4">Granola</a><a>Oat drink</a><a>Compare</a><a>Find a shop</a></nav>
      <p class="text-[15px]">Basket <b class="font-black">2 bags</b> · €12.80</p>
    </div>
    ${mid}
  </header>

  <section data-name="Hero" class="mx-auto grid max-w-[1280px] gap-10 px-5 py-8 lg:grid-cols-[minmax(0,29rem)_minmax(0,1fr)] lg:gap-14 lg:px-12">
    <article data-name="Facts panel" class="@container self-start border-2 border-ink bg-surface p-2.5 pb-3">
      <h2 class="text-[17.2cqw] leading-[0.92] font-black tracking-[-0.01em] whitespace-nowrap">Granola Facts</h2>
      ${hair}
      <p class="pt-1 text-[17px]">8 servings per bag</p>
      <p class="flex justify-between pb-1 text-[19px] font-black"><span>Serving size</span><span>50 g (5 tbsp)</span></p>
      ${thick}
      <p class="pt-1 text-[13px] font-black">Amount per serving</p>
      <p class="flex items-end justify-between pb-1 leading-none font-black"><span class="text-[34px]">Energy</span><span class="text-[52px] leading-[0.9]">228 <span class="text-[24px]">kcal</span></span></p>
      ${mid}
      <p class="py-0.5 text-right text-[13px] font-black">% of your day*</p>
      ${row("Fat", "9.1 g", "13%")}
      ${row("Saturates", "1.2 g", "6%", 1)}
      ${row("Carbohydrate", "26 g", "10%")}
      ${row("Sugars", "5.4 g", "6%", 1)}
      ${row("Includes 0 g added sugars", "", "0%", 2)}
      ${row("Fibre", "5.2 g", "21%")}
      ${row("Protein", "6.8 g", "14%")}
      ${row("Salt", "0.08 g", "1%")}
      ${thick}
      <p class="flex items-baseline gap-2 py-[3px] text-[17px]"><span>Iron</span><span>2.1 mg</span><span class="ml-auto tabular-nums">15%</span></p>
      <p class="flex items-baseline gap-2 border-t border-ink py-[3px] text-[17px]"><span>Magnesium</span><span>62 mg</span><span class="ml-auto tabular-nums">17%</span></p>
      <p class="flex items-baseline gap-2 border-t border-ink py-[3px] text-[17px]"><span>Vitamin E</span><span>2.9 mg</span><span class="ml-auto tabular-nums">24%</span></p>
      ${mid}
      <p class="pt-1.5 text-[12.5px] leading-snug">* Of an adult's reference day of 2,000 kcal. Your own day may ask for more or for less.</p>
    </article>

    <div data-name="Pitch" class="relative flex flex-col">
      <p class="text-[14px] font-extrabold tracking-[0.08em] uppercase">Hazel &amp; honey granola · batch 212 · baked in Fernwood</p>
      <h1 class="mt-3 text-[58px] leading-[0.84] font-black tracking-[-0.02em] uppercase sm:text-[96px] lg:text-[136px]">Read the<br />back<br />first.</h1>
      <p data-name="Claim" class="absolute top-[104px] right-0 grid size-28 rotate-[9deg] place-items-center rounded-full border-2 border-ink bg-brand text-center text-brand-ink sm:top-[150px] sm:size-44 lg:top-[190px] lg:right-4 lg:size-52"><span><b class="block text-[44px] leading-[0.8] font-black sm:text-[84px] lg:text-[104px]">5</b><span class="block text-[11px] leading-tight font-black uppercase sm:text-[17px] lg:text-[19px]">ingredients<br />nothing added</span></span></p>
      <p class="mt-6 max-w-[34rem] text-[20px] leading-snug">Every bag we bake carries its whole truth where you can read it: what is in it, how much, and what that does to your day. We print it first and largest, then we bake to it.</p>
      <div class="mt-auto pt-8">
        ${mid}
        <p class="py-2 text-[15px] leading-snug font-semibold uppercase"><b class="font-black">Ingredients:</b> whole rolled oats (61%), hazelnuts (14%), honey (11%), cold-pressed sunflower oil, sea salt. <b class="font-black">Contains: oats (gluten), hazelnuts.</b> May contain traces of sesame.</p>
        ${hair}
        <div class="flex flex-wrap items-end gap-x-7 gap-y-5 pt-4">
          <p class="leading-none">${barcode("59012341234575901234123457590")}<span class="mt-1 block text-[13px] font-semibold tracking-[0.3em] tabular-nums">5 901234 123457</span></p>
          <p class="-rotate-3 border-2 border-dashed border-ink px-3 py-1.5 text-[13px] leading-tight font-extrabold tracking-[0.12em] uppercase">Best before<br /><span class="text-[19px] font-black tabular-nums">14 06 2027</span><br />L212 · 09:41</p>
          <div class="ml-auto flex items-end gap-5">
            <p><span class="block text-[52px] leading-[0.85] font-black tabular-nums">€6.40</span><span class="mt-1.5 block text-[13px]">400 g bag · €1.60 per 100 g</span></p>
            <a class="bg-ink px-6 py-3.5 text-[17px] leading-none font-black whitespace-nowrap text-surface uppercase">Add a bag</a>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section data-name="Compare" class="mx-auto max-w-[1280px] px-5 pb-10 lg:px-12">
    ${thick}
    <div class="flex flex-wrap items-end justify-between gap-x-8 py-2">
      <h2 class="text-[40px] leading-[0.95] font-black uppercase lg:text-[64px]">Three bags, side by side</h2>
      <p class="pb-1 text-[15px] font-extrabold uppercase">Per 50 g serving · best in each row marked</p>
    </div>
    <div class="overflow-x-auto border-2 border-ink bg-surface p-2.5">
      <div class="grid min-w-[40rem] grid-cols-[minmax(9rem,1.1fr)_repeat(3,minmax(8.5rem,1fr))]">
        <div class="col-span-4 grid grid-cols-subgrid pb-2">
          <p class="self-end text-[13px] font-black">Amount per serving</p>
          <p class="border-l border-ink pl-3"><span class="block text-[26px] leading-none font-black">Hazel &amp; Honey</span><span class="text-[14px]">toasted, lightly sweet</span></p>
          <p class="border-l border-ink pl-3"><span class="block text-[26px] leading-none font-black">Plain Toasted</span><span class="text-[14px]">oats, oil and salt</span></p>
          <p class="border-l border-ink pl-3"><span class="block text-[26px] leading-none font-black">Cocoa &amp; Rye</span><span class="text-[14px]">dark, for cold milk</span></p>
        </div>
        <div class="col-span-4 h-2.5 bg-ink"></div>
        ${compare("Energy", [
          ["228 kcal", "11%"],
          ["204 kcal", "10%", true],
          ["236 kcal", "12%"],
        ])}
        ${compare("Fat", [
          ["9.1 g", "13%"],
          ["6.4 g", "9%", true],
          ["9.8 g", "14%"],
        ])}
        ${compare(
          "Saturates",
          [
            ["1.2 g", "6%"],
            ["0.8 g", "4%", true],
            ["2.6 g", "13%"],
          ],
          1,
        )}
        ${compare("Carbohydrate", [
          ["26 g", "10%"],
          ["29 g", "11%"],
          ["25 g", "10%"],
        ])}
        ${compare(
          "Sugars",
          [
            ["5.4 g", "6%"],
            ["0.6 g", "1%", true],
            ["7.9 g", "9%"],
          ],
          1,
        )}
        ${compare("Fibre", [
          ["5.2 g", "21%"],
          ["5.6 g", "22%"],
          ["6.9 g", "28%", true],
        ])}
        ${compare("Protein", [
          ["6.8 g", "14%", true],
          ["6.1 g", "12%"],
          ["6.5 g", "13%"],
        ])}
        ${compare("Salt", [
          ["0.08 g", "1%"],
          ["0.10 g", "2%"],
          ["0.06 g", "1%", true],
        ])}
        <div class="col-span-4 h-1 bg-ink"></div>
        <div class="col-span-4 grid grid-cols-subgrid items-end pt-2">
          <p class="text-[13px] leading-tight font-black">Price a bag<br /><span class="font-normal">400 g, baked this week</span></p>
          <p class="flex items-end justify-between gap-2 border-l border-ink pl-3"><span class="text-[36px] leading-[0.9] font-black tabular-nums">€6.40</span><a class="bg-ink px-3 py-2 text-[14px] leading-none font-black text-surface uppercase">Add</a></p>
          <p class="flex items-end justify-between gap-2 border-l border-ink pl-3"><span class="text-[36px] leading-[0.9] font-black tabular-nums">€5.20</span><a class="bg-ink px-3 py-2 text-[14px] leading-none font-black text-surface uppercase">Add</a></p>
          <p class="flex items-end justify-between gap-2 border-l border-ink pl-3"><span class="text-[36px] leading-[0.9] font-black tabular-nums">€6.90</span><a class="bg-ink px-3 py-2 text-[14px] leading-none font-black text-surface uppercase">Add</a></p>
        </div>
      </div>
    </div>
  </section>

  <section data-name="Subscribe" class="mx-auto grid max-w-[1280px] gap-8 px-5 pb-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:px-12">
    <article data-name="Subscription panel" class="@container border-2 border-ink bg-surface p-2.5 pb-3">
      <h2 class="text-[11.9cqw] leading-[0.92] font-black tracking-[-0.01em] whitespace-nowrap">Subscription Facts</h2>
      ${hair}
      <p class="pt-1 pb-1 text-[17px]">Two bags at your door, baked the Monday before</p>
      ${thick}
      <div class="grid gap-x-8 sm:grid-cols-2">
        <div>
          <p class="pt-1 text-[13px] font-black">How often</p>
          ${choice("Every week", "−15%")}
          ${choice("Every other week", "−12%", true)}
          ${choice("Once a month", "−5%")}
          <p class="border-t border-ink"></p>
        </div>
        <div>
          <p class="pt-1 text-[13px] font-black">Amount per delivery</p>
          <p class="flex items-end justify-between pb-1 leading-none font-black"><span class="text-[26px] whitespace-nowrap">You pay</span><span class="text-[44px] leading-[0.9] tabular-nums sm:text-[52px]">€11.26</span></p>
          ${row("Price a bag", "€5.63", "−12%")}
          ${row("Delivery", "€0.00", "free")}
        </div>
      </div>
      ${mid}
      <form class="grid items-end gap-3 pt-2 sm:grid-cols-[1fr_auto]">
        <label class="block text-[13px] font-extrabold tracking-[0.06em] uppercase">E-mail for the delivery note<span class="mt-1 flex h-11 items-center border-2 border-ink px-3 text-[17px] font-normal tracking-normal normal-case">ana@fernwood.example</span></label>
        <a class="grid h-11 place-items-center bg-ink px-6 text-[17px] leading-none font-black text-surface uppercase">Start with batch 213</a>
      </form>
      <p class="pt-2 text-[12.5px] leading-snug">* Against the shop price of €6.40 a bag. Pause, skip or stop from any delivery note; there is no minimum.</p>
    </article>

    <article data-name="Batch panel" class="@container self-start border-2 border-ink bg-surface p-2.5 pb-3">
      <h2 class="text-[15cqw] leading-[0.92] font-black tracking-[-0.01em] whitespace-nowrap">Batch 212 Facts</h2>
      ${hair}
      <p class="flex justify-between py-1 text-[19px] font-black"><span>Baked</span><span>Monday 14 December</span></p>
      ${thick}
      ${row("Oats", "Holm Farm, 38 km away", "61%").replace("border-t border-ink ", "")}
      ${row("Hazelnuts", "Ben's orchard, Velde", "14%")}
      ${row("Honey", "Mira's hives, Fernwood", "11%")}
      ${row("Oil and salt", "pressed and dried nearby", "14%")}
      ${mid}
      <div class="flex items-end justify-between gap-4 pt-3">
        <p class="leading-none">${barcode("212095901234123457212", "h-10")}<span class="mt-1 block text-[12px] font-semibold tracking-[0.3em] tabular-nums">L212 0941</span></p>
        <p class="text-right text-[13px] leading-tight">Bags baked<br /><span class="text-[36px] leading-[0.9] font-black tabular-nums">640</span></p>
      </div>
    </article>
  </section>

  <footer data-name="Footer" class="mx-auto max-w-[1280px] px-5 pb-8 lg:px-12">
    ${thick}
    <p class="flex flex-wrap justify-between gap-x-8 gap-y-1 pt-2 text-[14px] font-semibold uppercase"><span>Tall Pantry, 3 Mill Yard, Fernwood</span><span>Store cool and dry · fold the bag shut</span><span>Net weight 400 g</span></p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
