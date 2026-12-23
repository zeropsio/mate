import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Courier+Prime:ital,wght@0,400;0,700;1,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.93 0.005 90);
  --color-surface: oklch(0.995 0.003 90);
  --color-ink: oklch(0.2 0 0);
  --color-muted: oklch(0.47 0 0);
  --color-line: oklch(0.85 0.005 90);
  --color-brand: oklch(0.52 0.18 25);
  --color-brand-ink: oklch(0.995 0.003 90);
  --color-revision: oklch(0.9 0.08 230);
  --font-display: "Courier Prime", "Courier New", monospace;
  --font-body: "Courier Prime", "Courier New", monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.17 0 0);
  --color-surface: oklch(0.22 0 0);
  --color-ink: oklch(0.92 0.005 90);
  --color-muted: oklch(0.73 0 0);
  --color-line: oklch(0.3 0 0);
  --color-revision: oklch(0.35 0.06 230);
  --color-brand: oklch(0.7 0.15 25);
  --color-brand-ink: oklch(0.17 0 0);
}
`;

const guidance = `Do
- The screenplay page is the interface: one 12 pt Courier at 16 px, a page 8.5 × 11 in proportion, margins as the format sets them.
- Scene headings in capitals and bold (INT. KITCHEN — NIGHT); character names in capitals, indented to the middle; dialogue in a narrower block below; parentheticals in italic.
- Revision marks: a pale blue band behind a changed line and an asterisk in the right margin.
- The tool around the page stays quiet: a thin bar with page and scene numbers, the red only for comments.
- Working pages: forms are written as the page: a label in capitals like a character name, the field below like dialogue; tables are scene lists, number, heading and page.
Never
- Other fonts on the page, colour on the page beyond revisions, or justified text.`;

const sample = `<!doctype html>
<title>THE LONG FERRY — draft 3</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[16px] text-ink">
  <header data-name="Bar" class="flex justify-between border-b border-line px-6 py-3 text-[14px] text-muted lg:px-16"><span>THE LONG FERRY · draft 3 (blue)</span><span>Scene 14 of 61 · page 23 · <span class="text-brand">2 comments</span></span></header>
  <main class="flex justify-center px-6 py-12">
    <article data-name="Page" class="relative w-[680px] bg-surface px-[96px] py-[72px] shadow-[0_10px_30px_-20px_oklch(0_0_0/0.4)]">
      <p class="absolute top-8 right-12 text-muted">23.</p>
      <p class="font-bold">14 INT. FERRY CAR DECK — NIGHT</p>
      <p class="mt-4">Rows of cars under strip lights. The hull groans. MAREN (40s), salt in her hair, walks the lane between a van and a rusted Volvo, counting.</p>
      <p class="mt-4 ml-[190px]">MAREN</p>
      <p class="ml-[96px] max-w-[300px]">Thirty-one. There were thirty-two when we left.</p>
      <p class="mt-4 ml-[190px]">JONAS (O.S.)</p>
      <p class="ml-[150px] italic">(from the stairwell)</p>
      <p class="ml-[96px] max-w-[300px]">Maybe someone drove off at the island.</p>
      <p class="relative mt-4 ml-[190px] bg-revision">MAREN<span class="absolute -right-16 text-muted">*</span></p>
      <p class="relative ml-[96px] max-w-[300px] bg-revision">We didn't stop at the island. We haven't stopped anywhere.<span class="absolute -right-[180px] text-muted">*</span></p>
      <p class="mt-4">She crouches. Under the van, a set of car keys, still swinging.</p>
      <p class="mt-6 text-right">CUT TO:</p>
    </article>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
