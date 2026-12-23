import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=DotGothic16&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.1 0 0);
  --color-surface: oklch(0.2 0.07 264);
  --color-ink: oklch(0.98 0 0);
  --color-muted: oklch(0.86 0.13 198);
  --color-line: oklch(0.45 0.28 264);
  --color-brand: oklch(0.95 0.2 108);
  --color-brand-ink: oklch(0.1 0 0);
  --color-red: oklch(0.54 0.22 29);
  --color-red-ink: oklch(0.98 0 0);
  --color-green: oklch(0.84 0.27 142);
  --color-green-ink: oklch(0.1 0 0);
  --color-yellow: oklch(0.95 0.2 108);
  --color-yellow-ink: oklch(0.1 0 0);
  --color-blue: oklch(0.42 0.28 264);
  --color-blue-ink: oklch(0.98 0 0);
  --color-magenta: oklch(0.7 0.3 328);
  --color-magenta-ink: oklch(0.1 0 0);
  --color-cyan: oklch(0.9 0.15 195);
  --color-cyan-ink: oklch(0.1 0 0);
  --color-ink-red: oklch(0.7 0.21 27);
  --color-ink-green: oklch(0.84 0.27 142);
  --color-ink-yellow: oklch(0.95 0.2 108);
  --color-ink-cyan: oklch(0.9 0.15 195);
  --color-ink-magenta: oklch(0.76 0.26 328);
  --font-display: "DotGothic16", ui-monospace, monospace;
  --font-body: "DotGothic16", ui-monospace, monospace;
}
@custom-variant light (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.985 0.004 100);
  --color-surface: oklch(0.94 0.015 250);
  --color-ink: oklch(0.16 0.01 264);
  --color-muted: oklch(0.42 0.08 225);
  --color-line: oklch(0.4 0.24 264);
  --color-brand: oklch(0.4 0.24 264);
  --color-brand-ink: oklch(0.985 0.004 100);
  --color-red: oklch(0.52 0.22 29);
  --color-red-ink: oklch(0.985 0.004 100);
  --color-green: oklch(0.46 0.16 145);
  --color-green-ink: oklch(0.985 0.004 100);
  --color-yellow: oklch(0.9 0.18 100);
  --color-yellow-ink: oklch(0.16 0.01 264);
  --color-blue: oklch(0.4 0.24 264);
  --color-blue-ink: oklch(0.985 0.004 100);
  --color-magenta: oklch(0.5 0.26 328);
  --color-magenta-ink: oklch(0.985 0.004 100);
  --color-cyan: oklch(0.48 0.1 215);
  --color-cyan-ink: oklch(0.985 0.004 100);
  --color-ink-red: oklch(0.5 0.22 29);
  --color-ink-green: oklch(0.42 0.15 145);
  --color-ink-yellow: oklch(0.46 0.11 85);
  --color-ink-cyan: oklch(0.44 0.1 220);
  --color-ink-magenta: oklch(0.48 0.25 328);
}
`;

const guidance = `Do
- One face, DotGothic16, one size, and every page 40 characters wide: the page is a container and its text is 5cqw (32 px at 640 px, two device pixels a dot), line height 1, white-space pre. A character is 0.5em, so widths are in ch and heights in lh, never in px.
- A page starts with its status row (P100, the service's name, date, clock in yellow) and reads in rows of 40: pad with spaces, right-align page numbers in the last three columns.
- Colour says what a row is, eight colours only: white for text, yellow for numbers and what to press, cyan for second lines, green for places and good news, red and magenta rarely. Text takes the ink- colours (text-ink-yellow); bars take the fills with their -ink (bg-blue text-blue-ink).
- Headings are double height: a span scaled 2 on y in a row 2lh tall, alone or on a full-width coloured bar.
- Pictures are block mosaics: an SVG of unit rects on a grid of 2 by 3 blocks per character, crisp edges, w in ch and h in lh; labels sit over them in black character cells.
- Four keys at the foot, red, green, yellow, cyan, each one row high, are the page's only navigation.
- Double-strike the text (a 0.03em text-shadow to the right in currentColor) so the dots read as broadcast, not as hairlines.
- Working pages: a field is a run of inverse cells (bg-ink text-paper), one per character, its label in cyan before it; the one action is a yellow bar; tables are rows of padded columns with the header row in cyan and figures in yellow; a dashboard is pages side by side, each with its own status row.
Never
- Rounded corners, borders, shadows, gradients, icons or a second typeface; a ninth colour or a tint; text that does not start on a character cell.`;

const WIDE = 40;
/** A character cell in em: the face's half em and one dot of letter-spacing. */
const CELL = 0.5625;

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

type Run = readonly [text: string, classes?: string];

/** One row of a page: runs of text, each in its own colour. */
const row = (runs: ReadonlyArray<Run>, classes = "") =>
  `<p class="h-[1lh]${classes === "" ? "" : ` ${classes}`}">${runs
    .map(([text, tone]) =>
      tone === undefined || tone === ""
        ? escape(text)
        : `<span class="${tone}">${escape(text)}</span>`,
    )
    .join("")}</p>`;

/** A row with its page number in the last three columns. */
const numbered = (text: string, page: string, tone = "", classes = "") =>
  row(
    [
      [text.padEnd(WIDE - page.length), tone],
      [page, "text-ink-yellow"],
    ],
    classes,
  );

const blank = `<p class="h-[1lh]"></p>`;

/** A double-height heading on a bar as wide as the page. */
const tall = (text: string, bar: string, page: string) =>
  `<p class="flex h-[2lh] justify-between overflow-hidden ${bar}"><span class="inline-block origin-top scale-y-[2]">${escape(text)}</span><span class="inline-block origin-top scale-y-[2]">${page} </span></p>`;

const status = (page: string) =>
  row([
    [`P${page}  `],
    [`FERNTEXT ${page} `, "text-ink"],
    ["Wed 23 Dec ", "text-muted"],
    ["17:42/07", "text-ink-yellow"],
  ]);

/** Block mosaics: each character of a line is one block, two across and three down per character. */
const mosaic = (lines: ReadonlyArray<string>, fills: Readonly<Record<string, string>>) => {
  const wide = lines[0]?.length ?? 0;
  let rects = "";
  lines.forEach((line, y) => {
    let x = 0;
    while (x < wide) {
      const block = line[x] ?? " ";
      let run = 1;
      while (x + run < wide && line[x + run] === block) run += 1;
      const fill = fills[block];
      if (fill !== undefined) {
        rects += `<rect x="${x}" y="${y}" width="${run}" height="1" class="${fill}"/>`;
      }
      x += run;
    }
  });
  return `<svg class="block h-[${lines.length / 3}lh] w-[${(wide / 2) * CELL}em]" viewBox="0 0 ${wide} ${lines.length}" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
};

const LETTERS: Readonly<Record<string, ReadonlyArray<string>>> = {
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#.#.#", "#..##", "#...#", "#...#"],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
};

/** A word in blocks, each two wide, seven high between an empty block row above and below. */
const wordmark = (word: string) => {
  const rows = Array.from({ length: 7 }, (_, y) =>
    [...`.${[...word].map((letter) => LETTERS[letter]?.[y] ?? ".....").join(".")}.`]
      .map((block) => block + block)
      .join(""),
  );
  const empty = ".".repeat(rows[0]?.length ?? 0);
  return mosaic([empty, ...rows, empty], { "#": "fill-yellow" });
};

/** The valley's coast as blocks, 80 across and 39 down: sea, land and the high ground. */
const coast = Array.from({ length: 39 }, (_, y) =>
  Array.from({ length: 80 }, (_, x) => {
    const inside = (cx: number, cy: number, rx: number, ry: number) =>
      ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
    const shore = 30 + 7 * Math.sin(y / 5.5) + 3 * Math.sin(y / 2.1 + 1);
    const land =
      (x > shore && !inside(40, 23, 11, 5) && !inside(34, 7, 6, 3)) ||
      inside(13, 12, 8, 6) ||
      inside(19, 15, 6, 4) ||
      inside(20, 30, 4, 2.5);
    if (!land) return ".";
    return inside(67, 10, 10, 6) ? "^" : "#";
  }).join(""),
);

const place = (left: number, top: number, name: string, sky: string, tone: string) =>
  `<span class="absolute left-[${left * CELL}em] top-[${top}lh] bg-paper">${escape(name)}</span><span class="absolute left-[${left * CELL}em] top-[${top + 1}lh] bg-paper ${tone}">${escape(sky)}</span>`;

const result = (home: string, homeGoals: string, away: string, awayGoals: string) =>
  row([
    [` ${home.padEnd(17)}`],
    [homeGoals, "text-ink-yellow"],
    [`  ${away.padEnd(16)}`],
    [awayGoals, "text-ink-yellow"],
  ]);

const standing = (place_: string, club: string, figures: string, points: string, tone = "") =>
  row([
    [` ${place_} ${club.padEnd(18)}${figures}  `, tone],
    [points.padStart(3), "text-ink-yellow"],
  ]);

const listing = (time: string, what: string, where: string) =>
  row([[` ${time} `, "text-muted"], [what.padEnd(19)], [where, "text-ink-green"]]);

const page = (name: string, rows: ReadonlyArray<string>, classes = "") =>
  `<section data-name="${name}" class="@container mx-auto w-full max-w-[675px]${classes}"><div class="text-[4.4444cqw] leading-[1.125] tracking-[0.0625em] whitespace-pre [text-shadow:0.03em_0_0_currentColor]">${rows.join("")}</div></section>`;

const key = (label: string, fill: string) =>
  `<a class="block h-[1lh] text-center ${fill}">${label}</a>`;

const sample = `<!doctype html>
<title>Index</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <main class="mx-auto grid max-w-[1412px] grid-cols-1 gap-x-[30px] px-0 py-4 lg:grid-cols-2 lg:px-4 lg:py-6">
    ${page("Index page", [
      status("100"),
      `<div class="flex h-[3lh] bg-blue text-blue-ink">${wordmark("FERN")}<div class="flex-1"><p class="h-[1lh] text-right">since 1986 </p><p class="h-[2lh] overflow-hidden text-right"><span class="inline-block origin-top scale-y-[2]">TEXT <span class="text-yellow">100</span> </span></p></div></div>`,
      blank,
      row([[" NEWS FROM THE VALLEY".padEnd(33)], ["101-119"]], "bg-red text-red-ink"),
      `<p class="h-[2lh] overflow-hidden"><span class="inline-block origin-top scale-y-[2]"> Coast road shut at Saltby</span></p>`,
      numbered(" The storm took forty metres of sea", "", "text-muted"),
      numbered(" wall. Buses go inland until Friday.", "104", "text-muted"),
      blank,
      numbered(" Library stays open late for exams", "105"),
      numbered(" Ana Reyes keeps the allotment cup", "106"),
      numbered(" Ferry timetable changes on Monday", "107"),
      numbered(" Mill bridge closed to lorries", "108"),
      blank,
      row([[" INDEX".padEnd(33)], ["A-Z 199"]], "bg-green text-green-ink"),
      row([
        [" News      "],
        ["101", "text-ink-yellow"],
        ["      Weather   "],
        ["401", "text-ink-yellow"],
      ]),
      row([
        [" Sport     "],
        ["300", "text-ink-yellow"],
        ["      Roads     "],
        ["430", "text-ink-yellow"],
      ]),
      row([
        [" What's on "],
        ["520", "text-ink-yellow"],
        ["      Tides     "],
        ["440", "text-ink-yellow"],
      ]),
      row([
        [" Market    "],
        ["540", "text-ink-yellow"],
        ["      Library   "],
        ["560", "text-ink-yellow"],
      ]),
      row([
        [" Letters   "],
        ["580", "text-ink-yellow"],
        ["      Subtitles "],
        ["888", "text-ink-yellow"],
      ]),
      blank,
      numbered(" Carol service, St Wend's, Thu 19:00", "521", "text-ink-magenta"),
    ])}
    ${page(
      "Weather page",
      [
        status("401"),
        tall(" Weather", "bg-blue text-yellow", "401"),
        row([[" Tonight and Thursday", "text-muted"]]),
        `<div class="relative bg-blue">${mosaic(coast, { "#": "fill-green", "^": "fill-yellow" })}${place(2, 1, " Gull Isle ", " GALE  3C  ", "text-ink-red")}${place(23, 5, " Saltby ", " RAIN 4C", "text-ink-cyan")}${place(29, 1, " High Fell ", " SNOW  -1C ", "text-ink")}${place(27, 9, " Fernwood ", " RAIN  5C ", "text-ink-cyan")}${place(4, 9, " Sea: rough ", " W 8, gusts ", "text-ink-yellow")}</div>`,
        blank,
        row([[" TONIGHT  ", "text-ink-yellow"], ["Gale from the west, heavy"]]),
        row([["          rain on the coast. Low 2C."]]),
        row([[" THURSDAY ", "text-ink-yellow"], ["Clearing by noon, bright"]]),
        row([["          and cold. High 6C. Frost."]]),
        blank,
        row([
          [" Tides "],
          ["440", "text-ink-yellow"],
          ["    Roads "],
          ["430", "text-ink-yellow"],
          ["    Ferries "],
          ["432", "text-ink-yellow"],
        ]),
      ],
      " mt-[30px] lg:mt-0",
    )}
    <nav data-name="Keys" class="@container mx-auto w-full max-w-[675px] lg:col-span-2 lg:max-w-none"><div class="grid grid-cols-4 text-[4.4444cqw] leading-[1.125] tracking-[0.0625em] whitespace-pre [text-shadow:0.03em_0_0_currentColor] lg:text-[30px]">${key("Headlines", "bg-red text-red-ink")}${key("Weather", "bg-green text-green-ink")}${key("Sport", "bg-yellow text-yellow-ink")}${key("What's on", "bg-cyan text-cyan-ink")}</div></nav>
    ${page(
      "Sport page",
      [
        status("302"),
        tall(" Sport", "bg-green text-green-ink", "302"),
        row([
          [" VALLEY LEAGUE", "text-ink-yellow"],
          ["  Saturday's results", "text-muted"],
        ]),
        blank,
        result("Fernwood Rovers", "2", "Saltby Town", "1"),
        result("Kettle Junction", "0", "Gull Isle", "0"),
        result("High Fell", "1", "Mill Bridge", "4"),
        result("Wendlemere", "3", "Lower Wend", "3"),
        blank,
        row([[" TABLE                 P  W  D  L  Pts", "text-muted"]]),
        standing("1", "Fernwood Rovers", "14 10  2  2", "32", "text-ink-green"),
        standing("2", "Mill Bridge", "14  9  3  2", "30"),
        standing("3", "Saltby Town", "14  8  2  4", "26"),
        standing("4", "Wendlemere", "14  6  5  3", "23"),
        standing("5", "Gull Isle", "14  4  4  6", "16"),
        standing("6", "High Fell", "14  1  2 11", "5", "text-ink-red"),
        blank,
        numbered(" Next: Rovers v Mill Bridge, Sat 3pm", "303", "text-ink-cyan"),
      ],
      " mt-[30px]",
    )}
    ${page(
      "What's on page",
      [
        status("520"),
        tall(" What's on", "bg-magenta text-magenta-ink", "520"),
        row([[" This week in the valley", "text-muted"]]),
        blank,
        listing("Wed 19:30", "Film: Salt Road", "Old Drum"),
        listing("Thu 19:00", "Carol service", "St Wend's"),
        listing("Fri 18:00", "Night market", "Quay"),
        listing("Sat 10:00", "Seed swap", "Allotments"),
        listing("Sun 14:00", "Brass band", "Bandstand"),
        blank,
        row([[" GO TO A PAGE"]], "bg-blue text-blue-ink"),
        blank,
        `<form class="flex h-[1lh]"><label class="text-muted"> Page number  </label><span class="bg-ink text-paper">4</span><span> </span><span class="bg-ink text-paper">0</span><span> </span><span class="bg-ink text-paper">1</span><span>   </span><button type="button" class="bg-yellow text-yellow-ink"> GO </button></form>`,
        blank,
        row([[" Three digits. 100 is the index, 199", "text-muted"]]),
        row([[" lists every page from A to Z.", "text-muted"]]),
        blank,
        row([
          [" Hold ", "bg-surface"],
          ["  "],
          [" Reveal ", "bg-surface"],
          ["  "],
          [" Subtitles 888 ", "bg-surface"],
        ]),
      ],
      " mt-[30px]",
    )}
    <footer data-name="Footer" class="@container mx-auto mt-[30px] w-full max-w-[675px] lg:col-span-2 lg:max-w-none"><p class="h-[1lh] text-center text-[4.4444cqw] leading-[1.125] tracking-[0.0625em] whitespace-pre text-muted [text-shadow:0.03em_0_0_currentColor] lg:text-[30px]">Typed at the library desk. Updated 17:40</p></footer>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
