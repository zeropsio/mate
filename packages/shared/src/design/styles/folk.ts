import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Yeseva+One&family=Golos+Text:wght@400;500;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.955 0.016 85);
  --color-surface: oklch(0.985 0.009 85);
  --color-ink: oklch(0.29 0.095 264);
  --color-muted: oklch(0.45 0.055 264);
  --color-line: oklch(0.85 0.028 85);
  --color-brand: oklch(0.5 0.19 27);
  --color-brand-ink: oklch(0.985 0.009 85);
  --color-mustard: oklch(0.78 0.14 84);
  --color-mustard-ink: oklch(0.25 0.085 264);
  --color-leaf: oklch(0.5 0.1 152);
  --font-display: "Yeseva One", Georgia, serif;
  --font-body: "Golos Text", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.245 0.075 266);
  --color-surface: oklch(0.295 0.082 266);
  --color-ink: oklch(0.95 0.016 85);
  --color-muted: oklch(0.79 0.035 266);
  --color-line: oklch(0.4 0.075 266);
  --color-brand: oklch(0.69 0.175 27);
  --color-brand-ink: oklch(0.17 0.055 266);
  --color-mustard: oklch(0.83 0.14 84);
  --color-mustard-ink: oklch(0.17 0.055 266);
  --color-leaf: oklch(0.74 0.12 152);
}
`;

const guidance = `Do
- Embroidery on cloth: flat motifs in red (brand) and the ink's deep blue on linen, mustard for flower hearts and beaks, green only for leaves. No outlines, no shading: one flat thread colour beside another.
- Every picture has a mirror axis: draw one half (a branch, a bird facing the stem, a flower) and repeat it with transform="scale(-1 1)". The hero is a tree of life, 480 to 560 px tall: a straight stem from a heart, three pairs of curved branches ending in a rosette, a tulip and a bud, almond leaves in pairs, two birds facing each other.
- The cross-stitch band is the signature: small x stitches on a 5 px grid, drawn as an SVG pattern (two 1.3 px strokes per stitch), 13 rows for a page band (diamonds between two solid rows), 5 or 6 rows for a panel's border (a zigzag, or hearts and flowers).
- Panels are bg-surface with a stitched band along the top and the bottom and nothing at the sides; sections are parted by a full-width band or by the woven band (red, 22 px, linen diamonds between two blue lines).
- Headings in Yeseva One, 64 to 80 px for the page's, 28 to 40 px for sections, never bold or uppercase; text in Golos Text 16 to 18 px; labels Golos 700, 13 px, capitals, tracking 0.12em, in red.
- Red carries the action (a square-cornered button, text in brand-ink) and the stitches that mark a yes.
- Working pages: a field is bg-paper with a 2 px ink line under it and its label above in red capitals; a table has a 2 px ink rule under its head, 1 px line rules between rows, and marks its yes cells with a red stitch (×); a dashboard is panels between bands, one figure in Yeseva each; page headings stay under 56 px.
Never
- Rounded cards, shadows, gradients, photographs or a border all round a panel.
- A motif without its mirror, more than four thread colours, or a band used as a background behind text.`;

const n = (value: number) => String(Math.round(value * 10) / 10);

/** Cross-stitches on a grid: each letter of a row one stitch (r red, b blue, m mustard, . none). */
const stitches = (rows: ReadonlyArray<string>, unit: number) => {
  const inset = unit * 0.16;
  const leg = unit - inset * 2;
  const tones: ReadonlyArray<readonly [letter: string, tone: string]> = [
    ["r", "stroke-brand"],
    ["b", "stroke-ink"],
    ["m", "stroke-mustard"],
  ];
  return tones
    .map(([letter, tone]) => {
      let path = "";
      rows.forEach((row, y) => {
        [...row].forEach((cell, x) => {
          if (cell !== letter) return;
          path += `M${n(x * unit + inset)} ${n(y * unit + inset)}l${n(leg)} ${n(leg)}m0 ${n(-leg)}l${n(-leg)} ${n(leg)}`;
        });
      });
      return path === ""
        ? ""
        : `<path class="${tone}" fill="none" stroke-width="${n(unit * 0.27)}" stroke-linecap="round" d="${path}"/>`;
    })
    .join("");
};

const DIAMONDS = [
  "bbbbbbbbbbbb",
  "............",
  ".....r.....b",
  "....rrr.....",
  "...rr.rr....",
  "..rr.b.rr...",
  ".rr.bmb.rr.b",
  "..rr.b.rr...",
  "...rr.rr....",
  "....rrr.....",
  ".....r.....b",
  "............",
  "bbbbbbbbbbbb",
];
const ZIGZAG = ["r...r...", ".r.r.r.r", "..r...r.", "........", "b.b.b.b."];
const HEARTS = [
  ".rr.rr....b.....",
  "rrrrrrr..bbb....",
  "rrrrrrr.bbmbb...",
  ".rrrrr...bbb....",
  "..rrr.....b.....",
  "...r............",
];

const UNIT = 5;
const pattern = (id: string, rows: ReadonlyArray<string>) =>
  `<pattern id="${id}" width="${rows[0]!.length * UNIT}" height="${rows.length * UNIT}" patternUnits="userSpaceOnUse">${stitches(rows, UNIT)}</pattern>`;

const patterns = `<svg class="absolute h-0 w-0" aria-hidden="true"><defs>${pattern("folk-diamonds", DIAMONDS)}${pattern("folk-zigzag", ZIGZAG)}${pattern("folk-hearts", HEARTS)}<pattern id="folk-woven" width="28" height="22" patternUnits="userSpaceOnUse"><rect class="fill-brand" width="28" height="22"/><rect class="fill-ink" width="28" height="3"/><rect class="fill-ink" y="19" width="28" height="3"/><path class="fill-paper" d="M14 5l7 6l-7 6l-7-6z"/><path class="fill-mustard" d="M0 8l3.5 3l-3.5 3zM28 8l-3.5 3l3.5 3z"/></pattern></defs></svg>`;

/** A band of one pattern across its place: `rows` stitches tall. */
const band = (id: string, rows: number, classes = "") =>
  `<svg class="block w-full ${classes}" height="${rows * UNIT}" aria-hidden="true"><rect width="100%" height="100%" fill="url(#folk-${id})"/></svg>`;
const woven = `<svg class="block w-full" height="22" aria-hidden="true"><rect width="100%" height="100%" fill="url(#folk-woven)"/></svg>`;

/** An almond leaf from 0,0 along x. */
const almond = (length: number) =>
  `M0 0C${n(length * 0.3)} ${n(-length * 0.34)} ${n(length * 0.72)} ${n(-length * 0.3)} ${length} 0C${n(length * 0.72)} ${n(length * 0.3)} ${n(length * 0.3)} ${n(length * 0.34)} 0 0Z`;
const leafAt = (x: number, y: number, turn: number, length = 30, tone = "fill-leaf") =>
  `<path class="${tone}" transform="translate(${x} ${y}) rotate(${turn})" d="${almond(length)}"/>`;

/** A tulip standing on 0,0: two red petals curling out, a mustard one between, a blue cup. */
const tulip = (at: string) =>
  `<g transform="${at}"><path class="fill-brand" d="M3 -3C20 -10 40 -30 41 -64C24 -55 8 -34 3 -3ZM-3 -3C-20 -10 -40 -30 -41 -64C-24 -55 -8 -34 -3 -3Z"/><path class="fill-mustard" d="M0 0C-13 -28 -11 -62 0 -84C11 -62 13 -28 0 0Z"/><path class="fill-ink" d="M-15 -4C-10 8 10 8 15 -4C8 2 -8 2 -15 -4Z"/></g>`;

/** A round flower: petals in a ring, a heart of a second colour, a blue eye. */
const rosette = (
  x: number,
  y: number,
  petals: number,
  ring: number,
  size: number,
  tone: string,
  heart: string,
) =>
  `<g transform="translate(${x} ${y})">${Array.from({ length: petals }, (_, index) => {
    const angle = (index / petals) * Math.PI * 2;
    return `<circle class="${tone}" cx="${n(Math.cos(angle) * ring)}" cy="${n(Math.sin(angle) * ring)}" r="${size}"/>`;
  }).join(
    "",
  )}<circle class="${heart}" r="${n(ring * 0.56)}"/><circle class="fill-ink" r="${n(ring * 0.22)}"/></g>`;

const HEART = "M0 38C-50 2 -44 -38 -20 -38C-8 -38 0 -28 0 -20C0 -28 8 -38 20 -38C44 -38 50 2 0 38Z";

/** A bird standing on 0,0 and looking left: its pair is its mirror. */
const bird = (at: string) =>
  `<g transform="${at}"><path class="stroke-ink" fill="none" stroke-width="2.8" stroke-linecap="round" d="M-2 -10L-5 0M12 -10L10 0"/>${leafAt(56, -44, -32, 46, "fill-mustard")}${leafAt(58, -42, 18, 44, "fill-mustard")}${leafAt(58, -44, -7, 52, "fill-ink")}<path class="fill-brand" d="M-36 -40C-36 -64 -8 -72 14 -58C32 -48 48 -42 66 -46C58 -24 36 -9 10 -9C-16 -9 -36 -18 -36 -40Z"/><circle class="fill-brand" cx="-30" cy="-60" r="17"/><path class="fill-mustard" d="M-45 -67L-63 -59L-45 -53Z"/><path class="fill-ink" d="M-10 -46C6 -61 32 -57 43 -42C26 -29 4 -30 -10 -46Z"/><path class="stroke-paper" fill="none" stroke-width="2.2" stroke-linecap="round" d="M3 -46L27 -43M7 -39L24 -38"/><circle class="fill-paper" cx="-21" cy="-31" r="2.6"/><circle class="fill-paper" cx="-13" cy="-21" r="2.6"/><circle class="fill-paper" cx="-2" cy="-15" r="2.6"/><circle class="fill-paper" cx="-33" cy="-63" r="4"/><circle class="fill-ink" cx="-34" cy="-63" r="1.8"/></g>`;

const mirrored = (half: string) => `${half}<g transform="scale(-1 1)">${half}</g>`;

const branch = (path: string) =>
  `<path class="stroke-ink" fill="none" stroke-width="5.5" stroke-linecap="round" d="${path}"/>`;

const treeHalf = [
  branch("M0 478C70 488 140 484 196 448"),
  branch("M0 362C60 362 132 342 172 288"),
  branch("M0 252C40 248 84 228 104 182"),
  branch("M98 349C100 332 104 318 112 306"),
  tulip("translate(113 304) rotate(14) scale(0.44)"),
  leafAt(38, 483, 62),
  leafAt(80, 488, 66, 26),
  leafAt(118, 484, 58),
  leafAt(160, 470, -8, 26),
  leafAt(56, 360, -62),
  leafAt(60, 363, 58),
  leafAt(84, 357, 64, 26),
  leafAt(122, 338, -84, 28),
  leafAt(128, 340, 26, 28),
  leafAt(40, 248, -70, 26),
  leafAt(46, 250, 52, 26),
  leafAt(72, 236, -58, 24),
  leafAt(78, 238, 38, 24),
  leafAt(92, 208, 8, 24),
  rosette(216, 430, 8, 24, 11.5, "fill-brand", "fill-mustard"),
  tulip("translate(174 286) rotate(32) scale(0.82)"),
  rosette(110, 162, 7, 19, 9.5, "fill-mustard", "fill-brand"),
  `<circle class="fill-brand" cx="226" cy="352" r="5"/><circle class="fill-brand" cx="240" cy="364" r="5"/><circle class="fill-mustard" cx="224" cy="370" r="5"/>`,
  `<circle class="fill-brand" cx="164" cy="122" r="4.5"/><circle class="fill-mustard" cx="176" cy="136" r="4.5"/>`,
  `<circle class="fill-ink" cx="50" cy="96" r="4.5"/><circle class="fill-brand" cx="64" cy="108" r="4.5"/>`,
  `<path class="fill-brand" transform="translate(236 276) scale(0.3)" d="${HEART}"/>`,
  bird("translate(76 484) scale(0.94)"),
].join("");

const tree = `<svg class="mx-auto block h-auto w-full max-w-[600px]" viewBox="-266 46 532 520" role="img" aria-label="A tree of life in red, blue and mustard: a tulip on a straight stem, three pairs of flowering branches and two birds facing each other">
  <path class="stroke-ink" fill="none" stroke-width="6" stroke-linecap="round" d="M0 150L0 492"/>
  ${mirrored(treeHalf)}
  ${tulip("translate(0 152) scale(1.18)")}
  <path class="fill-brand" transform="translate(0 524)" d="${HEART}"/>
  <path class="fill-paper" transform="translate(0 518) scale(0.36)" d="${HEART}"/>
</svg>`;

const sprig = `<svg class="mx-auto block h-[136px] w-[176px]" viewBox="-75 -116 150 124" aria-hidden="true"><path class="stroke-ink" fill="none" stroke-width="4" stroke-linecap="round" d="M0 0L0 -40"/>${mirrored(`${leafAt(2, -10, -30, 34)}${leafAt(2, -24, -52, 26, "fill-ink")}<circle class="fill-mustard" cx="52" cy="-58" r="5"/>`)}${tulip("translate(0 -38) scale(0.86)")}</svg>`;
const pair = `<svg class="mx-auto block h-auto w-full max-w-[300px]" viewBox="-135 -104 270 112" aria-hidden="true">${mirrored(bird("translate(48 0) scale(0.82)"))}<path class="fill-brand" transform="translate(0 -84) scale(0.3)" d="${HEART}"/></svg>`;
const wreath = `<svg class="mx-auto block h-[136px] w-[176px]" viewBox="-75 -64 150 124" aria-hidden="true">${mirrored(`${leafAt(8, 50, -28, 34)}${leafAt(40, 34, -62, 30, "fill-ink")}${leafAt(56, 4, -98, 28)}<circle class="fill-mustard" cx="44" cy="-34" r="5.5"/>`)}${rosette(0, -4, 8, 21, 10, "fill-brand", "fill-mustard")}</svg>`;

const card = (picture: string, name: string, words: string, days: string, price: string) =>
  `<article class="bg-surface">${band("zigzag", 5)}<div class="px-7 pt-7 pb-8 text-center">${picture}<h3 class="mt-5 font-display text-[30px] leading-tight">${name}</h3><p class="mx-auto mt-2 max-w-[28ch] text-[16px] text-muted">${words}</p><p class="mt-5 flex items-baseline justify-center gap-4"><span class="text-[13px] font-bold tracking-[0.12em] text-brand uppercase">${days}</span><span class="font-display text-[26px]">${price}</span></p></div>${band("zigzag", 5, "-scale-y-100")}</article>`;

const baked = (days: string) =>
  [...days]
    .map((day) =>
      day === "x"
        ? `<td class="w-9 text-center text-[20px] leading-none font-bold text-brand">×</td>`
        : `<td class="w-9 text-center text-muted">·</td>`,
    )
    .join("");
const loaf = (name: string, weight: string, days: string, price: string) =>
  `<tr class="border-b border-line"><th scope="row" class="py-3 pr-4 text-left text-[17px] font-medium">${name}<span class="block text-[14px] font-normal text-muted sm:hidden">${weight}</span></th><td class="hidden pr-4 text-[15px] text-muted sm:table-cell">${weight}</td>${baked(days)}<td class="pl-4 text-right font-display text-[20px] tabular-nums">${price}</td></tr>`;

const field = (label: string, value: string) =>
  `<label class="block text-[13px] font-bold tracking-[0.12em] text-brand uppercase">${label}<span class="mt-2 block border-b-2 border-ink bg-paper px-3 py-2.5 text-[17px] font-normal tracking-normal text-ink normal-case">${value}</span></label>`;

const sample = `<!doctype html>
<title>Bakery</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  ${patterns}
  <header data-name="Header" class="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-5">
    <p class="flex items-center gap-3"><svg class="h-7 w-7" viewBox="-50 -42 100 84" aria-hidden="true"><path class="fill-brand" d="${HEART}"/></svg><span class="font-display text-[28px] leading-none">Mira’s Oven</span><span class="hidden text-[13px] font-bold tracking-[0.12em] text-muted uppercase sm:inline">Bakehouse · Fernwood</span></p>
    <nav class="flex flex-wrap items-center gap-x-7 gap-y-2 text-[15px] font-medium">
      <a class="border-b-2 border-brand pb-0.5">This week</a><a>Feast days</a><a>The oven</a>
      <a class="bg-brand px-5 py-2.5 font-bold text-brand-ink">Order bread</a>
    </nav>
  </header>
  ${band("diamonds", 13)}

  <main>
    <section data-name="Hero" class="mx-auto grid max-w-[1240px] gap-10 px-6 py-12 lg:grid-cols-[1fr_600px] lg:items-center lg:gap-14 lg:py-9">
      <div>
        <p class="text-[13px] font-bold tracking-[0.12em] text-brand uppercase">Baking in Fernwood since 1931</p>
        <h1 class="mt-4 font-display text-[44px] leading-[1.04] sm:text-[60px] lg:text-[72px]">Rye for the week, honey cake for the feast.</h1>
        <p class="mt-5 max-w-[46ch] text-[18px] leading-relaxed text-muted">Mira lights the oven at three. By seven the rye is out, the poppy seed rolls are warm and the door is open. When the racks are empty, we close.</p>
        <div class="mt-7 flex flex-wrap items-center gap-6">
          <a class="bg-brand px-7 py-3.5 text-[17px] font-bold text-brand-ink">Order for Saturday</a>
          <a class="border-b-2 border-ink pb-0.5 text-[17px] font-medium">See the week’s bake</a>
        </div>
        ${band("hearts", 6, "mt-8 max-w-[480px]")}
        <dl class="mt-5 grid max-w-[480px] grid-cols-3 gap-6">
          <div><dd class="font-display text-[26px] leading-none sm:text-[34px]">3:00</dd><dt class="mt-2 text-[14px] text-muted">the oven is lit</dt></div>
          <div><dd class="font-display text-[26px] leading-none sm:text-[34px]">11</dd><dt class="mt-2 text-[14px] text-muted">breads and cakes</dt></div>
          <div><dd class="font-display text-[26px] leading-none sm:text-[34px]">4 days</dd><dt class="mt-2 text-[14px] text-muted">a rye loaf keeps</dt></div>
        </dl>
      </div>
      ${tree}
    </section>
    ${woven}

    <section data-name="This week" class="mx-auto max-w-[1240px] px-6 py-14">
      <div class="text-center">
        <p class="text-[13px] font-bold tracking-[0.12em] text-brand uppercase">From Tuesday 12 January</p>
        <h2 class="mt-3 font-display text-[36px] leading-tight lg:text-[44px]">Three things worth the walk</h2>
      </div>
      <div class="mt-10 grid gap-8 lg:grid-cols-3">
        ${card(sprig, "Dark rye", "Three days of sourdough, caraway and a crust that sings when it cools.", "Tue · Thu · Sat", "€5.40")}
        ${card(pair, "Poppy seed roll", "Rolled thin, more poppy than dough, with a little lemon peel.", "Fri · Sat", "€7.80")}
        ${card(wreath, "Honey cake", "Eight layers and sour cream, left one night in the cellar.", "Feast days, to order", "€24")}
      </div>
    </section>

    <section data-name="Order" class="mx-auto grid max-w-[1240px] gap-12 px-6 pb-20 lg:grid-cols-[1fr_440px] lg:gap-16 lg:pb-16">
      <div class="min-w-0">
        <h2 class="font-display text-[32px] leading-tight lg:text-[40px]">The week’s bake</h2>
        <div class="mt-6 overflow-x-auto">
          <table class="w-full min-w-[420px] border-collapse">
            <thead><tr class="border-b-2 border-ink text-[13px] font-bold tracking-[0.12em] text-muted uppercase"><th class="pb-2.5 text-left font-bold">Loaf</th><th class="hidden pb-2.5 text-left font-bold sm:table-cell">Weight</th><th class="w-9 pb-2.5">M</th><th class="w-9 pb-2.5">T</th><th class="w-9 pb-2.5">W</th><th class="w-9 pb-2.5">T</th><th class="w-9 pb-2.5">F</th><th class="w-9 pb-2.5">S</th><th class="pb-2.5 pl-4 text-right font-bold">Each</th></tr></thead>
            <tbody>
              ${loaf("Dark rye", "1 kg", ".x.x.x", "€5.40")}
              ${loaf("Wheat and rye", "800 g", "xxxxxx", "€4.60")}
              ${loaf("Caraway sticks", "90 g", "xxxxxx", "€0.90")}
              ${loaf("Plum buns", "110 g", "..x..x", "€1.60")}
              ${loaf("Poppy seed roll", "600 g", "....xx", "€7.80")}
              ${loaf("Braided loaf", "700 g", ".....x", "€6.20")}
            </tbody>
          </table>
        </div>
        <p class="mt-4 text-[15px] text-muted">A red stitch marks a baking day. Closed on Sundays and on the three feast days.</p>
      </div>
      <form data-name="Order form" class="min-w-0 self-start bg-surface">
        ${band("hearts", 6)}
        <div class="grid gap-6 px-7 pt-7 pb-8">
          <h2 class="font-display text-[28px] leading-tight">Order for Saturday</h2>
          ${field("Name", "Ana Lindqvist")}
          <div class="grid grid-cols-2 gap-5">${field("Loaf", "Dark rye, 1 kg")}${field("How many", "2")}</div>
          ${field("Collect at", "8:30, at the side window")}
          <div class="flex flex-wrap items-center justify-between gap-4">
            <p><span class="block text-[13px] font-bold tracking-[0.12em] text-muted uppercase">To pay at the window</span><span class="font-display text-[34px] leading-none tabular-nums">€10.80</span></p>
            <button type="button" class="bg-brand px-7 py-3.5 text-[17px] font-bold text-brand-ink">Put it by for me</button>
          </div>
        </div>
        ${band("hearts", 6, "-scale-y-100")}
      </form>
    </section>
  </main>

  <footer data-name="Footer">
    ${band("diamonds", 13)}
    <div class="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-6 py-7 text-[15px] text-muted">
      <p class="font-display text-[22px] text-ink">Mira’s Oven</p>
      <p>4 Mill Lane, Fernwood · Monday to Saturday, seven till the racks are empty</p>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
