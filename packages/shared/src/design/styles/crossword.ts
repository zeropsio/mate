import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Architects+Daughter&family=PT+Sans+Narrow:wght@400;700&family=PT+Serif:ital,wght@0,400;0,700;1,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.94 0.012 90);
  --color-surface: oklch(0.972 0.008 90);
  --color-ink: oklch(0.17 0.005 80);
  --color-muted: oklch(0.43 0.01 80);
  --color-line: oklch(0.72 0.01 85);
  --color-brand: oklch(0.17 0.005 80);
  --color-brand-ink: oklch(0.972 0.008 90);
  --color-cell: oklch(0.992 0.004 90);
  --color-cell-ink: oklch(0.17 0.005 80);
  --color-block: oklch(0.17 0.005 80);
  --color-pencil: oklch(0.4 0.015 262);
  --color-mark: oklch(0.925 0.085 98);
  --color-mark-ink: oklch(0.17 0.005 80);
  --color-cursor: oklch(0.85 0.15 92);
  --font-display: "PT Serif", Georgia, serif;
  --font-body: "PT Serif", Georgia, serif;
  --font-label: "PT Sans Narrow", "Arial Narrow", sans-serif;
  --font-hand: "Architects Daughter", "Comic Sans MS", cursive;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.006 80);
  --color-surface: oklch(0.25 0.008 80);
  --color-ink: oklch(0.93 0.012 90);
  --color-muted: oklch(0.73 0.012 88);
  --color-line: oklch(0.42 0.01 85);
  --color-brand: oklch(0.9 0.018 90);
  --color-brand-ink: oklch(0.17 0.005 80);
  --color-cell: oklch(0.87 0.02 90);
  --color-cell-ink: oklch(0.17 0.005 80);
  --color-block: oklch(0.11 0.004 80);
  --color-pencil: oklch(0.34 0.015 262);
  --color-mark: oklch(0.9 0.12 98);
  --color-mark-ink: oklch(0.17 0.005 80);
  --color-cursor: oklch(0.8 0.17 80);
}
`;

const guidance = `Do
- The grid is the picture: square cells with 1 px gaps on the block colour, a 2 px frame, 11 px numbers in the corner, 180-degree symmetry and real crossing words. Cells are bg-cell in both themes (the dark page keeps pale cells), numbers text-cell-ink, blocks bg-block.
- Printed letters are the serif; anything a person wrote is the hand face in text-pencil, capitals, about 60 % of the cell.
- One tint: the word being worked is bg-mark, the cell under the cursor bg-cursor with a 2 px inner outline; the same tint marks the row a person is on in any list. No other colour.
- Everything borrows the square: buttons are rectangles with no radius joined by 1 px gaps, a heading starts with its number in a 32 px black square, progress is a row of small squares filled one by one, a calendar is squares.
- Clues and labels in the narrow sans, 15 px, tight (3 px between rows), the number bold and right-aligned, the letter count in muted brackets; headlines in the bold serif, 22 to 28 px, the masthead 64 px over a double rule.
- Rules are 1 px ink; a section starts with a 2 px rule on top. Newsprint ground, no shadows, no rounded corners.
- Working pages: fields are white cells with a 1 px ink border and the narrow label above; tables are ruled lists with the narrow face and tabular figures; a dashboard's figures stand in framed squares; a page heading stays under 40 px.
Never
- A second accent, rounded or pill shapes, shadows, icons from a set, or a grid whose black squares are scattered without symmetry.`;

/** The day's answers, row by row; # is a block. Every across and down is a word. */
const SOLUTION = [
  "HARBOUR#CLUES",
  "E#I#W#O#R#P#U",
  "RIVAL#BLOSSOM",
  "O#E###U#S#T#M",
  "NORTH#SOS#ACE",
  "S###E#T#W#R#R",
  "#CANAL#SOUTH#",
  "B#C#D#G#R###O",
  "ARC#LEA#DAILY",
  "N#O#I#L###S#S",
  "JOURNAL#ASSET",
  "O#N#E#O#G#U#E",
  "SITES#PIONEER",
];
const letterAt = (row: number, column: number) => SOLUTION[row]?.[column] ?? "#";
const open = (row: number, column: number) => letterAt(row, column) !== "#";
const key = (row: number, column: number) => `${row},${column}`;

const numbers = new Map<string, number>();
const across = new Map<number, Array<string>>();
const down = new Map<number, Array<string>>();
let last = 0;
for (let row = 0; row < SOLUTION.length; row += 1) {
  for (let column = 0; column < SOLUTION.length; column += 1) {
    if (!open(row, column)) continue;
    const startsAcross = !open(row, column - 1) && open(row, column + 1);
    const startsDown = !open(row - 1, column) && open(row + 1, column);
    if (!startsAcross && !startsDown) continue;
    last += 1;
    numbers.set(key(row, column), last);
    if (startsAcross) {
      const cells: Array<string> = [];
      for (let at = column; open(row, at); at += 1) cells.push(key(row, at));
      across.set(last, cells);
    }
    if (startsDown) {
      const cells: Array<string> = [];
      for (let at = row; open(at, column); at += 1) cells.push(key(at, column));
      down.set(last, cells);
    }
  }
}

/** What the solver has pencilled in so far, the word being typed and where the cursor stands. */
const SOLVED_ACROSS = [1, 5, 8, 10, 12, 14];
const SOLVED_DOWN = [1, 2, 3, 4, 5, 7, 11];
const NOW = 9;
const pencilled = new Set<string>([
  ...SOLVED_ACROSS.flatMap((number) => across.get(number) ?? []),
  ...SOLVED_DOWN.flatMap((number) => down.get(number) ?? []),
  key(2, 7),
]);
const typing = across.get(NOW) ?? [];
const cursor = key(2, 9);

const cell = (row: number, column: number) => {
  if (!open(row, column)) return `<i class="bg-block"></i>`;
  const at = key(row, column);
  const number = numbers.get(at);
  const ground =
    at === cursor
      ? "z-10 bg-cursor outline-2 -outline-offset-2 outline-cell-ink"
      : typing.includes(at)
        ? "bg-mark"
        : "bg-cell";
  return `<span class="relative grid place-items-center ${ground}">${number === undefined ? "" : `<b class="absolute top-[2px] left-[3px] hidden font-label text-[11px] leading-none font-normal text-cell-ink sm:block">${number}</b>`}<span class="font-hand text-[15px] leading-none text-pencil sm:pt-1.5 sm:text-[25px]">${pencilled.has(at) ? letterAt(row, column) : ""}</span></span>`;
};
const grid = SOLUTION.map((_, row) =>
  Array.from({ length: SOLUTION.length }, (__, column) => cell(row, column)).join(""),
).join("");

const ACROSS: ReadonlyArray<readonly [number, string]> = [
  [1, "Where the boats come home"],
  [5, "What you are reading now"],
  [8, "One who wants what you want"],
  [9, "A tree's best week of the year"],
  [10, "Where the needle points"],
  [12, "Three letters nobody wants to send"],
  [13, "One, at cards"],
  [14, "A river dug by hand"],
  [16, "Where the swallows go"],
  [20, "Part of a circle"],
  [21, "Meadow, to a poet"],
  [22, "Every morning's paper"],
  [24, "A diary, or a paper"],
  [25, "Something worth having"],
  [26, "Places to build, or to pitch a tent"],
  [27, "First to settle"],
];
const DOWN: ReadonlyArray<readonly [number, string]> = [
  [1, "Grey birds standing in the shallows"],
  [2, "It runs but never walks"],
  [3, "Night bird"],
  [4, "Sturdy, like a good coffee"],
  [5, "This"],
  [6, "A newcomer too sure of himself"],
  [7, "June to August"],
  [11, "The largest type on the page"],
  [15, "A story of what happened"],
  [17, "Five-stringed instruments"],
  [18, "A horse's fastest pace"],
  [19, "It may hold a pearl"],
  [23, "One edition of a paper"],
  [25, "In the past"],
];
const clue = (
  [number, text]: readonly [number, string],
  slots: ReadonlyMap<number, ReadonlyArray<string>>,
  solved: ReadonlyArray<number>,
  now: boolean,
) => {
  const done = solved.includes(number);
  return `<li class="flex items-baseline gap-2 px-1.5 py-[3px] ${now ? "bg-mark text-mark-ink" : ""}"><i class="size-2 shrink-0 border ${now ? "border-mark-ink" : "border-ink"} ${done ? "bg-ink" : ""}"></i><b class="w-4 shrink-0 text-right">${number}</b><span class="${done ? "text-muted" : ""}">${text} <span class="${now ? "" : "text-muted"}">(${slots.get(number)?.length ?? 0})</span></span></li>`;
};
const clues = (
  title: string,
  list: ReadonlyArray<readonly [number, string]>,
  slots: ReadonlyMap<number, ReadonlyArray<string>>,
  solved: ReadonlyArray<number>,
  now: number | null,
) =>
  `<section><h3 class="border-t-2 border-ink pt-1.5 pb-1 font-label text-[13px] font-bold tracking-[0.14em] uppercase">${title}</h3><ol class="font-label text-[15px] leading-[1.25]">${list.map((each) => clue(each, slots, solved, each[0] === now)).join("")}</ol></section>`;

const total = ACROSS.length + DOWN.length;
const solvedCount = SOLVED_ACROSS.length + SOLVED_DOWN.length;
const progress = Array.from(
  { length: total },
  (_, index) =>
    `<i class="aspect-square border border-ink ${index < solvedCount ? "bg-ink" : ""}"></i>`,
).join("");

/** The last five weeks: 1 solved, 0 missed; the last square is today. */
const WEEKS = "11011111111111011111111111111111111";
const calendar = [...WEEKS]
  .map((day, index) =>
    index === WEEKS.length - 1
      ? `<i class="aspect-square border-2 border-ink bg-cursor"></i>`
      : `<i class="aspect-square border border-ink ${day === "1" ? "bg-ink" : ""}"></i>`,
  )
  .join("");

/** Six by six: a printed figure, a pencilled one (lower case p before it) or an empty cell. */
const SIX = [
  "5 . . 1 p4 .",
  ". 1 . . 2 5",
  "4 p6 1 . . .",
  ". . p3 6 1 .",
  "1 4 . . p5 3",
  ". p2 5 . . 1",
];
const six = SIX.map((line, row) =>
  line
    .split(" ")
    .map((mark, column) => {
      const edge = `${column === 2 ? "mr-[2px]" : ""} ${row % 2 === 1 && row < 5 ? "mb-[2px]" : ""}`;
      if (mark === ".") return `<span class="bg-cell ${edge}"></span>`;
      return mark.startsWith("p")
        ? `<span class="grid place-items-center bg-cell pt-1 font-hand text-[24px] leading-none text-pencil ${edge}">${mark.slice(1)}</span>`
        : `<span class="grid place-items-center bg-cell font-display text-[20px] leading-none font-bold text-cell-ink ${edge}">${mark}</span>`;
    })
    .join(""),
).join("");

const head = (number: string, title: string, note: string) =>
  `<div class="flex items-center gap-3"><span class="grid size-8 shrink-0 place-items-center bg-brand font-label text-[17px] font-bold text-brand-ink">${number}</span><h2 class="font-display text-[22px] leading-tight font-bold lg:text-[26px]">${title}</h2><span class="ml-auto hidden font-label text-[14px] text-muted sm:inline">${note}</span></div>`;

/** A solver's week: 1 solved, 0 missed, - not yet. */
const solver = (name: string, week: string, best: string, mean: string, me = false) =>
  `<tr class="border-t border-ink ${me ? "bg-mark text-mark-ink" : ""}"><td class="py-1.5 pr-3 pl-1.5 font-bold">${name}</td><td class="py-1.5 pr-3"><span class="flex gap-[3px]">${[...week].map((day) => `<i class="size-3.5 border ${me ? "border-mark-ink" : "border-ink"} ${day === "1" ? (me ? "bg-mark-ink" : "bg-ink") : day === "0" ? "" : "border-dashed"}"></i>`).join("")}</span></td><td class="py-1.5 pr-3 text-right tabular-nums">${best}</td><td class="py-1.5 pr-1.5 text-right tabular-nums">${mean}</td></tr>`;

const YESTERDAY_ACROSS =
  "1 Lantern · 5 Ferry · 8 Tides · 9 Almanac · 10 Ridge · 12 Oar · 13 Inn · 14 Larch · 16 Embers · 20 Owl · 21 Tea · 22 Quiet · 24 Kestrel · 25 Stove · 26 Dunes · 27 Harvest";
const YESTERDAY_DOWN =
  "1 Ledger · 2 Naiad · 3 Elm · 4 Nettle · 5 Fireplace · 6 Railway · 7 Yellow · 11 Greenwood · 15 Costume · 17 Meadow · 18 Sketch · 19 Sunset · 23 Elder · 25 Sun";

const sample = `<!doctype html>
<title>Today's puzzles</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Masthead" class="px-4 pt-4 lg:px-12">
    <div class="flex items-center justify-between gap-4 pb-2 font-label text-[13px] tracking-[0.14em] text-muted uppercase"><span>Wednesday 23 December 2026</span><span class="hidden sm:inline">Puzzles · No. 4,812 · Set by Mira</span></div>
    <div class="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-t border-ink pt-3 pb-4">
      <p class="flex flex-wrap items-baseline gap-x-5 gap-y-1"><span class="font-display text-[40px] leading-none font-bold tracking-tight lg:text-[60px]">The Daily Square</span><span class="hidden font-body text-[17px] text-muted italic lg:inline">a grid, a pencil and ten quiet minutes</span></p>
      <nav class="flex gap-px border border-ink bg-ink font-label text-[15px] font-bold tracking-[0.08em] uppercase"><a class="bg-brand px-3 py-2 text-brand-ink sm:px-4">Today</a><a class="bg-paper px-3 py-2 sm:px-4">Archive</a><a class="bg-paper px-3 py-2 sm:px-4">Streaks</a><a class="hidden bg-paper px-4 py-2 sm:block">How to solve</a></nav>
    </div>
    <div class="border-t-4 border-double border-ink"></div>
  </header>
  <main class="px-4 pt-6 pb-16 lg:px-12">
    <div data-name="Today" class="grid gap-x-10 gap-y-8 lg:grid-cols-[574px_minmax(0,1fr)_17rem]">
      <section data-name="Crossword" class="min-w-0">
        ${head("1", "The crossword", "13 by 13 · quick")}
        <p class="mt-3 flex items-baseline gap-3 bg-brand px-3 py-2 font-label text-[16px] text-brand-ink"><b class="tracking-[0.1em] uppercase">9 Across</b><span>A tree's best week of the year (7)</span></p>
        <div data-name="Grid" class="mt-px grid aspect-square w-full grid-cols-13 grid-rows-13 gap-px border-2 border-block bg-block">${grid}</div>
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <div class="flex gap-px border border-ink bg-ink font-label text-[15px] font-bold tracking-[0.06em] uppercase"><button class="bg-brand px-4 py-2 text-brand-ink">Check word</button><button class="bg-paper px-4 py-2">Reveal a letter</button><button class="hidden bg-paper px-4 py-2 sm:block">Clear</button></div>
          <label class="ml-auto flex items-center gap-2 font-label text-[15px]"><i class="grid size-5 place-items-center border border-ink bg-cell"><i class="size-2.5 bg-cell-ink"></i></i>Pencil</label>
        </div>
      </section>
      <section data-name="Clues" class="grid min-w-0 content-start gap-x-6 gap-y-6 sm:grid-cols-2 lg:pt-11">
        ${clues("Across", ACROSS, across, SOLVED_ACROSS, NOW)}
        ${clues("Down", DOWN, down, SOLVED_DOWN, null)}
      </section>
      <aside data-name="Your solve" class="grid min-w-0 content-start gap-8 sm:grid-cols-2 lg:grid-cols-1 lg:pt-11">
        <section class="border-t-2 border-ink pt-2">
          <h3 class="font-label text-[13px] font-bold tracking-[0.14em] uppercase">Your solve</h3>
          <p class="mt-1 flex items-baseline gap-3"><span class="font-display text-[44px] leading-none font-bold tabular-nums">12:47</span><span class="font-label text-[15px] text-muted">${solvedCount} of ${total} clues</span></p>
          <div class="mt-3 grid grid-cols-15 gap-[3px]">${progress}</div>
        </section>
        <section class="border-t-2 border-ink pt-2">
          <h3 class="flex items-baseline justify-between font-label text-[13px] font-bold tracking-[0.14em] uppercase"><span>Streak</span><span class="font-normal tracking-normal text-muted normal-case">best 41</span></h3>
          <p class="mt-1 flex items-baseline gap-3"><span class="font-display text-[44px] leading-none font-bold tabular-nums">20</span><span class="font-label text-[15px] text-muted">days in a row</span></p>
          <div class="mt-3 grid max-w-[11rem] grid-cols-7 gap-[3px]">${calendar}</div>
          <p class="mt-2 flex max-w-[11rem] justify-between font-label text-[13px] text-muted"><span>19 Nov</span><span>today</span></p>
        </section>
      </aside>
    </div>
    <div data-name="More" class="mt-12 grid gap-x-10 gap-y-10 border-t-2 border-ink pt-6 lg:grid-cols-[17rem_minmax(0,1.15fr)_minmax(0,1fr)]">
      <section data-name="Six by six" class="min-w-0">
        ${head("2", "Six by six", "")}
        <div class="mt-3 grid aspect-square w-full max-w-[17rem] grid-cols-6 grid-rows-6 gap-px border-2 border-block bg-block">${six}</div>
        <p class="mt-3 font-label text-[15px] leading-snug text-muted">Each row, column and box of six holds 1 to 6 once. Printed figures are given; yours are in pencil.</p>
      </section>
      <section data-name="Yesterday" class="min-w-0">
        ${head("3", "Yesterday's answers", "No. 4,811 · solved by 6,204 readers")}
        <p class="mt-3 font-label text-[15px] leading-relaxed"><b class="mr-2 tracking-[0.14em] uppercase">Across</b>${YESTERDAY_ACROSS}</p>
        <p class="mt-2 font-label text-[15px] leading-relaxed"><b class="mr-2 tracking-[0.14em] uppercase">Down</b>${YESTERDAY_DOWN}</p>
        <div class="mt-5 grid grid-cols-3 gap-px border border-ink bg-ink">
          <p class="bg-paper p-3"><span class="block font-label text-[13px] font-bold tracking-[0.14em] uppercase">Fastest</span><span class="font-display text-[26px] font-bold tabular-nums">3:58</span><span class="block font-label text-[14px] text-muted">Ana, before breakfast</span></p>
          <p class="bg-paper p-3"><span class="block font-label text-[13px] font-bold tracking-[0.14em] uppercase">Your time</span><span class="font-display text-[26px] font-bold tabular-nums">9:12</span><span class="block font-label text-[14px] text-muted">faster than 58 in 100</span></p>
          <p class="bg-paper p-3"><span class="block font-label text-[13px] font-bold tracking-[0.14em] uppercase">Hardest</span><span class="font-display text-[26px] font-bold">11 Down</span><span class="block font-label text-[14px] text-muted">"Robin's address" (9)</span></p>
        </div>
      </section>
      <section data-name="The week" class="min-w-0">
        ${head("4", "The week's table", "your circle")}
        <table class="mt-3 w-full border-b border-ink font-label text-[15px]">
          <thead><tr class="text-left text-[13px] tracking-[0.14em] uppercase"><th class="py-1.5 pr-3 pl-1.5">Solver</th><th class="py-1.5 pr-3">Mon to Sun</th><th class="py-1.5 pr-3 text-right">Best</th><th class="py-1.5 pr-1.5 text-right">Mean</th></tr></thead>
          <tbody>
            ${solver("Ana", "111----", "3:58", "5:21")}
            ${solver("Juno", "111----", "6:40", "7:02")}
            ${solver("You", "11-----", "9:12", "10:30", true)}
            ${solver("Ben", "101----", "8:05", "11:47")}
            ${solver("Mira", "011----", "12:19", "13:03")}
          </tbody>
        </table>
        <p class="mt-4 font-body text-[16px] leading-relaxed italic">Tomorrow's grid is set by Ben and has no three-letter words at all. It goes to press at midnight.</p>
      </section>
    </div>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
