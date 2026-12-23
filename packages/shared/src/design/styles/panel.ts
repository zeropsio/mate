import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Bangers&family=Comic+Neue:ital,wght@0,400;0,700;1,700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.975 0.012 95);
  --color-surface: oklch(0.995 0.004 95);
  --color-ink: oklch(0.17 0.02 270);
  --color-muted: oklch(0.4 0.02 270);
  --color-line: oklch(0.17 0.02 270);
  --color-brand: oklch(0.55 0.23 22);
  --color-brand-ink: oklch(0.995 0.004 95);
  --color-cyan: oklch(0.82 0.12 215);
  --color-cyan-ink: oklch(0.17 0.02 270);
  --color-yellow: oklch(0.93 0.18 102);
  --color-yellow-ink: oklch(0.17 0.02 270);
  --color-night: oklch(0.45 0.15 262);
  --color-night-ink: oklch(0.985 0.01 95);
  --color-tone: oklch(0.9 0.055 60);
  --color-key: oklch(0.17 0.02 270);
  --color-key-ink: oklch(0.985 0.01 95);
  --font-display: "Bangers", "Impact", fantasy;
  --font-body: "Comic Neue", "Comic Sans MS", cursive;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.13 0.03 265);
  --color-surface: oklch(0.22 0.06 265);
  --color-ink: oklch(0.96 0.02 95);
  --color-muted: oklch(0.78 0.035 250);
  --color-line: oklch(0.94 0.03 95);
  --color-brand: oklch(0.7 0.19 20);
  --color-brand-ink: oklch(0.13 0.03 265);
  --color-cyan: oklch(0.8 0.13 210);
  --color-cyan-ink: oklch(0.13 0.03 265);
  --color-yellow: oklch(0.91 0.18 102);
  --color-yellow-ink: oklch(0.13 0.03 265);
  --color-night: oklch(0.3 0.12 265);
  --color-night-ink: oklch(0.96 0.02 95);
  --color-tone: oklch(0.8 0.075 55);
  --color-key: oklch(0.07 0.02 265);
  --color-key-ink: oklch(0.96 0.02 95);
}
`;

const guidance = `Do
- The screen is a comic page: sections are panels of uneven sizes in a 12-column grid, each with a 3 px line border and square corners, 12 to 16 px of paper between them as the gutter. One panel per row is clearly the biggest.
- People speak in balloons: surface fill, 3 px line, 22 px corners, a small tail, Comic Neue bold in capitals at 14 to 16 px. What the narrator says is a yellow caption box in the panel's top left corner, bold italic capitals.
- Headings and sound effects in Bangers, tilted 2 to 8 degrees; a sound effect gets a 2 px line stroke and a hard 4 px shadow.
- Grounds are flat process ink or halftone: radial-gradient dots of cyan, red or yellow at 7 to 10 px on the panel's fill. Pictures are drawn in SVG with 4 px line outlines and flat fills (red, cyan, yellow, the night blue, key black).
- The one action stands in a red burst (a clip-path star with a line edge behind it), its words in Bangers.
- Working pages: a form is one panel, each field a white box with a 3 px line and its label as a small yellow caption on its top edge; a table is a strip of equal small panels, one per row of data, or a plain ruled table inside one panel with Bangers column heads; a dashboard's figures are Bangers numerals in panels with a caption box naming each; errors speak in a balloon.
Never
- Rounded cards, soft shadows, gradients, or a panel without its border.
- More than one burst on a screen, lower-case in a balloon, or a photograph.
- Thin hairlines: every line is 3 px or more.`;

const dots = (colour: string, size = 8) =>
  `bg-[image:radial-gradient(circle,var(--color-${colour})_1.7px,transparent_2.1px)] bg-size-[${size}px_${size}px]`;

const panel = (name: string, classes: string, inner: string) =>
  `<section data-name="${name}" class="relative overflow-hidden border-[3px] border-line ${classes}">${inner}</section>`;

const caption = (text: string, place = "top-0 left-0 border-r-[3px] border-b-[3px]") =>
  `<p class="absolute ${place} z-10 max-w-[82%] border-line bg-yellow px-3 py-1.5 text-[13px] leading-tight font-bold text-yellow-ink uppercase italic">${text}</p>`;

const balloon = (text: string, place: string, tail: string) =>
  `<p class="absolute ${place} z-10 rounded-[22px] border-[3px] border-line bg-surface px-4 py-2.5 text-center text-[14px] leading-[1.25] font-bold uppercase lg:text-[15px]">${text}<svg class="absolute ${tail} top-full h-5 w-6" viewBox="0 0 24 20" aria-hidden="true"><path d="M3 0 L8 17 L21 0" class="fill-surface stroke-line" stroke-width="3" stroke-linejoin="round" /></svg></p>`;

const effect = (text: string, classes: string) =>
  `<p aria-hidden="true" class="absolute z-10 font-display leading-none [-webkit-text-stroke:2px_var(--color-line)] [paint-order:stroke_fill] [text-shadow:4px_4px_0_var(--color-line)] ${classes}">${text}</p>`;

const lit = (x: number, y: number, cols: number, pattern: string) =>
  [...pattern]
    .map((on, index) =>
      on === "1"
        ? `<rect x="${x + (index % cols) * 22}" y="${y + Math.floor(index / cols) * 24}" width="12" height="14" />`
        : "",
    )
    .join("");

const rider = (x: number, y: number, jersey: string, helmet: string) =>
  `<g transform="translate(${x} ${y})" stroke-linecap="round" stroke-linejoin="round"><g class="fill-night stroke-line" stroke-width="5"><circle cx="0" cy="0" r="27" /><circle cx="86" cy="0" r="27" /></g><g class="fill-none stroke-line" stroke-width="5"><path d="M0 0 L30 -40 L68 -40 L86 0 M30 -40 L45 0 L0 0 M45 0 L68 -40 M68 -40 L74 -56 L90 -56 M22 -47 L40 -47" stroke-width="4" /></g><circle cx="0" cy="0" r="4" class="fill-line" /><circle cx="86" cy="0" r="4" class="fill-line" /><path d="M32 -50 L52 -22 L45 0" class="fill-none stroke-line" stroke-width="12" /><path d="M32 -50 L52 -22 L45 0" class="fill-none stroke-key" stroke-width="6" /><path d="M32 -52 L64 -82" class="fill-none stroke-line" stroke-width="24" /><path d="M32 -52 L64 -82" class="fill-none ${jersey}" stroke-width="16" /><path d="M62 -80 L84 -57" class="fill-none stroke-line" stroke-width="13" /><path d="M62 -80 L84 -57" class="fill-none ${jersey}" stroke-width="6" /><circle cx="76" cy="-98" r="13" class="fill-tone stroke-line" stroke-width="4" /><path d="M61 -100 C62 -120 92 -120 91 -100 Z" class="${helmet} stroke-line" stroke-width="4" /><circle cx="94" cy="-54" r="5" class="fill-yellow stroke-line" stroke-width="3" /></g>`;

const beam = (x: number, y: number, reach: number) =>
  `<path d="M${x + 96} ${y - 54} L${x + 96 + reach} ${y - 54 - reach * 0.22} L${x + 96 + reach} ${y - 54 + reach * 0.26} Z" class="fill-yellow" opacity="0.9" />`;

const hangers = Array.from({ length: 9 }, (_, index) => {
  const x = 110 + index * 85;
  const t = (x - 30) / 840;
  return `M${x} ${Math.round(290 - 2 * t * (1 - t) * 370)} V290`;
}).join(" ");

const star = Array.from({ length: 32 }, (_, index) => {
  const reach = index % 2 === 0 ? 50 : index % 4 === 1 ? 39 : 35;
  const angle = (Math.PI * 2 * index) / 32 - Math.PI / 2;
  return `${(50 + reach * Math.cos(angle)).toFixed(1)}%_${(50 + reach * Math.sin(angle)).toFixed(1)}%`;
}).join(",");

const ride = (day: string, route: string, facts: string, climb: string, ground: string) =>
  panel(
    route,
    `min-h-[13rem] bg-surface ${ground}`,
    `${caption(day)}<div class="absolute inset-x-0 bottom-0 border-t-[3px] border-line bg-surface p-4"><h3 class="font-display text-[30px] leading-none tracking-wide">${route}</h3><p class="mt-1.5 text-[14px] font-bold uppercase">${facts}</p></div><svg class="absolute inset-x-0 top-10 h-20 w-full" viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"><path d="${climb}" class="fill-none stroke-line" stroke-width="4" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`,
  );

const sample = `<!doctype html>
<title>Club story</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Masthead" class="border-b-[3px] border-line bg-night text-night-ink">
    <div class="mx-auto flex max-w-[1320px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 lg:px-8">
      <p class="border-[3px] border-line bg-surface px-2.5 py-1.5 text-center text-[12px] leading-tight font-bold text-ink uppercase">Fernwood<br />No. 12<br />Free</p>
      <p class="font-display text-[46px] leading-none tracking-wide text-yellow [-webkit-text-stroke:2px_var(--color-key)] [paint-order:stroke_fill] [text-shadow:4px_4px_0_var(--color-key)] lg:text-[68px]">Night Riders</p>
      <p class="hidden -rotate-2 border-[3px] border-line bg-yellow px-3 py-1 text-[14px] font-bold text-yellow-ink uppercase italic lg:block">The cycling club that waits for you!</p>
      <nav class="ms-auto flex flex-wrap items-center gap-2 text-[14px] font-bold uppercase">
        <a class="px-2 py-2">The story</a>
        <a class="px-2 py-2">Rides</a>
        <a class="px-2 py-2">The rule</a>
        <a class="border-[3px] border-line bg-brand px-4 py-1.5 font-display text-[20px] tracking-wide text-brand-ink">Join</a>
      </nav>
    </div>
  </header>

  <main class="mx-auto grid max-w-[1320px] gap-3 px-4 py-4 lg:grid-cols-12 lg:gap-4 lg:px-8">
    ${panel(
      "Panel 1: the city",
      `h-56 bg-yellow lg:col-span-7 lg:h-[272px] ${dots("brand", 9)}`,
      `${caption("Fernwood. Thursday, 6:42 pm. The offices empty out.")}
      <svg class="absolute inset-0 size-full" viewBox="0 0 800 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <circle cx="565" cy="236" r="128" class="fill-brand stroke-line" stroke-width="4" />
        <g class="fill-cyan stroke-line" stroke-width="4"><rect x="36" y="128" width="92" height="220" /><rect x="262" y="96" width="84" height="250" /><rect x="430" y="150" width="112" height="200" /><rect x="640" y="112" width="92" height="230" /></g>
        <g class="fill-night stroke-line" stroke-width="4"><rect x="-10" y="196" width="112" height="150" /><rect x="118" y="160" width="146" height="190" /><rect x="322" y="204" width="132" height="140" /><rect x="520" y="176" width="142" height="170" /><rect x="712" y="214" width="110" height="130" /><path d="M158 160 V104 L190 70 L222 104 V160 Z" /></g>
        <circle cx="190" cy="120" r="18" class="fill-surface stroke-line" stroke-width="4" /><path d="M190 120 V108 M190 120 L200 126" class="stroke-line" stroke-width="3" stroke-linecap="round" />
        <g class="fill-yellow stroke-line" stroke-width="2">${lit(134, 178, 5, "1011001101101001011010110")}${lit(8, 214, 4, "011010011101")}${lit(336, 222, 5, "110100101101011")}${lit(536, 194, 5, "01101101001101101011")}${lit(726, 232, 4, "10110110")}</g>
        <rect x="-10" y="298" width="820" height="30" class="fill-key" />
      </svg>`,
    )}
    ${panel(
      "Panel 2: Mira",
      `h-64 bg-surface lg:col-span-5 lg:h-[272px] ${dots("cyan")}`,
      `<svg class="absolute inset-0 size-full" viewBox="0 0 520 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <g stroke-linejoin="round" stroke-linecap="round">
          <rect x="322" y="150" width="176" height="112" rx="6" class="fill-key stroke-line" stroke-width="4" /><rect x="334" y="162" width="152" height="88" class="fill-cyan" /><path d="M334 184 H486 M334 206 H486 M334 228 H486 M372 162 V250 M424 162 V250" class="stroke-line" stroke-width="2" /><rect x="372" y="206" width="52" height="22" class="fill-yellow stroke-line" stroke-width="2" /><path d="M400 262 h20 v16 h-20 z" class="fill-key stroke-line" stroke-width="4" />
          <path d="M34 330 C36 262 84 238 150 238 C216 238 258 262 262 330 Z" class="fill-brand stroke-line" stroke-width="4" />
          <circle cx="150" cy="170" r="62" class="fill-tone stroke-line" stroke-width="4" />
          <path d="M86 186 C70 108 116 92 156 92 C206 92 232 122 216 178 C212 150 192 132 164 128 C136 128 112 136 102 152 C94 162 90 174 86 186 Z" class="fill-key stroke-line" stroke-width="4" />
          <path d="M118 166 q10 -7 22 0 M164 166 q10 -7 22 0" class="fill-none stroke-line" stroke-width="4" /><path d="M120 178 h18 M166 178 h18" class="stroke-line" stroke-width="5" /><path d="M136 208 q16 -8 30 0" class="fill-none stroke-line" stroke-width="4" />
          <rect x="-10" y="278" width="540" height="60" class="fill-night stroke-line" stroke-width="4" />
          <path d="M262 244 h34 v34 h-34 z" class="fill-yellow stroke-line" stroke-width="4" /><path d="M296 252 q16 0 16 10 q0 10 -16 10" class="fill-none stroke-line" stroke-width="4" /><path d="M272 232 q-6 -8 0 -16 M286 232 q-6 -8 0 -16" class="fill-none stroke-line" stroke-width="3" />
        </g>
      </svg>
      ${balloon("Row 214 of 900. Then the sofa. Again.", "top-4 right-4 max-w-[13rem] lg:top-5 lg:right-6", "left-10")}`,
    )}
    ${panel(
      "Panel 3: the message",
      "h-72 bg-[image:repeating-conic-gradient(from_4deg_at_50%_58%,var(--color-yellow)_0_9deg,var(--color-surface)_9deg_18deg)] lg:col-span-4 lg:h-[356px]",
      `${effect("Bzzt!", "top-5 left-5 -rotate-12 text-[52px] text-brand lg:text-[64px]")}${effect("Bzzt!", "right-4 bottom-6 rotate-6 text-[34px] text-cyan")}
      <div class="absolute top-1/2 left-1/2 w-[168px] -translate-x-1/2 -translate-y-[42%] -rotate-6 rounded-[26px] border-[3px] border-line bg-key p-2.5 shadow-[7px_7px_0_var(--color-line)]">
        <div class="rounded-[16px] bg-surface p-2.5">
          <p class="text-center text-[11px] font-bold text-muted uppercase">Ben · now</p>
          <p class="mt-1.5 rounded-[12px] rounded-bl-none border-[3px] border-line bg-cyan px-2.5 py-1.5 text-[13px] leading-tight font-bold text-cyan-ink uppercase">Ride tonight. Old Bridge. 8 sharp.</p>
          <p class="mt-1.5 rounded-[12px] rounded-bl-none border-[3px] border-line bg-cyan px-2.5 py-1.5 text-[13px] leading-tight font-bold text-cyan-ink uppercase">We lend you lights!</p>
          <p class="mt-1.5 ms-auto w-fit rounded-[12px] rounded-br-none border-[3px] border-line bg-yellow px-2.5 py-1.5 text-[13px] leading-tight font-bold text-yellow-ink uppercase">…ok. In.</p>
        </div>
      </div>`,
    )}
    ${panel(
      "Panel 4: the ride",
      `h-80 bg-night lg:col-span-8 lg:h-[356px] ${dots("cyan", 14)}`,
      `${caption("8:00 pm sharp. The Old Bridge.")}${effect("Whoosh!", "top-12 left-[5%] -rotate-6 -skew-x-12 text-[52px] text-yellow lg:top-[58px] lg:text-[80px]")}
      <svg class="absolute inset-0 size-full" viewBox="0 0 900 400" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <circle cx="436" cy="62" r="36" class="fill-yellow stroke-line" stroke-width="4" /><circle cx="424" cy="52" r="7" class="fill-none stroke-line" stroke-width="3" /><circle cx="448" cy="74" r="4" class="fill-none stroke-line" stroke-width="3" />
        <path d="M-10 290 V262 H40 V240 H86 V266 H150 V230 H190 V258 H260 V272 H660 V244 H700 V262 H770 V236 H820 V266 H910 V290 Z" class="fill-key" opacity="0.55" />
        <path d="M30 290 Q450 -80 870 290" class="fill-none stroke-line" stroke-width="8" /><path d="${hangers}" class="stroke-line" stroke-width="2" opacity="0.6" />
        <g class="stroke-night-ink" stroke-width="5" stroke-linecap="round"><path d="M20 190 h64 M0 216 h56 M44 242 h34 M250 196 h60 M236 224 h46 M486 204 h48 M470 230 h36" /></g>
        ${beam(120, 263, 96)}${beam(350, 263, 96)}${beam(580, 263, 250)}
        ${rider(120, 263, "stroke-cyan", "fill-yellow")}${rider(350, 263, "stroke-yellow", "fill-brand")}${rider(580, 263, "stroke-brand", "fill-cyan")}
        <rect x="-10" y="290" width="920" height="18" class="fill-key stroke-line" stroke-width="4" />
        <g class="fill-none stroke-cyan" stroke-width="4" stroke-linecap="round"><path d="M40 340 q20 -12 40 0 t40 0 t40 0 M300 366 q20 -12 40 0 t40 0 t40 0 t40 0 M620 338 q20 -12 40 0 t40 0 t40 0 M130 384 q20 -12 40 0 t40 0 M720 378 q20 -12 40 0 t40 0" /></g>
      </svg>
      ${balloon("Nobody gets dropped. That's the rule!", "top-12 right-4 hidden max-w-[14rem] sm:block lg:top-9 lg:right-[13%]", "left-24")}`,
    )}
    ${panel(
      "Panel 5: Ben",
      `h-72 bg-surface lg:col-span-5 lg:h-auto lg:min-h-[330px] ${dots("brand")}`,
      `<svg class="absolute inset-0 size-full" viewBox="0 0 520 360" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <g stroke-linejoin="round" stroke-linecap="round">
          <path d="M70 380 C82 304 168 290 250 290 C332 290 418 304 430 380 Z" class="fill-yellow stroke-line" stroke-width="4" />
          <rect x="218" y="240" width="64" height="66" class="fill-tone stroke-line" stroke-width="4" />
          <ellipse cx="250" cy="182" rx="88" ry="98" class="fill-tone stroke-line" stroke-width="4" />
          <path d="M156 168 C146 60 354 60 344 168 C310 140 190 140 156 168 Z" class="fill-brand stroke-line" stroke-width="4" /><path d="M214 96 q-10 26 -6 48 M250 90 v48 M286 96 q10 26 6 48" class="fill-none stroke-line" stroke-width="4" />
          <ellipse cx="218" cy="190" rx="12" ry="14" class="fill-surface stroke-line" stroke-width="4" /><ellipse cx="282" cy="190" rx="12" ry="14" class="fill-surface stroke-line" stroke-width="4" /><circle cx="221" cy="192" r="5" class="fill-key" /><circle cx="285" cy="192" r="5" class="fill-key" />
          <path d="M198 166 q20 -12 38 -2 M264 164 q18 -10 38 2" class="fill-none stroke-line" stroke-width="6" /><path d="M250 196 q-10 22 6 26" class="fill-none stroke-line" stroke-width="4" />
          <path d="M204 234 Q250 284 298 232 Q250 248 204 234 Z" class="fill-surface stroke-line" stroke-width="4" />
        </g>
      </svg>
      ${balloon("First ride? Stay on my wheel.", "top-4 left-4 max-w-[11.5rem] lg:top-6 lg:left-6", "right-8")}${balloon("Same time next week?", "right-3 bottom-3 max-w-[10rem] lg:right-6 lg:bottom-10", "left-8")}`,
    )}
    ${panel(
      "Panel 6: join",
      "bg-yellow p-5 text-yellow-ink lg:col-span-7 lg:p-7",
      `<div class="grid h-full items-center gap-5 sm:grid-cols-[1fr_auto]">
        <div>
          <h1 class="font-display text-[44px] leading-[0.95] tracking-wide lg:text-[58px]">Your turn. Thursday, 8&nbsp;pm.</h1>
          <ul class="mt-4 grid gap-2 text-[15px] font-bold uppercase">
            <li class="w-fit border-[3px] border-line bg-surface px-3 py-1 text-ink">24 km · 90 minutes · flat</li>
            <li class="w-fit border-[3px] border-line bg-surface px-3 py-1 text-ink">Old Bridge, north side, Fernwood</li>
            <li class="w-fit border-[3px] border-line bg-surface px-3 py-1 text-ink">Any bike. Lights and a spare tube on us.</li>
          </ul>
        </div>
        <div class="relative mx-auto aspect-[5/4] w-[15rem] rotate-3 lg:w-[19rem]">
          <span class="absolute inset-0 bg-line [clip-path:polygon(${star})]"></span>
          <a class="absolute inset-[6px] grid place-items-center bg-brand text-center text-brand-ink [clip-path:polygon(${star})]"><span class="font-display text-[34px] leading-[0.95] tracking-wide lg:text-[44px]">Ride<br />with us!</span></a>
        </div>
      </div>`,
    )}
  </main>

  <section data-name="This month" class="mx-auto max-w-[1320px] px-4 pt-6 pb-4 lg:px-8">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <h2 class="-rotate-1 font-display text-[40px] leading-none tracking-wide lg:text-[52px]">Meanwhile, this month…</h2>
      <p class="text-[15px] font-bold uppercase">Four Thursdays. Four routes. One pace: the slowest rider's.</p>
    </div>
    <div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
      ${ride("Thu 7 Jan", "The River Loop", "24 km · flat · 12 riders in", "M0 60 L60 56 L120 60 L180 54 L240 58 L300 56", dots("cyan"))}
      ${ride("Thu 14 Jan", "Lamp Hill", "18 km · one climb · 9 in", "M0 70 L70 64 L150 14 L200 40 L300 66", dots("yellow"))}
      ${ride("Thu 21 Jan", "Docks by Night", "30 km · flat · 15 in", "M0 58 L80 60 L140 50 L220 58 L300 54", dots("brand"))}
      ${ride("Thu 28 Jan", "The Long Way Home", "36 km · rolling · 6 in", "M0 64 L50 40 L100 60 L160 28 L220 56 L260 36 L300 60", dots("cyan"))}
    </div>
  </section>

  <footer data-name="Next issue" class="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-4 pt-4 pb-10 lg:px-8">
    <p class="border-[3px] border-line bg-surface px-4 py-2 text-[14px] font-bold uppercase">Fernwood Night Riders · since 2019 · 140 members · no one dropped yet</p>
    <p class="rotate-1 border-[3px] border-line bg-night px-4 py-1.5 font-display text-[26px] tracking-wide text-night-ink">Next issue: the hill fights back!</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
