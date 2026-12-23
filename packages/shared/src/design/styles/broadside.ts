import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Rye&family=Ultra&family=Sancreek&family=Stint+Ultra+Condensed&family=Abril+Fatface&family=Diplomata&family=Old+Standard+TT:ital,wght@0,400;0,700;1,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.85 0.05 84);
  --color-surface: oklch(0.925 0.045 90);
  --color-ink: oklch(0.2 0.02 60);
  --color-muted: oklch(0.4 0.035 65);
  --color-line: oklch(0.56 0.045 72);
  --color-brand: oklch(0.47 0.18 28);
  --color-brand-ink: oklch(0.94 0.04 90);
  --font-display: "Ultra", "Rockwell Extra Bold", serif;
  --font-body: "Old Standard TT", "Century Schoolbook", Georgia, serif;
  --font-rye: "Rye", "Ultra", serif;
  --font-tuscan: "Sancreek", "Rye", serif;
  --font-tall: "Stint Ultra Condensed", "Ultra", serif;
  --font-fat: "Abril Fatface", "Ultra", serif;
  --font-wide: "Diplomata", "Rye", serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.13 0.01 60);
  --color-surface: oklch(0.185 0.014 62);
  --color-ink: oklch(0.9 0.055 88);
  --color-muted: oklch(0.72 0.045 84);
  --color-line: oklch(0.5 0.04 78);
  --color-brand: oklch(0.66 0.2 30);
  --color-brand-ink: oklch(0.15 0.012 60);
}
`;

const guidance = `Do
- One tall sheet, at most 900 px wide, centred, on the lighter paper inside a 6 px rule and a hairline; everything on it is centred.
- The signature is the stack: every display line in a different wood type (Rye, Ultra, Sancreek, Stint Ultra Condensed, Abril Fatface, Diplomata), each sized so the line fills the measure. Put the sheet in an \`@container\` and size lines in \`cqw\`, so the stack holds at any width.
- Swing the sizes: a 5 cqw line of dates next to a 24 cqw word. Short words get the wide faces (Diplomata, Sancreek), long lines the tall one (Stint Ultra Condensed).
- Between lines: a thick-and-thin rule (5 px over 1 px), a small italic line of Old Standard between two stars, or a pointing hand before a first appearance.
- Two inks only: black, and red for one line in four (the title's second line, the dates, what is nearly gone). One reversed band, black with paper letters, per sheet.
- Small text is Old Standard, 14 to 16 px, in two to four short columns parted by hairlines, each under a heading in the tall face.
- Working pages: a form is a column of fields with a 2 px black underline and the label above in tracked small capitals; a table has a thick-and-thin rule above its head, hairlines between rows and figures in Old Standard; a button is a black block with a display face reversed out of it; headings on such pages stay one line of one face, never a stack.
Never
- Two neighbouring lines in the same face, a line that falls short of the measure, or lower-case in a display face.
- Rounded corners, shadows inside the sheet, a third ink, photographs or icons other than hands, stars and rules.`;

const star = (size = "size-4") =>
  `<svg viewBox="0 0 20 20" class="${size} shrink-0 fill-current" aria-hidden="true"><path d="M10 1l2.4 6.2 6.6.4-5.1 4.2 1.7 6.4L10 14.6 4.4 18.2l1.7-6.4L1 7.6l6.6-.4z"/></svg>`;

/** The pointing hand of a playbill: cuff, fist and one finger. */
const hand = (size = "h-7 w-14") =>
  `<svg viewBox="0 0 64 32" class="${size} shrink-0" aria-hidden="true"><path class="fill-ink" d="M0 5h11v22H0z"/><path class="fill-surface" d="M3 8h2v16H3z"/><path class="fill-ink" d="M13 8C17 5 22 4.5 28 5H60a3.5 3.5 0 0 1 0 7H41a2.8 2.8 0 0 1-1 5.5a2.8 2.8 0 0 1-1.5 5.3a2.6 2.6 0 0 1-2.5 4.7H22C18 27.5 15 26.5 13 25z"/><path class="fill-none stroke-surface" stroke-width="1.2" d="M41 12H30M40 17.5H31M38.5 22.8H31M21 5.5c3 1 5.5 3 6 6.5"/></svg>`;

/** A display line sized to fill the measure; with \`min\` it may wrap on a phone and never falls under that size. */
const fit = (text: string, face: string, size: number, more = "", min: number | null = null) =>
  `<p class="${face} ${min === null ? `text-[length:${size}cqw] whitespace-nowrap` : `text-[length:max(${min}px,${size}cqw)] sm:whitespace-nowrap`} ${face === "font-tuscan" ? "leading-[0.84]" : face === "font-wide" ? "leading-[0.8]" : "leading-[0.95]"} uppercase ${more}">${text}</p>`;

const thick = `<div class="h-[9px] border-t-[5px] border-b border-ink" aria-hidden="true"></div>`;
const thin = `<div class="h-[9px] border-t border-b-[5px] border-ink" aria-hidden="true"></div>`;

const between = (text: string) =>
  `<p class="flex items-center justify-center gap-3 text-[15px] italic sm:text-[19px]">${star()}<span>${text}</span>${star()}</p>`;

const fact = (head: string, text: string) =>
  `<div class="px-4 py-4 text-center"><h3 class="font-tall text-[30px] leading-none tracking-[0.06em] uppercase">${head}</h3><p class="mt-2 text-[15px] leading-snug">${text}</p></div>`;

const night = (
  day: string,
  date: string,
  what: string,
  left: string,
  price: string,
  state: "open" | "few" | "gone",
) =>
  `<li class="grid items-center gap-x-6 gap-y-2 border-b border-line py-4 text-left sm:grid-cols-[11rem_1fr_auto_auto]"><p class="font-fat text-[26px] leading-none uppercase">${day}<span class="mt-1 block font-body text-[15px] normal-case italic">${date}</span></p><p class="text-[15px] leading-snug">${what}</p><p class="text-[15px] tabular-nums ${state === "few" ? "font-bold text-brand" : state === "gone" ? "text-muted line-through" : ""}">${left}</p>${state === "gone" ? `<p class="justify-self-start border-2 border-ink px-4 sm:justify-self-end py-2 font-tall text-[22px] leading-none tracking-[0.08em] whitespace-nowrap uppercase">The Green only · ${price}</p>` : `<a class="justify-self-start bg-ink px-4 sm:justify-self-end py-2 font-tall text-[22px] leading-none tracking-[0.08em] whitespace-nowrap text-surface uppercase">Take a bench · ${price}</a>`}</li>`;

const sample = `<!doctype html>
<title>The bill</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <nav data-name="Links" class="flex flex-wrap items-center justify-center gap-x-8 gap-y-1 px-4 py-5 text-[13px] tracking-[0.22em] uppercase">
    <a class="border-b-2 border-ink">The bill</a><a>The players</a><a>Secure a seat</a><a>Find the Green</a>
  </nav>
  <main class="mx-auto max-w-[900px] px-3 pb-20">
    <div class="border-[6px] border-ink bg-surface p-1 shadow-[0_24px_50px_-28px_oklch(0.2_0.02_60/0.7)]">
      <div class="border border-ink px-4 py-8 sm:px-12 sm:py-10">
        <div class="@container text-center">
          <header data-name="Title" class="grid gap-3">
            <p class="text-[13px] tracking-[0.3em] uppercase sm:text-[15px]">By public desire, and for three nights only</p>
            ${thick}
            ${fit("The Grand", "font-rye", 15.79)}
            ${fit("Midwinter", "font-display", 13.17, "text-brand")}
            ${between("upon Fernwood Green, beneath eleven hundred lanterns")}
            ${fit("Lantern", "font-tuscan", 25.41)}
            ${fit("Fair", "font-wide", 19.4)}
            ${thin}
            ${fit("Thursday 14 · Friday 15 · Saturday 16 January", "font-fat", 4.23, "text-brand", 16)}
            ${fit("Doors at six o’clock · Fireworks at ten precisely", "font-tall", 6.44, "", 22)}
            ${thick}
          </header>

          <section data-name="Players" class="mt-8 grid gap-3">
            <p class="flex items-center justify-center gap-3 text-[13px] tracking-[0.24em] uppercase">${hand()}<span>First appearance in this county of</span></p>
            ${fit("Signora Mira Vale", "font-fat", 10.06)}
            ${fit("Queen of the High Rope", "font-rye", 7.01, "text-brand")}
            <p class="mx-auto max-w-[34rem] text-[16px] leading-snug italic">who will cross the Green at the height of the church clock, carrying a lit lamp in either hand, and take her supper upon the rope.</p>
            ${thin}
            ${fit("Professor Ben Alder", "font-tall", 15.33)}
            ${fit("The Human Barometer", "font-tuscan", 9.42)}
            <p class="mx-auto max-w-[34rem] text-[16px] leading-snug italic">foretells Saturday’s weather from within a sealed tent, or returns every penny taken at the gate.</p>
            ${thick}
            <div class="grid sm:grid-cols-2">
              <div class="@container grid content-center gap-2 px-2 py-4 sm:border-r sm:border-ink sm:pr-6">
                ${fit("Miss Juno Hale", "font-display", 9.63)}
                <p class="text-[16px] italic">and her</p>
                ${fit("Twelve Learned Geese", "font-tall", 14.34, "text-brand")}
              </div>
              <div class="@container grid content-center gap-2 border-t border-ink px-2 py-4 sm:border-t-0 sm:pl-6">
                ${fit("Ana", "font-wide", 22.94)}
                ${fit("The Fire Queen", "font-rye", 10.97)}
              </div>
            </div>
            <div class="bg-ink px-3 py-3 text-surface">${fit("Also · The Hull Brass Band · Roast chestnuts · A skating pond · The penny lottery", "font-tall", 3.31, "tracking-[0.04em]", 20)}</div>
          </section>

          <section data-name="Facts" class="mt-8">
            ${thick}
            <div class="grid divide-line sm:grid-cols-2 sm:divide-x lg:grid-cols-4">
              ${fact("Doors", "Open at six each evening. The lamps are lit at half past, by anyone who brings a taper.")}
              ${fact("Admission", "The Green, €8. A bench by the rope, €14. Children under ten, and all geese, free.")}
              ${fact("Trains", "A late train leaves Fernwood Halt at 23:10 for all stations to the coast.")}
              ${fact("Weather", "Held in frost, snow or fog. In rain the Fair removes to the Corn Hall.")}
            </div>
            ${thin}
          </section>

          <section data-name="Seats" class="mt-8">
            <p class="flex items-center justify-center gap-3 text-[13px] tracking-[0.24em] uppercase">${hand()}<span>Benches are few and the rope is short</span></p>
            <h2 class="mt-2 font-display text-[34px] leading-none uppercase sm:text-[52px]">Secure a seat</h2>
            <ul class="mt-5 border-t-2 border-ink">
              ${night("Thursday", "14 January", "The whole bill, and the lighting of the Great Lamp by the youngest child present.", "86 benches left", "€14", "open")}
              ${night("Friday", "15 January", "The whole bill. Signora Vale crosses twice.", "No benches left", "€8", "gone")}
              ${night("Saturday", "16 January", "The whole bill, the Barometer’s verdict, and fireworks from the mill roof.", "Last 9 benches", "€14", "few")}
            </ul>
          </section>

          <footer data-name="Imprint" class="mt-8 grid gap-2">
            ${thin}
            <p class="text-[13px] italic">Hearth &amp; Hull, Steam Printers, Quay Lane, Fernwood. No money returned after the lamps are lit.</p>
          </footer>
        </div>
      </div>
    </div>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
