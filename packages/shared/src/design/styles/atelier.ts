import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,400;0,6..96,700;1,6..96,400&family=Jost:wght@300;400;500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.955 0.008 85);
  --color-surface: oklch(0.9 0.012 80);
  --color-ink: oklch(0.16 0.004 60);
  --color-muted: oklch(0.49 0.008 60);
  --color-line: oklch(0.16 0.004 60);
  --color-brand: oklch(0.55 0.2 22);
  --color-brand-ink: oklch(0.97 0.006 85);
  --color-skin: oklch(0.78 0.05 55);
  --color-cloth: oklch(0.32 0.03 250);
  --color-bone: oklch(0.97 0.006 85);
  --font-display: "Bodoni Moda", "Didot", Georgia, serif;
  --font-body: "Jost", "Futura", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.14 0.004 60);
  --color-surface: oklch(0.2 0.006 60);
  --color-ink: oklch(0.95 0.008 85);
  --color-muted: oklch(0.66 0.008 70);
  --color-line: oklch(0.95 0.008 85);
  --color-brand: oklch(0.66 0.19 24);
  --color-brand-ink: oklch(0.14 0.004 60);
  --color-skin: oklch(0.56 0.05 55);
  --color-cloth: oklch(0.42 0.03 250);
}
`;

const guidance = `Do
- Set the masthead and headlines in the Didone at display sizes only (64 px and up), tight tracking, high contrast; never below 28 px.
- Let one picture block run full bleed and crop it hard; words may sit over it, set in bone, which stays light in both themes.
- Run small captions vertically along a picture's edge (writing-mode: vertical-rl), uppercase, tracked 0.3em.
- Use the geometric sans light (300) for body at 15 to 16 px, generous leading, short measures.
- Number the looks: Look 01, Look 02 — the figure in the Didone italic.
- Keep the page black, bone and one red, used once, for the issue's season or a price.
- Working pages: fields are bottom-ruled with a tracked uppercase label above, never boxed; tables are hairline rows with the Didone only for the title above them; a working page drops the Didone below 28 px and keeps one display line.
Never
- Rounded corners, shadows, icons or coloured panels.
- Centred body text, or more than one red mark.
- Pictures shown whole and small: crop in, go big.`;

const figure = (tone: string, extra: string) =>
  `<div class="relative h-full w-full overflow-hidden bg-${tone}" aria-hidden="true"><div class="absolute bottom-0 left-1/2 h-[78%] w-[46%] -translate-x-1/2 rounded-t-[48%] bg-cloth"></div><div class="absolute bottom-[70%] left-1/2 h-[16%] w-[15%] -translate-x-1/2 rounded-full bg-skin"></div>${extra}</div>`;

const sample = `<!doctype html>
<title>Maison Ores, Autumn 27</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body font-light text-ink antialiased">
  <header data-name="Masthead" class="flex items-end justify-between gap-6 border-b border-line px-5 pt-6 pb-3 lg:px-14">
    <p class="font-display text-[56px] leading-none tracking-[-0.02em] lg:text-[112px]">ORES</p>
    <nav class="hidden gap-8 pb-3 text-[12px] font-normal tracking-[0.28em] uppercase md:flex"><a>Collection</a><a>Atelier</a><a>Stockists</a><a class="text-brand">Autumn 27</a></nav>
  </header>

  <section data-name="Lead look" class="grid lg:grid-cols-12">
    <div class="relative h-[520px] lg:col-span-7 lg:h-[760px]">
      ${figure("surface", '<div class="absolute top-0 right-[18%] h-full w-px bg-ink/15"></div>')}
      <p class="absolute top-8 left-5 text-[11px] font-normal tracking-[0.3em] uppercase [writing-mode:vertical-rl] lg:left-8">Wool crêpe coat · Look 01</p>
      <h1 class="absolute bottom-6 left-5 max-w-[11ch] font-display text-[64px] leading-[0.92] lg:bottom-10 lg:left-10 lg:text-[132px] text-bone">The long <i>quiet</i></h1>
    </div>
    <div class="flex flex-col justify-between gap-10 px-5 py-10 lg:col-span-5 lg:px-14 lg:py-14">
      <div>
        <p class="text-[12px] font-normal tracking-[0.28em] uppercase">Autumn · Winter 2027</p>
        <p class="mt-6 max-w-[34ch] text-[16px] leading-[1.75]">Twenty-two looks cut from four cloths: undyed wool, a charcoal crêpe, waxed cotton and one red silk, worn only once in the show.</p>
      </div>
      <dl class="grid grid-cols-2 gap-y-6 border-t border-line pt-6 text-[13px]">
        <div><dt class="tracking-[0.2em] uppercase text-muted">Looks</dt><dd class="mt-1 font-display text-[40px] leading-none">22</dd></div>
        <div><dt class="tracking-[0.2em] uppercase text-muted">Cloths</dt><dd class="mt-1 font-display text-[40px] leading-none">4</dd></div>
        <div><dt class="tracking-[0.2em] uppercase text-muted">Shown</dt><dd class="mt-1">Paris, 3 March</dd></div>
        <div><dt class="tracking-[0.2em] uppercase text-muted">In store</dt><dd class="mt-1">From 2 September</dd></div>
      </dl>
    </div>
  </section>

  <section data-name="Looks" class="grid grid-cols-2 gap-px border-y border-line bg-line lg:grid-cols-4">
    ${[
      ["02", "Waxed field jacket", "€1,480"],
      ["03", "Charcoal crêpe dress", "€1,150"],
      ["04", "Red silk shirt", "€690"],
      ["05", "Undyed wool trouser", "€540"],
    ]
      .map(
        ([n, name, price], i) =>
          `<article class="bg-paper"><div class="h-[300px] lg:h-[420px]">${figure(i === 2 ? "brand" : "surface", "")}</div><div class="flex items-baseline justify-between gap-3 px-4 py-4"><p><i class="font-display text-[22px]">${n}</i><span class="ml-3 text-[13px]">${name}</span></p><span class="text-[13px] text-muted">${price}</span></div></article>`,
      )
      .join("\n    ")}
  </section>

  <section data-name="Atelier" class="grid gap-10 px-5 py-20 lg:grid-cols-12 lg:px-14 lg:py-28">
    <p class="font-display text-[44px] leading-[1.02] lg:col-span-6 lg:text-[72px]">“A coat should be finished by the person who wears it.”</p>
    <div class="flex flex-col gap-5 text-[15px] leading-[1.8] lg:col-span-4 lg:col-start-9">
      <p>Every piece is cut in the rue de Lancry atelier by one of six tailors, whose initials are stitched inside the hem.</p>
      <a class="self-start border-b border-ink pb-1 text-[12px] font-normal tracking-[0.28em] uppercase">Book a fitting</a>
    </div>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
