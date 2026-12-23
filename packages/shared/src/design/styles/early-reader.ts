import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Andika:wght@400;700&family=Fredoka:wght@500;600;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.972 0.02 92);
  --color-surface: oklch(0.995 0.007 95);
  --color-ink: oklch(0.3 0.06 262);
  --color-muted: oklch(0.47 0.05 262);
  --color-line: oklch(0.85 0.035 88);
  --color-brand: oklch(0.5 0.15 255);
  --color-brand-ink: oklch(0.99 0.008 95);
  --color-brand-edge: oklch(0.4 0.13 258);
  --color-sun: oklch(0.88 0.14 90);
  --color-sun-edge: oklch(0.74 0.14 72);
  --color-leaf: oklch(0.79 0.13 145);
  --color-berry: oklch(0.64 0.15 18);
  --color-fox: oklch(0.73 0.16 52);
  --color-sky: oklch(0.91 0.05 228);
  --color-hill: oklch(0.84 0.11 138);
  --color-hill-far: oklch(0.89 0.08 152);
  --color-road: oklch(0.93 0.06 86);
  --color-deep: oklch(0.3 0.06 262);
  --color-chalk: oklch(0.995 0.007 95);
  --font-display: "Fredoka", "Trebuchet MS", sans-serif;
  --font-body: "Andika", "Verdana", sans-serif;
  --radius-wobble: 46px 28px 52px 24px / 28px 50px 22px 44px;
  --radius-wobble-sm: 24px 14px 26px 12px / 14px 25px 12px 22px;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.235 0.065 285);
  --color-surface: oklch(0.295 0.075 284);
  --color-ink: oklch(0.95 0.02 95);
  --color-muted: oklch(0.81 0.045 285);
  --color-line: oklch(0.42 0.075 285);
  --color-brand: oklch(0.74 0.12 250);
  --color-brand-ink: oklch(0.2 0.06 285);
  --color-brand-edge: oklch(0.55 0.12 256);
  --color-sun: oklch(0.9 0.11 94);
  --color-sun-edge: oklch(0.72 0.12 80);
  --color-leaf: oklch(0.72 0.11 152);
  --color-berry: oklch(0.73 0.13 18);
  --color-fox: oklch(0.74 0.15 55);
  --color-sky: oklch(0.31 0.085 280);
  --color-hill: oklch(0.37 0.07 215);
  --color-hill-far: oklch(0.33 0.07 250);
  --color-road: oklch(0.48 0.07 272);
  --color-deep: oklch(0.22 0.06 285);
  --color-chalk: oklch(0.94 0.03 95);
}
`;

const guidance = `Do
- Make every tap target 56 px or taller (min-h-14), and the one main action 72 px (min-h-18) with a 6 px darker lip under it: bg-brand border-b-6 border-brand-edge, or bg-sun border-sun-edge.
- Set reading text in Andika 20 to 24 px (text-xl to text-2xl), leading 1.5, short lines of 40 to 50 characters; headings in Fredoka 600 at 32 to 64 px. Nothing smaller than 16 px a child must read.
- Give cards and big buttons the hand-cut corner: rounded-wobble (rounded-wobble-sm on small things), a 3 px border-line, no shadow. Put at most one tilted sticker (rotate 3 to 8 degrees) on a card.
- Draw pictures as wobbly SVG with slightly uneven curves, 3 to 5 px rounded strokes in stroke-deep or stroke-ink, filled with sun, leaf, berry, fox, sky and hill. Characters may have dot eyes; keep them simple, like a picture book.
- Show progress as places on a drawn path (done stops filled leaf with a tick, the current stop bigger in sun, later stops dashed), never as percentages to a child.
- Put text on sun, leaf, berry and fox in text-deep, which stays dark in both themes.
- Keep a grown-up's area clearly apart: a plain card, Andika at 14 to 16 px, muted, small figures and a bar chart; it is the only place smaller text may live.
- At night (dark) the sun becomes a moon and stars appear: give those SVG parts opacity-0 dark:opacity-100, and the sun's rays dark:opacity-0.
- Working pages (the grown-up's area only): fields are min-h-14 rounded-wobble-sm boxes with a 3 px line and the label above in Andika 16 px; tables sit in a plain card at 14 to 16 px; the child's screens keep one big action and no tables.
Never
- Text under 16 px outside the grown-up's area, or all-caps words for children to read.
- Scores, timers, red crosses or anything that shames a wrong answer.
- Perfect geometric circles and straight-edged boxes for the child's things: wobble them.
- Hard black outlines and offset shadows (that is a board game, not a book), or gradients and glossy highlights.
- Packing a screen: one main action per screen, lots of room around it.
- Brand blue for decoration: it is the Read button and the current choice.`;

const sample = `<!doctype html>
<title>Pip &amp; Paper · Today</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper text-ink font-body antialiased">
  <svg width="0" height="0" class="absolute" aria-hidden="true"><defs>
    <path id="wob" d="M0 -31C17 -30 32 -17 30 1C29 18 16 31 -1 30C-18 29 -31 16 -30 -2C-29 -18 -16 -32 0 -31Z" stroke-width="4" vector-effect="non-scaling-stroke"/>
  </defs></svg>

  <header data-name="Top bar" class="mx-auto flex max-w-[1344px] items-center justify-between gap-3 px-5 py-4 lg:px-12 lg:py-6">
    <a class="flex items-center gap-2.5">
      <svg viewBox="0 0 64 56" class="w-12 shrink-0 lg:w-14" aria-hidden="true">
        <path d="M8 34C6 18 20 6 34 8c14 2 22 14 20 26-2 12-14 18-26 17C16 50 9 44 8 34z" class="fill-sun stroke-deep" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M53 22l9 3-9 4" class="fill-fox stroke-deep" stroke-width="3" stroke-linejoin="round"/>
        <circle cx="42" cy="21" r="3" class="fill-deep"/>
        <path d="M18 32c6 6 16 6 20 0" class="fill-none stroke-deep" stroke-width="3" stroke-linecap="round"/>
      </svg>
      <span class="font-display text-2xl font-semibold lg:text-3xl">Pip <span class="text-berry">&amp;</span> Paper</span>
    </a>
    <nav class="hidden gap-3 md:flex">
      <a class="flex min-h-14 items-center rounded-wobble-sm border-3 border-brand bg-brand/10 px-6 font-display text-xl font-semibold text-brand">My path</a>
      <a class="flex min-h-14 items-center rounded-wobble-sm px-6 font-display text-xl font-semibold">Books</a>
      <a class="flex min-h-14 items-center rounded-wobble-sm px-6 font-display text-xl font-semibold">Stickers</a>
    </nav>
    <a class="flex min-h-14 items-center gap-3 rounded-wobble-sm border-3 border-line bg-surface py-1.5 pr-5 pl-1.5">
      <span class="grid size-11 place-items-center rounded-full bg-berry font-display text-xl font-bold text-deep">M</span>
      <span class="font-display text-xl font-semibold">Mira</span>
    </a>
  </header>

  <main class="mx-auto max-w-[1344px] px-5 pb-16 lg:px-12">
    <section data-name="Today" class="grid gap-8 pt-4 lg:grid-cols-12 lg:gap-10 lg:pt-8">
      <div class="lg:col-span-8">
        <h1 class="font-display text-[2.6rem] leading-[1.05] font-semibold text-balance lg:text-[4rem]">Hi, Mira! <span class="text-brand">Stop 4</span> is waiting.</h1>
        <p class="mt-3 max-w-2xl text-xl leading-normal text-pretty text-muted lg:text-2xl">You walked past three stops this week. One more and you reach the old oak.</p>

        <figure data-name="Reading path" class="mt-7 overflow-hidden rounded-wobble border-3 border-line bg-sky">
          <svg viewBox="0 0 900 470" class="hidden h-auto w-full md:block" role="img" aria-label="Reading path: three stops done, stop 4 today, three to go">
            <g class="fill-sun opacity-0 dark:opacity-100"><circle cx="90" cy="60" r="3"/><circle cx="210" cy="36" r="2.5"/><circle cx="330" cy="80" r="3"/><circle cx="470" cy="40" r="2.5"/><circle cx="600" cy="90" r="3"/><circle cx="680" cy="30" r="2.5"/><circle cx="160" cy="120" r="2"/></g>
            <g class="stroke-sun-edge dark:opacity-0" stroke-width="5" stroke-linecap="round"><path d="M560 18v-10M612 40l8-8M630 88h10M508 40l-8-8M500 88h-10"/></g>
            <circle cx="560" cy="82" r="38" class="fill-sun"/>
            <circle cx="578" cy="70" r="34" class="fill-sky opacity-0 dark:opacity-100"/>
            <path d="M250 70c6-16 30-18 38-4 12-8 32 0 28 14 10 4 8 18-4 18h-58c-14 0-16-20-4-28z" class="fill-chalk opacity-80 dark:opacity-10"/>
            <path d="M0 250C120 200 220 214 330 240C450 268 520 188 650 198C760 206 840 236 900 226V470H0Z" class="fill-hill-far"/>
            <path d="M0 340C150 296 260 330 400 318C560 304 690 350 900 306V470H0Z" class="fill-hill"/>
            <path d="M120 420c20-14 90-16 120-2 12 8-8 20-60 20-48 0-74-8-60-18z" class="fill-sky stroke-deep/30" stroke-width="3"/>
            <g class="stroke-deep" stroke-width="3.5" stroke-linecap="round"><path d="M372 250v34M262 214v30M640 178v34"/></g>
            <g class="fill-leaf stroke-deep" stroke-width="3.5"><path d="M372 254c-18 0-24-14-20-26 2-14 14-20 22-18 12 0 20 10 18 22-2 14-10 22-20 22z"/><path d="M262 220c-14 0-20-10-17-20 2-10 10-16 18-15 10 1 16 9 14 18-1 10-7 17-15 17z"/><path d="M640 184c-22 0-30-16-26-32 4-16 16-24 28-22 14 2 24 12 22 28-2 16-12 26-24 26z"/></g>
            <g transform="translate(-8 10)"><path d="M858 214v-70M858 170l-22-20M858 160l20-18" class="fill-none stroke-deep" stroke-width="7" stroke-linecap="round"/>
            <path transform="translate(858 140) scale(0.82) translate(-858 -140)" d="M858 150c-40 4-62-20-52-44-18-18 0-50 26-44 10-26 50-26 58 0 28-4 40 30 22 46 10 28-20 46-54 42z" class="fill-leaf stroke-deep" stroke-width="4" stroke-linejoin="round"/></g>
            <path d="M30 450C50 420 60 398 84 398C140 398 160 332 212 332C270 332 280 392 336 392C400 392 410 316 470 316C530 316 540 250 592 250C650 250 640 300 690 300C750 300 740 222 790 222" class="fill-none stroke-road" stroke-width="26" stroke-linecap="round"/>
            <path d="M30 450C50 420 60 398 84 398C140 398 160 332 212 332C270 332 280 392 336 392C400 392 410 316 470 316" class="fill-none stroke-sun-edge" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 14"/>
            <g class="stroke-deep">
              <use href="#wob" transform="translate(84 398)" class="fill-leaf"/>
              <use href="#wob" transform="translate(212 332)" class="fill-leaf"/>
              <use href="#wob" transform="translate(336 392)" class="fill-leaf"/>
              <use href="#wob" transform="translate(592 250)" class="fill-surface stroke-ink" stroke-dasharray="7 7"/>
              <use href="#wob" transform="translate(690 300)" class="fill-surface stroke-ink" stroke-dasharray="7 7"/>
              <use href="#wob" transform="translate(790 222)" class="fill-surface stroke-ink" stroke-dasharray="7 7"/>
            </g>
            <g class="fill-none stroke-deep" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M72 398l9 9 16-18M200 332l9 9 16-18M324 392l9 9 16-18"/></g>
            <use href="#wob" transform="translate(470 316) scale(1.7)" class="fill-sun-edge/40 stroke-none"/>
            <use href="#wob" transform="translate(470 312) scale(1.45)" class="fill-sun stroke-deep"/>
            <text x="470" y="327" text-anchor="middle" class="fill-deep font-display" font-size="34" font-weight="700">4</text>
            <g class="fill-muted font-display" font-size="24" font-weight="600" text-anchor="middle"><text x="592" y="259">5</text><text x="690" y="309">6</text><text x="790" y="231">7</text></g>
            <g class="fill-ink stroke-sky font-body" font-size="19" font-weight="700" text-anchor="middle" paint-order="stroke" stroke-width="7" stroke-linejoin="round">
              <text x="84" y="452">Big Red Boat</text><text x="212" y="386">Bees at Home</text><text x="336" y="446">Ten Wet Ducks</text><text x="470" y="384">Today!</text><text x="592" y="304">Owl Post</text><text x="690" y="354">Snow Day</text><text x="790" y="276">The Old Oak</text>
            </g>
          </svg>

          <svg viewBox="0 0 300 640" class="h-auto w-full md:hidden" role="img" aria-label="Reading path: three stops done, stop 4 today, three to go">
            <g class="fill-sun opacity-0 dark:opacity-100"><circle cx="40" cy="30" r="2.5"/><circle cx="150" cy="22" r="2"/><circle cx="200" cy="70" r="2.5"/></g>
            <g class="stroke-sun-edge dark:opacity-0" stroke-width="4" stroke-linecap="round"><path d="M250 6v-6M284 40h8M216 40h-8M276 16l6-6M224 16l-6-6"/></g>
            <circle cx="250" cy="42" r="24" class="fill-sun"/>
            <circle cx="262" cy="34" r="22" class="fill-sky opacity-0 dark:opacity-100"/>
            <path d="M0 150C80 122 180 148 300 116V640H0Z" class="fill-hill-far"/>
            <path d="M0 360C100 330 200 372 300 330V640H0Z" class="fill-hill"/>
            <path d="M262 618v-46" class="stroke-deep" stroke-width="5" stroke-linecap="round"/>
            <path transform="translate(10 4)" d="M252 572c-26 2-40-14-34-30-12-12 0-34 18-30 6-16 32-16 38 0 18-2 26 20 14 30 6 18-12 32-36 30z" class="fill-leaf stroke-deep" stroke-width="3.5" stroke-linejoin="round"/>
            <path d="M20 30C24 56 66 52 66 92C66 132 204 116 204 156C204 196 82 206 82 246C82 286 196 300 196 340C196 380 74 392 74 432C74 472 206 466 206 506C206 546 108 548 108 588" class="fill-none stroke-road" stroke-width="22" stroke-linecap="round"/>
            <path d="M20 30C24 56 66 52 66 92C66 132 204 116 204 156C204 196 82 206 82 246C82 286 196 300 196 340" class="fill-none stroke-sun-edge" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 12"/>
            <g class="stroke-deep">
              <use href="#wob" transform="translate(66 92) scale(0.85)" class="fill-leaf"/>
              <use href="#wob" transform="translate(204 156) scale(0.85)" class="fill-leaf"/>
              <use href="#wob" transform="translate(82 246) scale(0.85)" class="fill-leaf"/>
              <use href="#wob" transform="translate(74 432) scale(0.85)" class="fill-surface stroke-ink" stroke-dasharray="6 6"/>
              <use href="#wob" transform="translate(206 506) scale(0.85)" class="fill-surface stroke-ink" stroke-dasharray="6 6"/>
              <use href="#wob" transform="translate(108 588) scale(0.85)" class="fill-surface stroke-ink" stroke-dasharray="6 6"/>
            </g>
            <g class="fill-none stroke-deep" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="M56 92l7 8 14-16M194 156l7 8 14-16M72 246l7 8 14-16"/></g>
            <use href="#wob" transform="translate(196 340) scale(1.45)" class="fill-sun-edge/40 stroke-none"/>
            <use href="#wob" transform="translate(196 336) scale(1.2)" class="fill-sun stroke-deep"/>
            <text x="196" y="347" text-anchor="middle" class="fill-deep font-display" font-size="30" font-weight="700">4</text>
            <g class="fill-muted font-display" font-size="22" font-weight="600" text-anchor="middle"><text x="74" y="440">5</text><text x="206" y="514">6</text><text x="108" y="596">7</text></g>
            <g class="fill-ink stroke-sky font-body" font-size="18" font-weight="700" paint-order="stroke" stroke-width="7" stroke-linejoin="round">
              <text x="100" y="98">Big Red Boat</text><text x="170" y="162" text-anchor="end">Bees at Home</text><text x="116" y="252">Ten Wet Ducks</text><text x="152" y="346" text-anchor="end">Today!</text><text x="106" y="438">Owl Post</text><text x="172" y="512" text-anchor="end">Snow Day</text><text x="140" y="594">The Old Oak</text>
            </g>
          </svg>
        </figure>
      </div>

      <article data-name="Now reading" class="relative self-start rounded-wobble border-3 border-line bg-surface p-5 lg:col-span-4 lg:mt-4 lg:p-7">
        <span class="absolute -top-4 right-6 rotate-6 rounded-wobble-sm bg-sun px-4 py-1.5 font-display text-lg font-semibold text-deep">Stop 4</span>
        <div class="overflow-hidden rounded-wobble-sm bg-leaf">
          <svg viewBox="0 0 280 230" class="h-auto w-full" role="img" aria-label="The cover: a fox sitting, her shadow wandering off on its own">
            <circle cx="232" cy="46" r="20" class="fill-sun"/>
            <path d="M0 176c50-14 120-18 170-10 50 8 80 4 110-4v68H0z" class="fill-hill"/>
            <path d="M168 196c14-8 48-10 70-4 8 3 6 9-4 11-22 4-48 4-62 0-8-2-10-4-4-7z" class="fill-none stroke-deep" stroke-width="3" stroke-dasharray="6 6"/>
            <path d="M94 190c-10-36-2-70 26-80 28 10 36 44 26 80z" class="fill-fox stroke-deep" stroke-width="3.5" stroke-linejoin="round"/>
            <path d="M144 186c36 2 52-28 44-58-10 20-22 34-44 36z" class="fill-fox stroke-deep" stroke-width="3.5" stroke-linejoin="round"/>
            <path d="M188 128c6 10 6 22 0 30-6-8-8-20 0-30z" class="fill-chalk stroke-deep" stroke-width="3" stroke-linejoin="round"/>
            <path d="M92 84l6-38 16 24h12l16-24 6 38c-2 20-14 32-28 34-14-2-26-14-28-34z" class="fill-fox stroke-deep" stroke-width="3.5" stroke-linejoin="round"/>
            <path d="M108 100c6 8 18 8 24 0-2 12-22 12-24 0z" class="fill-chalk"/>
            <circle cx="110" cy="88" r="3.5" class="fill-deep"/><circle cx="130" cy="88" r="3.5" class="fill-deep"/><circle cx="120" cy="104" r="4" class="fill-deep"/>
            <path d="M190 182l8-10M214 180l4-12M230 182l-2-10" class="fill-none stroke-deep" stroke-width="2.5" stroke-linecap="round" opacity=".5"/>
          </svg>
        </div>
        <h2 class="mt-5 font-display text-[2rem] leading-[1.08] font-semibold text-balance">The Fox Who Lost Her Shadow</h2>
        <div class="mt-3 flex flex-wrap gap-2.5 text-lg">
          <span class="rounded-wobble-sm bg-paper px-3.5 py-1.5">12 pages</span>
          <span class="rounded-wobble-sm bg-paper px-3.5 py-1.5">About 4 minutes</span>
        </div>
        <p class="mt-4 text-xl leading-normal text-muted">Fern wakes up and her shadow is gone. Can you help her find it before the sun goes down?</p>
        <a class="mt-6 flex min-h-18 items-center justify-center gap-3 rounded-wobble border-b-6 border-brand-edge bg-brand font-display text-[1.75rem] font-semibold text-brand-ink">
          <svg viewBox="0 0 32 32" class="size-8" aria-hidden="true"><path d="M4 7c5-2 9-1 12 2v18c-3-3-7-4-12-2zM28 7c-5-2-9-1-12 2v18c3-3 7-4 12-2z" class="fill-none stroke-brand-ink" stroke-width="3" stroke-linejoin="round"/></svg>
          Read it!
        </a>
        <a class="mt-3 flex min-h-14 items-center justify-center gap-2.5 rounded-wobble-sm border-3 border-line font-display text-xl font-semibold">
          <svg viewBox="0 0 28 28" class="size-7" aria-hidden="true"><path d="M5 11h5l7-6v18l-7-6H5z" class="fill-sun stroke-ink" stroke-width="2.5" stroke-linejoin="round"/><path d="M21 10c2 2 2 6 0 8" class="fill-none stroke-ink" stroke-width="2.5" stroke-linecap="round"/></svg>
          Listen first
        </a>
      </article>
    </section>

    <section data-name="Stickers" class="mt-14 grid gap-8 lg:mt-20 lg:grid-cols-12 lg:gap-10">
      <div class="lg:col-span-7">
        <h2 class="font-display text-4xl font-semibold lg:text-5xl">Your stickers this week</h2>
        <p class="mt-2 text-xl text-muted">Five on the sheet. Two more spots to fill.</p>
        <ul class="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 rounded-wobble border-3 border-dashed border-line p-5 sm:grid-cols-4 lg:p-7">
          <li class="text-center">
            <svg viewBox="0 0 100 100" class="mx-auto w-24 -rotate-6" aria-hidden="true"><use href="#wob" transform="translate(50 50) scale(1.45)" class="fill-surface stroke-line"/><path d="M50 22l8 18 19 2-14 13 4 19-17-10-17 10 4-19-14-13 19-2z" class="fill-sun stroke-deep" stroke-width="3.5" stroke-linejoin="round"/></svg>
            <p class="mt-2 text-lg font-bold">Star reader</p><p class="text-base text-muted">Monday</p>
          </li>
          <li class="text-center">
            <svg viewBox="0 0 100 100" class="mx-auto w-24 rotate-3" aria-hidden="true"><use href="#wob" transform="translate(50 50) scale(1.45)" class="fill-surface stroke-line"/><path d="M22 70c0-6 6-8 14-8h36c6 0 8 6 4 8z" class="fill-leaf stroke-deep" stroke-width="3.5" stroke-linejoin="round"/><path d="M38 64c-6-14 2-28 16-28 12 0 18 10 16 18-2 8-10 10-14 6-4-4-2-10 2-10" class="fill-berry stroke-deep" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M72 64l4-16M76 48l-4-6" class="fill-none stroke-deep" stroke-width="3" stroke-linecap="round"/></svg>
            <p class="mt-2 text-lg font-bold">Slow and steady</p><p class="text-base text-muted">Tuesday</p>
          </li>
          <li class="text-center">
            <svg viewBox="0 0 100 100" class="mx-auto w-24 rotate-[8deg]" aria-hidden="true"><use href="#wob" transform="translate(50 50) scale(1.45)" class="fill-surface stroke-line"/><path d="M56 24c-16 2-28 14-28 28s12 26 28 26c6 0 10-2 14-4-16-2-26-12-26-24s10-22 22-26c-2 0-6 0-10 0z" class="fill-sun stroke-deep" stroke-width="3.5" stroke-linejoin="round"/><circle cx="68" cy="38" r="2.5" class="fill-deep"/></svg>
            <p class="mt-2 text-lg font-bold">Bedtime book</p><p class="text-base text-muted">Tuesday</p>
          </li>
          <li class="text-center">
            <svg viewBox="0 0 100 100" class="mx-auto w-24 -rotate-3" aria-hidden="true"><use href="#wob" transform="translate(50 50) scale(1.45)" class="fill-surface stroke-line"/><path d="M50 36c-14-8-28 2-26 18 2 16 12 26 26 22 14 4 24-6 26-22 2-16-12-26-26-18z" class="fill-berry stroke-deep" stroke-width="3.5" stroke-linejoin="round"/><path d="M50 36c0-6 2-10 6-12M54 30c6-8 16-6 18-2-6 4-12 4-18 2z" class="fill-leaf stroke-deep" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>
            <p class="mt-2 text-lg font-bold">Ten new words</p><p class="text-base text-muted">Wednesday</p>
          </li>
          <li class="text-center">
            <svg viewBox="0 0 100 100" class="mx-auto w-24 rotate-6" aria-hidden="true"><use href="#wob" transform="translate(50 50) scale(1.45)" class="fill-surface stroke-line"/><path d="M24 52c10-14 28-18 42-8l10-8v28l-10-8c-14 10-32 6-42-4z" class="fill-brand stroke-deep" stroke-width="3.5" stroke-linejoin="round"/><circle cx="36" cy="50" r="2.5" class="fill-deep"/></svg>
            <p class="mt-2 text-lg font-bold">Big splash</p><p class="text-base text-muted">Thursday</p>
          </li>
          <li class="grid place-items-center text-center">
            <span class="grid size-24 place-items-center rounded-full border-3 border-dashed border-line font-display text-3xl text-muted">?</span>
            <p class="mt-2 text-lg text-muted">Read today</p>
          </li>
          <li class="grid place-items-center text-center">
            <span class="grid size-24 place-items-center rounded-full border-3 border-dashed border-line font-display text-3xl text-muted">?</span>
            <p class="mt-2 text-lg text-muted">Finish the fox</p>
          </li>
        </ul>
      </div>

      <aside data-name="Grown-ups" class="self-start rounded-[18px] bg-surface p-5 text-[15px] ring-1 ring-line lg:col-span-5 lg:mt-3 lg:p-7">
        <div class="flex items-baseline justify-between gap-4 border-b border-line pb-3">
          <h2 class="font-display text-xl font-semibold">For grown-ups</h2>
          <a class="text-sm text-muted underline underline-offset-2">Settings</a>
        </div>
        <div class="mt-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
          <div><p class="text-sm text-muted">Minutes read, 11 to 17 January</p><p class="mt-1 font-display text-4xl font-semibold tabular-nums">56 <span class="text-lg font-medium text-muted">of 60</span></p></div>
          <p class="text-sm leading-snug text-muted sm:max-w-40 sm:text-right">Today's 4 minutes reaches the goal.</p>
        </div>
        <div class="mt-5 grid h-36 grid-cols-7 items-end gap-2 border-b border-line" aria-label="Minutes each day">
          <div class="flex h-full flex-col justify-end"><span class="text-center text-xs tabular-nums text-muted">12</span><span class="mt-1 h-[40%] rounded-t-md bg-brand"></span></div>
          <div class="flex h-full flex-col justify-end"><span class="text-center text-xs tabular-nums text-muted">15</span><span class="mt-1 h-[50%] rounded-t-md bg-brand"></span></div>
          <div class="flex h-full flex-col justify-end"><span class="text-center text-xs tabular-nums text-muted">9</span><span class="mt-1 h-[30%] rounded-t-md bg-brand"></span></div>
          <div class="flex h-full flex-col justify-end"><span class="text-center text-xs tabular-nums text-muted">20</span><span class="mt-1 h-[67%] rounded-t-md bg-brand"></span></div>
          <div class="flex h-full flex-col justify-end"><span class="text-center text-xs text-brand">now</span><span class="mt-1 h-[13%] rounded-t-md border-2 border-b-0 border-dashed border-brand"></span></div>
          <div class="flex h-full flex-col justify-end"></div>
          <div class="flex h-full flex-col justify-end"></div>
        </div>
        <div class="mt-1.5 grid grid-cols-7 gap-2 text-center text-xs text-muted"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span class="font-bold text-ink">Fri</span><span>Sat</span><span>Sun</span></div>

        <p class="mt-6 text-sm text-muted">Words practised · 6 new, 20 times</p>
        <ul class="mt-2 flex flex-wrap gap-2">
          <li class="rounded-md bg-paper px-2.5 py-1">shadow <span class="text-muted tabular-nums">6</span></li>
          <li class="rounded-md bg-paper px-2.5 py-1">whisper <span class="text-muted tabular-nums">4</span></li>
          <li class="rounded-md bg-paper px-2.5 py-1">burrow <span class="text-muted tabular-nums">3</span></li>
          <li class="rounded-md bg-paper px-2.5 py-1">quietly <span class="text-muted tabular-nums">3</span></li>
          <li class="rounded-md bg-paper px-2.5 py-1">behind <span class="text-muted tabular-nums">2</span></li>
          <li class="rounded-md bg-paper px-2.5 py-1">meadow <span class="text-muted tabular-nums">2</span></li>
        </ul>
        <p class="mt-5 border-t border-line pt-4 text-sm leading-relaxed text-muted">Mira sounds out longer words on her own now. Next week the path adds two books with speech marks.</p>
      </aside>
    </section>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
