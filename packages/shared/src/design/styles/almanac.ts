import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Alegreya:ital,wght@0,400;0,700;1,400&family=Alegreya+SC:wght@500;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.93 0.035 82);
  --color-surface: oklch(0.89 0.045 80);
  --color-ink: oklch(0.26 0.03 55);
  --color-muted: oklch(0.47 0.035 60);
  --color-line: oklch(0.26 0.03 55);
  --color-brand: oklch(0.545 0.13 62);
  --color-brand-ink: oklch(0.96 0.03 85);
  --color-leaf: oklch(0.5 0.08 140);
  --font-display: "Alegreya SC", Georgia, serif;
  --font-body: "Alegreya", Georgia, serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.22 0.025 60);
  --color-surface: oklch(0.27 0.03 60);
  --color-ink: oklch(0.9 0.035 82);
  --color-muted: oklch(0.7 0.035 80);
  --color-line: oklch(0.9 0.035 82);
  --color-brand: oklch(0.74 0.13 68);
  --color-brand-ink: oklch(0.22 0.025 60);
  --color-leaf: oklch(0.72 0.09 140);
}
`;

const guidance = `Do
- Two inks on almanac paper: ink and ochre, with a leaf green only for planting. Boxes with a double rule (border-double, 3 to 4 px).
- Small caps for every heading and label; body in the humanist serif, 17 to 18 px.
- Tables of days are the content: weekday, date, sunrise, sunset, moon, and one line of advice.
- Moons drawn as circles with a shadow circle over them (CSS), never emoji.
- A saying in italic closes each box: country wisdom, short.
- Columns like a printed page: three narrow ones, rules between.
- Working pages: fields sit in a double-ruled box with small-caps labels; tables are the almanac's own (small-caps heads, a rule under them, a line per row); a page heading stays under 48 px.
Never
- Photographs, shadows, rounded corners or sans serif.
- Bright colours; the ochre is the only warm.`;

const moon = (light: number) =>
  `<span class="relative inline-block size-4 overflow-hidden rounded-full bg-ink align-[-3px]" aria-hidden="true"><i class="absolute inset-0 rounded-full bg-paper" style="translate:${light}% 0"></i></span>`;

const day = (
  weekday: string,
  date: number,
  rise: string,
  set: string,
  light: number,
  advice: string,
) =>
  `<tr class="border-b border-line/30"><td class="py-1.5 font-display text-[13px]">${weekday}</td><td class="tabular-nums">${date}</td><td class="tabular-nums">${rise}</td><td class="tabular-nums">${set}</td><td>${moon(light)}</td><td class="italic text-muted">${advice}</td></tr>`;

const sample = `<!doctype html>
<title>The Fenland Almanac — March</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[17px] text-ink">
  <header data-name="Title" class="mx-5 mt-8 border-y-4 border-double border-line py-6 text-center lg:mx-16">
    <p class="font-display text-[14px] tracking-[0.2em]">For the year of our harvest 2028 · Being the 61st edition</p>
    <h1 class="mt-2 font-display text-[48px] leading-none font-bold lg:text-[88px]">The Fenland Almanac</h1>
    <p class="mt-3 italic text-muted">Weather, sowing, tides and the moon, for gardeners, growers and the curious</p>
  </header>

  <main class="mx-5 mt-8 grid gap-8 pb-16 lg:mx-16 lg:grid-cols-3 lg:gap-0 lg:divide-x lg:divide-line">
    <section data-name="March" class="lg:col-span-2 lg:pr-8">
      <h2 class="font-display text-[28px] text-brand">March · the Lengthening Month</h2>
      <table class="mt-4 w-full text-left text-[16px]">
        <thead class="border-b-4 border-double border-line font-display text-[12px] tracking-[0.1em]"><tr><th class="pb-1.5">Day</th><th>Date</th><th>Rises</th><th>Sets</th><th>Moon</th><th>To do</th></tr></thead>
        <tbody>
          ${day("Sat", 4, "6:41", "17:54", 100, "Lift and divide rhubarb")}
          ${day("Sun", 5, "6:39", "17:56", 70, "Rest; mend the fork handle")}
          ${day("Mon", 6, "6:36", "17:58", 40, "Sow broad beans under glass")}
          ${day("Tue", 7, "6:34", "18:00", 0, "New moon: sow nothing above ground")}
          ${day("Wed", 8, "6:32", "18:01", -40, "Plant early potatoes, chitted")}
          ${day("Thu", 9, "6:29", "18:03", -70, "Prune roses before the sap")}
          ${day("Fri", 10, "6:27", "18:05", -100, "First mowing, blades high")}
        </tbody>
      </table>
      <p class="mt-4 italic">If March comes in like a lion, keep your seed potatoes in the shed a week longer.</p>
    </section>
    <aside data-name="Sowing" class="flex flex-col gap-8 lg:pl-8">
      <div class="border-4 border-double border-line p-5">
        <h2 class="font-display text-[20px]">Sow now</h2>
        <ul class="mt-3 grid gap-1.5"><li><span class="text-leaf">❧</span> Broad beans · ‘Aquadulce’</li><li><span class="text-leaf">❧</span> Parsnips, in a mild week</li><li><span class="text-leaf">❧</span> Sweet peas, deep pots</li><li><span class="text-leaf">❧</span> Onion sets, tips showing</li></ul>
      </div>
      <div class="border-4 border-double border-line p-5">
        <h2 class="font-display text-[20px]">Tides at King’s Lynn</h2>
        <p class="mt-2 tabular-nums">High 04:12 and 16:38 · springs on the 8th, 6.9 m</p>
        <p class="mt-3 italic text-muted">A spring tide and a west wind fill the cellars.</p>
      </div>
    </aside>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
