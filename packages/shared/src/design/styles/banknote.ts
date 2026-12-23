import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Pinyon+Script&family=Playfair+Display+SC:wght@400;700;900&family=Sorts+Mill+Goudy:ital@0;1&family=Xanh+Mono&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.945 0.02 135);
  --color-surface: oklch(0.975 0.014 115);
  --color-ink: oklch(0.31 0.05 168);
  --color-muted: oklch(0.45 0.045 168);
  --color-line: oklch(0.76 0.045 160);
  --color-brand: oklch(0.34 0.065 168);
  --color-brand-ink: oklch(0.975 0.014 115);
  --color-plum: oklch(0.44 0.1 5);
  --color-tint: oklch(0.8 0.06 160);
  --color-blush: oklch(0.82 0.055 10);
  --font-display: "Playfair Display SC", "Playfair Display", Georgia, serif;
  --font-body: "Sorts Mill Goudy", Georgia, serif;
  --font-mono: "Xanh Mono", ui-monospace, monospace;
  --font-script: "Pinyon Script", cursive;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.19 0.035 168);
  --color-surface: oklch(0.235 0.04 168);
  --color-ink: oklch(0.91 0.035 140);
  --color-muted: oklch(0.74 0.04 150);
  --color-line: oklch(0.4 0.045 165);
  --color-brand: oklch(0.88 0.06 140);
  --color-brand-ink: oklch(0.19 0.035 168);
  --color-plum: oklch(0.8 0.08 15);
  --color-tint: oklch(0.38 0.06 165);
  --color-blush: oklch(0.4 0.07 10);
}
`;

const guidance = `Do
- Security paper and line: one intaglio green-grey for every rule, letter and drawing, a quiet plum only for serials, the seal and one band of a rosette. Tone is made by line (hatching), never by tint, gradient or shadow; the only fill is the action.
- The signature is the guilloche rosette: ONE closed lobed ring (r = R + a·sin(k·θ), 8 to 36 lobes) in <defs>, drawn 4 to 10 times by <use>, each turned a fraction of a lobe, as a 0.7 px non-scaling hairline; three or four such bands of different lobes nested. Large and pale (tint, blush) behind the main block, small and in full ink as a seal.
- Frames: a 20 px wave band (six sines out of phase, an SVG pattern) between hairlines, square corner blocks holding the numeral that matters in Playfair Display SC 900.
- Type: Playfair Display SC capitals, 700 and 900, tracked 0.06 to 0.3 em, for names and heads; Sorts Mill Goudy 17 px with its old-style figures for text; Xanh Mono for serials, printed twice; one line of Pinyon Script at 44 px and up for the document's kind, and for signatures.
- A picture is an engraved vignette in an oval: 1.5 px outlines, shade by hatch patterns at 40 degrees (crossed for shadow), sky as horizontal lines, microtext round the frame.
- Corners are square everywhere.
- Working pages: a field is a square 1 px ink box with a second hairline 3 px outside, its value in the mono, its label in 12 px tracked capitals; tables are hairline-ruled with a double rule over totals, figures in the serif, references in the mono; a dashboard is a row of framed facts with the numeral large and one small rosette as the seal of a state.
Never
- Rounded corners, drop shadows, gradients, flat colour panels, photographs, a second accent, or a full-ink rosette under running text.`;

/** One closed lobed ring about 0,0: r = radius + swing·sin(lobes·θ). A rosette is this ring turned in small steps. */
const ring = (lobes: number, radius: number, swing: number, perLobe = 14) => {
  const steps = lobes * perLobe;
  const points = Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * Math.PI * 2;
    const r = radius + swing * Math.sin(lobes * angle);
    return `${Math.round(r * Math.cos(angle))} ${Math.round(r * Math.sin(angle))}`;
  });
  return `M${points.join("L")}Z`;
};

/** The ring `id` drawn `copies` times, each turned an even part of one lobe. */
const turned = (id: string, lobes: number, copies: number) =>
  Array.from(
    { length: copies },
    (_, copy) =>
      `<use href="#${id}" transform="rotate(${((360 / lobes / copies) * copy).toFixed(2)})"/>`,
  ).join("");

const RINGS = `<path id="ring-a" d="${ring(18, 400, 62)}" vector-effect="non-scaling-stroke"/><path id="ring-b" d="${ring(12, 262, 76)}" vector-effect="non-scaling-stroke"/><path id="ring-c" d="${ring(8, 118, 62)}" vector-effect="non-scaling-stroke"/><path id="ring-d" d="${ring(48, 472, 16, 8)}" vector-effect="non-scaling-stroke"/>`;

/** The whole rosette's bands; `outer` and `inner` are the stroke classes of its two inks. */
const rosette = (outer: string, inner: string) =>
  `<g class="${outer}">${turned("ring-d", 48, 3)}${turned("ring-a", 18, 9)}${turned("ring-c", 8, 8)}</g><g class="${inner}">${turned("ring-b", 12, 8)}</g>`;

/** The wave band's tile: six sines out of phase, 48 px long. */
const WAVES = Array.from(
  { length: 6 },
  (_, wave) =>
    `<polyline points="${Array.from({ length: 13 }, (_, at) => `${at * 4},${(10 + 7.5 * Math.sin((at / 12) * Math.PI * 2 + (wave * Math.PI) / 3)).toFixed(1)}`).join(" ")}"/>`,
).join("");

/** A seal: the same rings, few enough turns that 60 px still reads as line. */
const seal = (ink: string) =>
  `<g class="${ink}">${turned("ring-a", 18, 2)}${turned("ring-b", 12, 3)}${turned("ring-c", 8, 3)}<circle r="497" vector-effect="non-scaling-stroke"/><circle r="478" vector-effect="non-scaling-stroke"/></g>`;

const corner = (place: string) =>
  `<p class="absolute ${place} grid size-14 place-items-center border border-ink bg-surface font-display text-[26px] leading-none font-black outline outline-1 -outline-offset-[5px] outline-line lg:size-[72px] lg:text-[34px]">12</p>`;

const fact = (label: string, value: string, note: string) =>
  `<div class="border-l border-ink pl-5"><p class="font-display text-[12px] tracking-[0.22em] text-muted">${label}</p><p class="mt-1 text-[30px] leading-none">${value}</p><p class="mt-2 text-[15px] text-muted italic">${note}</p></div>`;

const dealing = (date: string, what: string, shares: string, balance: string, folio: string) =>
  `<tr class="border-b border-line"><td class="py-3 pr-3 whitespace-nowrap sm:pr-4">${date}</td><td class="py-3 pr-3 sm:pr-4">${what}</td><td class="hidden py-3 pr-4 text-right sm:table-cell">${shares}</td><td class="py-3 text-right sm:pr-4">${balance}</td><td class="hidden py-3 text-right font-mono text-[15px] text-plum sm:table-cell">${folio}</td></tr>`;

/** A year's dividend as an engraved bar: tone by hatching, the newest crossed. */
const bar = (year: string, cents: number, newest = false) =>
  `<li class="flex flex-col justify-end text-center"><span class="text-[15px] leading-6">${cents === 0 ? "passed" : (cents / 10).toFixed(1)}</span><span class="block border border-ink ${cents === 0 ? "h-0" : `h-[${Math.round((cents / 45) * 140)}px]`}"><svg class="block size-full" aria-hidden="true"><rect width="100%" height="100%" fill="url(#${newest ? "cross" : "hatch"})"/></svg></span><span class="h-7 pt-2 font-display text-[12px] leading-5 tracking-[0.06em] text-muted sm:tracking-[0.2em]">${year}</span></li>`;

const sample = `<!doctype html>
<title>Share certificate</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[17px] leading-relaxed text-ink">
  <header data-name="Header" class="mx-auto flex max-w-[1200px] flex-wrap items-baseline justify-between gap-x-10 gap-y-2 px-5 pt-7 pb-6 lg:px-0">
    <p class="font-display text-[15px] font-bold tracking-[0.2em]">Fernwood Mill Co-operative</p>
    <nav class="flex flex-wrap gap-x-8 font-display text-[12px] tracking-[0.22em]">
      <a class="border-b border-ink pb-1">Certificate</a><a class="text-muted">Dividends</a><a class="text-muted">Register</a><a class="text-muted">Meetings</a>
    </nav>
    <p class="font-mono text-[15px] text-plum">Member 0412</p>
  </header>

  <main class="mx-auto max-w-[1200px] px-3 pb-20 lg:px-0">
    <section data-name="Certificate" class="relative isolate overflow-hidden border-[1.500px] border-ink bg-surface px-12 py-16 lg:px-24 lg:py-[76px]">
      <svg aria-hidden="true" class="pointer-events-none absolute inset-[6px] size-[calc(100%-12px)]">
        <defs>
          <pattern id="wave" width="48" height="20" patternUnits="userSpaceOnUse"><g class="fill-none stroke-ink" stroke-width="0.700">${WAVES}</g></pattern>
          <pattern id="wave-up" href="#wave" patternTransform="rotate(90)"></pattern>
        </defs>
        <rect width="100%" height="20" fill="url(#wave)"/>
        <svg y="100%" overflow="visible"><rect y="-20" width="100%" height="20" fill="url(#wave)"/></svg>
        <rect width="20" height="100%" fill="url(#wave-up)"/>
        <svg x="100%" overflow="visible"><rect x="-20" width="20" height="100%" fill="url(#wave-up)"/></svg>
      </svg>
      <div aria-hidden="true" class="pointer-events-none absolute inset-[28px] border border-ink"></div>
      <div aria-hidden="true" class="pointer-events-none absolute inset-[32px] border border-line"></div>
      <svg aria-hidden="true" viewBox="-500 -500 1000 1000" class="pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[420px] -translate-x-1/2 -translate-y-1/2 fill-none lg:left-[36%] lg:size-[560px]" stroke-width="0.700">
        <defs>${RINGS}</defs>
        ${rosette("stroke-tint", "stroke-blush")}
      </svg>
      ${corner("top-[6px] left-[6px]")}${corner("top-[6px] right-[6px]")}${corner("bottom-[6px] left-[6px]")}${corner("right-[6px] bottom-[6px]")}

      <div class="grid items-center gap-x-12 gap-y-8 lg:grid-cols-[1fr_19rem]">
        <div class="text-center">
          <p class="flex flex-wrap justify-center gap-x-6 font-mono text-[16px] leading-6 text-plum lg:absolute lg:inset-x-[104px] lg:top-10 lg:justify-between"><span>No. FW 0048213</span><span>Folio 118</span></p>
          <h1 class="mt-5 lg:mt-0 font-display text-[34px] leading-none font-black tracking-[0.06em] sm:text-[52px] lg:text-[60px] lg:tracking-[0.05em] lg:whitespace-nowrap">Fernwood Mill</h1>
          <p class="mt-3 font-display text-[13px] font-bold tracking-[0.3em] lg:text-[17px]">Co-operative Society · Founded 1894</p>
          <svg aria-hidden="true" viewBox="0 0 640 12" class="mx-auto mt-4 h-3 w-full max-w-[640px]"><path d="M0 1.500h640M0 10.500h640" class="fill-none stroke-ink" stroke-width="0.700"/><text x="0" y="8.200" textLength="640" class="fill-ink font-mono text-[5.500px] tracking-[0.12em]">FERNWOODMILLCOOPERATIVESOCIETYFERNWOODMILLCOOPERATIVESOCIETYFERNWOODMILLCOOPERATIVESOCIETYFERNWOODMILLCOOPERATIVESOCIETYFERNWOODMILLCOOPERATIVESOCIETY</text></svg>
          <p class="mt-5 font-script text-[46px] leading-none lg:text-[60px]">Share Certificate</p>
          <p class="mx-auto mt-5 max-w-[34rem]">This is to certify that <span class="font-display font-bold tracking-[0.08em]">Ben Hallam</span> of 4 Weir Lane, Fernwood, is the registered holder of</p>
          <p class="mt-2 font-display text-[30px] leading-tight font-black tracking-[0.14em] lg:text-[40px]">Twelve Shares</p>
          <p class="mx-auto max-w-[34rem]">of €25 each, fully paid, in the mill and its weir, subject to the rules of the Society.</p>
          <div class="mt-7 grid items-end gap-x-6 gap-y-4 sm:grid-cols-[1fr_auto_1fr] lg:px-6">
            <p><span class="block border-b border-ink font-script text-[30px] leading-[1.2]">Ana Lindqvist</span><span class="mt-1 block font-display text-[11px] tracking-[0.24em] text-muted">Secretary</span></p>
            <svg viewBox="-500 -500 1000 1000" class="mx-auto size-[76px] fill-none" stroke-width="0.900" role="img" aria-label="The Society's seal">${seal("stroke-plum")}</svg>
            <p><span class="block border-b border-ink font-script text-[30px] leading-[1.2]">Juno Marsh</span><span class="mt-1 block font-display text-[11px] tracking-[0.24em] text-muted">Treasurer</span></p>
          </div>
          <p class="mt-5 flex flex-wrap justify-center gap-x-6 font-mono text-[16px] leading-6 text-plum lg:absolute lg:inset-x-[104px] lg:bottom-10 lg:mt-0 lg:justify-between"><span>Issued 14 March 2019</span><span>No. FW 0048213</span></p>
        </div>

        <figure class="order-first mx-auto w-full max-w-[200px] lg:order-none lg:max-w-none">
          <svg viewBox="-10 -10 340 420" class="w-full" role="img" aria-label="The Fernwood oak with the mill behind it, engraved in an oval">
            <defs>
              <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><path d="M0 2h4" class="stroke-ink" stroke-width="0.700"/></pattern>
              <pattern id="cross" width="3.500" height="3.500" patternUnits="userSpaceOnUse" patternTransform="rotate(-42)"><path d="M0 2h4" class="stroke-ink" stroke-width="0.800"/></pattern>
              <pattern id="sparse" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><path d="M0 3h7" class="stroke-ink" stroke-width="0.500"/></pattern>
              <pattern id="sky" width="8" height="3.500" patternUnits="userSpaceOnUse"><path d="M0 2h8" class="stroke-ink" stroke-width="0.450"/></pattern>
              <pattern id="field" width="8" height="2.500" patternUnits="userSpaceOnUse"><path d="M0 1.200h8" class="stroke-ink" stroke-width="0.600"/></pattern>
              <clipPath id="oval"><ellipse cx="160" cy="200" rx="146" ry="186"/></clipPath>
              <path id="round-oval" d="M160 0a160 200 0 1 1-.100 0"/>
            </defs>
            <g clip-path="url(#oval)">
              <rect width="320" height="400" class="fill-surface"/>
              <rect width="320" height="250" fill="url(#sky)"/>
              <path class="fill-surface" d="M30 78c10-16 36-18 46-6 14-10 36-2 36 12 10 2 12 14 0 16H34c-16-2-18-18-4-22ZM214 44c8-12 30-12 36-2 12-6 30 2 28 14 8 4 6 12-4 12h-62c-12-2-12-20 2-24Z"/>
              <path class="fill-surface stroke-ink" stroke-width="1" d="M0 252c44-22 96-10 140-18 60-10 120-22 180-2v170H0Z"/>
              <path fill="url(#hatch)" d="M0 252c44-22 96-10 140-18 60-10 120-22 180-2v40H0Z"/>
              <g class="fill-surface stroke-ink" stroke-width="1.200"><path d="M30 246v-22l14-11 14 11v22ZM58 246v-14h18v14Z"/><circle cx="76" cy="240" r="9"/></g>
              <path fill="url(#cross)" d="M30 246v-22l14-11v33ZM58 232h18v14H58Z"/>
              <path class="fill-none stroke-ink" stroke-width="0.800" d="M76 231v18M67 240h18M70 234l12 12M70 246l12-12"/>
              <path class="fill-surface stroke-ink" stroke-width="1.200" d="M0 322c70-16 250-16 320 2v80H0Z"/>
              <path fill="url(#field)" d="M0 322c70-16 250-16 320 2v80H0Z"/>
              <ellipse cx="184" cy="336" rx="92" ry="9" fill="url(#cross)"/>
              <path class="fill-surface stroke-ink" stroke-width="1.500" stroke-linejoin="round" d="M144 200c6 50 2 96-22 134h78c-20-36-26-84-22-134l-16 18Z"/>
              <path fill="url(#cross)" d="M144 200c6 50 2 96-22 134h78c-20-36-26-84-22-134l-16 18Z"/>
              <path class="fill-surface" d="M146 214c4 40 0 84-16 118h18c8-40 8-80 4-112Z"/>
              <g class="fill-none stroke-ink" stroke-width="3"><circle cx="160" cy="128" r="74"/><circle cx="102" cy="152" r="50"/><circle cx="218" cy="150" r="54"/><circle cx="128" cy="94" r="46"/><circle cx="196" cy="90" r="48"/><circle cx="160" cy="180" r="50"/><circle cx="84" cy="188" r="28"/><circle cx="240" cy="190" r="30"/></g>
              <g class="fill-surface"><circle cx="160" cy="128" r="74"/><circle cx="102" cy="152" r="50"/><circle cx="218" cy="150" r="54"/><circle cx="128" cy="94" r="46"/><circle cx="196" cy="90" r="48"/><circle cx="160" cy="180" r="50"/><circle cx="84" cy="188" r="28"/><circle cx="240" cy="190" r="30"/></g>
              <g fill="url(#hatch)"><circle cx="160" cy="128" r="74"/><circle cx="102" cy="152" r="50"/><circle cx="218" cy="150" r="54"/><circle cx="128" cy="94" r="46"/><circle cx="196" cy="90" r="48"/><circle cx="160" cy="180" r="50"/><circle cx="84" cy="188" r="28"/><circle cx="240" cy="190" r="30"/></g>
              <g class="fill-surface"><circle cx="116" cy="82" r="19"/><circle cx="180" cy="70" r="17"/><circle cx="86" cy="134" r="17"/><circle cx="144" cy="120" r="15"/><circle cx="204" cy="116" r="12"/><circle cx="74" cy="180" r="9"/><circle cx="140" cy="62" r="9"/></g>
              <g fill="url(#sparse)"><circle cx="116" cy="82" r="19"/><circle cx="180" cy="70" r="17"/><circle cx="86" cy="134" r="17"/><circle cx="144" cy="120" r="15"/><circle cx="204" cy="116" r="12"/><circle cx="74" cy="180" r="9"/><circle cx="140" cy="62" r="9"/></g>
              <g fill="url(#cross)"><circle cx="226" cy="168" r="36"/><circle cx="172" cy="190" r="34"/><circle cx="206" cy="112" r="20"/><circle cx="244" cy="194" r="20"/><circle cx="120" cy="184" r="22"/></g>
              <path class="fill-none stroke-ink" stroke-width="1" stroke-linecap="round" d="M100 74a16 16 0 0 1 26-8M160 60a16 16 0 0 1 28-2M72 128a16 16 0 0 1 24-12M128 118a16 16 0 0 1 26-6M190 110a14 14 0 0 1 24-4M110 160a14 14 0 0 1 24-4M232 130a14 14 0 0 1 22 4M150 164a14 14 0 0 1 24-2M62 178a12 12 0 0 1 20-8"/>
              <path class="fill-none stroke-ink" stroke-width="0.900" stroke-linecap="round" d="M250 86l7 5 7-6M272 104l5 4 6-5"/>
            </g>
            <ellipse cx="160" cy="200" rx="146" ry="186" class="fill-none stroke-ink" stroke-width="2"/>
            <ellipse cx="160" cy="200" rx="151" ry="191" class="fill-none stroke-ink" stroke-width="0.600"/>
            <text class="fill-ink font-mono text-[6.500px] tracking-[0.16em]" aria-hidden="true"><textPath href="#round-oval">THE FERNWOOD OAK · PLANTED 1711 · THE FERNWOOD MILL CO-OPERATIVE SOCIETY · FOUNDED 1894 · THE FERNWOOD OAK · PLANTED 1711 · THE FERNWOOD MILL CO-OPERATIVE SOCIETY · FOUNDED 1894 · THE FERNWOOD OAK · PLANTED 1711 · THE FERNWOOD MILL CO-OPERATIVE SOCIETY ·</textPath></text>
          </svg>
          <figcaption class="mt-2 hidden text-center text-[15px] text-muted italic lg:block">Engraved from the oak at the weir</figcaption>
        </figure>
      </div>
    </section>

    <section data-name="Holding" class="mt-8 grid items-end gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
      ${fact("Shares held", "12", "of 4,800 issued")}
      ${fact("Paid up", "€300.00", "€25 a share")}
      ${fact("Dividend 2026", "€13.50", "4.5 per cent, paid 2 June")}
      ${fact("Member since", "2019", "one member, one vote")}
      <div class="flex flex-wrap items-center gap-5 sm:col-span-2 lg:col-span-1">
        <a class="bg-brand px-6 py-3 font-display text-[13px] font-bold tracking-[0.2em] text-brand-ink outline outline-1 outline-offset-[3px] outline-brand">Download</a>
        <a class="border border-ink px-6 py-3 font-display text-[13px] font-bold tracking-[0.2em]">Transfer</a>
      </div>
    </section>

    <svg aria-hidden="true" class="mt-14 h-5 w-full"><rect width="100%" height="20" fill="url(#wave)"/></svg>

    <div class="mt-12 grid gap-x-16 gap-y-12 lg:grid-cols-[1fr_24rem]">
      <section data-name="Register of dealings" class="min-w-0">
        <h2 class="font-display text-[22px] font-bold tracking-[0.14em]">Register of dealings</h2>
        <table class="mt-5 w-full border-collapse">
          <thead><tr class="border-y border-ink text-left font-display text-[12px] tracking-[0.1em] text-muted sm:tracking-[0.2em]"><th class="py-2 pr-3 font-normal sm:pr-4">Date</th><th class="py-2 pr-3 font-normal sm:pr-4">Dealing</th><th class="hidden py-2 pr-4 text-right font-normal sm:table-cell">Shares</th><th class="py-2 text-right font-normal sm:pr-4">Balance</th><th class="hidden py-2 text-right font-normal sm:table-cell">Folio</th></tr></thead>
          <tbody>
            ${dealing("14 Mar 2019", "Allotted on joining", "+4", "4", "FW 0031177")}
            ${dealing("2 Jun 2021", "Bought at the weir appeal", "+6", "10", "FW 0039820")}
            ${dealing("9 Sep 2023", "Transferred from Mira Hallam", "+4", "14", "FW 0044402")}
            ${dealing("30 Jan 2025", "Withdrawn at par", "−2", "12", "FW 0048213")}
            <tr class="border-t-[3px] border-double border-ink"><td class="py-3"></td><td class="py-3 pr-3 font-display font-bold tracking-[0.12em]">Held today</td><td class="hidden sm:table-cell"></td><td class="py-3 text-right text-[22px] leading-none sm:pr-4">12</td><td class="hidden sm:table-cell"></td></tr>
          </tbody>
        </table>
        <h2 class="mt-12 font-display text-[22px] font-bold tracking-[0.14em]">Dividend, per cent</h2>
        <ul class="relative mt-4 grid h-52 grid-cols-8 gap-x-2 sm:gap-x-6">
          <li aria-hidden="true" class="absolute inset-x-0 bottom-7 border-b border-ink"></li>
          ${bar("2019", 30)}${bar("2020", 32)}${bar("2021", 0)}${bar("2022", 35)}${bar("2023", 38)}${bar("2024", 40)}${bar("2025", 42)}${bar("2026", 45, true)}
        </ul>
      </section>

      <form data-name="Verify a certificate" class="relative min-w-0 self-start border border-ink p-7 outline outline-1 outline-offset-[3px] outline-line">
        <h2 class="font-display text-[22px] font-bold tracking-[0.14em]">Verify a certificate</h2>
        <p class="mt-2 text-muted italic">Both serials on the sheet must agree with the register.</p>
        <label class="mt-5 block"><span class="font-display text-[12px] tracking-[0.22em] text-muted">Serial</span><span class="mt-1 block border border-ink bg-surface px-3 py-2.5 font-mono text-[18px] text-plum outline outline-1 outline-offset-[3px] outline-line">FW 0048213</span></label>
        <label class="mt-4 block"><span class="font-display text-[12px] tracking-[0.22em] text-muted">Folio</span><span class="mt-1 block border border-ink bg-surface px-3 py-2.5 font-mono text-[18px] text-plum">118</span></label>
        <div class="mt-6 flex items-center gap-4">
          <svg viewBox="-500 -500 1000 1000" class="size-14 shrink-0 fill-none" stroke-width="0.900" aria-hidden="true">${seal("stroke-ink")}</svg>
          <p><span class="block font-display text-[13px] font-bold tracking-[0.2em]">Genuine</span><span class="text-muted">Twelve shares, B. Hallam, issued 14 March 2019.</span></p>
        </div>
      </form>
    </div>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
