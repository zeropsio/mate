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
  --color-brand: oklch(0.55 0.15 140);
  --color-brand-ink: oklch(0.98 0.01 140);
  --color-sun: oklch(0.7 0.15 75);
  --color-wind: oklch(0.55 0.1 230);
  --color-grid: oklch(0.6 0.02 165);
}
`;

const guidance = `Do
- Night-first: deep field green; the light theme is named light. Every figure has its unit (kWh, MW, gCO₂/kWh, %), in the mono font, tabular.
- Sources keep their colour everywhere: sun yellow, wind blue, grid grey; the bright green is the house's own production only.
- Charts are bars and stacked bands drawn with plain divs, thin, no axes boxes: a baseline and two labelled ticks.
- Big numbers 48 to 72 px, semibold; labels 12 px uppercase, tracked 0.08em, muted.
- Panels on surface with a 1 px line, corners 6 px; dense but every panel answers one question.
Never
- Gradients, glow, gauges or speedometers.
- Red for anything but a fault; the orange is a warning.
- Decimal places a person cannot act on.`;

const bars = [
  32, 28, 22, 18, 20, 34, 52, 71, 84, 92, 96, 94, 90, 82, 70, 58, 46, 38, 44, 50, 42, 36, 34, 30,
]
  .map((sun, hour) => {
    const wind = 18 + ((hour * 7) % 13);
    return `<div class="flex flex-1 flex-col justify-end gap-px"><i class="block bg-sun" style="height:${Math.max(0, sun - 30)}%"></i><i class="block bg-wind" style="height:${wind}%"></i><i class="block bg-grid/60" style="height:${Math.max(4, 40 - sun / 3)}%"></i></div>`;
  })
  .join("");

const sample = `<!doctype html>
<title>Hollenbek Energy Co-op</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <header data-name="Header" class="flex items-center justify-between border-b border-line px-5 py-4 lg:px-10">
    <p class="flex items-center gap-3 font-semibold"><i class="size-3 rounded-full bg-brand"></i>Hollenbek Energy Co-op</p>
    <p class="font-mono text-[13px] text-muted">Thu 14 Oct · 13:40 · 412 members</p>
  </header>

  <main class="grid gap-4 p-5 lg:grid-cols-12 lg:p-10">
    <section data-name="Now" class="rounded-[6px] border border-line bg-surface p-6 lg:col-span-4">
      <p class="text-[12px] tracking-[0.08em] text-muted uppercase">Producing now</p>
      <p class="mt-2 font-mono text-[64px] leading-none font-medium text-brand">2.84<span class="ml-2 text-[20px] text-muted">MW</span></p>
      <p class="mt-3 text-[14px] text-muted">The village uses 1.91 MW: <span class="text-ink">0.93 MW goes to the grid.</span></p>
      <div class="mt-6 grid grid-cols-3 gap-3 border-t border-line pt-5 font-mono text-[13px]">
        <p><span class="block text-[11px] tracking-[0.08em] text-muted uppercase">Sun</span><span class="text-sun">1.62</span> MW</p>
        <p><span class="block text-[11px] tracking-[0.08em] text-muted uppercase">Wind</span><span class="text-wind">1.22</span> MW</p>
        <p><span class="block text-[11px] tracking-[0.08em] text-muted uppercase">Battery</span>78 %</p>
      </div>
    </section>

    <section data-name="Today" class="rounded-[6px] border border-line bg-surface p-6 lg:col-span-8">
      <div class="flex items-baseline justify-between"><p class="text-[12px] tracking-[0.08em] text-muted uppercase">Today, by hour</p><p class="flex gap-4 text-[12px] text-muted"><span><i class="mr-1.5 inline-block size-2 bg-sun"></i>Sun</span><span><i class="mr-1.5 inline-block size-2 bg-wind"></i>Wind</span><span><i class="mr-1.5 inline-block size-2 bg-grid/60"></i>From grid</span></p></div>
      <div class="mt-6 flex h-48 items-stretch gap-[3px] border-b border-line" aria-label="Energy by hour, sun peaking at noon">${bars}</div>
      <div class="mt-2 flex justify-between font-mono text-[11px] text-muted"><span>00:00</span><span>12:00</span><span>23:00</span></div>
    </section>

    <section data-name="Carbon" class="rounded-[6px] border border-line bg-surface p-6 lg:col-span-4">
      <p class="text-[12px] tracking-[0.08em] text-muted uppercase">Carbon of what you use</p>
      <p class="mt-2 font-mono text-[48px] leading-none">38<span class="ml-2 text-[16px] text-muted">gCO₂/kWh</span></p>
      <p class="mt-3 text-[14px] text-muted">The national grid now: 212 gCO₂/kWh.</p>
    </section>
    <section data-name="Best hours" class="rounded-[6px] border border-line bg-surface p-6 lg:col-span-4">
      <p class="text-[12px] tracking-[0.08em] text-muted uppercase">Run the washing machine</p>
      <p class="mt-2 text-[28px] font-semibold">11:00 – 15:00</p>
      <p class="mt-3 text-[14px] text-muted">Sun covers it all. After 17:00 it comes from the grid.</p>
    </section>
    <section data-name="Faults" class="rounded-[6px] border border-line bg-surface p-6 lg:col-span-4">
      <p class="text-[12px] tracking-[0.08em] text-muted uppercase">Turbines</p>
      <ul class="mt-3 grid gap-2 font-mono text-[13px]"><li class="flex justify-between"><span>T1 Oostveld</span><span>612 kW</span></li><li class="flex justify-between"><span>T2 Oostveld</span><span>608 kW</span></li><li class="flex justify-between text-warn"><span>T3 Dijkweg</span><span>paused · ice</span></li></ul>
    </section>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
