import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Londrina+Solid:wght@400;900&family=Mulish:wght@400;600;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.965 0.02 88);
  --color-surface: oklch(0.992 0.008 88);
  --color-ink: oklch(0.21 0.045 268);
  --color-muted: oklch(0.43 0.035 268);
  --color-line: oklch(0.85 0.03 88);
  --color-brand: oklch(0.43 0.2 266);
  --color-brand-ink: oklch(0.985 0.012 88);
  --color-blue: oklch(0.43 0.2 266);
  --color-blue-ink: oklch(0.985 0.012 88);
  --color-orange: oklch(0.69 0.2 42);
  --color-orange-ink: oklch(0.19 0.045 268);
  --color-yellow: oklch(0.88 0.17 95);
  --color-yellow-ink: oklch(0.19 0.045 268);
  --color-green: oklch(0.46 0.12 155);
  --color-green-ink: oklch(0.985 0.012 88);
  --color-pink: oklch(0.77 0.14 0);
  --color-pink-ink: oklch(0.19 0.045 268);
  --font-display: "Londrina Solid", "Arial Black", sans-serif;
  --font-body: "Mulish", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.19 0.05 268);
  --color-surface: oklch(0.245 0.055 268);
  --color-ink: oklch(0.96 0.02 88);
  --color-muted: oklch(0.77 0.03 268);
  --color-line: oklch(0.36 0.05 268);
  --color-brand: oklch(0.88 0.17 95);
  --color-brand-ink: oklch(0.19 0.05 268);
  --color-blue: oklch(0.64 0.17 258);
  --color-blue-ink: oklch(0.15 0.05 268);
  --color-orange: oklch(0.69 0.2 42);
  --color-orange-ink: oklch(0.15 0.05 268);
  --color-yellow: oklch(0.88 0.17 95);
  --color-yellow-ink: oklch(0.15 0.05 268);
  --color-green: oklch(0.72 0.16 152);
  --color-green-ink: oklch(0.15 0.05 268);
  --color-pink: oklch(0.77 0.14 0);
  --color-pink-ink: oklch(0.15 0.05 268);
}
`;

const guidance = `Do
- Everything is paper cut with scissors and laid down: flat shapes in blue, orange, yellow, green and pink on warm white, edge against edge, overlapping and tilted 2 to 14 degrees. A shape in text-ink colour is the black paper; it turns cream in the dark theme.
- The signature is the cut leaf: a spine with 4 to 6 rounded lobes each side and sharp notches between them, never symmetric, 150 to 520 px long. Two or three of them dance around the title, one on a sheet of a second colour, one cut as a hole (fill-paper) out of a sheet.
- Other shapes from the same scissors: a disc cut in 28 short snips, a star with arms of different lengths, a bird with swept wings, an open hand, a strip with a zigzag edge across a section's foot.
- Sheets are not rectangles: every panel gets clip-path polygon corners 1 to 3 % off square, each panel differently, and a turn of 1 or 2 degrees.
- Titles in Londrina Solid 900, capitals, 120 to 210 px at 1440, leading 0.82, every letter its own inline-block turned 1 to 4 degrees and a few px off the baseline; one word of a title stands as cream letters in a block of ink or colour.
- Body in Mulish 16 to 18 px; labels Mulish 800, 13 px, capitals, tracking 0.08em. Figures and prices in Londrina 900.
- One colour per sheet and its own -ink on it; the action is a blue sheet (yellow at night) with its letters cut large.
- Working pages: a field is a strip of bg-surface with clipped corners and a 3 px ink bar under it, its label above; a table is rows parted by 3 px ink strips with figures in Londrina at the right; a dashboard is sheets of colour, one number each; page headings stay under 72 px.
Never
- Outlines, gradients, shadows, blur or rounded-corner boxes: only one flat colour against another.
- Perfect circles, squares or mirrored shapes; more than five colours of paper on a screen; text laid over a leaf.`;

type Point = readonly [x: number, y: number];

const n = (value: number) => String(Math.round(value * 10) / 10);

/** Scissors are never exact: the same small errors every time the file is read. */
const wobble = (seed: number) => {
  let state = seed * 7919 + 17;
  return (amount: number) => {
    state = (state * 16807) % 2147483647;
    return ((state / 2147483647) * 2 - 1) * amount;
  };
};

/** One rounded lobe from `a` to `b`, standing out to the right of that way, leaning along it. */
const lobe = (a: Point, b: Point, reach: number, lean: number, off: (amount: number) => number) => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const out: Point = [-along[1], along[0]];
  const first = reach * 1.33 + off(reach * 0.14);
  const second = reach * 1.33 + off(reach * 0.14);
  const back = lean - length * 0.22;
  const on = lean + length * 0.22;
  return `C${n(a[0] + out[0] * first + along[0] * back)} ${n(a[1] + out[1] * first + along[1] * back)} ${n(b[0] + out[0] * second + along[0] * on)} ${n(b[1] + out[1] * second + along[1] * on)} ${n(b[0])} ${n(b[1])}`;
};

/** A cut leaf standing on 0,0 and growing up: rounded lobes, sharp notches, a short stem. */
const leaf = (seed: number, lobes: number, length: number, width: number) => {
  const off = wobble(seed);
  const spine = width * 0.08;
  const step = length / lobes;
  const right: Point[] = [];
  const left: Point[] = [];
  for (let index = 0; index <= lobes; index += 1) {
    right.push([spine + off(spine * 0.5), -index * step + off(step * 0.1)]);
    left.push([-spine + off(spine * 0.5), -index * step - step * 0.3 + off(step * 0.1)]);
  }
  const reach = (index: number) => width * (0.5 - (0.2 * index) / lobes) + off(width * 0.05);
  let path = `M${n(off(3))} ${n(length * 0.17)}L${n(right[0]![0])} ${n(right[0]![1])}`;
  for (let index = 0; index < lobes; index += 1) {
    path += lobe(right[index]!, right[index + 1]!, reach(index), step * 0.4, off);
  }
  path += lobe(right[lobes]!, left[lobes]!, step * 0.95, 0, off);
  for (let index = lobes; index > 0; index -= 1) {
    path += lobe(left[index]!, left[index - 1]!, reach(index - 1), -step * 0.4, off);
  }
  return `${path}Z`;
};

/** A sheet of paper from 0,0: four corners and four edges, none quite where a ruler would put it. */
const sheet = (seed: number, width: number, height: number) => {
  const off = wobble(seed);
  const slip = Math.min(width, height) * 0.045;
  const points: Point[] = [
    [0, 0],
    [width * 0.55, 0],
    [width, 0],
    [width, height * 0.45],
    [width, height],
    [width * 0.4, height],
    [0, height],
    [0, height * 0.6],
  ];
  return `M${points.map(([x, y]) => `${n(x + off(slip))} ${n(y + off(slip))}`).join("L")}Z`;
};

/** A disc cut in twenty-eight short snips. */
const disc = (seed: number, radius: number) => {
  const off = wobble(seed);
  const points = Array.from({ length: 28 }, (_, index) => {
    const angle = (index / 28) * Math.PI * 2 + off(0.04);
    const reach = radius + off(radius * 0.028);
    return `${n(Math.cos(angle) * reach)} ${n(Math.sin(angle) * reach)}`;
  });
  return `M${points.join("L")}Z`;
};

/** A star whose five arms are no two the same. */
const star = (seed: number, radius: number) => {
  const off = wobble(seed);
  const points = Array.from({ length: 10 }, (_, index) => {
    const angle = (index / 10) * Math.PI * 2 - Math.PI / 2 + off(0.09);
    const reach = index % 2 === 0 ? radius + off(radius * 0.2) : radius * 0.42 + off(radius * 0.07);
    return `${n(Math.cos(angle) * reach)} ${n(Math.sin(angle) * reach)}`;
  });
  return `M${points.join("L")}Z`;
};

/** A strip from 0,0 whose upper edge was cut in a hurry: teeth of uneven height. */
const teeth = (seed: number, width: number, height: number, count: number) => {
  const off = wobble(seed);
  const pitch = width / count;
  let path = `M0 ${height}L0 ${n(height * 0.55)}`;
  for (let index = 0; index < count; index += 1) {
    path += `L${n((index + 0.5) * pitch + off(pitch * 0.2))} ${n(off(height * 0.12) + height * 0.1)}`;
    path += `L${n((index + 1) * pitch + off(pitch * 0.15))} ${n(height * 0.58 + off(height * 0.1))}`;
  }
  return `${path}L${width} ${height}Z`;
};

/** An open hand standing on its wrist at 0,0. */
const hand = (() => {
  const off = wobble(41);
  const knuckles: Point[] = [
    [44, -84],
    [23, -92],
    [1, -95],
    [-21, -91],
    [-42, -80],
  ];
  const fingers = [58, 78, 86, 72];
  let path = `M24 0L30 -36L${knuckles[0]![0]} ${knuckles[0]![1]}`;
  fingers.forEach((reach, index) => {
    path += lobe(knuckles[index]!, knuckles[index + 1]!, reach, 0, off);
  });
  path += `L-46 -62${lobe([-46, -62], [-40, -30], 54, -26, off)}L-22 2Z`;
  return path;
})();

const BIRD =
  "M0 -44C8 -45 13 -36 10 -28C31 -27 60 -13 79 16C54 3 31 5 15 9L20 64L1 41L-17 60L-13 8C-29 5-50 6-72 12C-57 -13-30 -25-10 -28C-13 -37-8 -44 0 -44Z";

const shape = (tone: string, at: string, path: string) =>
  `<path class="fill-${tone}" transform="${at}" d="${path}"/>`;

/** A word whose letters were cut one by one and glued a little crooked. */
const cut = (word: string, turns: ReadonlyArray<string>) =>
  [...word]
    .map(
      (letter, index) =>
        `<span class="inline-block ${turns[index % turns.length]}">${letter}</span>`,
    )
    .join("");

const LOOSE = [
  "-rotate-3 translate-y-1",
  "rotate-2 -translate-y-1",
  "-rotate-1 translate-y-0.5",
  "rotate-3",
];
const TIGHT = ["rotate-2", "-rotate-2 translate-y-0.5", "rotate-1 -translate-y-0.5", "-rotate-1"];

const stage = [
  shape("blue", "translate(206 668) rotate(-9)", leaf(3, 6, 500, 300)),
  shape("pink", "translate(772 100) rotate(64)", leaf(8, 4, 150, 120)),
  shape("orange", "translate(1054 34) rotate(3)", sheet(5, 330, 318)),
  shape("paper", "translate(1214 318) rotate(13)", leaf(11, 5, 226, 196)),
  shape("yellow", "translate(978 150)", disc(2, 84)),
  shape("ink", "translate(1078 478) rotate(-24) scale(1.45)", BIRD),
  shape("green", "translate(1262 800) rotate(24)", leaf(6, 5, 318, 250)),
  shape("pink", "translate(884 584) rotate(-5)", sheet(9, 172, 146)),
  shape("ink", "translate(972 656) rotate(8)", star(4, 56)),
  shape("yellow", "translate(330 712)", teeth(7, 460, 68, 9)),
  shape("ink", "translate(0 730)", teeth(12, 1440, 50, 31)),
].join("");

const small = [
  shape("orange", "translate(214 10) rotate(3)", sheet(5, 132, 150)),
  shape("paper", "translate(278 142) rotate(12)", leaf(11, 5, 104, 90)),
  shape("blue", "translate(70 178) rotate(-10)", leaf(3, 5, 150, 108)),
  shape("yellow", "translate(176 52)", disc(2, 34)),
  shape("ink", "translate(162 128) rotate(-24) scale(0.55)", BIRD),
  shape("ink", "translate(0 166)", teeth(12, 360, 24, 13)),
].join("");

const night = (
  tone: string,
  corners: string,
  turn: string,
  day: string,
  date: string,
  title: string,
  sets: ReadonlyArray<readonly [time: string, act: string]>,
  picture: string,
) =>
  `<article class="relative ${turn} bg-${tone} px-7 pt-7 pb-9 text-${tone}-ink ${corners}"><svg class="absolute top-4 right-4 h-[124px] w-[124px]" viewBox="-60 -60 120 120" aria-hidden="true">${picture}</svg><p class="text-[13px] font-extrabold tracking-[0.08em] uppercase">${day}</p><p class="font-display text-[112px] leading-[0.85] font-black">${date}</p><h3 class="mt-3 font-display text-[34px] leading-none font-black uppercase">${title}</h3><ul class="mt-5 grid gap-2.5 text-[16px]">${sets.map(([time, act]) => `<li class="grid grid-cols-[3.4rem_1fr] gap-3"><span class="font-display text-[20px] leading-tight font-black tabular-nums">${time}</span><span class="font-semibold">${act}</span></li>`).join("")}</ul></article>`;

const ticket = (name: string, note: string, price: string) =>
  `<li class="grid grid-cols-[1fr_auto] items-end gap-4 py-4"><div><p class="text-[18px] font-extrabold">${name}</p><p class="text-[15px] text-muted">${note}</p></div><p class="font-display text-[40px] leading-none font-black tabular-nums">${price}</p></li><li class="h-[3px] bg-ink" aria-hidden="true"></li>`;

const sample = `<!doctype html>
<title>Jazz weekend</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <header data-name="Header" class="mx-auto flex max-w-[1312px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-5">
    <p class="font-display text-[30px] leading-none font-black uppercase">${cut("Fernwood", TIGHT)} <span class="inline-block -rotate-2 bg-ink px-2 text-paper">Jazz</span></p>
    <nav class="flex flex-wrap items-center gap-x-7 gap-y-2 text-[13px] font-extrabold tracking-[0.08em] uppercase">
      <a class="underline decoration-orange decoration-[3px] underline-offset-[6px]">Three nights</a><a>Players</a><a>Boathouse</a>
      <a class="-rotate-1 bg-brand px-4 py-2 text-brand-ink [clip-path:polygon(2%_6%,100%_0,98%_100%,0_94%)]">Tickets</a>
    </nav>
  </header>

  <section data-name="Hero" class="relative overflow-hidden">
    <svg class="absolute inset-0 hidden h-full w-full lg:block" viewBox="0 0 1440 780" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${stage}</svg>
    <svg class="block w-full lg:hidden" viewBox="0 0 360 190" aria-hidden="true">${small}</svg>
    <div class="relative mx-auto max-w-[660px] px-6 pt-8 pb-12 lg:min-h-[780px] lg:px-0 lg:pt-[128px] lg:pb-0">
      <p class="text-[13px] font-extrabold tracking-[0.08em] uppercase">Three nights at the boathouse · 9, 10, 11 May</p>
      <h1 class="mt-3 font-display text-[92px] leading-[0.82] font-black uppercase sm:text-[150px] lg:text-[200px]">
        <span class="block text-blue">${cut("Blue", LOOSE)}</span>
        <span class="mt-2 inline-block -rotate-2 bg-ink px-4 pb-1 text-paper [clip-path:polygon(1%_4%,99%_0,100%_95%,0_100%)] lg:px-6">${cut("Hour", TIGHT)}</span>
      </h1>
      <p class="mt-7 max-w-[450px] text-[18px] leading-relaxed font-semibold">Eleven bands, one piano that has seen the bottom of the lake, and a dance floor that opens at dusk.</p>
      <div class="mt-7 flex flex-wrap items-center gap-5">
        <a class="-rotate-1 bg-brand px-7 py-3 font-display text-[30px] leading-none font-black text-brand-ink uppercase [clip-path:polygon(0_7%,98%_0,100%_92%,3%_100%)]">Get a weekend pass</a>
        <a class="text-[15px] font-extrabold underline decoration-orange decoration-[3px] underline-offset-[6px]">See who plays</a>
      </div>
    </div>
  </section>

  <section data-name="Three nights" class="mx-auto max-w-[1312px] px-6 py-16 lg:py-20">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <h2 class="font-display text-[56px] leading-[0.85] font-black uppercase lg:text-[72px]">${cut("Three", TIGHT)} <span class="inline-block rotate-1 bg-orange px-3 text-orange-ink [clip-path:polygon(0_5%,98%_0,100%_96%,2%_100%)]">${cut("nights", LOOSE)}</span></h2>
      <p class="max-w-[340px] text-[16px] text-muted">Doors an hour before the first set. Every set is in the boathouse; the late ones spill onto the jetty.</p>
    </div>
    <div class="mt-10 grid gap-6 lg:grid-cols-3">
      ${night(
        "blue",
        "[clip-path:polygon(0_2%,98%_0,100%_97%,2%_100%)]",
        "lg:-rotate-1",
        "Friday",
        "9",
        "Opening night",
        [
          ["20:00", "Mira and the Low Tide Five"],
          ["22:15", "Ben on vibes, with strings"],
          ["00:00", "The jetty set, bring a coat"],
        ],
        `<path class="fill-yellow" d="${disc(21, 50)}"/>`,
      )}
      ${night(
        "yellow",
        "[clip-path:polygon(2%_0,100%_3%,97%_100%,0_98%)]",
        "lg:rotate-1 lg:translate-y-4",
        "Saturday",
        "10",
        "The long one",
        [
          ["19:30", "Juno Trio plays the slow book"],
          ["21:30", "Fernwood Brass, nine horns"],
          ["23:30", "Dance floor till two"],
        ],
        `<path class="fill-ink" d="${star(22, 54)}"/>`,
      )}
      ${night(
        "pink",
        "[clip-path:polygon(1%_3%,100%_0,98%_98%,0_100%)]",
        "lg:-rotate-1",
        "Sunday",
        "11",
        "Matinee and jam",
        [
          ["11:00", "Family matinee, cushions down"],
          ["17:00", "Ana sings the standards"],
          ["20:00", "Closing jam, sit in if you dare"],
        ],
        `<path class="fill-blue" transform="translate(4 52) rotate(18)" d="${leaf(23, 4, 92, 84)}"/>`,
      )}
    </div>
  </section>

  <section data-name="Tickets" class="mx-auto grid max-w-[1312px] gap-12 px-6 pb-20 lg:grid-cols-[1fr_520px] lg:gap-20">
    <div>
      <h2 class="font-display text-[56px] leading-[0.85] font-black uppercase lg:text-[72px]">${cut("Tickets", TIGHT)}</h2>
      <ul class="mt-6">
        <li class="h-[3px] bg-ink" aria-hidden="true"></li>
        ${ticket("Weekend pass", "All three nights and the matinee, your name on a chair", "€58")}
        ${ticket("One night", "Friday, Saturday or Sunday evening", "€24")}
        ${ticket("Matinee only", "Sunday at eleven, under twelves sit on the floor", "€9")}
        ${ticket("Under sixteen", "With a grown-up who has a ticket", "€0")}
      </ul>
      <p class="mt-5 max-w-[460px] text-[15px] text-muted">Two hundred and forty chairs a night. Friday has 31 left, Saturday 12, Sunday 86.</p>
    </div>
    <form data-name="Hold seats" class="relative self-start bg-green px-7 pt-8 pb-9 text-green-ink [clip-path:polygon(0_1%,97%_0,100%_98%,3%_100%)] lg:rotate-1">
      <svg class="absolute top-1 right-6 hidden h-[132px] w-[92px] sm:block" viewBox="-70 -190 140 200" aria-hidden="true"><path class="fill-orange" transform="rotate(8)" d="${hand}"/></svg>
      <h3 class="max-w-[260px] font-display text-[44px] leading-[0.9] font-black uppercase">Hold my seats</h3>
      <label class="mt-7 block text-[13px] font-extrabold tracking-[0.08em] uppercase">Name on the chairs
        <span class="mt-2 block border-b-[3px] border-ink bg-surface px-4 py-3 text-[17px] font-semibold tracking-normal text-ink normal-case [clip-path:polygon(0_0,99%_4%,100%_100%,1%_100%)]">Ana, table by the piano</span>
      </label>
      <fieldset class="mt-6">
        <legend class="text-[13px] font-extrabold tracking-[0.08em] uppercase">Which nights</legend>
        <div class="mt-2 flex flex-wrap gap-3 font-display text-[24px] leading-none font-black uppercase">
          <span class="-rotate-2 bg-yellow px-4 py-2 text-yellow-ink [clip-path:polygon(3%_0,100%_6%,97%_100%,0_92%)]">Fri</span>
          <span class="rotate-1 bg-yellow px-4 py-2 text-yellow-ink [clip-path:polygon(0_5%,97%_0,100%_95%,4%_100%)]">Sat</span>
          <span class="-rotate-1 bg-surface px-4 py-2 text-ink [clip-path:polygon(2%_3%,100%_0,98%_100%,0_96%)]">Sun</span>
        </div>
      </fieldset>
      <div class="mt-7 flex flex-wrap items-end justify-between gap-5">
        <p><span class="block text-[13px] font-extrabold tracking-[0.08em] uppercase">Two chairs, two nights</span><span class="font-display text-[64px] leading-[0.9] font-black tabular-nums">€96</span></p>
        <button type="button" class="-rotate-1 bg-ink px-7 py-3 font-display text-[28px] leading-none font-black text-paper uppercase [clip-path:polygon(0_6%,98%_0,100%_94%,2%_100%)]">Hold them</button>
      </div>
    </form>
  </section>

  <footer data-name="Footer" class="relative">
    <svg class="block h-10 w-full" viewBox="0 0 1440 40" preserveAspectRatio="xMinYMax slice" aria-hidden="true"><path class="fill-ink" d="${teeth(31, 1440, 40, 36)}"/></svg>
    <div class="bg-ink text-paper">
      <div class="mx-auto flex max-w-[1312px] flex-wrap items-center justify-between gap-4 px-6 pt-4 pb-9 text-[15px]">
        <p class="font-display text-[26px] leading-none font-black uppercase">Fernwood Jazz Weekend</p>
        <p>The old boathouse, Lake Road, Fernwood · doors 19:00 · bring a cushion on Sunday</p>
      </div>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
