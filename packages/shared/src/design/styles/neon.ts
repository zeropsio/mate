import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Lexend:wght@300;400;500&family=Neonderthaw&family=Tilt+Neon&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.17 0.022 315);
  --color-surface: oklch(0.2 0.028 300);
  --color-ink: oklch(0.94 0.012 320);
  --color-muted: oklch(0.74 0.03 310);
  --color-line: oklch(0.36 0.035 305);
  --color-brand: oklch(0.72 0.23 355);
  --color-brand-ink: oklch(0.16 0.03 330);
  --color-pink: oklch(0.95 0.055 350);
  --color-pink-glow: oklch(0.68 0.27 355);
  --color-cyan: oklch(0.96 0.05 200);
  --color-cyan-glow: oklch(0.76 0.15 210);
  --color-amber: oklch(0.97 0.07 95);
  --color-amber-glow: oklch(0.79 0.17 70);
  --color-off: oklch(0.62 0.03 305);
  --color-cable: oklch(0.08 0.01 300);
  --color-glass: transparent;
  --color-cast: transparent;
  --color-brick: oklch(0.205 0.03 20);
  --color-mortar: oklch(0.135 0.018 300);
  --color-clip: oklch(0.38 0.015 300);
  --font-display: "Neonderthaw", cursive;
  --font-body: "Lexend", system-ui, sans-serif;
  --font-label: "Tilt Neon", system-ui, sans-serif;
}
@custom-variant light (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.945 0.006 80);
  --color-surface: oklch(0.985 0.004 80);
  --color-ink: oklch(0.25 0.025 300);
  --color-muted: oklch(0.46 0.02 300);
  --color-line: oklch(0.82 0.01 80);
  --color-brand: oklch(0.52 0.21 0);
  --color-brand-ink: oklch(0.985 0.004 80);
  --color-pink: oklch(0.53 0.21 0);
  --color-pink-glow: transparent;
  --color-cyan: oklch(0.47 0.1 225);
  --color-cyan-glow: transparent;
  --color-amber: oklch(0.5 0.115 65);
  --color-amber-glow: transparent;
  --color-off: oklch(0.52 0.015 300);
  --color-cable: oklch(0.32 0.02 300);
  --color-glass: oklch(0.86 0.012 240);
  --color-cast: oklch(0.4 0.03 60 / 0.3);
  --color-brick: oklch(0.965 0.006 80);
  --color-mortar: oklch(0.9 0.008 80);
  --color-clip: oklch(0.7 0.01 300);
}
`;

const guidance = `Do
- A brick wall at night with signs on it: the page's ground is drawn brick (72 by 30 px, darker mortar), never a flat colour or a gradient sky. Light pools on the wall behind a lit sign (a wide radial of the tube's glow at about 20 %).
- Words that matter are bent tubes: the name in Neonderthaw 140 to 230 px, everything else in Tilt Neon capitals tracked 0.12 to 0.3em. A tube's text colour is its pale core (text-pink, text-cyan, text-amber) and its light is four text-shadows of the matching glow colour (2, 8, 22 and 48 px), plus the cast shadow.
- Three tube colours at most, each with a job: pink for the name and the one action, cyan for headings and what is free, amber for what is open or on now. A tube that is off (text-off, no shadow) says closed, taken or past: use it, it is half of the look.
- Drawn signs are outline tubes in SVG, 5 px round-capped strokes with gaps where glass would turn back, a grey clip here and there, a black cable sagging to a box.
- Panels are dark glass: bg-surface at 80 %, 16 px corners, a 1 px cyan edge that glows a little inward and outward. Body text is Lexend 300 to 400 in ink on glass or wall, never glowing.
- The light theme is the same wall by day, painted white: tubes unlit (the coloured core, a pale glass edge, a soft shadow thrown down and right), panels white boards. Nothing glows; it must still read as signs on a wall.
- Working pages: a form field is a glass slot with a 1 px line and Tilt Neon capitals for its label, lit cyan at its edge when focused; a table is rows on glass with tabular figures, the row that is now in amber; a dashboard is a wall of small signs, one figure each, the rest unlit. Page headings stay under 48 px and only one line per screen is script.
Never
- Glowing body text, more than three colours lit, a glow on a light ground, or tubes as filled shapes.
- Rainbow gradients, chrome, or a grid floor: this is glass and brick, not a film poster.`;

type Tube = "pink" | "cyan" | "amber";

const LIT: Readonly<Record<Tube, string>> = {
  pink: "text-pink [text-shadow:0_0_2px_var(--color-pink-glow),0_0_8px_var(--color-pink-glow),0_0_22px_var(--color-pink-glow),0_0_48px_var(--color-pink-glow),3px_5px_3px_var(--color-cast)]",
  cyan: "text-cyan [text-shadow:0_0_2px_var(--color-cyan-glow),0_0_8px_var(--color-cyan-glow),0_0_22px_var(--color-cyan-glow),0_0_48px_var(--color-cyan-glow),3px_5px_3px_var(--color-cast)]",
  amber:
    "text-amber [text-shadow:0_0_2px_var(--color-amber-glow),0_0_8px_var(--color-amber-glow),0_0_22px_var(--color-amber-glow),0_0_48px_var(--color-amber-glow),3px_5px_3px_var(--color-cast)]",
};
/** A small tube: less light, so 13 px capitals stay sharp. */
const SMALL: Readonly<Record<Tube, string>> = {
  pink: "text-pink [text-shadow:0_0_1px_var(--color-pink-glow),0_0_6px_var(--color-pink-glow),0_0_16px_var(--color-pink-glow)]",
  cyan: "text-cyan [text-shadow:0_0_1px_var(--color-cyan-glow),0_0_6px_var(--color-cyan-glow),0_0_16px_var(--color-cyan-glow)]",
  amber:
    "text-amber [text-shadow:0_0_1px_var(--color-amber-glow),0_0_6px_var(--color-amber-glow),0_0_16px_var(--color-amber-glow)]",
};
const GLASS_EDGE = "[paint-order:stroke_fill] [-webkit-text-stroke:3px_var(--color-glass)]";

const FILTER: Readonly<Record<Tube, string>> = {
  pink: "[filter:drop-shadow(0_0_3px_var(--color-pink-glow))_drop-shadow(0_0_12px_var(--color-pink-glow))_drop-shadow(3px_5px_2px_var(--color-cast))]",
  cyan: "[filter:drop-shadow(0_0_3px_var(--color-cyan-glow))_drop-shadow(0_0_12px_var(--color-cyan-glow))_drop-shadow(3px_5px_2px_var(--color-cast))]",
  amber:
    "[filter:drop-shadow(0_0_3px_var(--color-amber-glow))_drop-shadow(0_0_12px_var(--color-amber-glow))_drop-shadow(3px_5px_2px_var(--color-cast))]",
};

/** A bent tube: the glass under, the lit core over, light around both. */
const tube = (colour: Tube, d: string, width = 5) =>
  `<g class="${FILTER[colour]}" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke-width="${width + 4}" class="stroke-glass"/><path d="${d}" stroke-width="${width}" class="stroke-${colour}"/></g>`;

const clip = (x: number, y: number, turn = 0) =>
  `<rect x="${x - 2.5}" y="${y - 6}" width="5" height="12" rx="1.5" transform="rotate(${turn} ${x} ${y})" class="fill-clip"/>`;

const wall = (() => {
  const shades = [0.92, 1, 0.84, 1, 0.9, 0.78, 1, 0.88, 0.96, 0.82, 1, 0.9];
  const bricks: string[] = [];
  for (let row = 0; row < 4; row += 1) {
    for (let column = -1; column < 3; column += 1) {
      const x = column * 72 + (row % 2 === 0 ? 0 : 36);
      const shade = shades[(row * 3 + column + 4) % shades.length];
      bricks.push(
        `<rect x="${x}" y="${row * 30}" width="69" height="27" rx="1" opacity="${shade}" class="fill-brick"/>`,
      );
    }
  }
  return `<svg data-name="Wall" aria-hidden="true" class="pointer-events-none absolute inset-0 -z-10 size-full"><defs><pattern id="neon-brick" width="216" height="120" patternUnits="userSpaceOnUse">${bricks.join("")}</pattern></defs><rect width="100%" height="100%" class="fill-mortar"/><rect width="100%" height="100%" fill="url(#neon-brick)"/></svg>`;
})();

const sign = `<svg viewBox="0 0 360 470" class="mx-auto w-full max-w-[320px] overflow-visible" role="img" aria-label="A sign of bent tubes: a bowling ball rolling at a pin under a star">
  <path d="M346 410c16 8 12 32 0 44h-24" fill="none" stroke-width="2.5" stroke-linecap="round" class="stroke-cable"/>
  <rect x="294" y="443" width="30" height="21" rx="3" class="fill-clip"/>
  ${clip(240, 60)}${clip(196, 318, 90)}${clip(284, 318, 90)}${clip(48, 372, 45)}${clip(92, 98)}${clip(250, 410, 90)}
  <g transform="translate(30 0)">
    ${tube("amber", "M196 78c-12 -22 -6 -52 14 -52s26 30 14 52c-9 18 -5 34 6 56c22 44 34 92 34 136c0 58 -18 98 -30 112M186 382c-12 -14 -30 -54 -30 -112c0 -44 12 -92 34 -136c5 -10 9 -19 9 -28")}
    ${tube("amber", "M194 106h32M190 126h40", 4)}
  </g>
  ${tube("cyan", "M140.4 302.7A58 58 0 1 1 111 284")}
  ${tube("cyan", "M82 318v.1M102 312v.1M98 334v.1", 7)}
  ${tube("pink", "M92 100L103.8 133.8L139.6 134.5L111 156.2L121.4 190.5L92 170L62.6 190.5L73 156.2L44.4 134.5L80.2 133.8L88.5 109", 4)}
  ${tube("pink", "M14 410h152M194 410h152", 4)}
  ${tube("pink", "M8 314h14M0 340h18M8 366h14", 3)}
</svg>`;

const row = (left: string, right: string, state: "plain" | "now" | "off" = "plain") =>
  `<li class="flex items-baseline gap-3 py-2 ${state === "off" ? "text-off" : ""}"><span class="${state === "now" ? `font-label tracking-[0.08em] uppercase ${SMALL.amber}` : ""}">${left}</span><i aria-hidden="true" class="mb-1 flex-1 border-b border-dotted border-line"></i><span class="tabular-nums ${state === "now" ? `font-label tracking-[0.08em] ${SMALL.amber}` : ""}">${right}</span></li>`;

const PANEL =
  "rounded-2xl border border-cyan/50 bg-surface/80 p-7 shadow-[0_0_18px_-4px_var(--color-cyan-glow),inset_0_0_16px_-8px_var(--color-cyan-glow),5px_8px_12px_-4px_var(--color-cast)]";

const heading = (colour: Tube, text: string) =>
  `<h2 class="font-label text-[26px] leading-none tracking-[0.16em] uppercase ${LIT[colour]} ${GLASS_EDGE}">${text}</h2>`;

type Lane = "free" | "taken" | "yours";
const lane = (number: number, state: Lane) => {
  const look =
    state === "free"
      ? `border-cyan shadow-[0_0_10px_-1px_var(--color-cyan-glow),inset_0_0_8px_-2px_var(--color-cyan-glow),2px_4px_3px_var(--color-cast)] ${SMALL.cyan}`
      : state === "yours"
        ? `border-pink shadow-[0_0_12px_var(--color-pink-glow),inset_0_0_10px_-2px_var(--color-pink-glow),2px_4px_3px_var(--color-cast)] ${SMALL.pink}`
        : "border-line text-off";
  return `<li class="grid h-[84px] place-items-center rounded-t-[28px] rounded-b-lg border-2 ${look}"><span class="font-label text-[30px] leading-none">${number}</span><span class="sr-only">${state}</span></li>`;
};

const lanes: ReadonlyArray<Lane> = [
  "taken",
  "taken",
  "free",
  "free",
  "taken",
  "yours",
  "taken",
  "free",
  "taken",
  "taken",
  "free",
  "free",
];

const sample = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="relative isolate bg-paper font-body text-[16px] font-light text-ink">
  ${wall}
  <header data-name="Header" class="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-10 gap-y-4 px-6 py-7 lg:px-10">
    <p class="font-label text-[17px] tracking-[0.2em] uppercase">Lowlight Lanes</p>
    <nav class="hidden gap-8 font-label text-[14px] tracking-[0.16em] text-muted uppercase sm:flex"><a class="${SMALL.cyan}">Tonight</a><a>Lanes</a><a>The bar</a><a>Leagues</a><a>Find us</a></nav>
    <p class="ml-auto rounded-xl border-2 border-amber px-4 py-1.5 font-label text-[15px] tracking-[0.2em] uppercase shadow-[0_0_12px_-1px_var(--color-amber-glow),inset_0_0_10px_-3px_var(--color-amber-glow),2px_4px_3px_var(--color-cast)] ${SMALL.amber}">Open till 2</p>
  </header>

  <section data-name="Sign" class="bg-[image:radial-gradient(ellipse_44%_60%_at_34%_42%,color-mix(in_oklch,var(--color-pink-glow)_24%,transparent),transparent),radial-gradient(ellipse_30%_55%_at_78%_50%,color-mix(in_oklch,var(--color-amber-glow)_14%,transparent),transparent)]">
    <div class="mx-auto grid max-w-[1240px] grid-cols-[minmax(0,1fr)] items-center gap-x-10 gap-y-12 px-6 pt-6 pb-16 lg:grid-cols-[minmax(0,1fr)_320px] lg:px-10 lg:pt-4 lg:pb-20">
      <div>
        <h1 class="font-display text-[68px] leading-[0.95] sm:text-[150px] lg:text-[204px] ${LIT.pink} ${GLASS_EDGE}">Lowlight</h1>
        <p class="mt-5 font-label text-[20px] tracking-[0.3em] uppercase sm:text-[34px] lg:mt-7 lg:pl-3 lg:text-[44px] ${LIT.cyan} ${GLASS_EDGE}">Lanes <span class="text-off [text-shadow:none]">·</span> Bar <span class="text-off [text-shadow:none]">·</span> Jukebox</p>
        <p class="mt-9 max-w-[30rem] text-[18px] leading-relaxed lg:pl-3">Twelve wooden lanes under the railway arches on Tanner's Row, a bar that pours until two and a jukebox that only takes records. Shoes are in the rack by the door.</p>
        <div class="mt-8 flex flex-wrap items-center gap-4 lg:pl-3">
          <a class="rounded-xl bg-brand px-6 py-3 font-label text-[16px] tracking-[0.16em] text-brand-ink uppercase shadow-[0_0_22px_-2px_var(--color-pink-glow),3px_5px_4px_var(--color-cast)]">Book a lane</a>
          <a class="rounded-xl border-2 border-cyan px-6 py-[10px] font-label text-[16px] tracking-[0.16em] uppercase shadow-[0_0_12px_-1px_var(--color-cyan-glow),inset_0_0_10px_-3px_var(--color-cyan-glow),2px_4px_3px_var(--color-cast)] ${SMALL.cyan}">Tonight's league</a>
        </div>
      </div>
      ${sign}
    </div>
  </section>

  <main class="mx-auto grid max-w-[1240px] gap-6 px-6 pb-20 lg:grid-cols-3 lg:px-10">
    <section data-name="Hours" class="${PANEL}">
      ${heading("amber", "Hours")}
      <ul class="mt-5 text-[16px]">
        ${row("Mon", "closed, we wax the lanes", "off")}
        ${row("Tue, Wed", "5 pm to midnight")}
        ${row("Thu, now", "5 pm to 2 am", "now")}
        ${row("Fri, Sat", "3 pm to 2 am")}
        ${row("Sun", "noon to 10 pm")}
      </ul>
    </section>
    <section data-name="Prices" class="${PANEL}">
      ${heading("cyan", "Lanes")}
      <ul class="mt-5 text-[16px]">
        ${row("A lane, an hour, six people", "€24")}
        ${row("After midnight", "€16")}
        ${row("Shoes", "€3")}
        ${row("Bumpers for children", "free")}
        ${row("A pitcher and a lane", "€38")}
      </ul>
    </section>
    <section data-name="Tonight" class="${PANEL}">
      ${heading("pink", "Tonight")}
      <ul class="mt-5 text-[16px]">
        ${row("Juniors' league", "5 pm, played", "off")}
        ${row("League final, lane 2", "on now", "now")}
        ${row("Open lanes", "from 9.30 pm")}
        ${row("Jukebox hour, B-sides only", "11 pm")}
        ${row("Last ball", "1.30 am")}
      </ul>
    </section>

    <section data-name="Lanes now" class="${PANEL} lg:col-span-3">
      <div class="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        ${heading("cyan", "Lanes at 9.40 pm")}
        <p class="flex flex-wrap gap-x-6 gap-y-1 font-label text-[13px] tracking-[0.14em] uppercase"><span class="${SMALL.cyan}">Lit: free</span><span class="text-off">Dark: taken</span><span class="${SMALL.pink}">Pink: yours at ten</span></p>
      </div>
      <ol class="mt-6 grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-12">
        ${lanes.map((state, index) => lane(index + 1, state)).join("")}
      </ol>
      <div class="mt-7 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-line pt-6">
        <p class="max-w-[34rem] text-[16px] leading-relaxed">Lane 6 is held for <span class="font-normal">Ben, six people, 10 pm to 11 pm</span>. Come ten minutes early for shoes; we give the lane away at a quarter past.</p>
        <div class="ml-auto flex flex-wrap gap-3"><a class="rounded-xl border-2 border-line px-5 py-[9px] font-label text-[14px] tracking-[0.16em] uppercase">Change the time</a><a class="rounded-xl bg-brand px-5 py-[11px] font-label text-[14px] tracking-[0.16em] text-brand-ink uppercase shadow-[0_0_18px_-2px_var(--color-pink-glow),3px_5px_4px_var(--color-cast)]">Add an hour, €24</a></div>
      </div>
    </section>

    <footer data-name="Footer" class="flex flex-wrap items-baseline justify-between gap-3 pt-6 text-[14px] text-muted lg:col-span-3">
      <p>Lowlight Lanes, Arch 14, Tanner's Row, Fernwood. Ring the bell after one.</p>
      <p class="font-label tracking-[0.16em] uppercase">Cash, cards and good manners</p>
    </footer>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
