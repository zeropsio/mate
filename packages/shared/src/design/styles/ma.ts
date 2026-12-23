import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@400;500;600&family=Zen+Kaku+Gothic+New:wght@400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.965 0.01 85);
  --color-surface: oklch(0.935 0.014 82);
  --color-ink: oklch(0.22 0.008 60);
  --color-muted: oklch(0.5 0.012 65);
  --color-line: oklch(0.8 0.014 78);
  --color-brand: oklch(0.565 0.19 33);
  --color-brand-ink: oklch(0.97 0.01 85);
  --color-mat: oklch(0.915 0.032 102);
  --color-glow: oklch(0.965 0.01 85);
  --font-display: "Shippori Mincho", "Hiragino Mincho ProN", serif;
  --font-body: "Zen Kaku Gothic New", "Hiragino Sans", sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.185 0.012 60);
  --color-surface: oklch(0.225 0.016 62);
  --color-ink: oklch(0.9 0.028 80);
  --color-muted: oklch(0.7 0.026 75);
  --color-line: oklch(0.355 0.02 65);
  --color-brand: oklch(0.66 0.17 38);
  --color-brand-ink: oklch(0.17 0.012 60);
  --color-mat: oklch(0.27 0.03 88);
  --color-glow: oklch(0.29 0.05 70);
}
`;

const guidance = `Do
- Compose with emptiness: at least a third of the first screen is open paper, placed on purpose (an asymmetric 12-column grid, text starting at column 2 or 3 and low on the page, the title at the far right).
- Set the title vertically at the right edge with [writing-mode:vertical-rl] in font-display, 56 to 96 px, tracking 0.2em; a small vertical English line beside it; a short Japanese word only where it is correct and simple (季節, 席, 菓子).
- Use one vermilion: the square hanko drawn in SVG (bg brand, characters in paper) once near the title, and the person's own choice (the selected seat or day). Nothing else is red.
- Lines are 1 px border-line or stroke-ink at 1 to 1.5; plans are drawn with thin strokes on fill-mat and fill-surface, never outlined boxes.
- Body in font-body 15 to 17 px, leading-loose, 30 to 45 characters a line; labels 12 to 13 px tracked 0.2em in muted, a Japanese word first and the English after a middle dot.
- Space between sections is wide (128 px or more on desktop); space inside a group is small, so groups read as islands.
- Number with kanji numerals (一 二 三) for seats and steps, set in font-display.
- Working pages: fields are bottom-ruled, the label small above; tables keep lots of air, one hairline per row; a working page keeps the vertical title and the third of open paper.
Never
- Cards, fills behind text, shadows, rounded panels or gradients (the dark theme's lamp glow on the page is the only one).
- Bold weights: Mincho at 400 to 600 only, gothic at 400 to 500.
- Japanese decoration: no cherry blossoms, waves, torii, brush-stroke circles or fake calligraphy fonts.
- Full-width rows of equal blocks or centred stacks; something is always offset.
- Long Japanese sentences or machine-translated phrases; if unsure of a word, use English.
- Filling empty space because it looks unfinished: if a region is empty, give it one quiet thing (a line, a few marks) or leave it.`;

const sample = `<!doctype html>
<title>Kōsen-an, Yuki-mi gathering</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper font-body text-[16px] leading-loose text-ink antialiased [background-image:radial-gradient(ellipse_at_78%_8%,var(--color-glow),transparent_55%)]">
  <header data-name="Header" class="flex items-baseline justify-between px-6 pt-6 lg:px-20 lg:pt-10">
    <a class="flex items-baseline gap-3"><span lang="ja" class="font-display text-[22px]">香泉庵</span><span class="text-[12px] tracking-[0.2em] text-muted">KŌSEN-AN</span></a>
    <nav class="hidden gap-12 text-[13px] tracking-[0.16em] text-muted md:flex"><a class="text-ink">Gatherings</a><a>The house</a><a>Letters</a></nav>
  </header>

  <section data-name="Title" class="relative grid grid-cols-1 gap-6 px-6 pt-10 lg:grid-cols-12 lg:gap-0 lg:px-20 lg:pt-14">
    <div class="relative self-end lg:col-span-5 lg:col-start-2 lg:pt-[23rem]">
      <p class="text-[12px] tracking-[0.2em] text-muted"><span lang="ja">冬</span> · WINTER GATHERING, 2027</p>
      <h2 class="mt-3 font-display text-[2.75rem] leading-none font-medium lg:text-[4.5rem]">Yuki-mi</h2>
      <p class="mt-6 max-w-[26rem] text-[16px] leading-loose lg:text-[17px]">When snow settles on the moss we slide the paper screens open and serve tea to six guests, kneeling where they can watch it fall. Two hours. Thick tea, then thin.</p>
    </div>
    <div class="flex flex-row-reverse items-start gap-3 justify-self-end max-lg:order-first lg:col-span-2 lg:col-start-11 lg:gap-5">
      <h1 lang="ja" class="font-display text-[3rem] leading-none font-semibold tracking-[0.22em] [writing-mode:vertical-rl] lg:text-[5.75rem]">雪見の茶会</h1>
      <p class="mt-1 text-[11px] leading-none tracking-[0.3em] text-muted [writing-mode:vertical-rl] lg:mt-2 lg:text-[12px]">YUKI-MI · A TEA FOR WATCHING SNOW</p>
      <svg viewBox="0 0 64 64" class="mt-auto size-10 shrink-0 lg:size-14" role="img" aria-label="Seal of Kōsen-an"><path d="M3 4 L61 2.5 L62 60 L2.5 61.5 Z" class="fill-brand" /><g lang="ja" class="fill-paper font-display" font-size="25" font-weight="600" text-anchor="middle"><text x="32" y="29">香</text><text x="32" y="56">泉</text></g></svg>
    </div>
  </section>

  <section data-name="Reserve" class="mt-24 grid gap-16 px-6 lg:mt-40 lg:grid-cols-12 lg:gap-0 lg:px-20">
    <div class="lg:col-span-4 lg:col-start-2">
      <p class="text-[12px] tracking-[0.2em] text-muted"><span lang="ja">日</span> · CHOOSE A DAY</p>
      <ul class="mt-5 border-t border-line">
        <li class="grid grid-cols-[1fr_auto] items-center gap-x-4 border-b border-line py-4 text-muted"><span><span class="block font-display text-[19px] leading-snug">Sat 9 January</span><span class="text-[13px]">10:00 – 12:00</span></span><span class="text-[13px] tracking-[0.12em]">FULL</span></li>
        <li class="grid grid-cols-[1fr_auto] items-center gap-x-4 border-b border-line py-4"><span><span class="block font-display text-[19px] leading-snug">Sun 10 January</span><span class="text-[13px] text-muted">10:00 – 12:00</span></span><span class="flex items-center gap-1"><i class="size-2 bg-ink"></i><i class="size-2 bg-ink"></i><i class="size-2 bg-ink"></i><i class="size-2 bg-ink"></i><i class="size-2 border border-ink"></i><i class="size-2 border border-ink"></i><span class="ml-2 text-[13px] text-muted">2 free</span></span></li>
        <li class="relative grid grid-cols-[1fr_auto] items-center gap-x-4 border-b border-line py-4"><i class="absolute top-1/2 -left-6 h-px w-4 bg-brand lg:-left-8 lg:w-5"></i><span><span class="block font-display text-[19px] leading-snug">Sat 16 January</span><span class="text-[13px] text-muted">14:00 – 16:00 · by lamplight</span></span><span class="flex items-center gap-1"><i class="size-2 bg-ink"></i><i class="size-2 bg-ink"></i><i class="size-2 bg-ink"></i><i class="size-2 bg-brand"></i><i class="size-2 border border-ink"></i><i class="size-2 border border-ink"></i><span class="ml-2 text-[13px] text-muted">3 free</span></span></li>
        <li class="grid grid-cols-[1fr_auto] items-center gap-x-4 border-b border-line py-4"><span><span class="block font-display text-[19px] leading-snug">Sun 17 January</span><span class="text-[13px] text-muted">10:00 – 12:00</span></span><span class="flex items-center gap-1"><i class="size-2 border border-ink"></i><i class="size-2 border border-ink"></i><i class="size-2 border border-ink"></i><i class="size-2 border border-ink"></i><i class="size-2 border border-ink"></i><i class="size-2 border border-ink"></i><span class="ml-2 text-[13px] text-muted">6 free</span></span></li>
        <li class="grid grid-cols-[1fr_auto] items-center gap-x-4 border-b border-line py-4"><span><span class="block font-display text-[19px] leading-snug">Sat 23 January</span><span class="text-[13px] text-muted">14:00 – 16:00</span></span><span class="flex items-center gap-1"><i class="size-2 bg-ink"></i><i class="size-2 bg-ink"></i><i class="size-2 bg-ink"></i><i class="size-2 bg-ink"></i><i class="size-2 bg-ink"></i><i class="size-2 border border-ink"></i><span class="ml-2 text-[13px] text-muted">1 free</span></span></li>
      </ul>
      <p class="mt-5 max-w-[22rem] text-[14px] leading-relaxed text-muted">If no snow has fallen, the garden is lit with paper lanterns and the gathering is kept.</p>
    </div>

    <div class="lg:col-span-5 lg:col-start-7">
      <p class="text-[12px] tracking-[0.2em] text-muted"><span lang="ja">席</span> · SIX SEATS, SIX MATS</p>
      <svg viewBox="-60 -90 480 380" class="mt-5 block h-auto w-full max-w-[34rem]" role="img" aria-label="Plan of the six-mat room: seats one to three taken, seat four chosen, five and six free">
        <rect x="90" y="-60" width="180" height="60" class="fill-surface stroke-ink" stroke-width="1" />
        <g class="fill-mat stroke-ink" stroke-width="1"><rect x="0" y="0" width="90" height="180" /><rect x="90" y="0" width="180" height="90" /><rect x="270" y="0" width="90" height="180" /><rect x="90" y="90" width="180" height="90" /><rect x="0" y="180" width="180" height="90" /><rect x="180" y="180" width="180" height="90" /></g>
        <rect x="228" y="138" width="42" height="42" class="fill-surface stroke-ink" stroke-width="1" /><rect x="238" y="148" width="22" height="22" class="fill-none stroke-ink" stroke-width="0.8" />
        <path d="M0 0 H360 M0 270 H360 M0 0 V270" class="fill-none stroke-ink" stroke-width="2.2" />
        <path d="M360 0 V270" class="fill-none stroke-ink" stroke-width="1" stroke-dasharray="3 5" />
        <path d="M0 196 V244" class="stroke-paper" stroke-width="4" />
        <g class="stroke-ink" stroke-width="1"><circle cx="135" cy="45" r="17" class="fill-ink" /><circle cx="215" cy="45" r="17" class="fill-ink" /><circle cx="45" cy="55" r="17" class="fill-ink" /><circle cx="45" cy="130" r="17" class="fill-brand stroke-brand" /><circle cx="60" cy="225" r="17" class="fill-paper" /><circle cx="135" cy="225" r="17" class="fill-paper" /></g>
        <g lang="ja" class="font-display" font-size="17" text-anchor="middle"><text x="135" y="51" class="fill-paper">一</text><text x="215" y="51" class="fill-paper">二</text><text x="45" y="61" class="fill-paper">三</text><text x="45" y="136" class="fill-brand-ink">四</text><text x="60" y="231" class="fill-ink">五</text><text x="135" y="231" class="fill-ink">六</text></g>
        <path d="M300 214 L314 228 L300 242 L286 228 Z" class="fill-none stroke-ink" stroke-width="1.2" />
        <g lang="ja" class="fill-muted font-display" font-size="15" text-anchor="middle"><text x="180" y="-26">床</text><text x="249" y="126">炉</text><text x="300" y="262">亭主</text></g>
        <g class="fill-muted font-body" font-size="11" letter-spacing="2"><text x="180" y="-70" text-anchor="middle">TOKONOMA</text><text x="-12" y="220" text-anchor="end">DOOR</text></g>
        <text x="392" y="135" lang="ja" class="fill-muted font-display" font-size="15" text-anchor="middle" style="writing-mode: vertical-rl">庭</text>
        <text x="392" y="160" class="fill-muted font-body" font-size="11" letter-spacing="2" text-anchor="middle" transform="rotate(90 392 160)" dx="38">GARDEN</text>
      </svg>
      <div class="mt-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-6 border-t border-line pt-6">
        <div>
          <p class="font-display text-[22px] leading-snug">Seat <span lang="ja">四</span>, by the hearth</p>
          <p class="text-[14px] text-muted">Saturday 16 January, 14:00 · one guest · ¥12,000</p>
        </div>
        <button class="border border-ink px-8 py-3 text-[13px] tracking-[0.2em]">RESERVE THIS SEAT</button>
      </div>
    </div>
  </section>

  <section data-name="Season and arrival" class="mt-28 grid gap-20 px-6 lg:mt-48 lg:grid-cols-12 lg:gap-0 lg:px-20">
    <div class="lg:col-span-4 lg:col-start-3">
      <p class="text-[12px] tracking-[0.2em] text-muted"><span lang="ja">季節</span> · OF THE SEASON</p>
      <dl class="mt-6 grid gap-7">
        <div class="grid grid-cols-[4.5rem_1fr] gap-x-4"><dt><span lang="ja" class="block font-display text-[22px] leading-tight">菓子</span><span class="text-[12px] tracking-[0.12em] text-muted">kashi</span></dt><dd class="leading-relaxed">Hatsuyuki, first snow: threads of white bean over red bean, made that morning on the lower street.</dd></div>
        <div class="grid grid-cols-[4.5rem_1fr] gap-x-4"><dt><span lang="ja" class="block font-display text-[22px] leading-tight">濃茶</span><span class="text-[12px] tracking-[0.12em] text-muted">koicha</span></dt><dd class="leading-relaxed">Thick tea, kneaded rather than whisked, passed in one bowl from guest to guest.</dd></div>
        <div class="grid grid-cols-[4.5rem_1fr] gap-x-4"><dt><span lang="ja" class="block font-display text-[22px] leading-tight">薄茶</span><span class="text-[12px] tracking-[0.12em] text-muted">usucha</span></dt><dd class="leading-relaxed">Thin tea, a bowl each, with a dry sweet pressed in the shape of a snowflake.</dd></div>
      </dl>
    </div>
    <div class="lg:col-span-3 lg:col-start-9 lg:pt-40">
      <p class="text-[12px] tracking-[0.2em] text-muted"><span lang="ja">道</span> · HOW TO ARRIVE</p>
      <ol class="mt-6 grid gap-5 text-[15px] leading-relaxed">
        <li class="grid grid-cols-[1.75rem_1fr]"><span lang="ja" class="font-display text-muted">一</span><span>From the station, take the north exit and follow the canal upstream. Twelve minutes.</span></li>
        <li class="grid grid-cols-[1.75rem_1fr]"><span lang="ja" class="font-display text-muted">二</span><span>The gate is low and has no sign. A stone lantern stands in front of it.</span></li>
        <li class="grid grid-cols-[1.75rem_1fr]"><span lang="ja" class="font-display text-muted">三</span><span>Wait on the bench under the eaves, the <i>machiai</i>. The host comes out when all six are there.</span></li>
        <li class="grid grid-cols-[1.75rem_1fr]"><span lang="ja" class="font-display text-muted">四</span><span>Come fifteen minutes early, in white socks, without perfume or a watch.</span></li>
      </ol>
    </div>
  </section>

  <footer data-name="Footer" class="mt-28 flex flex-wrap items-baseline justify-between gap-4 px-6 pb-10 text-[12px] tracking-[0.16em] text-muted lg:mt-44 lg:px-20 lg:pb-14">
    <span><span lang="ja" class="font-display text-[14px] tracking-normal text-ink">香泉庵</span> · A TIMBER HOUSE OF 1931 · SIX GUESTS AT A TIME</span>
    <span>LETTERS ANSWERED WITHIN THREE DAYS</span>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
