import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500;600&family=Spectral:ital,wght@0,300;0,400;0,500;1,300;1,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.19 0.055 275);
  --color-surface: oklch(0.24 0.062 275);
  --color-card: oklch(0.155 0.05 275);
  --color-ink: oklch(0.93 0.025 90);
  --color-muted: oklch(0.77 0.035 285);
  --color-line: oklch(0.36 0.06 275);
  --color-brand: oklch(0.84 0.095 88);
  --color-brand-ink: oklch(0.19 0.055 275);
  --color-gilt: oklch(0.8 0.1 86);
  --color-figure: oklch(0.88 0.075 90);
  --color-accent: oklch(0.84 0.095 88);
  --color-lit: oklch(0.88 0.075 90);
  --color-shade: oklch(0.155 0.05 275);
  --font-display: "Cinzel", "Times New Roman", serif;
  --font-body: "Spectral", Georgia, serif;
}
@custom-variant light (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.935 0.03 86);
  --color-surface: oklch(0.9 0.036 84);
  --color-card: oklch(0.972 0.018 88);
  --color-ink: oklch(0.25 0.085 275);
  --color-muted: oklch(0.43 0.06 278);
  --color-line: oklch(0.8 0.045 84);
  --color-brand: oklch(0.3 0.1 275);
  --color-brand-ink: oklch(0.955 0.025 88);
  --color-gilt: oklch(0.7 0.115 80);
  --color-figure: oklch(0.3 0.1 275);
  --color-accent: oklch(0.43 0.09 68);
  --color-lit: oklch(0.972 0.018 88);
  --color-shade: oklch(0.3 0.1 275);
}
`;

const guidance = `Do
- Everything that matters is a card: tall (about 3:5), 14 px corners, a gilt line around it, a thinner one inside, and within that an arch. A roman numeral in tracked capitals stands above the arch, the card's name in capitals tracked 0.3em under it.
- Pictures are fine line only, 1 px, symmetrical about the card's middle: a moon, a sun with straight and wavy rays, an eye, a hand, four-pointed stars. Draw with stroke-figure (pale gold at night, indigo by day); frames and ornaments with stroke-gilt, gold in both themes. A fill is the line's own colour at 10 to 15 percent, never a second hue.
- Night is the base: midnight indigo, a few four-pointed stars scattered by hand, one large ring with tick marks behind the cards like an astrolabe. The light theme is parchment with indigo ink.
- Headings in Cinzel 400, 32 to 48 px, tracked 0.04em; labels in Cinzel 13 px tracked 0.28em in the accent; reading text in Spectral 18 px, 1.6 line height, italics for what a card says.
- Lay out by the centre line: a heading centred over a row of three, a small star between two hairlines as the divider.
- The moon's phase is the calendar: days are small drawn moons, today marked by a star.
- Working pages: a form is one page of the journal, its fields on the surface colour with a hairline and an italic prompt above, the action a gold block with dark tracked capitals (indigo with parchment by day), 3 px corners; a table is ruled by hairlines only, numerals as roman capitals in the accent; a dashboard's figure is Cinzel 40 px over a tracked label, with a drawn moon or a ring of ticks as its chart.
Never
- Photographs, gradients as decoration, glows, purple, crystals or stock mystic clip art; a third colour beside indigo and gold.
- Filled, heavy shapes: the drawing stays a line. Cards with square corners or without the arch.`;

const n = (value: number) => Number(value.toFixed(1));

const star = (x: number, y: number, r: number, classes = "fill-figure") => {
  const k = r * 0.22;
  return `<path d="M${n(x)} ${n(y - r)} L${n(x + k)} ${n(y - k)} L${n(x + r)} ${n(y)} L${n(x + k)} ${n(y + k)} L${n(x)} ${n(y + r)} L${n(x - k)} ${n(y + k)} L${n(x - r)} ${n(y)} L${n(x - k)} ${n(y - k)} Z" class="${classes}"/>`;
};

/** The arch every card's picture stands in, with a star in each corner above it. */
const arch = `<path d="M14 292 V104 A86 86 0 0 1 186 104 V292 Z" fill="none" stroke-width="1.2" class="stroke-gilt"/><path d="M21 285 V104 A79 79 0 0 1 179 104 V285 Z" fill="none" stroke-width="0.6" class="stroke-gilt"/>${star(22, 26, 5, "fill-gilt")}${star(178, 26, 5, "fill-gilt")}<circle cx="100" cy="8" r="1.6" class="fill-gilt"/>`;

/** Rays from `from` to `to` around a centre, every other one half as long; `sweep` is the part of the turn they fill. */
const spokes = (
  cx: number,
  cy: number,
  from: number,
  to: number,
  count: number,
  start = 0,
  sweep = Math.PI * 2,
) =>
  Array.from({ length: count }, (_, index) => {
    const angle = start + (index / (sweep === Math.PI * 2 ? count : count - 1)) * sweep;
    const far = index % 2 === 0 ? to : (from + to) / 2;
    return `M${n(cx + from * Math.sin(angle))} ${n(cy - from * Math.cos(angle))} L${n(cx + far * Math.sin(angle))} ${n(cy - far * Math.cos(angle))}`;
  }).join(" ");

const moonCard = `${arch}<path d="${spokes(100, 128, 51, 63, 36)}" fill="none" stroke-width="0.7" class="stroke-figure"/><circle cx="100" cy="128" r="45" fill="none" stroke-width="0.8" class="stroke-figure"/><path d="M100 84 A44 44 0 1 0 100 172 A29 44 0 0 1 100 84 Z" stroke-width="1.1" class="fill-figure/15 stroke-figure"/><path d="M68 124 q5 4 10 0 M66 119 q7 -4 13 -1 M74 142 q4 3 8 1" fill="none" stroke-width="0.9" stroke-linecap="round" class="stroke-figure"/>${star(119, 108, 6)}${star(131, 131, 3.4)}${star(116, 151, 4.2)}<circle cx="128" cy="116" r="0.9" class="fill-figure"/><circle cx="121" cy="140" r="0.9" class="fill-figure"/>${[
  52, 76, 100, 124, 148,
]
  .map(
    (x, index) =>
      `<circle cx="${x}" cy="212" r="7" stroke-width="0.8" class="fill-shade stroke-figure"/>${index === 1 ? `<path d="M${x} 205 A7 7 0 0 0 ${x} 219 A3.5 7 0 0 1 ${x} 205 Z" class="fill-lit"/>` : index === 2 ? `<circle cx="${x}" cy="212" r="6.6" class="fill-lit"/>` : index === 3 ? `<path d="M${x} 205 A7 7 0 0 1 ${x} 219 A3.5 7 0 0 0 ${x} 205 Z" class="fill-lit"/>` : ""}`,
  )
  .join(
    "",
  )}<path d="M40 244 q10 -5 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 M56 256 q11 -5 22 0 t22 0 t22 0 t22 0 M74 268 q13 -5 26 0 t26 0" fill="none" stroke-width="0.8" stroke-linecap="round" class="stroke-figure"/>`;

const handCard = `${arch}<path d="${spokes(100, 62, 10, 26, 9, -1.25, 2.5)}" fill="none" stroke-width="0.7" stroke-linecap="round" class="stroke-figure"/><path d="M100 256 C80 256 62 244 58 224 C50 225 41 217 43 206 C45 196 55 193 62 198 V110 A10 10 0 0 1 82 110 V134 A3 3 0 0 0 88 134 V92 A12 12 0 0 1 112 92 V134 A3 3 0 0 0 118 134 V110 A10 10 0 0 1 138 110 V198 C145 193 155 196 157 206 C159 217 150 225 142 224 C138 244 120 256 100 256 Z" stroke-width="1.1" stroke-linejoin="round" class="fill-figure/10 stroke-figure"/><path d="M66 124 h12 M66 142 h12 M92 110 h16 M92 132 h16 M122 124 h12 M122 142 h12" fill="none" stroke-width="0.7" stroke-linecap="round" class="stroke-figure"/><path d="M74 192 Q100 168 126 192 Q100 216 74 192 Z" stroke-width="1" class="fill-card stroke-figure"/><circle cx="100" cy="192" r="8.5" fill="none" stroke-width="0.9" class="stroke-figure"/><circle cx="100" cy="192" r="3.4" class="fill-figure"/><path d="M100 172 v-6 M88 175 l-3 -5 M112 175 l3 -5 M100 212 v6 M88 209 l-3 5 M112 209 l3 5" fill="none" stroke-width="0.8" stroke-linecap="round" class="stroke-figure"/><path d="M72 232 Q100 246 128 232" fill="none" stroke-width="0.7" class="stroke-figure"/>${star(100, 62, 5)}${star(46, 150, 3.6)}${star(154, 150, 3.6)}${star(36, 250, 3)}${star(164, 250, 3)}<path d="M78 270 h44 M86 277 h28" fill="none" stroke-width="0.8" stroke-linecap="round" class="stroke-figure"/>`;

const sunCard = `${arch}${Array.from({ length: 24 }, (_, index) =>
  index % 2 === 0
    ? `<path d="M-4 -37 L0 -64 L4 -37 Z" transform="translate(100 128) rotate(${index * 15})" stroke-width="0.9" stroke-linejoin="round" class="fill-figure/15 stroke-figure"/>`
    : `<path d="M0 -37 q4.5 -5 0 -10 q-4.5 -5 0 -10" transform="translate(100 128) rotate(${index * 15})" fill="none" stroke-width="0.9" stroke-linecap="round" class="stroke-figure"/>`,
).join(
  "",
)}<circle cx="100" cy="128" r="31" stroke-width="1.1" class="fill-card stroke-figure"/><circle cx="100" cy="128" r="27" fill="none" stroke-width="0.5" class="stroke-figure"/><path d="M85 124 q5.5 4.5 11 0 M104 124 q5.5 4.5 11 0 M84 117 q6 -4 12 -1 M116 117 q-6 -4 -12 -1 M100 123 v9 q0 3 -3.5 3 M92 142 q8 5 16 0" fill="none" stroke-width="1" stroke-linecap="round" class="stroke-figure"/><circle cx="84" cy="134" r="1" class="fill-figure"/><circle cx="116" cy="134" r="1" class="fill-figure"/><path d="M30 240 H170" fill="none" stroke-width="1" class="stroke-figure"/><path d="M66 240 A34 34 0 0 1 134 240 M76 240 A24 24 0 0 1 124 240 M86 240 A14 14 0 0 1 114 240" fill="none" stroke-width="0.8" class="stroke-figure"/><path d="M48 251 h22 M82 251 h36 M130 251 h22 M62 261 h30 M108 261 h30 M84 271 h32" fill="none" stroke-width="0.8" stroke-linecap="round" class="stroke-figure"/>${star(40, 210, 3.4)}${star(160, 210, 3.4)}`;

const card = (numeral: string, name: string, drawing: string, label: string, lean: string) =>
  `<article class="w-full max-w-[300px] rounded-[14px] border border-gilt bg-card p-[7px] shadow-[0_24px_50px_-28px_oklch(0.05_0.05_275/0.7)] ${lean}"><div class="flex flex-col items-center rounded-[9px] border border-gilt/50 px-4 pt-4 pb-5"><p class="font-display text-[15px] tracking-[0.3em] text-accent">${numeral}</p><svg viewBox="0 0 200 300" class="mt-1.5 w-full" role="img" aria-label="${label}">${drawing}</svg><h3 class="mt-3 font-display text-[15px] tracking-[0.3em] uppercase">${name}</h3></div></article>`;

/** A moon as a day shows it: `phase` 0 new, 0.5 full, 1 new again. */
const moon = (phase: number, classes = "size-8") => {
  const waxing = phase <= 0.5;
  const p = waxing ? phase : 1 - phase;
  const rx = n(10 * Math.abs(Math.cos(p * 2 * Math.PI)));
  const lit =
    p < 0.02
      ? ""
      : `<path d="M0 -10 A10 10 0 0 1 0 10 A${rx} 10 0 0 ${p < 0.25 ? 0 : 1} 0 -10 Z" class="fill-lit"${waxing ? "" : ' transform="scale(-1 1)"'}/>`;
  return `<svg viewBox="-12 -12 24 24" class="${classes} shrink-0" aria-hidden="true"><circle r="10" class="fill-shade"/>${lit}<circle r="10" fill="none" stroke-width="0.8" class="stroke-figure"/></svg>`;
};

/** Tonight's moon, large: the full disc in a ring of rays. */
const fullMoon = `<svg viewBox="-20 -20 40 40" class="size-28 shrink-0 lg:size-32" aria-hidden="true"><path d="${spokes(0, 0, 13.5, 18, 36)}" fill="none" stroke-width="0.35" class="stroke-figure"/><circle r="10.5" stroke-width="0.5" class="fill-lit stroke-figure"/><path d="M-4 -4 a3 3 0 1 0 0.1 0 M3 2 a2 2 0 1 0 0.1 0 M2 -6 a1.2 1.2 0 1 0 0.1 0" fill="none" stroke-width="0.3" class="stroke-figure/50"/></svg>`;

/** A few stars put down by a fixed scatter, none where the cards stand. */
const sky = (() => {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const stars: string[] = [];
  while (stars.length < 54) {
    const x = next() * 1440;
    const y = next() * 860;
    const r = 1.6 + next() * 3.4;
    if (x > 230 && x < 1210 && y > 90) continue;
    stars.push(star(x, y, r, r > 3.6 ? "fill-gilt" : "fill-figure/60"));
  }
  return stars.join("");
})();

const flank = (() => {
  const from = 0.9;
  const sweep = Math.PI - 2 * from;
  const at = (r: number, angle: number) =>
    `${n(720 + r * Math.sin(angle))} ${n(570 - r * Math.cos(angle))}`;
  const arc = (r: number) => `M${at(r, from)} A${r} ${r} 0 0 1 ${at(r, from + sweep)}`;
  return `<path d="${spokes(720, 570, 596, 616, 61, from, sweep)}" fill="none" stroke-width="1" class="stroke-gilt/50"/><path d="${arc(592)}" fill="none" stroke-width="1" class="stroke-gilt/50"/><path d="${arc(622)}" fill="none" stroke-width="0.6" class="stroke-gilt/50"/><path d="${arc(560)}" fill="none" stroke-width="0.7" stroke-dasharray="2 9" class="stroke-gilt/50"/>`;
})();
const ring = `${flank}<g transform="translate(1440 0) scale(-1 1)">${flank}</g>`;

const divider = `<div class="flex items-center justify-center gap-4" aria-hidden="true"><i class="h-px w-16 bg-gilt/60 lg:w-28"></i><svg viewBox="-8 -8 16 16" class="size-4">${star(0, 0, 7, "fill-gilt")}</svg><i class="h-px w-16 bg-gilt/60 lg:w-28"></i></div>`;

const reading = (
  place: string,
  name: string,
  says: string,
  text: string,
  keep: string,
  setDown: string,
) =>
  `<div class="mx-auto w-full max-w-[340px] text-center"><p class="font-display text-[13px] tracking-[0.28em] text-accent uppercase">${place}</p><h3 class="mt-2 font-display text-[24px] tracking-[0.04em]">${name}</h3><p class="mt-3 text-[19px] leading-[1.5] italic">${says}</p><p class="mt-3 text-[17px] leading-[1.6] text-muted">${text}</p><dl class="mt-5 border-t border-line text-left text-[16px]"><div class="flex gap-4 border-b border-line py-2.5"><dt class="w-[100px] shrink-0 font-display text-[12px] leading-[26px] whitespace-nowrap tracking-[0.24em] text-accent uppercase">Keep</dt><dd>${keep}</dd></div><div class="flex gap-4 border-b border-line py-2.5"><dt class="w-[100px] shrink-0 font-display text-[12px] leading-[26px] whitespace-nowrap tracking-[0.24em] text-accent uppercase">Set down</dt><dd>${setDown}</dd></div></dl></div>`;

const week: ReadonlyArray<readonly [string, string, number, boolean?]> = [
  ["Mon", "21", 0.4],
  ["Tue", "22", 0.45],
  ["Wed", "23", 0.5, true],
  ["Thu", "24", 0.55],
  ["Fri", "25", 0.6],
  ["Sat", "26", 0.66],
  ["Sun", "27", 0.71],
];

const earlier: ReadonlyArray<readonly [string, string, string]> = [
  ["22 Dec", "VI · XI · III", "I answered the letter I had been carrying since October."],
  ["21 Dec", "XVII · II · IX", "Longest night. Lit the stove and let the phone lie."],
  ["20 Dec", "IV · XIV · I", "Said no to the second job, and slept."],
  ["19 Dec", "XII · VIII · XX", "Walked the sea wall with Ana until the lamps came on."],
];

const sample = `<!doctype html>
<title>Tonight's draw</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <div data-name="Night" class="relative overflow-hidden">
    <svg viewBox="0 0 1440 860" preserveAspectRatio="xMidYMin slice" class="pointer-events-none absolute inset-x-0 top-0 hidden h-[860px] w-full lg:block" aria-hidden="true">${ring}${sky}</svg>
    <header data-name="Header" class="relative mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-6 lg:px-10">
      <p class="font-display text-[19px] tracking-[0.34em] uppercase">Hollow Hour</p>
      <nav class="flex flex-wrap items-center gap-x-8 gap-y-2 font-display text-[13px] tracking-[0.24em] uppercase"><a class="border-b border-gilt pb-1">The draw</a><a class="text-muted">The deck</a><a class="text-muted">Journal</a><a class="flex items-center gap-2 text-muted">${moon(0.5, "size-4")}Full, 23 Dec</a></nav>
    </header>
    <section data-name="Draw" class="relative mx-auto max-w-[1240px] px-5 pt-6 pb-14 lg:px-10 lg:pt-5">
      <p class="text-center font-display text-[13px] tracking-[0.3em] text-accent uppercase">Wednesday · the cold moon</p>
      <h1 class="mx-auto mt-4 max-w-[1000px] text-center font-display text-[32px] leading-[1.15] tracking-[0.04em] lg:text-[46px]">Three cards for the longest week</h1>
      <p class="mx-auto mt-3 max-w-[680px] text-center text-[19px] text-muted italic">Drawn at dusk, read left to right: what leaves, what stays, what comes.</p>
      <div class="mt-9 grid justify-items-center gap-x-10 gap-y-12 lg:mx-auto lg:max-w-[1060px] lg:grid-cols-3">
        <div class="flex w-full flex-col items-center gap-9">${card("II", "The Moon", moonCard, "A crescent moon with a sleeping face in a ring of rays, three stars beside it, five phases and water below", "lg:translate-y-5 lg:-rotate-[2.5deg]")}${reading("I · What is leaving", "The Moon", "“You have been steering by a light that changes.”", "A month of second guesses closes with tonight's full disc. What you could not see by half light you have now seen whole.", "The habit of looking twice", "The late-night arithmetic")}</div>
        <div class="flex w-full flex-col items-center gap-9">${card("IX", "The Open Hand", handCard, "An open hand with an eye in its palm, a star above the fingers", "")}${reading("II · What is here", "The Open Hand", "“Nothing is asked of a hand but that it open.”", "The middle card is the one you are standing in. An eye in the palm: attention given freely, not a grip.", "One unhurried hour a day", "What was never yours to carry")}</div>
        <div class="flex w-full flex-col items-center gap-9">${card("XIV", "The Sun", sunCard, "A sun with a calm face and twenty-four rays, straight and waved in turn, rising over water", "lg:translate-y-5 lg:rotate-[2.5deg]")}${reading("III · What is coming", "The Sun", "“It returns by a minute a day, and that is enough.”", "After the solstice the light comes back too slowly to notice. Plan small, and by the week: the card of plain, patient gain.", "The window seat at eight", "Waiting for a sign")}</div>
      </div>
    </section>
  </div>
  <main>
    <section data-name="Sky" class="border-y border-line bg-surface">
      <div class="mx-auto grid max-w-[1240px] items-center gap-10 px-5 py-12 lg:grid-cols-[0.8fr_1.2fr] lg:px-10">
        <div class="flex items-center gap-6">${fullMoon}<div><p class="font-display text-[13px] tracking-[0.28em] text-accent uppercase">The sky tonight</p><p class="mt-2 font-display text-[30px] leading-tight tracking-[0.04em] lg:text-[36px]">Full moon</p><p class="mt-1 text-[17px] text-muted">Rises 16:42 · sets 08:15 · 99 percent lit</p></div></div>
        <ol class="grid grid-cols-7">
          ${week.map(([day, date, phase, today]) => `<li class="flex flex-col items-center gap-2 border-l border-line py-1 first:border-l-0"><span class="font-display text-[12px] tracking-[0.2em] uppercase ${today ? "text-accent" : "text-muted"}">${day}</span>${moon(phase, "size-7 lg:size-9")}<span class="font-display text-[17px] tabular-nums">${date}</span><svg viewBox="-8 -8 16 16" class="size-3 ${today ? "" : "invisible"}" aria-hidden="true">${star(0, 0, 7, "fill-gilt")}</svg></li>`).join("")}
        </ol>
      </div>
    </section>
    <section data-name="Journal" class="mx-auto grid max-w-[1240px] gap-14 px-5 py-16 lg:grid-cols-[1fr_1fr] lg:gap-20 lg:px-10 lg:py-20">
      <form>
        <p class="font-display text-[13px] tracking-[0.28em] text-accent uppercase">Tonight's page</p>
        <h2 class="mt-3 font-display text-[28px] leading-[1.2] tracking-[0.04em] lg:text-[34px]">Three lines before sleep</h2>
        <p class="mt-4 text-[19px] leading-[1.5] italic">The Open Hand asks: what are you holding that was never yours to carry?</p>
        <label class="mt-6 block"><span class="sr-only">Your three lines</span><span class="block min-h-[150px] rounded-[3px] border border-line bg-surface px-4 py-3.5 text-[18px] leading-[1.7]">Ben's move. I keep packing it in my head as if the boxes were mine.<br />Tomorrow I ask what he needs, and do only that.<span class="ml-0.5 inline-block h-[22px] w-px translate-y-1 bg-accent"></span></span></label>
        <div class="mt-5 flex flex-wrap items-center justify-between gap-4"><label class="flex items-center gap-3 text-[16px] text-muted"><span class="grid size-5 place-items-center rounded-[3px] border border-gilt"><svg viewBox="-8 -8 16 16" class="size-3.5" aria-hidden="true">${star(0, 0, 7, "fill-gilt")}</svg></span>Keep this page to myself</label><button type="button" class="rounded-[3px] bg-brand px-7 py-3 font-display text-[13px] font-semibold tracking-[0.24em] text-brand-ink uppercase">Seal the page</button></div>
      </form>
      <div>
        <p class="font-display text-[13px] tracking-[0.28em] text-accent uppercase">Earlier draws</p>
        <table class="mt-3 w-full border-t border-line text-left text-[17px]">
          <tbody>
            ${earlier.map(([date, cards, line]) => `<tr class="border-b border-line align-top"><td class="w-[84px] py-4 pr-4 whitespace-nowrap text-muted tabular-nums">${date}</td><td class="py-4"><span class="font-display text-[13px] tracking-[0.2em] text-accent">${cards}</span><span class="mt-1 block leading-[1.5] italic">${line}</span></td></tr>`).join("\n            ")}
          </tbody>
        </table>
        <p class="mt-5 text-[16px] text-muted">61 nights drawn since the equinox. <a class="border-b border-gilt pb-0.5 text-ink">Open the journal</a></p>
      </div>
    </section>
  </main>
  <footer data-name="Footer" class="px-5 pb-10 text-center">
    ${divider}
    <p class="mt-5 font-display text-[12px] tracking-[0.28em] text-muted uppercase">Hollow Hour · a deck of twenty-two and a page a night</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
