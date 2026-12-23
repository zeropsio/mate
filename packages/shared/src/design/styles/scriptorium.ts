import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Grenze+Gotisch:wght@400;500;700&family=Vollkorn:ital,wght@0,400;0,600;1,400;1,600&family=Vollkorn+SC:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.905 0.04 84);
  --color-surface: oklch(0.945 0.034 88);
  --color-ink: oklch(0.24 0.03 50);
  --color-muted: oklch(0.41 0.045 55);
  --color-line: oklch(0.79 0.05 78);
  --color-brand: oklch(0.47 0.18 28);
  --color-brand-ink: oklch(0.96 0.03 88);
  --color-gold: oklch(0.77 0.135 84);
  --color-gold-ink: oklch(0.24 0.03 50);
  --color-azure: oklch(0.38 0.13 262);
  --color-azure-ink: oklch(0.96 0.03 88);
  --color-leaf: oklch(0.44 0.09 150);
  --font-display: "Grenze Gotisch", "Vollkorn", serif;
  --font-body: "Vollkorn", Georgia, serif;
  --font-label: "Vollkorn SC", "Vollkorn", serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.185 0.022 52);
  --color-surface: oklch(0.235 0.028 56);
  --color-ink: oklch(0.9 0.045 86);
  --color-muted: oklch(0.73 0.05 80);
  --color-line: oklch(0.36 0.04 62);
  --color-brand: oklch(0.65 0.18 31);
  --color-brand-ink: oklch(0.18 0.03 50);
  --color-gold: oklch(0.85 0.145 88);
  --color-gold-ink: oklch(0.18 0.03 50);
  --color-azure: oklch(0.42 0.13 262);
  --color-azure-ink: oklch(0.94 0.035 88);
  --color-leaf: oklch(0.68 0.1 150);
}
`;

const guidance = `Do
- A manuscript leaf: the page is one vellum folio (surface on paper, a 1 px line edge), text in the humanist serif at 19 px on a 32 px line, justified and hyphenated, in two columns ruled with hairlines in line.
- Headings in the blackletter, 56 to 80 px for the one title, 24 to 30 px for the rest; never blackletter for running text or anything under 20 px.
- Rubrics in red (brand): the line above a title, hour names, field labels, in the small-caps face at 13 to 15 px with 0.08em tracking. Red is for words that tell the reader what a thing is, never for decoration.
- The signature: one illuminated initial per page, 160 to 200 px, a gold-leaf square with an ink edge, a lapis field with a fine gold diaper and the gold letter on it; from its corner a bar of gold, lapis and red runs down the margin with a hairline vine of gold ivy leaves and bezants.
- Paragraphs run on, parted by pilcrows that alternate red and lapis; notes stand in the outer margin in 14 px italics, each begun by a red "Nota".
- Pictures are miniatures: square, a 3 px gold frame with an ink hairline, a flat lapis or red ground with the diaper, the subject drawn in gold and vellum line.
- Corners are square everywhere. Gold only as leaf: frames, bezants, the initial; never as text on vellum.
- Working pages: fields are ruled lines (a 1 px ink underline, no box) under a red small-caps label; tables are ruled in line with the first column in red small caps and figures in old-style numerals; buttons are red blocks with vellum small caps and a 1 px gold inner line; page titles stay 40 px or under and one small initial (64 px) may open the page.
Never
- Shadows, rounded corners, gradients that fake parchment stains, or torn edges.
- More than one illuminated initial in view, or blackletter in a button.
- Sans-serif anywhere.`;

const ivy = `<path d="M0 9 C-3 5 -10 6 -9.500 -1 C-9 -5 -4.500 -4.500 -3 -3 C-5.500 -8 -2.500 -12.500 0 -14 C2.500 -12.500 5.500 -8 3 -3 C4.500 -4.500 9 -5 9.500 -1 C10 6 3 5 0 9 Z" class="fill-gold stroke-ink" stroke-width="0.9"/>`;

const leafAt = (x: number, y: number, turn: number) =>
  `<g transform="translate(${x} ${y}) rotate(${turn})">${ivy}</g>`;
const bezant = (x: number, y: number) =>
  `<circle cx="${x}" cy="${y}" r="3.4" class="fill-gold stroke-ink" stroke-width="0.9"/>`;
const flower = (x: number, y: number, tone: string) =>
  `<g transform="translate(${x} ${y})"><circle cx="0" cy="-4.500" r="3.600" class="${tone}"/><circle cx="4.300" cy="-1.400" r="3.600" class="${tone}"/><circle cx="2.700" cy="3.700" r="3.600" class="${tone}"/><circle cx="-2.700" cy="3.700" r="3.600" class="${tone}"/><circle cx="-4.300" cy="-1.400" r="3.600" class="${tone}"/><circle r="2.200" class="fill-gold stroke-ink" stroke-width="0.700"/></g>`;

/** The margin's vine: a pattern 72 wide and 260 tall, so it runs as far down as its leaf does. */
const vine = `<svg class="h-full w-[72px]" aria-hidden="true"><defs><pattern id="vine" width="72" height="260" patternUnits="userSpaceOnUse"><path d="M36 0 C62 34 62 92 36 130 C10 168 10 226 36 260" fill="none" class="stroke-ink" stroke-width="1.300"/><path d="M52 52 C64 44 66 30 56 24 M20 182 C8 174 6 160 16 154 M50 96 C60 104 64 116 58 124 M22 216 C12 222 8 230 13 236" fill="none" class="stroke-ink" stroke-width="0.900"/>${leafAt(57, 20, 20)}${leafAt(15, 150, -20)}${leafAt(60, 128, 160)}${leafAt(13, 238, 200)}${leafAt(30, 66, -70)}${leafAt(42, 196, 110)}${flower(52, 70, "fill-brand")}${flower(20, 200, "fill-azure")}${bezant(44, 12)}${bezant(60, 86)}${bezant(28, 118)}${bezant(12, 216)}${bezant(48, 240)}${bezant(22, 34)}</pattern></defs><rect width="72" height="100%" fill="url(#vine)"/></svg>`;

const snail = `<svg viewBox="0 0 120 64" class="h-[72px] w-auto" aria-hidden="true"><path d="M6 56 C30 50 60 58 114 54" fill="none" class="stroke-leaf" stroke-width="1.500" stroke-linecap="round"/><path d="M20 54 C34 56 70 56 86 52 C96 49 100 40 98 30 C97 26 92 26 92 30 C92 38 88 44 80 46 L40 48 C30 48 22 50 20 54 Z" class="fill-surface stroke-ink" stroke-width="1.400" stroke-linejoin="round"/><path d="M95 27 L101 12 M92 28 L90 13" fill="none" class="stroke-ink" stroke-width="1.300" stroke-linecap="round"/><circle cx="101.500" cy="11" r="2" class="fill-ink"/><circle cx="89.800" cy="12" r="2" class="fill-ink"/><circle cx="54" cy="32" r="19" class="fill-gold stroke-ink" stroke-width="1.400"/><path d="M54 32 m0 -13 a13 13 0 1 1 -12 8 a9 9 0 1 1 8 13 a5.500 5.500 0 1 1 5 -8" fill="none" class="stroke-ink" stroke-width="1.300" stroke-linecap="round"/></svg>`;

const diaper =
  "bg-[image:linear-gradient(45deg,transparent_46%,color-mix(in_oklch,var(--color-gold)_55%,transparent)_46%,color-mix(in_oklch,var(--color-gold)_55%,transparent)_54%,transparent_54%),linear-gradient(-45deg,transparent_46%,color-mix(in_oklch,var(--color-gold)_55%,transparent)_46%,color-mix(in_oklch,var(--color-gold)_55%,transparent)_54%,transparent_54%)] bg-[size:14px_14px]";

const hour = (name: string, time: string, what: string, now = false) =>
  `<li class="grid grid-cols-[5.5rem_3.5rem_1fr] items-baseline gap-x-3 border-b border-line py-2.5 ${now ? "bg-gold/25 pl-2 shadow-[inset_3px_0_0_var(--color-gold)] dark:bg-transparent" : ""}"><span class="font-label text-[15px] tracking-[0.08em] text-brand">${name}</span><span class="text-[17px] tabular-nums">${time}</span><span class="text-[15px] leading-snug text-muted">${what}</span></li>`;

const miniature = (ground: string, picture: string) =>
  `<div class="aspect-square border-[3px] border-gold p-px outline outline-1 outline-ink"><div class="grid size-full place-items-center ${ground} ${diaper}"><svg viewBox="0 0 120 120" class="w-4/5" aria-hidden="true">${picture}</svg></div></div>`;

const book = (shelf: string, title: string, facts: string, words: string, picture: string) =>
  `<article class="flex flex-col gap-3">${picture}<p class="font-label mt-1 text-[13px] tracking-[0.08em] text-brand">${shelf}</p><h3 class="font-display text-[28px] leading-none">${title}</h3><p class="text-[15px] text-muted italic">${facts}</p><p class="text-[16px] leading-[26px]">${words}</p></article>`;

const harp = `<path d="M38 100 L38 24 C56 14 84 22 92 44 L50 100 Z" class="fill-none stroke-gold" stroke-width="5" stroke-linejoin="round"/><path d="M46 92 L46 30 M54 84 L54 28 M62 74 L62 30 M70 64 L70 33 M78 54 L78 38" class="stroke-azure-ink" stroke-width="1.600"/><circle cx="38" cy="22" r="6" class="fill-gold"/>`;
const world = `<circle cx="60" cy="60" r="44" class="fill-brand-ink stroke-gold" stroke-width="5"/><path d="M16 60 H104 M60 60 V104" class="stroke-brand" stroke-width="5"/><path d="M36 42 h10 M40 36 v12 M70 82 q6 -8 12 0 M34 84 q6 -8 12 0" fill="none" class="stroke-brand" stroke-width="2"/>`;
const herb = `<path d="M60 108 C60 80 58 54 60 26" fill="none" class="stroke-gold" stroke-width="4" stroke-linecap="round"/><path d="M60 84 C40 82 30 70 28 56 C44 56 56 66 60 84 Z M60 66 C80 64 90 52 92 38 C76 38 64 48 60 66 Z M60 50 C46 48 40 38 38 28 C50 28 58 36 60 50 Z" class="fill-azure-ink stroke-gold" stroke-width="2" stroke-linejoin="round"/><circle cx="60" cy="20" r="8" class="fill-gold"/><path d="M48 108 H72" class="stroke-gold" stroke-width="4" stroke-linecap="round"/>`;
const wheel = `<circle cx="60" cy="60" r="46" class="fill-none stroke-gold" stroke-width="4"/><circle cx="60" cy="60" r="30" class="fill-brand-ink stroke-gold" stroke-width="3"/><circle cx="60" cy="60" r="10" class="fill-gold"/><path d="M60 14 V30 M60 90 V106 M14 60 H30 M90 60 H106 M27.500 27.500 L38.800 38.800 M81.200 81.200 L92.500 92.500 M27.500 92.500 L38.800 81.200 M81.200 38.800 L92.500 27.500" class="stroke-gold" stroke-width="3"/><path d="M60 36 a24 24 0 0 1 20.800 12" fill="none" class="stroke-brand" stroke-width="5"/>`;

const field = (label: string, value: string, wide = false) =>
  `<label class="flex flex-col gap-1 ${wide ? "sm:col-span-2" : ""}"><span class="font-label text-[13px] tracking-[0.08em] text-brand">${label}</span><span class="border-b border-ink pb-1.5 text-[18px]">${value}</span></label>`;

const pilcrow = (tone: string) => `<span class="${tone} px-0.5 font-semibold">¶</span>`;

const sample = `<!doctype html>
<title>Reading room</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="mx-auto flex max-w-[1312px] flex-wrap items-baseline justify-between gap-x-10 gap-y-2 px-5 pt-7 pb-5 lg:px-10">
    <p class="font-display text-[26px] leading-none">Wendlemere Abbey</p>
    <nav class="font-label flex flex-wrap gap-x-7 gap-y-1 text-[15px] tracking-[0.08em]"><a class="text-brand underline decoration-1 underline-offset-4">The library</a><a>The books</a><a>The hours</a><a>Find us</a></nav>
  </header>
  <main class="mx-auto grid max-w-[1312px] gap-8 px-5 pb-16 lg:grid-cols-[1fr_21rem] lg:px-10">
    <article data-name="Folio" class="relative border border-line bg-surface px-5 pt-8 pb-6 sm:px-10 lg:pt-11 lg:pr-44 lg:pl-36">
      <div class="absolute top-11 bottom-28 left-9 hidden lg:flex" aria-hidden="true">${vine}<i class="block h-full w-2 border-x border-ink bg-[image:linear-gradient(to_bottom,var(--color-gold)_0_40%,var(--color-azure)_40%_70%,var(--color-brand)_70%)] bg-[size:100%_60px]"></i></div>
      <p class="font-label text-[15px] tracking-[0.08em] text-brand">Here begins the guide for readers and for guests</p>
      <h1 class="font-display mt-2 text-[48px] leading-[0.95] font-medium sm:text-[64px] lg:text-[78px]">The Library at Wendlemere</h1>
      <div data-name="Text" class="mt-7 gap-9 border-y border-line bg-[image:linear-gradient(to_bottom,transparent_31px,var(--color-line)_31px)] bg-[size:100%_32px] text-[19px] leading-[32px] hyphens-auto sm:text-justify lg:columns-2 lg:[column-rule:1px_solid_var(--color-line)]" lang="en">
        <p><span class="mb-2 block h-[280px] w-full break-inside-avoid border-2 border-ink bg-gold p-2.5" aria-hidden="true"><span class="block size-full border border-ink bg-brand p-1.5"><span class="grid size-full place-items-center border border-ink bg-azure ${diaper}"><span class="font-display text-[210px] leading-none font-bold text-gold [text-shadow:0_3px_0_var(--color-ink)]">B</span></span></span></span><span class="sr-only">B</span><span class="font-label tracking-[0.06em]">ooks have been kept</span> at Wendlemere since the winter of 1131, when brother Aldous carried eleven of them over the fen in a salt barrel. ${pilcrow("text-brand")} Today the press holds four hundred and six manuscripts, and the room above the cloister is open to anyone who will sit and read. ${pilcrow("text-azure dark:text-gold")} Bring a pencil and clean hands; we bring the book to your desk on a cushion, with a weighted cord to hold the leaf. ${pilcrow("text-brand")} No ink, no gloves, no hurry. A reader may ask for three books in a day, and the same three tomorrow. ${pilcrow("text-azure dark:text-gold")} The psalter is shown on the first Sunday of each month, and the librarian turns one leaf of it at noon. ${pilcrow("text-brand")} Seats are few: twelve desks by the north windows, lit by the day alone.</p>
      </div>
      <aside data-name="Margin notes" class="mt-5 grid gap-3 text-[14px] leading-snug text-muted italic sm:grid-cols-2 lg:absolute lg:top-[228px] lg:right-6 lg:mt-0 lg:w-32 lg:grid-cols-1 lg:gap-16">
        <p><span class="font-label text-brand not-italic">Nota</span> the barrel stands in the south porch, and may be touched.</p>
        <p><span class="font-label text-brand not-italic">Nota</span> twelve desks, no lamps: in December the room shuts at dusk.</p>
        <p><span class="font-label text-brand not-italic">Nota</span> leaf 41 on the first Sunday of January.</p>
      </aside>
      <div data-name="Foot of the leaf" class="mt-6 flex items-end justify-between gap-6">
        ${snail}
        <p class="text-[14px] text-muted italic">leaf 1 of 4 · turn to <a class="text-brand underline decoration-1 underline-offset-4">the books</a></p>
      </div>
    </article>
    <aside data-name="Hours" class="flex flex-col gap-6">
      <section class="border border-line bg-surface p-6">
        <p class="font-label text-[13px] tracking-[0.08em] text-brand">Kalendar · Wednesday 23 December</p>
        <h2 class="font-display mt-1 text-[30px] leading-none">The hours of the room</h2>
        <ul class="mt-4 border-t border-ink">
          ${hour("Prime", "9:00", "The door opens; desks are given out.")}
          ${hour("Terce", "10:30", "Books asked for are brought up.", true)}
          ${hour("Sext", "12:00", "Shut for an hour: the brothers eat.")}
          ${hour("None", "14:00", "The scriptorium is shown to guests.")}
          ${hour("Vespers", "16:00", "The last book goes back to the press.")}
        </ul>
        <p class="mt-4 text-[15px] leading-snug text-muted italic">It is a quarter to eleven. Seven desks of twelve are free.</p>
      </section>
      <a class="font-label block border border-brand bg-brand px-6 py-4 text-center text-[17px] tracking-[0.1em] text-brand-ink outline outline-1 -outline-offset-4 outline-gold">Ask for a desk</a>
      <p class="px-1 text-[15px] leading-snug text-muted">Reading is free. A gift of candles is welcome and goes to the choir, not the library.</p>
    </aside>
  </main>
  <section data-name="Books" class="border-y border-line bg-surface">
    <div class="mx-auto max-w-[1312px] px-5 py-14 lg:px-10">
      <p class="font-label text-[15px] tracking-[0.08em] text-brand">Of the four hundred and six</p>
      <h2 class="font-display mt-1 text-[40px] leading-none sm:text-[48px]">Four books a reader may ask for</h2>
      <div class="mt-9 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
        ${book("MS Wend. 3 · about 1180", "The Psalter", "214 leaves, 9 miniatures", "The hundred and fifty psalms in a tall, even hand, with a harper at the first and a fool at the fifty-second.", miniature("bg-azure", harp))}
        ${book("MS Wend. 27 · 1242", "The Map of the World", "one leaf, folded twice", "Jerusalem at the middle, the east at the top, and the fen itself drawn larger than France.", miniature("bg-brand", world))}
        ${book("MS Wend. 61 · about 1310", "The Herbal", "96 leaves, 140 plants", "What grew in the physic garden and what it was good for, with the sorrel drawn from life.", miniature("bg-azure", herb))}
        ${book("MS Wend. 88 · 1396", "The Reckoning of Easter", "40 leaves, 6 wheels", "Tables and turning wheels for finding the moon, the tides at the staithe and the date of Easter.", miniature("bg-brand", wheel))}
      </div>
    </div>
  </section>
  <section data-name="Ask for a desk" class="mx-auto grid max-w-[1312px] gap-10 px-5 py-14 lg:grid-cols-[1fr_1.4fr] lg:px-10">
    <div>
      <p class="font-label text-[15px] tracking-[0.08em] text-brand">A week before you come</p>
      <h2 class="font-display mt-1 text-[40px] leading-none sm:text-[48px]">Ask for a desk</h2>
      <p class="mt-4 max-w-md text-[18px] leading-[30px]">Name the day and up to three books. Brother Ben, the librarian, answers every letter by hand, usually within two days.</p>
    </div>
    <form class="grid gap-x-8 gap-y-6 border border-line bg-surface p-6 sm:grid-cols-2 sm:p-9">
      ${field("Your name", "Mira Fernwood")}
      ${field("The day", "Sunday 3 January")}
      ${field("Books, by shelf mark", "MS Wend. 3, MS Wend. 61", true)}
      ${field("Why you wish to read them", "I am drawing the sorrel for a seed catalogue.", true)}
      <div class="flex flex-wrap items-center gap-5 sm:col-span-2"><a class="font-label border border-brand bg-brand px-7 py-3 text-[16px] tracking-[0.1em] text-brand-ink outline outline-1 -outline-offset-4 outline-gold">Send the letter</a><p class="text-[15px] text-muted italic">Two of twelve desks are left that Sunday.</p></div>
    </form>
  </section>
  <footer data-name="Colophon" class="border-t border-line px-5 py-10 text-center">
    <p class="font-display text-[24px] leading-none">Here ends the guide</p>
    <p class="mx-auto mt-3 max-w-xl text-[15px] leading-snug text-muted italic">Written at Wendlemere in the fen, in the ninth hundredth year of the library. Whoever reads, let him wash his hands first.</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
