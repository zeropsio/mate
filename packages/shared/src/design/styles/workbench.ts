import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Martian+Mono:wght@400;500&family=Onest:wght@400;500;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.958 0.004 75);
  --color-surface: oklch(0.986 0.002 75);
  --color-ink: oklch(0.235 0.006 70);
  --color-muted: oklch(0.5 0.008 70);
  --color-line: oklch(0.885 0.005 75);
  --color-chip: oklch(0.925 0.005 75);
  --color-brand: oklch(0.93 0.185 106);
  --color-brand-ink: oklch(0.235 0.006 70);
  --color-select: oklch(0.955 0.1 104);
  --font-display: "Onest", "Helvetica Neue", Arial, sans-serif;
  --font-body: "Onest", "Helvetica Neue", Arial, sans-serif;
  --font-mono: "Martian Mono", ui-monospace, monospace;
  --text-micro: 0.6875rem;
  --text-micro--line-height: 1rem;
  --text-row: 0.8125rem;
  --text-row--line-height: 1.25rem;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.19 0.004 75);
  --color-surface: oklch(0.225 0.004 75);
  --color-ink: oklch(0.925 0.004 85);
  --color-muted: oklch(0.69 0.006 80);
  --color-line: oklch(0.31 0.004 75);
  --color-chip: oklch(0.285 0.004 75);
  --color-brand: oklch(0.91 0.18 106);
  --color-brand-ink: oklch(0.2 0.004 75);
  --color-select: oklch(0.32 0.055 104);
}
`;

const guidance = `Do
- Keep everything on a 4 px grid: rows h-9 (36 px), toolbars h-12, gaps of 1, 2, 3 or 4 steps; text-row (13/20) for rows and controls, text-sm for prose, text-micro (11/16) for meta. One display size only: the open item's title at 22 px semibold.
- Use warm greys for structure: paper for the app ground and sidebar, surface for the panel being worked in, chip for tags and initials. Separate regions with one border-line; inside a list, group with a header band, not row rules.
- Highlighter yellow is only selection and focus: the selected row is bg-select with a 2 px bg-brand bar at its left; a focused field gets a 2 px brand ring; the current view in the sidebar gets a brand square. Nothing else is yellow.
- Put ids, counts, dates and estimates in font-mono text-micro (Martian Mono is wide: never above 12 px), with tabular figures.
- Show a keyboard hint beside every command: kbd in font-mono text-micro, border border-line, rounded-[3px], px-1, muted. Write the keys (C, ⌘K, ⌘↵, Esc).
- Draw state as small line glyphs in SVG with stroke-ink and fill-ink: an empty circle for Todo, a half for In progress, three quarters for In review, a struck circle for Blocked; priority as three rising bars, Urgent as a filled square.
- People are initials in a 24 px chip circle, the name beside them where there is room.
- Working pages: this style is already a working style: keep its 4 px grid, its rows and its yellow selection.
Never
- Shadows, gradients, glass, or a coloured fill behind a whole region.
- Yellow for buttons, links, labels, priority or success; and no second accent hue: red, green and blue badges are not part of this style.
- Photo avatars, illustrations, emoji or icon-font icons.
- Rounded corners above 6 px, pill-shaped tags with bright fills, or cards around list rows.
- A border on every side of every box: a border must separate two things or it goes.
- Spacing off the 4 px grid (py-2.5, 13 px gaps) or line heights that drift the baseline.`;

const sample = `<!doctype html>
<title>BRK-412 · Bracket</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper text-ink font-body text-row antialiased">
  <div class="min-h-screen lg:grid lg:grid-cols-[232px_minmax(0,1fr)_552px]">
    <aside data-name="Sidebar" class="hidden flex-col gap-6 px-3 py-3 lg:flex">
      <div class="flex h-9 items-center gap-2 px-2">
        <span class="grid size-6 place-items-center rounded-[5px] bg-ink font-mono text-[10px] font-medium text-paper">HI</span>
        <span class="font-medium">Halyard Instruments</span>
      </div>
      <div class="flex h-8 items-center gap-2 rounded-[5px] border border-line bg-surface px-2 text-muted">
        <svg viewBox="0 0 16 16" class="size-3.5 fill-none stroke-muted" stroke-width="1.5" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" /></svg>
        Search
        <kbd class="ml-auto rounded-[3px] border border-line px-1 font-mono text-micro">⌘K</kbd>
      </div>
      <nav class="space-y-px">
        <a class="flex h-8 items-center gap-2 rounded-[5px] px-2">Inbox<span class="ml-auto font-mono text-micro text-muted">3</span></a>
        <a class="flex h-8 items-center gap-2 rounded-[5px] px-2">My issues<span class="ml-auto font-mono text-micro text-muted">7</span></a>
      </nav>
      <div>
        <p class="px-2 font-mono text-micro text-muted">Views</p>
        <nav class="mt-1 space-y-px">
          <a class="flex h-8 items-center gap-2 rounded-[5px] px-2">DVT punch list<span class="ml-auto font-mono text-micro text-muted">14</span></a>
          <a class="flex h-8 items-center gap-2 rounded-[5px] px-2">Blocked on parts<span class="ml-auto font-mono text-micro text-muted">4</span></a>
          <a class="flex h-8 items-center gap-2 rounded-[5px] px-2">Rev D release<span class="ml-auto font-mono text-micro text-muted">22</span></a>
        </nav>
      </div>
      <div>
        <p class="px-2 font-mono text-micro text-muted">Teams</p>
        <nav class="mt-1 space-y-px">
          <a class="flex h-8 items-center gap-2 rounded-[5px] bg-chip px-2 font-medium"><span class="size-2 bg-brand"></span>Electrical<span class="ml-auto font-mono text-micro font-normal text-muted">EE</span></a>
          <a class="flex h-8 items-center gap-2 rounded-[5px] px-2"><span class="size-2 border border-muted"></span>Firmware<span class="ml-auto font-mono text-micro text-muted">FW</span></a>
          <a class="flex h-8 items-center gap-2 rounded-[5px] px-2"><span class="size-2 border border-muted"></span>Mechanical<span class="ml-auto font-mono text-micro text-muted">ME</span></a>
          <a class="flex h-8 items-center gap-2 rounded-[5px] px-2"><span class="size-2 border border-muted"></span>Test and build<span class="ml-auto font-mono text-micro text-muted">TB</span></a>
        </nav>
      </div>
      <div class="mt-auto rounded-[5px] border border-line px-3 py-3">
        <div class="flex items-baseline justify-between"><span class="font-medium">Cycle 31</span><span class="font-mono text-micro text-muted">ends 9 Jan</span></div>
        <div class="mt-2 grid grid-cols-[repeat(29,minmax(0,1fr))] gap-px">
          <span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span><span class="h-2 bg-ink"></span>
          <span class="h-2 bg-muted/40"></span><span class="h-2 bg-muted/40"></span><span class="h-2 bg-muted/40"></span><span class="h-2 bg-muted/40"></span><span class="h-2 bg-muted/40"></span><span class="h-2 bg-line"></span><span class="h-2 bg-line"></span><span class="h-2 bg-line"></span><span class="h-2 bg-line"></span>
        </div>
        <p class="mt-2 flex justify-between font-mono text-micro text-muted"><span>20 of 29 done</span><span>69 %</span></p>
      </div>
    </aside>

    <main data-name="Issue list" class="min-w-0 border-line bg-surface lg:border-x">
      <header class="flex h-12 items-center gap-3 border-b border-line px-4 lg:px-5">
        <button class="grid size-8 place-items-center rounded-[5px] border border-line lg:hidden" aria-label="Menu"><svg viewBox="0 0 16 16" class="size-4 fill-none stroke-ink" stroke-width="1.5"><path d="M2 4h12M2 8h12M2 12h12" /></svg></button>
        <h1 class="text-sm font-semibold">Electrical</h1>
        <nav class="flex gap-1 text-muted">
          <a class="flex h-7 items-center gap-1.5 rounded-[5px] bg-chip px-2 text-ink">Active <span class="font-mono text-micro">10</span></a>
          <a class="hidden h-7 items-center gap-1.5 rounded-[5px] px-2 sm:flex">Backlog <span class="font-mono text-micro">23</span></a>
          <a class="hidden h-7 items-center rounded-[5px] px-2 sm:flex">All</a>
        </nav>
        <button class="ml-auto flex h-7 items-center gap-2 rounded-[5px] bg-ink px-2.5 font-medium text-paper">New issue <kbd class="hidden font-mono text-micro opacity-70 sm:inline">C</kbd></button>
      </header>
      <div class="flex h-10 items-center gap-2 border-b border-line px-4 text-muted lg:px-5">
        <span class="flex h-6 items-center gap-1.5 rounded-[4px] border border-line px-2 text-ink">Open <span class="text-muted">×</span></span>
        <span class="hidden h-6 items-center gap-1.5 rounded-[4px] border border-line px-2 sm:flex">Group: status</span>
        <span class="ml-auto hidden items-center gap-1.5 font-mono text-micro md:flex"><kbd class="rounded-[3px] border border-line px-1">J</kbd><kbd class="rounded-[3px] border border-line px-1">K</kbd> move <kbd class="ml-2 rounded-[3px] border border-line px-1">X</kbd> select <kbd class="ml-2 rounded-[3px] border border-line px-1">↵</kbd> open</span>
      </div>

      <section data-name="In review">
        <h2 class="flex h-8 items-center gap-2 bg-paper px-4 font-medium lg:px-5">
          <svg viewBox="0 0 14 14" class="size-3.5" aria-hidden="true"><circle cx="7" cy="7" r="5.5" class="fill-none stroke-ink" stroke-width="1.5" /><path d="M7 3.5 A3.5 3.5 0 1 1 3.5 7 L7 7 Z" class="fill-ink" /></svg>
          In review <span class="font-mono text-micro text-muted">2</span>
        </h2>
        <ul>
          <li class="grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="High"><rect x="1.5" y="8" width="2.5" height="4" class="fill-ink" /><rect x="5.75" y="5" width="2.5" height="7" class="fill-ink" /><rect x="10" y="2" width="2.5" height="10" class="fill-ink" /></svg>
            <span class="hidden font-mono text-micro text-muted sm:block">BRK-407</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-407</span>Move the TVS diode next to the USB-C receptacle</span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">rev D</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C31</span>
            <span class="grid size-6 place-items-center rounded-full bg-chip font-mono text-[9px]">AL</span>
          </li>
          <li class="grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="Medium"><rect x="1.5" y="8" width="2.5" height="4" class="fill-ink" /><rect x="5.75" y="5" width="2.5" height="7" class="fill-ink" /><rect x="10" y="2" width="2.5" height="10" class="fill-line" /></svg>
            <span class="hidden font-mono text-micro text-muted sm:block">BRK-415</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-415</span>Silkscreen: J4 pin 1 marker sits under the connector body</span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">rev D</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C31</span>
            <span class="grid size-6 place-items-center rounded-full bg-chip font-mono text-[9px]">JF</span>
          </li>
        </ul>
      </section>

      <section data-name="In progress">
        <h2 class="flex h-8 items-center gap-2 bg-paper px-4 font-medium lg:px-5">
          <svg viewBox="0 0 14 14" class="size-3.5" aria-hidden="true"><circle cx="7" cy="7" r="5.5" class="fill-none stroke-ink" stroke-width="1.5" /><path d="M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z" class="fill-ink" /></svg>
          In progress <span class="font-mono text-micro text-muted">3</span>
        </h2>
        <ul>
          <li class="relative grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 bg-select px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <span class="absolute inset-y-0 left-0 w-0.5 bg-brand"></span>
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="Urgent"><rect x="1" y="1" width="12" height="12" rx="2.5" class="fill-ink" /><path d="M7 3.75 V8" class="stroke-surface" stroke-width="1.75" stroke-linecap="round" /><circle cx="7" cy="10.25" r="1" class="fill-surface" /></svg>
            <span class="hidden font-mono text-micro text-ink sm:block">BRK-412</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate font-medium"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-412</span>Rev C won't charge from PD bricks: CC pull-downs missing</span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">power</span><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">rev C</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C31</span>
            <span class="grid size-6 place-items-center rounded-full bg-ink font-mono text-[9px] text-paper">MK</span>
          </li>
          <li class="grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="High"><rect x="1.5" y="8" width="2.5" height="4" class="fill-ink" /><rect x="5.75" y="5" width="2.5" height="7" class="fill-ink" /><rect x="10" y="2" width="2.5" height="10" class="fill-ink" /></svg>
            <span class="hidden font-mono text-micro text-muted sm:block">BRK-409</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-409</span>Fuel gauge reads 6 % low below 10 °C</span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">power</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C31</span>
            <span class="grid size-6 place-items-center rounded-full bg-chip font-mono text-[9px]">AL</span>
          </li>
          <li class="grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="Medium"><rect x="1.5" y="8" width="2.5" height="4" class="fill-ink" /><rect x="5.75" y="5" width="2.5" height="7" class="fill-ink" /><rect x="10" y="2" width="2.5" height="10" class="fill-line" /></svg>
            <span class="hidden font-mono text-micro text-muted sm:block">BRK-418</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-418</span>Route the GNSS antenna feed away from the 3V3 buck</span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">RF</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C31</span>
            <span class="grid size-6 place-items-center rounded-full bg-chip font-mono text-[9px]">SO</span>
          </li>
        </ul>
      </section>

      <section data-name="Todo">
        <h2 class="flex h-8 items-center gap-2 bg-paper px-4 font-medium lg:px-5">
          <svg viewBox="0 0 14 14" class="size-3.5" aria-hidden="true"><circle cx="7" cy="7" r="5.5" class="fill-none stroke-muted" stroke-width="1.5" /></svg>
          Todo <span class="font-mono text-micro text-muted">4</span>
        </h2>
        <ul>
          <li class="grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="High"><rect x="1.5" y="8" width="2.5" height="4" class="fill-ink" /><rect x="5.75" y="5" width="2.5" height="7" class="fill-ink" /><rect x="10" y="2" width="2.5" height="10" class="fill-ink" /></svg>
            <span class="hidden font-mono text-micro text-muted sm:block">BRK-421</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-421</span>Order 40 rev D panels from Tidewell, five-day turn</span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">DVT</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C31</span>
            <span class="grid size-6 place-items-center rounded-full bg-chip font-mono text-[9px]">JF</span>
          </li>
          <li class="grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="Medium"><rect x="1.5" y="8" width="2.5" height="4" class="fill-ink" /><rect x="5.75" y="5" width="2.5" height="7" class="fill-ink" /><rect x="10" y="2" width="2.5" height="10" class="fill-line" /></svg>
            <span class="hidden font-mono text-micro text-muted sm:block">BRK-399</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-399</span>Test points for the 1V8 rail are under the shield can</span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">rev D</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C30</span>
            <span class="grid size-6 place-items-center rounded-full border border-dashed border-muted font-mono text-[9px] text-muted">–</span>
          </li>
          <li class="grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="Low"><rect x="1.5" y="8" width="2.5" height="4" class="fill-ink" /><rect x="5.75" y="5" width="2.5" height="7" class="fill-line" /><rect x="10" y="2" width="2.5" height="10" class="fill-line" /></svg>
            <span class="hidden font-mono text-micro text-muted sm:block">BRK-424</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-424</span>Rename power-sheet nets to match the firmware pin map</span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">FW</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C31</span>
            <span class="grid size-6 place-items-center rounded-full bg-chip font-mono text-[9px]">SO</span>
          </li>
          <li class="grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="Low"><rect x="1.5" y="8" width="2.5" height="4" class="fill-ink" /><rect x="5.75" y="5" width="2.5" height="7" class="fill-line" /><rect x="10" y="2" width="2.5" height="10" class="fill-line" /></svg>
            <span class="hidden font-mono text-micro text-muted sm:block">BRK-426</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-426</span>Thermal pad under the charger IC: 0.5 or 1.0 mm</span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">ME</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C32</span>
            <span class="grid size-6 place-items-center rounded-full bg-chip font-mono text-[9px]">MK</span>
          </li>
        </ul>
      </section>

      <section data-name="Blocked">
        <h2 class="flex h-8 items-center gap-2 bg-paper px-4 font-medium lg:px-5">
          <svg viewBox="0 0 14 14" class="size-3.5" aria-hidden="true"><circle cx="7" cy="7" r="5.5" class="fill-none stroke-ink" stroke-width="1.5" /><path d="M3.2 10.8 10.8 3.2" class="stroke-ink" stroke-width="1.5" /></svg>
          Blocked <span class="font-mono text-micro text-muted">1</span>
        </h2>
        <ul>
          <li class="grid min-h-9 grid-cols-[14px_minmax(0,1fr)_24px] items-center py-2 sm:h-9 sm:py-0 gap-3 px-4 sm:grid-cols-[14px_72px_minmax(0,1fr)_24px] lg:grid-cols-[14px_72px_minmax(0,1fr)_auto_40px_24px] lg:px-5">
            <svg viewBox="0 0 14 14" class="size-3.5" aria-label="High"><rect x="1.5" y="8" width="2.5" height="4" class="fill-ink" /><rect x="5.75" y="5" width="2.5" height="7" class="fill-ink" /><rect x="10" y="2" width="2.5" height="10" class="fill-ink" /></svg>
            <span class="hidden font-mono text-micro text-muted sm:block">BRK-388</span>
            <span class="line-clamp-2 sm:line-clamp-none sm:truncate"><span class="mr-1.5 font-mono text-micro text-muted sm:hidden">BRK-388</span>Second source for the 32.768 kHz crystal <span class="text-muted">· waiting on a quote</span></span>
            <span class="hidden gap-1 lg:flex"><span class="rounded-[4px] bg-chip px-1.5 text-micro text-muted">parts</span></span>
            <span class="hidden font-mono text-micro text-muted lg:block">C30</span>
            <span class="grid size-6 place-items-center rounded-full bg-chip font-mono text-[9px]">AL</span>
          </li>
        </ul>
      </section>
      <section data-name="Done">
        <h2 class="flex h-8 items-center gap-2 bg-paper px-4 font-medium lg:px-5">
          <svg viewBox="0 0 14 14" class="size-3.5" aria-hidden="true"><circle cx="7" cy="7" r="6.25" class="fill-ink" /><path d="M4.25 7.25 6.25 9.25 9.75 5" class="fill-none stroke-surface" stroke-width="1.5" /></svg>
          Done in cycle 31 <span class="font-mono text-micro text-muted">20</span>
          <span class="ml-auto flex items-center gap-1.5 font-normal text-muted">Show <kbd class="rounded-[3px] border border-line px-1 font-mono text-micro">⇧D</kbd></span>
        </h2>
      </section>
    </main>

    <section data-name="Open issue" class="min-w-0 border-t border-line bg-surface lg:border-t-0">
      <header class="flex h-12 items-center gap-3 border-b border-line px-4 lg:px-6">
        <span class="font-mono text-micro text-muted">EE <span class="text-line">/</span> <span class="text-ink">BRK-412</span></span>
        <span class="ml-auto hidden items-center gap-1.5 font-mono text-micro text-muted sm:flex"><kbd class="rounded-[3px] border border-line px-1">↑</kbd><kbd class="rounded-[3px] border border-line px-1">↓</kbd> next <kbd class="ml-2 rounded-[3px] border border-line px-1">Esc</kbd> close</span>
      </header>
      <div class="px-4 py-6 lg:px-6">
        <h2 class="font-display text-[22px] leading-7 font-semibold tracking-[-0.01em] text-balance">Rev C won't charge from PD bricks: CC pull-downs missing</h2>

        <dl data-name="Properties" class="mt-5 grid grid-cols-[88px_minmax(0,1fr)] gap-y-1 sm:grid-cols-[88px_minmax(0,1fr)_88px_minmax(0,1fr)]">
          <dt class="flex h-8 items-center text-muted">Status</dt>
          <dd class="flex h-8 items-center gap-2"><svg viewBox="0 0 14 14" class="size-3.5" aria-hidden="true"><circle cx="7" cy="7" r="5.5" class="fill-none stroke-ink" stroke-width="1.5" /><path d="M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z" class="fill-ink" /></svg>In progress<kbd class="ml-auto hidden rounded-[3px] border border-line px-1 font-mono text-micro text-muted sm:mr-6 sm:inline">S</kbd></dd>
          <dt class="flex h-8 items-center text-muted">Priority</dt>
          <dd class="flex h-8 items-center gap-2"><svg viewBox="0 0 14 14" class="size-3.5" aria-hidden="true"><rect x="1" y="1" width="12" height="12" rx="2.5" class="fill-ink" /><path d="M7 3.75 V8" class="stroke-surface" stroke-width="1.75" stroke-linecap="round" /><circle cx="7" cy="10.25" r="1" class="fill-surface" /></svg>Urgent<kbd class="ml-auto hidden rounded-[3px] border border-line px-1 font-mono text-micro text-muted sm:inline">P</kbd></dd>
          <dt class="flex h-8 items-center text-muted">Assignee</dt>
          <dd class="flex h-8 items-center gap-2"><span class="grid size-6 place-items-center rounded-full bg-ink font-mono text-[9px] text-paper">MK</span>Mira Kowal<kbd class="ml-auto hidden rounded-[3px] border border-line px-1 font-mono text-micro text-muted sm:mr-6 sm:inline">A</kbd></dd>
          <dt class="flex h-8 items-center text-muted">Cycle</dt>
          <dd class="flex h-8 items-center gap-2">31 <span class="font-mono text-micro text-muted">ends 9 Jan</span></dd>
          <dt class="flex h-8 items-center text-muted">Labels</dt>
          <dd class="flex h-8 items-center gap-1"><span class="rounded-[4px] bg-chip px-1.5 text-micro">power</span><span class="rounded-[4px] bg-chip px-1.5 text-micro">rev C</span></dd>
          <dt class="flex h-8 items-center text-muted">Estimate</dt>
          <dd class="flex h-8 items-center font-mono text-micro">3 pts</dd>
        </dl>

        <div data-name="Description" class="mt-6 space-y-3 border-t border-line pt-6 text-sm leading-6">
          <p>Rev C has no 5.1 kΩ pull-downs on CC1 and CC2 at the USB-C receptacle (J2). A Power Delivery charger never sees a sink attached, so it keeps VBUS at 0 V. Plain 5 V chargers work because they ignore CC, which is why EVT passed.</p>
          <p>Found by Arvid on the 45 W brick during the 72-hour soak. Fix is <span class="font-mono text-micro">R41</span> and <span class="font-mono text-micro">R42</span>, 0402, on the bottom side; there is room next to <span class="font-mono text-micro">U7</span>.</p>
        </div>
        <figure data-name="Schematic" class="mt-4 rounded-[6px] border border-line">
          <svg viewBox="0 0 480 184" class="h-auto w-full" role="img" aria-label="J2 with R41 and R42 from CC1 and CC2 to ground">
            <g class="fill-none stroke-ink" stroke-width="1.25">
              <rect x="28" y="28" width="92" height="120" />
              <path d="M120 48 H170 M120 72 H320 M120 96 H220 M120 128 H150 V140" />
              <path d="M142 140 H158 M145 144 H155 M148 148 H152" />
              <path d="M320 72 V92 l6 3 l-12 5 l12 5 l-12 5 l12 5 l-12 5 l6 3 V140 M312 140 H328 M315 144 H325 M318 148 H322" />
              <path d="M220 96 V100 l6 3 l-12 5 l12 5 l-12 5 l12 5 l-12 5 l6 3 V140 M212 140 H228 M215 144 H225 M218 148 H222" />
            </g>
            <circle cx="170" cy="48" r="2.5" class="fill-ink" />
            <rect x="196" y="60" width="200" height="98" rx="4" class="fill-none stroke-muted" stroke-dasharray="3 3" />
            <g class="fill-ink font-mono" font-size="10">
              <text x="28" y="20">J2  USB-C</text>
              <text x="36" y="52">VBUS</text><text x="36" y="76">CC1</text><text x="36" y="100">CC2</text><text x="36" y="132">GND</text>
              <text x="176" y="52">VBUS</text>
              <text x="234" y="116">R42</text><text x="234" y="130" class="fill-muted">5.1k</text>
              <text x="334" y="108">R41</text><text x="334" y="122" class="fill-muted">5.1k</text>
            </g>
            <text x="396" y="176" text-anchor="end" class="fill-muted font-mono" font-size="10">new in rev D</text>
          </svg>
          <figcaption class="flex h-8 items-center border-t border-line px-3 font-mono text-micro text-muted">power.kicad_sch · sheet 2 of 6</figcaption>
        </figure>

        <div data-name="Checklist" class="mt-6">
          <div class="flex h-8 items-center gap-3">
            <h3 class="font-medium">Checklist</h3>
            <span class="font-mono text-micro text-muted">2 of 4</span>
            <span class="ml-2 grid h-1 flex-1 grid-cols-4 gap-1"><span class="bg-ink"></span><span class="bg-ink"></span><span class="bg-line"></span><span class="bg-line"></span></span>
          </div>
          <ul class="mt-1">
            <li class="flex min-h-8 items-start gap-3 py-1.5"><span class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-[4px] bg-ink"><svg viewBox="0 0 12 12" class="size-3 fill-none stroke-paper" stroke-width="1.75"><path d="M2.5 6.5 5 9l4.5-6" /></svg></span><span class="text-muted line-through decoration-muted/60">Confirm on the scope with the 20 W, 45 W and 65 W bricks</span></li>
            <li class="flex min-h-8 items-start gap-3 py-1.5"><span class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-[4px] bg-ink"><svg viewBox="0 0 12 12" class="size-3 fill-none stroke-paper" stroke-width="1.75"><path d="M2.5 6.5 5 9l4.5-6" /></svg></span><span class="text-muted line-through decoration-muted/60">Add R41 and R42 to the schematic for rev D</span></li>
            <li class="flex min-h-8 items-start gap-3 py-1.5"><span class="mt-0.5 size-4 shrink-0 rounded-[4px] border-[1.5px] border-muted"></span><span>Rework six EVT boards by hand for firmware</span></li>
            <li class="flex min-h-8 items-start gap-3 py-1.5"><span class="mt-0.5 size-4 shrink-0 rounded-[4px] border-[1.5px] border-muted"></span><span>Update the BOM and send it to Tidewell before the panel order (BRK-421)</span></li>
          </ul>
        </div>

        <div data-name="Activity" class="mt-6 border-t border-line pt-6">
          <h3 class="flex h-8 items-center font-medium">Activity</h3>
          <ol class="relative mt-1 space-y-1 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-line">
            <li class="relative flex min-h-8 items-center gap-3 text-muted"><span class="z-10 grid size-6 shrink-0 place-items-center"><span class="size-2 rounded-full border border-muted bg-surface"></span></span><span><span class="text-ink">Jonas Ferre</span> opened the issue</span><span class="ml-auto shrink-0 font-mono text-micro whitespace-nowrap">12 Dec</span></li>
            <li class="relative flex min-h-8 items-center gap-3 text-muted"><span class="z-10 grid size-6 shrink-0 place-items-center"><span class="size-2 rounded-full border border-muted bg-surface"></span></span><span><span class="text-ink">Mira Kowal</span> moved it from Todo to In progress</span><span class="ml-auto shrink-0 font-mono text-micro whitespace-nowrap">16 Dec</span></li>
            <li class="relative flex gap-3 py-1">
              <span class="z-10 grid size-6 shrink-0 place-items-center rounded-full bg-chip font-mono text-[9px]">AL</span>
              <div class="min-w-0 flex-1 rounded-[6px] border border-line px-3 py-2">
                <p class="flex items-baseline gap-2"><span class="font-medium">Arvid Lunde</span><span class="ml-auto shrink-0 font-mono text-micro whitespace-nowrap text-muted">18 Dec, 14:20</span></p>
                <p class="mt-1 text-sm leading-6">Scope capture is on the shared drive. The 65 W brick tries for 300 ms, gives up and stays off. With 5.1 kΩ bodged on, all three negotiate 9 V within 40 ms.</p>
              </div>
            </li>
            <li class="relative flex min-h-8 items-center gap-3 text-muted"><span class="z-10 grid size-6 shrink-0 place-items-center"><span class="size-2 rounded-full border border-muted bg-surface"></span></span><span><span class="text-ink">Mira Kowal</span> linked <span class="font-mono text-micro text-ink">BRK-421</span></span><span class="ml-auto shrink-0 font-mono text-micro whitespace-nowrap">19 Dec</span></li>
          </ol>
        </div>

        <div data-name="Comment box" class="mt-4 rounded-[6px] border border-brand bg-surface ring-2 ring-brand">
          <p class="min-h-16 px-3 pt-2 text-sm leading-6">Reworked boards go to firmware on Monday; I'll take<span class="ml-px inline-block h-4 w-px translate-y-0.5 bg-ink"></span></p>
          <div class="flex h-10 items-center gap-3 px-3 text-muted">
            <span>Attach</span>
            <button class="ml-auto flex h-7 items-center gap-2 rounded-[5px] bg-ink px-2.5 font-medium text-paper">Comment <kbd class="font-mono text-micro opacity-70">⌘↵</kbd></button>
          </div>
        </div>
      </div>
    </section>
  </div>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
