import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Unbounded:wght@500;800;900&family=DM+Sans:wght@400;500;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.97 0.03 80);
  --color-surface: oklch(0.99 0.01 80);
  --color-ink: oklch(0.25 0.06 30);
  --color-muted: oklch(0.47 0.05 30);
  --color-line: oklch(0.25 0.06 30);
  --color-brand: oklch(0.58 0.21 35);
  --color-brand-ink: oklch(0.99 0.01 80);
  --color-sun: oklch(0.86 0.16 85);
  --color-dusk: oklch(0.54 0.2 355);
  --color-sea: oklch(0.5 0.12 220);
  --font-display: "Unbounded", system-ui, sans-serif;
  --font-body: "DM Sans", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.22 0.05 300);
  --color-surface: oklch(0.28 0.06 300);
  --color-ink: oklch(0.96 0.03 80);
  --color-muted: oklch(0.8 0.04 60);
  --color-line: oklch(0.96 0.03 80);
}
`;

const guidance = `Do
- A summer festival by day: a sunset band (sun yellow to coral to pink, top to bottom) behind the hero only; everything else on warm cream.
- The line-up is the design: headliners huge in the wide face (900), then smaller rows by day, separated by stars or dots.
- Round stickers (rotated, coloured, with a thick ink outline) for "sold out", "kids free", "new".
- Day tabs as chunky pills with an ink outline; the chosen one filled.
- The sun as a half circle sitting on the band's bottom edge.
- Working pages: fields are cream with a 3 px ink outline and rounded-xl corners; tables are line-up rows by day, separated by stars; a page heading stays under 72 px, and the sunset band only on the first screen.
Never
- Photographs of crowds, thin type for the line-up, or dark sections in the light theme.`;

const sticker = (text: string, tone: string, rotate: string) =>
  `<span class="grid size-24 place-items-center rounded-full border-[3px] border-line text-center font-display text-[13px] leading-tight font-extrabold uppercase ${tone} ${rotate}">${text}</span>`;

const sample = `<!doctype html>
<title>Saltmarsh Weekender 2028</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <section data-name="Hero" class="relative overflow-hidden bg-[linear-gradient(180deg,var(--color-sun)_0%,var(--color-brand)_55%,var(--color-dusk)_100%)] px-6 pt-8 pb-28 lg:px-16">
    <header class="flex items-center justify-between font-display text-[14px] font-extrabold uppercase"><span>Saltmarsh Weekender</span><nav class="flex gap-6"><a>Line-up</a><a>Camping</a><a>Tickets</a></nav></header>
    <p class="mt-16 font-display text-[16px] font-extrabold uppercase">18–20 August · Wells-next-the-Sea</p>
    <h1 class="mt-4 max-w-5xl font-display text-[64px] leading-[0.95] font-black uppercase lg:text-[120px]">Three days on the salt marsh</h1>
    <div class="absolute right-16 bottom-0 h-40 w-80 rounded-t-full bg-sun" aria-hidden="true"></div>
    <div class="absolute top-24 right-24 flex gap-4">${sticker("kids<br/>go free", "bg-sea text-brand-ink", "-rotate-12")}${sticker("tickets<br/>£89", "bg-surface", "rotate-6")}</div>
  </section>
  <section data-name="Line-up" class="px-6 py-16 text-center lg:px-16">
    <nav class="flex justify-center gap-3 font-display text-[14px] font-extrabold uppercase"><a class="rounded-full border-[3px] border-line bg-ink px-6 py-2 text-paper">Friday</a><a class="rounded-full border-[3px] border-line px-6 py-2">Saturday</a><a class="rounded-full border-[3px] border-line px-6 py-2">Sunday</a></nav>
    <p class="mt-12 font-display text-[56px] leading-none font-black uppercase lg:text-[104px]">The Tidelines</p>
    <p class="mt-4 font-display text-[32px] font-extrabold uppercase lg:text-[48px]">Mara Quist <span class="text-brand">✦</span> Low Sun Choir <span class="text-brand">✦</span> Okra</p>
    <p class="mt-4 text-[22px] font-medium">Bramble &amp; Fox · The Samphire Band · DJ Shingle · Kite Club · Hettie Boon · Marsh Harriers</p>
    <div class="mt-10 flex justify-center">${sticker("sold<br/>out", "bg-dusk text-brand-ink", "rotate-3")}</div>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
