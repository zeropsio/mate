import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,500..800&family=DM+Sans:opsz,wght@9..40,400..700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.935 0.04 84);
  --color-surface: oklch(0.985 0.014 88);
  --color-ink: oklch(0.25 0.05 262);
  --color-muted: oklch(0.44 0.045 262);
  --color-line: oklch(0.79 0.05 80);
  --color-outline: oklch(0.25 0.05 262);
  --color-brand: oklch(0.63 0.205 33);
  --color-brand-ink: oklch(0.2 0.05 262);
  --color-mustard: oklch(0.84 0.155 84);
  --color-teal: oklch(0.68 0.115 192);
  --color-piece-ink: oklch(0.22 0.05 262);
  --color-felt: oklch(0.67 0.105 190);
  --color-glow: oklch(0.96 0.05 86);
  --font-display: "Bricolage Grotesque", "Arial Narrow", sans-serif;
  --font-body: "DM Sans", system-ui, sans-serif;
  --radius-piece: 1.375rem;
  --radius-tile: 0.75rem;
  --shadow-piece: 6px 6px 0 0 var(--color-outline);
  --shadow-piece-sm: 3px 3px 0 0 var(--color-outline);
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.205 0.024 52);
  --color-surface: oklch(0.275 0.03 56);
  --color-ink: oklch(0.94 0.035 85);
  --color-muted: oklch(0.76 0.035 78);
  --color-line: oklch(0.4 0.035 58);
  --color-outline: oklch(0.12 0.015 50);
  --color-brand: oklch(0.69 0.19 36);
  --color-brand-ink: oklch(0.16 0.02 50);
  --color-mustard: oklch(0.81 0.145 80);
  --color-teal: oklch(0.66 0.1 192);
  --color-piece-ink: oklch(0.16 0.02 50);
  --color-felt: oklch(0.31 0.05 190);
  --color-glow: oklch(0.37 0.075 62);
}
`;

const guidance = `Do
- Draw every interactive or important thing as a game piece: border-3 border-outline, rounded-piece (or rounded-tile for chips, rounded-full for tokens) and shadow-piece (shadow-piece-sm on chips). The outline and shadow are always the outline colour, never brand.
- Set display type in Bricolage Grotesque 800, font-stretch-condensed, leading 0.9, tracking-tight: 56 to 132 px for the headline, 36 to 56 px for section heads, 22 to 28 px for card titles. Body in DM Sans 400/500 at 16 to 18 px; labels DM Sans 700, 12 to 13 px, uppercase, tracked 0.08em.
- Fill pieces with the four game colours: bg-brand (tomato) for the one action that matters, bg-mustard and bg-teal for chips and tiles, bg-surface for plain cards. Text on brand, mustard and teal is always text-piece-ink.
- Show a pressed or picked control as pushed into the table: translate-x-[3px] translate-y-[3px] shadow-none, filled mustard.
- Tilt two or three things per screen by 1 to 4 degrees (a sticker, a featured card, one word in the headline on a mustard tile). Everything else stays straight.
- Draw the game's own pictures in inline SVG with fill-* and stroke-outline at stroke-width 3: dice faces with pips (use a die face as the number of a list item), meeple silhouettes, tokens, table plans.
- Put big numbers (dates, prices, counts) in condensed display at 40 px or more; the words around them stay small.
- Let the page warm under a lamp: a radial gradient from var(--color-glow) to var(--color-paper) behind the top of the page; one band per screen on bg-felt.
- Working pages: fields are pieces too, with the outline and the piece shadow; tables are tiles in a row; a page heading stays under 72 px.
Never
- Pastel colours on white, or soft blurred shadows: shadows are hard, offset, never blurred.
- Thin 1 px borders on pieces; 1 px border-line is only for quiet dividers inside a piece.
- Tilt body text, tables or forms, or more than three things on a screen.
- Cartoon faces, bouncing mascots or Comic-style fonts: the fun is in shapes and colour, not in childish drawing.
- Brand tomato for decoration: it is for the main action and one hero object.
- Every card the same size in a row: vary spans so one piece leads.`;

const sample = `<!doctype html>
<title>Meeple &amp; Mug · Tonight</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper text-ink font-body antialiased">
  <div class="bg-[radial-gradient(ellipse_70%_60%_at_28%_0%,var(--color-glow),var(--color-paper))]">
  <header data-name="Header" class="mx-auto flex max-w-[1344px] items-center justify-between gap-4 px-5 py-5 lg:px-12 lg:py-7">
    <a class="flex items-center gap-3">
      <svg viewBox="0 0 100 100" class="size-11 shrink-0 lg:size-14" aria-hidden="true"><path d="M50 7c8.5 0 14.5 6 14.5 14 0 5.5-2.6 9.7-6.6 12.3l27.5 8.7c6.4 2 9.2 6.8 7.4 12.3-1.8 5.6-7.6 7.3-13.8 5.3L68 57l12.8 32.6c1.8 4.7-1.3 8.4-6.4 8.4H59.2L50 80 40.8 98H25.6c-5.1 0-8.2-3.7-6.4-8.4L32 57l-11 2.6c-6.2 2-12 .3-13.8-5.3-1.8-5.5 1-10.3 7.4-12.3l27.5-8.7c-4-2.6-6.6-6.8-6.6-12.3C35.5 13 41.5 7 50 7z" class="fill-brand stroke-outline" stroke-width="4" stroke-linejoin="round"/></svg>
      <span class="font-display text-2xl leading-none font-extrabold tracking-tight font-stretch-condensed lg:text-3xl">Meeple<br class="sm:hidden"/><span class="text-brand"> &amp; </span>Mug</span>
    </a>
    <nav class="hidden items-center gap-8 text-[15px] font-semibold lg:flex">
      <a class="border-b-3 border-brand pb-0.5">This week</a><a>Book a table</a><a>The shelf</a><a>House rules</a><a class="text-muted">Food &amp; mugs</a>
    </nav>
    <a class="shrink-0 rounded-tile border-3 border-outline bg-brand px-4 py-2.5 text-sm font-bold text-piece-ink shadow-piece-sm lg:px-5 lg:text-base">Book tonight</a>
  </header>

  <main>
    <section data-name="Tonight" class="mx-auto grid max-w-[1344px] gap-10 px-5 pt-6 pb-16 lg:grid-cols-12 lg:gap-12 lg:px-12 lg:pt-10 lg:pb-24">
      <div class="lg:col-span-7">
        <p class="text-[13px] font-bold tracking-[0.08em] text-muted uppercase">14 Tanner's Row, Holloway Quay · Tuesday 19 January</p>
        <h1 class="mt-5 font-display text-[3.4rem] leading-[0.88] font-extrabold tracking-tight font-stretch-condensed sm:text-7xl lg:text-[8.25rem]">
          Pull up a chair. We bring the
          <span class="relative mt-2 inline-block -rotate-3 rounded-piece border-3 border-outline bg-mustard px-3 pb-1 text-piece-ink shadow-piece lg:mt-3 lg:px-5 lg:pb-2">games.</span>
        </h1>
        <p class="mt-8 max-w-xl text-lg leading-relaxed text-muted lg:text-xl">340 games on the shelf, a Games Guru on every floor and a pot of tea that lasts all of Turnip Barons. Cover is <b class="font-bold text-ink">£6 a player</b> for three hours of anything.</p>
        <div class="mt-10 grid grid-cols-3 gap-3 sm:max-w-lg lg:mt-14">
          <div class="border-l-3 border-outline pl-3"><p class="font-display text-4xl leading-none font-extrabold font-stretch-condensed lg:text-5xl">340</p><p class="mt-1 text-[13px] font-semibold text-muted">games</p></div>
          <div class="border-l-3 border-outline pl-3"><p class="font-display text-4xl leading-none font-extrabold font-stretch-condensed lg:text-5xl">14</p><p class="mt-1 text-[13px] font-semibold text-muted">tables</p></div>
          <div class="border-l-3 border-outline pl-3"><p class="font-display text-4xl leading-none font-extrabold font-stretch-condensed lg:text-5xl">01:00</p><p class="mt-1 text-[13px] font-semibold text-muted">last orders Fri</p></div>
        </div>
      </div>

      <form data-name="Book tonight" class="relative rounded-piece border-3 border-outline bg-surface p-5 shadow-piece lg:col-span-5 lg:mt-4 lg:p-7">
        <span class="absolute -top-5 right-5 rotate-6 rounded-full border-3 border-outline bg-teal px-3.5 py-1.5 text-xs font-bold tracking-[0.08em] text-piece-ink uppercase shadow-piece-sm">5 tables left</span>
        <h2 class="font-display text-3xl leading-none font-extrabold tracking-tight font-stretch-condensed lg:text-[2.6rem]">A table tonight</h2>
        <p class="mt-2 text-[15px] text-muted">Tue 19 Jan · three hours from your slot</p>

        <p class="mt-6 text-xs font-bold tracking-[0.08em] uppercase">How many of you</p>
        <div class="mt-2.5 grid grid-cols-4 gap-2.5">
          <button type="button" class="rounded-tile border-3 border-outline bg-surface py-2.5 font-display text-xl font-extrabold font-stretch-condensed shadow-piece-sm">2</button>
          <button type="button" class="translate-x-[3px] translate-y-[3px] rounded-tile border-3 border-outline bg-mustard py-2.5 font-display text-xl font-extrabold text-piece-ink font-stretch-condensed">3–4</button>
          <button type="button" class="rounded-tile border-3 border-outline bg-surface py-2.5 font-display text-xl font-extrabold font-stretch-condensed shadow-piece-sm">5–6</button>
          <button type="button" class="rounded-tile border-3 border-outline bg-surface py-2.5 font-display text-xl font-extrabold font-stretch-condensed shadow-piece-sm">7–8</button>
        </div>

        <p class="mt-6 text-xs font-bold tracking-[0.08em] uppercase">Start at</p>
        <div class="mt-2.5 grid grid-cols-4 gap-2 text-[15px] font-semibold tabular-nums sm:grid-cols-5">
          <button type="button" class="rounded-tile border-2 border-outline bg-surface py-2">17:00</button>
          <button type="button" class="rounded-tile border-2 border-dashed border-line py-2 text-muted line-through">17:30</button>
          <button type="button" class="rounded-tile border-2 border-outline bg-surface py-2">18:00</button>
          <button type="button" class="rounded-tile border-2 border-dashed border-line py-2 text-muted line-through">18:30</button>
          <button type="button" class="translate-x-[2px] translate-y-[2px] rounded-tile border-2 border-outline bg-mustard py-2 font-bold text-piece-ink">19:00</button>
          <button type="button" class="rounded-tile border-2 border-outline bg-surface py-2">19:30</button>
          <button type="button" class="rounded-tile border-2 border-dashed border-line py-2 text-muted line-through">20:00</button>
          <button type="button" class="rounded-tile border-2 border-outline bg-surface py-2">20:30</button>
          <button type="button" class="rounded-tile border-2 border-outline bg-surface py-2">21:00</button>
          <button type="button" class="rounded-tile border-2 border-outline bg-surface py-2">21:30</button>
        </div>

        <div class="mt-6 grid items-center gap-4 border-t-2 border-dashed border-line pt-5 sm:grid-cols-[1fr_auto]">
          <svg viewBox="0 0 300 132" class="h-auto w-full" role="img" aria-label="Floor plan: table 7 is held for you">
            <g class="stroke-outline" stroke-width="3">
              <rect x="6" y="8" width="42" height="42" rx="8" class="fill-teal"/>
              <rect x="62" y="8" width="42" height="42" rx="8" class="fill-line"/>
              <circle cx="146" cy="30" r="23" class="fill-teal"/>
              <circle cx="206" cy="30" r="23" class="fill-line"/>
              <rect x="244" y="8" width="50" height="116" rx="10" class="fill-line"/>
              <rect x="6" y="70" width="98" height="54" rx="10" class="fill-teal"/>
              <circle cx="146" cy="98" r="23" class="fill-line"/>
              <circle cx="206" cy="98" r="23" class="fill-brand"/>
            </g>
            <g class="fill-piece-ink font-display" font-weight="800" font-size="17" text-anchor="middle">
              <text x="27" y="35">1</text><text x="83" y="35" class="fill-muted">2</text><text x="146" y="36">3</text><text x="206" y="36" class="fill-muted">4</text><text x="269" y="72" class="fill-muted">8</text><text x="55" y="103">5</text><text x="146" y="104" class="fill-muted">6</text><text x="206" y="104">7</text>
            </g>
          </svg>
          <ul class="flex gap-4 text-[13px] font-semibold sm:flex-col sm:gap-1.5">
            <li class="flex items-center gap-2"><span class="size-3.5 rounded-full border-2 border-outline bg-teal"></span>Free</li>
            <li class="flex items-center gap-2"><span class="size-3.5 rounded-full border-2 border-outline bg-line"></span>Taken</li>
            <li class="flex items-center gap-2"><span class="size-3.5 rounded-full border-2 border-outline bg-brand"></span>Yours</li>
          </ul>
        </div>

        <button type="submit" class="mt-6 flex w-full items-center justify-between gap-3 rounded-tile border-3 border-outline bg-brand px-5 py-4 text-left text-piece-ink shadow-piece">
          <span><span class="block font-display text-2xl leading-none font-extrabold font-stretch-condensed">Hold table 7</span><span class="mt-1 block text-sm font-semibold">4 players · 19:00 to 22:00</span></span>
          <span class="font-display text-3xl font-extrabold tabular-nums font-stretch-condensed">£24</span>
        </button>
        <p class="mt-3 text-center text-[13px] text-muted">Pay at the counter. Free to cancel until 17:00.</p>
      </form>
    </section>
  </div>

    <section data-name="This week" class="mx-auto max-w-[1344px] px-5 pb-20 lg:px-12 lg:pb-28">
      <div class="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-b-3 border-outline pb-4">
        <h2 class="font-display text-5xl leading-[0.9] font-extrabold tracking-tight font-stretch-condensed lg:text-7xl">This week at the tables</h2>
        <p class="font-display text-2xl font-bold text-muted font-stretch-condensed">19 – 24 January</p>
      </div>

      <div class="mt-10 grid gap-7 lg:grid-cols-12 lg:gap-8">
        <article class="rotate-[-1.5deg] rounded-piece border-3 border-outline bg-brand p-6 text-piece-ink shadow-piece lg:col-span-5 lg:row-span-2 lg:p-9">
          <div class="flex items-start justify-between gap-4">
            <p class="text-xs font-bold tracking-[0.08em] uppercase">Tournament · Saturday</p>
            <svg viewBox="0 0 64 52" class="w-16 shrink-0 lg:w-20" aria-hidden="true"><path d="M6 44 2 12l16 12L32 4l14 20 16-12-4 32z" class="fill-mustard stroke-outline" stroke-width="3.5" stroke-linejoin="round"/><path d="M6 44h52v6H6z" class="fill-mustard stroke-outline" stroke-width="3.5" stroke-linejoin="round"/></svg>
          </div>
          <p class="mt-6 font-display text-[7rem] leading-[0.8] font-extrabold tracking-tight font-stretch-condensed lg:text-[9.5rem]">23</p>
          <h3 class="mt-3 font-display text-4xl leading-[0.92] font-extrabold tracking-tight font-stretch-condensed lg:text-6xl">The Tin Crown Open</h3>
          <p class="mt-4 max-w-md text-[17px] leading-relaxed">Four Swiss rounds of Tin Crown, 12:00 until the last king falls. The winner takes the hand-turned crown and £120 of shelf credit.</p>
          <dl class="mt-7 grid grid-cols-3 gap-3 border-t-3 border-outline pt-4">
            <div><dt class="text-xs font-bold tracking-[0.08em] uppercase">Seats</dt><dd class="font-display text-3xl font-extrabold font-stretch-condensed">24</dd></div>
            <div><dt class="text-xs font-bold tracking-[0.08em] uppercase">Left</dt><dd class="font-display text-3xl font-extrabold font-stretch-condensed">9</dd></div>
            <div><dt class="text-xs font-bold tracking-[0.08em] uppercase">Entry</dt><dd class="font-display text-3xl font-extrabold font-stretch-condensed">£10</dd></div>
          </dl>
          <a class="mt-7 inline-block rounded-tile border-3 border-outline bg-surface px-5 py-3 font-bold text-ink shadow-piece-sm">Take a seat</a>
        </article>

        <article class="flex flex-col rounded-piece border-3 border-outline bg-surface p-6 shadow-piece lg:col-span-4">
          <div class="flex gap-5">
            <div class="shrink-0 text-center"><p class="text-xs font-bold tracking-[0.08em] text-muted uppercase">Tue</p><p class="font-display text-6xl leading-[0.85] font-extrabold font-stretch-condensed">19</p></div>
            <div>
              <p class="text-xs font-bold tracking-[0.08em] uppercase underline decoration-brand decoration-2 underline-offset-4">Learn to play · 19:00</p>
              <h3 class="mt-1.5 font-display text-[1.75rem] leading-none font-extrabold font-stretch-condensed">Turnip Barons</h3>
              <p class="mt-2.5 text-[15px] leading-relaxed text-muted">Ottilie teaches in 20 minutes, then plays the first round with you. 2–5 players, free with cover.</p>
            </div>
          </div>
          <div class="mt-auto flex items-center justify-between gap-3 border-t-2 border-dashed border-line pt-4 max-lg:mt-5">
            <span class="flex gap-1.5" aria-hidden="true"><span class="size-4 rounded-full border-2 border-outline bg-brand"></span><span class="size-4 rounded-full border-2 border-outline bg-brand"></span><span class="size-4 rounded-full border-2 border-outline bg-brand"></span><span class="size-4 rounded-full border-2 border-outline bg-brand"></span><span class="size-4 rounded-full border-2 border-outline bg-brand"></span><span class="size-4 rounded-full border-2 border-outline"></span><span class="size-4 rounded-full border-2 border-outline"></span><span class="size-4 rounded-full border-2 border-outline"></span></span>
            <span class="text-sm font-semibold">3 of 8 seats left</span>
          </div>
        </article>

        <article class="flex flex-col rounded-piece border-3 border-outline bg-teal p-6 text-piece-ink shadow-piece lg:col-span-3">
          <div class="flex gap-5">
            <div class="shrink-0 text-center"><p class="text-xs font-bold tracking-[0.08em] uppercase">Thu</p><p class="font-display text-6xl leading-[0.85] font-extrabold font-stretch-condensed">21</p></div>
            <div>
              <p class="text-xs font-bold tracking-[0.08em] uppercase">Learn to play · 19:30</p>
              <h3 class="mt-1.5 font-display text-[1.75rem] leading-none font-extrabold font-stretch-condensed">Seven Lanterns</h3>
              <p class="mt-2.5 text-[15px] leading-relaxed">Co-op, 3–6, about an hour. Teaching by Bram.</p>
            </div>
          </div>
          <div class="mt-auto flex items-center justify-between gap-3 border-t-2 border-dashed border-piece-ink/40 pt-4 max-lg:mt-5">
            <span class="text-sm font-bold">Full · waiting list 4</span>
            <a class="rounded-tile border-3 border-outline bg-surface px-3 py-1 text-sm font-bold text-ink shadow-piece-sm">Wait</a>
          </div>
        </article>

        <article class="grid gap-6 rounded-piece border-3 border-outline bg-surface p-6 shadow-piece sm:grid-cols-[auto_1fr] sm:items-center lg:col-span-7 lg:p-8">
          <svg viewBox="0 0 120 110" class="w-28 lg:w-32" aria-hidden="true">
            <path d="M44 22c-6-8 6-12 0-20M62 22c-6-8 6-12 0-20M80 22c-6-8 6-12 0-20" class="fill-none stroke-muted" stroke-width="3.5" stroke-linecap="round"/>
            <path d="M22 34h76v34c0 20-15 34-38 34S22 88 22 68z" class="fill-mustard stroke-outline" stroke-width="4" stroke-linejoin="round"/>
            <path d="M98 44h6c8 0 12 5 12 12s-5 13-13 13h-6" class="fill-none stroke-outline" stroke-width="4"/>
            <circle cx="47" cy="62" r="4.5" class="fill-outline"/><circle cx="60" cy="76" r="4.5" class="fill-outline"/><circle cx="73" cy="62" r="4.5" class="fill-outline"/>
          </svg>
          <div>
            <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1"><p class="text-xs font-bold tracking-[0.08em] text-muted uppercase">Sun 24 · 11:00 – 17:00</p></div>
            <h3 class="mt-1.5 font-display text-4xl leading-none font-extrabold font-stretch-condensed lg:text-5xl">Quiet Sunday</h3>
            <p class="mt-3 max-w-lg text-[16px] leading-relaxed text-muted">No music, no teaching, no tournaments. A pot of tea for every table, phones in the jar by the door, and the long games finally get played.</p>
          </div>
        </article>
      </div>
    </section>

    <section data-name="Pick for us" class="border-y-3 border-outline bg-felt">
      <div class="mx-auto grid max-w-[1344px] gap-10 px-5 py-16 lg:grid-cols-12 lg:gap-12 lg:px-12 lg:py-24">
        <div class="lg:col-span-5">
          <h2 class="font-display text-5xl leading-[0.9] font-extrabold tracking-tight font-stretch-condensed lg:text-7xl">340 games. Tell us three things.</h2>
          <p class="mt-4 max-w-md text-lg leading-relaxed">We'll pick from the shelf and bring it to the table with the bits counted.</p>

          <div class="mt-8 rounded-piece border-3 border-outline bg-surface p-5 text-ink shadow-piece lg:p-7">
            <p class="text-xs font-bold tracking-[0.08em] uppercase">Players</p>
            <div class="mt-3 flex flex-wrap items-end gap-1.5">
              <svg viewBox="0 0 100 100" class="size-9 lg:size-10" aria-hidden="true"><path d="M50 7c8.5 0 14.5 6 14.5 14 0 5.5-2.6 9.7-6.6 12.3l27.5 8.7c6.4 2 9.2 6.8 7.4 12.3-1.8 5.6-7.6 7.3-13.8 5.3L68 57l12.8 32.6c1.8 4.7-1.3 8.4-6.4 8.4H59.2L50 80 40.8 98H25.6c-5.1 0-8.2-3.7-6.4-8.4L32 57l-11 2.6c-6.2 2-12 .3-13.8-5.3-1.8-5.5 1-10.3 7.4-12.3l27.5-8.7c-4-2.6-6.6-6.8-6.6-12.3C35.5 13 41.5 7 50 7z" class="fill-brand stroke-outline" stroke-width="6" stroke-linejoin="round"/></svg>
              <svg viewBox="0 0 100 100" class="size-9 lg:size-10" aria-hidden="true"><path d="M50 7c8.5 0 14.5 6 14.5 14 0 5.5-2.6 9.7-6.6 12.3l27.5 8.7c6.4 2 9.2 6.8 7.4 12.3-1.8 5.6-7.6 7.3-13.8 5.3L68 57l12.8 32.6c1.8 4.7-1.3 8.4-6.4 8.4H59.2L50 80 40.8 98H25.6c-5.1 0-8.2-3.7-6.4-8.4L32 57l-11 2.6c-6.2 2-12 .3-13.8-5.3-1.8-5.5 1-10.3 7.4-12.3l27.5-8.7c-4-2.6-6.6-6.8-6.6-12.3C35.5 13 41.5 7 50 7z" class="fill-mustard stroke-outline" stroke-width="6" stroke-linejoin="round"/></svg>
              <svg viewBox="0 0 100 100" class="size-9 lg:size-10" aria-hidden="true"><path d="M50 7c8.5 0 14.5 6 14.5 14 0 5.5-2.6 9.7-6.6 12.3l27.5 8.7c6.4 2 9.2 6.8 7.4 12.3-1.8 5.6-7.6 7.3-13.8 5.3L68 57l12.8 32.6c1.8 4.7-1.3 8.4-6.4 8.4H59.2L50 80 40.8 98H25.6c-5.1 0-8.2-3.7-6.4-8.4L32 57l-11 2.6c-6.2 2-12 .3-13.8-5.3-1.8-5.5 1-10.3 7.4-12.3l27.5-8.7c-4-2.6-6.6-6.8-6.6-12.3C35.5 13 41.5 7 50 7z" class="fill-teal stroke-outline" stroke-width="6" stroke-linejoin="round"/></svg>
              <svg viewBox="0 0 100 100" class="size-9 lg:size-10" aria-hidden="true"><path d="M50 7c8.5 0 14.5 6 14.5 14 0 5.5-2.6 9.7-6.6 12.3l27.5 8.7c6.4 2 9.2 6.8 7.4 12.3-1.8 5.6-7.6 7.3-13.8 5.3L68 57l12.8 32.6c1.8 4.7-1.3 8.4-6.4 8.4H59.2L50 80 40.8 98H25.6c-5.1 0-8.2-3.7-6.4-8.4L32 57l-11 2.6c-6.2 2-12 .3-13.8-5.3-1.8-5.5 1-10.3 7.4-12.3l27.5-8.7c-4-2.6-6.6-6.8-6.6-12.3C35.5 13 41.5 7 50 7z" class="fill-ink stroke-outline" stroke-width="6" stroke-linejoin="round"/></svg>
              <svg viewBox="0 0 100 100" class="size-9 lg:size-10" aria-hidden="true"><path d="M50 7c8.5 0 14.5 6 14.5 14 0 5.5-2.6 9.7-6.6 12.3l27.5 8.7c6.4 2 9.2 6.8 7.4 12.3-1.8 5.6-7.6 7.3-13.8 5.3L68 57l12.8 32.6c1.8 4.7-1.3 8.4-6.4 8.4H59.2L50 80 40.8 98H25.6c-5.1 0-8.2-3.7-6.4-8.4L32 57l-11 2.6c-6.2 2-12 .3-13.8-5.3-1.8-5.5 1-10.3 7.4-12.3l27.5-8.7c-4-2.6-6.6-6.8-6.6-12.3C35.5 13 41.5 7 50 7z" class="fill-none stroke-line" stroke-width="6" stroke-dasharray="10 8" stroke-linejoin="round"/></svg>
              <span class="ml-2 font-display text-4xl leading-none font-extrabold font-stretch-condensed">4</span>
            </div>

            <p class="mt-6 text-xs font-bold tracking-[0.08em] uppercase">Minutes</p>
            <div class="mt-2.5 grid grid-cols-4 overflow-hidden rounded-tile border-3 border-outline text-sm font-bold tabular-nums sm:text-[15px]">
              <button type="button" class="py-2.5">&lt; 30</button>
              <button type="button" class="border-l-3 border-outline bg-mustard py-2.5 text-piece-ink">30–60</button>
              <button type="button" class="border-l-3 border-outline py-2.5">60–90</button>
              <button type="button" class="border-l-3 border-outline py-2.5">90 +</button>
            </div>

            <div class="mt-6 flex items-baseline justify-between"><p class="text-xs font-bold tracking-[0.08em] uppercase">Weight</p><p class="text-sm font-semibold text-muted">a little thinky</p></div>
            <div class="mt-2.5 grid grid-cols-5 gap-1.5">
              <span class="h-4 rounded-full border-3 border-outline bg-mustard"></span><span class="h-4 rounded-full border-3 border-outline bg-mustard"></span><span class="h-4 rounded-full border-3 border-outline bg-mustard"></span><span class="h-4 rounded-full border-3 border-outline"></span><span class="h-4 rounded-full border-3 border-outline"></span>
            </div>
            <div class="mt-1.5 flex justify-between text-[13px] text-muted"><span>Light as a feather</span><span>Brain melter</span></div>

            <button type="button" class="mt-7 w-full rounded-tile border-3 border-outline bg-brand py-3.5 font-display text-2xl font-extrabold text-piece-ink shadow-piece font-stretch-condensed">Pick for us</button>
          </div>
        </div>

        <div class="lg:col-span-7 lg:pt-4">
          <p class="text-xs font-bold tracking-[0.08em] uppercase">Our pick for 4 players · 30–60 min · weight 3</p>
          <article class="mt-4 grid overflow-hidden rounded-piece border-3 border-outline bg-surface text-ink shadow-piece sm:grid-cols-[220px_1fr] lg:rotate-1">
            <div class="flex items-center justify-center border-b-3 border-outline bg-mustard p-6 sm:border-r-3 sm:border-b-0">
              <svg viewBox="0 0 140 150" class="w-32 sm:w-40" aria-hidden="true">
                <path d="M70 52c-8-14-30-28-34-40 14 2 26 12 34 26 4-16 12-30 26-36-4 14-14 30-26 50z" class="fill-teal stroke-outline" stroke-width="3.5" stroke-linejoin="round"/>
                <path d="M70 48c30 0 52 22 52 48 0 28-26 48-52 50-26-2-52-22-52-50 0-26 22-48 52-48z" class="fill-surface stroke-outline" stroke-width="3.5"/>
                                <path d="M18 96c0-26 22-48 52-48s52 22 52 48c-34 8-70 8-104 0z" class="fill-brand stroke-outline" stroke-width="3.5" stroke-linejoin="round"/>
                <path d="M70 146c0 0-2 4-6 4" class="fill-none stroke-outline" stroke-width="3.5" stroke-linecap="round"/>
              </svg>
            </div>
            <div class="p-6 lg:p-8">
              <div class="flex items-start justify-between gap-4">
                <h3 class="font-display text-4xl leading-[0.9] font-extrabold tracking-tight font-stretch-condensed lg:text-[3.25rem]">Turnip Barons</h3>
                <span class="shrink-0 rounded-full border-3 border-outline bg-teal px-3 py-1 text-xs font-bold text-piece-ink uppercase">In · C3</span>
              </div>
              <p class="mt-3 text-[16px] leading-relaxed text-muted">Buy fields, flood the market with turnips, bribe the miller. Mean in the nicest way, and the teach is ten minutes.</p>
              <dl class="mt-5 grid grid-cols-3 gap-3 border-t-2 border-dashed border-line pt-4">
                <div><dt class="text-xs font-bold tracking-[0.08em] text-muted uppercase">Players</dt><dd class="font-display text-3xl font-extrabold font-stretch-condensed">2–5</dd></div>
                <div><dt class="text-xs font-bold tracking-[0.08em] text-muted uppercase">Minutes</dt><dd class="font-display text-3xl font-extrabold font-stretch-condensed">45</dd></div>
                <div><dt class="text-xs font-bold tracking-[0.08em] text-muted uppercase">Weight</dt><dd class="font-display text-3xl font-extrabold font-stretch-condensed">2.6</dd></div>
              </dl>
            </div>
          </article>

          <p class="mt-10 text-xs font-bold tracking-[0.08em] uppercase">Or, if that's out</p>
          <ul class="mt-3 grid gap-4 sm:grid-cols-2">
            <li class="flex items-center gap-4 rounded-piece border-3 border-outline bg-surface p-4 text-ink shadow-piece-sm">
              <span class="grid size-14 shrink-0 place-items-center rounded-tile border-3 border-outline bg-teal"><svg viewBox="0 0 40 40" class="size-8" aria-hidden="true"><path d="M14 8h12M20 4v4M12 12h16l-3 20H15z" class="fill-mustard stroke-outline" stroke-width="3" stroke-linejoin="round"/></svg></span>
              <span class="min-w-0"><span class="block font-display text-2xl leading-none font-extrabold font-stretch-condensed">Seven Lanterns</span><span class="mt-1 block text-sm text-muted">3–6 · 60 min · 2.2 · A7</span></span>
            </li>
            <li class="flex items-center gap-4 rounded-piece border-3 border-outline bg-surface p-4 text-ink shadow-piece-sm">
              <span class="grid size-14 shrink-0 place-items-center rounded-tile border-3 border-outline bg-brand"><svg viewBox="0 0 40 40" class="size-8" aria-hidden="true"><path d="M20 4c4 5 5 8 0 12-5-4-4-7 0-12zM15 18h10v18H15z" class="fill-mustard stroke-outline" stroke-width="3" stroke-linejoin="round"/></svg></span>
              <span class="min-w-0"><span class="block font-display text-2xl leading-none font-extrabold font-stretch-condensed">Moth &amp; Candle</span><span class="mt-1 block text-sm text-muted">2–4 · 40 min · 2.9 · C11</span></span>
            </li>
          </ul>

          <p class="mt-10 text-xs font-bold tracking-[0.08em] uppercase">Or browse the shelf</p>
          <div class="mt-3 flex flex-wrap gap-2.5 text-[15px] font-semibold">
            <a class="rounded-full border-3 border-outline bg-surface px-4 py-1.5 text-ink">Family <span class="text-muted">62</span></a>
            <a class="rounded-full border-3 border-outline bg-surface px-4 py-1.5 text-ink">Party <span class="text-muted">48</span></a>
            <a class="rounded-full border-3 border-outline bg-surface px-4 py-1.5 text-ink">Strategy <span class="text-muted">91</span></a>
            <a class="rounded-full border-3 border-outline bg-surface px-4 py-1.5 text-ink">Two-player <span class="text-muted">54</span></a>
            <a class="rounded-full border-3 border-outline bg-surface px-4 py-1.5 text-ink">Co-op <span class="text-muted">39</span></a>
            <a class="rounded-full border-3 border-outline bg-surface px-4 py-1.5 text-ink">Heavy <span class="text-muted">46</span></a>
          </div>
        </div>
      </div>
    </section>

    <section data-name="House rules" class="mx-auto grid max-w-[1344px] gap-12 px-5 py-20 lg:grid-cols-12 lg:px-12 lg:py-28">
      <div class="lg:col-span-4">
        <h2 class="font-display text-5xl leading-[0.9] font-extrabold tracking-tight font-stretch-condensed lg:text-7xl">House rules</h2>
        <p class="mt-4 max-w-sm text-lg leading-relaxed text-muted">Six of them, one for each face. Roll if you can't decide which to break.</p>
        <div class="mt-10 rounded-piece border-3 border-outline bg-surface p-6 shadow-piece">
          <p class="text-xs font-bold tracking-[0.08em] uppercase">Open</p>
          <dl class="mt-3 divide-y divide-line text-[15px] tabular-nums">
            <div class="flex justify-between gap-4 py-2"><dt>Monday</dt><dd class="text-right text-muted">Closed: sorting bits</dd></div>
            <div class="flex justify-between py-2"><dt>Tue – Thu</dt><dd>16:00 – 23:00</dd></div>
            <div class="flex justify-between py-2"><dt>Friday</dt><dd>16:00 – 01:00</dd></div>
            <div class="flex justify-between py-2"><dt>Saturday</dt><dd>11:00 – 01:00</dd></div>
            <div class="flex justify-between py-2"><dt>Sunday</dt><dd>11:00 – 20:00</dd></div>
          </dl>
        </div>
      </div>

      <ol class="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:col-span-8 lg:pt-3">
        <li class="flex gap-5">
          <svg viewBox="0 0 48 48" class="size-14 shrink-0" aria-label="1"><rect x="3" y="3" width="42" height="42" rx="10" class="fill-surface stroke-outline" stroke-width="3"/><circle cx="24" cy="24" r="4.5" class="fill-brand"/></svg>
          <div><h3 class="font-display text-[1.75rem] leading-none font-extrabold font-stretch-condensed">Cover buys everything</h3><p class="mt-2 text-[16px] leading-relaxed text-muted">£6 a player, any game, three hours. Children under 12 play for £3.</p></div>
        </li>
        <li class="flex gap-5">
          <svg viewBox="0 0 48 48" class="size-14 shrink-0" aria-label="2"><rect x="3" y="3" width="42" height="42" rx="10" class="fill-surface stroke-outline" stroke-width="3"/><circle cx="14" cy="14" r="4.5" class="fill-ink"/><circle cx="34" cy="34" r="4.5" class="fill-ink"/></svg>
          <div><h3 class="font-display text-[1.75rem] leading-none font-extrabold font-stretch-condensed">Wave down a Guru</h3><p class="mt-2 text-[16px] leading-relaxed text-muted">The people in mustard aprons teach any game on the shelf, free, as often as you like.</p></div>
        </li>
        <li class="flex gap-5">
          <svg viewBox="0 0 48 48" class="size-14 shrink-0" aria-label="3"><rect x="3" y="3" width="42" height="42" rx="10" class="fill-surface stroke-outline" stroke-width="3"/><circle cx="14" cy="14" r="4.5" class="fill-ink"/><circle cx="24" cy="24" r="4.5" class="fill-ink"/><circle cx="34" cy="34" r="4.5" class="fill-ink"/></svg>
          <div><h3 class="font-display text-[1.75rem] leading-none font-extrabold font-stretch-condensed">Bits back in the bags</h3><p class="mt-2 text-[16px] leading-relaxed text-muted">We count every box when it comes back. Mostly we find the yellow ones.</p></div>
        </li>
        <li class="flex gap-5">
          <svg viewBox="0 0 48 48" class="size-14 shrink-0" aria-label="4"><rect x="3" y="3" width="42" height="42" rx="10" class="fill-surface stroke-outline" stroke-width="3"/><circle cx="14" cy="14" r="4.5" class="fill-ink"/><circle cx="34" cy="14" r="4.5" class="fill-ink"/><circle cx="14" cy="34" r="4.5" class="fill-ink"/><circle cx="34" cy="34" r="4.5" class="fill-ink"/></svg>
          <div><h3 class="font-display text-[1.75rem] leading-none font-extrabold font-stretch-condensed">Mugs live on the side</h3><p class="mt-2 text-[16px] leading-relaxed text-muted">Every table has a ledge for drinks. Nothing wet goes on a board.</p></div>
        </li>
        <li class="flex gap-5">
          <svg viewBox="0 0 48 48" class="size-14 shrink-0" aria-label="5"><rect x="3" y="3" width="42" height="42" rx="10" class="fill-surface stroke-outline" stroke-width="3"/><circle cx="14" cy="14" r="4.5" class="fill-ink"/><circle cx="34" cy="14" r="4.5" class="fill-ink"/><circle cx="24" cy="24" r="4.5" class="fill-ink"/><circle cx="14" cy="34" r="4.5" class="fill-ink"/><circle cx="34" cy="34" r="4.5" class="fill-ink"/></svg>
          <div><h3 class="font-display text-[1.75rem] leading-none font-extrabold font-stretch-condensed">Sleeves stay on</h3><p class="mt-2 text-[16px] leading-relaxed text-muted">Sleeved cards are sleeved for a reason: 2,800 of them so far.</p></div>
        </li>
        <li class="flex gap-5">
          <svg viewBox="0 0 48 48" class="size-14 shrink-0" aria-label="6"><rect x="3" y="3" width="42" height="42" rx="10" class="fill-surface stroke-outline" stroke-width="3"/><circle cx="14" cy="13" r="4.5" class="fill-ink"/><circle cx="34" cy="13" r="4.5" class="fill-ink"/><circle cx="14" cy="24" r="4.5" class="fill-ink"/><circle cx="34" cy="24" r="4.5" class="fill-ink"/><circle cx="14" cy="35" r="4.5" class="fill-ink"/><circle cx="34" cy="35" r="4.5" class="fill-ink"/></svg>
          <div><h3 class="font-display text-[1.75rem] leading-none font-extrabold font-stretch-condensed">Lost a piece? Tell us</h3><p class="mt-2 text-[16px] leading-relaxed text-muted">Own up and the hot chocolate is on us. Hide it in the sofa and it isn't.</p></div>
        </li>
      </ol>
    </section>
  </main>

  <footer data-name="Footer" class="border-t-3 border-outline">
    <div class="mx-auto flex max-w-[1344px] flex-col gap-3 px-5 py-8 text-[15px] text-muted sm:flex-row sm:justify-between lg:px-12">
      <p><b class="font-display text-xl font-extrabold text-ink font-stretch-condensed">Meeple &amp; Mug</b> · 14 Tanner's Row, Holloway Quay · 0161 404 2290</p>
      <p>Two minutes from Quay Street tram stop. Step-free to every table.</p>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
