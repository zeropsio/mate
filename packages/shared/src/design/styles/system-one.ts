import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Chivo+Mono:wght@400;700&family=Pixelify+Sans:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(1 0 0);
  --color-surface: oklch(1 0 0);
  --color-ink: oklch(0 0 0);
  --color-muted: oklch(0.4 0 0);
  --color-line: oklch(0 0 0);
  --color-brand: oklch(0.52 0.07 230);
  --color-brand-ink: oklch(1 0 0);
  --color-bezel: oklch(0.27 0.004 90);
  --font-display: "Pixelify Sans", "Chicago", monospace;
  --font-body: "Chivo Mono", "Monaco", monospace;
  --font-mono: "Chivo Mono", "Monaco", monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0 0 0);
  --color-surface: oklch(0 0 0);
  --color-ink: oklch(1 0 0);
  --color-muted: oklch(0.74 0 0);
  --color-line: oklch(1 0 0);
  --color-brand: oklch(0.74 0.08 220);
  --color-brand-ink: oklch(0 0 0);
  --color-bezel: oklch(0.3 0.004 90);
}
`;

const guidance = `Do
- Draw only in ink on paper: 1 px border-line boxes, square corners, a hard 2 px offset shadow on every window and menu (shadow-[2px_2px_0_var(--color-ink)]). Only the screen itself is rounded.
- Title bars are striped: bg-[repeating-linear-gradient(to_bottom,var(--color-ink)_0_1px,transparent_1px_3px)] with the title in font-display on a bg-paper patch in the middle, a close box at the left, a zoom box at the right.
- Grounds are dither, not tints: 50 % is bg-[repeating-conic-gradient(var(--color-ink)_0_25%,var(--color-paper)_0_50%)] bg-size-[2px_2px]; use it for the desktop, scroll tracks and disabled fills.
- Font-display (Pixelify Sans) at 13 to 16 px for menus, titles and buttons; font-mono (Chivo Mono) at 12 to 13 px for lists, numbers and info; one size step per role, nothing above 24 px except a splash.
- Selection and pressed states invert: bg-ink text-paper. The default button carries an extra outer 3 px ink ring.
- Pictures are 1-bit SVG of rects and paths in fill-ink and fill-paper on a pixel grid (shape-rendering="crispEdges"); icons 32 px on a 32-unit grid.
- Windows overlap at fixed offsets on the desktop (lg:absolute); below lg they stack one per row in order of importance.
- The muted brand colour marks one thing at most: a label stripe, a progress fill.
- Working pages: a form is a window with labelled 1 px fields and a default button with its ring; a table is a list window with a striped title bar, the selected row inverted; paper and surface are one, so every raised thing has its 1 px line.
Never
- Grey fills, soft shadows, blur, gradients that fade, or any radius on a window, button or field.
- A second accent, coloured text, or the brand on more than one element per window.
- Anti-aliased illustration: no curves where a stair of rects would do, no strokes thinner than 1 px.
- Sans-serif UI fonts, emoji or icon fonts.
- Centred page layouts: this is a desktop, not a web page.`;

const sample = `<!doctype html>
<title>Floppy Library</title>
<meta name="viewport" content="width=1440" />
<body class="bg-bezel text-ink font-mono text-[13px] leading-[1.45] antialiased p-2 lg:p-6">
  <div data-name="Screen" class="overflow-hidden rounded-[14px] bg-paper lg:rounded-[22px]">

    <header data-name="Menu bar" class="relative z-10 flex h-8 items-center gap-1 border-b border-line bg-paper px-2 font-display text-[15px] lg:gap-2 lg:px-4">
      <svg viewBox="0 0 16 16" class="size-4 shrink-0 fill-ink" shape-rendering="crispEdges" aria-label="Floppy Library"><path d="M1 1h12l2 2v12H1z" /><path d="M4 1h7v5H4z" class="fill-paper" /><path d="M8 2h2v3H8z" /><path d="M3 9h10v6H3z" class="fill-paper" /><path d="M4 10h8v1H4zM4 12h6v1H4z" /></svg>
      <span class="bg-ink px-2 text-paper">File</span>
      <span class="px-2">Edit</span>
      <span class="hidden px-2 sm:inline">View</span>
      <span class="hidden px-2 sm:inline">Special</span>
      <span class="hidden px-2 md:inline">Disks</span>
      <span class="ml-auto font-mono text-[12px] tabular-nums">Tue 10:42</span>
    </header>

    <div data-name="File menu" class="absolute z-20 mt-0 ml-[38px] hidden w-56 border border-line bg-paper py-1 font-display text-[15px] shadow-[2px_2px_0_var(--color-ink)] lg:ml-[56px] lg:block">
      <p class="flex justify-between px-4 py-0.5">Open disk<span class="font-mono text-[12px]">⌘O</span></p>
      <p class="flex justify-between bg-ink px-4 py-0.5 text-paper">Get info<span class="font-mono text-[12px]">⌘I</span></p>
      <p class="flex justify-between px-4 py-0.5">Copy image…<span class="font-mono text-[12px]">⌘D</span></p>
      <p class="my-1 border-t border-dotted border-line"></p>
      <p class="px-4 py-0.5 text-muted">Eject</p>
      <p class="px-4 py-0.5">Print catalogue</p>
    </div>

    <main data-name="Desktop" class="relative flex flex-col gap-5 bg-[repeating-conic-gradient(var(--color-ink)_0_25%,var(--color-paper)_0_50%)] bg-size-[2px_2px] p-3 lg:block lg:h-[880px] lg:p-0">

      <div data-name="Desktop icons" class="flex justify-between gap-4 lg:absolute lg:top-6 lg:right-6 lg:bottom-6 lg:flex-col lg:items-center">
        <figure class="flex w-24 flex-col items-center gap-1">
          <svg viewBox="0 0 32 32" class="size-10 fill-ink" shape-rendering="crispEdges"><path d="M2 9h28v16H2z" /><path d="M4 11h24v9H4z" class="fill-paper" /><path d="M6 16h3v2H6zM17 17h9v1h-9z" /></svg>
          <figcaption class="bg-ink px-1 text-center font-display text-[13px] text-paper">Archive</figcaption>
        </figure>
        <figure class="flex w-24 flex-col items-center gap-1">
          <svg viewBox="0 0 32 32" class="size-10 fill-ink" shape-rendering="crispEdges"><path d="M3 3h23l3 3v23H3z" /><path d="M8 3h15v9H8z" class="fill-paper" /><path d="M17 4h4v7h-4z" /><path d="M6 16h20v13H6z" class="fill-paper" /><path d="M8 18h16v2H8z" class="fill-brand" /><path d="M8 22h12v1H8zM8 25h9v1H8z" /></svg>
          <figcaption class="bg-paper px-1 text-center font-display text-[13px] whitespace-nowrap">Donations 26</figcaption>
        </figure>
        <figure class="flex w-24 flex-col items-center gap-1 lg:mt-auto">
          <svg viewBox="0 0 32 32" class="size-10 fill-ink" shape-rendering="crispEdges"><path d="M12 2h8v2h8v3H4V4h8z" /><path d="M13 3h6v1h-6z" class="fill-paper" /><path d="M6 8h20v22H6z" /><path d="M7 8h18v21H7z" class="fill-paper" /><path d="M10 11h1v15h-1zM15 11h2v15h-2zM21 11h1v15h-1z" /><path d="M8 13h3v2H8zM18 17h4v3h-4z" /></svg>
          <figcaption class="bg-paper px-1 text-center font-display text-[13px]">Trash</figcaption>
        </figure>
      </div>

      <section data-name="Archive window" class="border border-line bg-paper shadow-[2px_2px_0_var(--color-ink)] lg:absolute lg:top-[200px] lg:left-10 lg:w-[780px]">
        <div class="flex h-6 items-center gap-2 border-b border-line bg-[repeating-linear-gradient(to_bottom,var(--color-paper)_0_2px,var(--color-ink)_2px_3px)] bg-size-[100%_3px] px-2 bg-origin-content py-[3px]">
          <span class="size-3.5 shrink-0 border border-line bg-paper"></span>
          <h1 class="mx-auto truncate bg-paper px-3 font-display text-[15px] leading-none">Archive</h1>
          <span class="size-3.5 shrink-0 border border-line bg-paper"></span>
        </div>
        <p class="flex justify-between gap-4 border-b border-line px-3 py-1 text-[12px]"><span>214 disks</span><span class="hidden sm:inline">31,408K in archive</span><span>1,622K free</span></p>
        <div class="flex">
          <table class="w-full table-fixed text-left">
            <thead class="font-display text-[13px]">
              <tr class="border-b border-line">
                <th class="py-1 pl-3 font-normal underline underline-offset-2">Name</th>
                <th class="w-14 py-1 font-normal">Year</th>
                <th class="w-16 py-1 pr-3 text-right font-normal">Size</th>
                <th class="hidden w-32 py-1 pl-4 font-normal md:table-cell">Kind</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              <tr><td class="truncate py-1 pr-2 pl-3">Fraction Harbour</td><td>1984</td><td class="pr-3 text-right">312K</td><td class="hidden pl-4 md:table-cell">Drill</td></tr>
              <tr><td class="truncate py-1 pr-2 pl-3">Kestrel Typing Tutor</td><td>1985</td><td class="pr-3 text-right">188K</td><td class="hidden pl-4 md:table-cell">Drill</td></tr>
              <tr><td class="truncate py-1 pr-2 pl-3">Lunar Lexicon</td><td>1986</td><td class="pr-3 text-right">396K</td><td class="hidden pl-4 md:table-cell">Game</td></tr>
              <tr class="bg-ink text-paper"><td class="truncate py-1 pr-2 pl-3">Pond Life Lab</td><td>1986</td><td class="pr-3 text-right">388K</td><td class="hidden pl-4 md:table-cell">Simulation</td></tr>
              <tr><td class="truncate py-1 pr-2 pl-3">Rocket Arithmetic II</td><td>1986</td><td class="pr-3 text-right">244K</td><td class="hidden pl-4 md:table-cell">Game</td></tr>
              <tr><td class="truncate py-1 pr-2 pl-3">Atlas of the Lowlands</td><td>1987</td><td class="pr-3 text-right">781K</td><td class="hidden pl-4 md:table-cell">Reference</td></tr>
              <tr><td class="truncate py-1 pr-2 pl-3">Clockwork Clocks</td><td>1987</td><td class="pr-3 text-right">142K</td><td class="hidden pl-4 md:table-cell">Drill</td></tr>
              <tr><td class="truncate py-1 pr-2 pl-3">Word Mill</td><td>1987</td><td class="pr-3 text-right">356K</td><td class="hidden pl-4 md:table-cell">Writing</td></tr>
              <tr><td class="truncate py-1 pr-2 pl-3">The Weather Station</td><td>1988</td><td class="pr-3 text-right">702K</td><td class="hidden pl-4 md:table-cell">Simulation</td></tr>
              <tr><td class="truncate py-1 pr-2 pl-3">Periodic Pete</td><td>1988</td><td class="pr-3 text-right">274K</td><td class="hidden pl-4 md:table-cell">Game</td></tr>
              <tr><td class="truncate py-1 pr-2 pl-3 text-muted">Untitled (label torn)</td><td class="text-muted">?</td><td class="pr-3 text-right text-muted">400K</td><td class="hidden pl-4 text-muted md:table-cell">Unsorted</td></tr>
            </tbody>
          </table>
          <div class="flex w-4 shrink-0 flex-col border-l border-line">
            <span class="h-4 border-b border-line"></span>
            <span class="relative flex-1 bg-[repeating-conic-gradient(var(--color-ink)_0_25%,var(--color-paper)_0_50%)] bg-size-[2px_2px]"><span class="absolute top-10 right-0 left-0 h-4 border-y border-line bg-paper"></span></span>
            <span class="h-4 border-t border-line"></span>
          </div>
        </div>
        <div class="flex h-4 border-t border-line"><span class="flex-1"></span><span class="w-4 border-l border-line"></span></div>
      </section>

      <section data-name="Disk window" class="border border-line bg-paper shadow-[2px_2px_0_var(--color-ink)] lg:absolute lg:top-8 lg:left-[800px] lg:w-[450px]">
        <div class="flex h-6 items-center gap-2 border-b border-line bg-[repeating-linear-gradient(to_bottom,var(--color-paper)_0_2px,var(--color-ink)_2px_3px)] bg-size-[100%_3px] px-2 py-[3px]">
          <span class="size-3.5 shrink-0 border border-line bg-paper"></span>
          <h2 class="mx-auto truncate bg-paper px-3 font-display text-[15px] leading-none">Pond Life Lab</h2>
          <span class="size-3.5 shrink-0 border border-line bg-paper"></span>
        </div>
        <div class="p-3 lg:p-5">
          <figure class="border border-line">
            <svg viewBox="0 0 128 86" class="block h-auto w-full" shape-rendering="crispEdges" role="img" aria-label="Pond Life Lab title screen: a frog on a lily pad, reeds and a dragonfly">
              <rect width="128" height="86" class="fill-paper" />
              <g class="fill-ink">
                <rect x="0" y="0" width="128" height="9" />
                <rect x="0" y="50" width="128" height="1" />
                <rect x="0" y="54" width="128" height="1" /><rect x="6" y="58" width="20" height="1" /><rect x="40" y="58" width="30" height="1" /><rect x="90" y="58" width="24" height="1" />
                <rect x="14" y="62" width="16" height="1" /><rect x="60" y="62" width="40" height="1" /><rect x="2" y="66" width="22" height="1" /><rect x="86" y="66" width="30" height="1" />
                <rect x="30" y="70" width="34" height="1" /><rect x="100" y="70" width="20" height="1" /><rect x="8" y="74" width="12" height="1" /><rect x="70" y="74" width="26" height="1" />
                <rect x="10" y="22" width="1" height="30" /><rect x="13" y="28" width="1" height="24" /><rect x="16" y="18" width="1" height="34" /><rect x="9" y="18" width="3" height="5" /><rect x="15" y="14" width="3" height="5" />
                <rect x="110" y="26" width="1" height="26" /><rect x="114" y="20" width="1" height="32" /><rect x="113" y="16" width="3" height="5" />
                <rect x="44" y="48" width="40" height="2" /><rect x="42" y="46" width="44" height="2" /><rect x="46" y="44" width="34" height="2" />
                <rect x="54" y="34" width="20" height="10" /><rect x="52" y="38" width="4" height="6" /><rect x="72" y="38" width="4" height="6" /><rect x="55" y="30" width="5" height="5" /><rect x="68" y="30" width="5" height="5" />
                <rect x="86" y="20" width="14" height="1" /><rect x="90" y="18" width="2" height="5" /><rect x="88" y="16" width="6" height="2" /><rect x="94" y="16" width="6" height="2" />
              </g>
              <g class="fill-paper">
                <rect x="56" y="31" width="2" height="2" /><rect x="70" y="31" width="2" height="2" /><rect x="58" y="40" width="12" height="1" />
                <rect x="4" y="3" width="2" height="3" /><rect x="7" y="3" width="2" height="3" /><rect x="10" y="3" width="3" height="3" />
                <rect x="96" y="3" width="28" height="3" />
                <rect x="62" y="46" width="2" height="2" />
              </g>
              <g class="fill-ink"><rect x="98" y="4" width="1" height="1" /><rect x="102" y="4" width="3" height="1" /><rect x="108" y="4" width="1" height="1" /><rect x="112" y="4" width="2" height="1" /><rect x="118" y="4" width="4" height="1" /></g>
              <rect x="34" y="78" width="60" height="7" class="fill-paper" /><rect x="34" y="78" width="60" height="1" class="fill-ink" /><rect x="34" y="78" width="1" height="7" class="fill-ink" /><rect x="93" y="78" width="1" height="7" class="fill-ink" />
              <rect x="38" y="81" width="24" height="1" class="fill-ink" /><rect x="66" y="81" width="12" height="1" class="fill-ink" />
            </svg>
          </figure>
          <p class="mt-2 font-display text-[13px]">Title screen, captured from the original disk in the emulator.</p>
          <dl class="mt-4 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 border-t border-dotted border-line pt-3 text-[12px] lg:grid-cols-[10rem_1fr]">
            <dt class="text-muted">Publisher</dt><dd>Greenfield Courseware</dd>
            <dt class="text-muted">For</dt><dd>Ages 8 to 11, science</dd>
            <dt class="text-muted">Disk</dt><dd>400K single-sided, 388K used</dd>
            <dt class="text-muted">Imaged</dt><dd>12 Mar 2026, donated copy</dd>
            <dt class="text-muted">Plays</dt><dd>1,204 this year</dd>
          </dl>
          <div class="mt-4 flex items-center gap-3 text-[12px]">
            <span class="text-muted">Label</span>
            <span class="h-3 flex-1 border border-line"><span class="block h-full w-[62%] bg-brand"></span></span>
            <span class="tabular-nums">62% legible</span>
          </div>
        </div>
      </section>

      <section data-name="Copy dialog" role="dialog" class="border border-line bg-paper p-1 shadow-[2px_2px_0_var(--color-ink)] lg:absolute lg:top-[590px] lg:left-[600px] lg:w-[340px]">
        <div class="border-2 border-line p-4">
          <div class="flex gap-4">
            <svg viewBox="0 0 32 32" class="size-8 shrink-0 fill-ink" shape-rendering="crispEdges"><path d="M14 2h4v2h2v4h2v4h2v4h2v4h2v4h2v6H2v-6h2v-4h2v-4h2v-4h2V8h2V4h2z" /><path d="M15 5h2v3h2v4h2v4h2v4h2v4h2v4H4v-4h2v-4h2v-4h2v-4h2V8h2V5z" class="fill-paper" /><path d="M15 10h2v10h-2zM15 23h2v2h-2z" /></svg>
            <p class="font-display text-[15px] leading-snug">Copy “Pond Life Lab.dsk” to your computer? It needs 388K, and an emulator to run.</p>
          </div>
          <label class="mt-4 flex items-center gap-2 text-[12px]"><span class="grid size-3.5 place-items-center border border-line"><svg viewBox="0 0 7 7" class="size-2.5 stroke-ink" shape-rendering="crispEdges"><path d="M0 0 7 7M7 0 0 7" stroke-width="1" /></svg></span>Include the manual (24 pages)</label>
          <div class="mt-5 flex justify-end gap-4 font-display text-[15px]">
            <button class="border border-line px-5 py-1 shadow-[1px_1px_0_var(--color-ink)]">Cancel</button>
            <span class="border-[3px] border-line p-[2px]"><button class="block border border-line px-6 py-0.5">Copy</button></span>
          </div>
        </div>
      </section>

      <p data-name="Status" class="border border-line bg-paper px-3 py-1 text-[12px] shadow-[2px_2px_0_var(--color-ink)] lg:absolute lg:bottom-8 lg:left-10">Floppy Library · 214 disks from 1981 to 1989 · every image checked against a second copy</p>
    </main>
  </div>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
