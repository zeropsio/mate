import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Poiret+One&family=Tenor+Sans&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.21 0.04 172);
  --color-surface: oklch(0.25 0.042 172);
  --color-ink: oklch(0.94 0.03 95);
  --color-muted: oklch(0.76 0.04 120);
  --color-line: oklch(0.36 0.045 168);
  --color-brand: oklch(0.84 0.1 88);
  --color-brand-ink: oklch(0.21 0.04 172);
  --color-gilt: oklch(0.77 0.1 87);
  --font-display: "Poiret One", "Tenor Sans", sans-serif;
  --font-body: "Tenor Sans", system-ui, sans-serif;
}
@custom-variant light (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.955 0.022 95);
  --color-surface: oklch(0.985 0.012 95);
  --color-ink: oklch(0.2 0.03 172);
  --color-muted: oklch(0.44 0.03 165);
  --color-line: oklch(0.84 0.035 95);
  --color-brand: oklch(0.2 0.03 172);
  --color-brand-ink: oklch(0.9 0.08 90);
  --color-gilt: oklch(0.6 0.115 82);
}
`;

const guidance = `Do
- Night-first lacquer: a black-green ground, ivory words, and gold only as line: 1 px hairlines in the gilt colour, doubled 5 px apart for every frame and rule.
- Everything on a centre axis: one column, centred headings, pairs of panels mirrored left and right; tall, narrow shapes before wide ones.
- The signature is drawn, never typed: a fan of thin gold rays rising from a half sun, and frames whose corners step in three times, 17 px a step (a ziggurat), both as inline SVG in the gilt stroke.
- Display in Poiret One capitals, never under 26 px, tracked 0.08 to 0.14em; one enormous word per screen (up to 168 px). Everything else Tenor Sans 16 px; labels 12 px capitals tracked 0.3em.
- Dividers are three nested chevrons between two hairlines; numerals are roman.
- Square corners everywhere; the one action is a gold plate with dark capitals, every other press a double hairline box.
- Working pages: fields are hairline boxes with a 12 px tracked label above and no fill; tables are centred lists with a dotted gold leader to a right-set figure; a dashboard is mirrored stepped panels, the figure in Poiret One, never more than three across.
Never
- Rounded corners, drop shadows, photographs, gradients or a second accent colour.
- Poiret One for sentences or under 26 px, or gold as body text in the light theme (there gold is line only, the plate turns black).`;

/** A fan of rays over a half sun: the long rays every fourth, arcs between. */
const fan = (() => {
  const cx = 400;
  const cy = 400;
  const rays: string[] = [];
  const count = 48;
  for (let index = 0; index <= count; index += 1) {
    const angle = Math.PI + (Math.PI * index) / count;
    const long = index % 4 === 0;
    const mid = index % 2 === 0;
    const from = long ? 78 : mid ? 150 : 232;
    const to = long ? 392 : mid ? 352 : 318;
    const at = (radius: number) =>
      `${(cx + radius * Math.cos(angle)).toFixed(1)} ${(cy + radius * Math.sin(angle)).toFixed(1)}`;
    rays.push(
      `<path d="M${at(from)}L${at(to)}" stroke-width="${long ? 1.6 : 1}"${long ? ' class="stroke-brand"' : ""}/>`,
    );
  }
  const arc = (radius: number) =>
    `<path d="M${cx - radius} ${cy}A${radius} ${radius} 0 0 1 ${cx + radius} ${cy}"/>`;
  return `<svg viewBox="0 0 800 412" class="mx-auto block w-full max-w-[640px] fill-none stroke-gilt" aria-hidden="true">${rays.join("")}${arc(150)}${arc(232)}<path d="M${cx - 64} ${cy}A64 64 0 0 1 ${cx + 64} ${cy}Z" class="fill-brand stroke-brand"/>${arc(72)}<path d="M0 ${cy + 1}H800M40 ${cy + 6}H760" /></svg>`;
})();

/** One stepped corner over a double hairline frame; turned for the other three. */
const corner = (place: string, ground: string) =>
  `<svg viewBox="0 0 61 61" class="pointer-events-none absolute size-[61px] fill-none stroke-gilt ${place}" aria-hidden="true"><rect width="60.5" height="60.5" class="${ground}" stroke="none"/><path d="M0.5 61V52H18V35H35V18H52V0.5H61"/><path d="M6.5 61V58H24V41H41V24H58V6.5H61" opacity="0.6"/></svg>`;

const frame = (inner: string, more = "", ground = "fill-paper") =>
  `<div class="relative border border-gilt p-[5px] ${more}"><div class="h-full border border-gilt/60">${inner}</div>${corner("-top-px -left-px", ground)}${corner("-top-px -right-px rotate-90", ground)}${corner("-right-px -bottom-px rotate-180", ground)}${corner("-bottom-px -left-px -rotate-90", ground)}</div>`;

const chevrons = `<div class="flex items-center gap-4" aria-hidden="true"><i class="h-px flex-1 bg-gilt/70"></i><svg viewBox="0 0 36 26" class="h-[26px] w-9 fill-none stroke-gilt"><path d="M2 2L18 12L34 2M2 8L18 18L34 8M2 14L18 24L34 14"/></svg><i class="h-px flex-1 bg-gilt/70"></i></div>`;

const label = (text: string, more = "") =>
  `<p class="text-[12px] tracking-[0.3em] uppercase ${more}">${text}</p>`;

const drink = (numeral: string, name: string, made: string, price: string) =>
  `<li class="py-5 text-center"><p class="text-[12px] tracking-[0.3em] text-muted">${numeral}</p><h3 class="mt-1 font-display text-[28px] leading-tight tracking-[0.1em] uppercase">${name}</h3><p class="mx-auto mt-2 max-w-[30ch] text-[15px] leading-relaxed text-muted">${made}</p><p class="mt-2 flex items-center justify-center gap-3 text-[16px]"><i class="h-px w-8 bg-gilt" aria-hidden="true"></i>${price}<i class="h-px w-8 bg-gilt" aria-hidden="true"></i></p></li>`;

const card = (title: string, drinks: string) =>
  frame(
    `<div class="px-6 pt-12 pb-8 sm:px-10">${label(title, "text-center text-brand")}<ul class="mt-4 divide-y divide-line">${drinks}</ul></div>`,
  );

const act = (hour: string, title: string, who: string, words: string, tall: boolean) =>
  `<article class="flex flex-col items-center bg-surface px-6 pb-10 text-center [clip-path:polygon(0_48px,16%_48px,16%_32px,32%_32px,32%_16px,42%_16px,42%_0,58%_0,58%_16px,68%_16px,68%_32px,84%_32px,84%_48px,100%_48px,100%_100%,0_100%)] ${tall ? "pt-24 lg:-mt-10 lg:pb-16" : "pt-24"}"><p class="font-display text-[64px] leading-none tracking-[0.06em]">${hour}</p><i class="mt-5 block h-10 w-px bg-gilt" aria-hidden="true"></i>${label(who, "mt-5 text-brand")}<h3 class="mt-3 font-display text-[30px] leading-tight tracking-[0.08em] uppercase">${title}</h3><p class="mt-3 max-w-[28ch] text-[15px] leading-relaxed text-muted">${words}</p></article>`;

const field = (name: string, value: string) =>
  `<label class="block text-left"><span class="text-[12px] tracking-[0.3em] text-muted uppercase">${name}</span><span class="mt-2 block border border-gilt/70 px-4 py-3 text-[16px]">${value}</span></label>`;

const sample = `<!doctype html>
<title>The bar</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[16px] text-ink">
  <header data-name="Header" class="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 pt-6 pb-5">
    ${label("Hotel Belvane", "hidden sm:block")}
    <p class="flex items-center gap-3 text-[12px] tracking-[0.3em] uppercase"><svg viewBox="0 0 28 28" class="size-7 fill-none stroke-gilt" aria-hidden="true"><path d="M14 1L27 14L14 27L1 14ZM14 7L21 14L14 21L7 14Z"/></svg>Fourteenth floor</p>
    <a class="border border-gilt px-4 py-2 text-[12px] tracking-[0.3em] uppercase">Reserve</a>
  </header>
  <section data-name="Hero" class="mx-auto max-w-6xl px-6 text-center">
    ${frame(
      `<div class="px-5 pt-7 pb-16 sm:px-10 sm:pb-10"><div class="grid items-end gap-6 lg:grid-cols-[1fr_minmax(0,640px)_1fr]"><div class="hidden pb-3 text-left lg:block">${label("Open", "text-muted")}<p class="mt-2 text-[15px] leading-relaxed">Tuesday to Sunday<br />five until one</p></div>${fan}<div class="hidden pb-3 text-right lg:block">${label("Tonight", "text-muted")}<p class="mt-2 text-[15px] leading-relaxed">Ana and the quartet<br />from nine</p></div></div>${label("The", "mt-6 text-brand")}<h1 class="mt-1 font-display text-[46px] leading-[0.95] tracking-[0.12em] uppercase sm:text-[112px] lg:text-[152px]">Sunray</h1><p class="mt-3 text-[12px] tracking-[0.3em] uppercase sm:text-[14px] sm:tracking-[0.5em]">Cocktail bar · since 1928</p><p class="mx-auto mt-5 max-w-[58ch] leading-relaxed text-muted">Twenty-two drinks, one quartet and the whole river from the fourteenth floor of the Belvane. The lift boy still calls the floor.</p><p class="mt-7 flex flex-wrap items-center justify-center gap-4"><a class="bg-brand px-8 py-4 text-[12px] tracking-[0.3em] text-brand-ink uppercase">Reserve a table</a><a class="border border-gilt px-8 py-4 text-[12px] tracking-[0.3em] uppercase outline outline-1 outline-offset-4 outline-gilt/60">Read the card</a></p></div>`,
    )}
  </section>

  <section data-name="The card" class="mx-auto mt-24 max-w-6xl px-6">
    <h2 class="text-center font-display text-[40px] tracking-[0.14em] uppercase sm:text-[56px]">The card</h2>
    <div class="mx-auto mt-4 max-w-md">${chevrons}</div>
    <div class="mt-12 grid gap-10 lg:grid-cols-[1fr_auto_1fr] lg:gap-8">
      ${card(
        "I · Before dinner",
        drink("No. 1", "Belvane Royal", "Dry gin, quince, a long pour of cold champagne.", "14") +
          drink("No. 2", "The Lift Boy", "Rye, sweet vermouth, burnt orange, served up.", "13") +
          drink("No. 3", "Green Hour", "Absinthe rinsed glass, cucumber, lime, soda.", "12"),
      )}
      <div class="hidden flex-col items-center gap-4 py-10 lg:flex" aria-hidden="true"><i class="w-[7px] flex-1 border-x border-gilt"></i><svg viewBox="0 0 24 84" class="h-[84px] w-6 fill-none stroke-gilt"><path d="M12 1L23 42L12 83L1 42ZM12 17L18 42L12 67L6 42Z"/></svg><i class="w-[7px] flex-1 border-x border-gilt"></i></div>
      ${card(
        "II · After dark",
        drink("No. 9", "Night Train", "Dark rum, coffee, cardamom, a twist of lemon.", "14") +
          drink("No. 10", "Lacquer", "Black tea brandy, cherry, bitter chocolate.", "15") +
          drink("No. 11", "Last Dance", "Cognac, honey, hot water, for the walk home.", "12"),
      )}
    </div>
  </section>

  <section data-name="This evening" class="mx-auto mt-28 max-w-6xl px-6">
    <h2 class="text-center font-display text-[40px] tracking-[0.14em] uppercase sm:text-[56px]">This evening</h2>
    <div class="mx-auto mt-4 max-w-md">${chevrons}</div>
    <div class="mt-16 grid items-end gap-6 lg:grid-cols-3">
      ${act("VI", "The first pour", "Ben, head barman", "The shutters go up and the first Royal of the night is on the house for whoever takes stool one.", false)}
      ${act("IX", "The quartet", "Ana and the Sunray four", "Two sets of standards and one slow waltz, played from the mirrored corner.", true)}
      ${act("XII", "The last card", "Mira at the piano", "A short card of three warm drinks and whatever she feels like playing.", false)}
    </div>
  </section>

  <section data-name="Reserve" class="mx-auto mt-28 max-w-3xl px-6 pb-10 text-center">
    ${frame(
      `<div class="px-6 py-14 sm:px-14"><h2 class="font-display text-[36px] tracking-[0.14em] uppercase sm:text-[48px]">A table</h2><p class="mx-auto mt-3 max-w-[40ch] leading-relaxed text-muted">Tables hold for a quarter of an hour. Stools at the bar are never reserved.</p><div class="mt-8 grid gap-5 sm:grid-cols-3">${field("Evening", "Friday 14 May")}${field("Hour", "Nine")}${field("Party", "Four")}</div><a class="mt-8 block bg-brand px-8 py-4 text-[12px] tracking-[0.3em] text-brand-ink uppercase">Hold the table</a></div>`,
    )}
  </section>

  <footer data-name="Footer" class="mx-auto max-w-6xl px-6 pb-12 text-center">
    <div class="mx-auto max-w-md">${chevrons}</div>
    <p class="mt-6 text-[12px] tracking-[0.3em] text-muted uppercase">Hotel Belvane · 1 Quay Street · the lift on the left</p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
