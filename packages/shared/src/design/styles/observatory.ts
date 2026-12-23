import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Condensed:wght@400;500;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.13 0.014 25);
  --color-surface: oklch(0.165 0.026 25);
  --color-ink: oklch(0.77 0.13 27);
  --color-muted: oklch(0.63 0.16 27);
  --color-faint: oklch(0.43 0.13 27);
  --color-line: oklch(0.275 0.07 26);
  --color-brand: oklch(0.63 0.235 29);
  --color-brand-ink: oklch(0.12 0.014 25);
  --font-display: "IBM Plex Sans Condensed", "Arial Narrow", sans-serif;
  --font-body: "IBM Plex Sans Condensed", "Arial Narrow", sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, monospace;
  --text-micro: 0.625rem;
  --text-micro--line-height: 0.875rem;
  --text-label: 0.6875rem;
  --text-label--line-height: 1rem;
}
@custom-variant light (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.995 0.002 25);
  --color-surface: oklch(0.972 0.01 25);
  --color-ink: oklch(0.31 0.12 27);
  --color-muted: oklch(0.5 0.15 27);
  --color-faint: oklch(0.76 0.08 25);
  --color-line: oklch(0.885 0.035 25);
  --color-brand: oklch(0.52 0.21 28);
  --color-brand-ink: oklch(0.995 0.002 25);
}
`;

const guidance = `Do
- Keep every colour red: ink, muted, faint, line and brand differ only in lightness and chroma. Night (the base) is red on near-black; light is deep red on white paper for daytime planning.
- Set every figure in font-mono with tabular-nums and its unit or sign attached: 73.3°, 1.38″, 05h 34m 32s, −7.9 °C, 21.48 mag/arcsec². A number without a unit is unfinished.
- Section heads are font-mono text-micro uppercase tracked 0.14em in muted, with a quiet right-hand fact (the time, the source, a count); names and sentences are font-body 13 to 15 px.
- Draw time as a horizontal axis with hour ticks (a 1 px line gradient), the night's dark span unshaded, twilight and daylight as faint fills, and one brand hairline for now running through every row.
- Brand is for the one live thing: the exposing target, now, the active control. Done work is hatched faint, queued work is a 1 px outline, live work is solid brand.
- Use faint only for marks (curves, hatching, gauges, chart stars); text never goes below muted.
- Panels are hairline boxes (border-line) on paper or surface, square corners, 12 to 16 px padding, 1 px dividers between rows.
- On a phone, stack the label above its bar and keep the full time axis at full width; drop every second tick label, never the data.
- Working pages: fields are hairline boxes on surface with the label in font-mono text-micro uppercase above; tables keep units on every figure and align numbers right; a page heading stays at 32 px.
Never
- Any hue but red: no green for OK, no amber for warning, no blue for links. State is a word and a mark (Done, Exposing, Next, Standby, Limit).
- White or bright text in the night theme, glows, gradients for decoration, or a large brand fill: they cost the observer's dark adaptation.
- Rounded cards, shadows, icons from a set or emoji; draw the few marks needed as SVG with stroke-* and fill-* classes.
- Display type above 32 px except one figure per screen (the clock or the live value).
- Proportional figures in a column, or a column of numbers aligned left.
- Faint text, or muted on surface for anything that must be read at the telescope.`;

const sample = `<!doctype html>
<title>Kestrel Ridge Observatory · Night plan 22–23 Dec 2026</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper text-ink font-body text-sm antialiased">
  <header data-name="Station bar" class="border-b border-line">
    <div class="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-3 py-3 lg:px-6">
      <div class="flex items-baseline gap-3">
        <span class="font-display text-lg font-semibold tracking-tight">Kestrel Ridge Observatory</span>
        <span class="hidden font-mono text-label text-muted md:inline">KRO-1 · 1.2 m f/8 Ritchey–Chrétien · Hollin Mesa</span>
      </div>
      <div class="flex items-center gap-4">
        <div class="flex border border-line font-mono text-micro uppercase tracking-[0.12em]" role="group" aria-label="Light">
          <span class="bg-brand px-2.5 py-1 whitespace-nowrap text-brand-ink light:bg-transparent light:text-muted">Night</span><span class="px-2.5 py-1 whitespace-nowrap text-muted light:bg-brand light:text-brand-ink">Day</span>
        </div>
        <span class="font-mono text-label whitespace-nowrap text-muted">Observer <span class="text-ink">P. Achterberg</span></span>
      </div>
    </div>
    <dl class="grid grid-cols-2 border-t border-line font-mono tabular-nums sm:grid-cols-3 lg:grid-cols-[1.4fr_repeat(6,1fr)]">
      <div class="col-span-2 border-b border-line px-3 py-2.5 sm:col-span-3 lg:col-span-1 lg:border-b-0 lg:px-6">
        <dt class="text-micro uppercase tracking-[0.14em] text-muted">Local · MST</dt>
        <dd class="text-3xl font-medium leading-tight text-ink lg:text-[2rem]">23:41:07</dd>
      </div>
      <div class="border-b border-l border-line px-3 py-2.5 max-sm:border-l-0 lg:border-b-0"><dt class="text-micro uppercase tracking-[0.14em] text-muted">UT</dt><dd class="mt-1 text-base">06:41:07</dd></div>
      <div class="border-b border-l border-line px-3 py-2.5 lg:border-b-0"><dt class="text-micro uppercase tracking-[0.14em] text-muted">LST</dt><dd class="mt-1 text-base">05:41:04</dd></div>
      <div class="border-b border-l border-line px-3 py-2.5 max-sm:border-l-0 sm:max-lg:border-l-0 lg:border-b-0"><dt class="text-micro uppercase tracking-[0.14em] text-muted">Sun</dt><dd class="mt-1 text-base">−62.4°</dd></div>
      <div class="border-b border-l border-line px-3 py-2.5 lg:border-b-0"><dt class="text-micro uppercase tracking-[0.14em] text-muted">Dark left</dt><dd class="mt-1 text-base">6 h 20 min</dd></div>
      <div class="border-l border-line px-3 py-2.5 max-sm:border-l-0"><dt class="text-micro uppercase tracking-[0.14em] text-muted">Elevation</dt><dd class="mt-1 text-base">2,184 m</dd></div>
      <div class="border-l border-line px-3 py-2.5"><dt class="text-micro uppercase tracking-[0.14em] text-muted">Frames</dt><dd class="mt-1 text-base">78 <span class="text-muted">/ 175</span></dd></div>
    </dl>
  </header>

  <main class="pb-10">
    <section data-name="Night timeline" class="border-b border-line">
      <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 px-3 pt-5 pb-3 lg:px-6">
        <h1 class="font-display text-xl font-semibold tracking-tight sm:text-2xl">Tonight, Tue 22 → Wed 23 Dec 2026</h1>
        <ul class="flex flex-wrap gap-x-4 gap-y-1 font-mono text-micro uppercase tracking-[0.12em] text-muted">
          <li class="flex items-center gap-1.5"><span class="inline-block h-2 w-4 border border-faint bg-[repeating-linear-gradient(135deg,var(--color-faint)_0_1px,transparent_1px_3px)]"></span>Done</li>
          <li class="flex items-center gap-1.5"><span class="inline-block h-2 w-4 bg-brand"></span>Exposing</li>
          <li class="flex items-center gap-1.5"><span class="inline-block h-2 w-4 border border-muted"></span>Queued</li>
          <li class="flex items-center gap-1.5"><span class="inline-block h-2 w-4 border-t border-dashed border-muted"></span>30° limit</li>
          <li class="flex items-center gap-1.5"><span class="inline-block h-2 w-4 bg-faint/40"></span>Altitude</li>
        </ul>
      </div>
      <ol class="lg:px-6">
        <li class="grid lg:grid-cols-[20rem_1fr]">
          <span class="hidden px-3 font-mono text-micro uppercase tracking-[0.14em] text-muted lg:block">Target · RA · Dec (J2000)</span>
          <div class="relative mx-3 h-4 font-mono text-micro text-muted tabular-nums lg:mx-0"><span class="absolute top-0 left-0">17</span><span class="absolute top-0 left-[6.67%] -translate-x-1/2 hidden sm:block">18</span><span class="absolute top-0 left-[13.33%] -translate-x-1/2">19</span><span class="absolute top-0 left-[20%] -translate-x-1/2 hidden sm:block">20</span><span class="absolute top-0 left-[26.67%] -translate-x-1/2">21</span><span class="absolute top-0 left-[33.33%] -translate-x-1/2 hidden sm:block">22</span><span class="absolute top-0 left-[40%] -translate-x-1/2">23</span><span class="absolute top-0 left-[46.67%] -translate-x-1/2 hidden sm:block">00</span><span class="absolute top-0 left-[53.33%] -translate-x-1/2">01</span><span class="absolute top-0 left-[60%] -translate-x-1/2 hidden sm:block">02</span><span class="absolute top-0 left-[66.67%] -translate-x-1/2">03</span><span class="absolute top-0 left-[73.33%] -translate-x-1/2 hidden sm:block">04</span><span class="absolute top-0 left-[80%] -translate-x-1/2">05</span><span class="absolute top-0 left-[86.67%] -translate-x-1/2 hidden sm:block">06</span><span class="absolute top-0 left-[93.33%] -translate-x-1/2">07</span><span class="absolute top-0 right-0 hidden sm:block">08</span></div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <div class="px-3 pt-2 lg:py-1.5"><span class="text-sm text-ink">Sky</span> <span class="font-mono text-micro text-muted tabular-nums">dark 18:52–06:01 · sun 17:22 / 07:32</span></div>
          <div class="relative mx-3 mb-2 mt-1 h-6 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-9">
            <span class="absolute inset-y-0 left-0 w-[2.44%] bg-faint/60"></span>
            <span class="absolute inset-y-0 left-[2.44%] w-[3.12%] bg-faint/40"></span>
            <span class="absolute inset-y-0 left-[5.56%] w-[3.44%] bg-faint/25"></span>
            <span class="absolute inset-y-0 left-[9%] w-[3.44%] bg-faint/12"></span>
            <span class="absolute inset-y-0 left-[86.78%] w-[3.44%] bg-faint/12"></span>
            <span class="absolute inset-y-0 left-[90.22%] w-[3.56%] bg-faint/25"></span>
            <span class="absolute inset-y-0 left-[93.78%] w-[3.11%] bg-faint/40"></span>
            <span class="absolute inset-y-0 left-[96.89%] right-0 bg-faint/60"></span>
            <span class="absolute top-1/2 left-[12.44%] hidden -translate-y-1/2 pl-1.5 font-mono text-micro text-muted sm:block">astro dark 11 h 09 min</span>
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <div class="px-3 pt-2 lg:py-1.5"><span class="text-sm text-ink">Moon</span> <span class="font-mono text-micro text-muted tabular-nums">74 % · rise 21:16 · ↑64° at 04:00</span></div>
          <div class="relative mx-3 mb-2 mt-1 h-8 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-10">
            <span class="absolute inset-y-0 left-0 w-[12.44%] bg-line/45"></span><span class="absolute inset-y-0 left-[86.78%] right-0 bg-line/45"></span>
            <svg viewBox="0 0 1500 40" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
              <polygon points="0,40 50,40 100,40 150,40 200,40 250,40 300,40 350,40 400,40 450,38.8 500,36.2 550,33.6 600,31 650,28.4 700,25.8 750,23.3 800,20.8 850,18.4 900,16.3 950,14.3 1000,12.8 1050,11.8 1100,11.5 1150,12 1200,13.1 1250,14.8 1300,16.8 1350,19 1400,21.4 1450,23.9 1500,26.5 1500,40 0,40" class="fill-muted/15" />
              <polyline points="0,40 50,40 100,40 150,40 200,40 250,40 300,40 350,40 400,40 450,38.8 500,36.2 550,33.6 600,31 650,28.4 700,25.8 750,23.3 800,20.8 850,18.4 900,16.3 950,14.3 1000,12.8 1050,11.8 1100,11.5 1150,12 1200,13.1 1250,14.8 1300,16.8 1350,19 1400,21.4 1450,23.9 1500,26.5" class="fill-none stroke-muted" stroke-width="1" stroke-dasharray="3 2" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <div class="grid grid-cols-[4.25rem_1fr_auto] items-baseline gap-x-2 px-3 pt-2 lg:py-1.5 lg:pr-4">
            <span class="font-mono text-label font-medium text-ink">NGC 891</span>
            <span class="truncate text-sm text-muted">Edge-on spiral</span>
            <span class="font-mono text-micro uppercase tracking-[0.12em] text-muted">Done</span>
            <span class="col-span-3 font-mono text-micro text-muted tabular-nums">02h 22m 33s · +42° 20′ · 9.9 mag · ↑86°</span>
          </div>
          <div class="relative mx-3 mb-2 mt-1 h-9 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-11">
            <span class="absolute inset-y-0 left-0 w-[12.44%] bg-line/45"></span><span class="absolute inset-y-0 left-[86.78%] right-0 bg-line/45"></span>
            <svg viewBox="0 0 1500 40" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
              <polygon points="0,17 50,14.6 100,12.1 150,9.7 200,7.2 250,4.8 300,2.5 350,1.7 400,3.5 450,5.9 500,8.3 550,10.8 600,13.3 650,15.7 700,18.1 750,20.5 800,22.8 850,25.1 900,27.3 950,29.5 1000,31.5 1050,33.5 1100,35.4 1150,37.1 1200,38.6 1250,40 1300,40 1350,40 1400,40 1450,40 1500,40 1500,40 0,40" class="fill-faint/20" />
              <polyline points="0,17 50,14.6 100,12.1 150,9.7 200,7.2 250,4.8 300,2.5 350,1.7 400,3.5 450,5.9 500,8.3 550,10.8 600,13.3 650,15.7 700,18.1 750,20.5 800,22.8 850,25.1 900,27.3 950,29.5 1000,31.5 1050,33.5 1100,35.4 1150,37.1 1200,38.6 1250,40 1300,40 1350,40 1400,40 1450,40 1500,40" class="fill-none stroke-faint" stroke-width="1" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute inset-x-0 top-1/3 border-t border-dashed border-line"></span>
            <span class="absolute top-1/2 h-4 -translate-y-1/2 left-[12.78%] w-[10%] border border-faint bg-[repeating-linear-gradient(135deg,var(--color-faint)_0_1px,transparent_1px_5px)]"></span>
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <div class="grid grid-cols-[4.25rem_1fr_auto] items-baseline gap-x-2 px-3 pt-2 lg:py-1.5 lg:pr-4">
            <span class="font-mono text-label font-medium text-ink">M45</span>
            <span class="truncate text-sm text-muted">Pleiades</span>
            <span class="font-mono text-micro uppercase tracking-[0.12em] text-muted">Done</span>
            <span class="col-span-3 font-mono text-micro text-muted tabular-nums">03h 47m 00s · +24° 07′ · 1.6 mag · ↑75°</span>
          </div>
          <div class="relative mx-3 mb-2 mt-1 h-9 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-11">
            <span class="absolute inset-y-0 left-0 w-[12.44%] bg-line/45"></span><span class="absolute inset-y-0 left-[86.78%] right-0 bg-line/45"></span>
            <svg viewBox="0 0 1500 40" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
              <polygon points="0,27.4 50,24.8 100,22.2 150,19.6 200,17 250,14.5 300,12 350,9.8 400,7.9 450,6.7 500,6.6 550,7.6 600,9.4 650,11.6 700,14.1 750,16.6 800,19.2 850,21.8 900,24.4 950,27 1000,29.5 1050,32.1 1100,34.5 1150,36.9 1200,39.2 1250,40 1300,40 1350,40 1400,40 1450,40 1500,40 1500,40 0,40" class="fill-faint/20" />
              <polyline points="0,27.4 50,24.8 100,22.2 150,19.6 200,17 250,14.5 300,12 350,9.8 400,7.9 450,6.7 500,6.6 550,7.6 600,9.4 650,11.6 700,14.1 750,16.6 800,19.2 850,21.8 900,24.4 950,27 1000,29.5 1050,32.1 1100,34.5 1150,36.9 1200,39.2 1250,40 1300,40 1350,40 1400,40 1450,40 1500,40" class="fill-none stroke-faint" stroke-width="1" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute inset-x-0 top-1/3 border-t border-dashed border-line"></span>
            <span class="absolute top-1/2 h-4 -translate-y-1/2 left-[23.33%] w-[7.78%] border border-faint bg-[repeating-linear-gradient(135deg,var(--color-faint)_0_1px,transparent_1px_5px)]"></span>
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <div class="grid grid-cols-[4.25rem_1fr_auto] items-baseline gap-x-2 px-3 pt-2 lg:py-1.5 lg:pr-4">
            <span class="font-mono text-label font-medium text-ink">M42</span>
            <span class="truncate text-sm text-muted">Orion Nebula</span>
            <span class="font-mono text-micro uppercase tracking-[0.12em] text-muted">Done</span>
            <span class="col-span-3 font-mono text-micro text-muted tabular-nums">05h 35m 17s · −05° 23′ · 4.0 mag · ↑46°</span>
          </div>
          <div class="relative mx-3 mb-2 mt-1 h-9 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-11">
            <span class="absolute inset-y-0 left-0 w-[12.44%] bg-line/45"></span><span class="absolute inset-y-0 left-[86.78%] right-0 bg-line/45"></span>
            <svg viewBox="0 0 1500 40" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
              <polygon points="0,40 50,40 100,39.5 150,36.9 200,34.4 250,31.9 300,29.6 350,27.4 400,25.3 450,23.5 500,21.9 550,20.7 600,19.9 650,19.6 700,19.8 750,20.4 800,21.5 850,22.9 900,24.6 950,26.6 1000,28.8 1050,31.1 1100,33.5 1150,36 1200,38.5 1250,40 1300,40 1350,40 1400,40 1450,40 1500,40 1500,40 0,40" class="fill-faint/20" />
              <polyline points="0,40 50,40 100,39.5 150,36.9 200,34.4 250,31.9 300,29.6 350,27.4 400,25.3 450,23.5 500,21.9 550,20.7 600,19.9 650,19.6 700,19.8 750,20.4 800,21.5 850,22.9 900,24.6 950,26.6 1000,28.8 1050,31.1 1100,33.5 1150,36 1200,38.5 1250,40 1300,40 1350,40 1400,40 1450,40 1500,40" class="fill-none stroke-faint" stroke-width="1" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute inset-x-0 top-1/3 border-t border-dashed border-line"></span>
            <span class="absolute top-1/2 h-4 -translate-y-1/2 left-[31.67%] w-[9.44%] border border-faint bg-[repeating-linear-gradient(135deg,var(--color-faint)_0_1px,transparent_1px_5px)]"></span>
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr] bg-surface">
          <div class="grid grid-cols-[4.25rem_1fr_auto] items-baseline gap-x-2 px-3 pt-2 lg:py-1.5 lg:pr-4">
            <span class="font-mono text-label font-medium text-brand">M1</span>
            <span class="truncate text-sm text-ink">Crab Nebula</span>
            <span class="font-mono text-micro uppercase tracking-[0.12em] text-brand">Exposing</span>
            <span class="col-span-3 font-mono text-micro text-muted tabular-nums">05h 34m 32s · +22° 00′ · 8.4 mag · ↑73°</span>
          </div>
          <div class="relative mx-3 mb-2 mt-1 h-9 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-11">
            <span class="absolute inset-y-0 left-0 w-[12.44%] bg-line/45"></span><span class="absolute inset-y-0 left-[86.78%] right-0 bg-line/45"></span>
            <svg viewBox="0 0 1500 40" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
              <polygon points="0,36.9 50,34.4 100,31.9 150,29.4 200,26.8 250,24.2 300,21.6 350,19 400,16.4 450,14 500,11.7 550,9.6 600,8.1 650,7.4 700,7.8 750,9.1 800,11 850,13.2 900,15.7 950,18.2 1000,20.8 1050,23.4 1100,26 1150,28.6 1200,31.2 1250,33.7 1300,36.1 1350,38.5 1400,40 1450,40 1500,40 1500,40 0,40" class="fill-faint/20" />
              <polyline points="0,36.9 50,34.4 100,31.9 150,29.4 200,26.8 250,24.2 300,21.6 350,19 400,16.4 450,14 500,11.7 550,9.6 600,8.1 650,7.4 700,7.8 750,9.1 800,11 850,13.2 900,15.7 950,18.2 1000,20.8 1050,23.4 1100,26 1150,28.6 1200,31.2 1250,33.7 1300,36.1 1350,38.5 1400,40 1450,40 1500,40" class="fill-none stroke-faint" stroke-width="1" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute inset-x-0 top-1/3 border-t border-dashed border-line"></span>
            <span class="absolute top-1/2 h-4 -translate-y-1/2 left-[41.67%] w-[10%] border border-brand bg-paper"><span class="block h-full w-[28%] bg-brand"></span></span>
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <div class="grid grid-cols-[4.25rem_1fr_auto] items-baseline gap-x-2 px-3 pt-2 lg:py-1.5 lg:pr-4">
            <span class="font-mono text-label font-medium text-ink">NGC 2392</span>
            <span class="truncate text-sm text-ink">Eskimo Nebula</span>
            <span class="font-mono text-micro uppercase tracking-[0.12em] text-muted">Next</span>
            <span class="col-span-3 font-mono text-micro text-muted tabular-nums">07h 29m 11s · +20° 54′ · 9.2 mag · ↑72°</span>
          </div>
          <div class="relative mx-3 mb-2 mt-1 h-9 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-11">
            <span class="absolute inset-y-0 left-0 w-[12.44%] bg-line/45"></span><span class="absolute inset-y-0 left-[86.78%] right-0 bg-line/45"></span>
            <svg viewBox="0 0 1500 40" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
              <polygon points="0,40 50,40 100,40 150,39.1 200,36.7 250,34.3 300,31.7 350,29.2 400,26.6 450,24 500,21.4 550,18.8 600,16.3 650,13.8 700,11.6 750,9.7 800,8.4 850,7.9 900,8.4 950,9.8 1000,11.8 1050,14 1100,16.4 1150,19 1200,21.5 1250,24.2 1300,26.8 1350,29.4 1400,31.9 1450,34.4 1500,36.9 1500,40 0,40" class="fill-faint/20" />
              <polyline points="0,40 50,40 100,40 150,39.1 200,36.7 250,34.3 300,31.7 350,29.2 400,26.6 450,24 500,21.4 550,18.8 600,16.3 650,13.8 700,11.6 750,9.7 800,8.4 850,7.9 900,8.4 950,9.8 1000,11.8 1050,14 1100,16.4 1150,19 1200,21.5 1250,24.2 1300,26.8 1350,29.4 1400,31.9 1450,34.4 1500,36.9" class="fill-none stroke-faint" stroke-width="1" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute inset-x-0 top-1/3 border-t border-dashed border-line"></span>
            <span class="absolute top-1/2 h-4 -translate-y-1/2 left-[52.22%] w-[7.78%] border border-ink bg-paper"></span>
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <div class="grid grid-cols-[4.25rem_1fr_auto] items-baseline gap-x-2 px-3 pt-2 lg:py-1.5 lg:pr-4">
            <span class="font-mono text-label font-medium text-ink">M81</span>
            <span class="truncate text-sm text-ink">Bode’s Galaxy</span>
            <span class="font-mono text-micro uppercase tracking-[0.12em] text-muted">Queued</span>
            <span class="col-span-3 font-mono text-micro text-muted tabular-nums">09h 55m 33s · +69° 03′ · 6.9 mag · ↑60°</span>
          </div>
          <div class="relative mx-3 mb-2 mt-1 h-9 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-11">
            <span class="absolute inset-y-0 left-0 w-[12.44%] bg-line/45"></span><span class="absolute inset-y-0 left-[86.78%] right-0 bg-line/45"></span>
            <svg viewBox="0 0 1500 40" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
              <polygon points="0,31.8 50,31.5 100,31 150,30.5 200,29.8 250,29 300,28.2 350,27.2 400,26.2 450,25.1 500,24 550,22.8 600,21.6 650,20.4 700,19.2 750,18.1 800,17 850,16 900,15.1 950,14.4 1000,13.9 1050,13.6 1100,13.5 1150,13.7 1200,14.1 1250,14.7 1300,15.4 1350,16.3 1400,17.4 1450,18.5 1500,19.6 1500,40 0,40" class="fill-faint/20" />
              <polyline points="0,31.8 50,31.5 100,31 150,30.5 200,29.8 250,29 300,28.2 350,27.2 400,26.2 450,25.1 500,24 550,22.8 600,21.6 650,20.4 700,19.2 750,18.1 800,17 850,16 900,15.1 950,14.4 1000,13.9 1050,13.6 1100,13.5 1150,13.7 1200,14.1 1250,14.7 1300,15.4 1350,16.3 1400,17.4 1450,18.5 1500,19.6" class="fill-none stroke-faint" stroke-width="1" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute inset-x-0 top-1/3 border-t border-dashed border-line"></span>
            <span class="absolute top-1/2 h-4 -translate-y-1/2 left-[60.56%] w-[10.55%] border border-muted bg-paper"></span>
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <div class="grid grid-cols-[4.25rem_1fr_auto] items-baseline gap-x-2 px-3 pt-2 lg:py-1.5 lg:pr-4">
            <span class="font-mono text-label font-medium text-ink">M51</span>
            <span class="truncate text-sm text-ink">Whirlpool Galaxy</span>
            <span class="font-mono text-micro uppercase tracking-[0.12em] text-muted">Queued</span>
            <span class="col-span-3 font-mono text-micro text-muted tabular-nums">13h 29m 52s · +47° 11′ · 8.4 mag · ↑82°</span>
          </div>
          <div class="relative mx-3 mb-2 mt-1 h-9 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-11">
            <span class="absolute inset-y-0 left-0 w-[12.44%] bg-line/45"></span><span class="absolute inset-y-0 left-[86.78%] right-0 bg-line/45"></span>
            <svg viewBox="0 0 1500 40" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
              <polygon points="0,39 50,40 100,40 150,40 200,40 250,40 300,40 350,40 400,40 450,40 500,39 550,37.9 600,36.5 650,35 700,33.4 750,31.7 800,29.8 850,27.8 900,25.8 950,23.7 1000,21.5 1050,19.3 1100,17.1 1150,14.8 1200,12.6 1250,10.3 1300,8.1 1350,6.1 1400,4.4 1450,3.8 1500,4.6 1500,40 0,40" class="fill-faint/20" />
              <polyline points="0,39 50,40 100,40 150,40 200,40 250,40 300,40 350,40 400,40 450,40 500,39 550,37.9 600,36.5 650,35 700,33.4 750,31.7 800,29.8 850,27.8 900,25.8 950,23.7 1000,21.5 1050,19.3 1100,17.1 1150,14.8 1200,12.6 1250,10.3 1300,8.1 1350,6.1 1400,4.4 1450,3.8 1500,4.6" class="fill-none stroke-faint" stroke-width="1" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute inset-x-0 top-1/3 border-t border-dashed border-line"></span>
            <span class="absolute top-1/2 h-4 -translate-y-1/2 left-[71.67%] w-[14.44%] border border-muted bg-paper"></span>
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <div class="grid grid-cols-[4.25rem_1fr_auto] items-baseline gap-x-2 px-3 pt-2 lg:py-1.5 lg:pr-4">
            <span class="font-mono text-label font-medium text-ink">NGC 2264</span>
            <span class="truncate text-sm text-ink">Cone Nebula</span>
            <span class="font-mono text-micro uppercase tracking-[0.12em] text-muted">Standby</span>
            <span class="col-span-3 font-mono text-micro text-muted tabular-nums">06h 41m 06s · +09° 53′ · 3.9 mag · ↑61°</span>
          </div>
          <div class="relative mx-3 mb-2 mt-1 h-9 bg-[linear-gradient(to_right,var(--color-line)_1px,transparent_1px)] bg-[length:6.6667%_100%] lg:m-0 lg:h-auto lg:min-h-11">
            <span class="absolute inset-y-0 left-0 w-[12.44%] bg-line/45"></span><span class="absolute inset-y-0 left-[86.78%] right-0 bg-line/45"></span>
            <svg viewBox="0 0 1500 40" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
              <polygon points="0,40 50,40 100,40 150,38.3 200,35.7 250,33.1 300,30.5 350,27.9 400,25.4 450,22.9 500,20.5 550,18.3 600,16.3 650,14.6 700,13.4 750,12.8 800,12.9 850,13.7 900,15 950,16.8 1000,18.8 1050,21.1 1100,23.5 1150,26 1200,28.6 1250,31.2 1300,33.8 1350,36.4 1400,39 1450,40 1500,40 1500,40 0,40" class="fill-faint/20" />
              <polyline points="0,40 50,40 100,40 150,38.3 200,35.7 250,33.1 300,30.5 350,27.9 400,25.4 450,22.9 500,20.5 550,18.3 600,16.3 650,14.6 700,13.4 750,12.8 800,12.9 850,13.7 900,15 950,16.8 1000,18.8 1050,21.1 1100,23.5 1150,26 1200,28.6 1250,31.2 1300,33.8 1350,36.4 1400,39 1450,40 1500,40" class="fill-none stroke-faint" stroke-width="1" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="absolute inset-x-0 top-1/3 border-t border-dashed border-line"></span>
            
            <span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span>
          </div>
        </li>
        <li class="grid border-t border-line lg:grid-cols-[20rem_1fr]">
          <span class="hidden lg:block"></span>
          <div class="relative mx-3 h-6 font-mono text-micro tabular-nums lg:mx-0"><span class="absolute inset-y-0 left-[44.56%] w-px bg-brand"></span><span class="absolute top-0 left-[44.56%] bg-brand px-1.5 py-0.5 whitespace-nowrap text-brand-ink">23:41 now</span><span class="absolute top-0.5 right-0 hidden text-muted sm:block">dawn 06:01 · 6 h 20 min</span></div>
        </li>
      </ol>
    </section>

    <div class="grid lg:grid-cols-12">
      <section data-name="Current target" class="border-b border-line px-3 py-5 lg:col-span-4 lg:px-6">
        <div class="flex items-baseline justify-between font-mono text-micro uppercase tracking-[0.14em]">
          <span class="text-brand">Exposing · frame 6 of 18</span><span class="text-muted">KR-26B-031</span>
        </div>
        <div class="mt-3 flex items-baseline gap-3">
          <span class="font-mono text-[2.5rem] leading-none font-medium text-brand">M1</span>
          <span class="font-display text-xl font-semibold leading-tight">Crab Nebula<span class="block text-sm font-normal text-muted">Supernova remnant of 1054 · Taurus</span></span>
        </div>
        <dl class="mt-5 grid grid-cols-2 border-t border-line font-mono text-label tabular-nums">
          <div class="flex justify-between gap-2 border-b border-line py-1.5 pr-3"><dt class="text-muted">RA</dt><dd>05h 34m 31.9s</dd></div>
          <div class="flex justify-between gap-2 border-b border-l border-line py-1.5 pl-3"><dt class="text-muted">Dec</dt><dd>+22° 00′ 52″</dd></div>
          <div class="flex justify-between gap-2 border-b border-line py-1.5 pr-3"><dt class="text-muted">Alt</dt><dd>73.3°</dd></div>
          <div class="flex justify-between gap-2 border-b border-l border-line py-1.5 pl-3"><dt class="text-muted">Az</dt><dd>185.3°</dd></div>
          <div class="flex justify-between gap-2 border-b border-line py-1.5 pr-3"><dt class="text-muted">Airmass</dt><dd>1.044</dd></div>
          <div class="flex justify-between gap-2 border-b border-l border-line py-1.5 pl-3"><dt class="text-muted">HA</dt><dd>+0h 06m</dd></div>
          <div class="flex justify-between gap-2 border-b border-line py-1.5 pr-3"><dt class="text-muted">Mag</dt><dd>8.4 V</dd></div>
          <div class="flex justify-between gap-2 border-b border-l border-line py-1.5 pl-3"><dt class="text-muted">Size</dt><dd>7.0′ × 5.0′</dd></div>
          <div class="flex justify-between gap-2 border-b border-line py-1.5 pr-3"><dt class="text-muted">Moon sep</dt><dd>62.1°</dd></div>
          <div class="flex justify-between gap-2 border-b border-l border-line py-1.5 pl-3"><dt class="text-muted">&lt; 30° at</dt><dd>04:09</dd></div>
        </dl>
        <div class="mt-5">
          <div class="flex items-baseline justify-between font-mono text-label tabular-nums"><span class="text-ink">Hα 6.5 nm · 300 s</span><span class="text-muted">0:58 / 5:00</span></div>
          <div class="mt-2 grid grid-cols-9 gap-0.5"><span class="h-3 bg-faint"></span><span class="h-3 bg-faint"></span><span class="h-3 bg-faint"></span><span class="h-3 bg-faint"></span><span class="h-3 bg-faint"></span><span class="relative h-3 border border-brand"><span class="absolute inset-y-0 left-0 w-[19%] bg-brand"></span></span><span class="h-3 border border-line "></span><span class="h-3 border border-line "></span><span class="h-3 border border-line "></span><span class="h-3 border border-line border-dashed"></span><span class="h-3 border border-line border-dashed"></span><span class="h-3 border border-line border-dashed"></span><span class="h-3 border border-line border-dashed"></span><span class="h-3 border border-line border-dashed"></span><span class="h-3 border border-line border-dashed"></span><span class="h-3 border border-line border-dashed"></span><span class="h-3 border border-line border-dashed"></span><span class="h-3 border border-line border-dashed"></span></div>
          <div class="mt-1.5 flex justify-between font-mono text-micro text-muted tabular-nums"><span>Hα 5 / 9 saved</span><span>OIII 0 / 9 · ends 00:44</span></div>
        </div>
        <dl class="mt-5 grid grid-cols-3 gap-px border border-line bg-line font-mono tabular-nums">
          <div class="bg-paper px-2.5 py-2"><dt class="text-micro uppercase tracking-[0.12em] text-muted">Guide RMS</dt><dd class="mt-0.5 text-sm">0.41″</dd></div>
          <div class="bg-paper px-2.5 py-2"><dt class="text-micro uppercase tracking-[0.12em] text-muted">Focus</dt><dd class="mt-0.5 text-sm">14,212</dd></div>
          <div class="bg-paper px-2.5 py-2"><dt class="text-micro uppercase tracking-[0.12em] text-muted">Sensor</dt><dd class="mt-0.5 text-sm">−20.0 °C</dd></div>
        </dl>
        <div class="mt-5 border-t border-line pt-3">
          <p class="font-mono text-micro uppercase tracking-[0.14em] text-muted">Then · 00:50</p>
          <p class="mt-1 text-sm"><span class="font-mono text-label">NGC 2392</span> Eskimo Nebula, OIII 10 + Hα 6 × 240 s</p>
          <p class="font-mono text-micro text-muted tabular-nums">slew 22.1° · 38 s · alt at start 68.4° · no refocus (ΔT 0.3 °C)</p>
        </div>
        <div class="mt-5 flex flex-wrap gap-2 font-mono text-label">
          <button class="border border-brand bg-brand px-3 py-1.5 font-medium text-brand-ink">Hold after frame</button>
          <button class="border border-line px-3 py-1.5 text-ink">Skip to NGC 2392</button>
          <button class="border border-line px-3 py-1.5 text-muted">Close dome</button>
        </div>
      </section>

      <section data-name="All-sky chart" class="border-b border-line px-3 py-5 lg:col-span-5 lg:border-l lg:px-6">
        <div class="flex flex-wrap items-center justify-between gap-2 font-mono text-micro uppercase tracking-[0.14em] text-muted">
          <span>Sky · 23:41 MST</span>
          <span class="flex border border-line whitespace-nowrap"><span class="bg-surface px-2 py-0.5 text-ink">Alt-az</span><span class="px-2 py-0.5">RA-Dec</span></span>
        </div>
        <div class="mt-4"><svg viewBox="0 0 340 340" class="mx-auto h-auto w-full max-w-[34rem]" role="img" aria-label="All-sky chart at 23:41 MST: M1 near the meridian at 73 degrees, the Moon 28 degrees up in the east, the western ridge raising the horizon to 14 degrees">
              <circle cx="170" cy="170" r="150" class="fill-surface stroke-muted" stroke-width="1" />
              <clipPath id="kro-sky"><circle cx="170" cy="170" r="150" /></clipPath>
              <g clip-path="url(#kro-sky)">
                <path d="M252.4 34.5 L249.7 40.6 L246.8 46.6 L243.9 52.7 L241 58.7 L238 64.7 L235 70.6 L231.9 76.5 L228.8 82.4 L225.6 88.3 L222.5 94.2 L219.3 100.1 L216 105.9 L212.8 111.7 L209.5 117.5 L206.2 123.3 L202.8 129.1 L199.5 134.9 L196.1 140.6 L192.7 146.4 L189.3 152.1 L185.8 157.8 L182.4 163.5 L178.9 169.2 L175.4 174.9 L171.9 180.6 L168.3 186.2 L164.8 191.9 L161.2 197.5 L157.6 203.1 L154 208.7 L150.3 214.3 L146.7 219.9 L143 225.5 L139.3 231 L135.5 236.6 L131.8 242.1 L128 247.6 L124.2 253 L120.3 258.5 L116.4 263.9 L112.5 269.4 L108.6 274.8 L104.6 280.1 L100.6 285.5 L96.5 290.8 L92.4 296.1 L88.2 301.3 L84 306.5" class="fill-none stroke-faint/8" stroke-width="44" stroke-linecap="round" stroke-linejoin="round" />
                <path d="M252.4 34.5 L249.7 40.6 L246.8 46.6 L243.9 52.7 L241 58.7 L238 64.7 L235 70.6 L231.9 76.5 L228.8 82.4 L225.6 88.3 L222.5 94.2 L219.3 100.1 L216 105.9 L212.8 111.7 L209.5 117.5 L206.2 123.3 L202.8 129.1 L199.5 134.9 L196.1 140.6 L192.7 146.4 L189.3 152.1 L185.8 157.8 L182.4 163.5 L178.9 169.2 L175.4 174.9 L171.9 180.6 L168.3 186.2 L164.8 191.9 L161.2 197.5 L157.6 203.1 L154 208.7 L150.3 214.3 L146.7 219.9 L143 225.5 L139.3 231 L135.5 236.6 L131.8 242.1 L128 247.6 L124.2 253 L120.3 258.5 L116.4 263.9 L112.5 269.4 L108.6 274.8 L104.6 280.1 L100.6 285.5 L96.5 290.8 L92.4 296.1 L88.2 301.3 L84 306.5" class="fill-none stroke-faint/8" stroke-width="26" stroke-linecap="round" stroke-linejoin="round" />
                <path d="M252.4 34.5 L249.7 40.6 L246.8 46.6 L243.9 52.7 L241 58.7 L238 64.7 L235 70.6 L231.9 76.5 L228.8 82.4 L225.6 88.3 L222.5 94.2 L219.3 100.1 L216 105.9 L212.8 111.7 L209.5 117.5 L206.2 123.3 L202.8 129.1 L199.5 134.9 L196.1 140.6 L192.7 146.4 L189.3 152.1 L185.8 157.8 L182.4 163.5 L178.9 169.2 L175.4 174.9 L171.9 180.6 L168.3 186.2 L164.8 191.9 L161.2 197.5 L157.6 203.1 L154 208.7 L150.3 214.3 L146.7 219.9 L143 225.5 L139.3 231 L135.5 236.6 L131.8 242.1 L128 247.6 L124.2 253 L120.3 258.5 L116.4 263.9 L112.5 269.4 L108.6 274.8 L104.6 280.1 L100.6 285.5 L96.5 290.8 L92.4 296.1 L88.2 301.3 L84 306.5" class="fill-none stroke-faint/10" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" />
                <path d="M313.7 177.4 L307.1 179.7 L300.5 181.7 L293.8 183.5 L287.2 185.2 L280.5 186.7 L273.8 188.1 L267.1 189.3 L260.4 190.5 L253.7 191.4 L247 192.3 L240.2 193.1 L233.5 193.8 L226.8 194.3 L220 194.8 L213.3 195.2 L206.5 195.5 L199.8 195.7 L193 195.8 L186.3 195.8 L179.5 195.8 L172.8 195.6 L166 195.4 L159.3 195.1 L152.6 194.7 L145.8 194.2 L139.1 193.6 L132.4 193 L125.7 192.3 L119 191.4 L112.3 190.5 L105.6 189.5 L98.9 188.4 L92.2 187.1 L85.6 185.8 L79 184.4 L72.3 182.8 L65.7 181.1 L59.2 179.3 L52.6 177.4 L46.1 175.3 L39.6 173 L33.1 170.5 L26.7 167.9 L20.4 165 L14.1 161.9 L7.8 158.6 M333.1 169.4 L326.7 172.3 L320.2 175 L313.7 177.4" class="fill-none stroke-muted" stroke-width="0.8" stroke-dasharray="1 3" />
                <g class="fill-faint"><circle cx="170.9" cy="169.5" r="0.5" /><circle cx="161.3" cy="103.6" r="0.5" /><circle cx="171.1" cy="86.2" r="0.5" /><circle cx="127" cy="71.4" r="0.5" /><circle cx="176.6" cy="301.8" r="0.5" /><circle cx="130.6" cy="53.6" r="0.5" /><circle cx="51.7" cy="194.2" r="0.8" /><circle cx="264" cy="261.5" r="0.5" /><circle cx="117.1" cy="40.1" r="0.5" /><circle cx="264.4" cy="111.7" r="0.8" /><circle cx="124.5" cy="246.6" r="0.8" /><circle cx="218.4" cy="238.9" r="0.5" /><circle cx="143.4" cy="261.8" r="0.8" /><circle cx="155.8" cy="61.9" r="0.8" /><circle cx="164.8" cy="205" r="0.5" /><circle cx="78.3" cy="219.3" r="0.5" /><circle cx="301" cy="217.1" r="0.5" /><circle cx="126.1" cy="96.4" r="0.8" /><circle cx="223" cy="260.4" r="0.5" /><circle cx="118.8" cy="228.5" r="0.5" /><circle cx="87.5" cy="153.4" r="0.5" /><circle cx="228.7" cy="130.9" r="0.5" /><circle cx="80.4" cy="68.2" r="0.5" /><circle cx="65.1" cy="166.7" r="0.5" /><circle cx="57.2" cy="255.5" r="0.5" /><circle cx="107.5" cy="132" r="0.5" /><circle cx="104.8" cy="222.9" r="0.5" /><circle cx="274.8" cy="257.9" r="0.8" /><circle cx="136.1" cy="192.5" r="0.5" /><circle cx="210.7" cy="169" r="0.5" /><circle cx="241.6" cy="261.4" r="0.5" /><circle cx="242.9" cy="255.6" r="0.8" /><circle cx="276.1" cy="82.9" r="0.8" /><circle cx="179.7" cy="31.2" r="0.5" /><circle cx="170.2" cy="185" r="0.5" /><circle cx="165.7" cy="166.1" r="0.5" /><circle cx="44.6" cy="178.4" r="0.5" /><circle cx="222.6" cy="121.9" r="0.5" /><circle cx="240.3" cy="115" r="0.5" /><circle cx="272.1" cy="171.9" r="0.8" /><circle cx="272.8" cy="115.2" r="0.5" /><circle cx="222.5" cy="298.2" r="0.8" /><circle cx="122.9" cy="70.9" r="0.5" /><circle cx="187.6" cy="236.6" r="0.5" /><circle cx="174.1" cy="136.8" r="0.5" /><circle cx="46.6" cy="171.4" r="0.5" /><circle cx="212.3" cy="146.4" r="0.5" /><circle cx="264.7" cy="94.6" r="0.5" /><circle cx="258.4" cy="65" r="0.8" /><circle cx="183.3" cy="28" r="0.5" /><circle cx="159.8" cy="98" r="0.8" /><circle cx="178.8" cy="261.7" r="0.5" /><circle cx="41.8" cy="120.4" r="0.5" /><circle cx="159.1" cy="55.4" r="0.5" /><circle cx="60" cy="228" r="0.5" /><circle cx="251.2" cy="162.6" r="0.8" /><circle cx="250.6" cy="86.5" r="0.8" /><circle cx="130.1" cy="118.4" r="0.5" /><circle cx="73.6" cy="133.7" r="0.5" /><circle cx="28.9" cy="186" r="0.5" /><circle cx="219.1" cy="254.3" r="0.5" /><circle cx="72.3" cy="130.2" r="0.5" /><circle cx="87.5" cy="266.6" r="0.5" /><circle cx="162.9" cy="192.5" r="0.5" /><circle cx="158.9" cy="105.2" r="0.5" /><circle cx="131.9" cy="110.3" r="0.5" /><circle cx="175.7" cy="130.3" r="0.8" /><circle cx="288" cy="95.2" r="0.5" /><circle cx="311.2" cy="192.6" r="0.5" /><circle cx="151.6" cy="58.3" r="0.8" /><circle cx="188.4" cy="191.2" r="0.5" /><circle cx="211.4" cy="194.4" r="0.5" /><circle cx="277" cy="132" r="0.5" /><circle cx="185.8" cy="221" r="0.5" /><circle cx="100.7" cy="189.5" r="0.8" /><circle cx="126.3" cy="85.8" r="0.5" /><circle cx="90.4" cy="216.1" r="0.5" /><circle cx="194.8" cy="104.5" r="0.8" /><circle cx="220.9" cy="144.3" r="0.5" /><circle cx="182.7" cy="219.4" r="0.5" /><circle cx="223.2" cy="198.4" r="0.5" /><circle cx="59.8" cy="129.5" r="0.5" /><circle cx="299.6" cy="236.3" r="0.5" /><circle cx="251.8" cy="172.1" r="0.5" /><circle cx="248.8" cy="221" r="0.5" /><circle cx="194.1" cy="31.7" r="0.5" /><circle cx="229.1" cy="93.7" r="0.8" /><circle cx="101.3" cy="58.9" r="0.5" /><circle cx="98.2" cy="217.5" r="0.5" /><circle cx="76.4" cy="127.8" r="0.5" /><circle cx="90" cy="81.8" r="0.5" /><circle cx="247.3" cy="56.5" r="0.8" /><circle cx="73.7" cy="177.9" r="0.8" /><circle cx="79.7" cy="282.4" r="0.5" /><circle cx="233.3" cy="112.5" r="0.5" /><circle cx="290.5" cy="135.1" r="0.5" /><circle cx="174.9" cy="236.3" r="0.5" /><circle cx="210.6" cy="146.2" r="0.8" /><circle cx="142.1" cy="57" r="0.5" /><circle cx="237.4" cy="100" r="0.5" /><circle cx="152.4" cy="305.3" r="0.5" /><circle cx="94" cy="228.9" r="0.5" /><circle cx="183" cy="281.3" r="0.8" /><circle cx="100.5" cy="282.7" r="0.5" /><circle cx="272.1" cy="261" r="0.5" /><circle cx="310.1" cy="171.2" r="0.5" /><circle cx="261.2" cy="182.4" r="0.5" /><circle cx="234.4" cy="292.5" r="0.5" /><circle cx="126" cy="34.9" r="0.5" /><circle cx="135.1" cy="134.4" r="0.5" /><circle cx="59.6" cy="98.4" r="0.5" /><circle cx="144.5" cy="215.6" r="0.5" /><circle cx="33.7" cy="127.8" r="0.5" /><circle cx="132.1" cy="47" r="0.5" /><circle cx="261.2" cy="236.5" r="0.5" /><circle cx="188" cy="282.9" r="0.5" /><circle cx="182.3" cy="242.1" r="0.5" /><circle cx="214.6" cy="63.1" r="0.5" /><circle cx="301.4" cy="215.2" r="0.5" /><circle cx="194.3" cy="80.1" r="0.5" /><circle cx="273.7" cy="250" r="0.8" /><circle cx="215.7" cy="77.3" r="0.5" /><circle cx="204.3" cy="38.5" r="0.5" /><circle cx="257.4" cy="61.8" r="0.5" /><circle cx="239.9" cy="272.3" r="0.5" /><circle cx="306.5" cy="130.1" r="0.5" /><circle cx="167" cy="210.4" r="0.8" /><circle cx="301.1" cy="133.3" r="0.5" /><circle cx="233.9" cy="182.1" r="0.5" /><circle cx="238.8" cy="254.8" r="0.5" /><circle cx="184.7" cy="270.2" r="0.5" /><circle cx="195.6" cy="187.1" r="0.5" /><circle cx="205.7" cy="76.7" r="0.5" /><circle cx="138" cy="70.7" r="0.5" /><circle cx="281.6" cy="145.2" r="0.5" /><circle cx="135.7" cy="31" r="0.5" /><circle cx="232.2" cy="285.1" r="0.5" /><circle cx="94.8" cy="70.8" r="0.5" /><circle cx="88.3" cy="240.3" r="0.5" /><circle cx="216.6" cy="190.6" r="0.5" /><circle cx="121.3" cy="242" r="0.5" /><circle cx="252.4" cy="252.8" r="0.5" /><circle cx="173" cy="165" r="0.8" /><circle cx="173.5" cy="139.4" r="0.5" /><circle cx="247.6" cy="119.5" r="0.5" /><circle cx="185.7" cy="169.3" r="0.5" /><circle cx="64.9" cy="221.5" r="0.5" /><circle cx="172" cy="109.4" r="0.5" /><circle cx="215.6" cy="113.1" r="0.8" /><circle cx="90.4" cy="190.9" r="0.5" /></g>
              </g>
              <path d="M270.4 281.5 L276.5 265.9 L284.7 247.4 L295.8 231.4 L295.2 210.7 L294.3 194.2 L299.7 179.1 L298 161 L302.5 144.2 L295.3 124.4 L295.1 103.5 L287.3 84.8 L281.5 69.6 A150 150 0 0 1 270.4 281.5 Z" class="fill-line stroke-faint" stroke-width="1" />
              <g class="fill-none stroke-line" stroke-width="1">
                <circle cx="170" cy="170" r="100" /><circle cx="170" cy="170" r="50" />
                <line x1="20" y1="170" x2="320" y2="170" /><line x1="170" y1="20" x2="170" y2="320" />
              </g>
              <circle cx="170" cy="170" r="100" class="fill-none stroke-faint" stroke-width="1" stroke-dasharray="2 3" />
              <g class="stroke-muted" stroke-width="1"><line x1="170" y1="20" x2="170" y2="13" /><line x1="144" y1="22.3" x2="143.3" y2="18.3" /><line x1="118.7" y1="29" x2="117.3" y2="25.3" /><line x1="95" y1="40.1" x2="91.5" y2="34" /><line x1="73.6" y1="55.1" x2="71" y2="52" /><line x1="55.1" y1="73.6" x2="52" y2="71" /><line x1="40.1" y1="95" x2="34" y2="91.5" /><line x1="29" y1="118.7" x2="25.3" y2="117.3" /><line x1="22.3" y1="144" x2="18.3" y2="143.3" /><line x1="20" y1="170" x2="13" y2="170" /><line x1="22.3" y1="196" x2="18.3" y2="196.7" /><line x1="29" y1="221.3" x2="25.3" y2="222.7" /><line x1="40.1" y1="245" x2="34" y2="248.5" /><line x1="55.1" y1="266.4" x2="52" y2="269" /><line x1="73.6" y1="284.9" x2="71" y2="288" /><line x1="95" y1="299.9" x2="91.5" y2="306" /><line x1="118.7" y1="311" x2="117.3" y2="314.7" /><line x1="144" y1="317.7" x2="143.3" y2="321.7" /><line x1="170" y1="320" x2="170" y2="327" /><line x1="196" y1="317.7" x2="196.7" y2="321.7" /><line x1="221.3" y1="311" x2="222.7" y2="314.7" /><line x1="245" y1="299.9" x2="248.5" y2="306" /><line x1="266.4" y1="284.9" x2="269" y2="288" /><line x1="284.9" y1="266.4" x2="288" y2="269" /><line x1="299.9" y1="245" x2="306" y2="248.5" /><line x1="311" y1="221.3" x2="314.7" y2="222.7" /><line x1="317.7" y1="196" x2="321.7" y2="196.7" /><line x1="320" y1="170" x2="327" y2="170" /><line x1="317.7" y1="144" x2="321.7" y2="143.3" /><line x1="311" y1="118.7" x2="314.7" y2="117.3" /><line x1="299.9" y1="95" x2="306" y2="91.5" /><line x1="284.9" y1="73.6" x2="288" y2="71" /><line x1="266.4" y1="55.1" x2="269" y2="52" /><line x1="245" y1="40.1" x2="248.5" y2="34" /><line x1="221.3" y1="29" x2="222.7" y2="25.3" /><line x1="196" y1="22.3" x2="196.7" y2="18.3" /></g>
              <g class="fill-none stroke-faint" stroke-width="0.8"><line x1="163.9" y1="222" x2="177" y2="223.8" /><line x1="177" y1="223.8" x2="174.1" y2="234.9" /><line x1="174.1" y1="234.9" x2="172.2" y2="236.5" /><line x1="172.2" y1="236.5" x2="170.1" y2="237.7" /><line x1="170.1" y1="237.7" x2="166.9" y2="250.6" /><line x1="174.1" y1="234.9" x2="182.3" y2="247.9" /><line x1="163.9" y1="222" x2="170.1" y2="237.7" /><line x1="196.6" y1="205" x2="198.9" y2="200" /><line x1="198.9" y1="200" x2="175.4" y2="186.7" /><line x1="196.6" y1="205" x2="203.3" y2="205.3" /><line x1="203.3" y1="205.3" x2="171.4" y2="199.2" /><line x1="130.3" y1="175.4" x2="154.1" y2="191.8" /><line x1="154.1" y1="191.8" x2="153.7" y2="196.1" /><line x1="124.7" y1="180.5" x2="131.5" y2="193.2" /><line x1="131.5" y1="193.2" x2="146.8" y2="205.6" /><line x1="130.3" y1="175.4" x2="124.7" y2="180.5" /><line x1="177.1" y1="157.6" x2="164.5" y2="159.4" /><line x1="164.5" y1="159.4" x2="163.8" y2="172.3" /><line x1="163.8" y1="172.3" x2="175.4" y2="186.7" /><line x1="175.4" y1="186.7" x2="185.4" y2="178.3" /><line x1="185.4" y1="178.3" x2="177.1" y2="157.6" /><line x1="118.4" y1="219.4" x2="124.4" y2="215.5" /><line x1="118.5" y1="99.5" x2="109.5" y2="104.4" /><line x1="109.5" y1="104.4" x2="101.1" y2="94.3" /><line x1="101.1" y1="94.3" x2="106.8" y2="87.1" /><line x1="106.8" y1="87.1" x2="118.5" y2="99.5" /><line x1="106.8" y1="87.1" x2="105.2" y2="77.8" /><line x1="105.2" y1="77.8" x2="104.9" y2="70.1" /><line x1="104.9" y1="70.1" x2="96.2" y2="62.9" /><line x1="226.7" y1="99.8" x2="228.2" y2="108.5" /><line x1="228.2" y1="108.5" x2="219.8" y2="107.4" /><line x1="219.8" y1="107.4" x2="217.1" y2="112.8" /><line x1="217.1" y1="112.8" x2="208.7" y2="112.9" /></g>
              <g class="fill-ink"><circle cx="163.9" cy="222" r="2.6" /><circle cx="182.3" cy="247.9" r="2.8" /><circle cx="177" cy="223.8" r="2" /><circle cx="166.9" cy="250.6" r="1.7" /><circle cx="170.1" cy="237.7" r="1.9" /><circle cx="172.2" cy="236.5" r="2" /><circle cx="174.1" cy="234.9" r="1.7" /><circle cx="196.6" cy="205" r="2.4" /><circle cx="175.4" cy="186.7" r="2" /><circle cx="171.4" cy="199.2" r="1.2" /><circle cx="198.9" cy="200" r="1" /><circle cx="203.3" cy="205.3" r="0.9" /><circle cx="130.3" cy="175.4" r="2" /><circle cx="124.7" cy="180.5" r="2.3" /><circle cx="146.8" cy="205.6" r="1.9" /><circle cx="154.1" cy="191.8" r="1.2" /><circle cx="153.7" cy="196.1" r="1.3" /><circle cx="131.5" cy="193.2" r="1" /><circle cx="177.1" cy="157.6" r="2.8" /><circle cx="164.5" cy="159.4" r="1.9" /><circle cx="163.8" cy="172.3" r="1.5" /><circle cx="185.4" cy="178.3" r="1.4" /><circle cx="140" cy="260.8" r="3.7" /><circle cx="118.4" cy="219.4" r="2.7" /><circle cx="124.4" cy="215.5" r="1.3" /><circle cx="118.5" cy="99.5" r="1.9" /><circle cx="109.5" cy="104.4" r="1.6" /><circle cx="101.1" cy="94.3" r="1.6" /><circle cx="106.8" cy="87.1" r="1.1" /><circle cx="105.2" cy="77.8" r="1.9" /><circle cx="104.9" cy="70.1" r="1.7" /><circle cx="96.2" cy="62.9" r="1.9" /><circle cx="226.7" cy="99.8" r="1.6" /><circle cx="228.2" cy="108.5" r="1.7" /><circle cx="219.8" cy="107.4" r="1.6" /><circle cx="217.1" cy="112.8" r="1.4" /><circle cx="208.7" cy="112.9" r="1" /><circle cx="171" cy="85.3" r="1.8" /><circle cx="62.9" cy="179.4" r="2.1" /><circle cx="249.2" cy="173.3" r="1.8" /><circle cx="205.9" cy="143.9" r="1.9" /><circle cx="216.6" cy="155.9" r="1.7" /><circle cx="232.5" cy="143.4" r="1.7" /></g>
              <g class="fill-muted font-mono" font-size="8"><text x="182.1" y="154.6" text-anchor="start">Capella</text><text x="159.9" y="234" text-anchor="end">Betelgeuse</text><text x="187.3" y="250.9" text-anchor="start">Rigel</text><text x="135" y="264.8" text-anchor="end">Sirius</text><text x="119.7" y="184.5" text-anchor="end">Pollux</text><text x="176" y="88.3" text-anchor="start">Polaris</text><text x="201.6" y="209" text-anchor="start">Aldebaran</text></g>
              <path d="M172.6 197.8 L127.6 194.1" class="fill-none stroke-ink" stroke-width="1" stroke-dasharray="3 3" />
              <g class="stroke-muted"><rect x="224.8" y="143.7" width="6" height="6" class="fill-faint stroke-none" stroke-width="1" /><rect x="210.3" y="185.1" width="6" height="6" class="fill-faint stroke-none" stroke-width="1" /><rect x="169.7" y="240.4" width="6" height="6" class="fill-faint stroke-none" stroke-width="1" /><rect x="124.6" y="191.1" width="6" height="6" class="fill-paper stroke-ink" stroke-width="1" /><rect x="133.1" y="100.2" width="6" height="6" class="fill-paper stroke-ink" stroke-width="1" /><rect x="87" y="65.5" width="6" height="6" class="fill-paper stroke-ink" stroke-width="1" /><rect x="141.3" y="213.3" width="6" height="6" class="fill-paper stroke-ink" stroke-width="1" /></g>
              <g class="fill-ink font-mono" font-size="8"><text x="233.8" y="142.7" text-anchor="start">NGC 891</text><text x="121.6" y="205.1" text-anchor="end">NGC 2392</text><text x="142.1" y="107.2" text-anchor="start">M81</text><text x="84" y="71.5" text-anchor="end">M51</text><text x="166.7" y="249.4" text-anchor="end">M42</text></g>
              <g class="fill-none stroke-brand" stroke-width="1.4">
                <circle cx="172.6" cy="197.8" r="7" />
                <line x1="172.6" y1="183.8" x2="172.6" y2="188.8" /><line x1="172.6" y1="206.8" x2="172.6" y2="211.8" />
                <line x1="158.6" y1="197.8" x2="163.6" y2="197.8" /><line x1="181.6" y1="197.8" x2="186.6" y2="197.8" />
              </g>
              <text x="182.6" y="187.8" class="fill-brand font-mono" font-size="9" font-weight="500">M1</text>
              <circle cx="67.6" cy="181" r="8" class="fill-paper stroke-muted" stroke-width="1" />
              <path d="M67.6 173 A8 8 0 1 1 67.6 189 A3.6 8 0 0 0 67.6 173 Z" class="fill-ink" transform="rotate(180 67.6 181)" />
              <text x="67.6" y="168" text-anchor="middle" class="fill-ink font-mono" font-size="8">Moon 74 %</text>
              <g class="fill-muted font-mono" font-size="9" font-weight="500" text-anchor="middle">
                <text x="170" y="12">N</text><text x="170" y="336">S</text><text x="8" y="173">E</text><text x="332" y="173">W</text>
              </g>
              <g class="fill-muted font-mono" font-size="7"><text x="173" y="79">30°</text><text x="173" y="129">60°</text></g>
              <text x="300" y="268" class="fill-muted font-mono" font-size="7" text-anchor="middle">RIDGE</text>
            </svg></div>
        <p class="mt-3 font-mono text-micro text-muted tabular-nums">Zenith centre, east left, rings 30° and 60°. Dashed: next slew M1 → NGC 2392, 22.1°, 38 s.</p>
      </section>

      <section data-name="Weather" class="border-b border-line px-3 py-5 lg:col-span-3 lg:border-l lg:px-6">
        <div class="flex items-baseline justify-between font-mono text-micro uppercase tracking-[0.14em] text-muted">
          <span>Conditions</span><span>mast · 23:41</span>
        </div>
        <div class="mt-3 border-b border-line pb-3">
          <div class="flex items-baseline justify-between"><span class="text-sm">Seeing, DIMM</span><span class="font-mono text-2xl font-medium tabular-nums">1.38<span class="text-base text-muted">″</span></span></div>
          <svg viewBox="0 0 220 40" preserveAspectRatio="none" class="mt-2 h-10 w-full" aria-label="Seeing from 20:10 to 23:41, from 1.92 to 1.38 arcseconds"><rect x="1" y="6.899999999999999" width="7" height="33.1" class="fill-faint" /><rect x="11" y="9.8" width="7" height="30.2" class="fill-faint" /><rect x="21" y="14.399999999999999" width="7" height="25.6" class="fill-faint" /><rect x="31" y="16.2" width="7" height="23.8" class="fill-faint" /><rect x="41" y="19.1" width="7" height="20.9" class="fill-faint" /><rect x="51" y="17.7" width="7" height="22.3" class="fill-faint" /><rect x="61" y="21.6" width="7" height="18.4" class="fill-faint" /><rect x="71" y="23.1" width="7" height="16.9" class="fill-faint" /><rect x="81" y="20.2" width="7" height="19.8" class="fill-faint" /><rect x="91" y="22.4" width="7" height="17.6" class="fill-faint" /><rect x="101" y="24.9" width="7" height="15.1" class="fill-faint" /><rect x="111" y="26" width="7" height="14" class="fill-faint" /><rect x="121" y="24.2" width="7" height="15.8" class="fill-faint" /><rect x="131" y="25.2" width="7" height="14.8" class="fill-faint" /><rect x="141" y="27" width="7" height="13" class="fill-faint" /><rect x="151" y="26.3" width="7" height="13.7" class="fill-faint" /><rect x="161" y="28.1" width="7" height="11.9" class="fill-faint" /><rect x="171" y="25.6" width="7" height="14.4" class="fill-faint" /><rect x="181" y="26.7" width="7" height="13.3" class="fill-faint" /><rect x="191" y="26.3" width="7" height="13.7" class="fill-faint" /><rect x="201" y="27.4" width="7" height="12.6" class="fill-faint" /><rect x="211" y="26.3" width="7" height="13.7" class="fill-muted" /><line x1="0" y1="22" x2="220" y2="22" class="stroke-muted" stroke-width="1" stroke-dasharray="2 2" vector-effect="non-scaling-stroke" /></svg>
          <div class="mt-1 flex justify-between font-mono text-micro text-muted tabular-nums"><span>20:10</span><span>goal 1.50″</span><span>now</span></div>
        </div>
        <ul class="divide-y divide-line">
            <li class="py-2.5">
              <div class="flex items-baseline justify-between gap-3"><span class="text-sm text-ink">Transparency</span><span class="font-mono text-sm tabular-nums text-ink">0.94<span class="text-muted"> </span></span></div>
              <div class="relative mt-1.5 h-1.5 bg-line/60"><span class="absolute inset-y-0 left-0 w-[94%] bg-faint"></span></div>
              <div class="mt-1 flex justify-between font-mono text-micro text-muted tabular-nums"><span>SQM 21.48 mag/arcsec²</span><span></span></div>
            </li>
            <li class="py-2.5">
              <div class="flex items-baseline justify-between gap-3"><span class="text-sm text-ink">Humidity</span><span class="font-mono text-sm tabular-nums text-ink">41<span class="text-muted"> %</span></span></div>
              <div class="relative mt-1.5 h-1.5 bg-line/60"><span class="absolute inset-y-0 left-0 w-[41%] bg-faint"></span><span class="absolute -top-1 -bottom-1 left-[85%] w-px bg-muted"></span></div>
              <div class="mt-1 flex justify-between font-mono text-micro text-muted tabular-nums"><span>dew point −7.9 °C</span><span>close 85 %</span></div>
            </li>
            <li class="py-2.5">
              <div class="flex items-baseline justify-between gap-3"><span class="text-sm text-ink">Wind</span><span class="font-mono text-sm tabular-nums text-ink">14<span class="text-muted"> km/h WNW</span></span></div>
              <div class="relative mt-1.5 h-1.5 bg-line/60"><span class="absolute inset-y-0 left-0 w-[31%] bg-faint"></span><span class="absolute -top-1 -bottom-1 left-[100%] w-px bg-muted"></span></div>
              <div class="mt-1 flex justify-between font-mono text-micro text-muted tabular-nums"><span>gust 22 km/h</span><span>close 45</span></div>
            </li>
            <li class="py-2.5">
              <div class="flex items-baseline justify-between gap-3"><span class="text-sm text-ink">Cloud</span><span class="font-mono text-sm tabular-nums text-ink">0<span class="text-muted"> %</span></span></div>
              <div class="relative mt-1.5 h-1.5 bg-line/60"><span class="absolute inset-y-0 left-0 w-[0%] bg-faint"></span><span class="absolute -top-1 -bottom-1 left-[30%] w-px bg-muted"></span></div>
              <div class="mt-1 flex justify-between font-mono text-micro text-muted tabular-nums"><span>sky IR −38.2 °C</span><span>pause 30 %</span></div>
            </li>
        </ul>
        <p class="mt-2 font-mono text-micro text-muted tabular-nums">Air −1.6 °C · mirror −1.1 °C · 781 hPa</p>
        <div class="mt-5 flex items-baseline justify-between font-mono text-micro uppercase tracking-[0.14em] text-muted"><span>Dome</span><span>open 4 h 49 min</span></div>
        <dl class="mt-2 grid grid-cols-2 gap-px border border-line bg-line font-mono tabular-nums">
          <div class="bg-paper px-2.5 py-2"><dt class="text-micro uppercase tracking-[0.12em] text-muted">Shutter</dt><dd class="mt-0.5 text-sm">100 %</dd></div>
          <div class="bg-paper px-2.5 py-2"><dt class="text-micro uppercase tracking-[0.12em] text-muted">Slit az</dt><dd class="mt-0.5 text-sm">185.1°</dd></div>
          <div class="bg-paper px-2.5 py-2"><dt class="text-micro uppercase tracking-[0.12em] text-muted">Mirror cover</dt><dd class="mt-0.5 text-sm">Open</dd></div>
          <div class="bg-paper px-2.5 py-2"><dt class="text-micro uppercase tracking-[0.12em] text-muted">Dew heater</dt><dd class="mt-0.5 text-sm">40 %</dd></div>
        </dl>
      </section>

      <section data-name="Observer queue" class="border-b border-line lg:col-span-8 lg:border-b-0">
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 px-3 py-4 lg:px-6">
          <h2 class="font-display text-lg font-semibold">Observer queue</h2>
          <span class="font-mono text-micro uppercase tracking-[0.14em] text-muted">7 slots · 1 standby · 175 frames</span>
        </div>
        <div class="hidden grid-cols-[1.5rem_7.5rem_5.5rem_7.5rem_1fr_4.5rem_5.5rem] gap-x-3 px-3 pb-1.5 font-mono text-micro uppercase tracking-[0.12em] text-muted md:grid lg:px-6">
          <span>#</span><span>Slot</span><span>Target</span><span>Programme</span><span>Observer</span><span class="text-right">Frames</span><span>Status</span>
        </div>
        <ol class="lg:[&>li]:px-6">
            <li class="grid grid-cols-[1.25rem_1fr_auto] gap-x-2 gap-y-0.5 border-t border-line px-3 py-2 md:grid-cols-[1.5rem_7.5rem_5.5rem_7.5rem_1fr_4.5rem_5.5rem] md:items-baseline md:gap-x-3">
              <span class="row-span-2 font-mono text-micro text-muted tabular-nums md:row-span-1">01</span>
              <span class="font-mono text-label tabular-nums text-muted md:order-none">18:55–20:25</span>
              <span class="flex items-center justify-end gap-1.5 font-mono text-micro uppercase tracking-[0.12em] text-muted md:order-last md:justify-start"><span class="inline-block size-2 border border-faint bg-faint"></span>Done</span>
              <span class="col-span-2 text-sm text-ink md:col-span-1"><span class="font-mono text-label ">NGC 891</span><span class="text-muted md:hidden"> · Ines Marrow · 16 / 16 frames</span></span>
              <span class="hidden font-mono text-label text-muted md:block">KR-26B-014</span>
              <span class="hidden text-sm text-ink md:block">Ines Marrow</span>
              <span class="hidden text-right font-mono text-label tabular-nums text-ink md:block">16 / 16</span>
            </li>
            <li class="grid grid-cols-[1.25rem_1fr_auto] gap-x-2 gap-y-0.5 border-t border-line px-3 py-2 md:grid-cols-[1.5rem_7.5rem_5.5rem_7.5rem_1fr_4.5rem_5.5rem] md:items-baseline md:gap-x-3">
              <span class="row-span-2 font-mono text-micro text-muted tabular-nums md:row-span-1">02</span>
              <span class="font-mono text-label tabular-nums text-muted md:order-none">20:30–21:40</span>
              <span class="flex items-center justify-end gap-1.5 font-mono text-micro uppercase tracking-[0.12em] text-muted md:order-last md:justify-start"><span class="inline-block size-2 border border-faint bg-faint"></span>Done</span>
              <span class="col-span-2 text-sm text-ink md:col-span-1"><span class="font-mono text-label ">M45</span><span class="text-muted md:hidden"> · Tobiah Kade · 21 / 21 frames</span></span>
              <span class="hidden font-mono text-label text-muted md:block">KR-26B-009</span>
              <span class="hidden text-sm text-ink md:block">Tobiah Kade</span>
              <span class="hidden text-right font-mono text-label tabular-nums text-ink md:block">21 / 21</span>
            </li>
            <li class="grid grid-cols-[1.25rem_1fr_auto] gap-x-2 gap-y-0.5 border-t border-line px-3 py-2 md:grid-cols-[1.5rem_7.5rem_5.5rem_7.5rem_1fr_4.5rem_5.5rem] md:items-baseline md:gap-x-3">
              <span class="row-span-2 font-mono text-micro text-muted tabular-nums md:row-span-1">03</span>
              <span class="font-mono text-label tabular-nums text-muted md:order-none">21:45–23:10</span>
              <span class="flex items-center justify-end gap-1.5 font-mono text-micro uppercase tracking-[0.12em] text-muted md:order-last md:justify-start"><span class="inline-block size-2 border border-faint bg-faint"></span>Done</span>
              <span class="col-span-2 text-sm text-ink md:col-span-1"><span class="font-mono text-label ">M42</span><span class="text-muted md:hidden"> · Wren Ostrava · 36 / 36 frames</span></span>
              <span class="hidden font-mono text-label text-muted md:block">KR-26B-022</span>
              <span class="hidden text-sm text-ink md:block">Wren Ostrava</span>
              <span class="hidden text-right font-mono text-label tabular-nums text-ink md:block">36 / 36</span>
            </li>
            <li class="grid grid-cols-[1.25rem_1fr_auto] gap-x-2 gap-y-0.5 border-t border-line px-3 py-2 md:grid-cols-[1.5rem_7.5rem_5.5rem_7.5rem_1fr_4.5rem_5.5rem] md:items-baseline md:gap-x-3 bg-surface">
              <span class="row-span-2 font-mono text-micro text-muted tabular-nums md:row-span-1">04</span>
              <span class="font-mono text-label tabular-nums text-ink md:order-none">23:15–00:45</span>
              <span class="flex items-center justify-end gap-1.5 font-mono text-micro uppercase tracking-[0.12em] text-brand md:order-last md:justify-start"><span class="inline-block size-2 bg-brand"></span>Exposing</span>
              <span class="col-span-2 text-sm text-ink md:col-span-1"><span class="font-mono text-label text-brand">M1</span><span class="text-muted md:hidden"> · Pell Achterberg · 5 / 18 frames</span></span>
              <span class="hidden font-mono text-label text-muted md:block">KR-26B-031</span>
              <span class="hidden text-sm text-ink md:block">Pell Achterberg</span>
              <span class="hidden text-right font-mono text-label tabular-nums text-ink md:block">5 / 18</span>
            </li>
            <li class="grid grid-cols-[1.25rem_1fr_auto] gap-x-2 gap-y-0.5 border-t border-line px-3 py-2 md:grid-cols-[1.5rem_7.5rem_5.5rem_7.5rem_1fr_4.5rem_5.5rem] md:items-baseline md:gap-x-3">
              <span class="row-span-2 font-mono text-micro text-muted tabular-nums md:row-span-1">05</span>
              <span class="font-mono text-label tabular-nums text-ink md:order-none">00:50–02:00</span>
              <span class="flex items-center justify-end gap-1.5 font-mono text-micro uppercase tracking-[0.12em] text-muted md:order-last md:justify-start"><span class="inline-block size-2 border border-ink"></span>Next</span>
              <span class="col-span-2 text-sm text-ink md:col-span-1"><span class="font-mono text-label ">NGC 2392</span><span class="text-muted md:hidden"> · Pell Achterberg · 0 / 16 frames</span></span>
              <span class="hidden font-mono text-label text-muted md:block">KR-26B-031</span>
              <span class="hidden text-sm text-ink md:block">Pell Achterberg</span>
              <span class="hidden text-right font-mono text-label tabular-nums text-ink md:block">0 / 16</span>
            </li>
            <li class="grid grid-cols-[1.25rem_1fr_auto] gap-x-2 gap-y-0.5 border-t border-line px-3 py-2 md:grid-cols-[1.5rem_7.5rem_5.5rem_7.5rem_1fr_4.5rem_5.5rem] md:items-baseline md:gap-x-3">
              <span class="row-span-2 font-mono text-micro text-muted tabular-nums md:row-span-1">06</span>
              <span class="font-mono text-label tabular-nums text-ink md:order-none">02:05–03:40</span>
              <span class="flex items-center justify-end gap-1.5 font-mono text-micro uppercase tracking-[0.12em] text-muted md:order-last md:justify-start"><span class="inline-block size-2 border border-muted"></span>Queued</span>
              <span class="col-span-2 text-sm text-ink md:col-span-1"><span class="font-mono text-label ">M81</span><span class="text-muted md:hidden"> · Sunniva Dahl-Oke · 0 / 18 frames</span></span>
              <span class="hidden font-mono text-label text-muted md:block">KR-26B-017</span>
              <span class="hidden text-sm text-ink md:block">Sunniva Dahl-Oke</span>
              <span class="hidden text-right font-mono text-label tabular-nums text-ink md:block">0 / 18</span>
            </li>
            <li class="grid grid-cols-[1.25rem_1fr_auto] gap-x-2 gap-y-0.5 border-t border-line px-3 py-2 md:grid-cols-[1.5rem_7.5rem_5.5rem_7.5rem_1fr_4.5rem_5.5rem] md:items-baseline md:gap-x-3">
              <span class="row-span-2 font-mono text-micro text-muted tabular-nums md:row-span-1">07</span>
              <span class="font-mono text-label tabular-nums text-ink md:order-none">03:45–05:55</span>
              <span class="flex items-center justify-end gap-1.5 font-mono text-micro uppercase tracking-[0.12em] text-muted md:order-last md:justify-start"><span class="inline-block size-2 border border-muted"></span>Queued</span>
              <span class="col-span-2 text-sm text-ink md:col-span-1"><span class="font-mono text-label ">M51</span><span class="text-muted md:hidden"> · Sunniva Dahl-Oke · 0 / 32 frames</span></span>
              <span class="hidden font-mono text-label text-muted md:block">KR-26B-017</span>
              <span class="hidden text-sm text-ink md:block">Sunniva Dahl-Oke</span>
              <span class="hidden text-right font-mono text-label tabular-nums text-ink md:block">0 / 32</span>
            </li>
            <li class="grid grid-cols-[1.25rem_1fr_auto] gap-x-2 gap-y-0.5 border-t border-line px-3 py-2 md:grid-cols-[1.5rem_7.5rem_5.5rem_7.5rem_1fr_4.5rem_5.5rem] md:items-baseline md:gap-x-3">
              <span class="row-span-2 font-mono text-micro text-muted tabular-nums md:row-span-1">08</span>
              <span class="font-mono text-label tabular-nums text-ink md:order-none">if humidity > 70 %</span>
              <span class="flex items-center justify-end gap-1.5 font-mono text-micro uppercase tracking-[0.12em] text-muted md:order-last md:justify-start"><span class="inline-block size-2 border border-dashed border-muted"></span>Standby</span>
              <span class="col-span-2 text-sm text-ink md:col-span-1"><span class="font-mono text-label ">NGC 2264</span><span class="text-muted md:hidden"> · Ines Marrow · 0 / 12 frames</span></span>
              <span class="hidden font-mono text-label text-muted md:block">KR-26B-040</span>
              <span class="hidden text-sm text-ink md:block">Ines Marrow</span>
              <span class="hidden text-right font-mono text-label tabular-nums text-ink md:block">0 / 12</span>
            </li>
        </ol>
      </section>

      <section data-name="Night log" class="px-3 pt-5 lg:col-span-4 lg:border-l lg:border-line lg:px-6">
        <div class="flex items-baseline justify-between">
          <h2 class="font-display text-lg font-semibold">Night log</h2>
          <span class="font-mono text-micro uppercase tracking-[0.14em] text-muted">newest first</span>
        </div>
        <ol class="mt-3"><li class="grid grid-cols-[4.25rem_1fr] gap-2 border-t border-line py-2"><span class="font-mono text-label tabular-nums text-brand">23:40:31</span><span class="text-sm leading-snug text-ink">Frame 6 · Hα · 300 s started · guide RMS 0.41″</span></li><li class="grid grid-cols-[4.25rem_1fr] gap-2 border-t border-line py-2"><span class="font-mono text-label tabular-nums text-muted">23:35:12</span><span class="text-sm leading-snug text-ink">M1 crossed the meridian at 73.3°, no flip needed</span></li><li class="grid grid-cols-[4.25rem_1fr] gap-2 border-t border-line py-2"><span class="font-mono text-label tabular-nums text-muted">23:15:58</span><span class="text-sm leading-snug text-ink">Autofocus on HD 36614: 14,212 steps, HFR 2.31 px</span></li><li class="grid grid-cols-[4.25rem_1fr] gap-2 border-t border-line py-2"><span class="font-mono text-label tabular-nums text-muted">23:14:40</span><span class="text-sm leading-snug text-ink">Slew M42 → M1, 27.4° in 46 s</span></li><li class="grid grid-cols-[4.25rem_1fr] gap-2 border-t border-line py-2"><span class="font-mono text-label tabular-nums text-muted">23:10:02</span><span class="text-sm leading-snug text-ink">M42 complete: 36 of 36 frames, 3 rejected for trails</span></li><li class="grid grid-cols-[4.25rem_1fr] gap-2 border-t border-line py-2"><span class="font-mono text-label tabular-nums text-muted">22:48:17</span><span class="text-sm leading-snug text-ink">Humidity 47 %, dew heater on the secondary to 40 %</span></li><li class="grid grid-cols-[4.25rem_1fr] gap-2 border-t border-line py-2"><span class="font-mono text-label tabular-nums text-muted">21:16:00</span><span class="text-sm leading-snug text-ink">Moonrise, 74 % illuminated, az 75°</span></li><li class="grid grid-cols-[4.25rem_1fr] gap-2 border-t border-line py-2"><span class="font-mono text-label tabular-nums text-muted">18:52:00</span><span class="text-sm leading-snug text-ink">Astronomical dusk; dome open, shutter at 100 %</span></li></ol>
      </section>
    </div>
  </main>

  <footer data-name="Footer" class="flex flex-wrap justify-between gap-2 border-t border-line px-3 py-3 font-mono text-micro uppercase tracking-[0.12em] text-muted lg:px-6">
    <span>Red light only past 18:52 · screen at 4 %</span><span>Kestrel Ridge Observatory · Hollin Mesa · 38.687° N 112.128° W</span>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
