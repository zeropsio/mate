import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=STIX+Two+Text:ital,wght@0,400;0,500;0,600;1,400&family=Source+Sans+3:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.993 0.003 90);
  --color-surface: oklch(0.948 0.006 85);
  --color-ink: oklch(0.2 0.008 70);
  --color-muted: oklch(0.47 0.01 70);
  --color-line: oklch(0.82 0.01 80);
  --color-brand: oklch(0.42 0.12 258);
  --color-brand-ink: oklch(0.99 0.003 90);
  --color-series: oklch(0.42 0.12 258);
  --color-baseline: oklch(0.56 0.13 40);
  --font-display: "STIX Two Text", "Times New Roman", serif;
  --font-body: "STIX Two Text", "Times New Roman", serif;
  --font-label: "Source Sans 3", "Helvetica Neue", Arial, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.215 0.008 75);
  --color-surface: oklch(0.17 0.007 75);
  --color-ink: oklch(0.89 0.018 85);
  --color-muted: oklch(0.7 0.016 80);
  --color-line: oklch(0.36 0.01 75);
  --color-brand: oklch(0.76 0.09 250);
  --color-brand-ink: oklch(0.18 0.01 75);
  --color-series: oklch(0.76 0.09 250);
  --color-baseline: oklch(0.76 0.11 55);
}
`;

const guidance = `Do
- Set the text the way LaTeX sets a paper: font-body 17 to 18 px, leading 1.5, text-left sm:text-justify with hyphens-auto and lang="en", paragraphs indented 1.5em after the first (indent-6), no space between paragraphs.
- Number every section and head it in small caps ([font-variant-caps:all-small-caps] or small-caps), semibold, tracked 0.04em: "3 Results", "3.1 Context length". Subsections run in at body size.
- Give every figure and table a caption that starts with its bold label (Figure 2., Table 1.) in font-body 15 px; figures caption below, tables caption above.
- Draw figures as real plots in inline SVG: axes with ticks, axis titles in font-label, series in stroke-series and stroke-baseline, error bands as the series colour at 12 to 18 % opacity, a legend in the plot's empty corner.
- Write equations as spans: italic variables, upright functions and numbers, fractions as an inline-grid with a 1 px border-ink rule, the equation number right-aligned in parentheses.
- Use brand only for links and citation marks ([4], footnote numbers) and for the one primary button; tables use three rules (top and bottom in ink, one under the head) and bold for the best value.
- Put the paper on a sheet (bg-paper on a bg-surface desk) with wide margins on a desktop; on a phone the sheet is the page.
- Keep font-label (Source Sans 3) for interface and figure text only: buttons, metadata, axis ticks, legends, the version line.
- Working pages: forms are rare; when needed, fields are plain boxes with a small-caps label; tables follow the paper's booktabs rules (three rules, no verticals); headings keep their numbers.
Never
- Ragged text, cards, rounded boxes around the abstract, or coloured panels behind sections.
- Vertical rules in tables, zebra stripes, or more than three horizontal rules.
- Bold for emphasis in running text: use italic. Never bold a whole row.
- A plot without axis titles and units, a legend that covers data, or a third series colour.
- MathJax, images of equations, or Unicode fractions standing in for a set fraction.
- Hero imagery, gradients, shadows deeper than a 1 px line, or icons beside headings.`;

const sample = `<!doctype html>
<title>Sparse attention recovers rare-word recall in small language models</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-surface text-ink font-body antialiased">
  <header data-name="Repository bar" class="border-b border-line bg-paper">
    <div class="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 font-label text-sm lg:px-8">
      <span class="font-semibold tracking-tight">Linnet Lab <span class="font-normal text-muted">· Technical reports</span></span>
      <span class="text-muted">LL-TR-2026-14</span>
      <span class="ml-auto hidden text-muted sm:inline">cs.CL · submitted 3 Dec 2026 · revised 17 Dec 2026</span>
    </div>
  </header>

  <div class="mx-auto max-w-[1240px] lg:grid lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-12 lg:px-8 lg:py-10">
    <aside data-name="Paper rail" class="border-b border-line bg-paper px-5 py-5 font-label text-sm lg:sticky lg:top-6 lg:self-start lg:border-0 lg:bg-surface lg:p-0">
      <div class="flex gap-2">
        <a class="inline-flex h-9 items-center gap-2 rounded-sm bg-brand px-4 font-semibold text-brand-ink">
          <svg viewBox="0 0 16 16" class="size-4 fill-none stroke-brand-ink" stroke-width="1.5" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10" /></svg>PDF <span class="font-normal opacity-80">1.4 MB</span>
        </a>
        <a class="inline-flex h-9 items-center rounded-sm border border-line bg-paper px-4 font-semibold">BibTeX</a>
      </div>
      <dl class="mt-6 hidden space-y-3 lg:block">
        <div><dt class="text-muted">Version</dt><dd>v2, 17 Dec 2026 <a class="text-brand">(v1)</a></dd></div>
        <div><dt class="text-muted">Pages</dt><dd>14, with 3 figures and 4 tables</dd></div>
        <div><dt class="text-muted">Code and checkpoints</dt><dd>linnet-archive / sparse-recall, tag v2</dd></div>
      </dl>
      <nav class="mt-8 hidden border-t border-line pt-4 lg:block">
        <p class="text-xs font-semibold tracking-[0.12em] text-muted uppercase">Contents</p>
        <ol class="mt-3 space-y-1.5">
          <li class="flex gap-3"><span class="w-4 text-muted">1</span>Introduction</li>
          <li class="flex gap-3"><span class="w-4 text-muted">2</span>Method</li>
          <li class="flex gap-3 font-semibold"><span class="w-4 font-normal text-brand">3</span>Results</li>
          <li class="flex gap-3"><span class="w-4 text-muted">4</span>Discussion</li>
          <li class="flex gap-3"><span class="w-4 text-muted"></span>References</li>
          <li class="flex gap-3"><span class="w-4 text-muted">A</span>Rare-word lists</li>
        </ol>
      </nav>
      <div class="mt-8 hidden border-t border-line pt-4 lg:block">
        <p class="text-xs font-semibold tracking-[0.12em] text-muted uppercase">Cite as</p>
        <p class="mt-2 font-body text-[15px] leading-snug">Halvorsen, Adeyemi-Kral, Oduya and Sato-Whitlock. <i>Sparse attention recovers rare-word recall in small language models.</i> LL-TR-2026-14, 2026.</p>
      </div>
    </aside>

    <article data-name="Paper" class="bg-paper px-5 pt-8 pb-12 lg:border lg:border-line lg:px-[88px] lg:pt-20 lg:pb-16">
      <header data-name="Title block" class="text-center">
        <h1 class="mx-auto max-w-[36rem] font-display text-[28px] leading-[1.18] font-medium text-balance lg:text-[34px]">Sparse attention recovers rare-word recall in small language models</h1>
        <p class="mt-6 text-[17px] leading-relaxed">Ines Halvorsen<sup class="text-[11px]">1</sup> · Tomasz Adeyemi-Kral<sup class="text-[11px]">1,2</sup> · Mirela Oduya<sup class="text-[11px]">2</sup> · Jun Sato-Whitlock<sup class="text-[11px]">1</sup></p>
        <p class="mt-2 text-[15px] leading-snug text-muted italic"><sup class="not-italic">1</sup>Linnet Lab, Institute for Computational Language, Aarvik <br class="hidden sm:inline" /><sup class="not-italic">2</sup>Department of Linguistics, University of Tessmoor</p>
      </header>

      <section data-name="Abstract" class="mx-auto mt-10 max-w-[36rem]">
        <h2 class="text-center text-[15px] font-semibold tracking-[0.06em] [font-variant-caps:all-small-caps]">Abstract</h2>
        <p class="mt-2 text-left sm:text-justify text-[16px] leading-[1.5] hyphens-auto">Language models under 400 million parameters forget words they saw rarely in training, and they forget them faster as the context grows. We replace dense attention in the top four layers with learned top-<i>k</i> attention (<i>k</i> = 32), keeping every other weight. On the Tessmoor-Rare benchmark at 2,048 tokens, recall of words seen fewer than 50 times rises from 41.2 % to 63.8 % in a 125M model, at a cost of 0.29 in perplexity and 2.4 % in throughput. The gain holds across three model sizes and grows with context length, which suggests that dense attention dilutes rare tokens rather than failing to store them.</p>
      </section>

      <section data-name="1 Introduction" class="mx-auto mt-10 max-w-[42rem]">
        <h2 class="text-[18px] font-semibold tracking-[0.04em] [font-variant-caps:all-small-caps]"><span class="mr-3">1</span>Introduction</h2>
        <div class="mt-2 text-left sm:text-justify text-[17px] leading-[1.5] hyphens-auto">
          <p>Small models are cheap to serve, and most of what they get wrong is not grammar but names: the drug, the street, the part number that appeared a handful of times in training <a class="text-brand">[3, 7]</a>. Earlier work blames capacity and answers with more parameters <a class="text-brand">[1]</a>. We find instead that the knowledge is present but drowned: in a dense softmax over two thousand positions, the few tokens that carry a rare word receive too little weight to be retrieved.<sup class="ml-px text-[11px] text-brand">1</sup></p>
          <p class="indent-6">If that is the cause, attention that may only look at a few positions should help most exactly where dense attention fails. Section 2 describes such a layer; Section 3 measures it.</p>
        </div>
      </section>

      <section data-name="2 Method" class="mx-auto mt-8 max-w-[42rem]">
        <h2 class="text-[18px] font-semibold tracking-[0.04em] [font-variant-caps:all-small-caps]"><span class="mr-3">2</span>Method</h2>
        <div class="mt-2 text-left sm:text-justify text-[17px] leading-[1.5] hyphens-auto">
          <p><span class="font-semibold">2.1 Top-<i>k</i> routing.</span> Each head computes ordinary scaled dot-product attention, with an additive mask <i>M</i> that keeps only the <i>k</i> highest-scoring keys for every query:</p>
        </div>
        <div data-name="Equations" class="my-5 space-y-4 text-[14px] sm:text-[18px]">
          <div class="flex flex-col sm:flex-row sm:items-center">
            <div class="mx-auto flex items-center gap-1 whitespace-nowrap sm:gap-1.5">
              <span>Attention(<i>Q</i>, <i>K</i>, <i>V</i>) =&#8201;softmax</span><span class="text-[26px] leading-none font-light">(</span>
              <span class="inline-grid text-center leading-tight"><span class="px-1 pb-0.5"><i>QK</i><sup class="text-[12px]">⊤</sup></span><span class="border-t border-ink px-1 pt-0.5">√<span class="border-t border-ink"><i>d</i><sub class="text-[12px]"><i>k</i></sub></span></span></span>
              <span>+ <i>M</i></span><span class="text-[26px] leading-none font-light">)</span><span><i>V</i></span>
            </div>
            <span class="-mt-1 self-end text-right sm:mt-0 sm:w-10 sm:self-auto">(1)</span>
          </div>
          <div class="flex flex-col sm:flex-row sm:items-center">
            <div class="mx-auto flex items-center gap-2">
              <span><i>M<sub class="text-[12px]">ij</sub></i> =</span>
              <span class="text-[40px] leading-none font-light">{</span>
              <span class="grid grid-cols-[auto_auto] gap-x-6 leading-snug">
                <span>0</span><span>if <i>j</i> ∈ top<sub class="text-[12px]"><i>k</i></sub>(<i>q<sub class="text-[12px]">i</sub></i> <i>K</i><sup class="text-[12px]">⊤</sup>),</span>
                <span>−∞</span><span>otherwise.</span>
              </span>
            </div>
            <span class="-mt-1 self-end text-right sm:mt-0 sm:w-10 sm:self-auto">(2)</span>
          </div>
        </div>
        <div class="text-left sm:text-justify text-[17px] leading-[1.5] hyphens-auto">
          <p>The top-<i>k</i> choice is not differentiable, so gradients pass only through the kept scores; we found no need for a straight-through estimate.<sup class="ml-px text-[11px] text-brand">2</sup> We apply (2) in the top four of twelve layers and leave the lower layers dense, where Table 3 of the appendix shows sparsity costs most.</p>
        </div>
      </section>

      <section data-name="3 Results" class="mx-auto mt-8 max-w-[42rem]">
        <h2 class="text-[18px] font-semibold tracking-[0.04em] [font-variant-caps:all-small-caps]"><span class="mr-3">3</span>Results</h2>
        <div class="mt-2 text-left sm:text-justify text-[17px] leading-[1.5] hyphens-auto">
          <p>Figure 2 shows recall of rare words as the context grows. The dense model loses half its rare-word recall between 256 and 8,192 tokens; the sparse model loses less than a sixth of its peak, and at 2,048 tokens the gap is 22.6 points.</p>
        </div>

        <figure data-name="Figure 2" class="my-8">
          <div class="overflow-x-auto">
            <svg viewBox="0 0 640 344" class="h-auto w-[520px] sm:w-full" role="img" aria-label="Line chart of rare-word recall against context length for dense and sparse attention">
              <g class="stroke-line" stroke-width="1">
                <path d="M60 236.7 H620 M60 193.3 H620 M60 150 H620 M60 106.7 H620 M60 63.3 H620 M60 20 H620" stroke-dasharray="2 4" />
              </g>
              <g class="stroke-ink" stroke-width="1">
                <path d="M60 20 V280 H620" class="fill-none" />
                <path d="M60 280 v5 M172 280 v5 M284 280 v5 M396 280 v5 M508 280 v5 M620 280 v5" />
                <path d="M55 280 h5 M55 236.7 h5 M55 193.3 h5 M55 150 h5 M55 106.7 h5 M55 63.3 h5 M55 20 h5" />
              </g>
              <g class="fill-ink font-label" font-size="12">
                <g text-anchor="middle"><text x="60" y="300">256</text><text x="172" y="300">512</text><text x="284" y="300">1,024</text><text x="396" y="300">2,048</text><text x="508" y="300">4,096</text><text x="620" y="300">8,192</text></g>
                <g text-anchor="end"><text x="50" y="284">20</text><text x="50" y="240.7">30</text><text x="50" y="197.3">40</text><text x="50" y="154">50</text><text x="50" y="110.7">60</text><text x="50" y="67.3">70</text><text x="50" y="24">80</text></g>
                <text x="340" y="330" text-anchor="middle" font-size="13">Context length (tokens, log scale)</text>
                <text x="-150" y="18" transform="rotate(-90)" text-anchor="middle" font-size="13">Rare-word recall (%)</text>
              </g>
              <path d="M60 109.7 L172 126.6 L284 150.5 L396 179.9 L508 207.2 L620 231.0 L620 251.8 L508 226.2 L396 196.3 L284 164.3 L172 138.8 L60 120.1 Z" class="fill-baseline/15" />
              <path d="M60 101.5 L172 97.5 L284 90.6 L396 84.6 L508 91.9 L620 101.5 L620 117.1 L508 104.9 L396 95.8 L284 101.0 L172 107.1 L60 110.1 Z" class="fill-series/15" />
              <path d="M60 114.9 L172 132.7 L284 157.4 L396 188.1 L508 216.7 L620 241.4" class="fill-none stroke-baseline" stroke-width="2" stroke-dasharray="7 4" />
              <path d="M60 105.8 L172 102.3 L284 95.8 L396 90.2 L508 98.4 L620 109.3" class="fill-none stroke-series" stroke-width="2" />
              <g class="fill-paper stroke-baseline" stroke-width="1.75">
                <rect x="56" y="110.9" width="8" height="8" /><rect x="168" y="128.7" width="8" height="8" /><rect x="280" y="153.4" width="8" height="8" /><rect x="392" y="184.1" width="8" height="8" /><rect x="504" y="212.7" width="8" height="8" /><rect x="616" y="237.4" width="8" height="8" />
              </g>
              <g class="fill-series">
                <circle cx="60" cy="105.8" r="4.5" /><circle cx="172" cy="102.3" r="4.5" /><circle cx="284" cy="95.8" r="4.5" /><circle cx="396" cy="90.2" r="4.5" /><circle cx="508" cy="98.4" r="4.5" /><circle cx="620" cy="109.3" r="4.5" />
              </g>
              <g class="stroke-ink" stroke-width="1"><path d="M410 92 V186 M406 92 h8 M406 186 h8" /></g>
              <text x="420" y="144" class="fill-ink font-body" font-size="14" font-style="italic">+22.6</text>
              <g class="font-label" font-size="12.5">
                <rect x="80" y="224" width="200" height="44" class="fill-paper" />
                <path d="M88 236 H112" class="stroke-series" stroke-width="2" /><circle cx="100" cy="236" r="4.5" class="fill-series" />
                <text x="122" y="240" class="fill-ink">Sparse, top-<tspan font-style="italic">k</tspan> = 32</text>
                <path d="M88 258 H112" class="stroke-baseline" stroke-width="2" stroke-dasharray="7 4" /><rect x="96" y="254" width="8" height="8" class="fill-paper stroke-baseline" stroke-width="1.75" />
                <text x="122" y="262" class="fill-ink">Dense (baseline)</text>
              </g>
            </svg>
          </div>
          <figcaption class="mx-auto mt-3 max-w-[36rem] text-left sm:text-justify text-[15px] leading-snug hyphens-auto"><b class="font-semibold">Figure 2.</b> Rare-word recall against context length, 125M model. Lines are means over five seeds, bands ±1 standard deviation. A word is rare if it occurs fewer than 50 times in the 9.6B-token training set.</figcaption>
        </figure>

        <div class="text-left sm:text-justify text-[17px] leading-[1.5] hyphens-auto">
          <p>Table 1 repeats the comparison at three model sizes. Sparse attention costs between 0.24 and 0.29 in perplexity and leaves recall of frequent words within 0.2 points, while rare-word recall rises by 18 to 23 points at every size.<sup class="ml-px text-[11px] text-brand">3</sup></p>
        </div>

        <figure data-name="Table 1" class="my-8">
          <figcaption class="mx-auto max-w-[36rem] text-left sm:text-justify text-[15px] leading-snug"><b class="font-semibold">Table 1.</b> Results at 2,048 tokens on Tessmoor-Rare, mean of five seeds. The better of each pair is in bold.</figcaption>
          <div class="mt-3 overflow-x-auto">
            <table class="w-full min-w-[34rem] border-y-[1.5px] border-ink text-[15px] tabular-nums [font-variant-numeric:lining-nums_tabular-nums]">
              <thead class="border-b border-ink">
                <tr><th class="py-1.5 pr-4 text-left font-normal">Model</th><th class="px-3 py-1.5 text-left font-normal">Attention</th><th class="px-3 py-1.5 text-right font-normal">PPL ↓</th><th class="px-3 py-1.5 text-right font-normal">Rare recall ↑</th><th class="px-3 py-1.5 text-right font-normal">Frequent ↑</th><th class="py-1.5 pl-3 text-right font-normal">Tokens/s ↑</th></tr>
              </thead>
              <tbody>
                <tr><td class="pt-2 pr-4">60M</td><td class="px-3 pt-2">dense</td><td class="px-3 pt-2 text-right font-semibold">24.81</td><td class="px-3 pt-2 text-right">33.9</td><td class="px-3 pt-2 text-right font-semibold">88.2</td><td class="pt-2 pl-3 text-right font-semibold">41,200</td></tr>
                <tr><td class="pr-4 pb-2"></td><td class="px-3 pb-2">top-<i>k</i></td><td class="px-3 pb-2 text-right">25.07</td><td class="px-3 pb-2 text-right font-semibold">52.6</td><td class="px-3 pb-2 text-right">88.0</td><td class="pb-2 pl-3 text-right">39,800</td></tr>
                <tr><td class="pt-2 pr-4">125M</td><td class="px-3 pt-2">dense</td><td class="px-3 pt-2 text-right font-semibold">19.42</td><td class="px-3 pt-2 text-right">41.2</td><td class="px-3 pt-2 text-right font-semibold">91.4</td><td class="pt-2 pl-3 text-right font-semibold">28,600</td></tr>
                <tr><td class="pr-4 pb-2"></td><td class="px-3 pb-2">top-<i>k</i></td><td class="px-3 pb-2 text-right">19.71</td><td class="px-3 pb-2 text-right font-semibold">63.8</td><td class="px-3 pb-2 text-right">91.3</td><td class="pb-2 pl-3 text-right">27,900</td></tr>
                <tr><td class="pt-2 pr-4">350M</td><td class="px-3 pt-2">dense</td><td class="px-3 pt-2 text-right font-semibold">15.96</td><td class="px-3 pt-2 text-right">49.7</td><td class="px-3 pt-2 text-right">93.1</td><td class="pt-2 pl-3 text-right font-semibold">12,400</td></tr>
                <tr><td class="pr-4 pb-2"></td><td class="px-3 pb-2">top-<i>k</i></td><td class="px-3 pb-2 text-right">16.20</td><td class="px-3 pb-2 text-right font-semibold">68.1</td><td class="px-3 pb-2 text-right font-semibold">93.2</td><td class="pb-2 pl-3 text-right">12,100</td></tr>
              </tbody>
            </table>
          </div>
        </figure>
      </section>

      <section data-name="4 Discussion" class="mx-auto mt-8 max-w-[42rem]">
        <h2 class="text-[18px] font-semibold tracking-[0.04em] [font-variant-caps:all-small-caps]"><span class="mr-3">4</span>Discussion</h2>
        <div class="mt-2 text-left sm:text-justify text-[17px] leading-[1.5] hyphens-auto">
          <p>The gain is largest where the context is longest, which is what dilution predicts and what a capacity limit does not. We have not tested models above 350M parameters, where dense attention may have enough heads to keep rare tokens apart on its own <a class="text-brand">[5]</a>.</p>
        </div>
      </section>

      <section data-name="Footnotes" class="mx-auto mt-10 max-w-[42rem]">
        <hr class="w-40 border-ink" />
        <ol class="mt-3 space-y-1.5 text-[14px] leading-snug hyphens-auto">
          <li class="flex gap-2"><sup class="mt-1.5 text-[10px] text-brand">1</sup><span>We count rarity per tokenizer type, not per surface form; Appendix A lists the 3,412 rare types in the benchmark.</span></li>
          <li class="flex gap-2"><sup class="mt-1.5 text-[10px] text-brand">2</sup><span>A straight-through variant trained for the same 40,000 steps changed rare-word recall by less than 0.4 points.</span></li>
          <li class="flex gap-2"><sup class="mt-1.5 text-[10px] text-brand">3</sup><span>Throughput is measured on one accelerator with batch size 16 and a 2,048-token context.</span></li>
        </ol>
      </section>

      <section data-name="References" class="mx-auto mt-10 max-w-[42rem]">
        <h2 class="text-[18px] font-semibold tracking-[0.04em] [font-variant-caps:all-small-caps]">References</h2>
        <ol class="mt-3 space-y-2 text-[15px] leading-snug">
          <li class="grid grid-cols-[2.25rem_minmax(0,1fr)]"><span class="text-muted">[1]</span><span>A. Brennholt and K. Musa. Long tails in small models. In <i>Proceedings of the Northern Workshop on Language Learning</i>, pages 112–124, 2024.</span></li>
          <li class="grid grid-cols-[2.25rem_minmax(0,1fr)]"><span class="text-muted">[3]</span><span>L. Ferreira-Holm, D. Achebe and S. Lindqvist. Where do names go? Probing entity memory in compact transformers. <i>Journal of Computational Language</i>, 18(2):45–71, 2025.</span></li>
          <li class="grid grid-cols-[2.25rem_minmax(0,1fr)]"><span class="text-muted">[5]</span><span>R. Okafor and P. Varga. Head count and retrieval in attention. Technical report LL-TR-2025-09, Linnet Lab, 2025.</span></li>
          <li class="grid grid-cols-[2.25rem_minmax(0,1fr)]"><span class="text-muted">[7]</span><span>M. Oduya. The Tessmoor-Rare benchmark: rare words in long contexts. In <i>Proceedings of the Conference on Language Resources</i>, pages 2001–2009, 2026.</span></li>
        </ol>
      </section>

      <p class="mt-12 text-center text-[15px]">3</p>
    </article>
  </div>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
