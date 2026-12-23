import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Manrope:wght@300;500;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.15 0.03 280);
  --color-surface: oklch(1 0 0 / 0.08);
  --color-ink: oklch(0.97 0.01 280);
  --color-muted: oklch(0.78 0.03 280);
  --color-line: oklch(1 0 0 / 0.16);
  --color-brand: oklch(0.82 0.13 190);
  --color-brand-ink: oklch(0.15 0.03 280);
  --color-orb-a: oklch(0.6 0.22 330);
  --color-orb-b: oklch(0.62 0.18 260);
  --color-orb-c: oklch(0.75 0.15 190);
  --color-edge: oklch(1 0 0 / 0.25);
  --color-warn: oklch(0.82 0.14 75);
  --font-display: "Manrope", system-ui, sans-serif;
  --font-body: "Manrope", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.95 0.02 280);
  --color-surface: oklch(1 0 0 / 0.5);
  --color-ink: oklch(0.22 0.04 280);
  --color-muted: oklch(0.45 0.04 280);
  --color-line: oklch(1 0 0 / 0.7);
  --color-brand: oklch(0.5 0.14 200);
  --color-brand-ink: oklch(0.98 0.01 280);
  --color-edge: oklch(1 0 0 / 0.8);
  --color-warn: oklch(0.5 0.13 60);
}
`;

const guidance = `Do
- Night-first glass: three large blurred orbs of colour (blur 80 px) float behind the whole page; everything in front is frosted glass.
- Glass panels: surface tint, background blur 24 px with saturation, a 1 px line edge, a top highlight (inset 0 1px 0 in the edge colour), corners 20 px.
- Type light and airy, large numbers in 300; one cyan for actions and for what is on. A state in text sits beside a brand dot, the words in ink.
- Panels overlap the orbs so the blur has something to show; never glass on plain black.
- Controls are drawn: dials as arcs, switches as pills with a knob, levels as thin bars.
- A shader ground may stand in for the orbs: the gallery's bokeh or glow-mesh, copied into shaders/ and named in data-shader.
- Working pages: fields are glass pills with a line edge and the label above in muted; tables sit in one glass panel, rows split by line, figures in 300; a page heading stays under 56 px.
Never
- Opaque cards, hard shadows, or text on glass below 14 px.`;

const glass =
  "rounded-[20px] border border-line bg-surface shadow-[inset_0_1px_0_0_var(--color-edge)] backdrop-blur-[24px] [backdrop-filter:blur(24px)_saturate(1.6)]";

const light = (room: string, level: number) =>
  `<li class="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2"><span class="text-[16px]">${room}</span><span class="flex h-6 w-11 items-center rounded-full ${level > 0 ? "justify-end bg-brand" : "border border-line"} p-0.5"><i class="size-5 rounded-full ${level > 0 ? "bg-brand-ink" : "bg-ink/70"}"></i></span><span class="col-span-2 h-1 rounded-full bg-ink/15"><i class="block h-full rounded-full bg-brand w-[${level}%]"></i></span></li>`;

const sample = `<!doctype html>
<title>Halo — your home, at a glance</title>
<meta name="viewport" content="width=1440" />
<body class="relative min-h-screen overflow-hidden bg-paper font-body font-light text-ink">
  <div aria-hidden="true"><i class="absolute top-[-8%] left-[4%] size-[520px] rounded-full bg-orb-a blur-[80px]"></i><i class="absolute top-[18%] right-[-2%] size-[620px] rounded-full bg-orb-b blur-[80px]"></i><i class="absolute top-[55%] left-[30%] size-[520px] rounded-full bg-orb-c opacity-70 blur-[80px]"></i></div>
  <main class="relative grid grid-cols-1 gap-5 p-6 lg:grid-cols-12 lg:p-14">
    <header data-name="Greeting" class="flex flex-wrap items-end justify-between gap-6 lg:col-span-12">
      <div><p class="text-[15px] text-muted">Sunday · 21:40</p><h1 class="text-[48px] font-light tracking-[-0.02em] lg:text-[64px]">Good evening, Sam</h1></div>
      <div class="flex gap-3"><p class="${glass} px-5 py-3 text-[15px]">4° · light rain until 23:00</p><p class="${glass} flex items-center gap-2 px-4 py-3 text-[15px]"><span class="grid size-7 place-items-center rounded-full border-2 border-orb-a text-[12px] font-medium">S</span><span class="-ml-3 grid size-7 place-items-center rounded-full border-2 border-orb-c text-[12px] font-medium">L</span>Both home</p></div>
    </header>

    <section data-name="Climate" class="${glass} grid gap-6 p-8 sm:grid-cols-[auto_1fr] lg:col-span-5">
      <svg viewBox="0 0 200 200" class="size-48" role="img" aria-label="Living room at 21.5 degrees, heating to 22"><circle cx="100" cy="100" r="80" class="fill-none stroke-ink/15" stroke-width="10" stroke-dasharray="377 503" transform="rotate(135 100 100)" stroke-linecap="round"/><circle cx="100" cy="100" r="80" class="fill-none stroke-brand" stroke-width="10" stroke-dasharray="250 503" transform="rotate(135 100 100)" stroke-linecap="round"/><circle cx="173" cy="132" r="9" class="fill-ink"/><text x="100" y="108" text-anchor="middle" class="fill-ink text-[44px] font-light">21.5°</text><text x="100" y="136" text-anchor="middle" class="fill-muted text-[14px]">to 22° · 23:00</text></svg>
      <div class="flex flex-col justify-between gap-6"><div><p class="text-[14px] text-muted">Living room</p><p class="mt-1 text-[22px]">Heating, quietly</p><p class="mt-2 text-[15px] text-muted">Humidity 46 % · window closed</p></div><div class="flex gap-3"><a class="rounded-full bg-brand px-5 py-2.5 text-[14px] font-medium text-brand-ink">Warmer</a><a class="rounded-full border border-line px-5 py-2.5 text-[14px]">Cooler</a></div></div>
    </section>

    <section data-name="Lights" class="${glass} p-8 lg:col-span-4"><div class="flex justify-between"><p class="text-[14px] text-muted">Lights</p><p class="flex items-center gap-2 text-[14px]"><i class="size-2 rounded-full bg-brand"></i>2 on</p></div><ul class="mt-5 grid gap-5">${light("Kitchen", 60)}${light("Hall", 0)}${light("Bedroom", 15)}</ul></section>

    <section data-name="Energy" class="${glass} p-8 lg:col-span-3"><p class="text-[14px] text-muted">Today</p><p class="mt-2 text-[48px] leading-none font-light">8.4 <span class="text-[18px] text-muted">kWh</span></p><svg viewBox="0 0 200 70" class="mt-4 h-16 w-full" aria-label="Use through the day, lowest at noon when the roof makes power"><path d="M0 50 C20 46 30 30 50 34 S80 60 100 62 S140 30 160 22 S190 30 200 26 L200 70 L0 70 Z" class="fill-brand/25"/><path d="M0 50 C20 46 30 30 50 34 S80 60 100 62 S140 30 160 22 S190 30 200 26" class="fill-none stroke-brand" stroke-width="2"/></svg><p class="mt-2 text-[15px] text-muted">12 % less than last Sunday</p></section>

    <section data-name="Music" class="${glass} flex items-center gap-6 p-6 lg:col-span-5"><div class="size-24 shrink-0 rounded-2xl bg-[conic-gradient(from_200deg,var(--color-orb-a),var(--color-orb-b),var(--color-orb-c),var(--color-orb-a))]"></div><div class="min-w-0 flex-1"><p class="text-[14px] text-muted">Kitchen speaker</p><p class="mt-1 truncate text-[20px]">Low Tide · The Harbour Sessions</p><div class="mt-3 h-1 rounded-full bg-ink/15"><i class="block h-full w-2/5 rounded-full bg-ink"></i></div><div class="mt-3 flex items-center justify-between text-[14px] text-muted"><span class="tabular-nums">1:48</span><span class="flex gap-5 text-[18px] text-ink"><span>⏮</span><span>⏸</span><span>⏭</span></span><span class="tabular-nums">4:31</span></div></div></section>

    <section data-name="Doors" class="${glass} p-6 lg:col-span-4"><p class="text-[14px] text-muted">Doors</p><ul class="mt-4 grid gap-3 text-[16px]"><li class="flex justify-between"><span>Front door</span><span class="flex items-center gap-2"><i class="size-2 rounded-full bg-brand"></i>locked</span></li><li class="flex justify-between"><span>Garage</span><span class="flex items-center gap-2"><i class="size-2 rounded-full bg-warn"></i>open since 19:12</span></li><li class="flex justify-between"><span>Back gate</span><span class="flex items-center gap-2"><i class="size-2 rounded-full bg-brand"></i>locked</span></li></ul></section>

    <section data-name="Rooms" class="${glass} p-6 lg:col-span-3"><p class="text-[14px] text-muted">Ground floor</p><svg viewBox="0 0 200 120" class="mt-3 w-full" role="img" aria-label="Plan of the ground floor, kitchen and hall lit"><rect x="4" y="4" width="110" height="70" rx="4" class="fill-brand/25 stroke-line" stroke-width="2"/><rect x="114" y="4" width="82" height="112" rx="4" class="fill-none stroke-line" stroke-width="2"/><rect x="4" y="74" width="110" height="42" rx="4" class="fill-brand/10 stroke-line" stroke-width="2"/><text x="14" y="24" class="fill-ink text-[12px]">Kitchen</text><text x="124" y="24" class="fill-muted text-[12px]">Living</text><text x="14" y="94" class="fill-ink text-[12px]">Hall</text></svg></section>

    <section data-name="Tonight" class="${glass} p-6 lg:col-span-8"><div class="flex justify-between"><p class="text-[14px] text-muted">Tonight</p><p class="text-[14px] text-muted">until Monday 07:30</p></div>
      <div class="relative mt-6 h-16"><div class="absolute inset-x-0 top-7 h-px bg-line"></div><div class="absolute top-6 left-0 h-[3px] w-[18%] rounded-full bg-brand"></div>${[
        ["0%", "21:40", "Now"],
        ["18%", "22:30", "Lights dim"],
        ["31%", "23:00", "Heating to 17°"],
        ["52%", "00:30", "Doors locked"],
        ["76%", "06:45", "Heating to 21°"],
        ["100%", "07:30", "Blinds up"],
      ]
        .map(
          ([at, time, what], i) =>
            `<div class="absolute top-0 -translate-x-1/2 text-center ${i === 0 ? "translate-x-0 text-left" : ""} ${i === 5 ? "-translate-x-full text-right" : ""} left-[${at}]"><p class="text-[14px] tabular-nums">${time}</p><i class="mx-auto mt-1 block size-3 rounded-full ${i === 0 ? "bg-brand" : "border border-line bg-surface"}"></i><p class="mt-1 text-[14px] whitespace-nowrap text-muted">${what}</p></div>`,
        )
        .join("")}</div>
    </section>

    <section data-name="Air" class="${glass} grid grid-cols-2 gap-4 p-6 lg:col-span-4"><div><p class="text-[14px] text-muted">Air, living room</p><p class="mt-2 text-[40px] leading-none font-light">612 <span class="text-[16px] text-muted">ppm</span></p><p class="mt-2 text-[14px] text-muted">Fresh · window shut</p></div><div class="flex items-end gap-1.5" aria-label="CO2 through the evening, rising slowly">${[34, 38, 41, 47, 52, 58, 61].map((h) => `<i class="w-3 flex-1 rounded-full bg-brand/60 h-[${h}%]"></i>`).join("")}</div></section>

    <section data-name="Scenes" class="flex flex-wrap gap-3 lg:col-span-12">${["Evening", "Cinema", "Reading", "Night", "Away"].map((scene, i) => `<a class="${glass} px-6 py-3 text-[15px] ${i === 0 ? "outline-2 outline-brand" : ""}">${scene}</a>`).join("")}</section>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
