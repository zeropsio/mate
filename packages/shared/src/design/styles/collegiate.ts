import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Graduate&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Barlow:wght@500;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.96 0.015 85);
  --color-surface: oklch(0.92 0.025 85);
  --color-ink: oklch(0.24 0.02 30);
  --color-muted: oklch(0.47 0.02 30);
  --color-line: oklch(0.82 0.03 80);
  --color-brand: oklch(0.38 0.12 20);
  --color-brand-ink: oklch(0.96 0.015 85);
  --color-gold: oklch(0.75 0.12 80);
  --font-display: "Graduate", Georgia, serif;
  --font-body: "Libre Baskerville", Georgia, serif;
  --font-label: "Barlow", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.03 20);
  --color-surface: oklch(0.26 0.05 20);
  --color-ink: oklch(0.94 0.02 85);
  --color-muted: oklch(0.74 0.02 80);
  --color-line: oklch(0.36 0.04 20);
  --color-brand: oklch(0.7 0.11 75);
  --color-brand-ink: oklch(0.2 0.03 20);
}
`;

const guidance = `Do
- An old college: maroon and gold on cream, a crest (a shield drawn in SVG, with a motto ribbon) beside the name, the varsity slab for headings in capitals.
- Body in Baskerville at 17 to 18 px; labels in a sturdy sans, uppercase, 13 px, tracked.
- Year and founding dates matter: "Founded 1824", matriculation years, term names (Michaelmas, Lent, Easter) and weeks of term.
- Stripes of maroon and gold, like a scarf, divide the page (a 12 px band of four stripes).
- The buildings and the river are the pictures: a gatehouse, a quad, a bumps chart of the boat races.
- Notices as pinned cards with a gold top edge.
- Working pages: forms are cream fields with a 1 px line border and a label above in the sans; tables have a brand head row with brand-ink labels and Baskerville figures; a page heading stays under 48 px.
Never
- Bright modern colours, rounded friendly shapes, or emoji.`;

const crest = `<svg viewBox="0 0 120 120" class="h-24 w-auto" role="img" aria-label="College crest: a maroon shield with a gold chevron and three gold books, over a ribbon reading Lux et labor"><path d="M20 8 H100 V54 C100 82 78 98 60 104 C42 98 20 82 20 54 Z" class="fill-brand stroke-gold" stroke-width="4"/><path d="M24 60 L60 32 L96 60 L96 72 L60 44 L24 72 Z" class="fill-gold"/><g class="fill-gold"><rect x="34" y="18" width="14" height="12" rx="1"/><rect x="72" y="18" width="14" height="12" rx="1"/><rect x="53" y="70" width="14" height="12" rx="1"/></g><g class="stroke-brand" stroke-width="1.5"><path d="M41 18 V30 M79 18 V30 M60 70 V82"/></g><path d="M6 100 Q60 122 114 100 L110 112 Q60 132 10 112 Z" class="fill-paper stroke-gold" stroke-width="2"/><text x="60" y="114" text-anchor="middle" class="fill-brand font-label text-[9px] font-semibold tracking-[0.2em]">LUX ET LABOR</text></svg>`;
const scarf = `<div class="flex h-3" aria-hidden="true"><i class="flex-1 bg-brand"></i><i class="flex-1 bg-gold"></i><i class="flex-1 bg-brand"></i><i class="flex-1 bg-gold"></i></div>`;

const gate = `<svg viewBox="0 0 640 420" class="w-full" role="img" aria-label="The Great Gate: a gatehouse of two crenellated towers with a clock over the arch, the lawn of the quad in front">
  <rect x="0" y="330" width="640" height="90" class="fill-gold/25"/>
  <path d="M0 330 L320 380 L640 330 M320 380 V420" class="stroke-paper" stroke-width="10" fill="none"/>
  <rect x="60" y="150" width="520" height="180" class="fill-surface stroke-ink/30" stroke-width="2"/>
  <g class="fill-surface stroke-ink/30" stroke-width="2"><rect x="200" y="60" width="80" height="270"/><rect x="360" y="60" width="80" height="270"/><rect x="280" y="110" width="80" height="220"/></g>
  <g class="fill-surface stroke-ink/30" stroke-width="2"><path d="M200 60 v-16 h16 v16 h16 v-16 h16 v16 h16 v-16 h16 v16"/><path d="M360 60 v-16 h16 v16 h16 v-16 h16 v16 h16 v-16 h16 v16"/></g>
  <path d="M296 330 V250 Q320 214 344 250 V330 Z" class="fill-ink/80"/>
  <circle cx="320" cy="160" r="26" class="fill-paper stroke-gold" stroke-width="5"/>
  <path d="M320 160 V142 M320 160 L332 168" class="stroke-ink" stroke-width="3" stroke-linecap="round"/>
  <g class="fill-ink/60"><path d="M224 110 v-24 q16 -16 32 0 v24 z"/><path d="M384 110 v-24 q16 -16 32 0 v24 z"/><path d="M224 200 v-24 q16 -16 32 0 v24 z"/><path d="M384 200 v-24 q16 -16 32 0 v24 z"/></g>
  <g class="fill-ink/40"><rect x="90" y="190" width="22" height="40"/><rect x="134" y="190" width="22" height="40"/><rect x="484" y="190" width="22" height="40"/><rect x="528" y="190" width="22" height="40"/><rect x="90" y="260" width="22" height="40"/><rect x="134" y="260" width="22" height="40"/><rect x="484" y="260" width="22" height="40"/><rect x="528" y="260" width="22" height="40"/></g>
  <rect x="236" y="26" width="8" height="18" class="fill-ink/60"/><path d="M244 26 h22 l-6 6 l6 6 h-22 z" class="fill-brand"/>
</svg>`;

const crews = [
  ["Trinity Hall I", "M20 30 L140 30 L180 70 L300 70 L340 70 L460 70 L500 110 L620 110"],
  ["St Aldric's I", "M20 70 L140 70 L180 30 L300 30 L340 30 L460 30 L500 30 L620 30"],
  ["Pembroke I", "M20 110 L140 110 L180 110 L300 110 L340 150 L460 150 L500 150 L620 150"],
  ["Downing I", "M20 150 L140 150 L180 150 L300 150 L340 110 L460 110 L500 70 L620 70"],
  ["Emmanuel II", "M20 190 L140 190 L180 190 L300 190 L340 190 L460 190 L500 190 L620 190"],
];
const bumps = `<svg viewBox="0 0 760 220" class="w-full" role="img" aria-label="Bumps chart of the first division over four days: St Aldric's I rose from second to head of the river on the first day and held it">
  <g class="stroke-line" stroke-width="1">${[20, 160, 320, 480, 620].map((x) => `<path d="M${x} 16 V204"/>`).join("")}</g>
  <g class="font-label text-[12px] font-semibold tracking-[0.15em] fill-muted">${["TUE", "WED", "THU", "FRI"].map((day, i) => `<text x="${90 + i * 160}" y="12" text-anchor="middle">${day}</text>`).join("")}</g>
  ${crews.map(([name, d]) => `<path d="${d}" class="${name === "St Aldric's I" ? "stroke-brand" : "stroke-ink/35"}" stroke-width="${name === "St Aldric's I" ? 5 : 2}" fill="none"/>`).join("")}
  <g class="font-body text-[13px]">${crews.map(([name], i) => `<text x="632" y="${[114, 34, 154, 74, 194][i]}" class="${name === "St Aldric's I" ? "fill-brand font-bold" : "fill-ink"}">${name}</text>`).join("")}</g>
</svg>`;

const week = (n: string, chapel: string, hall: string, river: string, here = false) =>
  `<tr class="${here ? "bg-gold/25" : ""}"><td class="py-3 pr-4 font-label text-[13px] font-semibold tracking-[0.15em] uppercase">${n}</td><td class="py-3 pr-4">${chapel}</td><td class="py-3 pr-4">${hall}</td><td class="py-3">${river}</td></tr>`;

const sample = `<!doctype html>
<title>St Aldric's College — Lent term</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[18px] text-ink">
  <header data-name="Header" class="flex flex-wrap items-center justify-between gap-6 px-6 py-6 lg:px-16">
    <div class="flex items-center gap-6">${crest}<div><p class="font-display text-[32px] leading-none lg:text-[44px]">St Aldric's College</p><p class="mt-2 font-label text-[13px] tracking-[0.2em] text-muted uppercase">Founded 1824 · Lent term 2028, week 4</p></div></div>
    <nav class="flex flex-wrap gap-6 font-label text-[13px] font-semibold tracking-[0.18em] uppercase"><a>The college</a><a>Term</a><a>Boat club</a><a>Old members</a></nav>
  </header>
  ${scarf}

  <section data-name="Gate" class="grid items-center gap-10 px-6 py-14 lg:grid-cols-[3fr_2fr] lg:px-16">
    ${gate}
    <div>
      <h1 class="font-display text-[36px] leading-tight text-brand lg:text-[44px]">Welcome back</h1>
      <p class="mt-5 max-w-[46ch] leading-[1.8]">The bells ring at eight for chapel and at seven for dinner in Hall. The library stays open until two in the morning through the eighth week, and the boathouse lights go on at six for the Lent bumps crews.</p>
      <p class="mt-6 italic">— Dr Helen Achterberg, Master</p>
    </div>
  </section>

  <section data-name="Term" class="grid grid-cols-1 gap-10 border-t border-line px-6 py-14 lg:grid-cols-3 lg:px-16">
    <div class="lg:col-span-2">
      <h2 class="font-display text-[28px]">The weeks of Lent</h2>
      <div class="mt-6 overflow-x-auto"><table class="w-full min-w-[560px] text-left text-[16px]">
        <thead class="bg-brand text-brand-ink"><tr class="font-label text-[12px] tracking-[0.18em] uppercase"><th class="py-2.5 pr-4 pl-3 font-semibold">Week</th><th class="py-2.5 pr-4 font-semibold">Chapel</th><th class="py-2.5 pr-4 font-semibold">Hall</th><th class="py-2.5 font-semibold">River</th></tr></thead>
        <tbody class="divide-y divide-line [&_td:first-child]:pl-3">
          ${week("Week 3", "Evensong, the Brahms Requiem", "Burns supper, kilts optional", "Training, Ditton corner")}
          ${week("Week 4", "Choral eucharist", "Formal Hall, gowns", "Bumps, Tuesday to Friday", true)}
          ${week("Week 5", "Compline by candlelight", "Old members' dinner", "Rest week")}
          ${week("Week 6", "Evensong", "Pancakes in the buttery", "Fairbairn cup")}
        </tbody>
      </table></div>
    </div>
    <aside data-name="Notices" class="grid content-start gap-5">
      ${[
        [
          "Formal Hall",
          "Thursday at 19:30, gowns, guests welcome; sign in at the porters' lodge by noon.",
        ],
        ["Library", "The new reading room in the old stables opens on Monday, 40 desks."],
        ["Lost in the quad", "A blue scarf, college stripes. With the porters."],
      ]
        .map(
          ([title, text]) =>
            `<article class="border-t-4 border-gold bg-surface p-5"><h3 class="font-label text-[13px] font-semibold tracking-[0.15em] uppercase">${title}</h3><p class="mt-1 text-[16px] leading-relaxed">${text}</p></article>`,
        )
        .join("")}
    </aside>
  </section>

  <section data-name="Bumps" class="bg-surface px-6 py-14 lg:px-16">
    <div class="flex flex-wrap items-baseline justify-between gap-4"><h2 class="font-display text-[28px]">Head of the river</h2><p class="font-label text-[13px] tracking-[0.18em] text-muted uppercase">Lent bumps 2028 · first division</p></div>
    <div class="mt-8 max-w-4xl">${bumps}</div>
    <p class="mt-6 max-w-[60ch] leading-[1.8]">The first boat bumped Trinity Hall at Grassy on the first day and rowed over three times. Blades for all nine; the oar will hang in the buttery.</p>
  </section>

  <section data-name="Reunion" class="grid gap-10 px-6 py-14 lg:grid-cols-[2fr_3fr] lg:px-16">
    <div><h2 class="font-display text-[28px]">Old members' dinner</h2><p class="mt-4 leading-[1.8]">Saturday of week 5, in Hall. Matriculated in a year ending in 8? This one is yours.</p></div>
    <form class="grid gap-5 border border-line bg-surface p-6 sm:grid-cols-2">
      <label class="flex flex-col gap-1.5 font-label text-[13px] font-semibold tracking-[0.15em] uppercase">Name<input class="border border-line bg-paper px-3 py-2 font-body text-[16px] tracking-normal normal-case" value="Tom Ashworth" /></label>
      <label class="flex flex-col gap-1.5 font-label text-[13px] font-semibold tracking-[0.15em] uppercase">Matriculated<select class="border border-line bg-paper px-3 py-2 font-body text-[16px] tracking-normal normal-case"><option>1998</option><option>2008</option><option>2018</option></select></label>
      <fieldset class="sm:col-span-2"><legend class="font-label text-[13px] font-semibold tracking-[0.15em] uppercase">Dinner</legend><div class="mt-2 flex flex-wrap gap-6 text-[16px]"><label class="flex items-center gap-2"><input type="radio" name="d" checked /> Venison</label><label class="flex items-center gap-2"><input type="radio" name="d" /> Mushroom wellington</label></div></fieldset>
      <button class="bg-brand px-6 py-3 font-label text-[13px] font-semibold tracking-[0.2em] text-brand-ink uppercase sm:justify-self-start">Reply to the Bursar</button>
    </form>
  </section>
  ${scarf}
  <footer data-name="Footer" class="flex flex-wrap justify-between gap-4 px-6 py-8 font-label text-[13px] tracking-[0.15em] text-muted uppercase lg:px-16"><p>St Aldric's College · Trumpington Street</p><p>Porters' lodge open day and night</p></footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
