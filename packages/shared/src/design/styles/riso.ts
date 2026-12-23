import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&family=Darker+Grotesque:wght@800;900&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.955 0.02 88);
  --color-surface: oklch(0.92 0.028 84);
  --color-ink: oklch(0.45 0.15 264);
  --color-muted: oklch(0.45 0.075 264);
  --color-line: oklch(0.72 0.08 264);
  --color-brand: oklch(0.66 0.25 352);
  --color-brand-ink: oklch(0.265 0.14 292);
  --color-pink: oklch(0.66 0.25 352);
  --color-blue: oklch(0.47 0.15 264);
  --color-overprint: oklch(0.32 0.14 292);
  --font-display: "Darker Grotesque", "Arial Narrow", sans-serif;
  --font-body: "Courier Prime", "Courier New", monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.16 0.008 270);
  --color-surface: oklch(0.21 0.012 270);
  --color-ink: oklch(0.76 0.12 256);
  --color-muted: oklch(0.7 0.06 258);
  --color-line: oklch(0.4 0.07 262);
  --color-brand: oklch(0.7 0.24 352);
  --color-brand-ink: oklch(0.16 0.008 270);
  --color-pink: oklch(0.7 0.24 352);
  --color-blue: oklch(0.58 0.16 260);
  --color-overprint: oklch(0.85 0.09 310);
}
`;

const guidance = `Do
- Print with two inks only: pink (bg-pink, text-pink) and blue (bg-blue, text-blue, and text-ink for reading text) on the paper stock. Every shape and display word is one ink or the other.
- Let inks overlap and blend: give overlapping shapes and type layers mix-blend-multiply dark:mix-blend-screen so pink over blue makes the purple (or, on black stock, the pale lilac) by itself. text-overprint and brand-ink name that result for text that sits on pink.
- Misregister the big type: the word in pink in flow, its copy in blue absolutely placed 2 to 4 px right and down (aria-hidden), both blending. Use it on the wordmark, the headline and at most two other display words; never on body text.
- Fill large shapes with halftone, not flat colour: bg-[radial-gradient(circle,var(--color-pink)_40%,transparent_45%)] bg-[length:8px_8px], or an SVG pattern of circles in a drawing; fade it with mask-* utilities.
- Lay the grain over the whole page once: an absolute inset-0 SVG with an feTurbulence filter, an feFlood of currentColor composited into the noise, text-ink, about 20 per cent opacity, pointer-events-none.
- Display in Darker Grotesque 900, uppercase, leading 0.8, big (64 to 200 px); everything else in Courier Prime 400 and 700 at 14 to 18 px, labels uppercase and tracked 0.08em.
- Divide with dashed rules (border-dashed border-line or border-ink) like a cut line. Tilt only printed objects (a sheet, a cover, a stamp) 3 to 8 degrees, two or three per screen.
- Show counts the way a print shop would: seats as a row of dots, editions as numbers left of a total.
- Working pages: fields are paper boxes with a 2 px blue line and a bold uppercase label; tables are the calendar's rows; a page heading stays under 96 px and keeps its misregistered copy.
Never
- A third ink: no greys, no black text on the light stock, no gradients between the two inks.
- Smooth soft shadows, glass, blur; the only shadow is a hard offset in the other ink (shadow-[4px_4px_0_var(--color-blue)]).
- Perfect registration on display type: an exact overlap reads as a screen, not a print.
- Grain or halftone under body text where it hurts reading; keep text on paper or on flat pink.
- Rounded rectangles; use squares, circles and torn straight edges.
- Tilted text columns or buttons, or misregistration on every element.`;

const sample = `<!doctype html>
<title>Spring workshops — Inkwell Commons</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="relative overflow-x-clip bg-paper text-ink font-body antialiased">
  <svg aria-hidden="true" class="pointer-events-none absolute inset-0 z-50 h-full w-full text-ink opacity-25 mix-blend-multiply dark:opacity-30 dark:mix-blend-screen">
    <filter id="inkwell-grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" result="noise" />
      <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3 0 0 0 -1.45" result="specks" />
      <feFlood flood-color="currentColor" result="ink" />
      <feComposite in="ink" in2="specks" operator="in" />
    </filter>
    <rect width="100%" height="100%" filter="url(#inkwell-grain)" />
  </svg>

  <header data-name="Masthead" class="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b-2 border-dashed border-ink px-4 pt-6 pb-4 md:px-12">
    <a class="font-display text-[38px] leading-[0.78] font-black uppercase md:text-[52px]"><span class="relative inline-block "><span class="text-pink mix-blend-multiply dark:mix-blend-screen">Inkwell<br />Commons</span><span aria-hidden="true" class="absolute inset-0 translate-x-[3px] translate-y-[3px] text-blue mix-blend-multiply dark:mix-blend-screen">Inkwell<br />Commons</span></span></a>
    <nav class="order-last flex w-full gap-5 text-[13px] font-bold tracking-[0.08em] uppercase md:order-none md:w-auto md:gap-8">
      <a class="underline decoration-pink decoration-[3px] underline-offset-[6px]">Workshops</a><a>Open studio</a><a>Zines</a><a class="hidden sm:inline">Membership</a>
    </nav>
    <p class="text-right text-[13px] leading-snug"><b class="tracking-[0.08em] uppercase">Open today</b><br />10:00–18:00</p>
  </header>

  <main>
    <section data-name="Hero" class="grid gap-10 px-4 pt-10 pb-14 md:grid-cols-12 md:gap-6 md:px-12 md:pt-16 md:pb-24">
      <div class="md:col-span-7">
        <p class="text-[13px] font-bold tracking-[0.08em] uppercase">Spring calendar · 9 March to 27 May 2027</p>
        <h1 class="mt-5 font-display text-[84px] leading-[0.78] font-black uppercase md:text-[196px]"><span class="relative inline-block "><span class="text-pink mix-blend-multiply dark:mix-blend-screen">Spring<br />at the<br />drum</span><span aria-hidden="true" class="absolute inset-0 translate-x-[3px] translate-y-[3px] text-blue mix-blend-multiply dark:mix-blend-screen">Spring<br />at the<br />drum</span></span></h1>
        <p class="mt-8 max-w-[46ch] text-[16px] leading-[1.55] md:text-[18px]">Learn to print on our two Riso drums, one pink and one blue, with people who print every week. Eight seats a session; paper, ink and tea included.</p>
        <div class="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
          <a class="inline-block bg-pink px-6 py-3 font-display text-[30px] leading-none font-black text-brand-ink uppercase shadow-[4px_4px_0_var(--color-blue)]">Book a seat</a>
          <a class="text-[14px] font-bold tracking-[0.06em] uppercase underline decoration-dashed underline-offset-[5px]">Calendar as an A3 poster</a>
        </div>
      </div>

      <figure data-name="Print" class="relative mx-auto aspect-square w-full max-w-[300px] md:col-span-5 md:mt-8 md:max-w-none md:self-start">
        <div class="absolute top-[4%] left-[2%] size-[78%] rounded-full bg-[radial-gradient(circle,var(--color-pink)_2.6px,transparent_3.2px)] bg-[length:9px_9px] mix-blend-multiply mask-b-from-35% mask-b-to-100% dark:mix-blend-screen"></div>
        <div class="absolute top-[30%] left-[24%] h-[62%] w-[70%] rotate-[4deg] bg-blue mix-blend-multiply dark:mix-blend-screen"></div>
        <div class="absolute top-[20%] left-[10%] size-[46%] rounded-full bg-pink mix-blend-multiply dark:mix-blend-screen"></div>
        <figcaption class="absolute right-[10%] bottom-[14%] rotate-[4deg] text-right text-paper">
          <span class="block font-display text-[88px] leading-[0.75] font-black md:text-[150px]">9</span>
          <span class="mt-2 block text-[12px] font-bold tracking-[0.08em] uppercase md:text-[14px]">workshops<br />40 seats left</span>
        </figcaption>
      </figure>
    </section>

    <section data-name="Calendar" class="border-t-2 border-dashed border-ink px-4 pt-10 pb-16 md:px-12 md:pt-14 md:pb-24">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <h2 class="font-display text-[56px] leading-[0.8] font-black uppercase md:text-[88px]">The calendar</h2>
        <p class="flex items-center gap-4 text-[13px] font-bold tracking-[0.06em] uppercase"><span class="flex items-center gap-1.5"><i class="size-2.5 rounded-full bg-pink"></i>Seat left</span><span class="flex items-center gap-1.5"><i class="size-2.5 rounded-full border border-ink"></i>Taken</span></p>
      </div>

      <div class="mt-10 grid gap-y-10 md:mt-14 md:grid-cols-12 md:gap-x-6 md:gap-y-16">
        <h3 class="font-display text-[44px] leading-[0.8] font-black text-blue uppercase md:col-span-3 md:text-[72px]">March</h3>
        <ol class="-mt-6 md:col-span-9 md:mt-0">
          <li class="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 border-t-2 border-dashed border-line py-5 md:grid-cols-[5rem_minmax(0,1fr)_11rem_4.5rem_7rem] md:items-center md:gap-x-6">
            <p class="font-display text-[44px] leading-[0.75] font-black text-pink mix-blend-multiply md:text-[64px] dark:mix-blend-screen">09<span class="mt-2 block font-body text-[13px] leading-none font-bold tracking-[0.08em] text-ink uppercase">Tue</span></p>
            <div>
              <h4 class="font-display text-[28px] leading-[0.95] font-extrabold uppercase md:text-[34px]">Riso 101: two colours, one evening</h4>
              <p class="mt-1.5 text-[14px] text-muted">Pip Hallam · 18:30–21:30</p>
            </div>
            <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 md:contents">
            <div><span class="flex gap-[3px] md:gap-1" aria-label="3 of 8 seats left"><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i></span><p class="mt-1.5 text-[12px] font-bold uppercase md:text-[13px] md:tracking-[0.06em]">3 of 8 left</p></div>
            <div class="flex items-center gap-3 md:contents">
            <p class="font-display text-[30px] leading-none font-black md:text-[34px]">£45</p>
            <p class="md:text-right"><a class="inline-block bg-pink px-3 py-2 text-[13px] font-bold uppercase text-brand-ink md:px-4 md:text-[14px] md:tracking-[0.06em] shadow-[3px_3px_0_var(--color-blue)]">Book</a></p>
            </div>
            </div>
          </li>
          <li class="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 border-t-2 border-dashed border-line py-5 md:grid-cols-[5rem_minmax(0,1fr)_11rem_4.5rem_7rem] md:items-center md:gap-x-6">
            <p class="font-display text-[44px] leading-[0.75] font-black text-pink mix-blend-multiply md:text-[64px] dark:mix-blend-screen">13<span class="mt-2 block font-body text-[13px] leading-none font-bold tracking-[0.08em] text-ink uppercase">Sat</span></p>
            <div>
              <h4 class="font-display text-[28px] leading-[0.95] font-extrabold uppercase md:text-[34px]">A zine in a day</h4>
              <p class="mt-1.5 text-[14px] text-muted">Pip Hallam · 10:00–16:00</p>
            </div>
            <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 md:contents">
            <div><span class="flex gap-[3px] md:gap-1" aria-label="0 of 8 seats left"><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i></span><p class="mt-1.5 text-[12px] font-bold uppercase md:text-[13px] md:tracking-[0.06em]">Full</p></div>
            <div class="flex items-center gap-3 md:contents">
            <p class="font-display text-[30px] leading-none font-black md:text-[34px]">£70</p>
            <p class="md:text-right"><a class="inline-block border-2 border-dashed border-ink px-2.5 py-2 text-[13px] font-bold uppercase md:px-3 md:text-[14px] md:tracking-[0.06em]">Waitlist</a></p>
            </div>
            </div>
          </li>
          <li class="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 border-t-2 border-dashed border-line py-5 md:grid-cols-[5rem_minmax(0,1fr)_11rem_4.5rem_7rem] md:items-center md:gap-x-6">
            <p class="font-display text-[44px] leading-[0.75] font-black text-pink mix-blend-multiply md:text-[64px] dark:mix-blend-screen">25<span class="mt-2 block font-body text-[13px] leading-none font-bold tracking-[0.08em] text-ink uppercase">Thu</span></p>
            <div>
              <h4 class="font-display text-[28px] leading-[0.95] font-extrabold uppercase md:text-[34px]">Halftones by hand</h4>
              <p class="mt-1.5 text-[14px] text-muted">Noor Castell · 18:30–21:30</p>
            </div>
            <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 md:contents">
            <div><span class="flex gap-[3px] md:gap-1" aria-label="5 of 8 seats left"><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i></span><p class="mt-1.5 text-[12px] font-bold uppercase md:text-[13px] md:tracking-[0.06em]">5 of 8 left</p></div>
            <div class="flex items-center gap-3 md:contents">
            <p class="font-display text-[30px] leading-none font-black md:text-[34px]">£45</p>
            <p class="md:text-right"><a class="inline-block bg-pink px-3 py-2 text-[13px] font-bold uppercase text-brand-ink md:px-4 md:text-[14px] md:tracking-[0.06em] shadow-[3px_3px_0_var(--color-blue)]">Book</a></p>
            </div>
            </div>
          </li>
        </ol>
        <h3 class="font-display text-[44px] leading-[0.8] font-black text-blue uppercase md:col-span-3 md:text-[72px]">April</h3>
        <ol class="-mt-6 md:col-span-9 md:mt-0">
          <li class="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 border-t-2 border-dashed border-line py-5 md:grid-cols-[5rem_minmax(0,1fr)_11rem_4.5rem_7rem] md:items-center md:gap-x-6">
            <p class="font-display text-[44px] leading-[0.75] font-black text-pink mix-blend-multiply md:text-[64px] dark:mix-blend-screen">06<span class="mt-2 block font-body text-[13px] leading-none font-bold tracking-[0.08em] text-ink uppercase">Tue</span></p>
            <div>
              <h4 class="font-display text-[28px] leading-[0.95] font-extrabold uppercase md:text-[34px]">Riso 101: two colours, one evening</h4>
              <p class="mt-1.5 text-[14px] text-muted">Ada Fenwick · 18:30–21:30</p>
            </div>
            <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 md:contents">
            <div><span class="flex gap-[3px] md:gap-1" aria-label="6 of 8 seats left"><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i></span><p class="mt-1.5 text-[12px] font-bold uppercase md:text-[13px] md:tracking-[0.06em]">6 of 8 left</p></div>
            <div class="flex items-center gap-3 md:contents">
            <p class="font-display text-[30px] leading-none font-black md:text-[34px]">£45</p>
            <p class="md:text-right"><a class="inline-block bg-pink px-3 py-2 text-[13px] font-bold uppercase text-brand-ink md:px-4 md:text-[14px] md:tracking-[0.06em] shadow-[3px_3px_0_var(--color-blue)]">Book</a></p>
            </div>
            </div>
          </li>
          <li class="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 border-t-2 border-dashed border-line py-5 md:grid-cols-[5rem_minmax(0,1fr)_11rem_4.5rem_7rem] md:items-center md:gap-x-6">
            <p class="font-display text-[44px] leading-[0.75] font-black text-pink mix-blend-multiply md:text-[64px] dark:mix-blend-screen">17<span class="mt-2 block font-body text-[13px] leading-none font-bold tracking-[0.08em] text-ink uppercase">Sat</span></p>
            <div>
              <h4 class="font-display text-[28px] leading-[0.95] font-extrabold uppercase md:text-[34px]">Two-colour posters at A3</h4>
              <p class="mt-1.5 text-[14px] text-muted">Tomasz Brell · 10:00–16:00</p>
            </div>
            <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 md:contents">
            <div><span class="flex gap-[3px] md:gap-1" aria-label="2 of 8 seats left"><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i></span><p class="mt-1.5 text-[12px] font-bold uppercase md:text-[13px] md:tracking-[0.06em]">2 of 8 left</p></div>
            <div class="flex items-center gap-3 md:contents">
            <p class="font-display text-[30px] leading-none font-black md:text-[34px]">£75</p>
            <p class="md:text-right"><a class="inline-block bg-pink px-3 py-2 text-[13px] font-bold uppercase text-brand-ink md:px-4 md:text-[14px] md:tracking-[0.06em] shadow-[3px_3px_0_var(--color-blue)]">Book</a></p>
            </div>
            </div>
          </li>
          <li class="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 border-t-2 border-dashed border-line py-5 md:grid-cols-[5rem_minmax(0,1fr)_11rem_4.5rem_7rem] md:items-center md:gap-x-6">
            <p class="font-display text-[44px] leading-[0.75] font-black text-pink mix-blend-multiply md:text-[64px] dark:mix-blend-screen">29<span class="mt-2 block font-body text-[13px] leading-none font-bold tracking-[0.08em] text-ink uppercase">Thu</span></p>
            <div>
              <h4 class="font-display text-[28px] leading-[0.95] font-extrabold uppercase md:text-[34px]">Letterpress meets the drum</h4>
              <p class="mt-1.5 text-[14px] text-muted">Ada Fenwick · 18:30–21:30</p>
            </div>
            <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 md:contents">
            <div><span class="flex gap-[3px] md:gap-1" aria-label="4 of 8 seats left"><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i></span><p class="mt-1.5 text-[12px] font-bold uppercase md:text-[13px] md:tracking-[0.06em]">4 of 8 left</p></div>
            <div class="flex items-center gap-3 md:contents">
            <p class="font-display text-[30px] leading-none font-black md:text-[34px]">£55</p>
            <p class="md:text-right"><a class="inline-block bg-pink px-3 py-2 text-[13px] font-bold uppercase text-brand-ink md:px-4 md:text-[14px] md:tracking-[0.06em] shadow-[3px_3px_0_var(--color-blue)]">Book</a></p>
            </div>
            </div>
          </li>
        </ol>
        <h3 class="font-display text-[44px] leading-[0.8] font-black text-blue uppercase md:col-span-3 md:text-[72px]">May</h3>
        <ol class="-mt-6 md:col-span-9 md:mt-0">
          <li class="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 border-t-2 border-dashed border-line py-5 md:grid-cols-[5rem_minmax(0,1fr)_11rem_4.5rem_7rem] md:items-center md:gap-x-6">
            <p class="font-display text-[44px] leading-[0.75] font-black text-pink mix-blend-multiply md:text-[64px] dark:mix-blend-screen">11<span class="mt-2 block font-body text-[13px] leading-none font-bold tracking-[0.08em] text-ink uppercase">Tue</span></p>
            <div>
              <h4 class="font-display text-[28px] leading-[0.95] font-extrabold uppercase md:text-[34px]">Riso 101: two colours, one evening</h4>
              <p class="mt-1.5 text-[14px] text-muted">Pip Hallam · 18:30–21:30</p>
            </div>
            <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 md:contents">
            <div><span class="flex gap-[3px] md:gap-1" aria-label="8 of 8 seats left"><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i></span><p class="mt-1.5 text-[12px] font-bold uppercase md:text-[13px] md:tracking-[0.06em]">8 of 8 left</p></div>
            <div class="flex items-center gap-3 md:contents">
            <p class="font-display text-[30px] leading-none font-black md:text-[34px]">£45</p>
            <p class="md:text-right"><a class="inline-block bg-pink px-3 py-2 text-[13px] font-bold uppercase text-brand-ink md:px-4 md:text-[14px] md:tracking-[0.06em] shadow-[3px_3px_0_var(--color-blue)]">Book</a></p>
            </div>
            </div>
          </li>
          <li class="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 border-t-2 border-dashed border-line py-5 md:grid-cols-[5rem_minmax(0,1fr)_11rem_4.5rem_7rem] md:items-center md:gap-x-6">
            <p class="font-display text-[44px] leading-[0.75] font-black text-pink mix-blend-multiply md:text-[64px] dark:mix-blend-screen">22<span class="mt-2 block font-body text-[13px] leading-none font-bold tracking-[0.08em] text-ink uppercase">Sat</span></p>
            <div>
              <h4 class="font-display text-[28px] leading-[0.95] font-extrabold uppercase md:text-[34px]">Comics on the drum</h4>
              <p class="mt-1.5 text-[14px] text-muted">Tomasz Brell · 10:00–16:00</p>
            </div>
            <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 md:contents">
            <div><span class="flex gap-[3px] md:gap-1" aria-label="5 of 8 seats left"><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i></span><p class="mt-1.5 text-[12px] font-bold uppercase md:text-[13px] md:tracking-[0.06em]">5 of 8 left</p></div>
            <div class="flex items-center gap-3 md:contents">
            <p class="font-display text-[30px] leading-none font-black md:text-[34px]">£75</p>
            <p class="md:text-right"><a class="inline-block bg-pink px-3 py-2 text-[13px] font-bold uppercase text-brand-ink md:px-4 md:text-[14px] md:tracking-[0.06em] shadow-[3px_3px_0_var(--color-blue)]">Book</a></p>
            </div>
            </div>
          </li>
          <li class="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 border-t-2 border-dashed border-line py-5 md:grid-cols-[5rem_minmax(0,1fr)_11rem_4.5rem_7rem] md:items-center md:gap-x-6 border-b-2">
            <p class="font-display text-[44px] leading-[0.75] font-black text-pink mix-blend-multiply md:text-[64px] dark:mix-blend-screen">27<span class="mt-2 block font-body text-[13px] leading-none font-bold tracking-[0.08em] text-ink uppercase">Thu</span></p>
            <div>
              <h4 class="font-display text-[28px] leading-[0.95] font-extrabold uppercase md:text-[34px]">Bind it: stab, saddle, stitch</h4>
              <p class="mt-1.5 text-[14px] text-muted">Noor Castell · 18:30–21:00</p>
            </div>
            <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 md:contents">
            <div><span class="flex gap-[3px] md:gap-1" aria-label="7 of 8 seats left"><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full bg-pink md:size-2.5"></i><i class="size-2 rounded-full border border-ink md:size-2.5"></i></span><p class="mt-1.5 text-[12px] font-bold uppercase md:text-[13px] md:tracking-[0.06em]">7 of 8 left</p></div>
            <div class="flex items-center gap-3 md:contents">
            <p class="font-display text-[30px] leading-none font-black md:text-[34px]">£40</p>
            <p class="md:text-right"><a class="inline-block bg-pink px-3 py-2 text-[13px] font-bold uppercase text-brand-ink md:px-4 md:text-[14px] md:tracking-[0.06em] shadow-[3px_3px_0_var(--color-blue)]">Book</a></p>
            </div>
            </div>
          </li>
        </ol>
      </div>
    </section>

    <section data-name="Featured zine" class="relative bg-surface px-4 py-14 md:px-12 md:py-24">
      <div class="relative grid gap-12 md:grid-cols-12 md:gap-6">
        <div class="relative mx-auto w-full max-w-[280px] self-start md:col-span-4 md:col-start-2 md:max-w-[360px]">
          <div class="absolute -top-8 -left-10 size-[70%] bg-[radial-gradient(circle,var(--color-blue)_2.2px,transparent_2.8px)] bg-[length:8px_8px] mix-blend-multiply mask-r-from-10% mask-b-from-10% dark:mix-blend-screen"></div>
          <div class="absolute inset-0 translate-x-[4px] translate-y-[3px] -rotate-3 border-2 border-pink mix-blend-multiply dark:mix-blend-screen"></div>
          <svg viewBox="0 0 300 400" class="relative block h-auto w-full -rotate-3" role="img" aria-label="Cover of Low Tide Almanac No. 3: a dotted pink sun over blue waves">
            <defs>
              <pattern id="inkwell-dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="2.3" class="fill-pink" /></pattern>
            </defs>
            <rect width="300" height="400" class="fill-paper" />
            <circle cx="190" cy="178" r="84" fill="url(#inkwell-dots)" class="mix-blend-multiply dark:mix-blend-screen" />
            <circle cx="118" cy="206" r="42" class="fill-pink mix-blend-multiply dark:mix-blend-screen" />
            <path d="M0 236 Q37 214 75 236 T150 236 T225 236 T300 236 V400 H0 Z" class="fill-blue mix-blend-multiply dark:mix-blend-screen" />
            <path d="M0 290 Q37 268 75 290 T150 290 T225 290 T300 290" class="fill-none stroke-paper" stroke-width="5" />
            <path d="M0 336 Q37 314 75 336 T150 336 T225 336 T300 336" class="fill-none stroke-paper" stroke-width="5" />
            <g class="font-display" font-weight="900" font-size="46">
              <text x="22" y="60" class="fill-pink mix-blend-multiply dark:mix-blend-screen">LOW TIDE</text>
              <text x="25" y="63" class="fill-blue mix-blend-multiply dark:mix-blend-screen">LOW TIDE</text>
            </g>
            <text x="24" y="86" class="fill-blue font-body" font-size="13" font-weight="700" letter-spacing="1.5">ALMANAC · NO. 3</text>
            <text x="24" y="380" class="fill-paper font-body" font-size="12" font-weight="700" letter-spacing="1.5">SPRING 2027 · £8</text>
          </svg>
        </div>
        <div class="md:col-span-6 md:col-start-7 md:self-center">
          <p class="text-[13px] font-bold tracking-[0.08em] uppercase">Featured zine · printed here</p>
          <h2 class="mt-4 font-display text-[56px] leading-[0.8] font-black uppercase md:text-[96px]"><span class="relative inline-block "><span class="text-pink mix-blend-multiply dark:mix-blend-screen">Low Tide<br />Almanac 3</span><span aria-hidden="true" class="absolute inset-0 translate-x-[3px] translate-y-[3px] text-blue mix-blend-multiply dark:mix-blend-screen">Low Tide<br />Almanac 3</span></span></h2>
          <p class="mt-6 max-w-[48ch] text-[16px] leading-[1.55] md:text-[17px]">Tide tables, mudflat birds and a fold-out map of the estuary, drawn by the Thursday night group over one winter. Printed in our two inks on recycled cream stock.</p>
          <dl class="mt-8 max-w-md text-[14px]">
            <div class="flex justify-between gap-4 border-t-2 border-dashed border-line py-2.5"><dt class="shrink-0 font-bold tracking-[0.06em] uppercase">Pages</dt><dd>28, A5, saddle-stitched</dd></div>
            <div class="flex justify-between gap-4 border-t-2 border-dashed border-line py-2.5"><dt class="shrink-0 font-bold tracking-[0.06em] uppercase">Inks</dt><dd class="text-right">Fluorescent pink, medium blue</dd></div>
            <div class="flex justify-between gap-4 border-t-2 border-dashed border-line py-2.5"><dt class="shrink-0 font-bold tracking-[0.06em] uppercase">Edition</dt><dd><b class="bg-pink px-1 text-brand-ink">32</b> of 150 left</dd></div>
            <div class="flex justify-between border-y-2 border-dashed border-line py-2.5"><dt class="shrink-0 font-bold tracking-[0.06em] uppercase">Price</dt><dd>£8, members £6</dd></div>
          </dl>
          <div class="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <a class="inline-block bg-pink px-6 py-3 font-display text-[28px] leading-none font-black text-brand-ink uppercase shadow-[4px_4px_0_var(--color-blue)]">Add to bag</a>
            <a class="text-[14px] font-bold tracking-[0.06em] uppercase underline decoration-dashed underline-offset-[5px]">See a spread</a>
          </div>
        </div>
      </div>
    </section>

    <section data-name="Visit and join" class="grid gap-12 px-4 py-14 md:grid-cols-12 md:gap-6 md:px-12 md:py-20">
      <div class="md:col-span-4">
        <h2 class="font-display text-[44px] leading-[0.8] font-black text-blue uppercase md:text-[56px]">Opening hours</h2>
        <dl class="mt-6 text-[15px]">
          <div class="flex justify-between border-t-2 border-dashed border-line py-2.5"><dt>Monday</dt><dd class="text-muted">Closed</dd></div>
          <div class="flex justify-between border-t-2 border-dashed border-line py-2.5"><dt>Tue, Thu, Fri</dt><dd>10:00–18:00</dd></div>
          <div class="flex justify-between border-t-2 border-dashed border-line py-2.5"><dt>Wednesday</dt><dd>10:00–21:00</dd></div>
          <div class="flex justify-between border-t-2 border-dashed border-line py-2.5"><dt>Saturday</dt><dd>10:00–16:00</dd></div>
          <div class="flex justify-between border-y-2 border-dashed border-line py-2.5"><dt>Sunday</dt><dd class="text-muted">Closed</dd></div>
        </dl>
      </div>
      <div class="md:col-span-3">
        <h2 class="font-display text-[44px] leading-[0.8] font-black text-blue uppercase md:text-[56px]">Find us</h2>
        <p class="mt-6 text-[15px] leading-[1.6]">Unit 4, Tannery Yard<br />Ashby Lane, Wexmoor<br />Up the iron stairs, pink door.</p>
        <p class="mt-4 text-[14px] leading-[1.6] text-muted">Step-free entrance through the yard gate; ring the bell.</p>
      </div>
      <div class="relative mt-6 bg-pink p-6 pt-20 text-brand-ink md:col-span-5 md:mt-0 md:p-8">
        <div class="absolute -top-10 right-4 size-28 rounded-full bg-blue mix-blend-multiply md:-top-12 md:size-32 dark:mix-blend-screen"></div>
        <div class="absolute -top-10 right-4 flex size-28 rotate-[8deg] flex-col items-center justify-center text-center text-paper md:-top-12 md:size-32">
          <span class=" font-display text-[44px] leading-[0.8] font-black md:text-[52px]">£18</span><span class="text-[11px] font-bold tracking-[0.06em] uppercase">a month</span>
        </div>
        <h2 class="max-w-[9ch] font-display text-[44px] leading-[0.8] font-black uppercase md:text-[56px]">Become a member</h2>
        <p class="mt-5 max-w-[42ch] text-[15px] leading-[1.6]">Open studio every Wednesday evening, a shelf for your paper, 10% off stock and the first pick of seats: members book a week before each calendar opens.</p>
        <p class="mt-4 text-[14px]">143 members print here. No contract; stop any month.</p>
        <a class="mt-6 inline-block bg-paper px-5 py-2.5 text-[14px] font-bold tracking-[0.06em] text-ink uppercase shadow-[3px_3px_0_var(--color-blue)]">Join the Commons</a>
      </div>
    </section>
  </main>

  <footer data-name="Colophon" class="border-t-2 border-dashed border-ink px-4 py-6 text-[12px] leading-[1.6] tracking-[0.04em] text-muted uppercase md:flex md:justify-between md:px-12">
    <p>Inkwell Commons is run by its members, a not-for-profit print shop since 2016.</p>
    <p class="mt-2 md:mt-0">This page: two inks, one stock, no black.</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
