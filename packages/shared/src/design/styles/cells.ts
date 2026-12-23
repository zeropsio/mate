import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Work+Sans:wght@400;500;600;700&family=Spline+Sans+Mono:wght@400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.995 0.002 265);
  --color-surface: oklch(0.962 0.008 265);
  --color-ink: oklch(0.25 0.03 265);
  --color-muted: oklch(0.5 0.025 265);
  --color-line: oklch(0.885 0.012 265);
  --color-brand: oklch(0.48 0.2 268);
  --color-brand-ink: oklch(0.99 0.004 265);
  --color-select: oklch(0.93 0.045 268);
  --color-select-ink: oklch(0.36 0.19 268);
  --color-peer: oklch(0.55 0.2 355);
  --color-peer-ink: oklch(0.99 0.004 355);
  --color-sow: oklch(0.87 0.13 88);
  --color-grow: oklch(0.8 0.13 152);
  --color-crop: oklch(0.72 0.16 38);
  --color-mark-ink: oklch(0.25 0.03 265);
  --font-display: "Work Sans", system-ui, sans-serif;
  --font-body: "Work Sans", system-ui, sans-serif;
  --font-mono: "Spline Sans Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.195 0.018 268);
  --color-surface: oklch(0.245 0.022 268);
  --color-ink: oklch(0.93 0.01 265);
  --color-muted: oklch(0.72 0.02 265);
  --color-line: oklch(0.33 0.025 268);
  --color-brand: oklch(0.74 0.14 268);
  --color-brand-ink: oklch(0.17 0.03 268);
  --color-select: oklch(0.32 0.09 268);
  --color-select-ink: oklch(0.88 0.08 268);
  --color-peer: oklch(0.76 0.14 355);
  --color-peer-ink: oklch(0.2 0.04 355);
  --color-sow: oklch(0.74 0.13 88);
  --color-grow: oklch(0.66 0.13 152);
  --color-crop: oklch(0.64 0.16 38);
  --color-mark-ink: oklch(0.17 0.03 268);
}
`;

const guidance = `Do
- Everything is a sheet: a row of column letters and a column of row numbers in 11 px on the header tone, every cell 32 px tall with a 1 px line on all four sides, text 13 px Work Sans, numbers right-aligned with tabular figures.
- One cell is selected: a 2 px ultramarine outline with a 7 px square handle at its bottom right; its column letter and row number are tinted; the formula bar above shows its formula in Spline Sans Mono with the range it reads tinted.
- A range read by the formula is tinted in the selection tone with a 1 px ultramarine edge; a colleague's cell is outlined in pink with a name flag.
- Row 1 is the frozen header: semibold, a 2 px line under it. Totals are bold with a 2 px ink rule above the cell.
- Colour lives in cells: a plan is filled month cells (amber, green, terracotta), never a separate chart; a real chart floats over an empty cell range as a bordered card with a soft shadow, the grid visible around it.
- A file band on top (name, folder, people, one Share button) and sheet tabs at the foot, the open tab on the sheet's white with an ultramarine top line.
- Working pages: a form is a sheet with labels in column A and values in column B, the field being typed in is the selected cell; a table is the sheet itself; a dashboard is several floating charts over one grid; headings never exceed 20 px, the grid is the hierarchy.
Never
- Rounded cards, shadows on cells, zebra stripes or centred numbers.
- A page with no grid in view, or more than one cell selected in ultramarine.`;

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const LETTERS = "ABCDEFGHIJKLMNOPQRSTU".split("");

type Span = readonly [from: number, to: number];
interface Crop {
  readonly bed: string;
  readonly crop: string;
  readonly sown: string;
  readonly out: string;
  readonly first: string;
  readonly rows: number;
  readonly seed: number;
  readonly kg: number;
  readonly who: string;
  readonly sow: Span | null;
  readonly grow: Span | null;
  readonly pick: Span | null;
}

const crop = (
  bed: string,
  name: string,
  dates: readonly [string, string, string],
  rows: number,
  seed: number,
  kg: number,
  who: string,
  sow: Span | null,
  grow: Span | null,
  pick: Span | null,
): Crop => ({
  bed,
  crop: name,
  sown: dates[0],
  out: dates[1],
  first: dates[2],
  rows,
  seed,
  kg,
  who,
  sow,
  grow,
  pick,
});

const CROPS: ReadonlyArray<Crop> = [
  crop(
    "Bed 1",
    "Broad beans, Aquadulce",
    ["12 Feb", "20 Mar", "10 Jun"],
    4,
    6.4,
    18,
    "Juno",
    [2, 2],
    [3, 5],
    [6, 7],
  ),
  crop(
    "Bed 1",
    "Leeks, Musselburgh",
    ["5 Mar", "14 May", "1 Oct"],
    3,
    3.2,
    22.5,
    "Juno",
    [3, 4],
    [5, 9],
    [10, 12],
  ),
  crop("Bed 2", "Early potatoes", ["", "28 Mar", "20 Jun"], 5, 14, 60, "Ben", null, [3, 5], [6, 7]),
  crop(
    "Bed 2",
    "Kale, cavolo nero",
    ["10 May", "25 Jun", "15 Sep"],
    2,
    2.9,
    16,
    "Ben",
    [5, 5],
    [6, 8],
    [9, 12],
  ),
  crop("Bed 3", "Onion sets", ["", "18 Mar", "5 Aug"], 6, 7.5, 45, "Ana", null, [3, 7], [8, 8]),
  crop(
    "Bed 3",
    "Carrots, Nantes",
    ["2 Apr", "", "10 Jul"],
    6,
    4.1,
    38,
    "Ana",
    [4, 4],
    [5, 6],
    [7, 9],
  ),
  crop(
    "Bed 4",
    "Tomatoes, cordon",
    ["20 Feb", "22 May", "25 Jul"],
    2,
    9.8,
    52,
    "Mira",
    [2, 4],
    [5, 7],
    [8, 10],
  ),
  crop(
    "Bed 4",
    "Basil",
    ["15 Apr", "28 May", "1 Jul"],
    1,
    2.2,
    3.5,
    "Mira",
    [4, 5],
    [6, 6],
    [7, 9],
  ),
  crop(
    "Bed 5",
    "Courgettes",
    ["25 Apr", "1 Jun", "10 Jul"],
    2,
    3.6,
    44,
    "Ben",
    [4, 5],
    [6, 6],
    [7, 9],
  ),
  crop(
    "Bed 5",
    "Sweetcorn",
    ["1 May", "5 Jun", "25 Aug"],
    4,
    4.4,
    24,
    "Ben",
    [5, 5],
    [6, 7],
    [8, 9],
  ),
  crop(
    "Bed 6",
    "Beetroot, Boltardy",
    ["28 Mar", "", "20 Jun"],
    4,
    2.6,
    30,
    "Ana",
    [3, 3],
    [4, 5],
    [6, 8],
  ),
  crop(
    "Bed 6",
    "Rainbow chard",
    ["10 Apr", "", "5 Jun"],
    2,
    2.4,
    21,
    "Juno",
    [4, 4],
    [5, 5],
    [6, 10],
  ),
  crop(
    "Tunnel",
    "Winter salad mix",
    ["1 Sep", "", "20 Oct"],
    5,
    5.5,
    12,
    "Mira",
    [9, 9],
    [10, 10],
    [11, 12],
  ),
  crop("Tunnel", "Garlic", ["", "20 Oct", "next June"], 4, 8, 14.5, "Juno", null, [10, 12], null),
];

const LAST = CROPS.length + 1;
const TOTAL = LAST + 1;
const sum = (pick: (each: Crop) => number) => CROPS.reduce((all, each) => all + pick(each), 0);
const seedTotal = sum((each) => each.seed);
const kgTotal = sum((each) => each.kg);
const BUDGET = 90;

const CELL = "h-8 border border-line px-2 whitespace-nowrap";
const NUM = `${CELL} text-right tabular-nums`;
const HEAD = "border border-line bg-surface text-center text-[11px] font-medium text-muted";
const HEAD_ON =
  "border border-line bg-select text-center text-[11px] font-semibold text-select-ink";
const RANGE =
  "bg-select text-select-ink shadow-[inset_1px_0_0_var(--color-brand),inset_-1px_0_0_var(--color-brand)]";

const within = (month: number, span: Span | null) =>
  span !== null && month >= span[0] && month <= span[1];
const monthCells = (each: Crop | null) =>
  MONTHS.map((_, index) => {
    const month = index + 1;
    const fill =
      each === null
        ? ""
        : within(month, each.pick)
          ? " bg-crop"
          : within(month, each.grow)
            ? " bg-grow"
            : within(month, each.sow)
              ? " bg-sow"
              : "";
    return `<td class="h-8 border border-line${fill}"></td>`;
  }).join("");

const rowHead = (row: number, on = false) =>
  `<th scope="row" class="${on ? HEAD_ON : HEAD} h-8">${row}</th>`;

const cropRow = (each: Crop, index: number) => {
  const row = index + 2;
  const top =
    row === 2
      ? " shadow-[inset_1px_0_0_var(--color-brand),inset_-1px_0_0_var(--color-brand),inset_0_1px_0_var(--color-brand)]"
      : "";
  const peer =
    each.crop === "Carrots, Nantes"
      ? `<td class="${CELL} relative z-10 outline-2 -outline-offset-1 outline-peer">${each.crop}<span class="absolute -top-[17px] -right-px bg-peer px-1.5 text-[11px] leading-4 font-semibold text-peer-ink">Ana</span></td>`
      : `<td class="${CELL}">${each.crop}</td>`;
  const who =
    each.crop === "Garlic"
      ? `<td class="${CELL} relative">${each.who}<i class="absolute top-0 right-0 border-t-8 border-l-8 border-t-sow border-l-transparent" aria-hidden="true"></i></td>`
      : `<td class="${CELL}">${each.who}</td>`;
  return `<tr>${rowHead(row)}<td class="${CELL} text-muted">${each.bed}</td>${peer}<td class="${NUM}">${each.sown}</td><td class="${NUM}">${each.out}</td><td class="${NUM}">${each.first}</td><td class="${NUM}">${each.rows}</td><td class="${NUM}">${each.seed.toFixed(2)}</td><td class="${NUM} ${RANGE}${top}">${each.kg.toFixed(1)}</td>${who}${monthCells(each)}<td class="h-8 border border-line"></td></tr>`;
};

const blank = (count: number) => `<td class="h-8 border border-line"></td>`.repeat(count);
const emptyRow = (row: number) => `<tr>${rowHead(row)}${blank(LETTERS.length + 1)}</tr>`;

const totalRow = `<tr class="font-semibold">${rowHead(TOTAL, true)}<td class="${CELL}"></td><td class="${CELL}">Total</td>${blank(3)}<td class="${NUM} shadow-[inset_0_2px_0_var(--color-ink)]">${sum((each) => each.rows)}</td><td class="${NUM} shadow-[inset_0_2px_0_var(--color-ink)]">${seedTotal.toFixed(2)}</td><td class="${NUM} relative z-10 outline-2 -outline-offset-1 outline-brand">${kgTotal.toFixed(1)}<i class="absolute -right-1 -bottom-1 size-[7px] border border-paper bg-brand" aria-hidden="true"></i></td>${blank(LETTERS.length - 8 + 1)}</tr>`;

const moneyRow = (row: number, label: string, value: string, strong: boolean) =>
  `<tr${strong ? ' class="font-semibold"' : ""}>${rowHead(row)}<td class="${CELL}"></td><td class="${CELL}${strong ? "" : " text-muted"}">${label}</td>${blank(4)}<td class="${NUM}${strong ? " shadow-[inset_0_2px_0_var(--color-ink)]" : ""}">${value}</td>${blank(LETTERS.length - 7 + 1)}</tr>`;

const PEOPLE = ["Juno", "Ana", "Mira", "Ben"].map((who) => {
  const own = CROPS.filter((each) => each.who === who);
  return {
    who,
    crops: own.length,
    seed: own.reduce((all, each) => all + each.seed, 0),
    kg: own.reduce((all, each) => all + each.kg, 0),
  };
});
const WIDE = "h-8 border border-line px-2 whitespace-nowrap";
const pivotRow = (
  row: number,
  cells: readonly [string, string, string, string],
  look: "head" | "total" | "plain",
) => {
  const rule =
    look === "head"
      ? " shadow-[inset_0_-2px_0_var(--color-ink)]"
      : look === "total"
        ? " shadow-[inset_0_2px_0_var(--color-ink)]"
        : "";
  return `<tr${look === "plain" ? "" : ' class="font-semibold"'}>${rowHead(row)}${blank(9)}<td colspan="3" class="${WIDE}${rule}">${cells[0]}</td>${cells
    .slice(1)
    .map((cell) => `<td colspan="3" class="${WIDE} text-right tabular-nums${rule}">${cell}</td>`)
    .join("")}${blank(1)}</tr>`;
};
const PIVOT_AT = TOTAL + 6;
const pivot = [
  pivotRow(PIVOT_AT, ["Who", "Crops", "Seed, €", "Yield, kg"], "head"),
  ...PEOPLE.map((each, index) =>
    pivotRow(
      PIVOT_AT + 1 + index,
      [each.who, String(each.crops), each.seed.toFixed(2), each.kg.toFixed(1)],
      "plain",
    ),
  ),
  pivotRow(
    PIVOT_AT + 1 + PEOPLE.length,
    ["Total", String(CROPS.length), seedTotal.toFixed(2), kgTotal.toFixed(1)],
    "total",
  ),
];
const tail = Array.from({ length: 14 }, (_, index) => {
  const row = TOTAL + 3 + index;
  return pivot[row - PIVOT_AT] ?? emptyRow(row);
});

const BEDS = ["Bed 1", "Bed 2", "Bed 3", "Bed 4", "Bed 5", "Bed 6", "Tunnel"].map((bed) => ({
  bed,
  kg: CROPS.filter((each) => each.bed === bed).reduce((all, each) => all + each.kg, 0),
}));
const CHART_TOP = 100;
const bars = BEDS.map(
  ({ kg }) =>
    `<div class="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"><span class="text-[11px] font-medium tabular-nums">${kg.toFixed(1)}</span><i class="block w-full max-w-11 bg-brand h-[${Math.round((kg / CHART_TOP) * 100)}%]"></i></div>`,
).join("");
const barNames = BEDS.map(
  ({ bed }) =>
    `<span class="min-w-0 flex-1 truncate text-center text-[11px] text-muted">${bed}</span>`,
).join("");

const tool = (label: string, more = "") =>
  `<span class="grid h-7 min-w-7 place-items-center border border-line bg-paper px-1.5 text-[12px] ${more}">${label}</span>`;
const legend = (fill: string, label: string) =>
  `<span class="flex items-center gap-1.5 whitespace-nowrap"><i class="size-3 ${fill}" aria-hidden="true"></i>${label}</span>`;
const person = (initial: string, fill: string) =>
  `<span class="-ml-1.5 grid size-7 place-items-center rounded-full border-2 border-surface text-[12px] font-semibold ${fill}">${initial}</span>`;
const tab = (label: string) =>
  `<span class="border-r border-line px-4 py-2.5 whitespace-nowrap text-muted">${label}</span>`;

const sample = `<!doctype html>
<title>Planting plan</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[13px] text-ink">
  <header data-name="File" class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2.5">
    <svg class="size-8 shrink-0" viewBox="0 0 32 32" aria-hidden="true"><rect x="3.5" y="3.5" width="25" height="25" class="fill-paper stroke-brand" stroke-width="1.5"/><path d="M3.5 12h25M3.5 20h25M12 3.5v25M20 3.5v25" class="stroke-brand" stroke-width="1.5"/><rect x="12" y="12" width="8" height="8" class="fill-brand"/></svg>
    <div class="min-w-0"><h1 class="truncate font-display text-[17px] leading-tight font-semibold">Planting plan 2027</h1><p class="truncate text-[12px] text-muted">Fernwood Community Garden / Plans · saved 2 minutes ago</p></div>
    <div class="ml-auto flex items-center gap-4"><p class="flex pl-1.5">${person("J", "bg-brand text-brand-ink")}${person("A", "bg-peer text-peer-ink")}${person("M", "bg-grow text-mark-ink")}</p><a class="bg-brand px-4 py-1.5 text-[13px] font-semibold text-brand-ink">Share</a></div>
  </header>
  <div data-name="Toolbar" class="flex items-center gap-x-5 gap-y-2 overflow-x-auto border-b border-line bg-surface px-4 py-1.5">
    <p class="flex shrink-0 items-center gap-1">${tool("Work Sans ▾", "min-w-28 justify-items-start")}${tool("13 ▾")}</p>
    <p class="flex shrink-0 items-center gap-1">${tool("B", "font-bold")}${tool("I", "italic")}${tool("U", "underline")}</p>
    <p class="flex shrink-0 items-center gap-1">${tool("€")}${tool("%")}${tool("0.0")}${tool("Σ", "text-brand font-semibold")}</p>
    <p class="ml-auto flex shrink-0 items-center gap-4 text-[12px] text-muted">${legend("bg-sow", "Sow under cover")}${legend("bg-grow", "In the ground")}${legend("bg-crop", "Harvest")}</p>
  </div>
  <div data-name="Formula bar" class="flex items-stretch border-b border-line font-mono text-[13px]">
    <p class="w-[72px] shrink-0 border-r border-line px-3 py-2 text-center font-medium">H${TOTAL}</p>
    <p class="border-r border-line px-3 py-2 text-muted italic">fx</p>
    <p class="min-w-0 truncate px-3 py-2">=SUM(<span class="bg-select px-0.5 text-select-ink">H2:H${LAST}</span>)</p>
  </div>
  <main data-name="Sheet" class="overflow-x-auto">
    <div class="relative min-w-[1400px]">
      <table class="w-full table-fixed border-collapse">
        <colgroup><col class="w-11" /><col class="w-[104px]" /><col class="w-[196px]" /><col class="w-[92px]" /><col class="w-[92px]" /><col class="w-[92px]" /><col class="w-[60px]" /><col class="w-[92px]" /><col class="w-[92px]" /><col class="w-[104px]" />${`<col class="w-9" />`.repeat(12)}<col /></colgroup>
        <thead>
          <tr><th class="${HEAD} h-7"></th>${LETTERS.map((letter) => `<th scope="col" class="${letter === "H" ? HEAD_ON : HEAD} h-7">${letter}</th>`).join("")}<th scope="col" class="${HEAD} h-7">V</th></tr>
        </thead>
        <tbody>
          <tr class="font-semibold shadow-[inset_0_-2px_0_var(--color-ink)]">${rowHead(1)}<td class="${CELL}">Bed</td><td class="${CELL}">Crop</td><td class="${NUM}">Sown</td><td class="${NUM}">Planted out</td><td class="${NUM}">First pick</td><td class="${NUM}">Rows</td><td class="${NUM}">Seed, €</td><td class="${NUM}">Yield, kg</td><td class="${CELL}">Who</td>${MONTHS.map((month) => `<td class="h-8 border border-line text-center text-[12px]">${month}</td>`).join("")}<td class="h-8 border border-line"></td></tr>
          ${CROPS.map(cropRow).join("\n          ")}
          ${totalRow}
          ${moneyRow(TOTAL + 1, "Seed budget", BUDGET.toFixed(2), false)}
          ${moneyRow(TOTAL + 2, "Left to spend", (BUDGET - seedTotal).toFixed(2), true)}
          ${tail.join("\n          ")}
        </tbody>
      </table>
      <figure data-name="Chart" class="absolute top-[640px] left-[148px] flex h-[352px] w-[576px] flex-col border border-line bg-paper p-5 shadow-[0_10px_28px_-12px_oklch(0.2_0.05_268/0.45)]">
        <figcaption class="flex items-baseline justify-between"><span class="font-display text-[15px] font-semibold">Expected yield by bed</span><span class="font-mono text-[11px] text-muted">kg · H2:H${LAST} by A</span></figcaption>
        <div class="relative mt-4 flex flex-1 items-end gap-3 border-b border-ink bg-[image:linear-gradient(var(--color-line)_1px,transparent_1px)] bg-[size:100%_25%] px-2">${bars}</div>
        <div class="mt-1.5 flex gap-3 px-2">${barNames}</div>
      </figure>
      <aside data-name="Comment" class="absolute top-[512px] left-[892px] w-[264px] border border-line border-t-sow border-t-4 bg-paper p-4 shadow-[0_10px_28px_-12px_oklch(0.2_0.05_268/0.45)]">
        <p class="flex items-center gap-2 text-[12px]"><span class="grid size-5 place-items-center rounded-full bg-peer text-[11px] font-semibold text-peer-ink">A</span><b class="font-semibold">Ana</b><span class="text-muted">I${LAST} · Tuesday</span></p>
        <p class="mt-2 text-[13px] leading-snug">If the tunnel floods again, the garlic goes to bed 3 after the onions. Juno, shout if that breaks your rota.</p>
        <p class="mt-3 flex gap-4 text-[12px] font-semibold text-brand"><a>Reply</a><a>Resolve</a></p>
      </aside>
    </div>
  </main>
  <footer data-name="Sheet tabs" class="flex items-stretch overflow-x-auto border-t border-line bg-surface text-[13px]">
    <span class="grid w-11 shrink-0 place-items-center border-r border-line text-[16px] text-muted">+</span>
    <span class="border-r border-line bg-paper px-4 py-2.5 font-semibold whitespace-nowrap text-brand shadow-[inset_0_2px_0_var(--color-brand)]">Plan</span>${tab("Seed order")}${tab("Rota")}${tab("Harvest log")}
    <p class="ml-auto flex shrink-0 items-center gap-5 px-4 font-mono text-[12px] text-muted"><span>Sum ${kgTotal.toFixed(1)}</span><span>Average ${(kgTotal / CROPS.length).toFixed(1)}</span><span>Count ${CROPS.length}</span></p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
