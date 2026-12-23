import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400;1,6..72,500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.972 0.009 88);
  --color-surface: oklch(0.94 0.013 84);
  --color-ink: oklch(0.21 0.012 60);
  --color-muted: oklch(0.46 0.012 60);
  --color-line: oklch(0.8 0.012 75);
  --color-brand: oklch(0.52 0.19 29);
  --color-brand-ink: oklch(0.98 0.005 88);
  --font-display: "Newsreader", Georgia, serif;
  --font-body: "Newsreader", Georgia, serif;
  --font-label: "Libre Franklin", Arial, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.18 0.006 60);
  --color-surface: oklch(0.22 0.008 60);
  --color-ink: oklch(0.93 0.01 85);
  --color-muted: oklch(0.7 0.012 80);
  --color-line: oklch(0.36 0.01 60);
  --color-brand: oklch(0.7 0.16 32);
  --color-brand-ink: oklch(0.18 0.006 60);
}
`;

const guidance = `Do
- Set headlines in the display font at large optical sizes, leading 1.0 to 1.1, sentence case, text-balance.
- Divide columns with hairline rules (border-line, column rules), never with boxes or shadows.
- Use font-label only for kickers, bylines, captions, page numbers and navigation: small, uppercase, tracked 0.08em to 0.14em.
- Keep brand red for kickers and at most one other mark per screen.
- Set body text at 18 to 20 px, 60 to 70 characters a line, hyphenated (lang="en" and hyphens-auto), the first paragraph with a drop cap.
- Number things the way print does: issue, page, figure, minutes to read.
- Let the grid be uneven: a wide lead (8 of 12 columns) against a narrow index.
- Working pages: forms are fields with a bottom hairline only and the label as a font-label kicker above; tables are hairline-ruled with font-label column heads and tabular figures; a page heading stays under 64 px, the 9.5rem masthead only on the front page.
Never
- Rounded corners, shadows, gradients or tinted panels behind text.
- More than two weights of a family on one screen.
- Centred body text; centre only the masthead.
- Icons: words and rules carry the page.`;

const sample = `<!doctype html>
<title>Harbour &amp; Hill, No. 31</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper text-ink font-body antialiased">
  <header data-name="Masthead" class="px-5 lg:px-16">
    <div class="flex items-center justify-between border-b border-line py-3 font-label text-[11px] uppercase tracking-[0.14em] text-muted">
      <span>Quarterly · No. 31 · Winter 2026</span>
      <span class="hidden sm:inline">Port of Velden · €14</span>
    </div>
    <h1 class="py-6 text-center font-display text-6xl font-medium tracking-tight sm:text-8xl lg:py-8 lg:text-[9.5rem] lg:leading-none">Harbour <i class="font-normal">&amp;</i> Hill</h1>
    <nav class="flex gap-6 overflow-x-auto border-y-4 border-double border-ink py-3 font-label text-xs font-medium uppercase tracking-[0.12em] lg:justify-center lg:gap-10">
      <a>Waterfront</a><a>Housing</a><a>Work</a><a>Food</a><a>Letters</a><a class="text-muted">Archive 1994–2026</a>
    </nav>
  </header>

  <main class="px-5 pb-16 lg:px-16">
    <section data-name="Lead story" class="grid gap-10 pt-10 lg:grid-cols-12 lg:gap-0 lg:pt-14">
      <article class="lg:col-span-8 lg:pr-12">
        <p class="font-label text-xs font-semibold uppercase tracking-[0.14em] text-brand">Waterfront</p>
        <h2 class="mt-3 font-display text-4xl leading-[1.05] font-medium tracking-tight text-balance lg:text-7xl">The last ferry crew on the Velde knows every bend of the river by its sound</h2>
        <p class="mt-5 max-w-3xl font-display text-xl leading-snug text-muted italic lg:text-2xl">For ninety-one years a flat-bottomed boat has carried cars and cattle across to Oudmeer. In March the bridge opens, and four people lose the only job they ever wanted.</p>
        <p class="mt-5 font-label text-xs uppercase tracking-[0.12em] text-muted">By Marit Okonkwo · Drawings by Ilse Varga · 14 min</p>

        <figure data-name="Map" class="mt-8 border-y border-line py-5">
          <svg viewBox="0 22 760 250" class="h-auto w-full" role="img" aria-label="Map of the river with the ferry crossing and the new bridge">
            <path d="M0 120 C120 100 180 40 300 70 C420 100 470 190 560 150 C650 110 700 60 760 80 L760 170 C700 150 650 200 560 240 C470 280 420 190 300 160 C180 130 120 190 0 210 Z" class="fill-surface" />
            <path d="M0 120 C120 100 180 40 300 70 C420 100 470 190 560 150 C650 110 700 60 760 80" class="fill-none stroke-ink" stroke-width="1.2" />
            <path d="M0 210 C120 190 180 130 300 160 C420 190 470 280 560 240 C650 200 700 150 760 170" class="fill-none stroke-ink" stroke-width="1.2" />
            <path d="M226 63 L 236 153" class="fill-none stroke-brand" stroke-width="2" stroke-dasharray="5 5" />
            <circle cx="226" cy="63" r="4" class="fill-brand" /><circle cx="236" cy="153" r="4" class="fill-brand" />
            <path d="M622 112 L 628 206" class="fill-none stroke-ink" stroke-width="5" />
            <g class="fill-ink font-label" font-size="11" letter-spacing="1.2">
              <text x="176" y="40">VELDEN QUAY</text><text x="196" y="186">OUDMEER SLIP</text>
              <text x="640" y="236">NEW BRIDGE</text><text x="372" y="150" font-style="italic" class="fill-muted" font-size="13" letter-spacing="0">river Velde</text>
            </g>
          </svg>
          <figcaption class="mt-3 font-label text-xs text-muted"><b class="font-semibold text-ink">Fig. 1</b> The crossing is 340 metres and takes six minutes. The bridge, 1.9 km downstream, adds eleven minutes by car to Oudmeer.</figcaption>
        </figure>

        <div class="mt-8 hyphens-auto text-[19px] leading-[1.6] lg:columns-2 lg:gap-12 lg:[column-rule:1px_solid_var(--color-line)]">
          <p class="first-letter:float-left first-letter:mt-1 first-letter:mr-2 first-letter:font-display first-letter:text-[4.6rem] first-letter:leading-[0.8] first-letter:font-medium">Jos Verhaeghe can tell the tide from the wheelhouse with his eyes shut. On the ebb the hull ticks against the cable; on the flood it hums. He has taken the <i>Velde II</i> across eleven times an hour since 1998, and his father took the boat before it, and his grandfather rowed passengers in an open punt before there was a boat at all.</p>
          <p class="mt-4">The crew is four people now: Jos, his cousin Anneke on the ramp, a deckhand called Ruben who is nineteen and wants to stay, and Hanna Smit, who keeps the ledger in a school exercise book and has counted every car since 2009. Last year there were 212,406.</p>
          <p class="mt-4">The province calls the bridge a link. Nobody on the slip calls it anything; they point downstream and say <i>that</i>.</p>
        </div>
      </article>

      <aside data-name="In this issue" class="lg:col-span-4 lg:border-l lg:border-line lg:pl-10">
        <h3 class="border-b border-ink pb-2 font-label text-xs font-semibold uppercase tracking-[0.14em]">In this issue</h3>
        <ol class="divide-y divide-line">
          <li class="flex gap-4 py-4"><span class="w-8 shrink-0 font-label text-xs text-muted tabular-nums">p. 6</span><span><span class="block font-display text-xl leading-snug">Who owns Dock Street? A title search, house by house</span><span class="mt-1 block font-label text-xs text-muted">Pieter Lam</span></span></li>
          <li class="flex gap-4 py-4"><span class="w-8 shrink-0 font-label text-xs text-muted tabular-nums">p. 19</span><span><span class="block font-display text-xl leading-snug">A smoked-eel stall's ledger, 1974 to now</span><span class="mt-1 block font-label text-xs text-muted">Dewi Hartono</span></span></li>
          <li class="flex gap-4 py-4"><span class="w-8 shrink-0 font-label text-xs text-muted tabular-nums">p. 28</span><span><span class="block font-display text-xl leading-snug">Night shift at the grain silo, in nine photographs</span><span class="mt-1 block font-label text-xs text-muted">Sanne de Wit</span></span></li>
          <li class="flex gap-4 py-4"><span class="w-8 shrink-0 font-label text-xs text-muted tabular-nums">p. 41</span><span><span class="block font-display text-xl leading-snug">Letters: on the closing of the public baths</span><span class="mt-1 block font-label text-xs text-muted">Readers</span></span></li>
        </ol>
        <blockquote class="mt-8 border-t-4 border-double border-ink pt-6">
          <p class="font-display text-3xl leading-tight italic"><span class="text-brand">“</span>You don't steer a ferry. You let the cable do it and you keep the cows calm.<span class="text-brand">”</span></p>
          <footer class="mt-3 font-label text-xs uppercase tracking-[0.12em] text-muted">Anneke Verhaeghe, ramp</footer>
        </blockquote>
        <div class="mt-8 bg-surface p-5">
          <p class="font-label text-xs font-semibold uppercase tracking-[0.14em]">Last crossings</p>
          <p class="mt-2 font-display text-lg leading-snug">The <i>Velde II</i> runs until Sunday 28 February, 06:10 to 22:40. Bring the children.</p>
        </div>
      </aside>
    </section>

    <section data-name="More stories" class="mt-14 grid border-t-4 border-double border-ink lg:grid-cols-12">
      <article class="py-6 lg:col-span-6 lg:pr-10">
        <p class="font-label text-xs font-semibold uppercase tracking-[0.14em] text-muted">Housing</p>
        <h4 class="mt-2 font-display text-3xl leading-tight font-medium text-balance">Forty-one flats above the old auction hall, and a waiting list of nine hundred</h4>
        <p class="mt-3 text-lg leading-relaxed text-muted">The cooperative that bought the hall for one euro has to sell a third of it back. Its members vote on Thursday.</p>
      </article>
      <article class="border-t border-line py-6 lg:col-span-3 lg:border-t-0 lg:border-l lg:px-8">
        <p class="font-label text-xs font-semibold uppercase tracking-[0.14em] text-muted">Food</p>
        <h4 class="mt-2 font-display text-2xl leading-tight">Why every bakery on the Kade closes on Tuesday</h4>
      </article>
      <article class="border-t border-line py-6 lg:col-span-3 lg:border-t-0 lg:border-l lg:pl-8">
        <p class="font-label text-xs font-semibold uppercase tracking-[0.14em] text-muted">Work</p>
        <h4 class="mt-2 font-display text-2xl leading-tight">The pilots' union counts its last eleven members</h4>
      </article>
    </section>
  </main>

  <footer data-name="Colophon" class="border-t border-line px-5 py-6 font-label text-[11px] uppercase tracking-[0.12em] text-muted lg:px-16">
    Harbour &amp; Hill is written, edited and printed in Velden. Subscriptions €48 a year, four issues, posted on the solstices and equinoxes.
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
