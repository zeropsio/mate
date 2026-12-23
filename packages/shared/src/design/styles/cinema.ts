import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600&family=Lora:ital,wght@0,400;1,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.12 0.005 60);
  --color-surface: oklch(0.17 0.008 60);
  --color-ink: oklch(0.93 0.02 85);
  --color-muted: oklch(0.66 0.02 80);
  --color-line: oklch(0.3 0.01 60);
  --color-brand: oklch(0.78 0.11 75);
  --color-brand-ink: oklch(0.12 0.005 60);
  --color-dusk-top: oklch(0.45 0.08 40);
  --color-dusk-low: oklch(0.72 0.13 60);
  --font-display: "Cinzel", Georgia, serif;
  --font-body: "Lora", Georgia, serif;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.95 0.015 85);
  --color-surface: oklch(0.91 0.02 85);
  --color-ink: oklch(0.2 0.01 60);
  --color-muted: oklch(0.45 0.02 60);
  --color-line: oklch(0.82 0.02 80);
  --color-brand: oklch(0.5 0.1 70);
  --color-brand-ink: oklch(0.95 0.015 85);
}
`;

const guidance = `Do
- Night-first, letterboxed: the hero is a 2.39:1 frame between black bars, a golden-hour study (a gradient of dusk with a dark horizon shape).
- Titles as film credits: Cinzel capitals, wide tracking (0.25 to 0.4em), centred, small for roles and large for names.
- Gold for the one action and the laurels of festival selections (drawn as two arcs of leaves around a line of small capitals).
- Body in the italic serif, short: a logline, not a synopsis.
- Showtimes as a quiet grid: day, cinema, times.
- Working pages: fields are hairline boxes on black with a Cinzel label tracked 0.25em; tables are the showtimes rows, date, screen and times right; a working page keeps the letterbox only for the hero.
Never
- Bright colours, sans-serif headings, rounded buttons or more than one gold action per section.`;

const laurel = (text: string) =>
  `<div class="flex items-center gap-3 text-brand"><span class="text-[28px]">❦</span><p class="text-center font-display text-[11px] leading-snug tracking-[0.25em] uppercase">${text}</p><span class="-scale-x-100 text-[28px]">❦</span></div>`;

const sample = `<!doctype html>
<title>THE SALT ROAD — in cinemas 12 May</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <section data-name="Frame" class="bg-[oklch(0_0_0)] py-10">
    <div class="relative mx-auto aspect-[2.39/1] max-w-[1440px] overflow-hidden bg-[linear-gradient(180deg,var(--color-dusk-top),var(--color-dusk-low)_70%,oklch(0.25_0.03_40))]" role="img" aria-label="A lone figure on a salt flat at sunset">
      <div class="absolute inset-x-0 bottom-0 h-[24%] bg-[oklch(0.18_0.02_40)] [clip-path:polygon(0_40%,20%_30%,45%_45%,70%_25%,100%_35%,100%_100%,0_100%)]"></div>
      <div class="absolute bottom-[22%] left-[62%] h-16 w-3 rounded-t-full bg-[oklch(0.1_0.01_40)]"></div>
      <div class="absolute inset-0 grid place-items-center text-center"><div><p class="font-display text-[14px] tracking-[0.4em] uppercase">A film by Leyla Haddad</p><h1 class="mt-4 font-display text-[56px] tracking-[0.25em] lg:text-[104px]">THE SALT ROAD</h1></div></div>
    </div>
  </section>
  <section data-name="About" class="grid items-center gap-10 px-6 py-16 lg:grid-cols-3 lg:px-16">
    <p class="text-[22px] leading-relaxed italic lg:col-span-2">A salt trader walks her father's caravan route one last time, across a desert that is turning into a lake.</p>
    <div class="flex flex-wrap justify-center gap-8">${laurel("Official selection<br/>Venezia 2027")}${laurel("Best cinematography<br/>Karlovy Vary")}</div>
  </section>
  <section data-name="Showtimes" class="mx-6 mb-20 border-t border-line lg:mx-16">${[
    ["Fri 12 May", "Lumière · Screen 1", "18:00 · 20:45"],
    ["Sat 13 May", "Lumière · Screen 1", "15:30 · 18:00 · 20:45"],
    ["Sun 14 May", "The Electric", "17:15"],
  ]
    .map(
      ([day, place, times]) =>
        `<div class="grid grid-cols-[10rem_1fr_auto] items-baseline gap-6 border-b border-line py-5"><span class="font-display text-[14px] tracking-[0.2em] uppercase">${day}</span><span class="text-muted">${place}</span><span class="font-display text-[16px] tracking-[0.15em] text-brand">${times}</span></div>`,
    )
    .join(
      "",
    )}<a class="mt-8 inline-block border border-brand px-8 py-3 font-display text-[13px] tracking-[0.3em] text-brand uppercase">Book tickets</a></section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
