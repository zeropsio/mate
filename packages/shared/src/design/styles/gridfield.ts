import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.2 0.025 165);
  --color-surface: oklch(0.25 0.03 165);
  --color-ink: oklch(0.95 0.02 140);
  --color-muted: oklch(0.7 0.03 160);
  --color-line: oklch(0.34 0.03 165);
  --color-brand: oklch(0.86 0.17 128);
  --color-brand-ink: oklch(0.2 0.025 165);
  --color-sun: oklch(0.85 0.15 85);
  --color-wind: oklch(0.78 0.1 220);
  --color-grid: oklch(0.62 0.03 165);
  --color-warn: oklch(0.72 0.17 45);
  --font-display: "IBM Plex Sans", system-ui, sans-serif;
  --font-body: "IBM Plex Sans", system-ui, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.97 0.012 140);
  --color-surface: oklch(0.93 0.018 145);
  --color-ink: oklch(0.24 0.03 165);
  --color-muted: oklch(0.45 0.03 165);
  --color-line: oklch(0.85 0.02 150);
  --color-brand: oklch(0.535 0.15 140);
  --color-brand-ink: oklch(0.98 0.01 140);
  --color-sun: oklch(0.52 0.15 75);
  --color-wind: oklch(0.5 0.1 230);
  --color-grid: oklch(0.6 0.02 165);
  --color-warn: oklch(0.53 0.17 45);
}
`;

const guidance = `Do
- Night-first: deep field green; the light theme is named light. Every figure has its unit (kWh, MW, gCO₂/kWh, %), in the mono font, tabular.
- Sources keep their colour everywhere: sun yellow, wind blue, grid grey; the bright green is the house's own production only.
- The place is the picture: a one-line diagram of the village's power, each source a small drawn symbol on one busbar, flows labelled in MW with arrows.
- Charts are bars and stacked bands drawn with plain divs, thin, no axes boxes: a baseline and two labelled ticks.
- Big numbers 48 to 72 px, medium; labels 12 px uppercase, tracked 0.08em, muted.
- Panels on surface with a 1 px line, corners 6 px; dense but every panel answers one question.
- Working pages: fields are 6 px-cornered boxes on paper with a 1 px line and a tracked uppercase label; tables are mono figures right-aligned with a status word coloured by its source or state; a page heading stays under 40 px.
Never
- Gradients, glow, gauges or speedometers.
- Red for anything but a fault; the orange is a warning.
- Decimal places a person cannot act on.`;

const bars = [
  32, 28, 22, 18, 20, 34, 52, 71, 84, 92, 96, 94, 90, 82, 70, 58, 46, 38, 44, 50, 42, 36, 34, 30,
]
  .map((sun, hour) => {
    const wind = 18 + ((hour * 7) % 13);
    return `<div class="flex flex-1 flex-col justify-end gap-px"><i class="block bg-sun h-[${Math.max(0, sun - 30)}%]"></i><i class="block bg-wind h-[${wind}%]"></i><i class="block bg-grid/60 h-[${Math.max(4, Math.round(40 - sun / 3))}%]"></i></div>`;
  })
  .join("");

const label = (text: string) =>
  `<p class="text-[12px] tracking-[0.08em] text-muted uppercase">${text}</p>`;
const panel = "rounded-[6px] border border-line bg-surface p-6";

const diagram = `<svg viewBox="0 0 900 300" class="w-full" role="img" aria-label="The village grid: sun 1.62 MW and wind 1.22 MW feed the busbar; the village draws 1.91 MW, the battery takes 0 MW, 0.93 MW goes out to the national grid">
  <path d="M90 150 H810" class="stroke-ink" stroke-width="6" stroke-linecap="round"/>
  <g class="fill-none" stroke-width="2.5"><path d="M150 70 V150" class="stroke-sun"/><path d="M330 70 V150" class="stroke-wind"/><path d="M570 150 V230" class="stroke-brand"/><path d="M390 150 V230" class="stroke-muted" stroke-dasharray="4 5"/><path d="M750 150 V70" class="stroke-grid"/></g>
  <g class="fill-sun"><path d="M150 132 l-6 -10 h12 z"/></g><g class="fill-wind"><path d="M330 132 l-6 -10 h12 z"/></g><g class="fill-brand"><path d="M570 200 l-6 -10 h12 z"/></g><g class="fill-grid"><path d="M750 92 l-6 10 h12 z"/></g>
  <g class="fill-sun/25 stroke-sun" stroke-width="2"><path d="M110 60 l20 -32 h44 l-20 32 z"/><path d="M134 28 l-10 16 M152 28 l-10 16 M142 44 h-26"/></g>
  <g class="stroke-wind" stroke-width="3" stroke-linecap="round"><path d="M330 70 V22"/><path d="M330 22 L330 2 M330 22 L313 32 M330 22 L347 32"/></g>
  <g class="fill-none stroke-brand" stroke-width="2"><path d="M548 270 V246 l22 -16 l22 16 V270 Z"/><path d="M598 270 V252 l14 -10 l14 10 V270 Z"/></g>
  <g class="stroke-muted" stroke-width="2" fill="none"><rect x="366" y="232" width="48" height="30" rx="3"/><path d="M414 242 h5 v10 h-5"/></g><rect x="370" y="236" width="30" height="22" class="fill-brand/60"/>
  <g class="stroke-grid" stroke-width="2.5" fill="none"><path d="M736 70 L750 10 L764 70 M740 52 H760 M744 34 H756 M726 26 H774"/></g>
  <g class="font-mono text-[13px]">
    <text x="166" y="112" class="fill-sun">1.62 MW</text><text x="200" y="40" class="fill-muted text-[11px] tracking-[0.08em]">SOLAR FIELD</text>
    <text x="346" y="112" class="fill-wind">1.22 MW</text><text x="360" y="40" class="fill-muted text-[11px] tracking-[0.08em]">2 TURBINES</text>
    <text x="586" y="196" class="fill-brand">1.91 MW</text><text x="636" y="262" class="fill-muted text-[11px] tracking-[0.08em]">412 HOMES</text>
    <text x="428" y="196" class="fill-muted">0.00 MW</text><text x="428" y="262" class="fill-muted text-[11px] tracking-[0.08em]">BATTERY 78 %</text>
    <text x="766" y="112" class="fill-ink">0.93 MW out</text><text x="784" y="40" class="fill-muted text-[11px] tracking-[0.08em]">NATIONAL GRID</text>
  </g>
</svg>`;

const turbine = (id: string, place: string, power: string, state: string, tone: string) =>
  `<tr><td class="py-2.5 pr-4">${id}</td><td class="py-2.5 pr-4 text-muted">${place}</td><td class="py-2.5 pr-4 text-right tabular-nums">${power}</td><td class="py-2.5 ${tone}">${state}</td></tr>`;

const sample = `<!doctype html>
<title>Hollenbek Energy Co-op</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <header data-name="Header" class="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-4 lg:px-10">
    <p class="flex items-center gap-3 font-semibold"><i class="size-3 rounded-full bg-brand"></i>Hollenbek Energy Co-op</p>
    <nav class="flex gap-6 text-[14px]"><a class="font-semibold">Now</a><a>History</a><a>Members</a><a>Meetings</a></nav>
    <p class="font-mono text-[13px] text-muted">Thu 14 Oct · 13:40 · 412 members</p>
  </header>

  <main class="grid gap-4 p-5 lg:grid-cols-12 lg:p-10">
    <section data-name="Now" class="${panel} lg:col-span-4">
      ${label("Producing now")}
      <p class="mt-2 font-mono text-[64px] leading-none font-medium text-brand">2.84<span class="ml-2 text-[20px] text-muted">MW</span></p>
      <p class="mt-3 text-[14px] text-muted">The village uses 1.91 MW: <span class="text-ink">0.93 MW goes to the grid.</span></p>
      <div class="mt-6 grid grid-cols-3 gap-3 border-t border-line pt-5 font-mono text-[13px]">
        <p><span class="block text-[11px] tracking-[0.08em] text-muted uppercase">Sun</span><span class="text-sun">1.62</span> MW</p>
        <p><span class="block text-[11px] tracking-[0.08em] text-muted uppercase">Wind</span><span class="text-wind">1.22</span> MW</p>
        <p><span class="block text-[11px] tracking-[0.08em] text-muted uppercase">Battery</span>78 %</p>
      </div>
    </section>

    <section data-name="Village" class="${panel} lg:col-span-8">
      <div class="flex items-baseline justify-between">${label("The village, right now")}<p class="font-mono text-[12px] text-muted">refreshed 13:40:12</p></div>
      <div class="mt-4">${diagram}</div>
    </section>

    <section data-name="Today" class="${panel} lg:col-span-8">
      <div class="flex flex-wrap items-baseline justify-between gap-3">${label("Today, by hour")}<p class="flex gap-4 text-[12px] text-muted"><span><i class="mr-1.5 inline-block size-2 bg-sun"></i>Sun</span><span><i class="mr-1.5 inline-block size-2 bg-wind"></i>Wind</span><span><i class="mr-1.5 inline-block size-2 bg-grid/60"></i>From grid</span></p></div>
      <div class="mt-6 flex h-48 items-stretch gap-[3px] border-b border-line" aria-label="Energy by hour, sun peaking at noon">${bars}</div>
      <div class="mt-2 flex justify-between font-mono text-[11px] text-muted"><span>00:00</span><span>12:00</span><span>23:00</span></div>
    </section>

    <section data-name="Best hours" class="${panel} lg:col-span-4">
      ${label("Run the washing machine")}
      <p class="mt-2 font-mono text-[32px] font-medium">11:00 – 15:00</p>
      <div class="mt-4 flex h-3 overflow-hidden rounded-[3px]" aria-label="The day by its main source: grid until 8, wind until 11, sun until 15, wind until 19, grid after"><i class="w-1/3 bg-grid/60"></i><i class="w-1/8 bg-wind"></i><i class="w-1/6 bg-sun"></i><i class="w-1/6 bg-wind"></i><i class="flex-1 bg-grid/60"></i></div>
      <div class="mt-1.5 flex justify-between font-mono text-[11px] text-muted"><span>00</span><span>12</span><span>24</span></div>
      <p class="mt-4 text-[14px] text-muted">Sun covers it all. After 19:00 it comes from the grid at 212 gCO₂/kWh.</p>
    </section>

    <section data-name="Turbines" class="${panel} lg:col-span-6">
      ${label("Generators")}
      <table class="mt-3 w-full font-mono text-[13px]"><thead class="text-left text-[11px] tracking-[0.08em] text-muted uppercase"><tr><th class="pr-4 pb-2 font-normal">Unit</th><th class="pr-4 pb-2 font-normal">Place</th><th class="pr-4 pb-2 text-right font-normal">Now</th><th class="pb-2 font-normal">State</th></tr></thead><tbody class="divide-y divide-line border-t border-line">
        ${turbine("T1", "Oostveld", "612 kW", "running", "text-wind")}${turbine("T2", "Oostveld", "608 kW", "running", "text-wind")}${turbine("T3", "Dijkweg", "0 kW", "paused · ice", "text-warn")}${turbine("PV", "Zuidakker", "1,620 kW", "running", "text-sun")}
      </tbody></table>
    </section>

    <section data-name="Share" class="${panel} lg:col-span-3">
      ${label("Your share")}
      <p class="mt-2 font-mono text-[48px] leading-none">6.8<span class="ml-2 text-[16px] text-muted">kWh today</span></p>
      <p class="mt-3 text-[14px] text-muted">4 shares of 1,650 · €2.41 back this month</p>
    </section>

    <section data-name="Vote" class="${panel} lg:col-span-3">
      ${label("Members' vote · closes Sunday")}
      <form class="mt-3 grid gap-3 text-[14px]"><p>A third turbine at Dijkweg, 2.1 MW?</p><label class="flex items-center gap-2"><input type="radio" name="v" checked /> Yes</label><label class="flex items-center gap-2"><input type="radio" name="v" /> No</label><button class="rounded-[6px] bg-brand px-4 py-2 font-medium text-brand-ink">Cast my vote</button></form>
    </section>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
