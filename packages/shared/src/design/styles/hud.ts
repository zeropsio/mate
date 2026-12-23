import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Rajdhani:wght@400;500;700&family=Share+Tech+Mono&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.15 0.03 230);
  --color-surface: oklch(0.2 0.04 230 / 0.8);
  --color-ink: oklch(0.92 0.06 200);
  --color-muted: oklch(0.66 0.06 210);
  --color-line: oklch(0.75 0.12 200 / 0.6);
  --color-brand: oklch(0.85 0.14 195);
  --color-brand-ink: oklch(0.15 0.03 230);
  --color-alert: oklch(0.72 0.19 35);
  --font-display: "Rajdhani", system-ui, sans-serif;
  --font-body: "Rajdhani", system-ui, sans-serif;
  --font-mono: "Share Tech Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.95 0.01 210);
  --color-surface: oklch(0.99 0.005 210 / 0.8);
  --color-ink: oklch(0.25 0.05 230);
  --color-muted: oklch(0.45 0.05 230);
  --color-line: oklch(0.5 0.1 220 / 0.5);
  --color-brand: oklch(0.5 0.13 220);
  --color-brand-ink: oklch(0.98 0.005 210);
  --color-alert: oklch(0.56 0.19 35);
}
`;

const guidance = `Do
- A heads-up display: thin cyan lines on deep blue-black, panels with cut corners (clip-path polygon) and corner brackets instead of boxes.
- Labels in uppercase, wide tracking; readouts in the mono font with leading zeros and units.
- Meters as segmented bars (rows of small rectangles), never smooth progress bars.
- One orange for alerts; it blinks only while the alert stands.
- A faint grid behind everything (linear-gradient lines every 40 px at 6 %).
- Working pages: fields are cut-corner boxes with a 1 px cyan line and tracked labels; tables are readout rows with leading zeros and units; a page heading stays under 40 px.
Never
- Rounded corners, emoji, photos, or more than one alert colour.`;

const panel = (title: string, body: string, extra = "") =>
  `<section data-name="${title}" class="relative bg-surface p-5 [clip-path:polygon(0_0,calc(100%-16px)_0,100%_16px,100%_100%,16px_100%,0_calc(100%-16px))] ${extra}"><i class="absolute top-0 left-0 size-4 border-t-2 border-l-2 border-brand"></i><i class="absolute right-0 bottom-0 size-4 border-r-2 border-b-2 border-brand"></i><p class="text-[13px] font-medium tracking-[0.3em] text-muted uppercase">${title}</p>${body}</section>`;
const meter = (filled: number, tone = "bg-brand") =>
  `<div class="mt-3 flex gap-1">${Array.from({ length: 20 }, (_, i) => `<i class="h-3 flex-1 ${i < filled ? tone : "bg-line/30"}"></i>`).join("")}</div>`;

const sample = `<!doctype html>
<title>Vessel Kestrel — bridge</title>
<meta name="viewport" content="width=1440" />
<body class="min-h-screen bg-paper bg-[linear-gradient(var(--color-line)_1px,transparent_1px),linear-gradient(90deg,var(--color-line)_1px,transparent_1px)] bg-[size:40px_40px] font-body text-ink [background-blend-mode:normal]">
  <div class="min-h-screen bg-paper/90">
    <header data-name="Top" class="flex items-center justify-between border-b border-line px-6 py-3 font-mono text-[14px] lg:px-12"><span class="text-brand">KESTREL // BRIDGE</span><span>SHIPTIME 2241.118 · 04:12:07</span><span class="animate-pulse text-alert">▲ HULL BREACH DECK 3</span></header>
    <main class="grid gap-5 p-6 lg:grid-cols-3 lg:p-12">
      ${panel("Reactor", `<p class="mt-2 font-mono text-[56px] leading-none text-brand">097<span class="text-[20px] text-muted">%</span></p>${meter(19)}<p class="mt-3 font-mono text-[14px] text-muted">CORE 3.2 GW · COOLANT NOMINAL</p>`)}
      ${panel("Shields", `<p class="mt-2 font-mono text-[56px] leading-none">062<span class="text-[20px] text-muted">%</span></p>${meter(12)}<p class="mt-3 font-mono text-[14px] text-muted">FORE 80 · AFT 44 · RECHARGE 2 %/S</p>`)}
      ${panel("Hull", `<p class="mt-2 font-mono text-[56px] leading-none text-alert">041<span class="text-[20px] text-muted">%</span></p>${meter(8, "bg-alert")}<p class="mt-3 font-mono text-[14px] text-alert">DECK 3 SEALED · 2 CREW EVACUATED</p>`)}
      ${panel(
        "Navigation",
        `<svg viewBox="0 0 400 220" class="mt-4 h-auto w-full" role="img" aria-label="Course plot, the ship two thirds of the way to the waypoint"><g class="fill-none stroke-line" stroke-width="1"><circle cx="200" cy="110" r="100"/><circle cx="200" cy="110" r="60"/><path d="M200 0 V220 M90 110 H310"/></g><path d="M120 170 Q 200 60 300 50" class="fill-none stroke-brand" stroke-width="2" stroke-dasharray="6 4"/><circle cx="250" cy="70" r="5" class="fill-brand"/><path d="M300 42 L308 50 L300 58 L292 50Z" class="fill-none stroke-ink"/></svg><p class="font-mono text-[14px]">WAYPOINT ARDEN-4 · ETA 01:42:00 · 0.82 c</p>`,
        "lg:col-span-2",
      )}
      ${panel("Crew", `<ul class="mt-3 grid gap-2 font-mono text-[15px]"><li class="flex justify-between"><span>CAPT. OYELARAN</span><span class="text-brand">BRIDGE</span></li><li class="flex justify-between"><span>ENG. VASQUEZ</span><span>DECK 5</span></li><li class="flex justify-between text-alert"><span>MED. HALE</span><span>DECK 3</span></li></ul>`)}
    </main>
  </div>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
