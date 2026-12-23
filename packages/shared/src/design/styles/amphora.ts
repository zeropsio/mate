import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Marcellus&family=Marcellus+SC&family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;1,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.76 0.115 55);
  --color-surface: oklch(0.84 0.08 64);
  --color-ink: oklch(0.17 0.01 50);
  --color-muted: oklch(0.31 0.035 45);
  --color-line: oklch(0.56 0.11 45);
  --color-brand: oklch(0.17 0.01 50);
  --color-brand-ink: oklch(0.86 0.08 62);
  --color-figure: oklch(0.17 0.01 50);
  --color-slip: oklch(0.36 0.12 25);
  --font-display: "Marcellus", "Times New Roman", serif;
  --font-label: "Marcellus SC", "Times New Roman", serif;
  --font-body: "Alegreya Sans", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.16 0.008 50);
  --color-surface: oklch(0.215 0.012 50);
  --color-ink: oklch(0.82 0.095 60);
  --color-muted: oklch(0.7 0.075 58);
  --color-line: oklch(0.42 0.08 50);
  --color-brand: oklch(0.74 0.12 54);
  --color-brand-ink: oklch(0.16 0.008 50);
  --color-figure: oklch(0.74 0.12 54);
  --color-slip: oklch(0.93 0.03 85);
}
`;

const guidance = `Do
- Two colours do everything: fired clay and black glaze. Light is black-figure (clay ground, black figures, their inner lines scratched back to clay); dark is red-figure (black ground, clay figures, inner lines in black). Pictures use fill-figure for the body and stroke-paper for the lines inside it, so both themes are true.
- The meander is the rule: a band of the Greek key (one unbroken 2.5 px line, 30 px repeat, a thin line above and below) heads the page and closes it at 35 px; a short centred piece of it at 26 px, a rosette at each end, divides sections. Nothing else divides: no shadows, no cards with rounded corners. Corners are square everywhere.
- One frieze a page: a band of the same flat figure repeated in profile (dolphins, birds, deer), a dot rosette between each, held between two ink lines.
- Headings in Marcellus, 40 to 64 px, sentence case; labels in Marcellus SC, 13 to 15 px, tracked 0.16em; text in Alegreya Sans 17 to 19 px. Numbers of the collection as plain figures in Marcellus.
- Objects stand alone as silhouettes on the clay itself (never on the paler slip), symmetrical, with two or three scratched bands; a caption in small capitals under each: shape, use, date, inventory number.
- The paler slip (surface) is only for fields and the one staged object's disc; the added colour (slip) is for one small mark a screen: a date, a rosette's heart.
- Working pages: a form's fields are slip with a 1.5 px ink border and a small-capital label above; the action is a square black block with clay letters; tables are ruled with 1.5 px ink lines top and bottom and hairlines in the darker clay between rows, figures tabular; a dashboard's numbers are Marcellus at 40 px over a small-capital label, charts drawn as flat black bars on clay.
Never
- Gradients, shadows, rounded corners, a third hue, photographs, marble columns or laurel wreaths as clip art.
- Figures drawn with outlines only, or shaded: they are flat shapes with scratched lines.`;

/** The Greek key, once, for every band of the page. */
const defs = `<svg width="0" height="0" class="absolute" aria-hidden="true"><defs><pattern id="key" width="30" height="26" patternUnits="userSpaceOnUse"><path d="M0 1.5 H30 M0 24.5 H30" fill="none" stroke-width="1.5" class="stroke-ink"/><path d="M0 18 H1.5 V8 H21.5 V13 H11.5 V18 H30" fill="none" stroke-width="2.5" stroke-linecap="square" class="stroke-ink"/></pattern><pattern id="key-large" href="#key" patternTransform="scale(1.35)"/></defs></svg>`;

const band = (classes = "w-full") =>
  `<svg class="block h-[26px] ${classes}" aria-hidden="true"><rect width="100%" height="26" fill="url(#key)"/></svg>`;
/** The same key a third larger: the page's head and foot. */
const bandLarge = `<svg class="block h-[35px] w-full" aria-hidden="true"><rect width="100%" height="35.1" fill="url(#key-large)"/></svg>`;

const rosette = (classes = "size-5") =>
  `<svg viewBox="-12 -12 24 24" class="${classes} shrink-0" aria-hidden="true"><circle r="2.6" class="fill-slip"/>${Array.from({ length: 8 }, (_, index) => `<circle cx="${(8 * Math.cos((index * Math.PI) / 4)).toFixed(2)}" cy="${(8 * Math.sin((index * Math.PI) / 4)).toFixed(2)}" r="2.2" class="fill-figure"/>`).join("")}</svg>`;

const divider = `<div class="flex items-center justify-center gap-4" aria-hidden="true">${rosette()}${band("w-[150px]")}${rosette()}</div>`;

const dolphin = `<svg viewBox="0 0 132 70" class="h-[58px] w-[110px] shrink-0 lg:h-[70px] lg:w-[132px]" aria-hidden="true"><path d="M6 50 C16 22 54 4 92 14 C102 17 110 22 116 28 L130 30 L117 36 C112 40 102 42 92 41 C70 39 46 42 28 56 L24 68 L18 56 L2 60 Z" class="fill-figure"/><path d="M52 15 C56 6 64 1 74 0 C70 6 70 12 74 17 Z" class="fill-figure"/><path d="M88 40 C84 47 76 51 64 52 C70 48 72 44 72 40 Z" class="fill-figure"/><circle cx="106" cy="26" r="1.9" class="fill-paper"/><path d="M34 46 C52 34 74 30 98 33" fill="none" stroke-width="1.3" class="stroke-paper"/><path d="M112 33 L121 32" fill="none" stroke-width="1.1" class="stroke-paper"/></svg>`;

const frieze = `<div data-name="Frieze" class="border-y-[1.5px] border-ink" aria-hidden="true"><div class="flex items-center justify-between gap-6 overflow-hidden px-4 py-5 lg:gap-8 lg:py-6">${Array.from({ length: 9 }, () => `${dolphin}${rosette("size-6")}`).join("")}</div></div>`;

/** A vessel from its right half's outline, mirrored; `inside` are its handles and scratched lines. */
const vessel = (half: string, inside: string, box = "-64 0 128 160") =>
  `<svg viewBox="${box}" class="mx-auto h-[150px]" aria-hidden="true">${inside}<path d="${half}" class="fill-figure"/><path d="${half}" class="fill-figure" transform="scale(-1 1)"/></svg>`;
const handle = (d: string, both = true) =>
  `<path d="${d}" fill="none" stroke-width="4.5" stroke-linecap="round" class="stroke-figure"/>${both ? `<path d="${d}" fill="none" stroke-width="4.5" stroke-linecap="round" class="stroke-figure" transform="scale(-1 1)"/>` : ""}`;
const scratch = (y: number, half: number) =>
  `<path d="M${-half} ${y} H${half}" fill="none" stroke-width="1.2" class="stroke-paper"/>`;
const over = (svg: string, lines: string) => svg.replace("</svg>", `${lines}</svg>`);

const shapes: ReadonlyArray<readonly [string, string, string, string, string]> = [
  [
    "Amphora",
    "Carried wine and oil",
    "c. 540 BC",
    "AG 214",
    over(
      vessel(
        "M0 8 H16 L18 13 L15 17 C12 26 12 34 14 40 C36 48 46 62 46 82 C46 108 30 130 11 139 L11 143 L21 150 L21 154 H0 Z",
        handle("M15 20 C32 20 38 34 33 50"),
      ),
      `${scratch(44, 16)}${scratch(72, 43)}${scratch(77, 44)}${scratch(132, 18)}`,
    ),
  ],
  [
    "Kylix",
    "The drinking cup",
    "c. 510 BC",
    "AG 077",
    over(
      vessel(
        "M0 58 H52 C50 80 30 92 7 95 L6 122 L24 130 L24 134 H0 Z",
        handle("M50 64 C64 56 66 72 48 74"),
        "-70 0 140 160",
      ),
      `${scratch(64, 49)}${scratch(96, 5)}${scratch(120, 5)}`,
    ),
  ],
  [
    "Krater",
    "Wine mixed with water",
    "c. 460 BC",
    "AG 131",
    over(
      vessel(
        "M0 20 H44 L46 27 L39 31 C41 62 38 98 17 119 L12 125 L28 138 L28 144 H0 Z",
        handle("M39 52 C54 48 54 68 38 66"),
      ),
      `${scratch(36, 38)}${scratch(41, 38)}${scratch(100, 29)}${scratch(122, 12)}`,
    ),
  ],
  [
    "Hydria",
    "Water from the spring",
    "c. 520 BC",
    "AG 302",
    over(
      vessel(
        "M0 14 H19 L21 19 L14 23 L12 38 C32 40 48 52 48 72 C48 102 28 128 13 136 L22 146 L22 150 H0 Z",
        handle("M46 70 C60 64 60 84 45 82"),
      ),
      `${scratch(40, 13)}${scratch(58, 40)}${scratch(63, 43)}${scratch(118, 27)}`,
    ),
  ],
  [
    "Lekythos",
    "Oil for the grave",
    "c. 470 BC",
    "AG 019",
    over(
      vessel(
        "M0 6 H10 L11 14 L5 19 L4 36 L21 44 V110 C21 126 12 134 8 137 L17 143 L17 148 H0 Z",
        handle("M5 20 C22 20 24 34 19 43", false),
      ),
      `${scratch(48, 20)}${scratch(54, 20)}${scratch(104, 20)}${scratch(138, 7)}`,
    ),
  ],
  [
    "Oinochoe",
    "The pouring jug",
    "c. 600 BC",
    "AG 255",
    over(
      vessel(
        "M0 17 L15 12 L19 18 L10 27 L9 42 C30 48 42 64 42 84 C42 112 26 130 13 135 L19 142 L19 146 H0 Z",
        `<path d="M-11 20 C-36 6 -46 44 -32 60" fill="none" stroke-width="4.5" stroke-linecap="round" class="stroke-figure"/>`,
      ),
      `${scratch(44, 10)}${scratch(66, 36)}${scratch(71, 38)}${scratch(120, 25)}`,
    ),
  ],
];

const feathers = [5, 5, 5, 4, 3]
  .map((count, row) =>
    Array.from(
      { length: count },
      (_, column) =>
        `<circle cx="${(column - (count - 1) / 2) * 7}" cy="${180 + row * 7.5}" r="1.3" class="fill-paper"/>`,
    ).join(""),
  )
  .join("");

const sprig = (side: 1 | -1) =>
  `<g transform="scale(${side} 1)"><path d="M34 228 C44 196 44 160 36 130" fill="none" stroke-width="1.6" class="stroke-figure"/>${[
    0, 1, 2, 3, 4, 5,
  ]
    .map((index) => {
      const y = 214 - index * 16;
      const x = 39 + (index < 3 ? index : 5 - index) * 1.2;
      return `<ellipse cx="${x + 7}" cy="${y - 4}" rx="7.5" ry="2.6" transform="rotate(-38 ${x + 7} ${y - 4})" class="fill-figure"/><ellipse cx="${x - 7}" cy="${y + 2}" rx="7.5" ry="2.6" transform="rotate(38 ${x - 7} ${y + 2})" class="fill-figure"/>`;
    })
    .join("")}<circle cx="45" cy="176" r="2.6" class="fill-slip"/></g>`;

/** The belly amphora of the hero: a reserved panel with an owl between two olive sprigs. */
const hero = `<svg viewBox="-150 -6 300 340" class="h-auto w-full max-w-[340px] lg:max-w-[476px]" role="img" aria-label="A black belly amphora; in its panel an owl stands between two olive sprigs"><circle cx="0" cy="170" r="146" class="fill-surface"/><path d="M-120 322 H120" stroke-width="1.5" class="stroke-ink"/><path d="M31 34 C74 34 88 72 70 100" fill="none" stroke-width="10" stroke-linecap="round" class="stroke-figure"/><path d="M31 34 C74 34 88 72 70 100" fill="none" stroke-width="10" stroke-linecap="round" class="stroke-figure" transform="scale(-1 1)"/><path id="belly" d="M0 12 H35 L38 21 L32 29 C27 44 27 58 34 70 C84 92 98 150 90 198 C82 244 52 282 27 293 L27 299 L47 311 L47 319 H0 Z" class="fill-figure"/><path d="M0 12 H35 L38 21 L32 29 C27 44 27 58 34 70 C84 92 98 150 90 198 C82 244 52 282 27 293 L27 299 L47 311 L47 319 H0 Z" class="fill-figure" transform="scale(-1 1)"/><path d="M-33 30 H33 M-29 62 H29 M-28 66 H28" fill="none" stroke-width="1.3" class="stroke-surface"/>${[-3, -2, -1, 0, 1, 2, 3].map((index) => `<path d="M${index * 8 - 2.6} 36 Q${index * 8} 30 ${index * 8 + 2.6} 36 V56 H${index * 8 - 2.6} Z" class="${index % 2 === 0 ? "fill-surface" : "fill-slip"}" opacity="${index % 2 === 0 ? 1 : 0.9}"/>`).join("")}<path d="M-64 116 H64 C70 150 70 196 62 234 H-62 C-70 196 -70 150 -64 116 Z" class="fill-surface"/><path d="M-60 122 H60 M-59 228 H59" fill="none" stroke-width="1.2" class="stroke-figure"/>${sprig(1)}${sprig(-1)}<ellipse cx="0" cy="194" rx="21" ry="29" class="fill-figure"/><circle cx="0" cy="154" r="20" class="fill-figure"/><circle cx="-8.5" cy="152" r="7.4" class="fill-surface"/><circle cx="8.5" cy="152" r="7.4" class="fill-surface"/><circle cx="-8.5" cy="152" r="3.2" class="fill-figure"/><circle cx="8.5" cy="152" r="3.2" class="fill-figure"/><path d="M0 157 L-3 164 H3 Z" class="fill-surface"/><g transform="translate(0 -2)">${feathers.replaceAll("fill-paper", "fill-surface")}</g><path d="M-9 222 V228 M-9 228 L-14 231 M-9 228 L-4 231 M9 222 V228 M9 228 L4 231 M9 228 L14 231" fill="none" stroke-width="1.6" stroke-linecap="round" class="stroke-figure"/><path d="M-52 250 H52 C44 268 36 282 27 292 H-27 C-36 282 -44 268 -52 250 Z" class="fill-surface"/>${[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((index) => `<path d="M${index * 6 - 2.7} 292 L${index * 11} 254 L${index * 6 + 2.7} 292 Z" class="fill-figure"/>`).join("")}<path d="M-46 303 H46" fill="none" stroke-width="1.3" class="stroke-surface"/></svg>`;

const sample = `<!doctype html>
<title>Collection</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  ${defs}
  ${bandLarge}
  <header data-name="Header" class="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-5 lg:px-10">
    <p class="flex items-baseline gap-3"><span class="font-label text-[24px] tracking-[0.22em]">Aigialos</span><span class="hidden text-[15px] text-muted sm:inline">Museum of the Potters' Quarter</span></p>
    <nav class="flex flex-wrap items-center gap-x-7 gap-y-2 font-label text-[15px] tracking-[0.16em]"><a class="border-b-[1.5px] border-ink pb-0.5">Collection</a><a>Visit</a><a>Workshops</a><a class="bg-brand px-4 py-2 text-brand-ink">Tickets</a></nav>
  </header>
  <main>
    <section data-name="Hero" class="mx-auto grid max-w-[1240px] items-center gap-8 px-5 pt-4 pb-10 lg:grid-cols-[1.08fr_0.92fr] lg:px-10 lg:pt-2 lg:pb-8">
      <div class="min-w-0">
        <p class="flex items-center gap-3 font-label text-[14px] tracking-[0.18em]">${rosette("size-4")}Room III · open since March</p>
        <h1 class="mt-5 font-display text-[40px] leading-[1.04] lg:text-[68px]">Six hundred stories, told in black on fired clay.</h1>
        <p class="mt-6 max-w-[520px] text-[19px] leading-[1.5]">Every vessel in the potters' quarter was made to be used at a table, a well or a grave. We show them the way they stood: alone, at eye level, with the hand that painted them named where we know it.</p>
        <div class="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4"><a class="bg-brand px-7 py-3.5 font-label text-[16px] tracking-[0.16em] text-brand-ink">Plan a visit</a><a class="border-b-[1.5px] border-ink pb-0.5 font-label text-[16px] tracking-[0.16em]">Browse 612 vessels</a></div>
        <dl class="mt-10 grid max-w-[520px] grid-cols-3 border-t-[1.5px] border-ink">
          <div class="pt-3 pr-4"><dd class="font-display text-[30px] leading-none lg:text-[40px]">612</dd><dt class="mt-1.5 font-label text-[13px] tracking-[0.14em] text-muted">vessels shown</dt></div>
          <div class="border-l border-line pt-3 pr-4 pl-4"><dd class="font-display text-[30px] leading-none lg:text-[40px]">41</dd><dt class="mt-1.5 font-label text-[13px] tracking-[0.14em] text-muted">painters named</dt></div>
          <div class="border-l border-line pt-3 pl-4"><dd class="font-display text-[30px] leading-none lg:text-[40px]">9–17</dd><dt class="mt-1.5 font-label text-[13px] tracking-[0.14em] text-muted">open today</dt></div>
        </dl>
      </div>
      <figure class="flex min-w-0 flex-col items-center">${hero}<figcaption class="mt-3 text-center font-label text-[13px] tracking-[0.14em] text-muted">Belly amphora with owl · c. 530 BC · inv. AG 214</figcaption></figure>
    </section>
    ${frieze}
    <section data-name="Shapes" class="mx-auto max-w-[1240px] px-5 py-16 lg:px-10 lg:py-20">
      ${divider}
      <h2 class="mt-7 text-center font-display text-[36px] leading-tight lg:text-[44px]">Six shapes of the feast</h2>
      <p class="mx-auto mt-3 max-w-[560px] text-center text-[18px] text-muted">A potter threw the same forms for three hundred years. Learn the six and you can read any shelf in the room.</p>
      <ul class="mt-12 grid grid-cols-2 gap-y-12 md:grid-cols-3 lg:grid-cols-6">
        ${shapes
          .map(
            ([name, use, date, number, picture], index) =>
              `<li class="px-3 text-center ${index === 0 ? "" : "lg:border-l lg:border-line"}">${picture}<h3 class="mt-5 font-label text-[18px] tracking-[0.16em]">${name}</h3><p class="mt-1 text-[16px]">${use}</p><p class="mt-2 font-label text-[13px] tracking-[0.12em] text-muted">${date} · ${number}</p></li>`,
          )
          .join("\n        ")}
      </ul>
    </section>
    <section data-name="Visit" class="border-t-[1.5px] border-ink">
      <div class="mx-auto grid max-w-[1240px] gap-12 px-5 py-16 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:px-10 lg:py-20">
        <div>
          <h2 class="font-display text-[36px] leading-tight lg:text-[44px]">This week in the quarter</h2>
          <table class="mt-7 w-full border-y-[1.5px] border-ink text-left text-[17px] tabular-nums">
            <thead><tr class="font-label text-[13px] tracking-[0.14em] text-muted"><th class="py-2.5 pr-3 font-normal">Day</th><th class="hidden py-2.5 pr-3 font-normal sm:table-cell">Hours</th><th class="py-2.5 pr-3 font-normal">In the workshop</th><th class="py-2.5 text-right font-normal">Places</th></tr></thead>
            <tbody>
              <tr class="border-t border-line"><td class="py-3 pr-3 align-top font-display text-[17px] sm:text-[19px]">Wednesday</td><td class="hidden py-3 pr-3 sm:table-cell">9–17</td><td class="py-3 pr-3">Throwing a kylix on the kick wheel</td><td class="py-3 text-right">4 of 8</td></tr>
              <tr class="border-t border-line"><td class="py-3 pr-3 align-top font-display text-[17px] sm:text-[19px]">Thursday</td><td class="hidden py-3 pr-3 sm:table-cell">9–20</td><td class="py-3 pr-3">Evening talk: who was the Owl Painter?</td><td class="py-3 text-right">22 of 60</td></tr>
              <tr class="border-t border-line"><td class="py-3 pr-3 align-top font-display text-[17px] sm:text-[19px]">Friday</td><td class="hidden py-3 pr-3 sm:table-cell">9–17</td><td class="py-3 pr-3">Mixing the black: slip, ash and three firings</td><td class="py-3 text-right"><span class="bg-brand px-2 py-0.5 font-label text-[13px] tracking-[0.12em] text-brand-ink">Full</span></td></tr>
              <tr class="border-t border-line"><td class="py-3 pr-3 align-top font-display text-[17px] sm:text-[19px]">Saturday</td><td class="hidden py-3 pr-3 sm:table-cell">10–18</td><td class="py-3 pr-3">Children scratch their own frieze</td><td class="py-3 text-right">11 of 16</td></tr>
              <tr class="border-t border-line"><td class="py-3 pr-3 align-top font-display text-[17px] sm:text-[19px]">Sunday</td><td class="hidden py-3 pr-3 sm:table-cell">10–14</td><td class="py-3 pr-3 text-muted">The kiln rests</td><td class="py-3 text-right text-muted">—</td></tr>
            </tbody>
          </table>
          <p class="mt-5 max-w-[560px] text-[16px] text-muted"><span class="text-slip">Closed Monday and Tuesday.</span> The last entry is forty minutes before closing; the workshop door is on Kiln Lane.</p>
        </div>
        <form data-name="Reserve" class="self-start border-[1.5px] border-ink p-6 lg:p-8">
          <h3 class="font-display text-[28px] leading-tight">A place at the wheel</h3>
          <p class="mt-2 text-[16px] text-muted">Two hours, clay and an apron. Your cup is fired and posted to you.</p>
          <label class="mt-6 block font-label text-[13px] tracking-[0.14em]">Name<span class="mt-1.5 block border-[1.5px] border-ink bg-surface px-3 py-2.5 font-body text-[17px] tracking-normal">Mira Halloran</span></label>
          <div class="mt-4 grid grid-cols-2 gap-4"><label class="block font-label text-[13px] tracking-[0.14em]">Day<span class="mt-1.5 flex items-center justify-between border-[1.5px] border-ink bg-surface px-3 py-2.5 font-body text-[17px] tracking-normal">Wednesday<svg viewBox="0 0 10 6" class="h-1.5 w-2.5" aria-hidden="true"><path d="M0 0 L5 6 L10 0 Z" class="fill-ink"/></svg></span></label><label class="block font-label text-[13px] tracking-[0.14em]">Places<span class="mt-1.5 block border-[1.5px] border-ink bg-surface px-3 py-2.5 font-body text-[17px] tracking-normal tabular-nums">2</span></label></div>
          <p class="mt-6 flex items-baseline justify-between border-t border-line pt-4"><span class="font-label text-[13px] tracking-[0.14em] text-muted">Two places</span><span class="font-display text-[28px]">€ 58</span></p>
          <button type="button" class="mt-5 w-full bg-brand py-3.5 font-label text-[16px] tracking-[0.16em] text-brand-ink">Reserve</button>
        </form>
      </div>
    </section>
  </main>
  <footer data-name="Footer">
    ${bandLarge}
    <div class="mx-auto flex max-w-[1240px] flex-wrap items-baseline justify-between gap-3 px-5 py-6 text-[15px] text-muted lg:px-10"><p><span class="font-label tracking-[0.18em] text-ink">Aigialos</span> · 4 Kiln Lane, the old harbour</p><p>"Timon made me": scratched under the foot of AG 214</p></div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
