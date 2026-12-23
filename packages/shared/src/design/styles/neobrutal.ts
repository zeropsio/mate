import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Public+Sans:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.97 0.03 95);
  --color-surface: oklch(1 0 0);
  --color-ink: oklch(0.13 0 0);
  --color-muted: oklch(0.38 0 0);
  --color-line: oklch(0.13 0 0);
  --color-brand: oklch(0.72 0.17 160);
  --color-brand-ink: oklch(0.13 0 0);
  --color-pink: oklch(0.8 0.14 350);
  --color-yellow: oklch(0.9 0.16 100);
  --color-blue: oklch(0.78 0.11 250);
  --color-coal: oklch(0.13 0 0);
  --color-chalk: oklch(1 0 0);
  --font-display: "Space Grotesk", system-ui, sans-serif;
  --font-body: "Public Sans", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.01 95);
  --color-surface: oklch(0.26 0.01 95);
  --color-ink: oklch(0.97 0.01 95);
  --color-muted: oklch(0.78 0 0);
  --color-line: oklch(0.97 0.01 95);
}
`;

const guidance = `Do
- Neo-brutal product UI: flat bright fills, 2 px black outlines on everything, hard offset shadows (4 px, black, no blur).
- Buttons move into their shadow when pressed (translate 4 px, shadow gone).
- Corners 10 px, never pill-shaped except tags; one fill colour per card from four, with coal type on it in both themes.
- Headlines bold grotesk, tight; body 16 px plain sans.
- The product's thing is the picture, drawn in the same outlines: here jars that fill with coins.
- Data as chunky bars with outlines, the number on top of each; money in big tabular figures.
- Working pages: fields are chalk boxes with the 2 px outline and the 4 px shadow, label bold above; tables are one outlined box, rows split by 2 px lines, amounts right-aligned bold; a page heading stays at 64 px or less.
Never
- Gradients, blur, grey shadows, thin lines or subtle hover states.`;

const box = "rounded-[10px] border-2 border-line shadow-[4px_4px_0_0_var(--color-line)]";
const coal = "border-2 border-coal";
const press = "active:translate-x-1 active:translate-y-1 active:shadow-none";

const jar = (fill: string, level: number, tone: string, name: string) => {
  const top = 226 - level * 1.4;
  const coins = Array.from(
    { length: Math.max(0, Math.floor((206 - top) / 14)) },
    (_, i) =>
      `<ellipse cx="${100 + ((i * 37) % 60) - 30}" cy="${212 - i * 14}" rx="22" ry="7" class="fill-yellow stroke-coal" stroke-width="2"/>`,
  ).join("");
  return `<svg viewBox="0 0 200 260" class="w-full" role="img" aria-label="A jar for ${name}, ${level} % full"><rect x="58" y="6" width="84" height="26" rx="6" class="fill-${fill} stroke-coal" stroke-width="3"/><path d="M50 40 h100 q14 0 14 14 v170 q0 26 -26 26 h-76 q-26 0 -26 -26 v-170 q0 -14 14 -14 z" class="fill-chalk stroke-coal" stroke-width="3"/><path d="M39 ${top} h122 v${226 - top} q0 20 -20 20 h-82 q-20 0 -20 -20 z" class="fill-${tone}"/>${coins}<path d="M50 40 h100 q14 0 14 14 v170 q0 26 -26 26 h-76 q-26 0 -26 -26 v-170 q0 -14 14 -14 z" class="fill-none stroke-coal" stroke-width="3"/><rect x="60" y="46" width="80" height="30" rx="6" class="fill-chalk stroke-coal" stroke-width="2"/><text x="100" y="67" text-anchor="middle" class="fill-coal font-display text-[16px] font-bold">${name}</text></svg>`;
};

const goal = (name: string, goalAmount: string, saved: string, pct: number, tone: string) =>
  `<article class="${box} ${tone} p-6 text-coal"><div class="flex items-start justify-between"><h3 class="font-display text-[26px] font-bold">${name}</h3><span class="rounded-full ${coal} bg-chalk px-3 text-[13px] font-semibold">${pct}%</span></div><p class="mt-6 font-display text-[44px] leading-none font-bold tabular-nums">${saved}</p><p class="text-[15px]">of ${goalAmount}</p><div class="mt-5 h-6 rounded-[6px] ${coal} bg-chalk"><div class="h-full rounded-[4px] border-r-2 border-coal bg-coal w-[${pct}%]"></div></div><button class="${box} mt-6 bg-chalk px-5 py-2.5 font-display font-bold ${press}">Add money</button></article>`;

const roundUp = (what: string, when: string, spent: string, up: string, to: string, tone: string) =>
  `<tr><td class="px-4 py-3 font-semibold">${what}</td><td class="px-4 py-3">${when}</td><td class="px-4 py-3 text-right tabular-nums">${spent}</td><td class="px-4 py-3 text-right"><span class="rounded-full ${coal} ${tone} px-3 py-0.5 text-[14px] font-bold text-coal tabular-nums">+${up} → ${to}</span></td></tr>`;

const month = (name: string, amount: number) =>
  `<div class="flex flex-1 flex-col items-center justify-end gap-2"><p class="font-display text-[13px] font-bold tabular-nums sm:text-[15px]">€${amount}</p><div class="w-full rounded-t-[8px] border-2 border-b-0 border-line bg-brand h-[${Math.round(amount / 3.2)}%]"></div><p class="text-[13px] font-semibold">${name}</p></div>`;

const sample = `<!doctype html>
<title>Jarful — save for the things you want</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="flex flex-wrap items-center justify-between gap-4 px-6 py-6 lg:px-16">
    <p class="font-display text-[26px] font-bold">jarful</p>
    <nav class="flex gap-3 text-[14px] font-semibold"><a class="rounded-full border-2 border-line bg-yellow px-4 py-1 text-coal">Jars</a><a class="rounded-full border-2 border-line px-4 py-1">Round-ups</a><a class="rounded-full border-2 border-line px-4 py-1">Friends</a></nav>
    <a class="${box} bg-surface px-5 py-2 font-display font-bold ${press}">Log in</a>
  </header>

  <section data-name="Hero" class="grid items-center gap-10 px-6 py-10 lg:grid-cols-[1.25fr_1fr] lg:px-16">
    <div>
      <h1 class="max-w-4xl font-display text-[56px] leading-[1] font-bold tracking-[-0.02em] lg:text-[88px]">Save for things, <span class="${box} inline-block -rotate-1 bg-yellow px-3 text-coal">not someday</span></h1>
      <p class="mt-8 max-w-[44ch] text-[18px] leading-relaxed">Name the thing, pick a day, and Jarful rounds up every card payment into its jar. Most people fill their first one in eleven weeks.</p>
      <div class="mt-8 flex flex-wrap gap-4"><a class="${box} bg-brand px-7 py-3.5 font-display text-[18px] font-bold text-coal ${press}">Make a jar</a><a class="${box} bg-surface px-7 py-3.5 font-display text-[18px] font-bold ${press}">How round-ups work</a></div>
    </div>
    <div data-name="Jars" class="grid grid-cols-3 items-end gap-4">
      <div class="translate-y-6">${jar("pink", 40, "pink", "Tokyo")}</div>
      <div>${jar("brand", 66, "brand", "Bike")}</div>
      <div class="translate-y-3">${jar("blue", 95, "blue", "Laptop")}</div>
    </div>
  </section>

  <section data-name="Goals" class="grid gap-6 px-6 py-16 lg:grid-cols-3 lg:px-16">
    ${goal("Bike", "€640", "€420", 66, "bg-brand")}
    ${goal("Tokyo in April", "€2,400", "€950", 40, "bg-pink")}
    ${goal("New laptop", "€1,300", "€1,240", 95, "bg-blue")}
  </section>

  <section data-name="Round-ups" class="grid grid-cols-1 gap-8 px-6 pb-16 lg:grid-cols-[1.5fr_1fr] lg:px-16">
    <div>
      <h2 class="font-display text-[40px] leading-none font-bold tracking-[-0.02em]">This week's round-ups</h2>
      <div class="${box} mt-6 overflow-x-auto bg-surface"><table class="w-full min-w-[540px] text-left text-[15px]"><thead class="border-b-2 border-line bg-yellow text-coal"><tr class="font-display text-[14px]"><th class="px-4 py-3">Paid for</th><th class="px-4 py-3">When</th><th class="px-4 py-3 text-right">Spent</th><th class="px-4 py-3 text-right">Rounded up</th></tr></thead><tbody class="divide-y-2 divide-line">
        ${roundUp("Flat white", "Mon 08:12", "€3.40", "€0.60", "Bike", "bg-brand")}${roundUp("Train to Leiden", "Tue 17:45", "€8.20", "€0.80", "Tokyo", "bg-pink")}${roundUp("Groceries", "Thu 19:02", "€41.35", "€0.65", "Laptop", "bg-blue")}${roundUp("Cinema, two", "Sat 20:30", "€23.00", "€1.00", "Bike", "bg-brand")}
      </tbody></table></div>
    </div>
    <div>
      <h2 class="font-display text-[40px] leading-none font-bold tracking-[-0.02em]">Saved a month</h2>
      <div class="${box} mt-6 flex h-72 items-stretch gap-1.5 bg-surface px-3 pt-5 pb-3 sm:gap-3 sm:px-5" aria-label="Saved each month: rising from €96 in January to €248 in June">${month("Jan", 96)}${month("Feb", 120)}${month("Mar", 152)}${month("Apr", 140)}${month("May", 205)}${month("Jun", 248)}</div>
    </div>
  </section>

  <section data-name="New jar" class="px-6 pb-20 lg:px-16">
    <form class="${box} grid gap-6 bg-pink p-8 text-coal lg:grid-cols-4">
      <h2 class="font-display text-[40px] leading-none font-bold tracking-[-0.02em] lg:col-span-4">Make a jar</h2>
      <label class="flex flex-col gap-2 font-display font-bold">What for<input class="${box} bg-chalk px-4 py-3 font-body font-normal" value="A sea kayak" /></label>
      <label class="flex flex-col gap-2 font-display font-bold">How much<span class="${box} flex bg-chalk"><span class="border-r-2 border-coal px-4 py-3">€</span><input class="w-full bg-transparent px-3 py-3 font-body font-normal tabular-nums" value="1,100" /></span></label>
      <label class="flex flex-col gap-2 font-display font-bold">By<select class="${box} bg-chalk px-4 py-3 font-body font-normal"><option>1 June</option><option>1 September</option></select></label>
      <fieldset class="flex flex-col gap-2"><legend class="font-display font-bold">Colour</legend><div class="mt-2 flex gap-3"><i class="size-11 rounded-[10px] ${coal} bg-brand shadow-[3px_3px_0_0_var(--color-coal)]"></i><i class="size-11 rounded-[10px] ${coal} bg-yellow"></i><i class="size-11 rounded-[10px] ${coal} bg-blue"></i><i class="size-11 rounded-[10px] ${coal} bg-chalk"></i></div></fieldset>
      <button class="rounded-[10px] ${coal} bg-coal px-7 py-3.5 font-display text-[18px] font-bold text-chalk shadow-[4px_4px_0_0_var(--color-chalk)] lg:col-start-4 ${press}">Make the jar</button>
    </form>
  </section>

  <footer data-name="Footer" class="flex flex-wrap justify-between gap-4 border-t-2 border-line px-6 py-8 text-[14px] lg:px-16"><p>Your money sits at Kestrel Bank, protected up to €100,000.</p><p class="font-semibold">jarful · Amsterdam</p></footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
