import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Cormorant:ital,wght@0,400;0,500;1,400&family=Nunito+Sans:wght@300;400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.955 0.02 70);
  --color-surface: oklch(0.915 0.03 65);
  --color-ink: oklch(0.32 0.03 45);
  --color-muted: oklch(0.5 0.03 50);
  --color-line: oklch(0.84 0.03 65);
  --color-brand: oklch(0.55 0.08 40);
  --color-brand-ink: oklch(0.97 0.015 70);
  --color-sage: oklch(0.75 0.04 140);
  --color-clay: oklch(0.72 0.07 45);
  --font-display: "Cormorant", Georgia, serif;
  --font-body: "Nunito Sans", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.24 0.02 45);
  --color-surface: oklch(0.29 0.025 45);
  --color-ink: oklch(0.93 0.02 70);
  --color-muted: oklch(0.74 0.025 65);
  --color-line: oklch(0.38 0.025 45);
}
`;

const guidance = `Do
- Sand, clay and sage; arches are the signature shape (rounded-t-full) for pictures and panels.
- Headlines in the soft display serif, light, often italic for one word; body in a light sans at 17 px with generous leading.
- Slow rhythm: one idea per section, wide margins, few words.
- Class times as quiet rows: time, name, teacher, places left as words ("three places").
- Buttons outlined in clay, rounded-full; filled only once.
- Working pages: fields are rounded-xl sand boxes with a light label above; tables are classes by time, one hairline per row; a page heading stays under 56 px.
Never
- Bright greens, stock-photo smiles, exclamation marks or urgency.`;

const sample = `<!doctype html>
<title>Ebb — a yoga house by the sea</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body font-light text-[17px] text-ink">
  <header data-name="Header" class="flex items-center justify-between px-6 py-8 lg:px-20"><p class="font-display text-[30px] italic">ebb</p><nav class="hidden gap-10 text-[15px] md:flex"><a>Classes</a><a>Retreats</a><a>The house</a></nav><a class="rounded-full border border-brand px-6 py-2.5 text-[15px]">Book a class</a></header>
  <section data-name="Hero" class="grid items-end gap-12 px-6 py-12 lg:grid-cols-12 lg:px-20 lg:py-20">
    <div class="lg:col-span-6"><h1 class="font-display text-[56px] leading-[1.02] font-normal lg:text-[96px]">Move with the <i>tide</i>, not the clock</h1><p class="mt-6 max-w-[34ch] leading-[1.8] text-muted">Small classes in an old net loft above the harbour. Twelve mats, wool blankets, the sound of rigging.</p></div>
    <div class="relative h-[460px] rounded-t-full bg-clay lg:col-span-4 lg:col-start-8" aria-label="An arch of warm clay with a sage hill inside"><div class="absolute inset-x-10 bottom-0 h-1/3 rounded-t-full bg-sage"></div></div>
  </section>
  <section data-name="This week" class="mx-6 mb-20 lg:mx-20">
    <h2 class="font-display text-[36px]">This week</h2>
    <ul class="mt-6 border-t border-line">${[
      ["Mon 07:00", "Slow flow", "Iris", "three places"],
      ["Tue 18:30", "Yin and breath", "Tomás", "full"],
      ["Thu 07:00", "Slow flow", "Iris", "seven places"],
      ["Sat 09:30", "Long practice, 2 hours", "Iris and Tomás", "two places"],
    ]
      .map(
        ([time, name, who, left]) =>
          `<li class="grid grid-cols-[8rem_1fr_auto] items-baseline gap-6 border-b border-line py-5"><span class="text-muted">${time}</span><span><span class="font-display text-[24px]">${name}</span> <span class="text-muted">with ${who}</span></span><span class="text-[15px] ${left === "full" ? "text-muted" : ""}">${left}</span></li>`,
      )
      .join("")}</ul>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
