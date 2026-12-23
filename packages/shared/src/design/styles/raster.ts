import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Inter+Tight:wght@500;700;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(1 0 0);
  --color-surface: oklch(0.955 0 0);
  --color-ink: oklch(0.14 0 0);
  --color-muted: oklch(0.45 0 0);
  --color-line: oklch(0.84 0 0);
  --color-brand: oklch(0.575 0.235 28);
  --color-brand-ink: oklch(1 0 0);
  --font-display: "Inter Tight", "Helvetica Neue", Arial, sans-serif;
  --font-body: "Inter Tight", "Helvetica Neue", Arial, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.12 0 0);
  --color-surface: oklch(0.19 0 0);
  --color-ink: oklch(0.98 0 0);
  --color-muted: oklch(0.72 0 0);
  --color-line: oklch(0.33 0 0);
  --color-brand: oklch(0.575 0.235 28);
  --color-brand-ink: oklch(1 0 0);
}
`;

const guidance = `Do
- Build every section on one 12-column grid (md:grid-cols-12, gap-x-6, px-16 at 1440; grid-cols-4, gap-x-4, px-4 on a phone) and start every block on a column line.
- Break the grid exactly once per screen, on purpose: one numeral or word so large it is cut by the page edge (whitespace-nowrap inside an overflow-x-clip section), or display type that ignores the margin. Everything else obeys.
- Use one family, Inter Tight: 800 for display (tracking -0.05em, leading 0.8), 700 for headings and labels, 500 for text. Keep a short scale: 13, 15, 18, 24, 40 px and one giant size.
- Set everything flush left, ragged right, no hyphenation; numbers in tabular figures (tabular-nums on the body) so dates and prices line up.
- Carry structure with black rules: border-t-2 border-ink opens a section, border-t border-ink separates rows, border-line only for quiet hairlines.
- Use red (bg-brand) as one solid rectangle per screen, holding the single most important fact in brand-ink. At most one other red mark, small.
- Write dates and times the Swiss way (Thu 25.3., 19.00, CHF 14.00) and label sections in plain nouns, small and bold, at the top-left of their column.
- Draw pictures as pure geometry: rectangles, circles and straight lines in stroke-ink and fill-ink, with dimension lines and a numbered caption.
- Working pages: fields sit on the 12-column grid with a 2 px black rule under them and a 700 label; tables are column-aligned with black rules; the one grid break stays one per screen.
Never
- Rounded corners, shadows, gradients, tints behind text or any colour besides paper, ink, their greys and the one red.
- Centred or justified text, centred heroes, symmetric layouts.
- Icons, ornaments, decorative arrows, photos as mood.
- A second typeface, italics, or weights other than 500, 700 and 800.
- Red text for emphasis or red on more than one block; red as a button colour.
- Equal cards side by side: use columns of text divided by rules.`;

const sample = `<!doctype html>
<title>Beton — Kunsthalle Aarberg</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper text-ink font-body antialiased tabular-nums">
  <header data-name="Header" class="grid grid-cols-4 gap-x-4 border-b-2 border-ink px-4 py-4 md:grid-cols-12 md:gap-x-6 md:px-16 md:py-5">
    <a class="col-span-2 text-[15px] leading-[1.15] font-extrabold tracking-[-0.01em] md:col-span-3">Kunsthalle<br />Aarberg</a>
    <nav class="col-span-6 hidden text-[15px] leading-[1.15] font-bold md:grid md:grid-cols-6 md:gap-x-6">
      <a class="col-span-2">Exhibitions<br /><span class="font-medium text-muted">Now and next</span></a>
      <a class="col-span-2">Programme<br /><span class="font-medium text-muted">Talks and walks</span></a>
      <a class="col-span-2">Visit<br /><span class="font-medium text-muted">Hours and admission</span></a>
    </nav>
    <p class="col-span-2 text-right text-[15px] leading-[1.15] font-bold md:col-span-3 md:text-left">Open today<br /><span class="font-medium text-muted">12.00–18.00</span></p>
  </header>

  <main>
    <section data-name="Title" class="grid grid-cols-4 gap-x-4 px-4 pt-8 md:grid-cols-12 md:gap-x-6 md:px-16 md:pt-14">
      <p class="col-span-2 text-[15px] font-bold md:col-span-3">Exhibition<br /><span class="font-medium text-muted">Halls 1 and 2</span></p>
      <p class="col-span-2 text-[15px] font-bold md:col-span-3">No. 4 / 2027<br /><span class="font-medium text-muted">Architecture</span></p>
      <h1 class="col-span-4 mt-6 text-[98px] leading-[0.8] font-extrabold tracking-[-0.06em] md:col-span-12 md:mt-10 md:text-[474px]">Beton<span class="text-brand">.</span></h1>

      <div class="col-span-4 mt-8 grid grid-cols-4 gap-x-4 border-t-2 border-ink pt-4 md:col-span-12 md:mt-14 md:grid-cols-12 md:gap-x-6">
        <div class="col-span-4 md:col-span-3">
          <p class="text-[40px] leading-[1] font-bold tracking-[-0.03em]">13.3.–<br class="hidden md:block" />5.9.2027</p>
          <p class="mt-3 text-[15px] font-medium text-muted">Tuesday to Sunday</p>
        </div>
        <div class="col-span-4 mt-8 md:col-span-6 md:mt-0">
          <h2 class="max-w-[14ch] text-[32px] leading-[1.05] font-bold tracking-[-0.025em] md:text-[40px]">Concrete buildings of the Swiss plateau, 1951–1972</h2>
          <p class="mt-5 max-w-[46ch] text-lg leading-[1.4] font-medium">Thirty-eight buildings by twenty-four architects, shown in 212 photographs, 61 original drawings, nine models and the formwork boards they were poured against.</p>
          <p class="mt-4 text-[15px] font-medium text-muted">Curated by Anouk Stähli and Reto Imboden</p>
        </div>
        <div data-name="Opening" class="col-span-4 mt-8 flex min-h-[220px] flex-col justify-between bg-brand p-5 text-brand-ink md:col-span-3 md:mt-0 md:min-h-[300px]">
          <p class="text-[15px] font-bold">Opening</p>
          <div>
            <p class="text-[72px] leading-[0.85] font-extrabold tracking-[-0.05em]">12.3.</p>
            <p class="mt-3 text-lg leading-[1.3] font-bold">Friday, 18.30<br /><span class="font-medium">Free, no booking</span></p>
          </div>
        </div>
      </div>
    </section>

    <section data-name="Figure" class="mt-16 grid grid-cols-4 gap-x-4 overflow-x-clip px-4 md:mt-24 md:grid-cols-12 md:gap-x-6 md:px-16">
      <figure class="col-span-4 border-t-2 border-ink pt-4 md:col-span-7">
        <p class="text-[15px] font-bold">Fig. 1</p>
        <svg viewBox="0 20 760 426" class="mt-6 h-auto w-full" role="img" aria-label="South elevation of the parish hall at Rüttiwil: a long slab on columns, a set-back upper storey and a round stair tower">
          <defs>
            <pattern id="raster-ground" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="9" class="stroke-ink" stroke-width="1.2" /></pattern>
          </defs>
          <g class="stroke-ink" stroke-width="1">
            <line x1="40" y1="44" x2="600" y2="44" /><line x1="40" y1="36" x2="40" y2="52" /><line x1="600" y1="36" x2="600" y2="52" />
            <line x1="724" y1="92" x2="724" y2="420" /><line x1="716" y1="92" x2="732" y2="92" /><line x1="716" y1="420" x2="732" y2="420" />
          </g>
          <g class="fill-ink" font-size="13" font-weight="700">
            <text x="300" y="34" text-anchor="middle">56.40</text>
            <text x="742" y="262" transform="rotate(90 742 262)" text-anchor="middle">21.00</text>
          </g>
          <rect x="0" y="420" width="760" height="22" fill="url(#raster-ground)" />
          <line x1="0" y1="420" x2="760" y2="420" class="stroke-ink" stroke-width="3" />
          <g class="fill-ink">
            <rect x="92" y="318" width="12" height="102" /><rect x="196" y="318" width="12" height="102" /><rect x="300" y="318" width="12" height="102" /><rect x="404" y="318" width="12" height="102" /><rect x="508" y="318" width="12" height="102" />
          </g>
          <rect x="150" y="124" width="236" height="62" class="fill-paper stroke-ink" stroke-width="2" />
          <g class="fill-ink"><rect x="166" y="140" width="30" height="30" /><rect x="212" y="140" width="30" height="30" /><rect x="258" y="140" width="30" height="30" /><rect x="304" y="140" width="30" height="30" /><rect x="350" y="140" width="22" height="30" /></g>
          <rect x="40" y="186" width="560" height="16" class="fill-ink" />
          <rect x="60" y="202" width="520" height="116" class="fill-paper stroke-ink" stroke-width="2" />
          <rect x="60" y="232" width="520" height="44" class="fill-ink" />
          <g class="stroke-paper" stroke-width="2">
            <line x1="112" y1="232" x2="112" y2="276" /><line x1="164" y1="232" x2="164" y2="276" /><line x1="216" y1="232" x2="216" y2="276" /><line x1="268" y1="232" x2="268" y2="276" /><line x1="320" y1="232" x2="320" y2="276" /><line x1="372" y1="232" x2="372" y2="276" /><line x1="424" y1="232" x2="424" y2="276" /><line x1="476" y1="232" x2="476" y2="276" /><line x1="528" y1="232" x2="528" y2="276" />
          </g>
          <rect x="600" y="92" width="96" height="328" class="fill-paper stroke-ink" stroke-width="2" />
          <g class="stroke-ink" stroke-width="1">
            <line x1="606" y1="92" x2="606" y2="420" /><line x1="613" y1="92" x2="613" y2="420" /><line x1="622" y1="92" x2="622" y2="420" /><line x1="634" y1="92" x2="634" y2="420" /><line x1="680" y1="92" x2="680" y2="420" /><line x1="688" y1="92" x2="688" y2="420" /><line x1="693" y1="92" x2="693" y2="420" />
          </g>
          <rect x="636" y="140" width="24" height="200" class="fill-ink" />
          <polygon points="420,420 520,350 520,358 432,420" class="fill-ink" />
          <circle cx="258" cy="386" r="5" class="fill-ink" /><rect x="254" y="392" width="8" height="28" class="fill-ink" />
        </svg>
        <figcaption class="mt-5 grid grid-cols-4 gap-x-4 border-t border-ink pt-3 text-[13px] leading-[1.35] font-medium md:grid-cols-7 md:gap-x-6">
          <span class="col-span-4 font-bold md:col-span-3">Parish hall, Rüttiwil, 1966<br />Atelier Hofer &amp; Lenz</span>
          <span class="col-span-4 mt-2 text-muted md:col-span-4 md:mt-0">South elevation, 1:200, redrawn from the building permit. Board-marked concrete, poured in eleven lifts between April and October 1965.</span>
        </figcaption>
      </figure>

      <div class="col-span-4 mt-14 md:col-span-5 md:col-start-8 md:mt-0">
        <p data-name="Count" aria-label="38" class="text-[330px] leading-[0.74] font-extrabold tracking-[-0.07em] whitespace-nowrap md:-mt-6 md:text-[640px]">38</p>
        <div class="mt-8 grid grid-cols-4 gap-x-4 border-t-2 border-ink pt-4 md:mt-10 md:grid-cols-5 md:gap-x-6">
          <p class="col-span-4 text-[15px] font-bold md:col-span-1">Buildings</p>
          <div class="col-span-4 mt-3 max-w-[40ch] text-lg leading-[1.4] font-medium md:col-span-4 md:mt-0">
            <p>Between Aarfeld and Lindmatt, a generation of builders learned to make schools, churches, baths and bus shelters out of one grey material.</p>
            <p class="mt-4 text-muted">The exhibition walks the plateau from west to east. Eleven of the buildings have been demolished since 1990; four are under repair this year.</p>
          </div>
        </div>
      </div>
    </section>

    <section data-name="Programme" class="mt-20 grid grid-cols-4 gap-x-4 px-4 md:mt-28 md:grid-cols-12 md:gap-x-6 md:px-16">
      <div class="col-span-4 border-t-2 border-ink pt-4 md:col-span-3">
        <h2 class="text-[40px] leading-[1] font-bold tracking-[-0.03em]">Programme</h2>
        <p class="mt-3 max-w-[26ch] text-[15px] font-medium text-muted">Talks in Hall 2, walks from the door. Book a seat; places are kept for 15 minutes.</p>
      </div>
      <div class="col-span-4 mt-8 md:col-span-9 md:mt-0">
        <div role="tablist" class="flex border-t-2 border-ink pt-4 text-[14px] font-bold md:text-[15px]">
          <button role="tab" aria-selected="true" class="bg-ink px-2 py-1.5 text-paper md:px-3">All 8</button>
          <button role="tab" class="px-2 py-1.5 md:px-3">Talks 4</button>
          <button role="tab" class="px-2 py-1.5 md:px-3">Walks 3</button>
          <button role="tab" class="px-2 py-1.5 md:px-3">Opening 1</button>
        </div>
        <ol class="mt-4">
          <li class="grid grid-cols-4 gap-x-4 border-t border-ink py-3 items-baseline md:grid-cols-9 md:gap-x-6">
            <span class="col-span-2 text-lg font-bold md:col-span-1">Fri 12.3.</span><span class="col-span-1 text-lg font-medium">18.30</span><span class="col-span-1 text-[15px] font-bold text-muted md:col-span-1">Opening</span>
            <span class="col-span-4 mt-1 text-lg leading-[1.3] font-bold md:col-span-4 md:mt-0">Vernissage, with words from the curators</span><span class="col-span-3 mt-1 text-[15px] font-medium text-muted md:col-span-1 md:mt-0">Free</span>
          </li>
          <li class="grid grid-cols-4 gap-x-4 border-t border-ink py-3 items-baseline md:grid-cols-9 md:gap-x-6">
            <span class="col-span-2 text-lg font-bold md:col-span-1">Thu 25.3.</span><span class="col-span-1 text-lg font-medium">19.00</span><span class="col-span-1 text-[15px] font-bold text-muted">Talk</span>
            <span class="col-span-4 mt-1 text-lg leading-[1.3] font-bold md:col-span-4 md:mt-0">Formwork as handwriting: the boards behind the walls</span><span class="col-span-3 mt-1 text-[15px] font-medium text-muted md:col-span-1 md:mt-0">CHF 8</span><a class="col-span-1 mt-1 text-right text-[15px] font-bold underline decoration-2 underline-offset-4 md:mt-0">Book</a>
          </li>
          <li class="grid grid-cols-4 gap-x-4 border-t border-ink py-3 items-baseline md:grid-cols-9 md:gap-x-6">
            <span class="col-span-2 text-lg font-bold md:col-span-1">Sat 10.4.</span><span class="col-span-1 text-lg font-medium">10.00</span><span class="col-span-1 text-[15px] font-bold text-muted">Walk</span>
            <span class="col-span-4 mt-1 text-lg leading-[1.3] font-bold md:col-span-4 md:mt-0">Aarfeld to Aarberg on foot: four buildings in 6.5 km</span><span class="col-span-3 mt-1 text-[15px] font-medium text-muted md:col-span-1 md:mt-0">CHF 15</span><a class="col-span-1 mt-1 text-right text-[15px] font-bold underline decoration-2 underline-offset-4 md:mt-0">Book</a>
          </li>
          <li class="grid grid-cols-4 gap-x-4 border-t border-ink py-3 items-baseline md:grid-cols-9 md:gap-x-6">
            <span class="col-span-2 text-lg font-bold md:col-span-1">Thu 22.4.</span><span class="col-span-1 text-lg font-medium">19.00</span><span class="col-span-1 text-[15px] font-bold text-muted">Talk</span>
            <span class="col-span-4 mt-1 text-lg leading-[1.3] font-bold md:col-span-4 md:mt-0">Rainfeld school: repair it or replace it?</span><span class="col-span-3 mt-1 text-[15px] font-medium text-muted md:col-span-1 md:mt-0">CHF 8</span><a class="col-span-1 mt-1 text-right text-[15px] font-bold underline decoration-2 underline-offset-4 md:mt-0">Book</a>
          </li>
          <li class="grid grid-cols-4 gap-x-4 border-t border-ink py-3 items-baseline md:grid-cols-9 md:gap-x-6">
            <span class="col-span-2 text-lg font-bold md:col-span-1">Sun 16.5.</span><span class="col-span-1 text-lg font-medium">14.00</span><span class="col-span-1 text-[15px] font-bold text-muted">Walk</span>
            <span class="col-span-4 mt-1 text-lg leading-[1.3] font-bold md:col-span-4 md:mt-0">The Mühlefeld estate, with the conservation office</span><span class="col-span-3 mt-1 text-[15px] font-medium text-muted md:col-span-1 md:mt-0">CHF 15</span><a class="col-span-1 mt-1 text-right text-[15px] font-bold underline decoration-2 underline-offset-4 md:mt-0">Book</a>
          </li>
          <li class="grid grid-cols-4 gap-x-4 border-t border-ink py-3 items-baseline md:grid-cols-9 md:gap-x-6">
            <span class="col-span-2 text-lg font-bold md:col-span-1">Thu 3.6.</span><span class="col-span-1 text-lg font-medium">19.00</span><span class="col-span-1 text-[15px] font-bold text-muted">Talk</span>
            <span class="col-span-4 mt-1 text-lg leading-[1.3] font-bold md:col-span-4 md:mt-0">Grey is a colour: photographing concrete in flat light</span><span class="col-span-3 mt-1 text-[15px] font-medium text-muted md:col-span-1 md:mt-0">CHF 8</span><a class="col-span-1 mt-1 text-right text-[15px] font-bold underline decoration-2 underline-offset-4 md:mt-0">Book</a>
          </li>
          <li class="grid grid-cols-4 gap-x-4 border-t border-ink py-3 items-baseline md:grid-cols-9 md:gap-x-6">
            <span class="col-span-2 text-lg font-bold md:col-span-1">Sat 26.6.</span><span class="col-span-1 text-lg font-medium">09.30</span><span class="col-span-1 text-[15px] font-bold text-muted">Walk</span>
            <span class="col-span-4 mt-1 text-lg leading-[1.3] font-bold md:col-span-4 md:mt-0">By bicycle to Lindmatt: nine buildings in 22 km</span><span class="col-span-3 mt-1 text-[15px] font-medium text-muted md:col-span-1 md:mt-0">Full</span><span class="col-span-1 mt-1 text-right text-[15px] font-bold text-muted md:mt-0">Waitlist</span>
          </li>
          <li class="grid grid-cols-4 gap-x-4 border-y border-ink py-3 items-baseline md:grid-cols-9 md:gap-x-6">
            <span class="col-span-2 text-lg font-bold md:col-span-1">Thu 26.8.</span><span class="col-span-1 text-lg font-medium">19.00</span><span class="col-span-1 text-[15px] font-bold text-muted">Talk</span>
            <span class="col-span-4 mt-1 text-lg leading-[1.3] font-bold md:col-span-4 md:mt-0">Closing conversation: what the plateau should keep</span><span class="col-span-3 mt-1 text-[15px] font-medium text-muted md:col-span-1 md:mt-0">Free</span><a class="col-span-1 mt-1 text-right text-[15px] font-bold underline decoration-2 underline-offset-4 md:mt-0">Book</a>
          </li>
        </ol>
      </div>
    </section>

    <section data-name="Visit" class="mt-20 grid grid-cols-4 gap-x-4 px-4 md:mt-28 md:grid-cols-12 md:gap-x-6 md:px-16">
      <h2 class="col-span-4 border-t-2 border-ink pt-4 text-[40px] leading-[1] font-bold tracking-[-0.03em] md:col-span-3">Visit</h2>
      <div class="col-span-4 mt-8 border-t-2 border-ink pt-4 md:col-span-3 md:mt-0">
        <h3 class="text-[15px] font-bold">Opening hours</h3>
        <dl class="mt-3 text-lg leading-[1.3] font-medium">
          <div class="flex justify-between border-t border-line py-2"><dt>Monday</dt><dd class="text-muted">Closed</dd></div>
          <div class="flex justify-between border-t border-line py-2"><dt>Tue, Wed, Fri</dt><dd>12.00–18.00</dd></div>
          <div class="flex justify-between border-t border-line py-2"><dt>Thursday</dt><dd>12.00–20.00</dd></div>
          <div class="flex justify-between border-t border-line py-2"><dt>Sat, Sun</dt><dd>11.00–17.00</dd></div>
        </dl>
        <p class="mt-3 text-[15px] font-medium text-muted">Easter and Whitsun as Sunday. Closed on 1 August.</p>
      </div>
      <div class="col-span-4 mt-8 border-t-2 border-ink pt-4 md:col-span-3 md:mt-0">
        <h3 class="text-[15px] font-bold">Admission</h3>
        <dl class="mt-3 text-lg leading-[1.3] font-medium">
          <div class="flex justify-between border-t border-line py-2"><dt>Adults</dt><dd>CHF 14.00</dd></div>
          <div class="flex justify-between border-t border-line py-2"><dt>Students, AHV/IV</dt><dd>CHF 9.00</dd></div>
          <div class="flex justify-between border-t border-line py-2"><dt>Under 16</dt><dd>Free</dd></div>
          <div class="flex justify-between border-t border-line py-2"><dt>Thursday from 17.00</dt><dd>Free</dd></div>
        </dl>
        <p class="mt-3 text-[15px] font-medium text-muted">One ticket admits to both halls and the reading room.</p>
      </div>
      <div class="col-span-4 mt-8 border-t-2 border-ink pt-4 md:col-span-3 md:mt-0">
        <h3 class="text-[15px] font-bold">Address</h3>
        <p class="mt-3 text-lg leading-[1.3] font-medium">Kunsthalle Aarberg<br />Ländtestrasse 9<br />3270 Aarberg</p>
        <p class="mt-3 text-[15px] font-medium text-muted">Seven minutes on foot from the station. Bus 74 to Ländte.</p>
        <form class="mt-6">
          <label for="raster-mail" class="text-[15px] font-bold">Programme by e-mail</label>
          <div class="mt-2 flex border-2 border-ink">
            <input id="raster-mail" type="email" placeholder="name@example.ch" class="min-w-0 flex-1 bg-paper px-3 py-2 text-[15px] font-medium text-ink placeholder:text-muted" />
            <button class="bg-ink px-4 text-[15px] font-bold text-paper">Send</button>
          </div>
        </form>
      </div>
    </section>
  </main>

  <footer data-name="Footer" class="mt-20 grid grid-cols-4 gap-x-4 border-t-2 border-ink px-4 pt-4 pb-10 text-[13px] leading-[1.35] font-medium text-muted md:mt-28 md:grid-cols-12 md:gap-x-6 md:px-16">
    <p class="col-span-4 font-bold text-ink md:col-span-3">Kunsthalle Aarberg</p>
    <p class="col-span-4 mt-2 md:col-span-6 md:mt-0">Beton. is supported by the municipality of Aarberg, the Stiftung Bärenmatt and the Society of Plateau Engineers. Photographs by the cantonal building archive.</p>
    <p class="col-span-4 mt-2 md:col-span-3 md:mt-0">Next: Glas. 9.10.2027–9.1.2028</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
