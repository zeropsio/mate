import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;1,300;1,400&family=Jost:wght@400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.958 0.013 86);
  --color-surface: oklch(0.932 0.018 84);
  --color-ink: oklch(0.29 0.045 160);
  --color-muted: oklch(0.45 0.03 150);
  --color-line: oklch(0.72 0.075 80);
  --color-brand: oklch(0.66 0.085 78);
  --color-brand-ink: oklch(0.26 0.045 160);
  --color-sky-high: oklch(0.7 0.04 245);
  --color-sky-mid: oklch(0.82 0.04 60);
  --color-sky-low: oklch(0.88 0.07 70);
  --color-sun: oklch(0.95 0.06 85);
  --color-ridge-far: oklch(0.66 0.035 255);
  --color-ridge-mid: oklch(0.5 0.04 220);
  --color-ridge-near: oklch(0.33 0.045 170);
  --color-lake: oklch(0.6 0.04 235);
  --color-lake-deep: oklch(0.42 0.045 225);
  --color-glint: oklch(0.93 0.07 80);
  --font-display: "Cormorant Garamond", Garamond, serif;
  --font-body: "Cormorant Garamond", Garamond, serif;
  --font-label: "Jost", "Futura", sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.205 0.028 165);
  --color-surface: oklch(0.24 0.03 165);
  --color-ink: oklch(0.92 0.02 86);
  --color-muted: oklch(0.75 0.03 110);
  --color-line: oklch(0.58 0.07 80);
  --color-brand: oklch(0.76 0.085 80);
  --color-brand-ink: oklch(0.205 0.028 165);
  --color-sky-high: oklch(0.15 0.03 255);
  --color-sky-mid: oklch(0.22 0.035 245);
  --color-sky-low: oklch(0.32 0.04 235);
  --color-sun: oklch(0.93 0.025 95);
  --color-ridge-far: oklch(0.27 0.035 240);
  --color-ridge-mid: oklch(0.21 0.035 210);
  --color-ridge-near: oklch(0.15 0.03 170);
  --color-lake: oklch(0.24 0.035 235);
  --color-lake-deep: oklch(0.16 0.03 230);
  --color-glint: oklch(0.86 0.08 85);
}
`;

const guidance = `Do
- Margins are the luxury: px-6 on the phone, lg:px-[180px] on the desktop, 160 to 220 px between sections; let one column of text stand alone in a wide field.
- Display in Cormorant Garamond 300 at 64 to 120 px, leading 0.95, with one phrase in italic; body in Cormorant 400 at 21 to 23 px, leading 1.5, never bold.
- Labels in font-label (Jost 500) at 10 to 11 px, uppercase, tracking 0.3em to 0.36em, in text-muted: section numbers, field names, prices' units, navigation.
- Rules are 1 px brass hairlines (border-line), between rows and above sections; never boxes.
- Every number in old-style figures (oldstyle-nums on the body), prices as "from 420 CHF", sizes as "34 m²", times as 19:30.
- One control only per view: an outline, 1 px border-ink, font-label caps, generous padding, no fill until pressed.
- Pictures are painted, not photographed: CSS gradients and clip-path ridgelines in the sky-, ridge-, lake- and glint colours, framed by the margins, with a small caps caption beneath.
- Number sections with roman numerals in font-label (I. The rooms).
- Working pages: fields are bottom-ruled with the 10 px tracked label above; tables are hairline rows in Cormorant; a page heading stays under 72 px and the wide margins stay.
Never
- Filled or coloured buttons, pills, badges, icons, stars or "Book now" urgency.
- Weights above 400, all-caps in the serif, or labels in the serif.
- Brass for text: it is for hairlines and a single glint; text stays ink or muted.
- Cards with shadows, rounded corners, full-bleed photo heroes with text laid over them.
- Tight spacing: if two blocks feel close, double the gap.
- Lining tabular figures, a currency symbol instead of "CHF", or exclamation marks.`;

const sample = `<!doctype html>
<title>Hôtel Vauclair — Twelve rooms above the lake</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper text-ink font-body text-[21px] leading-[1.5] oldstyle-nums antialiased lg:text-[23px]">
  <header data-name="Header" class="flex items-center justify-between px-6 pt-8 font-label text-[10px] font-medium tracking-[0.34em] uppercase lg:px-[180px] lg:pt-14 lg:text-[11px]">
    <span>Hôtel Vauclair</span>
    <nav class="hidden gap-14 text-muted md:flex"><a>Rooms</a><a>Table</a><a>The lake</a><a>Letters</a></nav>
    <span class="text-muted">Fr · <span class="text-ink">En</span></span>
  </header>

  <section data-name="Title" class="px-6 pt-24 lg:grid lg:grid-cols-12 lg:px-[180px] lg:pt-[180px]">
    <p class="font-label text-[10px] font-medium tracking-[0.34em] text-muted uppercase lg:col-span-12 lg:text-[11px]">Lac d’Orbière · Jura · 1 004 m</p>
    <h1 class="mt-8 font-display text-[56px] leading-[0.95] font-light tracking-[-0.01em] lg:col-span-8 lg:text-[124px]">Twelve rooms<br /><i>above the lake.</i></h1>
    <p class="mt-10 max-w-[22rem] text-muted lg:col-span-3 lg:col-start-10 lg:mt-0 lg:self-end">A farmhouse of 1871 at the edge of the spruce, kept by the same family for four generations. Open from December to March, and May to October.</p>
  </section>

  <figure data-name="Landscape" class="mt-16 px-6 lg:mt-[120px] lg:px-[180px]">
    <div class="relative aspect-[4/3] overflow-hidden bg-linear-to-b from-sky-high via-sky-mid via-50% to-sky-low lg:aspect-[16/7]">
      <span class="absolute top-[12%] left-[8%] hidden size-px bg-sun opacity-90 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[26%] left-[17%] hidden size-px bg-sun opacity-60 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[8%] left-[29%] hidden size-px bg-sun opacity-80 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[19%] left-[41%] hidden size-px bg-sun opacity-50 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[6%] left-[52%] hidden size-px bg-sun opacity-70 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[15%] left-[71%] hidden size-px bg-sun opacity-90 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[28%] left-[80%] hidden size-px bg-sun opacity-50 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[9%] left-[88%] hidden size-px bg-sun opacity-70 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[22%] left-[94%] hidden size-px bg-sun opacity-60 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[31%] left-[61%] hidden size-px bg-sun opacity-40 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[35%] left-[23%] hidden size-px bg-sun opacity-50 lg:size-[2px] dark:block"></span>
      <span class="absolute top-[30%] left-[35%] hidden size-px bg-sun opacity-40 lg:size-[2px] dark:block"></span>
      <div class="absolute top-[41%] left-[63%] aspect-square w-[9%] rounded-full bg-sun lg:w-[5%]"></div>
      <div class="absolute inset-0 bg-ridge-far [clip-path:polygon(0.0%_48.8%,2.5%_49.6%,5.0%_49.7%,7.5%_49.3%,10.0%_48.7%,12.5%_48.4%,15.0%_48.5%,17.5%_48.5%,20.0%_48.3%,22.5%_47.9%,25.0%_47.8%,27.5%_48.1%,30.0%_48.6%,32.5%_48.5%,35.0%_47.9%,37.5%_46.8%,40.0%_45.9%,42.5%_45.4%,45.0%_45.0%,47.5%_44.5%,50.0%_43.9%,52.5%_43.5%,55.0%_43.9%,57.5%_44.9%,60.0%_45.9%,62.5%_46.5%,65.0%_46.6%,67.5%_46.8%,70.0%_47.2%,72.5%_47.6%,75.0%_47.8%,77.5%_47.6%,80.0%_47.2%,82.5%_47.3%,85.0%_47.9%,87.5%_48.8%,90.0%_49.4%,92.5%_49.6%,95.0%_49.5%,97.5%_49.5%,100.0%_49.6%,100%_100%,0_100%)]"></div>
      <div class="absolute inset-0 bg-linear-to-b from-ridge-mid via-ridge-mid via-60% to-ridge-near [clip-path:polygon(0.0%_58.8%,2.5%_59.0%,5.0%_58.7%,7.5%_58.0%,10.0%_57.3%,12.5%_56.9%,15.0%_56.5%,17.5%_55.9%,20.0%_55.0%,22.5%_53.9%,25.0%_53.0%,27.5%_52.7%,30.0%_53.0%,32.5%_53.6%,35.0%_54.1%,37.5%_54.3%,40.0%_54.2%,42.5%_54.3%,45.0%_54.6%,47.5%_55.1%,50.0%_55.5%,52.5%_55.4%,55.0%_55.0%,57.5%_54.5%,60.0%_54.5%,62.5%_55.0%,65.0%_55.9%,67.5%_56.8%,70.0%_57.4%,72.5%_57.8%,75.0%_58.1%,77.5%_58.6%,80.0%_59.3%,82.5%_59.8%,85.0%_59.8%,87.5%_59.2%,90.0%_58.1%,92.5%_57.1%,95.0%_56.5%,97.5%_56.4%,100.0%_56.3%,100%_100%,0_100%)]"></div>
      <div class="absolute inset-x-0 top-[61%] bottom-0 bg-linear-to-b from-lake to-lake-deep"></div>
      <div class="absolute inset-x-0 top-[61%] bottom-0 bg-ridge-mid/50 [clip-path:polygon(0_0,0.0%_5.6%,2.5%_5.1%,5.0%_5.9%,7.5%_7.7%,10.0%_9.5%,12.5%_10.5%,15.0%_11.5%,17.5%_13.1%,20.0%_15.4%,22.5%_18.2%,25.0%_20.5%,27.5%_21.3%,30.0%_20.5%,32.5%_19.0%,35.0%_17.7%,37.5%_17.2%,40.0%_17.4%,42.5%_17.2%,45.0%_16.4%,47.5%_15.1%,50.0%_14.1%,52.5%_14.4%,55.0%_15.4%,57.5%_16.7%,60.0%_16.7%,62.5%_15.4%,65.0%_13.1%,67.5%_10.8%,70.0%_9.2%,72.5%_8.2%,75.0%_7.4%,77.5%_6.2%,80.0%_4.4%,82.5%_3.1%,85.0%_3.1%,87.5%_4.6%,90.0%_7.4%,92.5%_10.0%,95.0%_11.5%,97.5%_11.8%,100.0%_12.1%,100%_0)]"></div>
      <div class="absolute inset-x-0 top-[61%] bottom-0 bg-[repeating-linear-gradient(to_bottom,transparent_0_7px,var(--color-sky-low)_7px_8px)] opacity-15"></div>
      <div class="absolute inset-x-0 top-[50%] h-[14%] bg-linear-to-b from-transparent via-sky-low/35 to-transparent"></div>
      <div class="absolute top-[62.5%] left-[63%] flex w-[9%] flex-col items-center gap-[5px] lg:w-[5%] lg:gap-[8px]">
        <span class="h-px w-full bg-glint"></span><span class="h-px w-3/4 bg-glint"></span><span class="h-px w-full bg-glint opacity-70"></span><span class="h-px w-1/2 bg-glint opacity-60"></span><span class="h-px w-2/3 bg-glint opacity-40"></span><span class="h-px w-1/4 bg-glint opacity-30"></span>
      </div>
      <div class="absolute inset-0 bg-ridge-near [clip-path:polygon(0.0%_47.0%,0.8%_50.0%,1.7%_47.9%,2.5%_50.2%,3.3%_47.3%,4.1%_50.5%,5.0%_48.4%,5.8%_50.8%,6.6%_48.0%,7.4%_51.2%,8.3%_49.2%,9.1%_51.6%,9.9%_48.9%,10.7%_52.1%,11.4%_54.4%,21.6%_54.4%,22.3%_56.8%,23.1%_54.2%,24.0%_57.6%,24.8%_55.9%,25.6%_58.5%,26.4%_56.0%,27.3%_59.4%,28.1%_57.7%,28.9%_60.3%,29.7%_57.8%,30.6%_61.3%,31.4%_59.6%,32.2%_62.3%,33.0%_59.8%,33.9%_63.3%,34.7%_61.6%,35.5%_64.4%,36.3%_61.9%,37.2%_65.4%,38.0%_63.8%,39.6%_66.4%,41.5%_70%,44%_100%,0_100%)]"></div>
      <div class="absolute top-[51.2%] left-[12.6%] h-[3.4%] w-[8%] bg-ridge-near">
        <div class="absolute bottom-full left-[-5%] h-[90%] w-[110%] bg-ridge-near [clip-path:polygon(0_100%,22%_0,78%_0,100%_100%)]"></div>
        <div class="absolute inset-x-[7%] top-[22%] flex justify-between"><span class="aspect-square w-[6%] bg-glint"></span><span class="aspect-square w-[6%] bg-glint"></span><span class="aspect-square w-[6%] bg-glint opacity-30"></span><span class="aspect-square w-[6%] bg-glint"></span><span class="aspect-square w-[6%] bg-glint opacity-30"></span><span class="aspect-square w-[6%] bg-glint"></span></div>
      </div>
    </div>
    <figcaption class="mt-5 flex flex-wrap justify-between gap-x-8 gap-y-1 font-label text-[10px] font-medium tracking-[0.3em] text-muted uppercase lg:text-[11px]"><span>The lake from the terrace, 16 December, 16:52</span><span>The east wing, four windows lit</span></figcaption>
  </figure>

  <form data-name="Booking" class="mx-6 mt-16 grid grid-cols-2 border-y border-line lg:mx-[180px] lg:mt-20 lg:grid-cols-[1.4fr_1fr_1fr_auto] lg:items-stretch">
    <label class="col-span-2 border-b border-line py-6 lg:col-span-1 lg:border-r lg:border-b-0 lg:py-8 lg:pr-10">
      <span class="block font-label text-[10px] font-medium tracking-[0.34em] text-muted uppercase">Arrival</span>
      <span class="mt-2 block font-display text-[30px] leading-tight font-light lg:text-[36px]">Friday 13 <i>February</i></span>
    </label>
    <label class="border-r border-line py-6 lg:py-8 lg:pl-10">
      <span class="block font-label text-[10px] font-medium tracking-[0.34em] text-muted uppercase">Nights</span>
      <span class="mt-2 block font-display text-[30px] leading-tight font-light lg:text-[36px]">3</span>
    </label>
    <label class="py-6 pl-6 lg:border-r lg:border-line lg:py-8 lg:pl-10">
      <span class="block font-label text-[10px] font-medium tracking-[0.34em] text-muted uppercase">Guests</span>
      <span class="mt-2 block font-display text-[30px] leading-tight font-light lg:text-[36px]">2 <i>adults</i></span>
    </label>
    <div class="col-span-2 border-t border-line py-6 lg:col-span-1 lg:flex lg:items-center lg:border-t-0 lg:py-0 lg:pl-10">
      <button class="w-full border border-ink px-9 py-4 font-label text-[11px] font-medium tracking-[0.34em] uppercase lg:w-auto">See the rooms free</button>
    </div>
  </form>
  <p class="mx-6 mt-4 font-label text-[10px] tracking-[0.3em] text-muted uppercase lg:mx-[180px]">Three nights, two adults, from 1&nbsp;260 CHF with breakfast</p>

  <section data-name="Rooms" class="px-6 pt-[140px] lg:grid lg:grid-cols-12 lg:px-[180px] lg:pt-[220px]">
    <div class="lg:col-span-4 lg:pr-16">
      <p class="font-label text-[10px] font-medium tracking-[0.34em] text-muted uppercase lg:text-[11px]">I. The rooms</p>
      <h2 class="mt-6 font-display text-[44px] leading-[1] font-light lg:text-[64px]">No two <i>alike</i></h2>
      <p class="mt-8 text-muted">Larch floors, wool from the valley, windows on the water in all but two. Six rooms on the first floor; six more under the eaves, smaller and very quiet.</p>
    </div>
    <ol class="mt-14 border-t border-line lg:col-span-8 lg:mt-3">
      <li class="grid grid-cols-[2.5rem_1fr] gap-y-1 border-b border-line py-7 lg:grid-cols-[4rem_1fr_7rem_10rem_9rem] lg:items-baseline">
        <span class="font-display italic text-muted">1</span>
        <span class="font-display text-[28px] leading-tight font-light lg:text-[32px]">Chambre du Lac</span>
        <span class="col-start-2 text-muted lg:col-start-auto">34 m²</span>
        <span class="col-start-2 font-label text-[10px] tracking-[0.3em] text-muted uppercase lg:col-start-auto">Lake, balcony</span>
        <span class="col-start-2 lg:col-start-auto lg:text-right"><i class="text-muted">from</i> 420 <span class="font-label text-[10px] tracking-[0.3em]">CHF</span></span>
      </li>
      <li class="grid grid-cols-[2.5rem_1fr] gap-y-1 border-b border-line py-7 lg:grid-cols-[4rem_1fr_7rem_10rem_9rem] lg:items-baseline">
        <span class="font-display italic text-muted">2</span>
        <span class="font-display text-[28px] leading-tight font-light lg:text-[32px]">Les Saules</span>
        <span class="col-start-2 text-muted lg:col-start-auto">31 m²</span>
        <span class="col-start-2 font-label text-[10px] tracking-[0.3em] text-muted uppercase lg:col-start-auto">Lake, willows</span>
        <span class="col-start-2 lg:col-start-auto lg:text-right"><i class="text-muted">from</i> 420 <span class="font-label text-[10px] tracking-[0.3em]">CHF</span></span>
      </li>
      <li class="grid grid-cols-[2.5rem_1fr] gap-y-1 border-b border-line py-7 lg:grid-cols-[4rem_1fr_7rem_10rem_9rem] lg:items-baseline">
        <span class="font-display italic text-muted">3</span>
        <span class="font-display text-[28px] leading-tight font-light lg:text-[32px]">La Source</span>
        <span class="col-start-2 text-muted lg:col-start-auto">28 m²</span>
        <span class="col-start-2 font-label text-[10px] tracking-[0.3em] text-muted uppercase lg:col-start-auto">Spruce, spring</span>
        <span class="col-start-2 lg:col-start-auto lg:text-right"><i class="text-muted">from</i> 460 <span class="font-label text-[10px] tracking-[0.3em]">CHF</span></span>
      </li>
      <li class="grid grid-cols-[2.5rem_1fr] gap-y-1 border-b border-line py-7 lg:grid-cols-[4rem_1fr_7rem_10rem_9rem] lg:items-baseline">
        <span class="font-display italic text-muted">4</span>
        <span class="font-display text-[28px] leading-tight font-light lg:text-[32px]">Le Grand Balcon</span>
        <span class="col-start-2 text-muted lg:col-start-auto">42 m²</span>
        <span class="col-start-2 font-label text-[10px] tracking-[0.3em] text-muted uppercase lg:col-start-auto">Lake, two sides</span>
        <span class="col-start-2 lg:col-start-auto lg:text-right"><i class="text-muted">from</i> 560 <span class="font-label text-[10px] tracking-[0.3em]">CHF</span></span>
      </li>
      <li class="grid grid-cols-[2.5rem_1fr] gap-y-1 border-b border-line py-7 lg:grid-cols-[4rem_1fr_7rem_10rem_9rem] lg:items-baseline">
        <span class="font-display italic text-muted">5</span>
        <span class="font-display text-[28px] leading-tight font-light lg:text-[32px]">Les Combes</span>
        <span class="col-start-2 text-muted lg:col-start-auto">38 m²</span>
        <span class="col-start-2 font-label text-[10px] tracking-[0.3em] text-muted uppercase lg:col-start-auto">Valley, orchard</span>
        <span class="col-start-2 lg:col-start-auto lg:text-right"><i class="text-muted">from</i> 520 <span class="font-label text-[10px] tracking-[0.3em]">CHF</span></span>
      </li>
      <li class="grid grid-cols-[2.5rem_1fr] gap-y-1 border-b border-line py-7 lg:grid-cols-[4rem_1fr_7rem_10rem_9rem] lg:items-baseline">
        <span class="font-display italic text-muted">6</span>
        <span class="font-display text-[28px] leading-tight font-light lg:text-[32px]">Suite <i>Vauclair</i></span>
        <span class="col-start-2 text-muted lg:col-start-auto">64 m²</span>
        <span class="col-start-2 font-label text-[10px] tracking-[0.3em] text-muted uppercase lg:col-start-auto">Lake, three sides</span>
        <span class="col-start-2 lg:col-start-auto lg:text-right"><i class="text-muted">from</i> 780 <span class="font-label text-[10px] tracking-[0.3em]">CHF</span></span>
      </li>
      <li class="grid grid-cols-[2.5rem_1fr] border-b border-line py-7 lg:grid-cols-[4rem_1fr_9rem] lg:items-baseline">
        <span class="font-display italic text-muted">7–12</span>
        <span class="text-muted lg:pr-10"><i>Under the eaves:</i> six rooms of 19 to 24 m², skylights on the forest, a shared reading room.</span>
        <span class="col-start-2 lg:col-start-auto lg:text-right"><i class="text-muted">from</i> 340 <span class="font-label text-[10px] tracking-[0.3em]">CHF</span></span>
      </li>
    </ol>
  </section>

  <section data-name="Table" class="px-6 pt-[140px] pb-[140px] lg:grid lg:grid-cols-12 lg:px-[180px] lg:pt-[220px] lg:pb-[220px]">
    <p class="hidden font-label text-[10px] leading-[2.4] tracking-[0.3em] text-muted uppercase lg:col-span-3 lg:mt-[118px] lg:block">Ten tables<br />One sitting<br />The fire lit from November</p>
    <div class="lg:col-span-6 lg:col-start-5">
      <p class="font-label text-[10px] font-medium tracking-[0.34em] text-muted uppercase lg:text-[11px]">II. The dining room</p>
      <h2 class="mt-6 font-display text-[44px] leading-[1] font-light lg:text-[64px]">Winter, <i>in five courses</i></h2>
      <div class="mt-10 h-px w-16 bg-line"></div>
      <ol class="mt-10 space-y-5 font-display text-[24px] leading-snug font-light italic lg:text-[26px]">
        <li>Char from the lake, cured under spruce tips</li>
        <li>Mont d’Orbière warmed in its box, small potatoes</li>
        <li>Venison from the Bréchet forest, juniper, celeriac</li>
        <li>Thirty-month mountain cheese, walnut bread</li>
        <li>Pear poached in yellow wine, brown butter</li>
      </ol>
      <p class="mt-10 font-label text-[10px] tracking-[0.3em] text-muted uppercase">Nightly from 19:30 · 165 CHF · Léonie Marchal, chef</p>
    </div>
  </section>

  <footer data-name="Footer" class="mx-6 grid gap-6 border-t border-line py-10 font-label text-[10px] tracking-[0.3em] text-muted uppercase lg:mx-[180px] lg:grid-cols-3 lg:py-14">
    <p>Chemin du Belvédère 4<br />2416 Les Orbières, Switzerland</p>
    <p>+41 32 870 12 12<br />Letters answered by hand</p>
    <p class="lg:text-right">Winter 18 Dec – 22 Mar<br />Summer 15 May – 25 Oct</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
