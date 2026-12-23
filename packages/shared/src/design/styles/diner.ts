import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Pacifico&family=Oswald:wght@500;700&family=Lato:wght@400;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.96 0.03 90);
  --color-surface: oklch(0.99 0.01 90);
  --color-ink: oklch(0.25 0.03 30);
  --color-muted: oklch(0.47 0.03 30);
  --color-line: oklch(0.25 0.03 30);
  --color-brand: oklch(0.575 0.2 25);
  --color-brand-ink: oklch(0.98 0.02 90);
  --color-teal: oklch(0.6 0.1 190);
  --color-mustard: oklch(0.82 0.15 85);
  --font-display: "Oswald", Impact, sans-serif;
  --font-body: "Lato", system-ui, sans-serif;
  --font-script: "Pacifico", cursive;
  --color-on-mustard: oklch(0.25 0.03 30);
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.03 30);
  --color-surface: oklch(0.25 0.035 30);
  --color-ink: oklch(0.95 0.03 90);
  --color-muted: oklch(0.75 0.03 80);
  --color-line: oklch(0.95 0.03 90);
}
`;

const guidance = `Do
- A 1950s roadside diner: the name in the script, everything else in the condensed caps; cherry red, teal, mustard on cream.
- A black and white checkerboard strip (conic-gradient) at the top and bottom of the page.
- The menu is a priced list with dotted leaders, items in caps, a short description under each in the body face.
- Badges as circles or banners with the price or "since 1956"; red with cream type.
- Rounded only for the pill-shaped sign; everything else square.
- Working pages: fields are cream boxes with a 2 px brown line and a condensed caps label; tables are the menu with dotted leaders and bold prices; a page heading stays under 64 px and the script only for the name.
Never
- Photos, gradients, thin elegant type or a dark page in the light theme.`;

const checker = `<div class="h-6 bg-[conic-gradient(var(--color-ink)_25%,var(--color-paper)_0_50%,var(--color-ink)_0_75%,var(--color-paper)_0)] bg-[size:24px_24px]" aria-hidden="true"></div>`;
const item = (name: string, price: string, note: string) =>
  `<li><p class="flex items-baseline gap-3 font-display text-[20px] uppercase"><span>${name}</span><span class="flex-1 border-b-2 border-dotted border-line"></span><span class="font-bold text-brand">${price}</span></p><p class="text-[15px] text-muted">${note}</p></li>`;

const sample = `<!doctype html>
<title>Dot's Diner — open till late</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  ${checker}
  <header data-name="Sign" class="flex flex-col items-center gap-3 px-6 py-14 text-center">
    <p class="rounded-full border-4 border-line bg-teal px-12 py-3 font-script text-[56px] leading-tight text-brand-ink [text-shadow:3px_3px_0_var(--color-brand)] lg:text-[96px]">Dot's Diner</p>
    <p class="font-display text-[18px] tracking-[0.3em] uppercase">Route 9 · open 6 am till 1 am · since 1956</p>
  </header>
  <main class="mx-auto grid max-w-6xl gap-10 px-6 pb-16 lg:grid-cols-2">
    <section data-name="Breakfast" class="border-4 border-line bg-surface p-8">
      <h2 class="inline-block bg-brand px-4 py-1 font-display text-[28px] text-brand-ink uppercase">Breakfast all day</h2>
      <ul class="mt-6 grid gap-5">${item("Short stack", "$6.50", "Three buttermilk pancakes, maple syrup, a pat of butter")}${item("The trucker", "$11.00", "Two eggs, hash browns, bacon, toast, bottomless coffee")}${item("Biscuits & gravy", "$8.25", "Sausage gravy, black pepper, baked every morning")}</ul>
    </section>
    <section data-name="Counter" class="border-4 border-line bg-surface p-8">
      <h2 class="inline-block bg-teal px-4 py-1 font-display text-[28px] text-brand-ink uppercase">From the counter</h2>
      <ul class="mt-6 grid gap-5">${item("Patty melt", "$10.50", "On rye with grilled onions and swiss")}${item("Cherry pie", "$4.75", "By the slice, à la mode for a dollar more")}${item("Malted shake", "$5.50", "Vanilla, chocolate or strawberry, in the steel cup")}</ul>
      <p class="mt-8 grid size-28 rotate-[-8deg] place-items-center rounded-full bg-mustard text-center text-on-mustard font-display text-[18px] leading-tight uppercase">Pie of<br />the day<br />$4</p>
    </section>
  </main>
  ${checker}
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
