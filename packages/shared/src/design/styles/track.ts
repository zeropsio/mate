import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,600;0,700;1,700;1,800&family=Barlow:wght@400;500;600;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.985 0.003 95);
  --color-surface: oklch(0.955 0.005 95);
  --color-ink: oklch(0.19 0.012 260);
  --color-muted: oklch(0.46 0.012 260);
  --color-line: oklch(0.87 0.006 260);
  --color-brand: oklch(0.575 0.2 38);
  --color-brand-ink: oklch(0.99 0.003 95);
  --color-vest: oklch(0.5 0.13 152);
  --color-vest-ink: oklch(0.99 0.003 95);
  --color-band: oklch(0.2 0.014 260);
  --color-band-ink: oklch(0.96 0.004 95);
  --color-band-muted: oklch(0.72 0.01 260);
  --color-band-line: oklch(0.36 0.014 260);
  --color-flood: oklch(0.985 0.003 95);
  --font-display: "Barlow Condensed", "Arial Narrow", sans-serif;
  --font-body: "Barlow", "Helvetica Neue", sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.165 0.014 255);
  --color-surface: oklch(0.205 0.016 255);
  --color-ink: oklch(0.96 0.004 95);
  --color-muted: oklch(0.73 0.012 255);
  --color-line: oklch(0.31 0.016 255);
  --color-brand: oklch(0.71 0.185 44);
  --color-brand-ink: oklch(0.15 0.014 255);
  --color-vest: oklch(0.7 0.15 150);
  --color-vest-ink: oklch(0.15 0.014 255);
  --color-band: oklch(0.225 0.02 250);
  --color-band-ink: oklch(0.96 0.004 95);
  --color-band-muted: oklch(0.74 0.012 255);
  --color-band-line: oklch(0.36 0.02 250);
  --color-flood: oklch(0.34 0.04 232);
}
`;

const guidance = `Do
- Set every heading, figure and label in Barlow Condensed italic 700 or 800 (font-display italic font-extrabold), uppercase, leading 0.85 to 0.95, tracking -0.01em; the race or page title 96 to 176 px. Barlow 400 to 600 at 15 to 17 px for running text, never italic.
- Use tabular-nums on everything with a figure (put it on body), and right-align times, paces and percentages in tables.
- Put the skewed highlight behind the two or three numbers that matter on a screen: a span with -skew-x-8 bg-brand px-2 text-brand-ink, the figure inside un-skewed with skew-x-8.
- Separate sections with a lane-stripe rule: a 14 to 22 px tall block of parallel 2 px lines (bg-[repeating-linear-gradient(var(--color-ink)_0_2px,transparent_2px_6px)]), never a soft divider.
- Mark club members with the vest colour: a 4 px bg-vest bar at the row's start, or a bg-vest tag; brand orange is for records, winners and the one action.
- Draw maps and profiles as SVG on bg-band: thin band-line roads, a 6 px brand route, numbered km markers as small circles, an elevation area with a 1 px axis and km ticks.
- Lean the layout forward: big italic figures, dates in skewed blocks, tight row heights (40 to 44 px) in tables with 1 px border-line rules.
- Working pages: fields are boxes with a 2 px line and a condensed italic label; tables are results with times right-aligned and the skewed highlight on one figure; a page heading stays under 72 px.
Never
- Upright display type, or italic body text.
- Rounded cards, soft shadows or pill buttons: corners are square, edges are rules.
- Proportional figures in a column of times.
- The highlight bar on more than three things a screen, or on words instead of numbers.
- Gradients other than the dark theme's floodlight glow at the top of the page.
- Sport icons (shoes, stopwatches, medals): draw the course, the profile or the hare instead, or let the number speak.`;

const sample = `<!doctype html>
<title>Harrowgate 10K · Results</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper text-ink font-body tabular-nums antialiased">
  <div class="bg-[radial-gradient(ellipse_40%_55%_at_12%_-12%,var(--color-flood),transparent),radial-gradient(ellipse_40%_55%_at_88%_-12%,var(--color-flood),transparent)]">
  <header data-name="Club bar" class="mx-auto flex max-w-[1344px] items-center justify-between gap-6 px-5 pt-5 pb-4 lg:px-12">
    <a class="flex items-center gap-3">
      <svg viewBox="0 0 84 44" class="w-14 shrink-0 lg:w-16" aria-hidden="true"><path d="M3 31c9-8 22-12 37-11 5-6 11-10 17-11l7-8-1 9 9-6-5 9c6 2 11 5 10 9l-9 1c-4 6-12 10-21 10l11 10h-8L39 35c-9 2-19 2-27 0L2 43 1 39l10-7z" class="fill-ink"/><path d="M0 22h22M4 14h18" class="stroke-brand" stroke-width="3"/></svg>
      <span class="font-display text-xl leading-[0.85] font-extrabold uppercase italic lg:text-2xl">Harrowgate<br/>Harriers</span>
    </a>
    <nav class="hidden items-center gap-8 font-display text-lg font-bold uppercase italic lg:flex">
      <a class="text-brand">Results</a><a>Records</a><a>Fixtures</a><a>Training</a><a>Join</a>
    </nav>
    <p class="hidden text-sm text-muted sm:block">Est. 1961 · 412 members</p>
  </header>
  <div class="mx-auto max-w-[1344px] px-5 lg:px-12"><div class="h-[14px] bg-[repeating-linear-gradient(var(--color-ink)_0_2px,transparent_2px_6px)]"></div></div>

  <section data-name="Race" class="mx-auto grid max-w-[1344px] gap-10 px-5 pt-10 pb-12 lg:grid-cols-12 lg:gap-12 lg:px-12 lg:pt-14 lg:pb-16">
    <div class="lg:col-span-7">
      <p class="font-display text-lg font-bold tracking-wide text-brand uppercase italic">Results · Sunday 17 January 2027</p>
      <h1 class="mt-3 font-display text-[3.2rem] leading-[0.82] font-extrabold tracking-[-0.01em] uppercase italic sm:text-[6rem] lg:text-[9rem]">Harrowgate<span class="flex items-center gap-4 lg:gap-6"><span class="text-[1.9em]">10K</span><span class="h-[0.42em] flex-1 bg-[repeating-linear-gradient(var(--color-brand)_0_3px,transparent_3px_9px)] lg:bg-[repeating-linear-gradient(var(--color-brand)_0_4px,transparent_4px_13px)]"></span></span></h1>
      <dl class="mt-8 grid grid-cols-3 gap-x-6 gap-y-5 border-t border-line pt-5 whitespace-nowrap sm:grid-cols-5">
        <div><dt class="text-sm text-muted">Finishers</dt><dd class="font-display text-3xl font-extrabold italic sm:text-4xl">486</dd></div>
        <div><dt class="text-sm text-muted">Harriers</dt><dd class="font-display text-3xl font-extrabold text-vest italic sm:text-4xl">63</dd></div>
        <div><dt class="text-sm text-muted">Club PBs</dt><dd class="font-display text-3xl font-extrabold italic sm:text-4xl">14</dd></div>
        <div><dt class="text-sm text-muted">Start</dt><dd class="font-display text-3xl font-extrabold italic sm:text-4xl">4 °C</dd></div>
        <div><dt class="text-sm text-muted">Wind</dt><dd class="font-display text-3xl font-extrabold italic sm:text-4xl">NW 12</dd></div>
      </dl>
    </div>
    <div class="grid content-end gap-8 lg:col-span-5">
      <div class="border-l-4 border-ink pl-5">
        <p class="font-display text-lg font-bold uppercase italic">First man</p>
        <p class="mt-1 font-display text-7xl leading-none font-extrabold italic lg:text-[5.5rem]"><span class="inline-block -skew-x-8 bg-ink px-3 text-paper"><span class="inline-block skew-x-8">31:12</span></span></p>
        <p class="mt-3 text-[17px]"><b class="font-semibold">Callum Okafor</b> <span class="text-muted">· Wharfe AC · SM</span></p>
      </div>
      <div class="border-l-4 border-vest pl-5">
        <p class="font-display text-lg font-bold uppercase italic">First woman <span class="text-brand">· New club record</span></p>
        <p class="mt-1 font-display text-7xl leading-none font-extrabold italic lg:text-[5.5rem]"><span class="inline-block -skew-x-8 bg-brand px-3 text-brand-ink"><span class="inline-block skew-x-8">34:05</span></span></p>
        <p class="mt-3 text-[17px]"><b class="font-semibold">Aoife Lindqvist</b> <span class="text-muted">· Harrowgate Harriers · SW · 41 s under her own record</span></p>
      </div>
    </div>
  </section>
  </div>

  <main class="mx-auto grid max-w-[1344px] gap-14 px-5 pb-16 lg:grid-cols-12 lg:gap-12 lg:px-12 lg:pb-24">
    <section data-name="Results" class="lg:col-span-8">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <h2 class="font-display text-4xl leading-none font-extrabold uppercase italic lg:text-5xl">Finishers</h2>
        <div class="flex border-2 border-ink font-display text-base font-bold uppercase italic">
          <button type="button" class="bg-ink px-3 py-1.5 text-paper sm:px-4">All</button>
          <button type="button" class="border-l-2 border-ink px-3 py-1.5 sm:px-4">Women</button>
          <button type="button" class="border-l-2 border-ink px-3 py-1.5 sm:px-4">Men</button>
          <button type="button" class="border-l-2 border-ink px-3 py-1.5 sm:px-4">Harriers</button>
        </div>
      </div>
      <table class="mt-5 w-full border-t-2 border-ink text-left text-[15px]">
        <thead class="font-display text-sm font-bold text-muted uppercase italic">
          <tr class="border-b border-line">
            <th class="w-10 py-2.5 font-bold">Pos</th><th class="hidden py-2.5 font-bold sm:table-cell">Bib</th><th class="py-2.5 font-bold">Name</th><th class="hidden py-2.5 font-bold md:table-cell">Cat</th><th class="py-2.5 text-right font-bold">Chip</th><th class="hidden py-2.5 text-right font-bold sm:table-cell">/km</th><th class="py-2.5 text-right font-bold">AG %</th>
          </tr>
        </thead>
        <tbody class="[&_td]:py-2.5">
          <tr class="border-b border-line"><td class="font-display text-xl font-extrabold italic"><span class="inline-block -skew-x-8 bg-ink px-1.5 text-paper"><span class="inline-block skew-x-8">1</span></span></td><td class="hidden text-muted sm:table-cell">214</td><td><b class="font-semibold">Callum Okafor</b><span class="block text-sm text-muted md:hidden">SM · Wharfe AC</span><span class="hidden text-muted md:inline"> · Wharfe AC</span></td><td class="hidden md:table-cell">SM</td><td class="text-right font-semibold">31:12</td><td class="hidden text-right text-muted sm:table-cell">3:07</td><td class="text-right">84.6</td></tr>
          <tr class="border-b border-line shadow-[inset_4px_0_0_var(--color-vest)]"><td class="pl-3 font-display text-xl font-extrabold italic">2</td><td class="hidden text-muted sm:table-cell">087</td><td><b class="font-semibold">Josef Marangoni</b><span class="block text-sm text-muted md:hidden">M40</span></td><td class="hidden md:table-cell">M40</td><td class="text-right font-semibold">31:58</td><td class="hidden text-right text-muted sm:table-cell">3:12</td><td class="text-right">85.9</td></tr>
          <tr class="border-b border-line"><td class="font-display text-xl font-extrabold italic">3</td><td class="hidden text-muted sm:table-cell">331</td><td><b class="font-semibold">Ewan Saltmarsh</b><span class="block text-sm text-muted md:hidden">SM · Calder Valley RC</span><span class="hidden text-muted md:inline"> · Calder Valley RC</span></td><td class="hidden md:table-cell">SM</td><td class="text-right font-semibold">32:20</td><td class="hidden text-right text-muted sm:table-cell">3:14</td><td class="text-right">81.6</td></tr>
          <tr class="border-b border-line bg-brand/8 shadow-[inset_4px_0_0_var(--color-vest)]"><td class="pl-3 font-display text-xl font-extrabold italic">4</td><td class="hidden text-muted sm:table-cell">402</td><td><b class="font-semibold">Aoife Lindqvist</b> <span class="ml-1 bg-brand px-1.5 py-0.5 font-display text-xs font-bold text-brand-ink uppercase italic">CR</span><span class="block text-sm text-muted md:hidden">SW · first woman</span></td><td class="hidden md:table-cell">SW</td><td class="text-right font-semibold">34:05</td><td class="hidden text-right text-muted sm:table-cell">3:24</td><td class="text-right">84.4</td></tr>
          <tr class="border-b border-line shadow-[inset_4px_0_0_var(--color-vest)]"><td class="pl-3 font-display text-xl font-extrabold italic">5</td><td class="hidden text-muted sm:table-cell">118</td><td><b class="font-semibold">Rhys Penhallow</b><span class="block text-sm text-muted md:hidden">M50</span></td><td class="hidden md:table-cell">M50</td><td class="text-right font-semibold">34:31</td><td class="hidden text-right text-muted sm:table-cell">3:27</td><td class="text-right">85.7</td></tr>
          <tr class="border-b border-line"><td class="font-display text-xl font-extrabold italic">6</td><td class="hidden text-muted sm:table-cell">256</td><td><b class="font-semibold">Dominic Fairweather</b><span class="block text-sm text-muted md:hidden">M35 · Nidd Striders</span><span class="hidden text-muted md:inline"> · Nidd Striders</span></td><td class="hidden md:table-cell">M35</td><td class="text-right font-semibold">34:49</td><td class="hidden text-right text-muted sm:table-cell">3:29</td><td class="text-right">76.6</td></tr>
          <tr class="border-b border-line shadow-[inset_4px_0_0_var(--color-vest)]"><td class="pl-3 font-display text-xl font-extrabold italic">7</td><td class="hidden text-muted sm:table-cell">019</td><td><b class="font-semibold">Hollie Brantwood</b><span class="block text-sm text-muted md:hidden">W40</span></td><td class="hidden md:table-cell">W40</td><td class="text-right font-semibold">35:40</td><td class="hidden text-right text-muted sm:table-cell">3:34</td><td class="text-right">85.5</td></tr>
          <tr class="border-b border-line"><td class="font-display text-xl font-extrabold italic">8</td><td class="hidden text-muted sm:table-cell">377</td><td><b class="font-semibold">Imran Castellane</b><span class="block text-sm text-muted md:hidden">SM · unattached</span><span class="hidden text-muted md:inline"> · unattached</span></td><td class="hidden md:table-cell">SM</td><td class="text-right font-semibold">36:02</td><td class="hidden text-right text-muted sm:table-cell">3:36</td><td class="text-right">73.3</td></tr>
          <tr class="border-b border-line shadow-[inset_4px_0_0_var(--color-vest)]"><td class="pl-3 font-display text-xl font-extrabold italic">9</td><td class="hidden text-muted sm:table-cell">145</td><td><b class="font-semibold">Greta Mossop</b><span class="block text-sm text-muted md:hidden">W55 · best age grade</span></td><td class="hidden md:table-cell">W55</td><td class="text-right font-semibold">38:15</td><td class="hidden text-right text-muted sm:table-cell">3:49</td><td class="text-right font-display text-xl font-extrabold italic"><span class="inline-block -skew-x-8 bg-brand px-1.5 text-brand-ink"><span class="inline-block skew-x-8">90.2</span></span></td></tr>
          <tr class="border-b border-line"><td class="font-display text-xl font-extrabold italic">10</td><td class="hidden text-muted sm:table-cell">298</td><td><b class="font-semibold">Owain Thackeray</b><span class="block text-sm text-muted md:hidden">M60 · Wharfe AC</span><span class="hidden text-muted md:inline"> · Wharfe AC</span></td><td class="hidden md:table-cell">M60</td><td class="text-right font-semibold">38:40</td><td class="hidden text-right text-muted sm:table-cell">3:52</td><td class="text-right">82.6</td></tr>
          <tr class="border-b border-line shadow-[inset_4px_0_0_var(--color-vest)]"><td class="pl-3 font-display text-xl font-extrabold italic">11</td><td class="hidden text-muted sm:table-cell">063</td><td><b class="font-semibold">Nadia Fernsby</b><span class="block text-sm text-muted md:hidden">W35</span></td><td class="hidden md:table-cell">W35</td><td class="text-right font-semibold">39:02</td><td class="hidden text-right text-muted sm:table-cell">3:54</td><td class="text-right">74.3</td></tr>
          <tr class="border-b-2 border-ink"><td class="font-display text-xl font-extrabold italic">12</td><td class="hidden text-muted sm:table-cell">450</td><td><b class="font-semibold">Bartek Ollerenshaw</b><span class="block text-sm text-muted md:hidden">M45 · Nidd Striders</span><span class="hidden text-muted md:inline"> · Nidd Striders</span></td><td class="hidden md:table-cell">M45</td><td class="text-right font-semibold">39:30</td><td class="hidden text-right text-muted sm:table-cell">3:57</td><td class="text-right">71.9</td></tr>
        </tbody>
      </table>
      <div class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <p><span class="mr-2 inline-block h-3 w-1 bg-vest align-middle"></span>Harrowgate Harriers · AG % against the 2025 road standards</p>
        <a class="font-display text-base font-bold text-ink uppercase italic">All 486 finishers →</a>
      </div>
    </section>

    <aside data-name="Club records" class="lg:col-span-4">
      <h2 class="font-display text-4xl leading-none font-extrabold uppercase italic lg:text-5xl">Club records</h2>
      <p class="mt-2 text-sm text-muted">Road, chip time, members at the time of the run.</p>
      <div class="mt-5 border-t-2 border-ink">
        <div class="border-b border-line py-4">
          <p class="font-display text-lg font-bold text-muted uppercase italic">5 km</p>
          <div class="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-[15px]"><span>Dev Ashcombe <span class="text-muted">2019</span></span><b class="font-display text-2xl leading-none font-extrabold italic">14:38</b><span>Aoife Lindqvist <span class="text-muted">2025</span></span><b class="font-display text-2xl leading-none font-extrabold italic">16:51</b></div>
        </div>
        <div class="border-b border-line py-4">
          <p class="font-display text-lg font-bold text-muted uppercase italic">10 km</p>
          <div class="mt-1 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 text-[15px]"><span>Kit Strand <span class="text-muted">1988</span></span><b class="font-display text-2xl leading-none font-extrabold italic">30:44</b><span>Aoife Lindqvist <span class="font-semibold text-brand">Sunday</span></span><b class="font-display text-2xl leading-none font-extrabold italic"><span class="inline-block -skew-x-8 bg-brand px-1.5 text-brand-ink"><span class="inline-block skew-x-8">34:05</span></span></b></div>
        </div>
        <div class="border-b border-line py-4">
          <p class="font-display text-lg font-bold text-muted uppercase italic">Half marathon</p>
          <div class="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-[15px]"><span>Tam Kerrigan <span class="text-muted">1991</span></span><b class="font-display text-2xl leading-none font-extrabold italic">1:07:20</b><span>Hollie Brantwood <span class="text-muted">2022</span></span><b class="font-display text-2xl leading-none font-extrabold italic">1:16:48</b></div>
        </div>
        <div class="border-b-2 border-ink py-4">
          <p class="font-display text-lg font-bold text-muted uppercase italic">Marathon</p>
          <div class="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-[15px]"><span>Tam Kerrigan <span class="text-muted">1993</span></span><b class="font-display text-2xl leading-none font-extrabold italic">2:21:09</b><span>Greta Mossop <span class="text-muted">2004</span></span><b class="font-display text-2xl leading-none font-extrabold italic">2:44:30</b></div>
        </div>
      </div>
      <div class="mt-10 bg-vest p-5 text-vest-ink">
        <p class="font-display text-2xl leading-none font-extrabold uppercase italic">14 PBs on Sunday</p>
        <ul class="mt-3 divide-y divide-vest-ink/25 text-[15px]">
          <li class="flex justify-between py-1.5"><span>Aoife Lindqvist</span><span class="font-semibold">−0:41</span></li>
          <li class="flex justify-between py-1.5"><span>Nadia Fernsby</span><span class="font-semibold">−1:12</span></li>
          <li class="flex justify-between py-1.5"><span>Rhys Penhallow</span><span class="font-semibold">−0:19</span></li>
          <li class="flex justify-between py-1.5"><span>Ifan Rowbotham, first 10K</span><span class="font-semibold">48:27</span></li>
        </ul>
        <p class="mt-2 text-sm">and ten more in the full list</p>
      </div>
    </aside>
  </main>

  <section data-name="Course" class="bg-band text-band-ink">
    <div class="h-[14px] bg-[repeating-linear-gradient(var(--color-band-ink)_0_2px,transparent_2px_6px)] opacity-60"></div>
    <div class="mx-auto grid max-w-[1344px] gap-10 px-5 py-14 lg:grid-cols-12 lg:gap-12 lg:px-12 lg:py-20">
      <div class="lg:col-span-4">
        <h2 class="font-display text-5xl leading-[0.85] font-extrabold uppercase italic lg:text-7xl">The course</h2>
        <p class="mt-4 max-w-sm text-[16px] leading-relaxed text-band-muted">One lap, closed roads, chip mats at the start, 5 km and finish. Flat until Cragg Hill, then a long drop to the line on Station Road.</p>
        <dl class="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-band-line pt-5">
          <div><dt class="text-sm text-band-muted">Distance</dt><dd class="font-display text-3xl font-extrabold italic sm:text-4xl">10.0 km</dd></div>
          <div><dt class="text-sm text-band-muted">Total climb</dt><dd class="font-display text-4xl font-extrabold italic">46 m</dd></div>
          <div><dt class="text-sm text-band-muted">High point</dt><dd class="font-display text-4xl font-extrabold italic">118 m</dd></div>
          <div><dt class="text-sm text-band-muted">Course record</dt><dd class="font-display text-4xl font-extrabold italic">29:58</dd></div>
        </dl>
      </div>
      <figure class="lg:col-span-8">
        <svg viewBox="20 20 720 340" class="h-auto w-full" role="img" aria-label="Course map: one loop from Station Road through Valley Gardens and over Cragg Hill">
          <g class="fill-none stroke-band-line" stroke-width="2">
            <path d="M0 300H760M120 0V360M0 120C200 110 420 130 760 90M520 0C530 120 500 240 560 360M300 360C320 260 260 200 300 0"/>
          </g>
          <path d="M30 318h190v40H30z" class="fill-vest/35"/>
          <path d="M160 300H120V120C200 112 260 116 300 118C360 122 420 126 470 116C520 106 560 70 600 60C660 46 700 90 690 150C680 220 600 236 560 250C520 266 500 300 440 300Z" class="fill-none stroke-brand" stroke-width="6" stroke-linejoin="round"/>
          <path d="M440 300H160" class="fill-none stroke-brand" stroke-width="6" stroke-dasharray="1 0"/>
          <g class="font-display text-[22px] md:text-[15px]" font-weight="700" font-style="italic" text-anchor="middle">
            <g transform="translate(120 230)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">1</text></g>
            <g transform="translate(120 140)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">2</text></g>
            <g transform="translate(196 114)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">3</text></g>
            <g transform="translate(296 118)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">4</text></g>
            <g transform="translate(396 124)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">5</text></g>
            <g transform="translate(490 110)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">6</text></g>
            <g transform="translate(588 64)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">7</text></g>
            <g transform="translate(684 110)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">8</text></g>
            <g transform="translate(620 226)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">9</text></g>
            <g transform="translate(510 272)"><circle class="fill-band stroke-brand [r:17px] md:[r:11px]" r="11" stroke-width="2.5"/><text dy=".36em" class="fill-band-ink">10</text></g>
          </g>
          <g transform="translate(160 288)"><rect width="40" height="24" class="fill-brand"/><text x="20" y="17" text-anchor="middle" class="fill-brand-ink font-display" font-size="14" font-weight="800" font-style="italic">S/F</text></g>
          <g class="hidden fill-band-muted font-body md:inline" font-size="13" font-style="italic">
            <text x="230" y="290">Station Road</text><text x="108" y="196" transform="rotate(-90 108 196)" text-anchor="middle">Mill Lane</text><text x="200" y="100">Ripley Lane</text><text x="560" y="40">Cragg Hill</text><text x="40" y="343" class="fill-band-ink">Valley Gardens</text>
          </g>
        </svg>
        <div class="mt-6 border-t border-band-line pt-4">
          <div class="flex items-baseline justify-between"><p class="font-display text-lg font-bold uppercase italic">Elevation</p><p class="text-sm text-band-muted">metres · km</p></div>
          <svg viewBox="0 0 760 156" class="mt-2 h-auto w-full" role="img" aria-label="Elevation: flat at 80 m to km 5, climbing to 118 m at km 7, then down to 72 m at the finish">
            <g class="stroke-band-line" stroke-width="1"><path d="M30 20H760M30 60H760M30 100H760"/></g>
            <path d="M30 100L103 98L176 102L249 96L322 98L395 94L468 68L541 40L614 24L687 70L760 116V120H30Z" class="fill-brand/25"/>
            <path d="M30 100L103 98L176 102L249 96L322 98L395 94L468 68L541 40L614 24L687 70L760 116" class="fill-none stroke-brand" stroke-width="3" stroke-linejoin="round"/>
            <path d="M30 120H760" class="stroke-band-ink" stroke-width="1.5"/>
            <g class="hidden fill-band-muted font-display md:inline" font-size="14" font-weight="700" font-style="italic"><text x="0" y="24">120</text><text x="0" y="64">100</text><text x="6" y="104">80</text></g>
            <g class="fill-band-muted font-display text-[28px] md:text-[14px]" font-weight="700" font-style="italic" text-anchor="middle"><text x="34" y="152">0</text><text x="176" y="152">2</text><text x="322" y="152">4</text><text x="468" y="152">6</text><text x="614" y="152">8</text><text x="748" y="152">10</text></g>
            <text x="614" y="14" text-anchor="middle" class="fill-band-ink font-display text-[26px] md:text-[15px]" font-weight="800" font-style="italic">CRAGG HILL 118</text>
          </svg>
        </div>
      </figure>
    </div>
  </section>

  <section data-name="Fixtures" class="mx-auto max-w-[1344px] px-5 py-14 lg:px-12 lg:py-20">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <h2 class="font-display text-5xl leading-[0.85] font-extrabold uppercase italic lg:text-7xl">Next up</h2>
      <a class="font-display text-lg font-bold uppercase italic">Full calendar →</a>
    </div>
    <div class="mt-5 h-[14px] bg-[repeating-linear-gradient(var(--color-ink)_0_2px,transparent_2px_6px)]"></div>
    <ol class="divide-y divide-line">
      <li class="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-1 py-5 md:grid-cols-[120px_1fr_220px_200px]">
        <span class="row-span-2 inline-block -skew-x-8 bg-vest px-3 py-1 text-center text-vest-ink md:row-span-1"><span class="block skew-x-8 font-display leading-none font-extrabold uppercase italic"><span class="block text-sm">Sat</span><span class="block text-3xl">23 Jan</span></span></span>
        <p class="font-display text-2xl leading-none font-extrabold uppercase italic lg:text-3xl">Northern XC League · Round 4</p>
        <p class="text-[15px] text-muted">Bramley Moor · 8 km mud</p>
        <p class="text-[15px] md:text-right">Minibus 10:15, clubhouse</p>
      </li>
      <li class="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-1 py-5 md:grid-cols-[120px_1fr_220px_200px]">
        <span class="row-span-2 inline-block -skew-x-8 bg-ink px-3 py-1 text-center text-paper md:row-span-1"><span class="block skew-x-8 font-display leading-none font-extrabold uppercase italic"><span class="block text-sm">Sun</span><span class="block text-3xl">7 Feb</span></span></span>
        <p class="font-display text-2xl leading-none font-extrabold uppercase italic lg:text-3xl">Ridings Half Marathon</p>
        <p class="text-[15px] text-muted">Ripon Road · 21.1 km</p>
        <p class="text-[15px] md:text-right">31 Harriers entered</p>
      </li>
      <li class="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-1 py-5 md:grid-cols-[120px_1fr_220px_200px]">
        <span class="row-span-2 inline-block -skew-x-8 bg-ink px-3 py-1 text-center text-paper md:row-span-1"><span class="block skew-x-8 font-display leading-none font-extrabold uppercase italic"><span class="block text-sm">Wed</span><span class="block text-3xl">10 Feb</span></span></span>
        <p class="font-display text-2xl leading-none font-extrabold uppercase italic lg:text-3xl">Club handicap 5K</p>
        <p class="text-[15px] text-muted">Harrowgate track · 12.5 laps</p>
        <p class="text-[15px] md:text-right">19:00 · members only</p>
      </li>
      <li class="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-1 py-5 md:grid-cols-[120px_1fr_220px_200px]">
        <span class="row-span-2 inline-block -skew-x-8 bg-ink px-3 py-1 text-center text-paper md:row-span-1"><span class="block skew-x-8 font-display leading-none font-extrabold uppercase italic"><span class="block text-sm">Sat</span><span class="block text-3xl">27 Feb</span></span></span>
        <p class="font-display text-2xl leading-none font-extrabold uppercase italic lg:text-3xl">Northern Counties XC</p>
        <p class="text-[15px] text-muted">Hesketh Park · 12 km</p>
        <p class="text-[15px] md:text-right">Entries close 12 Feb</p>
      </li>
    </ol>
  </section>

  <footer data-name="Footer" class="border-t-2 border-ink">
    <div class="mx-auto flex max-w-[1344px] flex-col gap-2 px-5 py-6 text-sm text-muted sm:flex-row sm:justify-between lg:px-12">
      <p><b class="font-display text-base font-extrabold text-ink uppercase italic">Harrowgate Harriers</b> · Track nights Tuesday and Thursday 18:30, Long run Sunday 08:30 from the clubhouse</p>
      <p>Timed by the club with chip mats at 0, 5 and 10 km · corrections at the clubhouse</p>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
