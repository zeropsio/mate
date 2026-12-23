import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Overpass+Mono:wght@500;700&family=Overpass:wght@400;600;800;900&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(1 0 0);
  --color-surface: oklch(0.962 0 0);
  --color-ink: oklch(0.16 0 0);
  --color-muted: oklch(0.44 0 0);
  --color-line: oklch(0.84 0 0);
  --color-brand: oklch(0.16 0 0);
  --color-brand-ink: oklch(1 0 0);
  --color-vale: oklch(0.56 0.15 148);
  --color-coast: oklch(0.5 0.15 250);
  --color-moor: oklch(0.5 0.15 340);
  --color-harbour: oklch(0.64 0.17 50);
  --font-display: "Overpass", "Helvetica Neue", Arial, sans-serif;
  --font-body: "Overpass", "Helvetica Neue", Arial, sans-serif;
  --font-mono: "Overpass Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.14 0.004 70);
  --color-surface: oklch(0.185 0.006 70);
  --color-ink: oklch(0.84 0.15 78);
  --color-muted: oklch(0.68 0.11 74);
  --color-line: oklch(0.32 0.03 70);
  --color-brand: oklch(0.84 0.15 78);
  --color-brand-ink: oklch(0.14 0.004 70);
  --color-vale: oklch(0.72 0.17 148);
  --color-coast: oklch(0.7 0.13 240);
  --color-moor: oklch(0.68 0.16 340);
  --color-harbour: oklch(0.74 0.16 52);
}
`;

const guidance = `Do
- Name places the way a sign does: station names in font-display 800 or 900, uppercase, tracking 0.06em to 0.1em; sentences in 400 or 600 sentence case beside them.
- Put every time in font-mono 700 with tabular figures; the departure time is the largest thing in its row (24 to 32 px), the journey's own times up to 56 px.
- Colour belongs to lines only: vale, coast, moor and harbour, as bars, route strokes, leg chips and the map. Everything else is ink on paper (amber on near-black in the dark theme).
- Draw a journey as a vertical line in its line colour, 8 px wide, with stops as rings (paper fill, ink stroke 3 px), the boarding and leaving stops as larger rings, and a change as a dashed walking segment in ink.
- Platform badges are signs: a 40 px ink square with the number in paper at 22 px 900, a tiny PLAT. label above it; the same badge in lists at 28 px.
- Show disruption and delay by inversion: bg-ink text-paper blocks with a drawn warning triangle, the scheduled time struck through and the expected time beside it in a black box. Never by a new colour.
- Keep a departure-board rhythm: equal rows (64 px on desktop), rules between them, column heads in 11 px 800 caps tracked 0.12em.
- In the dark theme ink is amber: keep the header on paper (dark: variants) so only disruptions and delays light up as amber blocks.
- Draw maps in SVG at 45 and 90 degree angles only, line strokes 6 to 8 px, interchanges as capsules, labels in caps.
- Working pages: fields are white boxes with a 2 px ink line and a bold label; tables are departure boards, times in mono and line colour as a chip; headings stay under 48 px.
Never
- Any hue that is not a line colour: no red for delays, no green for on time, no blue links. "On time" is a word.
- Light weights, italics, rounded friendly cards, shadows or gradients: signage is flat and high contrast.
- Station names in sentence case, or times in a proportional font.
- Thin grey text on white for anything a traveller must read at a glance; muted is for secondary facts only.
- Photos, illustrations or emoji: pictograms are drawn (train, walk, warning) as simple filled SVG shapes.
- Curves or arbitrary angles in the map, or a line drawn in two colours.`;

const sample = `<!doctype html>
<title>Harrow Vale to Saltmere Quay · Vale &amp; Coast Railway</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper text-ink font-body antialiased">
  <header data-name="Header" class="bg-ink text-paper dark:border-b dark:border-line dark:bg-paper dark:text-ink">
    <div class="mx-auto flex h-16 max-w-[1360px] items-center gap-4 px-4 lg:px-8">
      <svg viewBox="0 0 32 32" class="size-8 shrink-0" aria-hidden="true"><rect width="32" height="32" class="fill-paper dark:fill-ink" /><path d="M6 25 L17 7 M15 25 L26 7" class="stroke-ink dark:stroke-paper" stroke-width="3.5" /><path d="M4 18 H28" class="stroke-ink dark:stroke-paper" stroke-width="2" /></svg>
      <span class="text-sm leading-tight font-black tracking-[0.12em] uppercase sm:text-base">Vale &amp; Coast<span class="block font-semibold tracking-[0.2em] opacity-80 sm:inline sm:pl-2">Railway</span></span>
      <nav class="ml-auto hidden gap-8 text-sm font-extrabold tracking-[0.1em] uppercase md:flex">
        <a class="border-b-[3px] border-paper pb-1 dark:border-ink">Journeys</a><a class="pb-1 opacity-75">Live departures</a><a class="pb-1 opacity-75">Tickets</a><a class="pb-1 opacity-75">Lines</a>
      </nav>
    </div>
  </header>

  <section data-name="Search" class="border-b-4 border-ink">
    <div class="mx-auto grid max-w-[1360px] gap-4 px-4 py-6 lg:grid-cols-[auto_auto_minmax(0,1fr)_auto] lg:items-end lg:gap-8 lg:px-8 lg:py-8">
      <div><p class="text-[11px] font-extrabold tracking-[0.14em] text-muted uppercase">From</p><p class="mt-1 text-3xl leading-none font-black tracking-[0.04em] uppercase lg:text-5xl lg:whitespace-nowrap">Harrow Vale</p></div>
      <svg viewBox="0 0 40 24" class="hidden h-6 w-10 lg:mb-2 lg:block" aria-hidden="true"><path d="M2 12 H34 M26 4 L35 12 L26 20" class="fill-none stroke-ink" stroke-width="4" /></svg>
      <div><p class="text-[11px] font-extrabold tracking-[0.14em] text-muted uppercase">To</p><p class="mt-1 text-3xl leading-none font-black tracking-[0.04em] uppercase lg:text-5xl lg:whitespace-nowrap">Saltmere Quay</p></div>
      <div class="flex flex-wrap items-center gap-3 lg:justify-end">
        <p class="text-sm font-semibold">Wed 23 Dec<span class="mx-2 inline-block h-[0.8em] w-[2px] bg-current align-[-0.05em]"></span>leave after <span class="font-mono font-bold">14:30</span></p>
        <button class="h-11 border-[3px] border-ink px-4 text-sm font-extrabold tracking-[0.1em] uppercase">Change</button>
      </div>
    </div>
  </section>

  <section data-name="Disruption" class="bg-ink text-paper">
    <div class="mx-auto flex max-w-[1360px] gap-4 px-4 py-4 lg:items-center lg:px-8">
      <svg viewBox="0 0 32 28" class="mt-0.5 h-7 w-8 shrink-0 lg:mt-0" aria-hidden="true"><path d="M16 1 L31 27 H1 Z" class="fill-paper" /><path d="M16 10 V18" class="stroke-ink" stroke-width="3.5" /><rect x="14.25" y="21" width="3.5" height="3.5" class="fill-ink" /></svg>
      <p class="text-[15px] leading-snug"><span class="mr-2 inline-flex items-center gap-2 align-middle"><span class="h-3 w-6 bg-coast"></span><b class="font-extrabold tracking-[0.1em] uppercase">Coast Line</b></span>Single-line working between Kettle Junction and Brineford until 18:00 after a signal fault. Trains may be held for up to 10 minutes.</p>
      <a class="ml-auto hidden shrink-0 text-sm font-extrabold tracking-[0.1em] whitespace-nowrap uppercase underline decoration-2 underline-offset-4 lg:block">Details</a>
    </div>
  </section>

  <main class="mx-auto grid max-w-[1360px] gap-12 px-4 py-8 lg:grid-cols-[minmax(0,540px)_minmax(0,1fr)] lg:gap-16 lg:px-8 lg:py-12">
    <section data-name="Chosen journey">
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b-4 border-ink pb-4">
        <div>
          <p class="text-[11px] font-extrabold tracking-[0.14em] text-muted uppercase">Your journey</p>
          <p class="mt-2 font-mono text-[32px] leading-none font-bold whitespace-nowrap tabular-nums sm:text-[40px] lg:text-[56px]">14:42<span class="mx-2 text-muted lg:mx-3">–</span>15:57</p>
        </div>
        <div class="flex items-baseline gap-3 text-sm leading-tight font-semibold whitespace-nowrap sm:block sm:text-right"><p class="font-mono text-lg font-bold">1 h 15</p><p class="text-muted">1 change</p></div>
      </div>

      <ol data-name="Route diagram" class="mt-6">
        <li class="grid grid-cols-[52px_24px_minmax(0,1fr)_auto] gap-x-2 lg:grid-cols-[64px_32px_minmax(0,1fr)_auto] lg:gap-x-3">
          <span class="pt-1 font-mono text-base font-bold tabular-nums lg:text-xl">14:42</span>
          <span class="relative flex justify-center"><span class="absolute top-4 bottom-0 w-2 bg-vale"></span><span class="relative mt-1 size-6 rounded-full border-[5px] border-ink bg-paper"></span></span>
          <div class="pb-5">
            <p class="text-lg leading-tight font-black tracking-[0.06em] uppercase lg:text-xl">Harrow Vale</p>
            <p class="mt-1 flex items-center gap-2 text-sm font-semibold"><span class="h-3 w-5 bg-vale"></span>Vale Line towards Kettle Junction</p>
          </div>
          <span class="text-center"><span class="block text-[10px] font-extrabold tracking-[0.12em] uppercase">Plat.</span><span class="inline-grid size-8 place-items-center bg-ink text-lg lg:size-10 lg:text-[22px] leading-none font-black text-paper">2</span></span>
        </li>
        <li class="grid grid-cols-[52px_24px_minmax(0,1fr)_auto] gap-x-2 lg:grid-cols-[64px_32px_minmax(0,1fr)_auto] lg:gap-x-3">
          <span class="font-mono text-sm leading-7 text-muted tabular-nums">14:49<br />14:55<br />15:03</span>
          <span class="relative flex flex-col items-center gap-[15px] pt-2"><span class="absolute inset-y-0 w-2 bg-vale"></span><span class="relative size-3 rounded-full border-[3px] border-ink bg-paper"></span><span class="relative size-3 rounded-full border-[3px] border-ink bg-paper"></span><span class="relative size-3 rounded-full border-[3px] border-ink bg-paper"></span></span>
          <p class="pb-4 text-sm leading-7 font-semibold tracking-[0.06em] text-muted uppercase">Orrin Mill<br />Copse End<br />Tallow Bridge</p>
        </li>
        <li class="grid grid-cols-[52px_24px_minmax(0,1fr)_auto] gap-x-2 lg:grid-cols-[64px_32px_minmax(0,1fr)_auto] lg:gap-x-3">
          <span class="pt-1 font-mono text-base font-bold tabular-nums lg:text-xl">15:11</span>
          <span class="relative flex justify-center"><span class="absolute top-0 h-4 w-2 bg-vale"></span><span class="relative mt-1 size-6 rounded-full border-[5px] border-ink bg-paper"></span></span>
          <div class="pb-3"><p class="text-lg leading-tight font-black tracking-[0.06em] uppercase lg:text-xl">Kettle Junction</p><p class="mt-1 text-sm font-semibold">Arrive</p></div>
          <span class="text-center"><span class="block text-[10px] font-extrabold tracking-[0.12em] uppercase">Plat.</span><span class="inline-grid size-8 place-items-center bg-ink text-lg lg:size-10 lg:text-[22px] leading-none font-black text-paper">4</span></span>
        </li>
        <li data-name="Change" class="grid grid-cols-[52px_24px_minmax(0,1fr)_auto] gap-x-2 lg:grid-cols-[64px_32px_minmax(0,1fr)_auto] lg:gap-x-3">
          <span></span>
          <span class="flex justify-center"><span class="w-0 border-l-[3px] border-dashed border-ink"></span></span>
          <div class="col-span-2 my-2 flex items-start gap-3 border-y-2 border-ink py-3">
            <svg viewBox="0 0 20 28" class="h-7 w-5 shrink-0" aria-hidden="true"><circle cx="11" cy="3.5" r="3" class="fill-ink" /><path d="M10 8 L6 15 L9 16 L8 27 M10 8 L13 16 L17 18 M9 16 L13 27 M10 9 L4 13" class="fill-none stroke-ink" stroke-width="2.6" stroke-linecap="square" /></svg>
            <p class="text-sm leading-snug"><b class="font-extrabold tracking-[0.08em] uppercase">Change<span class="mx-2 inline-block h-[0.8em] w-[2px] bg-current align-[-0.05em]"></span>9 min</b><br />Walk from platform 4 to platform 7 over the footbridge, about 3 minutes.</p>
          </div>
        </li>
        <li class="grid grid-cols-[52px_24px_minmax(0,1fr)_auto] gap-x-2 lg:grid-cols-[64px_32px_minmax(0,1fr)_auto] lg:gap-x-3">
          <span class="pt-1 font-mono tabular-nums"><s class="block text-sm text-muted">15:20</s><span class="inline-block bg-ink px-1 text-base font-bold text-paper lg:text-xl">15:26</span></span>
          <span class="relative flex justify-center"><span class="absolute top-4 bottom-0 w-2 bg-coast"></span><span class="relative mt-4 size-6 rounded-full border-[5px] border-ink bg-paper"></span></span>
          <div class="pt-3 pb-5">
            <p class="text-lg leading-tight font-black tracking-[0.06em] uppercase lg:text-xl">Kettle Junction</p>
            <p class="mt-1 flex items-center gap-2 text-sm font-semibold"><span class="h-3 w-5 bg-coast"></span>Coast Line towards Saltmere Quay</p>
            <p class="mt-2 inline-block bg-ink px-2 py-1 text-[13px] font-extrabold tracking-[0.08em] text-paper uppercase">6 min late<span class="mx-2 inline-block h-[0.8em] w-[2px] bg-current align-[-0.05em]"></span>held at signal</p>
          </div>
          <span class="text-center pt-3"><span class="block text-[10px] font-extrabold tracking-[0.12em] uppercase">Plat.</span><span class="inline-grid size-8 place-items-center bg-ink text-lg lg:size-10 lg:text-[22px] leading-none font-black text-paper">7</span></span>
        </li>
        <li class="grid grid-cols-[52px_24px_minmax(0,1fr)_auto] gap-x-2 lg:grid-cols-[64px_32px_minmax(0,1fr)_auto] lg:gap-x-3">
          <span class="font-mono text-sm leading-7 text-muted tabular-nums">15:38<br />15:47</span>
          <span class="relative flex flex-col items-center gap-[15px] pt-2"><span class="absolute inset-y-0 w-2 bg-coast"></span><span class="relative size-3 rounded-full border-[3px] border-ink bg-paper"></span><span class="relative size-3 rounded-full border-[3px] border-ink bg-paper"></span></span>
          <p class="pb-4 text-sm leading-7 font-semibold tracking-[0.06em] text-muted uppercase">Brineford<br />Gull Point</p>
        </li>
        <li class="grid grid-cols-[52px_24px_minmax(0,1fr)_auto] gap-x-2 lg:grid-cols-[64px_32px_minmax(0,1fr)_auto] lg:gap-x-3">
          <span class="pt-1 font-mono tabular-nums"><s class="block text-sm text-muted">15:51</s><span class="inline-block bg-ink px-1 text-base font-bold text-paper lg:text-xl">15:57</span></span>
          <span class="relative flex justify-center"><span class="absolute top-0 h-8 w-2 bg-coast"></span><span class="relative mt-4 size-6 rounded-full border-[5px] border-ink bg-paper"></span></span>
          <div class="pt-3"><p class="text-lg leading-tight font-black tracking-[0.06em] uppercase lg:text-xl">Saltmere Quay</p><p class="mt-1 text-sm font-semibold">Arrive<span class="mx-2 inline-block h-[0.8em] w-[2px] bg-current align-[-0.05em]"></span>exit for the ferry and Quay Street</p></div>
          <span class="text-center pt-3"><span class="block text-[10px] font-extrabold tracking-[0.12em] uppercase">Plat.</span><span class="inline-grid size-8 place-items-center bg-ink text-lg lg:size-10 lg:text-[22px] leading-none font-black text-paper">1</span></span>
        </li>
      </ol>

      <div class="mt-8 flex flex-wrap items-center gap-3 border-t-4 border-ink pt-5">
        <p class="mr-auto text-sm font-semibold">Anytime Day Single <span class="ml-1 font-mono text-lg font-bold">£14.80</span></p>
        <button class="h-12 bg-ink px-6 text-sm font-extrabold tracking-[0.12em] text-paper uppercase">Buy ticket</button>
        <button class="h-12 border-[3px] border-ink px-5 text-sm font-extrabold tracking-[0.12em] uppercase">Live</button>
      </div>
    </section>

    <div class="min-w-0 space-y-12">
      <section data-name="Other departures">
        <div class="flex items-end justify-between border-b-4 border-ink pb-3">
          <h2 class="text-2xl leading-none font-black tracking-[0.06em] uppercase">Departures</h2>
          <p class="text-sm font-semibold text-muted"><span class="hidden sm:inline">Harrow Vale</span><span class="mx-2 hidden h-[0.8em] w-[2px] bg-current align-[-0.05em] sm:inline-block"></span>updated <span class="font-mono font-bold text-ink">14:31</span></p>
        </div>
        <div class="hidden grid-cols-[80px_80px_minmax(0,1fr)_72px_56px_120px] gap-4 border-b border-ink py-2 text-[11px] font-extrabold tracking-[0.12em] uppercase md:grid">
          <span>Depart</span><span>Arrive</span><span>Route</span><span>Time</span><span>Plat.</span><span class="text-right">Status</span>
        </div>
        <ol class="divide-y divide-line">
          <li class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 text-muted md:h-16 md:grid-cols-[80px_80px_minmax(0,1fr)_72px_56px_120px] md:py-0">
            <span class="font-mono text-2xl font-bold tabular-nums">14:12</span>
            <span class="font-mono text-lg font-bold tabular-nums md:text-2xl">15:21</span>
            <span class="col-span-3 row-start-2 flex items-center gap-2 text-sm font-semibold md:col-span-1 md:col-start-3 md:row-start-1"><span class="flex"><span class="h-2.5 w-8 bg-vale opacity-50"></span><span class="h-2.5 w-8 bg-coast opacity-50"></span></span>Change at Kettle Jn</span>
            <span class="hidden font-mono font-bold md:block">1 h 09</span>
            <span class="hidden md:block"><span class="grid size-7 place-items-center border-2 border-muted text-sm font-black">2</span></span>
            <span class="col-start-3 row-start-1 text-right text-sm font-extrabold tracking-[0.08em] uppercase md:col-start-6">Departed</span>
          </li>
          <li class="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 bg-surface py-3 md:h-16 md:grid-cols-[80px_80px_minmax(0,1fr)_72px_56px_120px] md:py-0">
            <span class="absolute inset-y-0 -left-4 w-1.5 bg-ink md:-left-3"></span>
            <span class="font-mono text-2xl font-bold tabular-nums">14:42</span>
            <span class="font-mono text-lg font-bold tabular-nums md:text-2xl">15:57</span>
            <span class="col-span-3 row-start-2 flex items-center gap-2 text-sm font-semibold md:col-span-1 md:col-start-3 md:row-start-1"><span class="flex"><span class="h-2.5 w-8 bg-vale"></span><span class="h-2.5 w-8 bg-coast"></span></span>Change at Kettle Jn</span>
            <span class="hidden font-mono font-bold md:block">1 h 15</span>
            <span class="hidden md:block"><span class="grid size-7 place-items-center bg-ink text-sm font-black text-paper">2</span></span>
            <span class="col-start-3 row-start-1 text-right md:col-start-6"><span class="bg-ink px-1.5 py-0.5 font-mono text-sm font-bold text-paper">+6</span></span>
          </li>
          <li class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 md:h-16 md:grid-cols-[80px_80px_minmax(0,1fr)_72px_56px_120px] md:py-0">
            <span class="font-mono text-2xl font-bold tabular-nums">14:58</span>
            <span class="font-mono text-lg font-bold tabular-nums md:text-2xl">16:19</span>
            <span class="col-span-3 row-start-2 flex items-center gap-2 text-sm font-semibold md:col-span-1 md:col-start-3 md:row-start-1"><span class="flex"><span class="h-2.5 w-8 bg-vale"></span><span class="h-2.5 w-5 bg-coast"></span><span class="h-2.5 w-5 bg-harbour"></span></span>2 changes</span>
            <span class="hidden font-mono font-bold md:block">1 h 21</span>
            <span class="hidden md:block"><span class="grid size-7 place-items-center bg-ink text-sm font-black text-paper">2</span></span>
            <span class="col-start-3 row-start-1 text-right text-sm font-extrabold tracking-[0.08em] uppercase md:col-start-6">On time</span>
          </li>
          <li class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 md:h-16 md:grid-cols-[80px_80px_minmax(0,1fr)_72px_56px_120px] md:py-0">
            <span class="font-mono text-2xl font-bold tabular-nums">15:12</span>
            <span class="font-mono text-lg font-bold tabular-nums md:text-2xl">16:21</span>
            <span class="col-span-3 row-start-2 flex items-center gap-2 text-sm font-semibold md:col-span-1 md:col-start-3 md:row-start-1"><span class="flex"><span class="h-2.5 w-8 bg-vale"></span><span class="h-2.5 w-8 bg-coast"></span></span>Change at Kettle Jn</span>
            <span class="hidden font-mono font-bold md:block">1 h 09</span>
            <span class="hidden md:block"><span class="grid size-7 place-items-center bg-ink text-sm font-black text-paper">2</span></span>
            <span class="col-start-3 row-start-1 text-right text-sm font-extrabold tracking-[0.08em] uppercase md:col-start-6">On time</span>
          </li>
          <li class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 md:h-16 md:grid-cols-[80px_80px_minmax(0,1fr)_72px_56px_120px] md:py-0">
            <span class="font-mono text-2xl font-bold tabular-nums line-through decoration-[3px]">15:42</span>
            <span class="font-mono text-lg font-bold text-muted tabular-nums md:text-2xl">16:51</span>
            <span class="col-span-3 row-start-2 flex items-center gap-2 text-sm font-semibold md:col-span-1 md:col-start-3 md:row-start-1"><span class="flex"><span class="h-2.5 w-8 bg-vale"></span><span class="h-2.5 w-8 bg-coast"></span></span>Change at Kettle Jn</span>
            <span class="hidden font-mono font-bold text-muted md:block">1 h 09</span>
            <span class="hidden md:block"><span class="grid size-7 place-items-center border-2 border-ink text-sm font-black">2</span></span>
            <span class="col-start-3 row-start-1 text-right md:col-start-6"><span class="bg-ink px-1.5 py-0.5 text-[13px] font-extrabold tracking-[0.08em] text-paper uppercase">Cancelled</span></span>
          </li>
        </ol>
      </section>

      <section data-name="Line map">
        <div class="flex flex-wrap items-end justify-between gap-3 border-b-4 border-ink pb-3">
          <h2 class="text-2xl leading-none font-black tracking-[0.06em] uppercase">Lines</h2>
          <ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs font-extrabold tracking-[0.08em] uppercase">
            <li class="flex items-center gap-1.5"><span class="h-2.5 w-5 bg-vale"></span>Vale</li>
            <li class="flex items-center gap-1.5"><span class="h-2.5 w-5 bg-coast"></span>Coast</li>
            <li class="flex items-center gap-1.5"><span class="h-2.5 w-5 bg-moor"></span>Moor</li>
            <li class="flex items-center gap-1.5"><span class="h-2.5 w-5 bg-harbour"></span>Harbour</li>
          </ul>
        </div>
        <div class="mt-4 overflow-x-auto">
          <svg viewBox="0 0 680 380" class="h-auto w-[560px] md:w-full" role="img" aria-label="Line map with the route from Harrow Vale to Saltmere Quay">
            <path d="M300 380 V352 L338 314 H470 L486 304 H680 V380 Z" class="fill-surface" />
            <g class="stroke-line" stroke-width="1.5"><path d="M360 330 H400 M440 320 H480 M520 335 H560 M600 320 H640 M430 355 H470 M560 360 H600" /></g>
            <text x="560" y="350" class="fill-muted font-body" font-size="11" font-weight="800" letter-spacing="3">SALT BAY</text>
            <g fill="none" stroke-linejoin="round">
              <path d="M290 230 V100 L340 50 H420" class="stroke-coast" stroke-width="6" opacity="0.4" />
              <path d="M290 230 H630" class="stroke-moor" stroke-width="6" opacity="0.4" />
              <path d="M370 290 L320 340 H200" class="stroke-harbour" stroke-width="6" opacity="0.4" />
              <path d="M90 40 V160 L160 230 H290" class="stroke-vale" stroke-width="8" />
              <path d="M290 230 L350 290 H600" class="stroke-coast" stroke-width="8" />
            </g>
            <g class="fill-paper stroke-ink" stroke-width="3">
              <circle cx="90" cy="40" r="9" /><circle cx="90" cy="90" r="6" /><circle cx="90" cy="140" r="6" /><circle cx="200" cy="230" r="6" />
              <rect x="278" y="214" width="24" height="32" rx="12" />
              <rect x="356" y="278" width="28" height="24" rx="12" />
              <circle cx="470" cy="290" r="6" /><circle cx="600" cy="290" r="9" />
              <circle cx="420" cy="50" r="6" /><circle cx="290" cy="140" r="6" /><circle cx="460" cy="230" r="6" /><circle cx="630" cy="230" r="6" /><circle cx="200" cy="340" r="6" />
            </g>
            <g class="fill-ink font-body" font-size="12" font-weight="800" letter-spacing="1.2">
              <text x="108" y="45" font-size="14" font-weight="900">HARROW VALE</text>
              <text x="104" y="94" class="fill-muted">ORRIN MILL</text><text x="104" y="144" class="fill-muted">COPSE END</text><text x="214" y="214" class="fill-muted" text-anchor="middle">TALLOW BRIDGE</text>
              <text x="270" y="260" font-size="14" font-weight="900" text-anchor="end">KETTLE JUNCTION</text>
              <text x="392" y="274" class="fill-muted">BRINEFORD</text><text x="450" y="314" class="fill-muted">GULL POINT</text>
              <text x="600" y="276" font-size="14" font-weight="900" text-anchor="middle">SALTMERE QUAY</text>
              <text x="436" y="54" class="fill-muted">NORTHCLIFF</text><text x="304" y="144" class="fill-muted">ASHBY</text><text x="460" y="216" class="fill-muted" text-anchor="middle">LARKHILL</text><text x="630" y="216" class="fill-muted" text-anchor="middle">FENNICK MOOR</text><text x="186" y="344" class="fill-muted" text-anchor="end">PORT ANNICK</text>
            </g>
          </svg>
        </div>
      </section>
    </div>
  </main>

  <footer data-name="Footer" class="border-t-4 border-ink">
    <div class="mx-auto flex max-w-[1360px] flex-wrap gap-x-8 gap-y-2 px-4 py-6 text-sm font-semibold lg:px-8">
      <span class="font-extrabold tracking-[0.1em] uppercase">Travel help 0300 555 0144</span><span class="text-muted">Step-free at Harrow Vale, Kettle Junction platforms 4 and 7, Saltmere Quay</span>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
