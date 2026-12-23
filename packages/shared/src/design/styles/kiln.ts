import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600&family=Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,300..600,0..100,0..1;1,9..144,300..600,0..100,0..1&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.952 0.02 78);
  --color-surface: oklch(0.978 0.012 85);
  --color-ink: oklch(0.255 0.014 50);
  --color-muted: oklch(0.47 0.024 55);
  --color-line: oklch(0.84 0.025 70);
  --color-brand: oklch(0.54 0.135 40);
  --color-brand-ink: oklch(0.975 0.012 85);
  --color-glaze: oklch(0.76 0.062 168);
  --color-glaze-ink: oklch(0.4 0.06 170);
  --color-bisque: oklch(0.82 0.055 58);
  --color-on-glaze: oklch(0.255 0.014 50);
  --font-display: "Fraunces", Georgia, serif;
  --font-display--font-variation-settings: "SOFT" 100, "WONK" 1;
  --font-body: "Figtree", system-ui, sans-serif;
  --radius-pot: 22px 14px 26px 12px / 16px 24px 12px 20px;
  --radius-stamp: 4px 7px 3px 8px;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.205 0.013 48);
  --color-surface: oklch(0.25 0.016 48);
  --color-ink: oklch(0.925 0.02 78);
  --color-muted: oklch(0.73 0.025 65);
  --color-line: oklch(0.37 0.018 50);
  --color-brand: oklch(0.69 0.135 45);
  --color-brand-ink: oklch(0.2 0.013 48);
  --color-glaze: oklch(0.7 0.07 168);
  --color-glaze-ink: oklch(0.82 0.07 168);
  --color-bisque: oklch(0.56 0.06 50);
  --color-on-glaze: oklch(0.2 0.013 48);
}
`;

const guidance = `Do
- Set headings in font-display (Fraunces; the theme already turns SOFT to 100 and WONK on): weight 400, tracking-tight, leading 1.0 to 1.1, 56 to 104 px for the one headline, 36 to 60 px for section heads. Use italic for the human part of a phrase ("slowly", a teacher's name).
- Set body and every control in font-body (Figtree) at 16 to 20 px, leading-relaxed; text-muted for the second line, never lighter.
- Draw the hand-made marks as inline SVG with round caps and an open end: a wobbly circle (fill-none stroke-brand, 2 to 3 px) round the one price that matters, a tapered brush underline (a filled path, fill-brand or fill-glaze) under one word of the headline, a brush tick before each "included" line.
- Draw objects as flat silhouettes: a pot body in fill-brand or fill-bisque, its glaze in fill-glaze clipped to the body with a wavy lower edge and one or two drips. No outlines, no shading. Text on a celadon fill is text-on-glaze.
- Labels are rubber stamps: border-2 border-current with an inner hairline ([outline-style:solid] outline-1 outline-current [outline-offset:-5px]), rounded-stamp, px-3 py-1.5, 11 px uppercase semibold, tracking 0.16em, tilted -rotate-2 or rotate-1, text-brand or text-glaze-ink. One or two per block, on the fact that changes a decision (seats left, Full, Beginners).
- Raised grounds are bg-surface with rounded-pot (the uneven radius); buttons too. Everything else sits on paper divided by border-line hairlines.
- Leave room: 96 px or more between sections on the desktop, 56 px on the phone; a heading hugs what it names.
- Make the important offer bigger than the rest: one wide panel, then smaller ones of unequal width.
- Working pages: fields are bg-surface with rounded-pot and a border-line hairline, the label above in Figtree 14 px semibold; tables sit on paper with hairline rows, figures tabular, the one total circled; a page heading stays at 56 px or less.
Never
- Even radii (rounded-lg, rounded-full on boxes) or drop shadows: the irregular radius is the hand.
- Brand terracotta on more than the main action, the circled price and a few stamps per screen; celadon is the second voice, not a background.
- Perfect geometric icons, stock icon sets or emoji: draw the mark, or use a word.
- Three equal cards in a row; vary width and weight instead.
- Grey: every neutral is warm (oat, charcoal), never a cool or pure grey or pure white.
- Fraunces in bold or above 600, or Figtree for headings.`;

const sample = `<!doctype html>
<title>Low Fire Studio · Wheel classes, winter 2027</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper text-ink font-body antialiased">
  <svg width="0" height="0" class="absolute" aria-hidden="true">
    <defs>
      <clipPath id="jar"><path d="M196 74 C198 66 194 60 190 56 L250 56 C246 60 242 66 244 74 C296 86 320 128 314 178 C308 232 268 262 220 262 C172 262 132 232 126 178 C120 128 144 86 196 74 Z" /></clipPath>
      <clipPath id="bottle"><path d="M62 40 L84 40 C82 52 80 70 82 96 C110 112 122 150 120 200 C118 240 106 262 73 262 C40 262 28 240 26 200 C24 150 36 112 64 96 C66 70 64 52 62 40 Z" /></clipPath>
      <clipPath id="bowl"><path d="M386 192 C390 190 520 190 524 192 C522 232 496 262 455 262 C414 262 388 232 386 192 Z" /></clipPath>
      <clipPath id="cup"><path d="M334 182 C336 180 378 180 380 182 C380 220 376 262 357 262 C338 262 334 220 334 182 Z" /></clipPath>
    </defs>
  </svg>

  <header data-name="Header" class="flex items-center justify-between gap-4 px-5 py-5 lg:px-16 lg:py-8">
    <a class="flex items-center gap-3">
      <svg viewBox="0 0 40 46" class="h-10 w-9 shrink-0" aria-hidden="true">
        <path d="M14 3 L26 3 C25 8 24 10 25 13 C33 16 37 23 36 31 C35 39 29 43 20 43 C11 43 5 39 4 31 C3 23 7 16 15 13 C16 10 15 8 14 3 Z" class="fill-brand" />
        <path d="M14 3 L26 3 C25 8 24 10 25 13 C31 15 35 20 36 26 C34 27 34 33 32 33 C30 33 31 28 28 28 C25 28 25 31 22 30 C19 29 19 37 16 37 C13 37 15 28 11 28 C8 28 7 30 4 28 C5 21 9 16 15 13 C16 10 15 8 14 3 Z" class="fill-glaze" />
      </svg>
      <span class="font-display text-2xl leading-none tracking-tight">Low Fire <i>Studio</i></span>
    </a>
    <nav class="hidden items-center gap-9 text-[15px] font-medium md:flex">
      <a class="text-ink">Classes</a><a class="text-muted">Teachers</a><a class="text-muted">Firings</a><a class="text-muted">Find us</a>
    </nav>
    <a class="shrink-0 rounded-pot bg-brand px-4 py-2.5 text-sm font-semibold text-brand-ink lg:px-6 lg:py-3">Book a seat</a>
  </header>

  <section data-name="Hero" class="grid gap-12 px-5 pt-8 pb-16 lg:grid-cols-12 lg:gap-8 lg:px-16 lg:pt-14 lg:pb-28">
    <div class="lg:col-span-7 lg:pt-6">
      <span class="inline-block -rotate-2 rounded-stamp border-2 border-current outline-1 outline-current [outline-style:solid] [outline-offset:-5px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Winter term · from 12 January</span>
      <h1 class="mt-7 font-display text-[3.25rem] leading-[1.0] tracking-tight text-balance sm:text-7xl lg:text-[6.5rem] lg:leading-[0.97]">Learn to throw on the wheel, <span class="relative inline-block italic">slowly.<svg viewBox="0 0 200 16" preserveAspectRatio="none" class="absolute -bottom-1 left-[-4%] h-3 w-[104%] lg:-bottom-2 lg:h-5" aria-hidden="true"><path d="M3 9 C30 5 80 3 140 4 C170 4 190 5 197 7 C199 9 197 11 193 11 C150 10 100 10 60 12 C35 13 15 14 5 14 C1 14 0 11 3 9 Z" class="fill-brand" /></svg></span></h1>
      <p class="mt-9 max-w-xl text-lg leading-relaxed text-muted lg:text-xl">Six wheels, one kiln and a cold-water sink in what used to be the milking parlour. Classes stay small, the tea is strong, and nobody minds if your first bowl turns out to be a plate.</p>
      <div class="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
        <a class="rounded-pot bg-ink px-6 py-3.5 text-[15px] font-semibold text-paper">See this winter's classes</a>
        <a class="text-[15px] font-medium underline decoration-line decoration-2 underline-offset-[6px]">Next taster: Friday 22 January</a>
      </div>
    </div>
    <figure class="lg:col-span-5 lg:self-end dark:bg-[radial-gradient(closest-side_at_50%_68%,color-mix(in_oklch,var(--color-brand)_22%,transparent),transparent)]">
      <svg viewBox="0 0 540 290" class="h-auto w-full" role="img" aria-label="Four pots on a shelf: a bottle, a moon jar, a cup and a bowl, each with a celadon glaze running down">
        <g clip-path="url(#bottle)">
          <rect x="0" y="0" width="140" height="290" class="fill-bisque" />
          <path d="M0 0 H140 V150 C130 152 124 146 118 150 C112 154 116 186 108 186 C100 186 104 156 96 154 C86 152 84 162 74 158 C66 155 62 176 56 176 C50 176 52 152 44 150 C36 148 30 156 0 152 Z" class="fill-ink" />
        </g>
        <g clip-path="url(#jar)">
          <rect x="110" y="40" width="220" height="240" class="fill-brand" />
          <path d="M110 40 H330 V150 C318 150 314 158 306 154 C298 150 296 176 288 176 C280 176 282 152 272 156 C262 160 258 150 248 158 C240 164 242 204 232 204 C222 204 226 164 214 160 C204 157 200 168 190 162 C180 156 178 182 170 182 C162 182 164 154 152 156 C142 158 134 150 110 154 Z" class="fill-glaze" />
        </g>
        <g clip-path="url(#cup)">
          <rect x="320" y="170" width="80" height="100" class="fill-brand" />
          <path d="M320 170 H400 V222 C392 222 388 226 384 224 C378 220 378 240 372 240 C366 240 368 222 360 222 C352 222 350 228 344 224 C338 220 334 226 320 224 Z" class="fill-glaze" />
        </g>
        <path d="M380 198 C398 196 402 230 380 240" class="fill-none stroke-brand" stroke-width="7" stroke-linecap="round" />
        <g clip-path="url(#bowl)">
          <rect x="380" y="186" width="150" height="80" class="fill-bisque" />
          <path d="M380 186 H530 V214 C520 214 516 218 510 216 C502 213 502 232 494 232 C486 232 490 214 480 214 C470 214 470 220 460 216 C452 213 450 228 444 228 C438 228 440 214 430 214 C420 214 414 220 380 216 Z" class="fill-glaze" />
        </g>
        <path d="M6 268 C120 264 300 266 534 263 L536 276 C380 278 160 279 4 280 Z" class="fill-ink" />
        <path d="M30 280 L34 290 M506 278 L502 290" class="stroke-ink" stroke-width="5" stroke-linecap="round" />
      </svg>
      <figcaption class="mt-4 flex justify-between gap-4 text-sm text-muted"><span>Students' work, autumn term</span><span class="text-right">Celadon and tenmoku, fired to 1260 °C</span></figcaption>
    </figure>
  </section>

  <section data-name="Classes" class="border-t border-line px-5 py-14 lg:px-16 lg:py-28">
    <div class="grid gap-4 lg:grid-cols-12 lg:items-end">
      <h2 class="font-display text-4xl leading-[1.05] tracking-tight text-balance lg:col-span-7 lg:text-6xl">Wheel classes this winter</h2>
      <p class="max-w-md text-[17px] leading-relaxed text-muted lg:col-span-5">Every price includes the clay, our house glazes and two firings. Bring an apron, short nails and clothes you can get muddy.</p>
    </div>

    <article data-name="Six-week course" class="mt-10 grid gap-10 rounded-pot bg-surface p-5 sm:p-8 lg:mt-14 lg:grid-cols-12 lg:gap-0 lg:p-14">
      <div class="lg:col-span-7 lg:pr-14">
        <div class="flex flex-wrap items-center gap-3">
          <span class="inline-block -rotate-2 rounded-stamp border-2 border-current outline-1 outline-current [outline-style:solid] [outline-offset:-5px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-glaze-ink">Beginners</span>
          <span class="inline-block rotate-1 rounded-stamp border-2 border-current outline-1 outline-current [outline-style:solid] [outline-offset:-5px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">5 seats left</span>
        </div>
        <h3 class="mt-6 font-display text-4xl leading-[1.05] tracking-tight lg:text-[3.5rem]">The six-week wheel course</h3>
        <p class="mt-2 font-display text-xl italic text-muted lg:text-2xl">Tuesdays, 18:30 to 21:00, with Hester</p>
        <p class="mt-6 max-w-xl text-[17px] leading-relaxed">Centre, open, pull, trim. By week four you throw a set of four mugs; in week six you glaze your best pieces, and we fire them while you wait by the post.</p>
        <ol class="mt-10 grid grid-cols-2 gap-x-4 border-t border-line lg:grid-cols-3">
          <li class="border-b border-line py-4 lg:pr-5"><span class="block text-sm font-semibold tabular-nums text-brand">Tue 12 Jan</span><span class="mt-1 block leading-snug">Centring, and why the clay fights back</span></li>
          <li class="border-b border-line py-4 lg:pr-5"><span class="block text-sm font-semibold tabular-nums text-brand">Tue 19 Jan</span><span class="mt-1 block leading-snug">Opening up a first cylinder</span></li>
          <li class="border-b border-line py-4 lg:pr-5"><span class="block text-sm font-semibold tabular-nums text-brand">Tue 26 Jan</span><span class="mt-1 block leading-snug">Pulling walls taller and thinner</span></li>
          <li class="border-b border-line py-4 lg:pr-5"><span class="block text-sm font-semibold tabular-nums text-brand">Tue 2 Feb</span><span class="mt-1 block leading-snug">Four mugs and their handles</span></li>
          <li class="border-b border-line py-4 lg:pr-5"><span class="block text-sm font-semibold tabular-nums text-brand">Tue 9 Feb</span><span class="mt-1 block leading-snug">Trimming a foot ring</span></li>
          <li class="border-b border-line py-4 lg:pr-5"><span class="block text-sm font-semibold tabular-nums text-brand">Tue 16 Feb</span><span class="mt-1 block leading-snug">Glazing day, then the kiln</span></li>
        </ol>
      </div>
      <div class="lg:col-span-5 lg:border-l lg:border-line lg:pl-14">
        <div class="flex items-end gap-5">
          <span class="relative inline-block px-5 py-3">
            <svg viewBox="0 0 160 90" preserveAspectRatio="none" class="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true"><path d="M26 18 C50 4 120 2 146 22 C164 38 154 70 112 82 C70 92 14 82 6 56 C0 38 18 20 54 12 C70 9 84 9 96 10" class="fill-none stroke-brand" stroke-width="2.5" stroke-linecap="round" /></svg>
            <span class="relative font-display text-6xl leading-none tracking-tight tabular-nums lg:text-7xl">£245</span>
          </span>
          <span class="pb-3 text-[15px] leading-snug text-muted">for six evenings,<br />about £41 each</span>
        </div>

        <div class="mt-9">
          <p class="text-sm font-semibold">Seats on Tuesdays</p>
          <div class="mt-3 flex flex-wrap gap-1.5 sm:gap-2" aria-label="3 of 8 seats taken">
            <span class="size-6 sm:size-7 rounded-[48%_52%_46%_54%] bg-muted/70"></span><span class="size-6 sm:size-7 rounded-[52%_46%_54%_48%] bg-muted/70"></span><span class="size-6 sm:size-7 rounded-[46%_54%_50%_50%] bg-muted/70"></span>
            <span class="size-6 sm:size-7 rounded-[50%_46%_54%_48%] border-2 border-brand"></span><span class="size-6 sm:size-7 rounded-[54%_48%_46%_52%] border-2 border-brand"></span><span class="size-6 sm:size-7 rounded-[48%_52%_50%_46%] border-2 border-brand"></span><span class="size-6 sm:size-7 rounded-[46%_50%_52%_54%] border-2 border-brand"></span><span class="size-6 sm:size-7 rounded-[52%_54%_48%_46%] border-2 border-brand"></span>
          </div>
          <p class="mt-2 text-sm text-muted">3 taken, 5 free, never more than 8 at the wheels</p>
        </div>

        <ul class="mt-9 space-y-3.5 text-[16px] leading-snug">
          <li class="flex gap-3"><svg viewBox="0 0 24 20" class="mt-0.5 h-4 w-5 shrink-0" aria-hidden="true"><path d="M2 11 C5 12 7 14 9 17 C12 10 17 5 22 2" class="fill-none stroke-glaze-ink" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg><span>12.5 kg of buff stoneware, and more if you need it</span></li>
          <li class="flex gap-3"><svg viewBox="0 0 24 20" class="mt-0.5 h-4 w-5 shrink-0" aria-hidden="true"><path d="M2 11 C5 12 7 14 9 17 C12 10 17 5 22 2" class="fill-none stroke-glaze-ink" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg><span>Three house glazes: celadon, oat white, tenmoku</span></li>
          <li class="flex gap-3"><svg viewBox="0 0 24 20" class="mt-0.5 h-4 w-5 shrink-0" aria-hidden="true"><path d="M2 11 C5 12 7 14 9 17 C12 10 17 5 22 2" class="fill-none stroke-glaze-ink" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg><span>Two firings: bisque at 1000 °C, glaze at 1260 °C</span></li>
          <li class="flex gap-3"><svg viewBox="0 0 24 20" class="mt-0.5 h-4 w-5 shrink-0" aria-hidden="true"><path d="M2 11 C5 12 7 14 9 17 C12 10 17 5 22 2" class="fill-none stroke-glaze-ink" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg><span>Aprons, tools, towels and a pot of tea</span></li>
        </ul>

        <a class="mt-10 flex items-center justify-between gap-4 rounded-pot bg-brand px-6 py-4 text-[16px] font-semibold text-brand-ink">Book a seat <span class="font-normal tabular-nums">£245</span></a>
        <p class="mt-3 text-sm text-muted">Or pay in two: £122.50 now, £122.50 on 2 February.</p>
      </div>
    </article>

    <div class="mt-6 grid gap-6 lg:grid-cols-12">
      <article data-name="Taster evening" class="rounded-pot border border-line p-6 sm:p-8 lg:col-span-7 lg:p-12">
        <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h3 class="font-display text-3xl leading-tight tracking-tight lg:text-4xl">One-evening taster</h3>
          <p class="font-display text-3xl tabular-nums">£48</p>
        </div>
        <p class="mt-3 max-w-lg text-[16px] leading-relaxed text-muted">Two and a half hours on the wheel with Juno. You keep your two best pots; she glazes them celadon and they are ready to collect three weeks later.</p>
        <ul class="mt-7 divide-y divide-line border-y border-line">
          <li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
            <span><span class="block font-medium">Friday 8 January</span><span class="text-sm text-muted">18:30 to 21:00</span></span>
            <span class="inline-block rotate-2 rounded-stamp border-2 border-current outline-1 outline-current [outline-style:solid] [outline-offset:-5px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Full</span>
          </li>
          <li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
            <span><span class="block font-medium">Friday 22 January</span><span class="text-sm text-muted">18:30 to 21:00 · 3 of 8 seats left</span></span>
            <a class="rounded-pot border-2 border-ink px-4 py-2 text-sm font-semibold">Book</a>
          </li>
          <li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
            <span><span class="block font-medium">Friday 5 February</span><span class="text-sm text-muted">18:30 to 21:00 · 8 of 8 seats left</span></span>
            <a class="rounded-pot border-2 border-ink px-4 py-2 text-sm font-semibold">Book</a>
          </li>
        </ul>
        <p class="mt-5 text-sm text-muted">Includes 2.5 kg of clay, one glaze and both firings.</p>
      </article>

      <article data-name="Open studio" class="rounded-pot bg-glaze/25 p-6 sm:p-8 lg:col-span-5 lg:p-12">
        <span class="inline-block -rotate-1 rounded-stamp border-2 border-current outline-1 outline-current [outline-style:solid] [outline-offset:-5px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-glaze-ink">If you can centre</span>
        <h3 class="mt-5 font-display text-3xl leading-tight tracking-tight lg:text-4xl">Open studio</h3>
        <dl class="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-[16px]">
          <dt class="text-muted">When</dt><dd>Wed 10:00 to 14:00<br />Sat and Sun 10:00 to 16:00</dd>
          <dt class="text-muted">Price</dt><dd><span class="font-display text-2xl tabular-nums">£14</span> a session, or <span class="font-display text-2xl tabular-nums">£65</span> a month</dd>
          <dt class="text-muted">Clay</dt><dd>Your own, or ours at £18 a 12.5 kg bag</dd>
          <dt class="text-muted">Firing</dt><dd>Glazes and both firings, up to one kiln shelf a month</dd>
        </dl>
        <a class="mt-8 inline-block rounded-pot border-2 border-ink px-5 py-2.5 text-sm font-semibold">Ask for a trial session</a>
      </article>
    </div>
  </section>

  <section data-name="Teachers" class="grid gap-10 border-t border-line px-5 py-14 lg:grid-cols-12 lg:gap-8 lg:px-16 lg:py-28">
    <div class="lg:col-span-4">
      <h2 class="font-display text-4xl leading-[1.05] tracking-tight text-balance lg:text-6xl">Who teaches</h2>
      <p class="mt-4 max-w-sm text-[17px] leading-relaxed text-muted">Four potters who sell their own work and still make a mess every week.</p>
    </div>
    <ul class="divide-y divide-line border-y border-line lg:col-span-8">
      <li class="grid grid-cols-[48px_1fr] gap-x-5 gap-y-1 py-5 sm:grid-cols-[56px_220px_1fr] sm:items-baseline lg:py-7">
        <svg viewBox="0 0 48 48" class="row-span-2 h-12 w-12 sm:row-span-1 sm:self-center" aria-hidden="true"><path d="M17 6 L31 6 C30 10 30 12 31 14 C40 18 44 26 42 34 C40 42 33 45 24 45 C15 45 8 42 6 34 C4 26 8 18 17 14 C18 12 18 10 17 6 Z" class="fill-brand" /><path d="M17 6 L31 6 C30 10 30 12 31 14 C38 17 42 22 43 28 C40 28 40 34 37 34 C34 34 36 28 31 28 C27 28 27 38 24 38 C21 38 22 28 17 29 C13 30 10 30 5 28 C7 21 11 17 17 14 C18 12 18 10 17 6 Z" class="fill-glaze" /></svg>
        <p class="font-display text-2xl italic">Hester Quayle</p>
        <p class="col-start-2 text-[16px] leading-relaxed text-muted sm:col-start-3">Teaches the Tuesday course. Throws big and fast, and will tell you to slow down anyway.</p>
      </li>
      <li class="grid grid-cols-[48px_1fr] gap-x-5 gap-y-1 py-5 sm:grid-cols-[56px_220px_1fr] sm:items-baseline lg:py-7">
        <svg viewBox="0 0 48 48" class="row-span-2 h-12 w-12 sm:row-span-1 sm:self-center" aria-hidden="true"><path d="M4 22 C6 20 42 20 44 22 C43 36 35 44 24 44 C13 44 5 36 4 22 Z" class="fill-bisque" /><path d="M4 22 C6 20 42 20 44 22 L44 27 C40 27 39 32 36 32 C33 32 34 27 30 27 C26 27 26 30 22 29 C18 28 18 35 15 35 C12 35 13 28 9 28 C7 28 5 28 4 27 Z" class="fill-ink" /></svg>
        <p class="font-display text-2xl italic">Obi Marchetti</p>
        <p class="col-start-2 text-[16px] leading-relaxed text-muted sm:col-start-3">Runs the kiln. Knows every shelf by its cracks; ask him before you glaze a foot ring.</p>
      </li>
      <li class="grid grid-cols-[48px_1fr] gap-x-5 gap-y-1 py-5 sm:grid-cols-[56px_220px_1fr] sm:items-baseline lg:py-7">
        <svg viewBox="0 0 48 48" class="row-span-2 h-12 w-12 sm:row-span-1 sm:self-center" aria-hidden="true"><path d="M12 14 C14 12 34 12 36 14 C36 30 34 44 24 44 C14 44 12 30 12 14 Z" class="fill-brand" /><path d="M12 14 C14 12 34 12 36 14 L36 22 C33 22 33 28 30 28 C27 28 28 22 24 22 C20 22 20 31 17 31 C14 31 15 22 12 23 Z" class="fill-glaze" /><path d="M36 20 C44 20 44 32 36 34" class="fill-none stroke-brand" stroke-width="3.5" stroke-linecap="round" /></svg>
        <p class="font-display text-2xl italic">Juno Pell</p>
        <p class="col-start-2 text-[16px] leading-relaxed text-muted sm:col-start-3">Runs the taster evenings. Came to one in 2021 as a student and never really left.</p>
      </li>
      <li class="grid grid-cols-[48px_1fr] gap-x-5 gap-y-1 py-5 sm:grid-cols-[56px_220px_1fr] sm:items-baseline lg:py-7">
        <svg viewBox="0 0 48 48" class="row-span-2 h-12 w-12 sm:row-span-1 sm:self-center" aria-hidden="true"><path d="M20 4 L28 4 C27 12 27 16 28 20 C36 24 40 30 40 36 C40 42 33 45 24 45 C15 45 8 42 8 36 C8 30 12 24 20 20 C21 16 21 12 20 4 Z" class="fill-bisque" /><path d="M20 4 L28 4 C27 12 27 16 28 20 C34 23 38 27 39 31 C36 31 36 36 33 36 C30 36 32 30 27 31 C23 32 24 40 21 40 C18 40 20 31 15 31 C12 31 10 32 9 31 C10 27 14 23 20 20 C21 16 21 12 20 4 Z" class="fill-glaze" /></svg>
        <p class="font-display text-2xl italic">Dafydd Orme</p>
        <p class="col-start-2 text-[16px] leading-relaxed text-muted sm:col-start-3">Keeps open studio on Wednesdays. Trims a foot the way other people peel an apple.</p>
      </li>
    </ul>
  </section>

  <section data-name="Kiln calendar" class="bg-surface px-5 py-14 lg:px-16 lg:py-28">
    <div class="grid gap-12 lg:grid-cols-12 lg:gap-8">
      <div class="lg:col-span-4">
        <h2 class="font-display text-4xl leading-[1.05] tracking-tight text-balance lg:text-6xl">When the kiln is lit</h2>
        <p class="mt-4 max-w-sm text-[17px] leading-relaxed text-muted">One electric kiln, two kinds of firing. Put your pots on the right shelf by 20:00 the night before; the kiln opens again two days later.</p>
        <ul class="mt-9 grid grid-cols-2 gap-x-4 gap-y-4 text-[15px] leading-snug lg:grid-cols-1 lg:text-[16px]">
          <li class="flex items-center gap-3"><span class="grid size-8 shrink-0 place-items-center rounded-[48%_52%_46%_54%] bg-brand text-xs font-semibold text-brand-ink">4</span>Bisque firing, to 1000 °C</li>
          <li class="flex items-center gap-3"><span class="grid size-8 shrink-0 place-items-center rounded-[52%_46%_54%_48%] bg-glaze text-xs font-semibold text-on-glaze">14</span>Glaze firing, to 1260 °C</li>
          <li class="flex items-center gap-3"><span class="grid size-8 shrink-0 place-items-center rounded-[50%_54%_46%_50%] border-2 border-dashed border-ink text-xs font-semibold">6</span>Kiln opens: collect your pots</li>
          <li class="flex items-center gap-3"><span class="grid size-8 shrink-0 place-items-center"><span class="size-1.5 rounded-full bg-ink"></span></span>Tuesday course meets</li>
        </ul>
      </div>
      <div class="lg:col-span-7 lg:col-start-6">
        <div class="flex items-baseline justify-between gap-4 border-b border-ink pb-3">
          <p class="font-display text-2xl whitespace-nowrap tracking-tight sm:text-3xl">January <span class="text-muted">2027</span></p>
          <p class="text-sm whitespace-nowrap text-muted"><span class="hidden sm:inline">Dec · </span><span class="font-semibold text-ink">Jan</span> · Feb</p>
        </div>
        <div class="mt-4 grid grid-cols-7 text-center text-xs font-semibold uppercase tracking-[0.12em] text-muted">
          <span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span><span>Su</span>
        </div>
        <ol class="mt-2 grid grid-cols-7 gap-y-1 text-center text-[15px] tabular-nums lg:gap-y-2 lg:text-[17px]">
          <li class="col-start-5 grid h-12 place-items-center lg:h-16">1</li><li class="grid h-12 place-items-center lg:h-16">2</li><li class="grid h-12 place-items-center lg:h-16">3</li>
          <li class="grid h-12 place-items-center lg:h-16"><span class="grid size-9 place-items-center rounded-[48%_52%_46%_54%] bg-brand font-semibold text-brand-ink lg:size-11">4</span></li>
          <li class="grid h-12 place-items-center lg:h-16">5</li>
          <li class="grid h-12 place-items-center lg:h-16"><span class="grid size-9 place-items-center rounded-[50%_54%_46%_50%] border-2 border-dashed border-ink font-semibold lg:size-11">6</span></li>
          <li class="grid h-12 place-items-center lg:h-16">7</li><li class="grid h-12 place-items-center lg:h-16">8</li><li class="grid h-12 place-items-center lg:h-16">9</li><li class="grid h-12 place-items-center lg:h-16">10</li>
          <li class="grid h-12 place-items-center lg:h-16">11</li>
          <li class="relative grid h-12 place-items-center lg:h-16">12<span class="absolute bottom-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-ink lg:bottom-2"></span></li>
          <li class="grid h-12 place-items-center lg:h-16">13</li>
          <li class="grid h-12 place-items-center lg:h-16"><span class="grid size-9 place-items-center rounded-[52%_46%_54%_48%] bg-glaze font-semibold text-on-glaze lg:size-11">14</span></li>
          <li class="grid h-12 place-items-center lg:h-16">15</li>
          <li class="grid h-12 place-items-center lg:h-16"><span class="grid size-9 place-items-center rounded-[50%_54%_46%_50%] border-2 border-dashed border-ink font-semibold lg:size-11">16</span></li>
          <li class="grid h-12 place-items-center lg:h-16">17</li>
          <li class="grid h-12 place-items-center lg:h-16"><span class="grid size-9 place-items-center rounded-[46%_54%_50%_50%] bg-brand font-semibold text-brand-ink lg:size-11">18</span></li>
          <li class="relative grid h-12 place-items-center lg:h-16">19<span class="absolute bottom-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-ink lg:bottom-2"></span></li>
          <li class="grid h-12 place-items-center lg:h-16"><span class="grid size-9 place-items-center rounded-[54%_48%_46%_52%] border-2 border-dashed border-ink font-semibold lg:size-11">20</span></li>
          <li class="grid h-12 place-items-center lg:h-16">21</li><li class="grid h-12 place-items-center lg:h-16">22</li><li class="grid h-12 place-items-center lg:h-16">23</li><li class="grid h-12 place-items-center lg:h-16">24</li>
          <li class="grid h-12 place-items-center lg:h-16">25</li>
          <li class="relative grid h-12 place-items-center lg:h-16">26<span class="absolute bottom-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-ink lg:bottom-2"></span></li>
          <li class="grid h-12 place-items-center lg:h-16">27</li>
          <li class="grid h-12 place-items-center lg:h-16"><span class="grid size-9 place-items-center rounded-[48%_52%_50%_46%] bg-glaze font-semibold text-on-glaze lg:size-11">28</span></li>
          <li class="grid h-12 place-items-center lg:h-16">29</li>
          <li class="grid h-12 place-items-center lg:h-16"><span class="grid size-9 place-items-center rounded-[52%_50%_46%_54%] border-2 border-dashed border-ink font-semibold lg:size-11">30</span></li>
          <li class="grid h-12 place-items-center lg:h-16">31</li>
        </ol>
        <p class="mt-6 border-t border-line pt-4 text-[15px] leading-relaxed text-muted"><span class="font-semibold text-ink">Next: bisque on Monday 4 January.</span> Shelves close Sunday 3 January at 20:00. The kiln cools for two days; opening it early cracks pots.</p>
      </div>
    </div>
  </section>

  <section data-name="Where" class="grid grid-cols-1 gap-10 px-5 py-14 lg:grid-cols-12 lg:gap-8 lg:px-16 lg:py-28">
    <div class="lg:col-span-5">
      <h2 class="font-display text-4xl leading-[1.05] tracking-tight text-balance lg:text-6xl">The old dairy on Hollins Lane</h2>
      <address class="mt-7 text-xl leading-relaxed not-italic">Low Fire Studio<br />The Old Dairy, Hollins Lane<br />Wendham WN4 7QE</address>
      <dl class="mt-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 border-t border-line pt-6 text-[16px] leading-relaxed">
        <dt class="text-muted">Bus</dt><dd>The 41 from Wendham station to Hollins Green, then four minutes up the lane</dd>
        <dt class="text-muted">Parking</dt><dd>Six spaces in the yard. The gate sticks: lift, then push.</dd>
        <dt class="text-muted">Phone</dt><dd class="tabular-nums">01632 960 418</dd>
      </dl>
    </div>
    <figure class="lg:col-span-6 lg:col-start-7">
      <div class="flex flex-row-reverse overflow-x-auto"><svg viewBox="0 0 600 380" class="h-auto w-full min-w-[420px] shrink-0" role="img" aria-label="Map: Hollins Lane runs north from the Hollins Green bus stop, past the brook, to the old dairy">
        <rect x="2" y="2" width="596" height="376" rx="18" class="fill-surface stroke-line" stroke-width="1.5" />
        <path d="M-10 300 C80 280 140 320 220 300 C300 280 360 330 460 312 C520 300 570 318 620 310" class="fill-none stroke-glaze" stroke-width="10" stroke-linecap="round" />
        <path d="M80 380 C96 320 140 270 200 236 C270 196 300 150 330 110 C350 82 380 60 420 40 C450 26 500 18 610 14" class="fill-none stroke-line" stroke-width="22" stroke-linecap="round" />
        <path d="M80 380 C96 320 140 270 200 236 C270 196 300 150 330 110 C350 82 380 60 420 40 C450 26 500 18 610 14" class="fill-none stroke-paper" stroke-width="16" stroke-linecap="round" />
        <path d="M-10 160 C80 170 160 200 230 218" class="fill-none stroke-line" stroke-width="12" stroke-linecap="round" />
        <path d="M-10 160 C80 170 160 200 230 218" class="fill-none stroke-paper" stroke-width="7" stroke-linecap="round" />
        <g class="fill-glaze/60"><circle cx="470" cy="210" r="14" /><circle cx="492" cy="226" r="11" /><circle cx="456" cy="232" r="10" /><circle cx="520" cy="196" r="12" /><circle cx="110" cy="96" r="12" /><circle cx="132" cy="84" r="9" /></g>
        <path d="M372 110 L436 104 L440 150 L376 156 Z" class="fill-brand" />
        <path d="M368 112 L406 82 L440 106" class="fill-none stroke-brand" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" />
        <path d="M352 80 C372 54 440 50 466 72 C490 96 472 172 418 178 C368 184 338 160 340 128 C341 112 348 100 360 92" class="fill-none stroke-brand" stroke-width="2.5" stroke-linecap="round" />
        <rect x="214" y="246" width="18" height="18" rx="4" class="fill-ink" />
        <g class="fill-ink font-body" font-size="15" font-weight="600">
          <text x="484" y="128">The Old Dairy</text>
          <text x="242" y="261">Hollins Green, bus 41</text>
        </g>
        <g class="fill-muted font-body" font-size="13">
          <text x="484" y="148">park in the yard</text>
          <text x="286" y="172" transform="rotate(-42 286 172)">Hollins Lane</text>
          <text x="420" y="340" font-style="italic">Wend Brook</text>
        </g>
      </svg></div>
      <figcaption class="mt-4 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-muted"><span>Not to scale. The lane has no pavement; walk facing the traffic.</span><span>400 m from the bus</span></figcaption>
    </figure>
  </section>

  <footer data-name="Footer" class="flex flex-col gap-3 border-t border-line px-5 py-8 text-sm text-muted sm:flex-row sm:justify-between lg:px-16">
    <span>Low Fire Studio. Despite the name, we fire to 1260 °C.</span>
    <span>Open Tue to Sun · closed 24 to 31 December</span>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
