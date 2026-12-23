import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.993 0.001 250);
  --color-surface: oklch(0.967 0.003 250);
  --color-ink: oklch(0.21 0.012 255);
  --color-muted: oklch(0.5 0.013 255);
  --color-line: oklch(0.895 0.005 255);
  --color-brand: oklch(0.45 0.14 258);
  --color-brand-ink: oklch(0.99 0.002 250);
  --color-signal: oklch(0.66 0.2 43);
  --color-signal-ink: oklch(0.99 0.002 250);
  --color-signal-text: oklch(0.55 0.18 40);
  --font-display: "Geist", ui-sans-serif, sans-serif;
  --font-body: "Geist", ui-sans-serif, sans-serif;
  --font-mono: "Geist Mono", ui-monospace, monospace;
  --spacing: 0.2rem;
  --text-xs: 0.6875rem;
  --text-xs--line-height: 1rem;
  --text-sm: 0.8125rem;
  --text-sm--line-height: 1.25rem;
  --text-base: 0.875rem;
  --text-base--line-height: 1.25rem;
  --text-lg: 1rem;
  --text-lg--line-height: 1.5rem;
  --text-xl: 1.25rem;
  --text-xl--line-height: 1.75rem;
  --text-2xl: 1.75rem;
  --text-2xl--line-height: 2rem;
  --radius-sm: 0.125rem;
  --radius-md: 0.1875rem;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.175 0.006 255);
  --color-surface: oklch(0.21 0.008 255);
  --color-ink: oklch(0.93 0.004 250);
  --color-muted: oklch(0.69 0.01 255);
  --color-line: oklch(0.3 0.01 255);
  --color-brand: oklch(0.74 0.12 255);
  --color-brand-ink: oklch(0.17 0.006 255);
  --color-signal: oklch(0.74 0.17 50);
  --color-signal-ink: oklch(0.17 0.006 255);
  --color-signal-text: oklch(0.78 0.15 52);
}
`;

const guidance = `Do
- Work at 13 px (text-sm) for rows and controls, 11 px (text-xs) for column heads and meta; --spacing is 0.2rem, so rows are py-2 (6.4 px) and panels p-4 (12.8 px).
- Put every id, time, weight, distance and count in font-mono with tabular-nums; right-align numeric columns and keep units in the cell (km, min, °C).
- Show status as a 8 px square glyph followed by its word, always both: filled ink = Delivered, half-filled = In transit, outline with dot = Loading, dashed outline = Unassigned, filled signal = Late.
- Reserve signal (and signal-text for words on paper) for exceptions only: Late, a missed window, a held load. If a screen has no exception, it has no orange.
- Divide with 1 px border-line only: table rows, panel edges, the filter bar. The selected row is bg-surface with a 2 px brand inset on its left edge.
- Give the filter bar keyboard hints as kbd: font-mono text-xs, border border-line border-b-2 rounded-sm px-1; put the shortcut beside the control it triggers.
- Lead with a strip of four to six figures (label in text-xs muted, value in text-2xl mono), each with the count it comes from.
- On a phone, reflow each table row into a two-line block (status and id on top, lane and driver below), or let only the table scroll inside overflow-x-auto; never the page.
- Working pages: this style is already a working style: keep the 13 px rows, mono figures and square status glyphs everywhere.
Never
- Cards with shadows, rounded-xl or larger, gradients, or a coloured background behind a whole section.
- Colour alone for state, or a second accent hue beside brand and signal.
- Text above 28 px, display weights above 600, or a hero: this is a working board, not a landing page.
- Proportional figures in a column, centred numbers, or times without a date context on the page.
- Pills with tinted fills for status; the square glyph and the word carry it.
- Loose rows (py-4 and up) or wide gutters that push columns off a 1,440 px screen.`;

const sample = `<!doctype html>
<title>Northline Freight · Carrow Junction board · Wed 23 Dec 2026</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper text-ink font-body text-sm antialiased">
  <header data-name="Top bar" class="border-b border-line">
    <div class="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
      <span class="flex items-center gap-2 font-semibold tracking-tight">
        <svg viewBox="0 0 16 16" class="size-4" aria-hidden="true"><path d="M2 14 L8 2 L14 14 L8 10 Z" class="fill-ink" /></svg>
        Northline Freight
      </span>
      <nav class="order-last flex w-full gap-4 overflow-x-auto text-muted md:order-none md:w-auto">
        <a class="whitespace-nowrap border-b-2 border-ink pb-1 font-medium text-ink md:-mb-3 md:pb-2.5">Board</a><a class="whitespace-nowrap">Fleet</a><a class="whitespace-nowrap">Drivers</a><a class="whitespace-nowrap">Yard</a><a class="whitespace-nowrap">Reports</a>
      </nav>
      <div class="ml-auto flex items-center gap-4 text-muted">
        <span class="hidden lg:inline">Carrow Junction depot <span class="font-mono">CJD</span></span>
        <span class="hidden font-mono tabular-nums sm:inline">Wed 23 Dec · early shift 05:00–13:30</span>
        <span class="font-mono font-medium tabular-nums text-ink">06:42</span>
        <span class="grid size-6 place-items-center rounded-sm bg-surface font-mono text-xs text-ink">MF</span>
      </div>
    </div>
  </header>

  <section data-name="Figures" class="grid grid-cols-2 border-b border-line sm:grid-cols-3 lg:grid-cols-[repeat(5,1fr)_1.3fr]">
    <div class="border-b border-line px-4 py-3 lg:border-b-0">
      <p class="text-xs text-muted">On time today</p>
      <p class="font-mono text-2xl font-medium tabular-nums">92.4<span class="text-lg text-muted"> %</span></p>
      <p class="font-mono text-xs text-muted tabular-nums">61 of 66 stops</p>
    </div>
    <div class="border-b border-l border-line px-4 py-3 lg:border-b-0">
      <p class="flex items-center gap-1.5 text-xs font-medium text-signal-text"><span class="inline-block size-2 shrink-0 bg-signal"></span>Late</p>
      <p class="font-mono text-2xl font-medium tabular-nums text-signal-text">3</p>
      <p class="font-mono text-xs text-muted tabular-nums">avg +25 min</p>
    </div>
    <div class="border-b border-line px-4 py-3 max-sm:border-l-0 sm:border-l lg:border-b-0">
      <p class="flex items-center gap-1.5 text-xs text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</p>
      <p class="font-mono text-2xl font-medium tabular-nums">5</p>
      <p class="font-mono text-xs text-muted tabular-nums">first pickup 08:00</p>
    </div>
    <div class="border-b border-l border-line px-4 py-3 sm:border-l-0 lg:border-b-0 lg:border-l">
      <p class="text-xs text-muted">Loads</p>
      <p class="font-mono text-2xl font-medium tabular-nums">18</p>
      <p class="font-mono text-xs text-muted tabular-nums">3 done · 10 on road</p>
    </div>
    <div class="border-b border-line px-4 py-3 sm:border-l lg:border-b-0">
      <p class="text-xs text-muted">Trailers out</p>
      <p class="font-mono text-2xl font-medium tabular-nums">13<span class="text-lg text-muted"> / 16</span></p>
      <p class="font-mono text-xs text-muted tabular-nums">reefers 4 / 5</p>
    </div>
    <div class="border-l border-line px-4 py-3 max-sm:border-b sm:col-span-1 lg:col-span-1">
      <div class="flex items-baseline justify-between"><p class="text-xs text-muted">Pickups / h</p><p class="font-mono text-xs text-muted tabular-nums">peak 06 · 6</p></div>
      <svg viewBox="0 0 212 44" class="mt-1.5 h-auto w-full max-w-60" aria-label="Pickups per hour from 04:00 to 12:00: 1, 3, 6, 2, 2, 1, 1, 1, 0">
        <rect x="0" y="27" width="20" height="5" class="fill-muted/40" /><rect x="24" y="17" width="20" height="15" class="fill-muted/40" /><rect x="48" y="2" width="20" height="30" class="fill-ink" /><rect x="72" y="22" width="20" height="10" class="fill-muted/40" /><rect x="96" y="22" width="20" height="10" class="fill-muted/40" /><rect x="120" y="27" width="20" height="5" class="fill-muted/40" /><rect x="144" y="27" width="20" height="5" class="fill-muted/40" /><rect x="168" y="27" width="20" height="5" class="fill-muted/40" /><rect x="192" y="32" width="20" height="0" class="fill-muted/40" />
        <line x1="0" y1="32.5" x2="212" y2="32.5" class="stroke-line" stroke-width="1" />
        <line x1="65.5" y1="0" x2="65.5" y2="33" class="stroke-brand" stroke-width="1.5" />
        <text x="96" y="8" class="fill-brand font-mono" font-size="8">now 06:42</text>
        <g class="fill-muted font-mono" font-size="8"><text x="0" y="43">04</text><text x="48" y="43">06</text><text x="96" y="43">08</text><text x="144" y="43">10</text><text x="192" y="43">12</text></g>
      </svg>
    </div>
  </section>

  <div class="lg:grid lg:grid-cols-[1fr_25rem]">
    <main class="min-w-0 border-b border-line lg:border-r lg:border-b-0">
      <div data-name="Filter bar" class="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <label class="flex h-8 w-full items-center gap-2 rounded-sm border border-line bg-paper px-2.5 text-muted sm:w-52">
          <svg viewBox="0 0 16 16" class="size-3.5" aria-hidden="true"><circle cx="7" cy="7" r="4.5" class="fill-none stroke-muted" stroke-width="1.5" /><path d="M10.5 10.5 L14 14" class="stroke-muted" stroke-width="1.5" /></svg>
          <span class="flex-1 truncate">Search loads</span><kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">/</kbd>
        </label>
        <div class="flex max-w-full overflow-x-auto rounded-sm border border-line" role="group" aria-label="Status"><button class="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 bg-ink text-paper ">All <span class="font-mono tabular-nums opacity-70">18</span></button><button class="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-ink border-l border-line"><span class="inline-block size-2 shrink-0 bg-signal"></span>Late <span class="font-mono tabular-nums text-muted">3</span></button><button class="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-ink border-l border-line"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned <span class="font-mono tabular-nums text-muted">5</span></button><button class="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-ink border-l border-line"><span class="inline-block size-2 shrink-0 grid place-items-center border border-ink"><span class="size-0.5 bg-ink"></span></span>Loading <span class="font-mono tabular-nums text-muted">2</span></button><button class="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-ink border-l border-line"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit <span class="font-mono tabular-nums text-muted">5</span></button><button class="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-ink border-l border-line"><span class="inline-block size-2 shrink-0 bg-ink"></span>Delivered <span class="font-mono tabular-nums text-muted">3</span></button></div>
        <button class="flex h-8 items-center gap-2 rounded-sm border border-line px-2.5">Filters <span class="font-mono text-xs text-muted">2</span><kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">F</kbd></button>
        <div class="ml-auto hidden items-center gap-3 text-xs text-muted xl:flex">
          <span class="flex items-center gap-1"><kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">J</kbd><kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">K</kbd> move</span>
          <span class="flex items-center gap-1"><kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">A</kbd> assign</span>
        </div>
      </div>

      <div data-name="Loads table" role="table" aria-label="Loads for Wed 23 Dec">
        <div class="hidden border-b border-line bg-surface px-4 py-1.5 text-xs text-muted md:grid md:gap-x-3 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
          <span></span><span>Load</span><span>Customer</span><span>Origin → destination</span><span>Trailer</span><span>Driver</span><span class="text-ink">Pickup ↑</span><span class="text-right">ETA</span><span>Status</span>
        </div>
        <ol>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40213</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 bg-ink"></span>Delivered</span></span>
              <span class="col-span-2 truncate md:col-span-1">Ostley Paper Mill</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Ostley Mills <span class="text-muted">→</span> Carrow Jn</span>
              <span class="hidden font-mono tabular-nums md:block">TR-118</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">TR-118 · 04:30–05:30 · </span>Imran Castell</span>
              <span class="hidden font-mono tabular-nums md:block">04:30–05:30</span>
              <span class="hidden text-right font-mono tabular-nums md:block text-muted">06:35</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 bg-ink"></span>Delivered</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40211</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 bg-ink"></span>Delivered</span></span>
              <span class="col-span-2 truncate md:col-span-1">Hollin Dairy Co-op</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Carrow Jn <span class="text-muted">→</span> Port Sallow</span>
              <span class="hidden font-mono tabular-nums md:block">RF-07</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">RF-07 · 05:00–05:30 · </span>Dana Kettering</span>
              <span class="hidden font-mono tabular-nums md:block">05:00–05:30</span>
              <span class="hidden text-right font-mono tabular-nums md:block text-muted">07:48</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 bg-ink"></span>Delivered</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40212</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 bg-ink"></span>Delivered</span></span>
              <span class="col-span-2 truncate md:col-span-1">Teasel & Marsh Bakers</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Carrow Jn <span class="text-muted">→</span> Fellstead</span>
              <span class="hidden font-mono tabular-nums md:block">BX-31</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">BX-31 · 05:00–05:30 · </span>Rui Abernethy</span>
              <span class="hidden font-mono tabular-nums md:block">05:00–05:30</span>
              <span class="hidden text-right font-mono tabular-nums md:block text-muted">07:06</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 bg-ink"></span>Delivered</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40214</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap font-medium text-signal-text"><span class="inline-block size-2 shrink-0 bg-signal"></span>Late <span class="font-mono tabular-nums">+38</span></span></span>
              <span class="col-span-2 truncate md:col-span-1">Corrin Bay Fisheries</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Corrin Bay <span class="text-muted">→</span> Marrowgate</span>
              <span class="hidden font-mono tabular-nums md:block">RF-11</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">RF-11 · 05:30–06:00 · </span>Petra Vosk</span>
              <span class="hidden font-mono tabular-nums md:block">05:30–06:00</span>
              <span class="hidden text-right font-mono tabular-nums md:block text-signal-text">09:52</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap font-medium text-signal-text"><span class="inline-block size-2 shrink-0 bg-signal"></span>Late <span class="font-mono tabular-nums">+38</span></span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40215</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
              <span class="col-span-2 truncate md:col-span-1">Vantor Glass</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Haverick <span class="text-muted">→</span> Greyhithe</span>
              <span class="hidden font-mono tabular-nums md:block">FB-22</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">FB-22 · 05:30–06:30 · </span>Kofi Ambleside</span>
              <span class="hidden font-mono tabular-nums md:block">05:30–06:30</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">10:15</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40216</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
              <span class="col-span-2 truncate md:col-span-1">Pellow Building Supply</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Carrow Jn <span class="text-muted">→</span> Wendham Cross</span>
              <span class="hidden font-mono tabular-nums md:block">FB-19</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">FB-19 · 06:00–06:30 · </span>Jonas Freel</span>
              <span class="hidden font-mono tabular-nums md:block">06:00–06:30</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">08:40</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem] bg-surface shadow-[inset_2px_0_0_var(--color-brand)]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-brand bg-brand"></span></span>
              <span class="font-mono font-medium tabular-nums text-brand">NF-40217</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap font-medium text-signal-text"><span class="inline-block size-2 shrink-0 bg-signal"></span>Late <span class="font-mono tabular-nums">+22</span></span></span>
              <span class="col-span-2 truncate md:col-span-1">Merrow Pharmacy Supply</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Carrow Jn <span class="text-muted">→</span> Asherby</span>
              <span class="hidden font-mono tabular-nums md:block">RF-03</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">RF-03 · 06:00–06:15 · </span>Mairead Toller</span>
              <span class="hidden font-mono tabular-nums md:block">06:00–06:15</span>
              <span class="hidden text-right font-mono tabular-nums md:block text-signal-text">09:27</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap font-medium text-signal-text"><span class="inline-block size-2 shrink-0 bg-signal"></span>Late <span class="font-mono tabular-nums">+22</span></span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40218</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
              <span class="col-span-2 truncate md:col-span-1">Gale Street Brewery</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Brackenfold <span class="text-muted">→</span> Carrow Jn</span>
              <span class="hidden font-mono tabular-nums md:block">BX-27</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">BX-27 · 06:00–07:00 · </span>Oksana Lyle</span>
              <span class="hidden font-mono tabular-nums md:block">06:00–07:00</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">08:05</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40228</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
              <span class="col-span-2 truncate md:col-span-1">Pellow Building Supply</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Greyhithe <span class="text-muted">→</span> Carrow Jn</span>
              <span class="hidden font-mono tabular-nums md:block">TR-110</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">TR-110 · 06:15–06:45 · </span>Bea Saltmarsh</span>
              <span class="hidden font-mono tabular-nums md:block">06:15–06:45</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">08:20</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40219</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
              <span class="col-span-2 truncate md:col-span-1">Fennick Garden Centres</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Carrow Jn <span class="text-muted">→</span> Tolland Rise</span>
              <span class="hidden font-mono tabular-nums md:block">TR-104</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">TR-104 · 06:30–07:00 · </span>Sven Hallgarth</span>
              <span class="hidden font-mono tabular-nums md:block">06:30–07:00</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">10:30</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 border border-ink bg-[linear-gradient(to_right,var(--color-ink)_50%,transparent_50%)]"></span>In transit</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40220</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap font-medium text-signal-text"><span class="inline-block size-2 shrink-0 bg-signal"></span>Late <span class="font-mono tabular-nums">+15</span></span></span>
              <span class="col-span-2 truncate md:col-span-1">Hollin Dairy Co-op</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Carrow Jn <span class="text-muted">→</span> Sallow Fen</span>
              <span class="hidden font-mono tabular-nums md:block">RF-09</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">RF-09 · 06:30–07:00 · </span>Tomasz Weir</span>
              <span class="hidden font-mono tabular-nums md:block">06:30–07:00</span>
              <span class="hidden text-right font-mono tabular-nums md:block text-signal-text">08:50</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap font-medium text-signal-text"><span class="inline-block size-2 shrink-0 bg-signal"></span>Late <span class="font-mono tabular-nums">+15</span></span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40221</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 grid place-items-center border border-ink"><span class="size-0.5 bg-ink"></span></span>Loading</span></span>
              <span class="col-span-2 truncate md:col-span-1">Ardent Tiles</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Asherby <span class="text-muted">→</span> Haverick</span>
              <span class="hidden font-mono tabular-nums md:block">TR-121</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">TR-121 · 07:00–08:00 · </span>Lena Moravec</span>
              <span class="hidden font-mono tabular-nums md:block">07:00–08:00</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">11:20</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 grid place-items-center border border-ink"><span class="size-0.5 bg-ink"></span></span>Loading</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40222</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 grid place-items-center border border-ink"><span class="size-0.5 bg-ink"></span></span>Loading</span></span>
              <span class="col-span-2 truncate md:col-span-1">Teasel & Marsh Bakers</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Carrow Jn <span class="text-muted">→</span> Corrin Bay</span>
              <span class="hidden font-mono tabular-nums md:block">BX-33</span>
              <span class="col-span-2 truncate md:col-span-1 "><span class="font-mono text-xs text-muted md:hidden">BX-33 · 07:00–07:30 · </span>Nuno Petrell</span>
              <span class="hidden font-mono tabular-nums md:block">07:00–07:30</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">09:45</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-ink"><span class="inline-block size-2 shrink-0 grid place-items-center border border-ink"><span class="size-0.5 bg-ink"></span></span>Loading</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40223</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
              <span class="col-span-2 truncate md:col-span-1">Ostley Paper Mill</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Ostley Mills <span class="text-muted">→</span> Port Sallow</span>
              <span class="hidden font-mono tabular-nums md:block"><span class="text-muted">curtain</span></span>
              <span class="col-span-2 truncate md:col-span-1 text-muted"><span class="font-mono text-xs text-muted md:hidden">no trailer · 08:00–09:00 · </span>—</span>
              <span class="hidden font-mono tabular-nums md:block">08:00–09:00</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">—</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40224</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
              <span class="col-span-2 truncate md:col-span-1">Vantor Glass</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Haverick <span class="text-muted">→</span> Fellstead</span>
              <span class="hidden font-mono tabular-nums md:block"><span class="text-muted">flatbed</span></span>
              <span class="col-span-2 truncate md:col-span-1 text-muted"><span class="font-mono text-xs text-muted md:hidden">no trailer · 08:30–09:30 · </span>—</span>
              <span class="hidden font-mono tabular-nums md:block">08:30–09:30</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">—</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40225</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
              <span class="col-span-2 truncate md:col-span-1">Gale Street Brewery</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Carrow Jn <span class="text-muted">→</span> Greyhithe</span>
              <span class="hidden font-mono tabular-nums md:block">BX-29</span>
              <span class="col-span-2 truncate md:col-span-1 text-muted"><span class="font-mono text-xs text-muted md:hidden">BX-29 · 09:00–10:00 · </span>—</span>
              <span class="hidden font-mono tabular-nums md:block">09:00–10:00</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">—</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40226</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
              <span class="col-span-2 truncate md:col-span-1">Corrin Bay Fisheries</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Corrin Bay <span class="text-muted">→</span> Carrow Jn</span>
              <span class="hidden font-mono tabular-nums md:block"><span class="text-muted">reefer</span></span>
              <span class="col-span-2 truncate md:col-span-1 text-muted"><span class="font-mono text-xs text-muted md:hidden">no trailer · 10:00–11:00 · </span>—</span>
              <span class="hidden font-mono tabular-nums md:block">10:00–11:00</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">—</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
            </li>
            <li class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-b border-line px-4 py-2.5 md:items-center md:gap-y-0 md:py-2 md:grid-cols-[0.75rem_4.75rem_minmax(8rem,1.1fr)_minmax(10.5rem,1.4fr)_3.75rem_minmax(7rem,1fr)_6rem_3.25rem_6.75rem]">
              <span class="hidden md:block"><span class="block size-3 rounded-sm border border-line"></span></span>
              <span class="font-mono font-medium tabular-nums ">NF-40227</span>
              <span class="row-start-1 col-start-2 md:hidden"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
              <span class="col-span-2 truncate md:col-span-1">Fennick Garden Centres</span>
              <span class="col-span-2 truncate text-muted md:col-span-1 md:text-ink">Tolland Rise <span class="text-muted">→</span> Wendham Cross</span>
              <span class="hidden font-mono tabular-nums md:block"><span class="text-muted">curtain</span></span>
              <span class="col-span-2 truncate md:col-span-1 text-muted"><span class="font-mono text-xs text-muted md:hidden">no trailer · 11:00–12:00 · </span>—</span>
              <span class="hidden font-mono tabular-nums md:block">11:00–12:00</span>
              <span class="hidden text-right font-mono tabular-nums md:block ">—</span>
              <span class="hidden md:block"><span class="flex items-center gap-1.5 whitespace-nowrap text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>Unassigned</span></span>
            </li>
        </ol>
        <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs text-muted">
          <span class="font-mono tabular-nums">18 loads · 2,486 km planned · 214 pallets</span>
          <span class="flex items-center gap-1"><kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">Shift</kbd><kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">A</kbd> assign all unassigned by nearest driver</span>
        </div>
      </div>

      <section data-name="Available drivers" class="border-t border-line">
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 px-4 pt-3 pb-1.5">
          <h2 class="text-xs font-medium">Free on shift <span class="font-mono text-muted tabular-nums">4 drivers · 5 loads waiting</span></h2>
          <span class="flex items-center gap-1 text-xs text-muted">drag onto a load or <kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">A</kbd></span>
        </div>
        <ul class="grid border-t border-line sm:grid-cols-2 xl:grid-cols-4">
          <li class="border-b border-line px-4 py-2 sm:border-r xl:border-b-0"><span class="font-medium">Hal Brennock</span><span class="block font-mono text-xs text-muted tabular-nums">yard · C+E, ADR · 8 h 40 min left</span></li>
          <li class="border-b border-line px-4 py-2 xl:border-r xl:border-b-0"><span class="font-medium">Ines Corvale</span><span class="block font-mono text-xs text-muted tabular-nums">yard · C+E · 9 h 10 min left</span></li>
          <li class="border-b border-line px-4 py-2 sm:border-r sm:border-b-0"><span class="font-medium">Yusuf Penhallow</span><span class="block font-mono text-xs text-muted tabular-nums">Fellstead, back 07:55 · 6 h 05 min</span></li>
          <li class="px-4 py-2"><span class="font-medium">Ruth Ardagh</span><span class="block font-mono text-xs text-muted tabular-nums">on break until 07:15 · 7 h 30 min</span></li>
        </ul>
      </section>
    </main>

    <aside data-name="Load detail" class="min-w-0">
      <div class="border-b border-line px-4 py-3">
        <div class="flex items-center justify-between gap-3">
          <span class="font-mono text-base font-medium tabular-nums text-brand">NF-40217</span>
          <span class="flex items-center gap-1.5 whitespace-nowrap font-medium text-signal-text"><span class="inline-block size-2 shrink-0 bg-signal"></span>Late <span class="font-mono tabular-nums">+22 min</span></span>
        </div>
        <h2 class="mt-1 text-xl font-semibold tracking-tight">Merrow Pharmacy Supply</h2>
        <p class="text-muted">Carrow Jn → Wendham Cross → Asherby · <span class="font-mono whitespace-nowrap tabular-nums">142 km</span> · 3 stops</p>
        <dl class="mt-3 grid grid-cols-3 border-y border-line font-mono text-xs tabular-nums">
          <div class="py-2 pr-2"><dt class="font-body text-muted">Driver</dt><dd class="font-body text-sm text-ink">M. Toller</dd></div>
          <div class="border-l border-line px-2 py-2"><dt class="font-body text-muted">Trailer</dt><dd class="text-sm">RF-03</dd></div>
          <div class="border-l border-line py-2 pl-2"><dt class="font-body text-muted">Temp, set 2–8</dt><dd class="text-sm whitespace-nowrap">4.6 °C</dd></div>
        </dl>
      </div>

      <div data-name="Exception" class="border-b border-line border-l-2 border-l-signal px-4 py-3">
        <p class="text-xs font-medium text-signal-text">Exception · held at pickup</p>
        <p class="mt-1">Pallets were not staged at dock 7; departed <span class="font-mono tabular-nums">06:49</span>, 34 min after the window. Asherby receives until <span class="font-mono tabular-nums">09:30</span>; ETA <span class="font-mono tabular-nums">09:27</span> leaves 3 min.</p>
      </div>

      <div data-name="Route" class="border-b border-line px-4 py-3">
        <div class="flex items-baseline justify-between text-xs text-muted"><span>Route</span><span class="font-mono tabular-nums">46 of 142 km</span></div>
        <svg viewBox="0 0 300 34" class="mt-2 h-auto w-full" aria-label="Truck at 46 of 142 km, between Carrow Junction and Wendham Cross">
          <line x1="6" y1="12" x2="294" y2="12" class="stroke-line" stroke-width="2" />
          <line x1="6" y1="12" x2="99" y2="12" class="stroke-ink" stroke-width="2" />
          <rect x="2" y="8" width="8" height="8" class="fill-ink" />
          <rect x="138" y="8" width="8" height="8" class="fill-paper stroke-ink" stroke-width="1.5" />
          <rect x="290" y="8" width="8" height="8" class="fill-paper stroke-ink" stroke-width="1.5" />
          <path d="M99 5 L106 12 L99 19 Z" class="fill-brand" />
          <g class="fill-muted font-mono" font-size="8"><text x="2" y="31">CJD</text><text x="142" y="31" text-anchor="middle">WCX 64 km</text><text x="298" y="31" text-anchor="end">ASH 142 km</text></g>
        </svg>
      </div>

      <div data-name="Stops" class="border-b border-line px-4 py-3">
        <p class="text-xs text-muted">Stops</p>
        <ol class="mt-2">
          <li class="relative grid grid-cols-[1rem_1fr_auto] gap-x-2 pb-3 before:absolute before:top-3 before:bottom-0 before:left-[0.2rem] before:w-px before:bg-line">
            <span class="mt-1.5 size-2 bg-ink"></span>
            <span><span class="font-medium">Carrow Jn, dock 7</span><span class="block text-xs text-muted">Pickup · 18 pallets, 7.9 t · window 06:00–06:15</span></span>
            <span class="text-right font-mono text-xs tabular-nums"><span class="block">in 05:52</span><span class="block text-signal-text">out 06:49</span></span>
          </li>
          <li class="relative grid grid-cols-[1rem_1fr_auto] gap-x-2 pb-3 before:absolute before:top-3 before:bottom-0 before:left-[0.2rem] before:w-px before:bg-line">
            <span class="mt-1.5 size-2 border border-ink bg-paper"></span>
            <span><span class="font-medium">Wendham Cross pharmacy hub</span><span class="block text-xs text-muted">Drop 6 pallets · door B · plan 07:40</span></span>
            <span class="text-right font-mono text-xs tabular-nums"><span class="block">ETA 08:02</span><span class="block text-signal-text">+22</span></span>
          </li>
          <li class="grid grid-cols-[1rem_1fr_auto] gap-x-2">
            <span class="mt-1.5 size-2 border border-ink bg-paper"></span>
            <span><span class="font-medium">Asherby General, stores</span><span class="block text-xs text-muted">Drop 12 pallets · signature + temp log · window 09:00–09:30</span></span>
            <span class="text-right font-mono text-xs tabular-nums"><span class="block">ETA 09:27</span><span class="block text-signal-text">+22</span></span>
          </li>
        </ol>
      </div>

      <div data-name="Notes" class="border-b border-line px-4 py-3">
        <div class="flex items-baseline justify-between"><p class="text-xs text-muted">Notes</p><span class="flex items-center gap-1 text-xs text-muted"><kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">N</kbd> add</span></div>
        <ul class="mt-1.5 divide-y divide-line">
          <li class="py-1.5"><span class="font-mono text-xs text-muted tabular-nums">06:51 · MF</span><p>Called Asherby stores: they hold the dock until 09:30, no later. Driver told to skip the Hollow Lane diversion.</p></li>
          <li class="py-1.5"><span class="font-mono text-xs text-muted tabular-nums">06:20 · yard</span><p>Dock 7 short-staffed; two pickers moved over from dock 3.</p></li>
        </ul>
      </div>

      <div data-name="Documents" class="px-4 py-3">
        <p class="text-xs text-muted">Documents</p>
        <ul class="mt-1.5 divide-y divide-line">
          <li class="flex items-center justify-between gap-3 py-1.5"><span>Bill of lading <span class="font-mono text-xs text-muted">BOL-40217.pdf</span></span><span class="font-mono text-xs text-muted tabular-nums">2 pp</span></li>
          <li class="flex items-center justify-between gap-3 py-1.5"><span>Temperature log <span class="font-mono text-xs text-muted">RF-03, every 5 min</span></span><span class="font-mono text-xs tabular-nums">live</span></li>
          <li class="flex items-center justify-between gap-3 py-1.5"><span>Proof of delivery</span><span class="flex items-center gap-1.5 text-xs text-muted"><span class="inline-block size-2 shrink-0 border border-dashed border-muted"></span>pending</span></li>
        </ul>
        <div class="mt-3 flex flex-wrap gap-2">
          <button class="flex h-8 items-center gap-2 rounded-sm bg-brand px-3 font-medium text-brand-ink">Notify customer <span class="font-mono text-xs opacity-75">C</span></button>
          <button class="flex h-8 items-center gap-2 rounded-sm border border-line px-3">Message driver <kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">M</kbd></button>
          <button class="flex h-8 items-center gap-2 rounded-sm border border-line px-3">Reassign <kbd class="inline-block min-w-4 rounded-sm border border-b-2 border-line bg-paper px-1 text-center font-mono text-xs leading-4 text-muted">R</kbd></button>
        </div>
      </div>
    </aside>
  </div>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
