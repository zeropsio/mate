import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Epilogue:wght@400;500;700;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.91 0.012 85);
  --color-surface: oklch(0.95 0.01 85);
  --color-ink: oklch(0.2 0.01 60);
  --color-muted: oklch(0.4 0.012 60);
  --color-line: oklch(0.2 0.01 60);
  --color-brand: oklch(0.49 0.16 33);
  --color-brand-ink: oklch(0.97 0.01 85);
  --color-blue: oklch(0.45 0.07 250);
  --color-blue-ink: oklch(0.97 0.01 85);
  --color-ochre: oklch(0.6 0.12 78);
  --color-ochre-ink: oklch(0.2 0.01 60);
  --font-display: "Epilogue", system-ui, sans-serif;
  --font-body: "Epilogue", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.25 0.025 250);
  --color-surface: oklch(0.3 0.028 250);
  --color-ink: oklch(0.94 0.012 85);
  --color-muted: oklch(0.78 0.015 85);
  --color-line: oklch(0.94 0.012 85);
  --color-brand: oklch(0.7 0.15 36);
  --color-brand-ink: oklch(0.2 0.02 250);
  --color-blue: oklch(0.74 0.09 235);
  --color-blue-ink: oklch(0.2 0.02 250);
  --color-ochre: oklch(0.82 0.13 85);
  --color-ochre-ink: oklch(0.2 0.02 250);
}
`;

const guidance = `Do
- Show a quantity as a row of identical flat pictograms, each standing for a stated round amount ("each figure 1,000 people"). More is more pictures, never a bigger picture; round to whole pictures and say the true count in figures at the row's end.
- Pictograms are one flat colour, no outline, no shading: drawn once as an SVG symbol with fill currentColor and repeated with use. One picture per kind of thing (a person, a ship, a loaf, a house), about 28 to 38 px wide, 4 px apart, with a wider gap after every fifth so a row counts at a glance.
- Rows read left to right from a label column in the grotesque, 15 px bold; a year or a place is the label. Compare two years by mirroring: one grows left from a centre column of labels, the other right.
- Four flat colours and no more: brick red, slate blue, ochre and black on warm grey paper. A colour means one thing on the whole page (an age band, a trade) and a key of small squares says which. Ochre is for pictures only, never for text.
- A panel has no box: a 6 px black rule above its title, then its content on the paper. Rows are divided by 1 px black rules. Corners are square.
- Type is Epilogue: a statement as the title, 800 weight, 40 to 52 px ("The town has tripled and grown older"), labels 13 px bold capitals with 0.08em tracking, figures tabular.
- Working pages: tables are three-rule tables (6 px above the head, 1 px under it, 1 px under each row) with numbers right-aligned; fields are 2 px black boxes with a bold label above; the one action is a flat brick-red rectangle; a dashboard is rows of pictograms first, figures second, and a line or bar chart only where counting would need more than 25 pictures.
Never
- A pictogram scaled to show a larger amount, part-pictures finer than a half, gradients, shadows, rounded cards, pie charts or icons used as decoration beside headings.`;

const SYMBOLS = `<svg class="absolute h-0 w-0" aria-hidden="true"><defs><symbol id="pictogram-person" viewBox="0 0 24 44"><circle cx="12" cy="5.5" r="5.5" fill="currentColor"/><path d="M3 13h18v17h-3.2v14h-4.6V31h-2.4v13H6.2V30H3z" fill="currentColor"/></symbol><symbol id="pictogram-ship" viewBox="0 0 44 30"><path d="M1 19h42l-6 10H8zM12 12h17v6H12zM17 3h6v8h-6zM33 7h2.5v11H33z" fill="currentColor"/></symbol><symbol id="pictogram-loaf" viewBox="0 0 40 26"><path d="M2 13C2 4 12 2 20 2s18 2 18 11v11H2z" fill="currentColor"/><path d="m12 6 4 7M19 5l4 7M26 6l4 7" fill="none" stroke-width="2.2" stroke="var(--color-paper)"/></symbol><symbol id="pictogram-cog" viewBox="0 0 30 30"><path d="M12 0h6v7h-6z" transform="rotate(0 15 15)" fill="currentColor"/><path d="M12 0h6v7h-6z" transform="rotate(45 15 15)" fill="currentColor"/><path d="M12 0h6v7h-6z" transform="rotate(90 15 15)" fill="currentColor"/><path d="M12 0h6v7h-6z" transform="rotate(135 15 15)" fill="currentColor"/><path d="M12 0h6v7h-6z" transform="rotate(180 15 15)" fill="currentColor"/><path d="M12 0h6v7h-6z" transform="rotate(225 15 15)" fill="currentColor"/><path d="M12 0h6v7h-6z" transform="rotate(270 15 15)" fill="currentColor"/><path d="M12 0h6v7h-6z" transform="rotate(315 15 15)" fill="currentColor"/><circle cx="15" cy="15" r="11" fill="currentColor"/><circle cx="15" cy="15" r="4.2" fill="var(--color-paper)"/></symbol><symbol id="pictogram-book" viewBox="0 0 36 28"><path d="M1 5c5-2.6 10.5-2.6 15.5 0v20C11.5 22.6 6 22.6 1 25zM19.5 5c5-2.6 10.5-2.6 15.5 0v20c-5-2.4-10.5-2.4-15.5 0z" fill="currentColor"/></symbol><symbol id="pictogram-house" viewBox="0 0 30 30"><path d="M15 2 29 14h-3v14H4V14H1zM21 3h4v6.5l-4-3.4z" fill="currentColor"/><path d="M12.5 19h5v9h-5z" fill="var(--color-paper)"/></symbol></defs></svg>`;

type Run = readonly [count: number, tone: string];

/** A row of identical pictograms, a wider gap after every fifth; `runs` colours them in order. */
const figures = (symbol: string, size: string, runs: ReadonlyArray<Run>, reverse = false) =>
  `<span class="flex flex-wrap items-end gap-x-[4px] gap-y-2${reverse ? " lg:flex-row-reverse" : ""}" aria-hidden="true">${runs
    .flatMap(([count, tone]) => Array.from({ length: count }, () => tone))
    .map(
      (tone, index) =>
        `<svg class="${size} ${tone}"><use href="#pictogram-${symbol}"/></svg>${index % 5 === 4 ? '<i class="w-1.5"></i>' : ""}`,
    )
    .join("")}</span>`;

const PERSON = "h-[44px] w-[24px] lg:h-[73px] lg:w-[40px]";

const census = (year: string, total: string, young: number, working: number, old: number) =>
  `<div class="grid items-end gap-x-6 gap-y-2 border-t border-line py-4 sm:grid-cols-[7rem_1fr]"><p><span class="block text-[30px] lg:text-[36px] leading-none font-extrabold tabular-nums">${year}</span><span class="mt-1 block text-[13px] font-bold tabular-nums text-muted">${total} people</span></p>${figures(
    "person",
    PERSON,
    [
      [young, "text-ochre"],
      [working, "text-brand"],
      [old, "text-ink"],
    ],
  )}</div>`;

const trade = (
  name: string,
  symbol: string,
  size: string,
  tone: string,
  then: number,
  now: number,
) =>
  `<div class="grid items-center gap-x-6 gap-y-2 border-t border-line py-3.5 lg:grid-cols-[1fr_10rem_1fr]"><p class="text-[15px] leading-tight font-bold lg:order-2 lg:text-center">${name}</p><div class="flex items-center gap-3 lg:order-1 lg:flex-row-reverse"><span class="w-9 text-[13px] font-bold text-muted lg:hidden">1976</span>${figures(symbol, size, [[then, tone]], true)}<span class="text-[13px] font-bold tabular-nums text-muted">${(then * 200).toLocaleString("en-GB")}</span></div><div class="flex items-center gap-3 lg:order-3"><span class="w-9 text-[13px] font-bold text-muted lg:hidden">2026</span>${figures(symbol, size, [[now, tone]])}<span class="text-[13px] font-bold tabular-nums text-muted">${(now * 200).toLocaleString("en-GB")}</span></div></div>`;

const decade = (name: string, coop: number, owned: number) =>
  `<div class="grid items-end gap-x-6 gap-y-2 border-t border-line py-3 sm:grid-cols-[5rem_1fr_3.5rem]"><p class="text-[18px] leading-none font-extrabold">${name}</p>${figures(
    "house",
    "h-[30px] w-[30px]",
    [
      [coop, "text-brand"],
      [owned, "text-blue"],
    ],
  )}<p class="text-[13px] font-bold tabular-nums text-muted sm:text-right">${((coop + owned) * 50).toLocaleString("en-GB")}</p></div>`;

const key = (tone: string, label: string) =>
  `<span class="inline-flex items-center gap-2"><i class="block size-3.5 ${tone}"></i>${label}</span>`;

const count = (place: string, people: string, jobs: string, homes: string, share: string) =>
  `<tr class="border-b border-line"><th class="py-2 pr-3 text-left font-medium">${place}</th><td class="py-2 pl-2 text-right">${people}</td><td class="py-2 pl-2 text-right">${jobs}</td><td class="py-2 pl-2 text-right">${homes}</td><td class="py-2 pl-2 text-right">${share}</td></tr>`;

const sample = `<!doctype html>
<title>People and work</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  ${SYMBOLS}
  <header data-name="Header" class="border-b-[6px] border-line">
    <div class="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-8 gap-y-2 px-5 py-4 lg:px-8">
      <p class="text-[18px] leading-none font-extrabold">Fernwood Yearbook <span class="text-brand">2026</span></p>
      <nav class="flex flex-wrap gap-x-6 gap-y-1 text-[15px] font-medium"><a class="border-b-[3px] border-line font-bold">People and work</a><a>Homes</a><a>Harbour</a><a>Schools</a><a>Money</a></nav>
      <p class="text-[13px] font-bold tracking-[0.08em] uppercase">Sheet 3 of 12</p>
    </div>
  </header>

  <main class="mx-auto max-w-[1240px] px-5 lg:px-8">
    <section data-name="People" class="pt-8 pb-10 lg:pt-10">
      <div class="grid gap-x-12 gap-y-6 lg:grid-cols-[1fr_19rem]">
        <div>
          <p class="text-[13px] font-bold tracking-[0.08em] text-brand uppercase">Who lives here</p>
          <h1 class="mt-2 text-[36px] leading-[1.04] font-extrabold tracking-[-0.01em] lg:text-[52px]">The town has tripled <br class="hidden lg:block" />in a hundred years, <br class="hidden lg:block" />and grown older</h1>
        </div>
        <div class="border-t-[6px] border-line pt-3 lg:mt-7"><h2 class="text-[18px] leading-tight font-extrabold">Read it by counting</h2><p class="mt-2 text-[15px] leading-[1.45]">Every picture stands for the same amount, so a longer row is simply more. Nothing here is drawn larger to look like more.</p></div>
      </div>
      <p class="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px] font-medium"><span class="inline-flex items-end gap-2 font-bold"><svg class="h-[29px] w-[16px] text-ink" aria-hidden="true"><use href="#pictogram-person"/></svg>Each figure is 1,000 people</span>${key("bg-ochre", "Under 16")}${key("bg-brand", "16 to 64")}${key("bg-ink", "65 and over")}</p>
      <div class="mt-4 border-b border-line">
        ${census("1926", "7,000", 3, 3, 1)}
        ${census("1976", "14,000", 4, 8, 2)}
        ${census("2026", "22,000", 4, 12, 6)}
      </div>
      <div class="mt-8 grid gap-x-12 gap-y-6 sm:grid-cols-3">
        <div class="border-t-[6px] border-line pt-3"><p class="text-[44px] leading-none font-extrabold tabular-nums">22,000</p><p class="mt-2 text-[15px] leading-[1.45]">people at this spring's count, three times the seven thousand of 1926.</p></div>
        <div class="border-t-[6px] border-line pt-3"><p class="text-[44px] leading-none font-extrabold tabular-nums">1 in 4</p><p class="mt-2 text-[15px] leading-[1.45]">is 65 or over. Fifty years ago, and a hundred years ago, it was one in seven.</p></div>
        <div class="border-t-[6px] border-line pt-3"><p class="text-[44px] leading-none font-extrabold tabular-nums">4,000</p><p class="mt-2 text-[15px] leading-[1.45]">children, the same as in 1976, in a town half as large again.</p></div>
      </div>
    </section>

    <section data-name="Work" class="border-t-[6px] border-line pt-4 pb-10">
      <div class="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <h2 class="text-[28px] leading-tight font-extrabold lg:text-[34px]">The harbour let go of the town, the school took it up</h2>
        <p class="inline-flex items-end gap-2 text-[14px] font-bold"><svg class="h-[18px] w-[26px] text-ink" aria-hidden="true"><use href="#pictogram-ship"/></svg>Each picture is 200 jobs</p>
      </div>
      <div class="mt-5 hidden grid-cols-[1fr_10rem_1fr] gap-x-6 text-[22px] leading-none font-extrabold tabular-nums lg:grid"><p class="text-right">1976</p><p></p><p>2026</p></div>
      <div class="mt-3 border-b border-line">
        ${trade("Harbour and boats", "ship", "h-[25px] w-[36px]", "text-blue", 10, 4)}
        ${trade("Mill and bakeries", "loaf", "h-[22px] w-[34px]", "text-ochre", 4, 6)}
        ${trade("Workshops and yards", "cog", "h-[28px] w-[28px]", "text-brand", 6, 5)}
        ${trade("School, clinic and offices", "book", "h-[23px] w-[29px]", "text-ink", 3, 12)}
      </div>
    </section>

    <section data-name="Homes" class="grid gap-x-12 gap-y-10 pb-14 lg:grid-cols-[1fr_1fr]">
      <div class="border-t-[6px] border-line pt-4">
        <h2 class="text-[24px] leading-tight font-extrabold">Homes built, decade by decade</h2>
        <p class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px] font-medium"><span class="inline-flex items-end gap-2 font-bold"><svg class="size-[20px] text-ink" aria-hidden="true"><use href="#pictogram-house"/></svg>Each house is 50 homes</span>${key("bg-brand", "Let by the housing co-operative")}${key("bg-blue", "Owned")}</p>
        <div class="mt-4 border-b border-line">
          ${decade("1980s", 1, 3)}
          ${decade("1990s", 2, 4)}
          ${decade("2000s", 2, 7)}
          ${decade("2010s", 3, 2)}
          ${decade("2020s", 5, 2)}
        </div>
      </div>
      <div class="grid content-start gap-8">
        <div class="border-t-[6px] border-line pt-4">
          <h2 class="text-[24px] leading-tight font-extrabold">The counts behind the pictures</h2>
          <table class="mt-3 w-full text-[14px] tabular-nums">
            <thead><tr class="border-b border-line text-[12px] tracking-[0.08em] uppercase"><th class="py-2 pr-3 text-left font-bold">Ward</th><th class="py-2 pl-2 text-right font-bold">People</th><th class="py-2 pl-2 text-right font-bold">Jobs</th><th class="py-2 pl-2 text-right font-bold">Homes</th><th class="py-2 pl-2 text-right font-bold">Over 65</th></tr></thead>
            <tbody>
              ${count("Harbour", "6,140", "1,310", "2,790", "31%")}
              ${count("Mill Lane", "5,480", "1,960", "2,310", "22%")}
              ${count("Upper Fernwood", "7,220", "1,540", "2,880", "26%")}
              ${count("The Yards", "3,160", "590", "1,270", "19%")}
              <tr class="font-extrabold"><th class="py-2 pr-3 text-left">Fernwood</th><td class="py-2 pl-2 text-right">22,000</td><td class="py-2 pl-2 text-right">5,400</td><td class="py-2 pl-2 text-right">9,250</td><td class="py-2 pl-2 text-right">26%</td></tr>
            </tbody>
          </table>
        </div>
        <form class="border-t-[6px] border-line pt-4">
          <h2 class="text-[18px] leading-tight font-extrabold">Ask the yearbook office for a count</h2>
          <div class="mt-3 flex flex-wrap items-end gap-3"><label class="grid min-w-[14rem] flex-1 gap-1.5"><span class="text-[12px] font-bold tracking-[0.08em] uppercase">What should we count next year?</span><input class="h-11 min-w-0 border-2 border-line bg-surface px-3 text-[15px]" value="Bicycles at the station, 8 am" /></label><button type="button" class="h-11 bg-brand px-5 text-[15px] font-bold text-brand-ink">Send the question</button></div>
          <p class="mt-2 text-[13px] text-muted">Counted by Ana Reyes and the ward clerks, March 2026. Rounded to whole pictures.</p>
        </form>
      </div>
    </section>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
