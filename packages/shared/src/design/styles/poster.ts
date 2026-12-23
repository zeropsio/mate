import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@500;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.93 0.2 115);
  --color-surface: oklch(0.88 0.2 115);
  --color-ink: oklch(0.15 0 0);
  --color-muted: oklch(0.32 0.02 115);
  --color-line: oklch(0.15 0 0);
  --color-brand: oklch(0.15 0 0);
  --color-brand-ink: oklch(0.93 0.2 115);
  --font-display: "Anton", Impact, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.15 0 0);
  --color-surface: oklch(0.2 0 0);
  --color-ink: oklch(0.93 0.2 115);
  --color-muted: oklch(0.75 0.12 115);
  --color-line: oklch(0.93 0.2 115);
  --color-brand: oklch(0.93 0.2 115);
  --color-brand-ink: oklch(0.15 0 0);
}
`;

const guidance = `Do
- Type is the image: words so large they run off the page edge (overflow hidden), stacked, set in the condensed face at 160 to 320 px, line height 0.82.
- Two colours only: acid yellow and black; the dark theme swaps them. Bands alternate ground and ink, full width.
- A word that matters is knocked out of a black band, or outlined with a 3 px stroke at 200 px and up, never smaller.
- One small block of facts (when, where, price) in the sans, 14 to 16 px, bold uppercase labels.
- Numbers as pictures: a date or a price can be the biggest thing on the page.
- The foot of a page is a row of tear-off tabs, each with the one thing to remember.
- Working pages: fields are a 3 px black underline with a bold uppercase label, choices are big outlined blocks, the main action a full-width band; tables are rows split by 3 px rules with the condensed face for figures; a page heading stays at 96 px or less.
Never
- Pictures, icons, cards, rounded corners or centred small text.`;

const night = (day: string, weekday: string, title: string, acts: string) =>
  `<article class="border-t-[3px] border-line pt-4"><p class="flex items-baseline justify-between text-[14px] font-extrabold uppercase"><span>${weekday}</span><span>19:00 – late</span></p><p class="mt-4 font-display text-[200px] leading-[0.8] lg:text-[260px]">${day}</p><h3 class="mt-4 font-display text-[40px] leading-[0.9] uppercase">${title}</h3><p class="mt-3 text-[15px] leading-relaxed">${acts}</p></article>`;

const tab = (line: string) =>
  `<p class="flex h-52 items-center justify-center border-l-[3px] border-dashed border-paper text-[14px] font-extrabold whitespace-nowrap uppercase first:border-l-0 [writing-mode:vertical-rl]">${line}</p>`;

const sample = `<!doctype html>
<title>LOUD — a festival of protest songs</title>
<meta name="viewport" content="width=1440" />
<body class="overflow-x-hidden bg-paper font-body text-ink">
  <section data-name="Poster" class="relative overflow-hidden pt-6">
    <div class="flex justify-between px-4 text-[14px] font-extrabold uppercase lg:px-8"><span>Volkshaus · Zürich</span><span>Three nights</span><span>12–14 May 2028</span></div>
    <h1 class="mt-4 font-display uppercase"><span class="block px-4 text-[120px] leading-[0.82] lg:px-6 lg:text-[300px]">Sing it</span><span class="mt-4 block bg-ink py-3 pl-4 text-[120px] leading-[0.82] whitespace-nowrap text-paper lg:pl-6 lg:text-[300px]">louder. louder.</span></h1>
    <p class="max-w-[30ch] px-4 py-8 text-[18px] leading-snug font-extrabold uppercase lg:px-8">Ninety years of songs people sang to change something, sung again by the people of this city.</p>
  </section>

  <section data-name="Facts" class="grid gap-8 bg-ink px-4 py-10 text-paper sm:grid-cols-2 lg:grid-cols-4 lg:px-8">
    <p><b class="block text-[13px] uppercase">What</b>Three nights of protest songs, from the 1930s to last week</p>
    <p><b class="block text-[13px] uppercase">Who</b>22 choirs, 9 bands, one brass section of 60</p>
    <p><b class="block text-[13px] uppercase">Price</b>CHF 25 a night · pay what you can on Sunday</p>
    <a class="self-start bg-paper px-6 py-3 text-[16px] font-extrabold text-ink uppercase lg:justify-self-end">Get tickets</a>
  </section>

  <section data-name="Nights" class="grid gap-10 px-4 py-14 lg:grid-cols-3 lg:px-8">
    ${night("12", "Friday", "The old songs", "Chor der Werktätigen · Ruth Okafor · Brass for Bread play the 1930s and the strikes of '48, with the words handed out at the door.")}
    ${night("13", "Saturday", "The loud night", "Las Hijas · The Picket Line · Faultline Choir. Standing only, the brass of 60 in the balcony.")}
    ${night("14", "Sunday", "Everyone sings", "Kinderchor Wipkingen and anyone who comes. Three songs taught at 18:00, sung at 21:00. Pay what you can.")}
  </section>

  <section data-name="Wall" class="overflow-hidden bg-ink py-10 text-paper">
    <p class="font-display text-[88px] leading-[0.86] whitespace-nowrap uppercase lg:text-[200px]">22 choirs · 9 bands</p>
    <p class="font-display text-[88px] leading-[0.86] whitespace-nowrap text-ink uppercase [-webkit-text-stroke:3px_var(--color-paper)] lg:text-[200px]">60 brass · 1 hall</p>
    <p class="font-display text-[88px] leading-[0.86] whitespace-nowrap uppercase lg:text-[200px]">0 microphones</p>
  </section>

  <section data-name="Tickets" class="grid gap-12 px-4 py-14 lg:grid-cols-[1fr_1.2fr] lg:px-8">
    <div><h2 class="font-display text-[96px] leading-[0.82] uppercase">CHF 25</h2><p class="mt-4 max-w-[32ch] text-[16px] leading-relaxed">A night, at the door or here. Sunday you pay what you can, from nothing; nobody asks.</p></div>
    <form class="flex flex-col gap-8">
      <fieldset><legend class="text-[13px] font-extrabold uppercase">Night</legend>
        <div class="mt-3 grid grid-cols-3 gap-3 font-display text-[40px] uppercase"><label class="border-[3px] border-line px-4 py-2 text-center">Fri 12</label><label class="border-[3px] border-line bg-ink px-4 py-2 text-center text-paper">Sat 13</label><label class="border-[3px] border-line px-4 py-2 text-center">Sun 14</label></div>
      </fieldset>
      <label class="flex flex-col gap-1 text-[13px] font-extrabold uppercase">Name<input class="border-b-[3px] border-line bg-transparent py-2 text-[20px] font-medium normal-case" value="Mira Odermatt" /></label>
      <label class="flex flex-col gap-1 text-[13px] font-extrabold uppercase">Tickets<input class="border-b-[3px] border-line bg-transparent py-2 text-[20px] font-medium tabular-nums" value="2" /></label>
      <button class="bg-ink py-5 font-display text-[40px] text-paper uppercase">Get tickets · CHF 50</button>
    </form>
  </section>

  <footer data-name="Tabs" class="grid grid-cols-4 bg-ink text-paper sm:grid-cols-8">
    ${["Loud · 12–14 May", "Volkshaus Zürich", "Doors 18:30", "CHF 25 a night", "Sun: pay what you can", "Tram 2 · Stauffacher", "Standing only", "loud.ch"].map(tab).join("\n    ")}
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
