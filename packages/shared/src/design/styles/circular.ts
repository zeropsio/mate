import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Alumni+Sans:wght@700;900&family=Encode+Sans+Semi+Condensed:wght@400;600;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.955 0.008 95);
  --color-surface: oklch(0.99 0.004 95);
  --color-ink: oklch(0.17 0.01 60);
  --color-muted: oklch(0.43 0.012 60);
  --color-line: oklch(0.27 0.01 60);
  --color-brand: oklch(0.54 0.22 27);
  --color-brand-ink: oklch(0.99 0.004 95);
  --color-yellow: oklch(0.9 0.185 98);
  --color-yellow-ink: oklch(0.17 0.01 60);
  --color-fresh: oklch(0.5 0.14 150);
  --color-fresh-ink: oklch(0.99 0.004 95);
  --color-price: oklch(0.17 0.01 60);
  --color-loud: oklch(0.17 0.01 60);
  --color-loud-ink: oklch(0.99 0.004 95);
  --color-loud-price: oklch(0.9 0.185 98);
  --color-crust: oklch(0.68 0.11 65);
  --color-crust-deep: oklch(0.47 0.085 55);
  --color-cream: oklch(0.94 0.045 92);
  --color-glass: oklch(0.84 0.04 225);
  --color-steel: oklch(0.74 0.012 240);
  --color-orange: oklch(0.72 0.17 55);
  --font-display: "Alumni Sans", "Arial Narrow", sans-serif;
  --font-body: "Encode Sans Semi Condensed", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.14 0.006 80);
  --color-surface: oklch(0.2 0.008 80);
  --color-ink: oklch(0.96 0.01 95);
  --color-muted: oklch(0.75 0.012 90);
  --color-line: oklch(0.4 0.01 80);
  --color-brand: oklch(0.56 0.22 27);
  --color-brand-ink: oklch(0.99 0.004 95);
  --color-yellow: oklch(0.9 0.185 98);
  --color-yellow-ink: oklch(0.17 0.01 60);
  --color-fresh: oklch(0.52 0.14 150);
  --color-fresh-ink: oklch(0.99 0.004 95);
  --color-price: oklch(0.9 0.185 98);
  --color-loud: oklch(0.9 0.185 98);
  --color-loud-ink: oklch(0.17 0.01 60);
  --color-loud-price: oklch(0.45 0.2 27);
  --color-crust: oklch(0.66 0.11 65);
  --color-crust-deep: oklch(0.45 0.085 55);
  --color-cream: oklch(0.92 0.045 92);
  --color-glass: oklch(0.8 0.04 225);
  --color-steel: oklch(0.7 0.012 240);
  --color-orange: oklch(0.72 0.17 55);
}
`;

const guidance = `Do
- A weekly flyer: the page is a crowded grid of offer boxes that share 1 px rules (the grid's top and left border, each box's right and bottom), no gaps, no rounded corners, no shadows.
- The price is the picture: Alumni Sans 900, 64 to 76 px in a box and 150 px on the week's hero, a small euro sign raised at its left, the cents at 0.46 em raised and underlined. In the dark theme a plain price is yellow (text-price).
- The signature: the best prices sit in a yellow starburst turned 6 degrees with a red hard shadow, at most one box in two; a red roundel says the deal ("2 for", "-30 %").
- Every box in the same order: drawn product, name in Alumni Sans 700 capitals, one line of 12 px detail, then "was" struck through in red and the unit price at 11 px beside the price.
- Sections start with a banner: heavy capitals on red (green only for fresh) with a slanted right end, sitting on a 4 px rule of its colour. The dated strip across the top is yellow.
- Products are flat drawings of a few shapes without outlines, in the theme's food colours (crust, cream, glass, steel, orange) over a soft ground shadow.
- A coupon has a 3 px dashed border and a pair of scissors on it; the weekend block is the one inverted box (bg-loud).
- Working pages: a form is a coupon (dashed border, 2 px boxed fields, labels in 12 px bold capitals, one red button); a table is a price list with the price column in Alumni Sans, right aligned, and "was" in a column of its own; a dashboard's figures are set as prices; page headings are banners, never over 40 px.
Never
- Photographs, gradients, rounded cards, more than one starburst in a row of three, red or yellow as body text on white, or a price smaller than its product's name.`;

const picture = (inner: string) =>
  `<svg viewBox="0 0 120 100" class="h-full w-auto" aria-hidden="true"><ellipse cx="60" cy="93" rx="40" ry="4" class="fill-ink/10 dark:fill-paper/70" />${inner}</svg>`;

const loaf = picture(
  `<path d="M14 72c-6-28 14-46 46-46s52 18 46 46c-1 8-7 14-14 14H28c-7 0-13-6-14-14z" class="fill-crust" /><path d="M14 72c1 8 7 14 14 14h64c7 0 13-6 14-14-12 6-80 6-92 0z" class="fill-crust-deep" /><path d="M36 43l9 16M52 38l9 17M68 38l9 17M84 43l7 13" class="stroke-cream" stroke-width="5" stroke-linecap="round" fill="none" />`,
);
const milk = picture(
  `<path d="M50 9h20v15c0 7 12 10 12 24v36a8 8 0 0 1-8 8H46a8 8 0 0 1-8-8V48c0-14 12-17 12-24z" class="fill-glass" /><path d="M41 46c2-5 5-8 8-11h22c3 3 6 6 8 11v37a6 6 0 0 1-6 6H47a6 6 0 0 1-6-6z" class="fill-cream" /><rect x="47" y="3" width="26" height="10" rx="2" class="fill-brand" /><rect x="38" y="54" width="44" height="22" class="fill-brand" /><circle cx="60" cy="65" r="6" class="fill-cream" />`,
);
const apple =
  "M44 38c-18-8-30 6-28 24 2 16 12 26 20 26 4 0 5-2 8-2s4 2 8 2c8 0 18-10 20-26 2-18-10-32-28-24z";
const apples = picture(
  `<g transform="translate(40 8) scale(0.88)"><path d="${apple}" class="fill-fresh" /><path d="M44 38c0-8 3-13 8-16" class="stroke-crust-deep" stroke-width="3" fill="none" stroke-linecap="round" /></g><path d="${apple}" class="fill-brand" /><path d="M44 38c0-8 3-13 8-16" class="stroke-crust-deep" stroke-width="3" fill="none" stroke-linecap="round" /><path d="M51 25c6-8 16-8 20-4-4 6-14 8-20 4z" class="fill-fresh" /><path d="M26 58c0-8 4-13 9-15" class="stroke-cream/70" stroke-width="4" fill="none" stroke-linecap="round" />`,
);
const eggs = picture(
  `<g class="fill-cream"><ellipse cx="32" cy="54" rx="12" ry="16" /><ellipse cx="60" cy="54" rx="12" ry="16" /><ellipse cx="88" cy="54" rx="12" ry="16" /></g><path d="M12 60h96l-7 26a4 4 0 0 1-4 3H23a4 4 0 0 1-4-3z" class="fill-crust" /><path d="M12 58h96v9H12z" class="fill-crust-deep" />`,
);
const butter = picture(
  `<path d="M16 52l58-16 30 12-58 16z" class="fill-cream" /><path d="M16 52l30 12v26L16 78z" class="fill-orange" /><path d="M46 64l58-16v26L46 90z" class="fill-yellow" /><path d="M62 60l26-7v26l-26 7z" class="fill-brand" />`,
);
const carrot = (x: number, turn: number) =>
  `<g transform="translate(${x} 34) rotate(${turn})"><path d="M0 2c-9-12-5-22 0-27 5 5 9 15 0 27z" class="fill-fresh" /><path d="M-8-2c-4-10-1-16 1-19M8-2c4-10 1-16-1-19" class="stroke-fresh" stroke-width="4" fill="none" stroke-linecap="round" /><path d="M-9 0h18l-6 52c-1 5-5 5-6 0z" class="fill-orange" /><path d="M-6 14h7M1 28h5M-4 40h5" class="stroke-crust-deep/50" stroke-width="2" stroke-linecap="round" /></g>`;
const carrots = picture(carrot(36, 12) + carrot(84, -12) + carrot(60, 0));
const cheese = picture(
  `<path d="M12 70l80-36 16 8-80 36z" class="fill-cream" /><path d="M12 70l16 8v12l-16-8z" class="fill-orange" /><path d="M28 78l80-36v34L28 90z" class="fill-yellow" /><g class="fill-orange"><circle cx="58" cy="72" r="5" /><circle cx="84" cy="62" r="4" /><circle cx="96" cy="70" r="2.5" /><circle cx="42" cy="82" r="3" /></g>`,
);
const tin = picture(
  `<rect x="33" y="18" width="54" height="72" rx="4" class="fill-steel" /><rect x="33" y="30" width="54" height="48" class="fill-yellow" /><ellipse cx="60" cy="18" rx="27" ry="6" class="fill-glass" /><circle cx="60" cy="55" r="14" class="fill-brand" /><path d="M52 44l8 4 8-4-4 8h-8z" class="fill-fresh" />`,
);
const oil = picture(
  `<path d="M52 8h16v18c0 6 10 10 10 20v40a4 4 0 0 1-4 4H46a4 4 0 0 1-4-4V46c0-10 10-14 10-20z" class="fill-fresh" /><rect x="50" y="2" width="20" height="9" rx="2" class="fill-crust-deep" /><rect x="42" y="50" width="36" height="28" class="fill-yellow" /><path d="M52 72c0-9 7-14 15-14 0 9-7 14-15 14z" class="fill-fresh" />`,
);
const coffee = picture(
  `<path d="M38 12h44l2 10H36z" class="fill-crust" /><path d="M36 22h48l4 66a4 4 0 0 1-4 4H36a4 4 0 0 1-4-4z" class="fill-crust-deep" /><rect x="42" y="42" width="36" height="32" class="fill-cream" /><ellipse cx="60" cy="58" rx="7" ry="11" class="fill-crust-deep" transform="rotate(25 60 58)" /><path d="M57 49c6 5 0 12 6 18" class="stroke-cream" stroke-width="2" fill="none" />`,
);
const pasta = picture(
  `<rect x="33" y="10" width="54" height="80" rx="5" class="fill-brand" /><rect x="41" y="18" width="38" height="11" class="fill-yellow" /><rect x="41" y="38" width="38" height="42" rx="3" class="fill-cream" /><path d="M49 45q5 4 0 8t0 8 0 8M60 45q5 4 0 8t0 8 0 8M71 45q5 4 0 8t0 8 0 8" class="stroke-orange" stroke-width="4" fill="none" stroke-linecap="round" />`,
);
const juice = picture(
  `<path d="M38 36l22-20 22 20v52a4 4 0 0 1-4 4H42a4 4 0 0 1-4-4z" class="fill-orange" /><path d="M38 36l22-20 22 20z" class="fill-cream" /><rect x="55" y="8" width="10" height="9" rx="2" class="fill-fresh" /><circle cx="60" cy="64" r="14" class="fill-yellow" /><path d="M60 50v28M46 64h28M50 54l20 20M70 54L50 74" class="stroke-orange" stroke-width="2" />`,
);
const honey = picture(
  `<rect x="40" y="16" width="40" height="13" rx="3" class="fill-crust-deep" /><path d="M38 34a6 6 0 0 1 6-6h32a6 6 0 0 1 6 6v48a10 10 0 0 1-10 10H48a10 10 0 0 1-10-10z" class="fill-orange" /><path d="M60 44l13 7.5v15L60 74l-13-7.5v-15z" class="fill-cream" /><path d="M60 52l6 3.5v7L60 66l-6-3.5v-7z" class="fill-orange" />`,
);

/** The price as a flyer sets it: a small euro sign, the whole figure, the cents raised and underlined. */
const price = (whole: string, cents: string, size: string) =>
  `<span class="inline-flex items-start font-display leading-[0.78] font-black ${size}"><span class="mt-[0.1em] mr-[0.03em] text-[0.34em] leading-none">€</span>${whole}<span class="mt-[0.04em] ml-[0.03em] border-b-[0.07em] border-current pb-[0.03em] text-[0.46em] leading-[0.9]">${cents}</span></span>`;

const star = (points: number, inner: number, shift = 0) =>
  Array.from({ length: points * 2 }, (_, index) => {
    const radius = index % 2 === 0 ? 50 : inner;
    const angle = (Math.PI * index) / points - Math.PI / 2;
    return `${(50 + shift + radius * Math.cos(angle)).toFixed(1)},${(50 + shift + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");

/** A price in its starburst: the yellow star with a red hard shadow, turned a little. */
const burst = (whole: string, cents: string, box: string, size: string) =>
  `<span class="relative grid shrink-0 -rotate-6 place-items-center rounded-full bg-yellow text-yellow-ink ${box}"><svg viewBox="0 0 100 100" class="absolute -inset-[14%] size-[128%] overflow-visible" aria-hidden="true"><polygon points="${star(16, 40, 4)}" class="fill-brand" /><polygon points="${star(16, 40)}" class="fill-yellow" /></svg><span class="relative">${price(whole, cents, size)}</span></span>`;

const roundel = (top: string, bottom: string) =>
  `<p class="absolute top-2 right-2 z-10 grid size-[58px] rotate-12 place-items-center rounded-full bg-brand text-center font-display text-[24px] leading-[0.8] font-black text-brand-ink uppercase"><span>${top}<br />${bottom}</span></p>`;

interface Offer {
  readonly name: string;
  readonly note: string;
  readonly drawing: string;
  readonly whole: string;
  readonly cents: string;
  readonly unit: string;
  readonly was?: string;
  readonly starred?: boolean;
  readonly deal?: readonly [string, string];
}

const offer = (o: Offer) =>
  `<article class="relative flex min-h-[250px] flex-col border-r border-b border-line bg-surface p-3 sm:min-h-[300px]">${o.deal ? roundel(o.deal[0], o.deal[1]) : ""}<div class="grid h-[88px] place-items-center sm:h-[104px]">${o.drawing}</div><h3 class="mt-2 font-display text-[27px] leading-[0.88] font-bold uppercase">${o.name}</h3><p class="mt-0.5 text-[12px] leading-tight text-muted">${o.note}</p><div class="mt-auto flex items-end justify-between gap-1 pt-2"><p class="relative z-10 text-[11px] leading-tight text-muted">${o.was ? `<s class="block text-[13px] font-semibold text-ink decoration-brand decoration-2">was €${o.was}</s>` : ""}${o.unit}</p>${o.starred ? burst(o.whole, o.cents, "size-[84px] sm:size-[100px] mr-2 mb-2 sm:mr-3 sm:mb-3", "text-[56px] sm:text-[70px]") : `<span class="text-price">${price(o.whole, o.cents, "text-[60px] sm:text-[84px]")}</span>`}</div></article>`;

const banner = (tone: "brand" | "fresh", title: string, aside: string) =>
  `<div class="mt-7 flex items-end justify-between gap-4 border-b-4 border-${tone}"><h2 class="bg-${tone} pt-1.5 pr-11 pb-0.5 pl-4 font-display text-[34px] leading-none font-black tracking-[0.01em] text-${tone}-ink uppercase [clip-path:polygon(0_0,100%_0,calc(100%-24px)_100%,0_100%)]">${title}</h2><p class="hidden pb-1 text-[12px] font-semibold tracking-wide text-muted uppercase sm:block">${aside}</p></div>`;

const fresh: ReadonlyArray<Offer> = [
  {
    name: "Whole milk",
    note: "1 litre, from the Fernwood dairy",
    drawing: milk,
    whole: "0",
    cents: "89",
    unit: "€0.89 per litre",
  },
  {
    name: "Elstar apples",
    note: "1 kg bag, crisp and sharp",
    drawing: apples,
    whole: "1",
    cents: "49",
    was: "2.19",
    unit: "€1.49 per kg",
    starred: true,
  },
  {
    name: "Free-range eggs",
    note: "Box of 10, mixed sizes",
    drawing: eggs,
    whole: "2",
    cents: "49",
    unit: "€0.25 each",
  },
  {
    name: "Salted butter",
    note: "250 g block, churned on Tuesdays",
    drawing: butter,
    whole: "1",
    cents: "79",
    was: "2.29",
    unit: "€7.16 per kg",
    starred: true,
  },
  {
    name: "Bunched carrots",
    note: "New crop, tops on",
    drawing: carrots,
    whole: "1",
    cents: "50",
    unit: "€0.75 a bunch",
    deal: ["2", "for"],
  },
  {
    name: "Farm cheddar",
    note: "300 g wedge, aged 9 months",
    drawing: cheese,
    whole: "2",
    cents: "99",
    was: "3.79",
    unit: "€9.97 per kg",
  },
];

const cupboard: ReadonlyArray<Offer> = [
  {
    name: "Chopped tomatoes",
    note: "400 g tin, in their own juice",
    drawing: tin,
    whole: "2",
    cents: "00",
    unit: "€0.67 a tin",
    deal: ["3", "for"],
  },
  {
    name: "Olive oil",
    note: "500 ml, cold pressed, extra virgin",
    drawing: oil,
    whole: "4",
    cents: "99",
    was: "6.99",
    unit: "€9.98 per litre",
    starred: true,
  },
  {
    name: "House coffee",
    note: "250 g beans, roasted by Hearth & Hull",
    drawing: coffee,
    whole: "3",
    cents: "99",
    unit: "€15.96 per kg",
  },
  {
    name: "Fusilli",
    note: "500 g, bronze cut",
    drawing: pasta,
    whole: "0",
    cents: "79",
    unit: "€1.58 per kg",
  },
  {
    name: "Orange juice",
    note: "1 litre, pressed not from concentrate",
    drawing: juice,
    whole: "1",
    cents: "29",
    was: "1.69",
    unit: "€1.29 per litre",
  },
  {
    name: "Fernwood honey",
    note: "340 g jar, from the hill hives",
    drawing: honey,
    whole: "3",
    cents: "49",
    was: "4.49",
    unit: "€10.26 per kg",
    starred: true,
  },
];

const weekend = (name: string, note: string, whole: string, cents: string) =>
  `<li class="flex items-end justify-between gap-4 border-t border-loud-ink/30 py-2.5"><p><span class="block font-display text-[30px] leading-[0.9] font-bold uppercase">${name}</span><span class="text-[13px]">${note}</span></p><span class="text-loud-price">${price(whole, cents, "text-[60px]")}</span></li>`;

const bars = [3, 1, 2, 1, 1, 3, 2, 1, 3, 1, 1, 2, 3, 1, 2, 2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 2, 3, 1]
  .map((width, index) =>
    index % 2 === 0
      ? `<i class="h-full w-[${width * 2}px] bg-ink"></i>`
      : `<i class="w-[${width * 2}px]"></i>`,
  )
  .join("");

const sample = `<!doctype html>
<title>This week's offers</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <div data-name="Dated strip" class="bg-yellow text-yellow-ink">
    <p class="mx-auto flex max-w-[1352px] flex-wrap justify-between gap-x-6 px-4 py-1.5 text-[13px] font-extrabold tracking-wide uppercase"><span>Offers from Mon 4 to Sun 10 January</span><span class="hidden md:inline">Week 2 · while stocks last</span><span>Open every day 7 to 22</span></p>
  </div>
  <header data-name="Masthead" class="mx-auto flex max-w-[1352px] flex-wrap items-end justify-between gap-x-8 gap-y-3 px-4 pt-5">
    <p class="bg-brand pt-2 pr-12 pb-0.5 pl-4 font-display text-[44px] leading-[0.85] font-black text-brand-ink uppercase [clip-path:polygon(0_0,100%_0,calc(100%-30px)_100%,0_100%)] sm:text-[64px]">Fernwood Grocer</p>
    <nav class="flex flex-wrap items-center gap-x-6 gap-y-2 pb-2 text-[14px] font-extrabold tracking-wide uppercase"><a class="border-b-4 border-brand">This week</a><a>Fresh</a><a>Cupboard</a><a>Coupons</a><a>Find the shop</a><a class="bg-brand px-4 py-2 text-brand-ink">Order for collection</a></nav>
  </header>
  <main class="mx-auto max-w-[1352px] px-4 pb-14">
    <section data-name="Fresh this week">
      ${banner("fresh", "Fresh this week", "Picked, baked and delivered since Monday")}
      <div class="grid grid-cols-2 border-l border-line lg:grid-cols-6">
        <article data-name="Offer of the week" class="relative col-span-2 flex min-h-[420px] flex-col border-r border-b border-line bg-surface p-4 lg:col-span-3 lg:row-span-2 lg:p-6">
          <p class="absolute top-4 right-4 z-10 grid size-[64px] rotate-12 place-items-center rounded-full bg-brand text-center font-display text-[26px] leading-[0.8] font-black text-brand-ink uppercase lg:size-[104px] lg:text-[42px]"><span>-30<br />%</span></p>
          <p class="w-fit bg-yellow px-2 py-0.5 text-[13px] font-extrabold tracking-wide text-yellow-ink uppercase">Offer of the week</p>
          <h1 class="mt-2 font-display text-[50px] leading-[0.8] font-black uppercase lg:text-[104px]">Sourdough<br />loaf</h1>
          <p class="mt-2 max-w-[22rem] text-[15px] leading-snug">800 g of wheat and rye, baked at five every morning in the shop. Still warm until about nine.</p>
          <div class="mt-auto flex items-end justify-between gap-3 pt-4">
            <div class="min-w-0 flex-1"><div class="h-[120px] lg:h-[240px]">${loaf}</div><p class="mt-2 text-[12px] leading-tight text-muted"><s class="block text-[16px] font-semibold text-ink decoration-brand decoration-2">was €2.89</s>€2.49 per kg · one per basket</p></div>
            ${burst("1", "99", "size-[140px] mr-4 mb-4 lg:size-[250px] lg:mr-8 lg:mb-8", "text-[104px] lg:text-[190px]")}
          </div>
        </article>
        ${fresh.map(offer).join("\n        ")}
      </div>
    </section>
    <section data-name="Cupboard">
      ${banner("brand", "For the cupboard", "Stock up: prices held until Sunday night")}
      <div class="grid grid-cols-2 border-l border-line lg:grid-cols-6">
        ${cupboard.map(offer).join("\n        ")}
      </div>
    </section>
    <div class="mt-8 grid gap-6 lg:grid-cols-2">
      <section data-name="Coupon" class="relative border-[3px] border-dashed border-ink bg-surface p-5">
        <svg viewBox="0 0 40 24" class="absolute -top-[15px] left-6 h-[26px] w-[44px] bg-surface px-1" aria-hidden="true"><circle cx="7" cy="6" r="4.5" class="fill-none stroke-ink" stroke-width="2.5" /><circle cx="7" cy="18" r="4.5" class="fill-none stroke-ink" stroke-width="2.5" /><path d="M10.5 8.5L38 20M10.5 15.5L38 4" class="stroke-ink" stroke-width="2.5" stroke-linecap="round" /></svg>
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div><p class="text-[12px] font-extrabold tracking-wide uppercase">Coupon · cut out or show on your phone</p><p class="font-display text-[96px] leading-[0.8] font-black uppercase sm:text-[128px]">€2 off</p><p class="mt-1 text-[15px]">your shop of €20 or more, once this week.</p></div>
          <div class="text-right"><div class="ml-auto flex h-[54px] w-fit items-stretch">${bars}</div><p class="mt-1 text-[13px] font-semibold tracking-[0.2em]">FW 0410 2026 02</p></div>
        </div>
        <form class="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <label class="grid gap-1 text-[12px] font-extrabold tracking-wide uppercase">Loyalty card number<input class="border-2 border-ink bg-surface px-3 py-2 text-[16px] font-semibold tracking-normal normal-case" value="6042 1180 37" /></label>
          <button type="button" class="bg-brand px-5 py-2.5 text-[15px] font-extrabold tracking-wide text-brand-ink uppercase">Add coupon to my card</button>
        </form>
      </section>
      <section data-name="Weekend only" class="bg-loud p-5 text-loud-ink">
        <div class="flex items-end justify-between gap-4"><h2 class="font-display text-[48px] leading-[0.82] font-black uppercase sm:text-[60px]">Weekend only</h2><p class="pb-1 text-[13px] font-extrabold tracking-wide uppercase">Sat 9 + Sun 10</p></div>
        <ul class="mt-3">
          ${weekend("Butter croissants", "4 for the price, baked from seven", "2", "00")}
          ${weekend("Whole chicken", "Free range, per kg", "4", "49")}
          ${weekend("Tulips", "Bunch of ten, mixed colours", "2", "99")}
        </ul>
      </section>
    </div>
  </main>
  <footer data-name="Small print" class="border-t-4 border-ink">
    <div class="mx-auto grid max-w-[1352px] gap-4 px-4 py-6 text-[13px] leading-snug sm:grid-cols-3">
      <p><b class="block font-display text-[22px] leading-none font-bold uppercase">Fernwood Grocer</b>12 Market Row, Fernwood. Mon to Sun, 7 to 22.</p>
      <p class="text-muted">Prices in euro, VAT included, from Monday 4 to Sunday 10 January while stocks last. Drawings are for show; the loaf is rounder.</p>
      <p class="text-muted">Next week's flyer is out on Sunday evening. Ask Ana at the till for it on paper.</p>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
