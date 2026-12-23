import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Kalam:wght@400;700&family=Caveat:wght@500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.985 0 0);
  --color-surface: oklch(0.95 0 0);
  --color-ink: oklch(0.3 0 0);
  --color-muted: oklch(0.52 0 0);
  --color-line: oklch(0.35 0 0);
  --color-brand: oklch(0.555 0.16 255);
  --color-brand-ink: oklch(0.985 0 0);
  --color-note: oklch(0.93 0.1 95);
  --font-display: "Kalam", "Comic Sans MS", cursive;
  --font-body: "Kalam", "Comic Sans MS", cursive;
  --font-note: "Caveat", cursive;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0 0);
  --color-surface: oklch(0.25 0 0);
  --color-ink: oklch(0.9 0 0);
  --color-muted: oklch(0.65 0 0);
  --color-line: oklch(0.85 0 0);
  --color-note: oklch(0.45 0.08 95);
  --color-brand: oklch(0.72 0.13 255);
  --color-brand-ink: oklch(0.2 0 0);
}
`;

const guidance = `Do
- A sketch that says it is not finished: grey on white, everything drawn with 2 px lines and slightly uneven corners (rounded-[12px_6px_10px_4px]).
- Pictures are boxes with a cross through them; text you have not written is grey bars.
- One blue marks what is clickable; nothing else has colour.
- Notes for the team on yellow stickies, in the hand script, with an arrow to what they mean.
- Real headlines and labels, written by hand: the structure is the point.
- Working pages: fields are the sketch's uneven boxes with a grey label; tables are boxes with grey bars for text not yet written; one blue for the action.
Never
- Real colours, photos, shadows or polish: a wireframe that looks finished is read as finished.`;

const crossed = (extra: string) =>
  `<div class="relative border-2 border-line rounded-[10px_4px_12px_6px] ${extra}" aria-hidden="true"><svg class="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100"><path d="M0 0 L100 100 M100 0 L0 100" class="stroke-line" stroke-width="1" vector-effect="non-scaling-stroke"/></svg></div>`;
const lines = (widths: ReadonlyArray<number>) =>
  widths
    .map((w) => `<i class="block h-2.5 rounded-full bg-surface" style="width:${w}%"></i>`)
    .join("");

const sample = `<!doctype html>
<title>Checkout — wireframe v2</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="m-6 flex items-center justify-between rounded-[12px_6px_10px_4px] border-2 border-line px-6 py-4 lg:mx-16"><p class="text-[22px] font-bold">LOGO</p><nav class="flex gap-6 text-[17px]"><a class="text-brand underline">Shop</a><a class="text-brand underline">About</a><a class="text-brand underline">Cart (2)</a></nav></header>
  <main class="mx-6 grid gap-8 pb-20 lg:mx-16 lg:grid-cols-[2fr_1fr]">
    <section data-name="Steps" class="flex flex-col gap-6">
      <h1 class="text-[40px] font-bold">Checkout</h1>
      <ol class="flex gap-4 text-[17px]"><li class="rounded-full border-2 border-line bg-ink px-4 text-paper">1 Delivery</li><li class="rounded-full border-2 border-line px-4">2 Payment</li><li class="rounded-full border-2 border-line px-4">3 Done</li></ol>
      <div class="grid gap-4 rounded-[12px_6px_10px_4px] border-2 border-line p-6">
        ${["Name", "Street and number", "Postcode · City"].map((label) => `<label class="grid gap-1 text-[17px]">${label}<i class="block h-11 rounded-[8px_4px_6px_3px] border-2 border-line"></i></label>`).join("")}
        <p class="text-[17px]">Delivery</p>
        <div class="grid grid-cols-2 gap-4"><div class="rounded-[8px_4px_6px_3px] border-2 border-brand p-4"><p class="font-bold">◉ Tomorrow</p>${lines([70])}</div><div class="rounded-[8px_4px_6px_3px] border-2 border-line p-4"><p>○ In 3 days · free</p>${lines([50])}</div></div>
      </div>
      <div class="relative"><a class="inline-block rounded-[10px_4px_12px_6px] border-2 border-brand px-8 py-3 text-[18px] font-bold text-brand">Continue to payment →</a><p class="absolute -top-14 left-72 -rotate-3 bg-note px-4 py-2 font-note text-[22px] shadow-[2px_2px_0_0_var(--color-line)]">sticky on mobile? ask Dev</p></div>
    </section>
    <aside data-name="Basket" class="flex flex-col gap-4 rounded-[12px_6px_10px_4px] border-2 border-line p-6">
      <h2 class="text-[24px] font-bold">Your basket</h2>
      ${[1, 2].map(() => `<div class="grid grid-cols-[4rem_1fr] gap-3">${crossed("h-16")}<div class="grid content-center gap-2">${lines([80, 40])}</div></div>`).join("")}
      <p class="mt-2 flex justify-between border-t-2 border-dashed border-line pt-3 text-[20px] font-bold"><span>Total</span><span>€ ??</span></p>
      <p class="-rotate-2 self-start bg-note px-3 py-1 font-note text-[20px]">show savings here?</p>
    </aside>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
