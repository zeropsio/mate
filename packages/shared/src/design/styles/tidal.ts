import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&family=Syne:wght@700;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.145 0.006 120);
  --color-surface: oklch(0.19 0.008 120);
  --color-ink: oklch(0.965 0.008 100);
  --color-muted: oklch(0.72 0.01 110);
  --color-line: oklch(0.34 0.01 120);
  --color-brand: oklch(0.92 0.21 123);
  --color-brand-ink: oklch(0.15 0.01 120);
  --color-signal: oklch(0.92 0.21 123);
  --color-vinyl: oklch(0.1 0.004 120);
  --color-groove: oklch(0.3 0.006 120);
  --color-sheen: oklch(0.95 0.02 110 / 0.14);
  --font-display: "Syne", "Arial Black", sans-serif;
  --font-body: "Space Grotesk", "Helvetica Neue", sans-serif;
}
@custom-variant light (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.955 0.012 95);
  --color-surface: oklch(0.915 0.016 95);
  --color-ink: oklch(0.16 0.008 120);
  --color-muted: oklch(0.43 0.012 110);
  --color-line: oklch(0.79 0.014 100);
  --color-brand: oklch(0.9 0.21 123);
  --color-brand-ink: oklch(0.16 0.008 120);
  --color-signal: oklch(0.16 0.008 120);
  --color-vinyl: oklch(0.17 0.006 120);
  --color-groove: oklch(0.3 0.006 120);
  --color-sheen: oklch(0.95 0.02 110 / 0.16);
}
`;

const guidance = `Do
- Night is the base: near-black paper, paper-white ink, one acid (brand). The light theme is a printed paper sleeve; write for both by using text-signal / stroke-signal for acid line work and text (acid at night, black on the sleeve) and bg-brand only as a printed fill under text-brand-ink.
- Set the one title enormous in font-display font-extrabold uppercase, leading 0.76 to 0.82, tracking -0.04em, and crop it: let it run off the page edge or under a rule (overflow-hidden on its block). One cropped word per screen; everything else is calm.
- Run one line of rotated type up an edge ([writing-mode:vertical-rl] rotate-180, 11 px, uppercase, tracked 0.3em): catalogue number, date, formats. Big section names may stand vertical too.
- Mark rhythm with repeating bars: a bar strip between sections (tall bar every 64 px, short beat every 16 px), stock and progress meters as rows of small bars, waveforms as vertical strokes. Never a plain progress line.
- Draw records in CSS: rounded-full with repeating-radial-gradient grooves (vinyl, groove), a conic sheen and a brand label; covers are abstract SVG on bg-brand with brand-ink shapes.
- Body in font-body 15 to 17 px; labels 11 to 13 px uppercase tracked 0.14em in muted; times and prices tabular-nums.
- Lists are rows on border-line rules with a big font-display number or date at the left; the live row turns signal.
- Working pages: fields are 1 px line boxes on black with tracked labels; tables are the tracklist, number, title and time; a working page keeps one cropped title at most.
Never
- More than one acid; no second accent, no gradient between colours, no glow.
- Rounded cards, shadows or soft panels: the stage is flat and rules divide it.
- Acid text on the light theme (use signal, which turns black there) or acid behind body copy.
- Syne for body text or below 20 px; it is for titles, numbers and dates.
- Photos, stock gig shots or a centred hero; the type and the drawn record are the picture.
- Even, equal-width sections: keep one wide block against one narrow one.`;

const sample = `<!doctype html>
<title>Vesna Harrow, Tidal Lock (SCR-041)</title>
<meta name="viewport" content="width=1440" />
<body class="overflow-x-hidden bg-paper font-body text-ink antialiased">
  <header data-name="Label bar" class="flex items-center justify-between gap-4 border-b border-line px-5 py-4 text-[12px] font-medium tracking-[0.14em] uppercase lg:px-10">
    <a class="flex items-center gap-3">
      <svg viewBox="0 0 22 16" class="h-4 w-6" aria-hidden="true"><g class="fill-signal"><rect x="0" y="6" width="3" height="10" /><rect x="6" y="2" width="3" height="14" /><rect x="12" y="8" width="3" height="8" /><rect x="18" y="0" width="3" height="16" /></g></svg>
      <span class="font-bold">Slow Current Records</span>
    </a>
    <nav class="hidden items-center gap-8 text-muted md:flex"><a>Releases</a><a>Artists</a><a>On tour</a><a>Mailing list</a></nav>
    <a class="tabular-nums">Bag (0)</a>
  </header>

  <section data-name="Title" class="relative overflow-hidden border-b border-line md:pl-12">
    <div class="absolute inset-y-0 left-0 hidden w-12 items-center justify-center border-r border-line md:flex">
      <span class="rotate-180 text-[11px] font-medium tracking-[0.3em] whitespace-nowrap text-muted uppercase [writing-mode:vertical-rl]">SCR-041 · Out 05.02.2027</span>
    </div>
    <p class="px-5 pt-6 text-[12px] font-medium tracking-[0.14em] text-muted uppercase md:px-10 lg:pt-8">Vesna Harrow — second album — 9 tracks, 48:55</p>
    <h1 class="mt-4 font-display text-[4.6rem] leading-[0.78] font-extrabold tracking-[-0.045em] whitespace-nowrap uppercase md:text-[12rem] lg:text-[19.5rem]">
      <span class="block px-5 md:px-10 lg:-ml-3">Tidal</span>
      <span class="block h-[0.66em] overflow-hidden px-5 pt-[0.04em] text-signal light:bg-brand light:text-brand-ink md:px-10">Lock</span>
    </h1>
    <div class="h-10 border-t border-line bg-no-repeat light:border-ink [background-image:repeating-linear-gradient(90deg,var(--color-ink)_0_3px,transparent_3px_64px),repeating-linear-gradient(90deg,var(--color-muted)_0_2px,transparent_2px_16px)] [background-position:24px_0,24px_100%] [background-size:100%_100%,100%_40%]"></div>
  </section>

  <section data-name="Record" class="grid border-b border-line md:pl-12 lg:grid-cols-12">
    <div class="relative px-5 py-10 md:px-10 lg:col-span-5 lg:py-14">
      <div class="relative w-[72%] lg:w-[76%]">
        <div class="absolute top-[3%] left-[34%] aspect-square w-[94%] rounded-full bg-vinyl [background-image:conic-gradient(from_30deg,transparent_0_8%,var(--color-sheen)_13%,transparent_20%_50%,var(--color-sheen)_63%,transparent_70%),radial-gradient(circle_closest-side,var(--color-paper)_0_1.6%,var(--color-brand)_1.8%_30%,var(--color-vinyl)_30.5%_33%,transparent_33.5%),repeating-radial-gradient(circle_closest-side,var(--color-vinyl)_0_2px,var(--color-groove)_2px_3px)]"></div>
        <svg viewBox="0 0 400 400" class="relative block aspect-square w-full" role="img" aria-label="Sleeve: a black planet striped by tide lines and a half-lit moon on its orbit">
          <rect width="400" height="400" class="fill-brand" />
          <circle cx="150" cy="262" r="238" fill="none" class="stroke-brand-ink" stroke-width="1.5" stroke-dasharray="2 7" />
          <circle cx="150" cy="262" r="172" class="fill-brand-ink" />
          <rect x="12" y="16" width="150" height="58" class="fill-brand" />
          <g class="fill-brand"><rect y="206" width="400" height="2" /><rect y="224" width="400" height="3" /><rect y="244" width="400" height="5" /><rect y="268" width="400" height="7" /><rect y="296" width="400" height="10" /><rect y="328" width="400" height="13" /><rect y="364" width="400" height="17" /></g>
          <circle cx="318" cy="94" r="44" fill="none" class="stroke-brand-ink" stroke-width="3" />
          <path d="M349.1 125.1 A44 44 0 0 1 286.9 62.9 Z" class="fill-brand-ink" />
          <g class="fill-brand-ink font-body" font-size="11" font-weight="700" letter-spacing="2.4"><text x="20" y="34">VESNA HARROW</text><text x="20" y="50">TIDAL LOCK</text><text x="20" y="66" font-weight="400">SCR-041</text></g>
        </svg>
      </div>
      <p class="mt-6 max-w-sm text-[15px] leading-relaxed text-muted">Sleeve by Studio Kettlehole: the moon that always shows the planet one face, and the water it drags behind it.</p>
      <blockquote class="mt-10 border-t border-line pt-6 lg:mt-16">
        <p class="font-display text-2xl leading-[1.1] font-bold lg:text-[2rem]">“Nine slow pieces that pull at you the way the moon pulls at a harbour wall.”</p>
        <footer class="mt-3 text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Low Frequency, January 2027</footer>
      </blockquote>
      <dl class="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-6 text-[15px]">
        <div><dt class="text-[12px] tracking-[0.14em] text-muted uppercase">Out</dt><dd class="mt-1">Fri 5 Feb 2027</dd></div>
        <div><dt class="text-[12px] tracking-[0.14em] text-muted uppercase">Catalogue</dt><dd class="mt-1 tabular-nums">SCR-041</dd></div>
        <div><dt class="text-[12px] tracking-[0.14em] text-muted uppercase">Pressing</dt><dd class="mt-1">500, numbered</dd></div>
        <div><dt class="text-[12px] tracking-[0.14em] text-muted uppercase">Label</dt><dd class="mt-1">Slow Current, Calder Reach</dd></div>
      </dl>
    </div>

    <div class="border-t border-line px-5 py-10 md:px-10 lg:col-span-7 lg:border-t-0 lg:border-l lg:py-14">
      <div data-name="Player" class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div class="flex items-end gap-4">
          <span class="font-display text-6xl leading-[0.8] font-extrabold text-signal lg:text-7xl">04</span>
          <div>
            <p class="text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Now playing · side B</p>
            <p class="font-display text-2xl leading-tight font-bold lg:text-3xl">Roche Limit</p>
          </div>
        </div>
        <p class="text-[15px] tabular-nums"><span class="text-signal">2:14</span> <span class="text-muted">/ 6:41</span></p>
      </div>
      <svg viewBox="0 0 900 100" class="mt-6 block h-16 w-full lg:h-24" preserveAspectRatio="none" role="img" aria-label="Waveform of Roche Limit, a third played">
        <path d="M3 33V67M9 18V82M15 27V73M21 28V72M27 19V81M33 21V79M39 23V77M45 16V84M51 15V85M57 18V82M63 14V86M69 14V86M75 11V89M81 19V81M87 16V84M93 10V90M99 10V90M105 19V81M111 9V91M117 11V89M123 4V96M129 5V95M135 16V84M141 9V91M147 3V97M153 6V94M159 7V93M165 8V92M171 3V97M177 3V97M183 12V88M189 13V87M195 6V94M201 14V86M207 17V83M213 16V84M219 14V86M225 17V83M231 8V92M237 14V86M243 13V87M249 11V89M255 25V75M261 22V78M267 19V81M273 20V80M279 23V77M285 27V73M291 17V83M297 31V69" class="stroke-signal" stroke-width="3" />
        <path d="M303 27V73M309 28V72M315 24V76M321 21V79M327 28V72M333 34V66M339 30V70M345 33V67M351 32V68M357 32V68M363 33V67M369 30V70M375 28V72M381 34V66M387 23V77M393 30V70M399 23V77M405 27V73M411 26V74M417 28V72M423 28V72M429 25V75M435 21V79M441 30V70M447 25V75M453 32V68M459 26V74M465 30V70M471 30V70M477 29V71M483 23V77M489 21V79M495 33V67M501 22V78M507 33V67M513 28V72M519 31V69M525 32V68M531 18V82M537 29V71M543 23V77M549 30V70M555 24V76M561 22V78M567 29V71M573 16V84M579 16V84M585 16V84M591 16V84M597 15V85M603 17V83M609 24V76M615 28V72M621 24V76M627 26V74M633 27V73M639 18V82M645 23V77M651 16V84M657 20V80M663 17V83M669 24V76M675 14V86M681 24V76M687 22V78M693 15V85M699 27V73M705 22V78M711 30V70M717 17V83M723 22V78M729 18V82M735 33V67M741 20V80M747 32V68M753 21V79M759 28V72M765 27V73M771 34V66M777 34V66M783 33V67M789 26V74M795 33V67M801 21V79M807 22V78M813 20V80M819 23V77M825 29V71M831 27V73M837 14V86M843 26V74M849 16V84M855 13V87M861 25V75M867 12V88M873 12V88M879 10V90M885 10V90M891 13V87M897 18V82" class="stroke-line" stroke-width="3" />
        <rect x="299" y="0" width="2" height="100" class="fill-ink" />
      </svg>
      <div class="mt-6 flex items-center gap-3">
        <button class="grid size-12 place-items-center border border-line" aria-label="Previous track"><svg viewBox="0 0 20 20" class="size-4"><rect x="2" y="3" width="3" height="14" class="fill-ink" /><path d="M18 3 L7 10 L18 17 Z" class="fill-ink" /></svg></button>
        <button class="grid size-16 place-items-center rounded-full bg-brand" aria-label="Pause"><svg viewBox="0 0 20 20" class="size-5"><rect x="4" y="3" width="4" height="14" class="fill-brand-ink" /><rect x="12" y="3" width="4" height="14" class="fill-brand-ink" /></svg></button>
        <button class="grid size-12 place-items-center border border-line" aria-label="Next track"><svg viewBox="0 0 20 20" class="size-4"><path d="M2 3 L13 10 L2 17 Z" class="fill-ink" /><rect x="15" y="3" width="3" height="14" class="fill-ink" /></svg></button>
        <span class="ml-auto text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Streaming the full album until release</span>
      </div>

      <ol data-name="Tracklist" class="mt-10 border-t border-ink text-[16px]">
        <li class="grid grid-cols-[2.25rem_1fr_auto] items-baseline gap-3 border-b border-line py-3 md:grid-cols-[3rem_2.5rem_1fr_auto]"><span class="hidden text-[11px] tracking-[0.14em] text-muted md:block">A</span><span class="text-muted tabular-nums">01</span><span>Perigee</span><span class="text-muted tabular-nums">4:12</span></li>
        <li class="grid grid-cols-[2.25rem_1fr_auto] items-baseline gap-3 border-b border-line py-3 md:grid-cols-[3rem_2.5rem_1fr_auto]"><span class="hidden md:block"></span><span class="text-muted tabular-nums">02</span><span>Slack Water <span class="text-[13px] text-muted">with Maren Østby, cello</span></span><span class="text-muted tabular-nums">5:47</span></li>
        <li class="grid grid-cols-[2.25rem_1fr_auto] items-baseline gap-3 border-b border-line py-3 md:grid-cols-[3rem_2.5rem_1fr_auto]"><span class="hidden md:block"></span><span class="text-muted tabular-nums">03</span><span>Libration</span><span class="text-muted tabular-nums">3:58</span></li>
        <li class="grid grid-cols-[2.25rem_1fr_auto] items-center gap-3 border-b border-line py-3 text-signal md:grid-cols-[3rem_2.5rem_1fr_auto]"><span class="hidden text-[11px] tracking-[0.14em] text-muted md:block">B</span><svg viewBox="0 0 14 14" class="size-3.5" aria-label="Playing"><rect x="0" y="5" width="3" height="9" class="fill-signal" /><rect x="5" y="1" width="3" height="13" class="fill-signal" /><rect x="10" y="7" width="3" height="7" class="fill-signal" /></svg><span class="font-bold">Roche Limit</span><span class="tabular-nums">6:41</span></li>
        <li class="grid grid-cols-[2.25rem_1fr_auto] items-baseline gap-3 border-b border-line py-3 md:grid-cols-[3rem_2.5rem_1fr_auto]"><span class="hidden md:block"></span><span class="text-muted tabular-nums">05</span><span>Neap <span class="text-[13px] text-muted">tide gauge, Brisk Harbour</span></span><span class="text-muted tabular-nums">2:36</span></li>
        <li class="grid grid-cols-[2.25rem_1fr_auto] items-baseline gap-3 border-b border-line py-3 md:grid-cols-[3rem_2.5rem_1fr_auto]"><span class="hidden text-[11px] tracking-[0.14em] text-muted md:block">C</span><span class="text-muted tabular-nums">06</span><span>Same Face</span><span class="text-muted tabular-nums">4:55</span></li>
        <li class="grid grid-cols-[2.25rem_1fr_auto] items-baseline gap-3 border-b border-line py-3 md:grid-cols-[3rem_2.5rem_1fr_auto]"><span class="hidden md:block"></span><span class="text-muted tabular-nums">07</span><span>Spring Tide <span class="text-[13px] text-muted">with Maren Østby, cello</span></span><span class="text-muted tabular-nums">7:03</span></li>
        <li class="grid grid-cols-[2.25rem_1fr_auto] items-baseline gap-3 border-b border-line py-3 md:grid-cols-[3rem_2.5rem_1fr_auto]"><span class="hidden text-[11px] tracking-[0.14em] text-muted md:block">D</span><span class="text-muted tabular-nums">08</span><span>Barycentre</span><span class="text-muted tabular-nums">5:19</span></li>
        <li class="grid grid-cols-[2.25rem_1fr_auto] items-baseline gap-3 border-b border-line py-3 md:grid-cols-[3rem_2.5rem_1fr_auto]"><span class="hidden md:block"></span><span class="text-muted tabular-nums">09</span><span>Tidal Lock</span><span class="text-muted tabular-nums">8:24</span></li>
      </ol>
      <p class="mt-3 flex justify-between text-[12px] font-medium tracking-[0.14em] text-muted uppercase"><span>Total</span><span class="tabular-nums">48:55</span></p>
    </div>
  </section>

  <section data-name="Formats" class="grid border-b border-line md:pl-12 lg:grid-cols-12">
    <div class="px-5 pt-10 md:px-10 lg:col-span-4 lg:py-14">
      <h2 class="font-display text-5xl leading-[0.85] font-extrabold tracking-[-0.03em] uppercase lg:text-7xl">Own it</h2>
      <p class="mt-4 max-w-xs text-[15px] leading-relaxed text-muted">Every copy ships before Friday 5 February, so it lands on release day. Orders include the download.</p>
    </div>
    <div class="px-5 py-8 md:px-10 lg:col-span-8 lg:py-14">
      <div class="border-t border-ink">
        <label class="grid grid-cols-[1.5rem_1fr_auto] items-center gap-x-4 gap-y-2 border-b border-line py-5">
          <span class="grid size-5 place-items-center rounded-full border-2 border-signal"><span class="size-2 rounded-full bg-signal"></span></span>
          <span class="font-display text-2xl font-bold">2×LP</span>
          <span class="font-display text-3xl leading-none font-extrabold tabular-nums">€32</span>
          <span class="col-start-2 col-end-4 -mt-1 text-[15px] text-muted">180 g tide-green vinyl, half-speed master, gatefold sleeve with printed inners</span>
          <span class="col-start-2 col-end-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] font-medium tracking-[0.14em] uppercase"><span class="h-3 w-40 bg-no-repeat [background-image:repeating-linear-gradient(90deg,var(--color-signal)_0_2px,transparent_2px_5px),repeating-linear-gradient(90deg,var(--color-line)_0_2px,transparent_2px_5px)] [background-size:42%_100%,100%_100%]"></span><span class="text-signal tabular-nums">212 of 500 left</span></span>
        </label>
        <label class="grid grid-cols-[1.5rem_1fr_auto] items-center gap-x-4 gap-y-2 border-b border-line py-5">
          <span class="size-5 rounded-full border-2 border-line"></span>
          <span class="font-display text-2xl font-bold">Cassette</span>
          <span class="font-display text-3xl leading-none font-extrabold tabular-nums">€14</span>
          <span class="col-start-2 col-end-4 -mt-1 text-[15px] text-muted">C60, clear shell, chartreuse print, one side per half</span>
          <span class="col-start-2 col-end-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] font-medium tracking-[0.14em] text-muted uppercase"><span class="h-3 w-40 bg-no-repeat [background-image:repeating-linear-gradient(90deg,var(--color-muted)_0_2px,transparent_2px_5px),repeating-linear-gradient(90deg,var(--color-line)_0_2px,transparent_2px_5px)] [background-size:25%_100%,100%_100%]"></span><span class="tabular-nums">38 of 150 left</span></span>
        </label>
        <label class="grid grid-cols-[1.5rem_1fr_auto] items-center gap-x-4 gap-y-2 border-b border-line py-5">
          <span class="size-5 rounded-full border-2 border-line"></span>
          <span class="font-display text-2xl font-bold">Digital</span>
          <span class="font-display text-3xl leading-none font-extrabold tabular-nums">€9</span>
          <span class="col-start-2 col-end-4 -mt-1 text-[15px] text-muted">24-bit FLAC or MP3 320, liner notes as a PDF</span>
        </label>
      </div>
      <div class="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        <button class="bg-brand px-8 py-4 text-[14px] font-bold tracking-[0.14em] text-brand-ink uppercase">Add 2×LP to bag — €32</button>
        <span class="text-[13px] text-muted">Shipping from Calder Reach, €6 anywhere in the EU.</span>
      </div>
    </div>
  </section>

  <section data-name="Tour" class="relative border-b border-line md:pl-12">
    <div class="absolute inset-y-0 left-0 hidden w-12 items-center justify-center border-r border-line md:flex">
      <span class="rotate-180 text-[11px] font-medium tracking-[0.3em] whitespace-nowrap text-muted uppercase [writing-mode:vertical-rl]">Live with a cello and two tape machines</span>
    </div>
    <div class="grid px-5 py-10 md:px-10 lg:grid-cols-12 lg:py-14">
      <h2 class="font-display text-5xl leading-[0.85] font-extrabold tracking-[-0.03em] uppercase lg:col-span-4 lg:text-7xl">On tour</h2>
      <ul class="mt-6 border-t border-ink lg:col-span-8 lg:mt-0">
        <li class="grid grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-1 border-b border-line py-4 md:grid-cols-[6rem_1fr_1fr_auto]"><span class="row-span-3 font-display text-4xl leading-none font-extrabold tabular-nums md:row-span-1">19<span class="block text-[11px] font-medium tracking-[0.14em] text-muted font-body">FEB · FRI</span></span><span class="font-display text-xl font-bold uppercase">Vantmoor</span><span class="text-[15px] text-muted">The Pumphouse</span><a class="text-[13px] font-bold tracking-[0.14em] uppercase underline decoration-2 underline-offset-4 md:text-right">Tickets €24</a></li>
        <li class="grid grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-1 border-b border-line py-4 md:grid-cols-[6rem_1fr_1fr_auto]"><span class="row-span-3 font-display text-4xl leading-none font-extrabold tabular-nums md:row-span-1">20<span class="block text-[11px] font-medium tracking-[0.14em] text-muted font-body">FEB · SAT</span></span><span class="font-display text-xl font-bold uppercase">Calder Reach</span><span class="text-[15px] text-muted">Rope Works</span><a class="text-[13px] font-bold tracking-[0.14em] text-signal uppercase underline decoration-2 underline-offset-4 md:text-right">Last 30 · €22</a></li>
        <li class="grid grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-1 border-b border-line py-4 md:grid-cols-[6rem_1fr_1fr_auto]"><span class="row-span-3 font-display text-4xl leading-none font-extrabold text-muted tabular-nums md:row-span-1">23<span class="block text-[11px] font-medium tracking-[0.14em] font-body">FEB · TUE</span></span><span class="font-display text-xl font-bold text-muted uppercase">Oostervel</span><span class="text-[15px] text-muted">Cold Store 3</span><span class="text-[13px] font-medium tracking-[0.14em] text-muted uppercase line-through md:text-right">Sold out</span></li>
        <li class="grid grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-1 border-b border-line py-4 md:grid-cols-[6rem_1fr_1fr_auto]"><span class="row-span-3 font-display text-4xl leading-none font-extrabold tabular-nums md:row-span-1">26<span class="block text-[11px] font-medium tracking-[0.14em] text-muted font-body">FEB · FRI</span></span><span class="font-display text-xl font-bold uppercase">Brisk Harbour</span><span class="text-[15px] text-muted">The Lido Ballroom</span><a class="text-[13px] font-bold tracking-[0.14em] uppercase underline decoration-2 underline-offset-4 md:text-right">Tickets €22</a></li>
        <li class="grid grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-1 border-b border-line py-4 md:grid-cols-[6rem_1fr_1fr_auto]"><span class="row-span-3 font-display text-4xl leading-none font-extrabold tabular-nums md:row-span-1">27<span class="block text-[11px] font-medium tracking-[0.14em] text-muted font-body">FEB · SAT</span></span><span class="font-display text-xl font-bold uppercase">Lune Ferry</span><span class="text-[15px] text-muted">Signal Box, seated</span><a class="text-[13px] font-bold tracking-[0.14em] uppercase underline decoration-2 underline-offset-4 md:text-right">Tickets €18</a></li>
        <li class="grid grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-1 border-b border-line py-4 md:grid-cols-[6rem_1fr_1fr_auto]"><span class="row-span-3 font-display text-4xl leading-none font-extrabold tabular-nums md:row-span-1">02<span class="block text-[11px] font-medium tracking-[0.14em] text-muted font-body">MAR · TUE</span></span><span class="font-display text-xl font-bold uppercase">Ardenvik</span><span class="text-[15px] text-muted">Gasometer Nord</span><a class="text-[13px] font-bold tracking-[0.14em] uppercase underline decoration-2 underline-offset-4 md:text-right">Tickets €26</a></li>
      </ul>
    </div>
  </section>

  <section data-name="Liner credits" class="px-5 py-10 md:pl-22 md:pr-10 lg:py-14">
    <h2 class="text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Liner credits</h2>
    <dl class="mt-6 grid gap-x-10 gap-y-6 text-[15px] leading-relaxed sm:grid-cols-2 lg:grid-cols-4">
      <div><dt class="text-[12px] tracking-[0.14em] text-muted uppercase">Written, played, produced</dt><dd class="mt-1">Vesna Harrow</dd></div>
      <div><dt class="text-[12px] tracking-[0.14em] text-muted uppercase">Recorded</dt><dd class="mt-1">Low Water Studio, Calder Reach, August to October 2026, by Tomas Reyle</dd></div>
      <div><dt class="text-[12px] tracking-[0.14em] text-muted uppercase">Mixed / mastered</dt><dd class="mt-1">Ines Vauquelin / Odile Brask, cut at half speed</dd></div>
      <div><dt class="text-[12px] tracking-[0.14em] text-muted uppercase">Cello on 02 and 07</dt><dd class="mt-1">Maren Østby</dd></div>
    </dl>
  </section>

  <footer data-name="Footer" class="border-t border-line">
    <div class="h-6 bg-no-repeat [background-image:repeating-linear-gradient(90deg,var(--color-signal)_0_3px,transparent_3px_64px),repeating-linear-gradient(90deg,var(--color-line)_0_2px,transparent_2px_16px)] [background-position:24px_0,24px_100%] [background-size:100%_100%,100%_50%]"></div>
    <p class="flex flex-wrap justify-between gap-2 border-t border-line px-5 py-4 text-[11px] font-medium tracking-[0.14em] text-muted uppercase lg:px-10"><span>Slow Current Records · SCR-041 · ℗ © 2027</span><span>Pressed in an edition of 500</span></p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
