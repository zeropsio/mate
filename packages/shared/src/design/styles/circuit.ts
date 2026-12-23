import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=Saira+Semi+Condensed:wght@400;500;600;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.33 0.085 158);
  --color-surface: oklch(0.285 0.075 160);
  --color-ink: oklch(0.97 0.012 150);
  --color-muted: oklch(0.84 0.045 155);
  --color-line: oklch(0.62 0.07 156);
  --color-brand: oklch(0.82 0.13 86);
  --color-brand-ink: oklch(0.24 0.05 95);
  --color-trace: oklch(0.42 0.1 156);
  --color-led: oklch(0.72 0.21 28);
  --font-display: "Saira Semi Condensed", "Arial Narrow", system-ui, sans-serif;
  --font-body: "Saira Semi Condensed", "Arial Narrow", system-ui, sans-serif;
  --font-mono: "Share Tech Mono", ui-monospace, monospace;
}
@custom-variant light (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.955 0.006 150);
  --color-surface: oklch(0.985 0.003 150);
  --color-ink: oklch(0.2 0.012 160);
  --color-muted: oklch(0.42 0.015 160);
  --color-line: oklch(0.62 0.012 160);
  --color-brand: oklch(0.78 0.13 86);
  --color-brand-ink: oklch(0.22 0.045 95);
  --color-trace: oklch(0.88 0.012 150);
  --color-led: oklch(0.6 0.22 28);
}
`;

const guidance = `Do
- The page is a board: solder-mask green as the ground (night-first; the light theme is a white-mask board with black silkscreen), nothing floats on it and nothing has a shadow.
- The signature: gold traces, 3 px wide, run between the page's blocks and join them. They turn only at 45 degrees, start and end on a pad or a via (a gold ring around a hole in the ground colour), and never cross.
- Words are silkscreen: Share Tech Mono, uppercase, 12 to 13 px for labels and reference designators (U1, R12, C7, J2, TP3); every block carries its designator on its outline, top left. Saira Semi Condensed for headings (600, up to 92 px) and running text (17 px).
- A panel is a keep-out area: a 1.5 px silkscreen outline, 2 px corners, on the darker ground, with a gold pad where a trace reaches it.
- Gold is copper left bare: pads, vias, edge fingers, the one main button (a gold pad with a drilled hole at its left), a filled step. Never gold words on the light theme.
- Components are drawn as footprints, in outline: an IC with its pins and a pin-1 dot, two-pad resistors, a crystal, round pots. One red LED marks what is on.
- Working pages: a form field is a keep-out with its designator as the label and a 1.5 px outline that turns gold on focus; a table is a bill of materials, designators in the first column in mono, hairlines in the line colour, figures tabular; charts are traces: 3 px gold lines with vias at the points, never filled areas.
Never
- A curve in a trace, a right-angle turn, a gradient, a rounded card, or an icon set: a mark is a footprint or a designator.
- Red for anything but one lit LED or a fault.`;

/** A via: a gold ring around a hole. */
const via = (more = "") =>
  `<i class="block size-[13px] rounded-full border-[4px] border-brand bg-paper ${more}" aria-hidden="true"></i>`;

/** A keep-out area with its designator on the outline. */
const area = (ref: string, label: string, body: string, more = "") =>
  `<section class="relative border-[1.5px] border-ink bg-surface rounded-[2px] p-6 pt-8 ${more}"><p class="absolute -top-[9px] left-4 bg-paper px-2 font-mono text-[13px] leading-[18px] uppercase"><span class="text-brand light:text-ink">${ref}</span> · ${label}</p>${body}</section>`;

const leds = Array.from({ length: 8 }, (_, i) => {
  const x = 150 + i * 40;
  const pin = 238 + i * 12;
  const on = i === 2;
  return `<path class="fill-none stroke-brand" stroke-width="3" d="M${x} 58V70L${pin} ${70 + Math.abs(pin - x)}V190"/><rect x="${x - 9}" y="34" width="18" height="12" rx="1" class="${on ? "fill-led stroke-led" : "fill-none stroke-ink"}" stroke-width="1.5"/><rect x="${x - 5}" y="26" width="10" height="6" class="fill-brand"/><rect x="${x - 5}" y="48" width="10" height="10" class="fill-brand"/><text x="${x}" y="19" text-anchor="middle" class="fill-ink font-mono text-[10px]">D${i + 1}</text>`;
}).join("");

const pins = [
  ...Array.from(
    { length: 8 },
    (_, i) =>
      `<rect x="${234 + i * 12}" y="180" width="8" height="12" class="fill-brand"/><rect x="${234 + i * 12}" y="288" width="8" height="12" class="fill-brand"/>`,
  ),
  ...Array.from(
    { length: 8 },
    (_, i) =>
      `<rect x="214" y="${196 + i * 12}" width="12" height="8" class="fill-brand"/><rect x="334" y="${196 + i * 12}" width="12" height="8" class="fill-brand"/>`,
  ),
].join("");

const resistors = Array.from({ length: 4 }, (_, i) => {
  const x = 250 + i * 24;
  return `<path class="fill-none stroke-brand" stroke-width="3" d="M${x} 300V322M${x} 352V366L${x + 16} 382H456"/><rect x="${x - 7}" y="324" width="14" height="26" rx="1" class="fill-none stroke-ink" stroke-width="1.5"/><rect x="${x - 5}" y="320" width="10" height="8" class="fill-brand"/><rect x="${x - 5}" y="346" width="10" height="8" class="fill-brand"/>`;
}).join("");

const board = `<svg viewBox="0 0 560 420" class="w-full" role="img" aria-label="The Wren 8 board: eight step lights, a controller, two knobs and an output jack">
  <defs><pattern id="pour" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" class="stroke-trace" stroke-width="2.5"/></pattern></defs>
  <rect x="1" y="1" width="558" height="418" rx="12" class="fill-surface stroke-line" stroke-width="2"/>
  <rect x="24" y="24" width="512" height="372" rx="4" fill="url(#pour)" opacity="0.55"/>
  <path class="fill-none stroke-trace" stroke-width="5" d="M40 110H96L132 146V180M520 96H470L440 126V250L470 280H520M40 392H150"/>
  ${[
    [22, 22],
    [538, 22],
    [22, 398],
    [538, 398],
  ]
    .map(
      ([x, y]) =>
        `<circle cx="${x}" cy="${y}" r="9" class="fill-paper stroke-brand" stroke-width="4"/>`,
    )
    .join("")}
  ${leds}
  <rect x="226" y="192" width="108" height="96" rx="2" class="fill-surface stroke-ink" stroke-width="1.5"/>
  <circle cx="238" cy="204" r="3" class="fill-ink"/>
  ${pins}
  <text x="280" y="236" text-anchor="middle" class="fill-ink font-mono text-[13px]">U1</text>
  <text x="280" y="254" text-anchor="middle" class="fill-muted font-mono text-[10px]">FW-M0 · 32 PIN</text>
  <path class="fill-none stroke-brand" stroke-width="3" d="M214 212H170L132 250H116M214 248H190L132 306V318L120 330H116"/>
  ${[250, 330].map((y, i) => `<circle cx="84" cy="${y}" r="26" class="fill-surface stroke-ink" stroke-width="1.5"/><circle cx="84" cy="${y}" r="12" class="fill-none stroke-ink" stroke-width="1.5"/><path d="M84 ${y}l${i === 0 ? "7 -9" : "-9 -6"}" class="stroke-ink" stroke-width="2.5" stroke-linecap="round"/><circle cx="114" cy="${y}" r="5" class="fill-brand"/><text x="44" y="${y - 22}" class="fill-ink font-mono text-[10px]">RV${i + 1}</text>`).join("")}
  <text x="58" y="372" class="fill-muted font-mono text-[10px]">TEMPO · SWING</text>
  <path class="fill-none stroke-brand" stroke-width="3" d="M346 200H398M346 224H398"/>
  <rect x="392" y="188" width="34" height="48" rx="12" class="fill-surface stroke-ink" stroke-width="1.5"/>
  <circle cx="409" cy="200" r="5" class="fill-brand"/><circle cx="409" cy="224" r="5" class="fill-brand"/>
  <text x="434" y="208" class="fill-ink font-mono text-[10px]">Y1</text><text x="434" y="222" class="fill-muted font-mono text-[10px]">16 MHZ</text>
  ${resistors}
  <text x="340" y="341" class="fill-ink font-mono text-[10px]">R1–R4</text>
  <rect x="452" y="330" width="76" height="56" rx="2" class="fill-surface stroke-ink" stroke-width="1.5"/>
  <circle cx="490" cy="358" r="13" class="fill-paper stroke-brand" stroke-width="5"/>
  <text x="490" y="322" text-anchor="middle" class="fill-ink font-mono text-[10px]">J1 · OUT</text>
  <rect x="452" y="377" width="12" height="10" class="fill-brand"/>
  <text x="40" y="62" class="fill-ink font-mono text-[13px]">WREN 8</text><text x="40" y="78" class="fill-muted font-mono text-[10px]">REV C</text>
  <path class="fill-none stroke-brand" stroke-width="3" d="M214 272H201.33L177.33 296V402M214 284H208L196 296V402M238 300V312L214.67 335.33V402"/>
  ${[177.33, 196, 214.67].map((x) => `<rect x="${x - 4}" y="400" width="8" height="19" class="fill-brand"/>`).join("")}
  <text x="232" y="413" class="fill-ink font-mono text-[10px]">J3 · EXPANSION</text>
</svg>`;

/** The routing channel between two rows of blocks, drawn for the 1200 px column. */
const channel = (d: string, ends: ReadonlyArray<readonly [number, number]>) =>
  `<svg viewBox="0 0 1200 96" class="relative z-10 hidden h-24 w-full overflow-visible lg:block" aria-hidden="true"><path class="fill-none stroke-brand" stroke-width="3" d="${d}"/>${ends.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" class="fill-paper stroke-brand" stroke-width="4"/>`).join("")}</svg><div class="mx-auto h-10 w-[3px] bg-brand lg:hidden" aria-hidden="true"></div>`;

const part = (ref: string, name: string, value: string, qty: string, note = "") =>
  `<tr class="border-t border-line/60"><td class="py-2.5 pr-4 font-mono text-[13px] text-brand light:text-ink">${ref}</td><td class="py-2.5 pr-4">${name}${note === "" ? "" : `<span class="block text-[14px] text-muted">${note}</span>`}</td><td class="py-2.5 pr-4 font-mono text-[14px] whitespace-nowrap">${value}</td><td class="py-2.5 text-right font-mono text-[14px] tabular-nums">${qty}</td></tr>`;

const step = (n: number, title: string, text: string, time: string, done = false) =>
  `<li class="grid grid-cols-[2.25rem_1fr_auto] items-start gap-4"><span class="grid size-9 place-items-center rounded-full font-mono text-[15px] ${done ? "bg-brand text-brand-ink" : "border-[4px] border-brand text-ink"}">${n}</span><p><span class="block text-[18px] font-semibold">${title}</span><span class="block text-[15px] text-muted">${text}</span></p><span class="pt-1 font-mono text-[13px] text-muted uppercase">${time}</span></li>`;

const sample = `<!doctype html>
<title>Wren 8 kit</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[17px] text-ink">
  <div class="mx-auto max-w-[1264px] px-5 lg:px-8">
    <header data-name="Header" class="flex flex-wrap items-center gap-x-8 gap-y-3 border-b-[1.5px] border-ink py-5">
      <p class="flex items-center gap-3 font-mono text-[14px] tracking-[0.08em] uppercase">${via()}Fernwood Instruments</p>
      <nav class="flex flex-wrap gap-x-6 gap-y-1 font-mono text-[13px] uppercase"><a><span class="text-muted">TP1</span> Kits</a><a><span class="text-muted">TP2</span> Build guides</a><a><span class="text-muted">TP3</span> Schematics</a><a><span class="text-muted">TP4</span> Workshop days</a></nav>
      <p class="ml-auto font-mono text-[13px] text-muted uppercase">Rev C · 11/2026</p>
    </header>

    <section data-name="Hero" class="grid items-center gap-x-10 gap-y-10 pt-12 lg:grid-cols-[1fr_600px] lg:gap-14 lg:pt-14">
      <div>
        <p class="font-mono text-[13px] tracking-[0.08em] uppercase"><span class="text-brand light:text-ink">KIT-08</span> · Solder it yourself · 42 parts</p>
        <h1 class="mt-4 font-display text-[56px] leading-[0.92] font-semibold tracking-[-0.01em] lg:text-[92px]">Wren 8, an eight-step sequencer.</h1>
        <p class="mt-6 max-w-[32rem] text-[19px] leading-snug text-muted">One controller, eight lights, two knobs and a jack. Every part goes through the board, so a first-time solderer finishes it in an afternoon and plays it that evening.</p>
        <div class="mt-8 flex flex-wrap items-center gap-4">
          <a class="flex items-center gap-3 rounded-[4px] bg-brand py-3 pr-6 pl-4 text-[17px] font-semibold text-brand-ink"><i class="block size-3 rounded-full bg-paper" aria-hidden="true"></i>Order the kit · €64</a>
          <a class="rounded-[4px] border-[1.5px] border-ink px-5 py-3 text-[17px] font-medium">Read the build guide</a>
        </div>
        <p class="mt-5 flex items-center gap-2 font-mono text-[13px] text-muted uppercase"><i class="block size-2.5 rounded-full bg-led" aria-hidden="true"></i>In stock · 212 kits · ships Thursday</p>
      </div>
      <div class="flex flex-col lg:self-stretch"><div class="my-auto">${board}</div><div class="ml-[188.5px] hidden w-[43px] flex-1 bg-[image:linear-gradient(90deg,var(--color-brand)_3px,transparent_3px)] bg-[length:20px_100%] lg:block" aria-hidden="true"></div></div>
    </section>

    ${channel(
      "M790 0V16L766 40H324L300 64V96M810 0V40L798 52H720L708 64V96M830 0V16L854 40H1092L1116 64V96",
      [
        [300, 96],
        [708, 96],
        [1116, 96],
      ],
    )}

    <div data-name="Blocks" class="grid gap-x-6 gap-y-10 lg:grid-cols-3">
      ${area("U1", "The controller", `<p class="font-display text-[44px] leading-none font-semibold">32 pins</p><p class="mt-3 text-muted">Comes with the sequencer already written to it. A six-pin header lets you write your own.</p>`)}
      ${area("D1–D8", "The steps", `<p class="font-display text-[44px] leading-none font-semibold">8 lights</p><div class="mt-4 flex gap-2" aria-hidden="true">${Array.from({ length: 8 }, (_, i) => `<i class="block h-3 flex-1 rounded-[1px] ${i === 2 ? "bg-led" : "border-[1.5px] border-ink"}"></i>`).join("")}</div><p class="mt-3 text-muted">Press a step to arm it. The lit one is where the pattern is now.</p>`)}
      ${area("J1 · J2", "Out and power", `<p class="font-display text-[44px] leading-none font-semibold">5 V, 40 mA</p><p class="mt-3 text-muted">A 3.5 mm output that drives headphones. Power from any USB-C lead.</p>`)}
    </div>

    ${channel("M300 0V96M708 0V24L684 48H324L300 72M1116 0V96", [
      [300, 0],
      [708, 0],
      [1116, 0],
      [300, 96],
      [1116, 96],
    ])}

    <div data-name="Build" class="grid gap-x-6 gap-y-10 pb-16 lg:grid-cols-[1fr_420px]">
      ${area(
        "BOM",
        "What is in the bag",
        `<table class="w-full text-left text-[16px]"><thead><tr class="font-mono text-[12px] text-muted uppercase"><th class="pb-2 font-normal">Ref</th><th class="pb-2 font-normal">Part</th><th class="pb-2 font-normal">Value</th><th class="pb-2 text-right font-normal">Qty</th></tr></thead><tbody>
        ${part("U1", "Controller, in a socket", "FW-M0", "1", "Notch to the left, dot at pin 1")}
        ${part("D1–D8", "Step light, red", "3 mm", "8", "Long leg in the square pad")}
        ${part("R1–R8", "Resistor", "10 kΩ", "8")}
        ${part("R9–R16", "Resistor", "330 Ω", "8")}
        ${part("C1–C4", "Capacitor", "100 nF", "4")}
        ${part("RV1 RV2", "Knob, tempo and swing", "10 kΩ lin", "2")}
        ${part("SW1–SW8", "Step switch", "6 mm", "8")}
        ${part("Y1", "Crystal", "16 MHz", "1")}
        ${part("J1 J2", "Jack and USB-C socket", "—", "2")}
      </tbody><tfoot><tr class="border-t-[1.5px] border-ink"><td class="pt-3 font-mono text-[13px] uppercase" colspan="3">In the bag, with solder for all of it</td><td class="pt-3 text-right font-mono text-[14px] tabular-nums">42</td></tr></tfoot></table>`,
      )}
      <div class="grid content-start gap-10">
        ${area(
          "SEQ",
          "Solder in this order",
          `<ol class="grid gap-5">
          ${step(1, "Resistors", "Flat on the board, any way round.", "20 min", true)}
          ${step(2, "Socket and crystal", "Match the notch to the outline.", "10 min", true)}
          ${step(3, "Lights", "Long leg, square pad. Check twice.", "25 min")}
          ${step(4, "Knobs, jack, power", "The tall parts go last.", "15 min")}
        </ol>`,
        )}
        ${area("TP9", "Stuck?", `<p class="text-muted">Workshop days at the Fernwood bench, first Saturday of the month. Bring the board, we bring the irons.</p><a class="mt-4 inline-block border-b-[1.5px] border-brand font-medium">Book a bench seat</a>`)}
      </div>
    </div>
  </div>
  <footer data-name="Edge" class="border-t-[1.5px] border-ink bg-surface">
    <div class="mx-auto flex max-w-[1264px] flex-wrap items-center justify-between gap-x-8 gap-y-2 px-5 py-5 font-mono text-[13px] text-muted uppercase lg:px-8"><p>Fernwood Instruments · Open hardware, schematics in every bag</p><p>Lead-free · Made to be repaired</p></div>
    <div class="flex h-12 gap-[7px] overflow-hidden px-5 lg:px-8" aria-hidden="true">${Array.from({ length: 72 }, () => `<i class="block h-full w-[13px] shrink-0 rounded-t-[2px] bg-brand"></i>`).join("")}</div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
