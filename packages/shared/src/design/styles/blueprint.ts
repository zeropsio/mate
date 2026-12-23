import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Archivo+Narrow:wght@400;500;600;700&family=Red+Hat+Mono:wght@400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.33 0.082 231);
  --color-surface: oklch(0.37 0.084 230);
  --color-ink: oklch(0.975 0.012 215);
  --color-muted: oklch(0.86 0.065 208);
  --color-line: oklch(0.64 0.075 218);
  --color-faint: oklch(0.4 0.08 229);
  --color-brand: oklch(0.87 0.14 82);
  --color-brand-ink: oklch(0.26 0.07 232);
  --font-display: "Archivo Narrow", "Arial Narrow", sans-serif;
  --font-body: "Archivo Narrow", "Arial Narrow", sans-serif;
  --font-mono: "Red Hat Mono", ui-monospace, monospace;
}
@custom-variant light (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.968 0.01 92);
  --color-surface: oklch(0.935 0.014 225);
  --color-ink: oklch(0.34 0.13 257);
  --color-muted: oklch(0.47 0.1 250);
  --color-line: oklch(0.66 0.08 245);
  --color-faint: oklch(0.905 0.022 230);
  --color-brand: oklch(0.56 0.19 30);
  --color-brand-ink: oklch(0.98 0.005 92);
}
`;

const guidance = `Do
- Treat the screen as a drawing sheet: a 2 px ink frame with a 1 px inner frame, zone numbers along its top edge, a faint 24 px grid (faint) on the paper, and a title block of ruled cells (project, sheet, scale, drawn, checked, date, rev) at the bottom right.
- Draw everything as line work in SVG with stroke-ink for objects, stroke-muted for secondary lines (dimensions, axes, furniture) and stroke-line for the least; fills only as hatching (a 45° pattern of stroke-ink lines) for cut walls and solid ink for scale bars.
- Annotate like an architect: dimension lines with 45° ticks and extension lines, measures in millimetres in font-mono (7200, not 7.2 m) inside the drawing, room names in font-display uppercase with the area in m² under them, grid bubbles (1, 2, 3 / A, B) on dash-dot axes.
- Labels are font-display 11 to 13 px uppercase tracked 0.12em in muted; values and prices are font-mono tabular-nums; headings are font-display 600 to 700, uppercase, 28 to 56 px, never wider than one line.
- Controls are ruled cells sharing 1 px borders (grid with gap-px on bg-line, or border-collapse): a choice is a cell, the chosen cell gets a 2 px brand outline.
- Brand is the checker's pencil (amber on the blueprint, red on the whiteprint): the chosen option, a hand loop around the total, one revision note. Nothing else.
- Number things: sheet A-101, notes 1 to 5, revisions A to C with dates, options as K-60 / K-72 / K-84.
- Working pages: fields are line boxes on the grid with the label as a font-mono annotation above; tables become the title block's cells; a page heading stays the size of the title block's name.
Never
- Rounded corners, shadows, gradients, tinted cards or filled buttons other than one brand button.
- Navy: the base is a deep greenish prussian blue; keep the light theme a whiteprint (blue line on off-white), not white UI.
- Solid-filled shapes or icons; a picture is a drawing with a scale, never an illustration.
- Body text in mono; mono is for numbers, codes and notes.
- Centred layouts; drawings sit on the grid with notes and schedules beside them.
- Drawing text below 12 px at the rendered size: on a phone let a drawing pan in an overflow-x-auto box at its own minimum width.`;

const sample = `<!doctype html>
<title>Kettle Cabins, configure a K-72</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper p-3 font-body text-ink antialiased [background-image:linear-gradient(var(--color-faint)_1px,transparent_1px),linear-gradient(90deg,var(--color-faint)_1px,transparent_1px)] [background-size:24px_24px] lg:p-6">
  <div data-name="Sheet" class="border-2 border-ink p-1.5">
    <div class="border border-ink">
      <div data-name="Zones" class="grid grid-cols-4 border-b border-ink font-mono text-[11px] text-muted lg:grid-cols-8">
        <span class="px-2 py-0.5">1</span><span class="border-l border-ink px-2 py-0.5">2</span><span class="border-l border-ink px-2 py-0.5">3</span><span class="border-l border-ink px-2 py-0.5">4</span><span class="hidden border-l border-ink px-2 py-0.5 lg:block">5</span><span class="hidden border-l border-ink px-2 py-0.5 lg:block">6</span><span class="hidden border-l border-ink px-2 py-0.5 lg:block">7</span><span class="hidden border-l border-ink px-2 py-0.5 lg:block">8</span>
      </div>

      <header data-name="Header" class="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-ink px-4 py-4 lg:px-8 lg:py-5">
        <div class="flex items-end gap-3">
          <svg viewBox="0 0 40 32" class="h-8 w-10" aria-hidden="true"><path d="M2 30 V14 L20 3 L38 14 V30 Z M2 30 H38 M14 30 V20 H24 V30" class="fill-none stroke-ink" stroke-width="2" /></svg>
          <div>
            <p class="font-display text-2xl leading-none font-bold tracking-[0.06em] uppercase">Kettle Cabins</p>
            <p class="mt-1 font-display text-[12px] tracking-[0.12em] text-muted uppercase">Prefab cabins · built in Birchholm since 2014</p>
          </div>
        </div>
        <nav class="flex gap-6 font-display text-[13px] tracking-[0.12em] text-muted uppercase"><a>Models</a><a class="text-ink underline underline-offset-4">Configure</a><a>Sites</a><a class="hidden sm:inline">Build slots</a></nav>
      </header>

      <main class="grid grid-cols-1 lg:grid-cols-12">
        <section data-name="Plan" class="border-b border-ink lg:col-span-8 lg:border-r lg:border-b-0">
          <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 pt-6 lg:px-8 lg:pt-8">
            <h1 class="font-display text-[2rem] leading-none font-bold tracking-[0.02em] uppercase lg:text-[3.25rem]">K-72 · Ground floor plan</h1>
            <p class="font-mono text-[13px] text-muted">A-101 · 1:50</p>
          </div>
          <p class="mt-2 px-4 font-display text-[15px] text-muted lg:px-8">7.2 × 3.6 m shell, one sleeping room, shower room, living and kitchen under one roof.</p>
          <div class="mt-4 overflow-x-auto px-4 pb-2 lg:px-8">
            <svg viewBox="-125 -135 990 765" class="block h-auto w-full min-w-[620px]" role="img" aria-label="Floor plan of the K-72 cabin with dimensions">
              <defs><pattern id="kc-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" class="stroke-ink" stroke-width="1.2" /></pattern></defs>
              <g class="fill-none stroke-muted" stroke-width="1" stroke-dasharray="26 6 4 6"><path d="M10 -84 V575 M425 -84 V575 M710 -84 V575 M-84 10 H790 M-84 350 H790" /></g>
              <g class="font-mono fill-muted" font-size="15" text-anchor="middle"><g class="fill-paper stroke-muted" stroke-width="1.2"><circle cx="10" cy="-102" r="17" /><circle cx="425" cy="-102" r="17" /><circle cx="710" cy="-102" r="17" /><circle cx="-102" cy="10" r="17" /><circle cx="-102" cy="350" r="17" /></g><text x="10" y="-97">1</text><text x="425" y="-97">2</text><text x="710" y="-97">3</text><text x="-102" y="15">A</text><text x="-102" y="355">B</text></g>

              <g class="fill-none stroke-line" stroke-width="1"><rect x="0" y="360" width="425" height="180" stroke-dasharray="9 6" /><path d="M0 390 H425 M0 420 H425 M0 450 H425 M0 480 H425 M0 510 H425" /></g>

              <g class="stroke-ink" fill="url(#kc-hatch)" stroke-width="2">
                <rect x="0" y="0" width="80" height="20" /><rect x="280" y="0" width="220" height="20" /><rect x="640" y="0" width="80" height="20" />
                <rect x="0" y="340" width="120" height="20" /><rect x="210" y="340" width="50" height="20" /><rect x="400" y="340" width="140" height="20" /><rect x="600" y="340" width="120" height="20" />
                <rect x="0" y="20" width="20" height="100" /><rect x="0" y="240" width="20" height="100" /><rect x="700" y="20" width="20" height="320" />
                <rect x="420" y="20" width="10" height="90" /><rect x="420" y="190" width="10" height="60" /><rect x="420" y="320" width="10" height="20" /><rect x="430" y="220" width="270" height="10" />
              </g>
              <g class="fill-none stroke-ink" stroke-width="1.2"><path d="M80 0 H280 M80 10 H280 M80 20 H280 M500 0 H640 M500 10 H640 M500 20 H640 M260 340 H400 M260 350 H400 M260 360 H400 M540 340 H600 M540 350 H600 M540 360 H600 M0 120 V240 M10 120 V240 M20 120 V240" /></g>
              <g class="fill-none stroke-ink" stroke-width="1.6"><path d="M120 340 V250 M430 110 H510 M430 250 H500" /></g>
              <g class="fill-none stroke-muted" stroke-width="1" stroke-dasharray="4 4"><path d="M210 340 A90 90 0 0 0 120 250 M430 190 A80 80 0 0 0 510 110 M430 320 A70 70 0 0 0 500 250" /></g>

              <g class="fill-none stroke-muted" stroke-width="1.2">
                <rect x="290" y="20" width="130" height="60" /><rect x="302" y="30" width="38" height="40" rx="5" /><circle cx="370" cy="38" r="9" /><circle cx="398" cy="38" r="9" /><circle cx="370" cy="62" r="9" /><circle cx="398" cy="62" r="9" />
                <rect x="24" y="150" width="72" height="180" /><path d="M40 150 V330" />
                <circle cx="318" cy="248" r="32" /><rect x="264" y="236" width="22" height="24" /><rect x="350" y="236" width="22" height="24" />
                <rect x="550" y="20" width="146" height="200" /><rect x="560" y="28" width="58" height="30" /><rect x="628" y="28" width="58" height="30" /><path d="M550 80 H696" />
                <rect x="520" y="230" width="58" height="34" /><circle cx="549" cy="247" r="11" />
                <rect x="520" y="322" width="36" height="18" /><ellipse cx="538" cy="302" rx="14" ry="20" />
                <rect x="620" y="230" width="80" height="110" /><path d="M620 230 L700 340 M700 230 L620 340" />
              </g>

              <g class="fill-ink font-display" font-size="19" font-weight="600" letter-spacing="1.5" text-anchor="middle"><text x="205" y="150">LIVING · KITCHEN</text><text x="490" y="56">SLEEP</text><text x="560" y="294" text-anchor="start">BATH</text><text x="212" y="440">DECK · OPTION</text></g>
              <g class="fill-muted font-mono" font-size="15" text-anchor="middle"><text x="205" y="172">12.8 m²</text><text x="490" y="78">5.4 m²</text><text x="560" y="314" text-anchor="start">3.0 m²</text><text x="212" y="462">7.7 m²</text></g>

              <g class="fill-none stroke-muted" stroke-width="1"><path d="M0 -8 V-78 M720 -8 V-78 M425 -8 V-50 M-8 0 H-78 M-8 360 H-78 M-8 540 H-78 M728 0 H778 M728 225 H778 M728 360 H778" /></g>
              <g class="fill-none stroke-ink" stroke-width="1.2"><path d="M-10 -40 H730 M-10 -68 H730 M-45 -10 V550 M765 -10 V370" /></g>
              <g class="fill-none stroke-ink" stroke-width="2.4"><path d="M-7 -33 L7 -47 M418 -33 L432 -47 M713 -33 L727 -47 M-7 -61 L7 -75 M713 -61 L727 -75 M-52 7 L-38 -7 M-52 367 L-38 353 M-52 547 L-38 533 M758 7 L772 -7 M758 232 L772 218 M758 367 L772 353" /></g>
              <g class="fill-ink font-mono" font-size="15" text-anchor="middle"><text x="212" y="-47">4250</text><text x="572" y="-47">2950</text><text x="360" y="-75">7200</text><text transform="translate(-53 180) rotate(-90)">3600</text><text transform="translate(-53 450) rotate(-90)">1800</text><text transform="translate(757 112) rotate(-90)">2250</text><text transform="translate(757 292) rotate(-90)">1350</text></g>

              <g transform="translate(805 480)"><circle r="24" class="fill-none stroke-ink" stroke-width="1.2" /><path d="M0 -20 L9 14 L0 7 L-9 14 Z" class="fill-ink" /><text y="-32" text-anchor="middle" class="fill-ink font-display" font-size="15" font-weight="600">N</text></g>
              <g transform="translate(0 585)"><rect width="100" height="9" class="fill-ink" /><rect x="100" width="100" height="9" class="fill-none stroke-ink" stroke-width="1.2" /><rect x="200" width="100" height="9" class="fill-ink" /><g class="fill-muted font-mono" font-size="14" text-anchor="middle"><text x="0" y="30">0</text><text x="100" y="30">1</text><text x="200" y="30">2</text><text x="300" y="30">3 m</text></g></g>
            </svg>
          </div>
          <p class="px-4 pb-3 font-mono text-[12px] text-muted lg:hidden">Drag to pan the drawing →</p>
          <div data-name="Legend" class="flex flex-wrap gap-x-8 gap-y-3 border-t border-ink px-4 py-4 font-display text-[12px] tracking-[0.12em] text-muted uppercase lg:px-8">
            <span class="flex items-center gap-2"><svg viewBox="0 0 28 14" class="h-3.5 w-7"><rect x="1" y="1" width="26" height="12" fill="url(#kc-hatch)" class="stroke-ink" stroke-width="1.5" /></svg>Cut wall, 200 timber frame</span>
            <span class="flex items-center gap-2"><svg viewBox="0 0 28 14" class="h-3.5 w-7"><path d="M1 3 H27 M1 7 H27 M1 11 H27" class="stroke-ink" stroke-width="1.2" /></svg>Window, triple glazed</span>
            <span class="flex items-center gap-2"><svg viewBox="0 0 28 14" class="h-3.5 w-7"><rect x="1" y="1" width="26" height="12" class="fill-none stroke-line" stroke-width="1.5" stroke-dasharray="4 3" /></svg>Option, not in price</span>
            <span class="font-mono tracking-normal normal-case">Net 21.2 m² · gross 25.9 m²</span>
          </div>
          <div data-name="Openings schedule" class="border-t border-ink px-4 py-6 lg:px-8">
            <div class="flex items-baseline justify-between gap-4">
              <h2 class="font-display text-[12px] font-semibold tracking-[0.12em] text-muted uppercase">Openings schedule</h2>
              <p class="font-mono text-[12px] text-muted">8 openings · U 0.8 glazing</p>
            </div>
            <div class="mt-3 overflow-x-auto">
              <table class="w-full min-w-[540px] border-collapse font-display text-[15px] [&_td]:border [&_td]:border-line [&_td]:px-3 [&_td]:py-1.5 [&_th]:border [&_th]:border-line [&_th]:px-3 [&_th]:py-1.5">
                <thead class="text-left text-[11px] tracking-[0.12em] text-muted uppercase"><tr><th class="font-semibold">Mark</th><th class="font-semibold">Where</th><th class="font-semibold">Type</th><th class="text-right font-semibold">W × H, mm</th></tr></thead>
                <tbody>
                <tr><td class="font-semibold">D1</td><td>Entrance, south</td><td class="text-muted">Solid larch, oak sill</td><td class="text-right font-mono tabular-nums">900 × 2100</td></tr>
                <tr><td class="font-semibold">D2</td><td>Sleep</td><td class="text-muted">Ledged larch</td><td class="text-right font-mono tabular-nums">800 × 2000</td></tr>
                <tr><td class="font-semibold">D3</td><td>Bath</td><td class="text-muted">Ledged larch, vent</td><td class="text-right font-mono tabular-nums">700 × 2000</td></tr>
                <tr><td class="font-semibold">W1</td><td>Living, north</td><td class="text-muted">Fixed + tilt</td><td class="text-right font-mono tabular-nums">2000 × 1200</td></tr>
                <tr><td class="font-semibold">W2</td><td>Living, south</td><td class="text-muted">Lift-and-slide to deck</td><td class="text-right font-mono tabular-nums">1400 × 2100</td></tr>
                <tr><td class="font-semibold">W3</td><td>Living, west</td><td class="text-muted">Casement</td><td class="text-right font-mono tabular-nums">1200 × 1200</td></tr>
                <tr><td class="font-semibold">W4</td><td>Sleep, north</td><td class="text-muted">Casement</td><td class="text-right font-mono tabular-nums">1400 × 900</td></tr>
                <tr><td class="font-semibold">W5</td><td>Bath, south</td><td class="text-muted">Tilt, obscured</td><td class="text-right font-mono tabular-nums">600 × 600</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <aside data-name="Options" class="lg:col-span-4">
          <div class="border-b border-ink px-4 py-6 lg:px-6">
            <h2 class="font-display text-[12px] font-semibold tracking-[0.12em] text-muted uppercase">01 · Length</h2>
            <div class="mt-3 grid grid-cols-3 gap-px border border-line bg-line">
              <button class="bg-paper px-2 py-3 text-left"><span class="block font-mono text-xl">6.0</span><span class="block font-display text-[12px] tracking-[0.08em] text-muted uppercase">K-60</span><span class="block font-mono text-[12px] text-muted">21.6 m²</span></button>
              <button class="bg-paper px-2 py-3 text-left outline-2 -outline-offset-2 outline-brand"><span class="block font-mono text-xl">7.2</span><span class="block font-display text-[12px] tracking-[0.08em] text-muted uppercase">K-72</span><span class="block font-mono text-[12px] text-muted">25.9 m²</span></button>
              <button class="bg-paper px-2 py-3 text-left"><span class="block font-mono text-xl">8.4</span><span class="block font-display text-[12px] tracking-[0.08em] text-muted uppercase">K-84</span><span class="block font-mono text-[12px] text-muted">30.2 m²</span></button>
            </div>
          </div>

          <div class="border-b border-ink px-4 py-6 lg:px-6">
            <h2 class="font-display text-[12px] font-semibold tracking-[0.12em] text-muted uppercase">02 · Roof pitch</h2>
            <svg viewBox="0 0 420 250" class="mt-3 block h-auto w-full" role="img" aria-label="Gable end elevation with a 35 degree roof">
              <path d="M0 226 H420" class="stroke-ink" stroke-width="1.6" />
              <g class="fill-none stroke-ink" stroke-width="1.6"><path d="M60 226 V120 H360 V226 M44 131 L210 15 L376 131" /></g>
              <g class="stroke-line" stroke-width="1"><path d="M76 124 V226 M92 113 V226 M108 102 V226 M124 91 V226 M140 80 V226 M156 68 V226 M172 57 V226 M188 46 V226 M204 35 V226 M220 36 V226 M236 47 V226 M252 58 V226 M268 69 V226 M284 80 V226 M300 91 V226 M316 102 V226 M332 113 V226 M348 124 V226" /></g>
              <rect x="180" y="130" width="60" height="50" class="fill-paper stroke-ink" stroke-width="1.4" />
              <path d="M110 120 A50 50 0 0 0 101 91" class="fill-none stroke-brand" stroke-width="1.6" />
              <rect x="112" y="92" width="38" height="18" class="fill-paper" /><text x="114" y="106" class="fill-brand font-mono" font-size="15">35°</text>
              <g class="stroke-ink" stroke-width="1"><path d="M396 15 V226 M384 15 H404" /></g>
              <text transform="translate(410 122) rotate(-90)" text-anchor="middle" class="fill-muted font-mono" font-size="13">3960 to ridge</text>
            </svg>
            <div class="mt-3 grid grid-cols-3 gap-px border border-line bg-line font-mono text-[15px]">
              <button class="bg-paper py-2">15°</button><button class="bg-paper py-2 outline-2 -outline-offset-2 outline-brand">35°</button><button class="bg-paper py-2">45°</button>
            </div>
            <p class="mt-2 font-display text-[13px] text-muted">35° sheds snow and leaves 1.4 m of loft over the sleeping room.</p>
          </div>

          <div class="border-b border-ink px-4 py-6 lg:px-6">
            <h2 class="font-display text-[12px] font-semibold tracking-[0.12em] text-muted uppercase">03 · Cladding</h2>
            <ul class="mt-3 grid gap-px border border-line bg-line">
              <li class="flex items-center gap-3 bg-paper px-3 py-2.5"><svg viewBox="0 0 40 26" class="h-6 w-10 shrink-0"><rect x="1" y="1" width="38" height="24" class="fill-none stroke-ink" stroke-width="1.2" /><path d="M10 1 V25 M20 1 V25 M30 1 V25" class="stroke-muted" stroke-width="1" /></svg><span class="flex-1 font-display text-[16px]">Larch board, untreated</span><span class="font-mono text-[13px] text-muted">incl.</span></li>
              <li class="flex items-center gap-3 bg-paper px-3 py-2.5 outline-2 -outline-offset-2 outline-brand"><svg viewBox="0 0 40 26" class="h-6 w-10 shrink-0"><rect x="1" y="1" width="38" height="24" fill="url(#kc-hatch)" class="stroke-ink" stroke-width="1.2" /></svg><span class="flex-1 font-display text-[16px]">Charred larch, shou sugi ban</span><span class="font-mono text-[13px]">+3,400</span></li>
              <li class="flex items-center gap-3 bg-paper px-3 py-2.5"><svg viewBox="0 0 40 26" class="h-6 w-10 shrink-0"><rect x="1" y="1" width="38" height="24" class="fill-none stroke-ink" stroke-width="1.2" /><path d="M8 1 V25 M9.5 1 V25 M20 1 V25 M21.5 1 V25 M32 1 V25 M33.5 1 V25" class="stroke-muted" stroke-width="1" /></svg><span class="flex-1 font-display text-[16px]">Standing-seam steel</span><span class="font-mono text-[13px] text-muted">+5,100</span></li>
            </ul>
            <label class="mt-4 flex items-center gap-3 font-display text-[16px]"><svg viewBox="0 0 18 18" class="size-[18px] shrink-0"><rect x="1" y="1" width="16" height="16" class="fill-none stroke-ink" stroke-width="1.5" /><path d="M4 4 L14 14 M14 4 L4 14" class="stroke-brand" stroke-width="2" /></svg>Front deck, 4.25 × 1.8 m, larch<span class="ml-auto font-mono text-[13px]">+4,200</span></label>
          </div>

          <div data-name="Price" class="px-4 py-6 lg:px-6">
            <h2 class="font-display text-[12px] font-semibold tracking-[0.12em] text-muted uppercase">Price schedule · EUR incl. VAT</h2>
            <table class="mt-3 w-full font-mono text-[14px]">
              <tbody class="[&_td]:border-b [&_td]:border-line [&_td]:py-1.5">
                <tr><td>K-72 shell, 7.2 m</td><td class="text-right tabular-nums">41,600</td></tr>
                <tr><td>Roof 35°</td><td class="text-right tabular-nums">1,900</td></tr>
                <tr><td>Charred larch</td><td class="text-right tabular-nums">3,400</td></tr>
                <tr><td>Front deck</td><td class="text-right tabular-nums">4,200</td></tr>
                <tr><td>Delivery + crane, ≤ 120 km</td><td class="text-right tabular-nums">1,850</td></tr>
              </tbody>
            </table>
            <div class="mt-4 flex items-baseline justify-between">
              <span class="font-display text-[13px] font-semibold tracking-[0.12em] uppercase">Total</span>
              <span class="relative px-3 font-mono text-[2rem] leading-none font-medium tabular-nums">52,950<svg viewBox="0 0 200 70" preserveAspectRatio="none" class="pointer-events-none absolute -inset-x-1 -inset-y-3 h-[calc(100%+1.5rem)] w-[calc(100%+0.5rem)]" aria-hidden="true"><path d="M30 8 C90 0 178 4 192 28 C202 50 150 66 92 64 C34 62 2 52 6 32 C9 16 40 9 70 7" class="fill-none stroke-brand" stroke-width="2" /></svg></span>
            </div>
            <button class="mt-6 w-full bg-brand py-3.5 font-display text-[15px] font-bold tracking-[0.12em] text-brand-ink uppercase">Reserve a build slot · €500 deposit</button>
            <p class="mt-2 font-display text-[13px] text-muted">Next free slot: week 14, 2027. Deposit returned in full until the frame is cut.</p>
          </div>
        </aside>
      </main>

      <footer data-name="Title block" class="grid grid-cols-1 border-t border-ink lg:grid-cols-12">
        <div class="border-b border-ink px-4 py-4 lg:col-span-5 lg:border-r lg:border-b-0 lg:px-8">
          <p class="font-display text-[12px] font-semibold tracking-[0.12em] text-muted uppercase">Notes</p>
          <ol class="mt-2 list-inside list-decimal space-y-1 font-mono text-[13px] leading-snug">
            <li>Dimensions in millimetres, to outside of frame.</li>
            <li>Do not scale from this drawing.</li>
            <li>Foundation: 8 ground screws, no concrete.</li>
            <li class="text-brand">Rev C: bath door now swings in, 23.12.2026.</li>
          </ol>
        </div>
        <dl class="grid grid-cols-2 font-display text-[15px] sm:grid-cols-4 lg:col-span-7 [&>div]:border-b [&>div]:border-ink [&>div]:px-3 [&>div]:py-2 [&>div]:sm:border-l">
          <div class="col-span-2"><dt class="text-[11px] tracking-[0.12em] text-muted uppercase">Project</dt><dd class="font-semibold uppercase">K-72 cabin · Plot 14, Harrow Fell</dd></div>
          <div class="col-span-2"><dt class="text-[11px] tracking-[0.12em] text-muted uppercase">Drawing</dt><dd class="font-semibold uppercase">Ground floor plan</dd></div>
          <div><dt class="text-[11px] tracking-[0.12em] text-muted uppercase">Sheet</dt><dd class="font-mono">A-101</dd></div>
          <div><dt class="text-[11px] tracking-[0.12em] text-muted uppercase">Scale</dt><dd class="font-mono">1:50 @ A3</dd></div>
          <div><dt class="text-[11px] tracking-[0.12em] text-muted uppercase">Drawn / checked</dt><dd class="font-mono">RI / PS</dd></div>
          <div><dt class="text-[11px] tracking-[0.12em] text-muted uppercase">Date · rev</dt><dd class="font-mono">23.12.2026 · <span class="text-brand">C</span></dd></div>
        </dl>
      </footer>
    </div>
  </div>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
