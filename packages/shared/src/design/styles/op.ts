import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Urbanist:wght@300;500;900&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(1 0 0);
  --color-surface: oklch(1 0 0);
  --color-ink: oklch(0 0 0);
  --color-muted: oklch(0 0 0);
  --color-line: oklch(0 0 0);
  --color-brand: oklch(0.5 0.29 264);
  --color-brand-ink: oklch(1 0 0);
  --font-display: "Urbanist", "Avenir Next", system-ui, sans-serif;
  --font-body: "Urbanist", "Avenir Next", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0 0 0);
  --color-surface: oklch(0 0 0);
  --color-ink: oklch(1 0 0);
  --color-muted: oklch(1 0 0);
  --color-line: oklch(1 0 0);
  --color-brand: oklch(0.5 0.29 264);
  --color-brand-ink: oklch(1 0 0);
}
`;

const guidance = `Do
- Two values only, paper and ink: pure white and pure black, and their exact negative in the dark theme. Hierarchy comes from weight and size, never from a grey: Urbanist 900 for titles (uppercase, tracking -0.04em, leading 0.84, 96 to 168 px at 1440), 300 for all running text (17 to 20 px), 500 for labels (12 to 13 px, uppercase, tracking 0.14em).
- The picture is always a field of parallel lines that makes flat paper move: upright stripes pushed out as a sphere, squares or rings nested off-centre, one bent line repeated at an even pitch. Compute it (a helper that returns SVG paths), keep stripes and gaps the same width, lines exact, never blurred or faded.
- Let one field fill half the first screen edge to edge, with no frame and no caption on it; smaller fields live inside shapes (a lens, a square plate) with a 4 px ink outline.
- Set everything flush left on a two-column split (text | field); panels are paper with a 2 px ink edge or solid ink with paper type, square corners, no gap wider than 2 px between touching panels.
- Numbers are display type: step numerals and prices in the 900 weight at 56 to 96 px.
- Blue (bg-brand) once per screen, on the single action, as a solid rectangle with brand-ink type.
- Working pages: fields are paper boxes with a 2 px ink edge and a 500 uppercase label above, the focused one inverted to ink; tables are rows between 2 px rules with the first column in 900; a dashboard's charts are bars and lines in solid ink, a selected row inverted; keep one small line field per page as its mark.
Never
- Grey, tints, gradients, shadows, rounded panels, hairlines thinner than 2 px in the interface, or a second colour.
- Photographs, icons with fills of other colours, centred text, or a line field behind running text.`;

const round = (value: number) => String(Math.round(value * 10) / 10);
const path = (points: ReadonlyArray<readonly [number, number]>) =>
  `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}Z`;

/** Where a point of the flat field stands once a sphere of `radius` pushes out of it at 0, 0. */
const pushed = (x: number, y: number, radius: number): readonly [number, number] => {
  const t = Math.hypot(x, y) / radius;
  if (t >= 1) return [x, y];
  const swell = t === 0 ? 0.2 + 0.4 * Math.PI : (0.2 * t + 0.8 * Math.sin((Math.PI / 2) * t)) / t;
  return [x * swell, y * swell];
};

/** One upright line of the field, from the sphere's middle row down to the field's foot. */
const edge = (x: number, half: number, radius: number): Array<readonly [number, number]> => {
  if (x <= 0 || x >= radius) {
    return [
      [x, -0.5],
      [x, half],
    ];
  }
  const reach = Math.sqrt(radius * radius - x * x);
  const points = Array.from({ length: 19 }, (_unused, step) =>
    pushed(x, (reach * step) / 18, radius),
  );
  return [[points[0]![0], -0.5], ...points, [x, half]];
};

/** A quarter of a field of upright stripes, `stripe` wide and as far apart, with the sphere at its corner. */
const quarter = (wide: number, high: number, stripe: number, radius: number) => {
  const stripes: string[] = [];
  for (let left = -0.5 * stripe; left < wide; left += 2 * stripe) {
    const down = edge(Math.max(left, -0.5), high, radius);
    const up = edge(left + stripe, high, radius).toReversed();
    stripes.push(path([...down, ...up]));
  }
  return stripes.join("");
};

const sphere = `<svg viewBox="0 0 720 840" preserveAspectRatio="xMidYMid slice" class="block size-full fill-ink" role="img" aria-label="Upright stripes pushed out as a sphere"><defs><path id="op-quarter" d="${quarter(360, 420, 14, 304)}"/></defs><g transform="translate(360 420)"><use href="#op-quarter"/><use href="#op-quarter" transform="scale(-1 1)"/><use href="#op-quarter" transform="scale(1 -1)"/><use href="#op-quarter" transform="scale(-1 -1)"/></g></svg>`;

/** Squares or rings nested in a box of `size`, each one's middle a step further towards `dx`, `dy`. */
const nest = (shape: "square" | "ring", size: number, count: number, dx: number, dy: number) =>
  Array.from({ length: count }, (_unused, step) => {
    const side = size * (1 - step / count);
    const x = size / 2 + (dx * step) / count;
    const y = size / 2 + (dy * step) / count;
    const fill = step % 2 === 0 ? "fill-ink" : "fill-paper";
    return shape === "ring"
      ? `<circle cx="${round(x)}" cy="${round(y)}" r="${round(side / 2)}" class="${fill}"/>`
      : `<rect x="${round(x - side / 2)}" y="${round(y - side / 2)}" width="${round(side)}" height="${round(side)}" class="${fill}"/>`;
  }).join("");

/** Stripes that run from an even top edge to a foot squeezed towards `towards`: a corridor. */
const corridor = (width: number, height: number, count: number, towards: number, squeeze: number) =>
  Array.from({ length: count / 2 }, (_unused, pair) => {
    const top = (at: number) => (width * at) / count;
    const foot = (at: number) => towards + (top(at) - towards) * squeeze;
    return `<path d="${path([
      [top(2 * pair), 0],
      [top(2 * pair + 1), 0],
      [foot(2 * pair + 1), height],
      [foot(2 * pair), height],
    ])}" class="fill-ink"/>`;
  }).join("");

/** The bridge and the temples; the lenses are drawn over their ends. */
const FRAME =
  '<path d="M130 58Q160 40 190 58M30 48L4 42M290 48L316 42" class="fill-none stroke-ink" stroke-width="4"/>';
const spectacles = (name: string, lens: (side: "left" | "right") => string) =>
  `<svg viewBox="0 0 320 124" class="block w-full" role="img" aria-label="${name}">${FRAME}${lens("left")}${lens("right")}</svg>`;
/** The left edge of a lens `width` wide. */
const at = (side: "left" | "right", width: number) => (side === "left" ? 80 : 240) - width / 2;

const orbit = spectacles(
  "Round spectacles, rings nested off-centre in each lens",
  (side) =>
    `<g transform="translate(${at(side, 112)} 6)">${nest("ring", 112, 12, 26, 16)}<circle cx="56" cy="56" r="56" class="fill-none stroke-ink" stroke-width="4"/></g>`,
);
const stair = spectacles(
  "Square spectacles, squares nested off-centre in each lens",
  (side) =>
    `<g transform="translate(${at(side, 104)} 10)">${nest("square", 104, 12, side === "left" ? 22 : -22, -18)}<rect x="0" y="0" width="104" height="104" class="fill-none stroke-ink" stroke-width="4"/></g>`,
);
const hall = spectacles(
  "Wide spectacles, a corridor of stripes in each lens",
  (side) =>
    `<g transform="translate(${at(side, 112)} 18)"><rect x="0" y="0" width="112" height="84" class="fill-paper"/>${corridor(112, 84, 16, side === "left" ? 78 : 34, 0.28)}<rect x="0" y="0" width="112" height="84" class="fill-none stroke-ink" stroke-width="4"/></g>`,
);

/** One bent line, drawn again every `pitch`: tight waves in the middle, long ones at the sides. */
const current = (() => {
  const points = Array.from({ length: 145 }, (_unused, step) => {
    const along = step / 144;
    const phase =
      2 * Math.PI * 6 * (along - (0.62 / (2 * Math.PI)) * Math.sin(2 * Math.PI * along));
    return `${step * 10} ${round(18 * Math.sin(phase))}`;
  });
  const lines = Array.from(
    { length: 22 },
    (_unused, line) => `<use href="#op-line" y="${line * 10 - 15}"/>`,
  );
  return `<svg viewBox="0 0 1440 180" preserveAspectRatio="xMidYMid slice" class="block h-[120px] w-full fill-none stroke-ink" stroke-width="5" role="img" aria-label="A field of one bent line repeated"><defs><path id="op-line" d="M${points.join("L")}"/></defs>${lines.join("")}</svg>`;
})();

const frame = (
  number: string,
  name: string,
  picture: string,
  words: string,
  facts: ReadonlyArray<readonly [string, string]>,
  price: string,
) =>
  `<article class="-ml-0.5 -mt-0.5 flex flex-col border-2 border-ink p-6 lg:p-8"><p class="text-[13px] font-medium tracking-[0.14em] uppercase">${number}</p><div class="px-2 py-5 lg:px-8">${picture}</div><h3 class="font-display text-[40px] leading-none font-black tracking-[-0.04em] uppercase">${name}</h3><p class="mt-3 text-[17px] leading-[1.45]">${words}</p><dl class="mt-5 grid grid-cols-3 border-y-2 border-ink py-2">${facts
    .map(
      ([label, value]) =>
        `<div><dt class="text-[12px] font-medium tracking-[0.14em] uppercase">${label}</dt><dd class="text-[17px] tabular-nums">${value}</dd></div>`,
    )
    .join(
      "",
    )}</dl><p class="mt-auto flex items-end justify-between pt-5"><span class="font-display text-[48px] leading-[0.84] font-black tracking-[-0.04em] lg:text-[56px]">${price}</span><a class="border-2 border-ink px-4 py-2 text-[13px] font-medium tracking-[0.14em] whitespace-nowrap uppercase">Try it on</a></p></article>`;

const step = (numeral: string, title: string, words: string) =>
  `<li class="grid grid-cols-[64px_1fr] items-start gap-x-4 border-t-2 border-paper py-4 lg:grid-cols-[80px_1fr]"><p class="font-display text-[72px] leading-[0.84] font-black tracking-[-0.04em]">${numeral}</p><div><h3 class="text-[13px] font-medium tracking-[0.14em] uppercase">${title}</h3><p class="mt-2 max-w-[36ch] text-[17px] leading-[1.45]">${words}</p></div></li>`;

const slot = (day: string, hours: string, who: string, left: string, taken = false) =>
  `<tr class="border-b-2 border-ink${taken ? " bg-ink text-paper" : ""}"><th scope="row" class="py-3 pr-4 text-left font-display text-[24px] leading-none font-black tracking-[-0.03em] uppercase${taken ? " pl-3" : ""}">${day}</th><td class="py-3 pr-4 text-[17px] tabular-nums">${hours}</td><td class="hidden py-3 pr-4 text-[17px] sm:table-cell">${who}</td><td class="py-3 text-right text-[13px] font-medium tracking-[0.14em] uppercase${taken ? " pr-3" : ""}">${left}</td></tr>`;

const sample = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[17px] font-light text-ink">
  <header data-name="Header" class="flex items-center justify-between gap-4 border-b-2 border-ink px-5 py-4 lg:px-16">
    <p class="font-display text-[26px] leading-none font-black tracking-[-0.04em] uppercase">Ocule</p>
    <nav class="hidden gap-9 text-[13px] font-medium tracking-[0.14em] uppercase md:flex"><a class="border-b-2 border-ink">Frames</a><a>The fitting</a><a>Lenses</a><a>Workshop</a></nav>
    <p class="text-[13px] font-medium tracking-[0.14em] uppercase">Fernwood · Open till 18</p>
  </header>
  <section data-name="Hero" class="grid border-b-2 border-ink lg:min-h-[841px] lg:grid-cols-2">
    <div class="flex flex-col justify-between gap-10 px-5 py-10 lg:px-16 lg:py-14">
      <p class="text-[13px] font-medium tracking-[0.14em] uppercase">Spectacle makers · three frames · one fitting</p>
      <h1 class="font-display text-[68px] leading-[0.84] font-black tracking-[-0.04em] uppercase sm:text-[120px] lg:text-[168px]">See<br />what<br />moves.</h1>
      <div class="grid gap-6 sm:grid-cols-[1fr_auto] sm:items-end">
        <p class="max-w-[34ch] text-[20px] leading-[1.4]">Three frames, cut from one black acetate in a workshop behind the shop. We measure your eyes by hand and you leave seeing straight lines as straight.</p>
        <a class="bg-brand px-6 py-4 text-center text-[13px] font-medium tracking-[0.14em] text-brand-ink uppercase">Book a fitting</a>
      </div>
    </div>
    <div data-name="Line field" class="aspect-square border-t-2 border-ink lg:aspect-auto lg:border-t-0 lg:border-l-2">${sphere}</div>
  </section>
  <section data-name="Frames" class="px-5 py-12 lg:px-16 lg:py-14">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <h2 class="font-display text-[56px] leading-[0.84] font-black tracking-[-0.04em] uppercase lg:text-[96px]">Three frames</h2>
      <p class="max-w-[38ch] text-[17px] leading-[1.45]">Each comes in black and nothing else. The lens drawings show what the shape does to a face: it opens, it steadies, it widens.</p>
    </div>
    <div class="mt-10 grid pl-0.5 pt-0.5 md:grid-cols-3">
      ${frame(
        "No. 1",
        "Orbit",
        orbit,
        "Round, 46 mm, for narrow faces and people who read in bed.",
        [
          ["Lens", "46 mm"],
          ["Bridge", "22 mm"],
          ["Weight", "19 g"],
        ],
        "€240",
      )}
      ${frame(
        "No. 2",
        "Stair",
        stair,
        "Square and a little too big on purpose. It steadies a soft face.",
        [
          ["Lens", "50 mm"],
          ["Bridge", "20 mm"],
          ["Weight", "24 g"],
        ],
        "€260",
      )}
      ${frame(
        "No. 3",
        "Hall",
        hall,
        "Wide and low, for looking over at whoever just came in.",
        [
          ["Lens", "54 mm"],
          ["Bridge", "18 mm"],
          ["Weight", "22 g"],
        ],
        "€260",
      )}
    </div>
  </section>
  <section data-name="The fitting" class="grid border-t-2 border-ink lg:grid-cols-2">
    <div class="bg-ink px-5 py-12 text-paper lg:px-16 lg:py-14">
      <h2 class="font-display text-[56px] leading-[0.84] font-black tracking-[-0.04em] uppercase lg:text-[72px]">Forty minutes,<br />by hand</h2>
      <ol class="mt-8 border-b-2 border-paper">
        ${step("1", "We measure", "The distance between your pupils, the height of your ears and how you hold a book.")}
        ${step("2", "You look", "At the line field on the wall, through trial lenses, until every stripe stands still.")}
        ${step("3", "We cut", "Your lenses in the workshop while you wait. Nine days for anything stronger than six.")}
      </ol>
    </div>
    <div class="flex flex-col px-5 py-12 lg:px-16 lg:py-14">
      <h2 class="text-[13px] font-medium tracking-[0.14em] uppercase">Fittings this week</h2>
      <table class="mt-4 w-full border-collapse border-t-2 border-ink">
        <tbody>
          ${slot("Tue 12", "10.00 – 13.00", "with Mira", "2 left")}
          ${slot("Wed 13", "10.00 – 18.00", "with Ben", "5 left")}
          ${slot("Thu 14", "14.00 – 18.00", "with Mira", "Yours, 15.20", true)}
          ${slot("Fri 15", "10.00 – 18.00", "with Ana", "1 left")}
          ${slot("Sat 16", "10.00 – 14.00", "with Ben", "Full")}
        </tbody>
      </table>
      <form class="mt-auto grid gap-0.5 pt-10 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label class="block"><span class="text-[12px] font-medium tracking-[0.14em] uppercase">Name</span><input class="mt-1 w-full border-2 border-ink bg-paper px-3 py-3 text-[17px]" value="Juno Hallam" /></label>
        <label class="block"><span class="text-[12px] font-medium tracking-[0.14em] uppercase">Move it to</span><input class="mt-1 w-full border-2 border-ink bg-ink px-3 py-3 text-[17px] text-paper" value="Fri 15, 11.40" /></label>
        <button type="button" class="border-2 border-ink px-6 py-3 text-[13px] leading-[25.5px] font-medium tracking-[0.14em] uppercase">Move it</button>
      </form>
    </div>
  </section>
  <footer data-name="Footer" class="border-t-2 border-ink">
    ${current}
    <div class="flex flex-wrap items-end justify-between gap-6 border-t-2 border-ink px-5 py-8 lg:px-16">
      <p class="font-display text-[40px] leading-[0.84] font-black tracking-[-0.04em] uppercase">Ocule</p>
      <p class="text-[17px] leading-[1.45]">14 Lantern Row, Fernwood<br />Tuesday to Saturday, 10 till 18</p>
      <p class="text-[13px] font-medium tracking-[0.14em] uppercase">Repairs while you wait</p>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
