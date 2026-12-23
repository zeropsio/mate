import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.97 0.02 95);
  --color-surface: oklch(0.93 0.05 330);
  --color-ink: oklch(0.18 0.01 280);
  --color-muted: oklch(0.42 0.02 280);
  --color-line: oklch(0.18 0.01 280);
  --color-brand: oklch(0.7 0.2 350);
  --color-brand-ink: oklch(0.18 0.01 280);
  --color-mint: oklch(0.86 0.1 170);
  --color-lemon: oklch(0.92 0.15 100);
  --color-sky: oklch(0.75 0.12 240);
  --font-display: "Bricolage Grotesque", system-ui, sans-serif;
  --font-body: "Bricolage Grotesque", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.02 280);
  --color-surface: oklch(0.28 0.05 330);
  --color-ink: oklch(0.96 0.02 95);
  --color-muted: oklch(0.75 0.02 280);
  --color-line: oklch(0.96 0.02 95);
}
`;

const guidance = `Do
- Pastels with black: every shape has a 3 px black outline and a hard offset shadow (6 px, black, no blur).
- Scatter decoration around the content, never behind words: squiggles (SVG paths), confetti dots, zigzag strips, a half circle.
- Tilt cards a degree or two (rotate-1, -rotate-2), never the type inside them.
- Headlines extra bold, tight, lower case; one word may sit in a coloured pill.
- Pattern fills: dots (radial-gradient) or stripes (repeating-linear-gradient) for one surface per section.
- Working pages: fields are white boxes with the 3 px outline and the hard shadow; tables sit in one tilted card with rows split by 3 px lines; a page heading stays under 72 px and decoration never touches a field.
Never
- Gradients that fade, soft shadows, thin lines or grey.
- More than three pastels in one section.`;

const squiggle = (tone: string, extra: string) =>
  `<svg viewBox="0 0 120 30" class="${extra}" aria-hidden="true"><path d="M2 15 Q 12 2 22 15 T 42 15 T 62 15 T 82 15 T 102 15 T 118 15" class="fill-none ${tone}" stroke-width="5" stroke-linecap="round"/></svg>`;

const sample = `<!doctype html>
<title>Fizz Social Club — Saturday nights</title>
<meta name="viewport" content="width=1440" />
<body class="overflow-hidden bg-paper font-body text-ink">
  <header data-name="Header" class="flex items-center justify-between px-6 py-6 lg:px-14">
    <p class="rounded-full border-[3px] border-line bg-lemon px-5 py-2 text-brand-ink text-[20px] font-extrabold shadow-[4px_4px_0_0_var(--color-line)]">fizz!</p>
    <nav class="flex gap-6 text-[16px] font-medium"><a>Nights</a><a>Menu</a><a>Book</a></nav>
  </header>

  <section data-name="Hero" class="relative grid items-center gap-12 px-6 py-16 lg:grid-cols-2 lg:px-14 lg:py-24">
    ${squiggle("stroke-brand", "absolute top-6 left-1/3 w-40")}
    <div class="absolute top-24 right-20 size-24 rounded-full border-[3px] border-line bg-mint" aria-hidden="true"></div>
    <div class="absolute bottom-10 left-10 h-6 w-48 border-[3px] border-line bg-[repeating-linear-gradient(135deg,var(--color-ink)_0_6px,var(--color-lemon)_6px_14px)]" aria-hidden="true"></div>
    <div class="relative">
      <h1 class="text-[72px] leading-[0.9] font-extrabold tracking-[-0.03em] lg:text-[120px]">disco,<br />dumplings &amp; <span class="rounded-full border-[3px] border-line bg-brand px-4 text-brand-ink">dance</span></h1>
      <p class="mt-8 max-w-[34ch] text-[20px] text-muted">Every Saturday from nine. Four DJs, one dumpling bar, no dress code but colour.</p>
      <button class="mt-8 border-[3px] border-line bg-sky px-8 py-4 text-brand-ink text-[18px] font-extrabold shadow-[6px_6px_0_0_var(--color-line)]">book a table</button>
    </div>
    <div class="relative grid gap-6 justify-self-center">
      ${[
        ["Sat 12", "Nina Ruiz · italo", "bg-surface -rotate-2"],
        ["Sat 19", "Big Bao Collective", "bg-mint rotate-1 text-brand-ink"],
        ["Sat 26", "Roller night", "bg-lemon -rotate-1 text-brand-ink"],
      ]
        .map(
          ([date, name, tone]) =>
            `<article class="w-80 border-[3px] border-line p-5 shadow-[6px_6px_0_0_var(--color-line)] ${tone}"><p class="text-[14px] font-medium">${date}</p><p class="text-[26px] leading-tight font-extrabold">${name}</p></article>`,
        )
        .join("\n      ")}
    </div>
  </section>

  <section data-name="Menu" class="relative border-t-[3px] border-line bg-[radial-gradient(var(--color-ink)_2px,transparent_2.5px)] bg-[size:18px_18px] px-6 py-16 lg:px-14">
    <div class="mx-auto max-w-3xl border-[3px] border-line bg-paper p-8 shadow-[8px_8px_0_0_var(--color-line)]">
      <h2 class="text-[40px] font-extrabold">the dumpling bar</h2>
      <ul class="mt-4 grid gap-2 text-[18px]"><li class="flex justify-between"><span>Pork &amp; chive, six</span><span class="font-extrabold">€9</span></li><li class="flex justify-between"><span>Mushroom crunch, six</span><span class="font-extrabold">€8</span></li><li class="flex justify-between"><span>Chilli oil on everything</span><span class="font-extrabold">free</span></li></ul>
    </div>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
