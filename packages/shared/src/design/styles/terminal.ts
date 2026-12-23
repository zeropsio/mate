import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.16 0.01 150);
  --color-surface: oklch(0.2 0.015 150);
  --color-ink: oklch(0.9 0.12 150);
  --color-muted: oklch(0.62 0.07 150);
  --color-line: oklch(0.42 0.06 150);
  --color-brand: oklch(0.9 0.15 95);
  --color-brand-ink: oklch(0.16 0.01 150);
  --color-red: oklch(0.7 0.18 25);
  --color-cyan: oklch(0.82 0.1 200);
  --font-display: "JetBrains Mono", ui-monospace, monospace;
  --font-body: "JetBrains Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.97 0.01 100);
  --color-surface: oklch(0.93 0.01 100);
  --color-ink: oklch(0.25 0.03 150);
  --color-muted: oklch(0.48 0.03 150);
  --color-line: oklch(0.75 0.02 150);
  --color-brand: oklch(0.55 0.14 80);
  --color-brand-ink: oklch(0.97 0.01 100);
}
`;

const guidance = `Do
- A TUI in a browser: one monospace, every size a multiple of the 14 px cell; layouts on a character grid.
- Panes drawn as boxes with a 1 px line and a title set into the top border (a span with the paper background over it).
- Keys shown as [k] in the yellow; the status bar runs along the bottom with mode, file and position.
- Selection is inverted (ink background, paper text), never a soft highlight.
- Prompts start with $ or ›, output is muted, errors red.
- Working pages: a form is a pane of fields drawn as [ value ] on the cell grid with the label before it; a table is aligned columns of text, the header muted, the cursor row inverted; headings are the pane titles, never larger than 28 px.
Never
- Proportional fonts, rounded corners, shadows, icons or pictures.
- Smooth animation: only a blinking block cursor.`;

const pane = (title: string, body: string, extra = "") =>
  `<section data-name="${title}" class="relative border border-line p-4 pt-5 ${extra}"><span class="absolute -top-2.5 left-3 bg-paper px-1 text-brand">${title}</span>${body}</section>`;

const sample = `<!doctype html>
<title>tidy — tasks in the terminal</title>
<meta name="viewport" content="width=1440" />
<body class="flex min-h-screen flex-col bg-paper font-body text-[14px] leading-[1.5] text-ink">
  <header data-name="Title" class="flex justify-between px-4 py-2 text-muted"><span><span class="text-ink">tidy</span> 0.9.4 · ~/work/garden</span><span>[?] help [q] quit</span></header>
  <main class="grid flex-1 gap-4 p-4 lg:grid-cols-[1fr_2fr]">
    ${pane(
      "lists",
      `<ul class="grid whitespace-pre"><li class="bg-ink px-1 text-paper">› inbox            12</li><li class="px-1">  today             5</li><li class="px-1">  garden            8</li><li class="px-1">  someday          31</li><li class="px-1 text-muted">  done            204</li></ul>`,
    )}
    ${pane(
      "inbox · 12",
      `<ul class="grid gap-0.5">${[
        ["x", "order seed potatoes", "garden", "mon"],
        [" ", "fix the shed door latch", "garden", "tue"],
        [" ", "reply to the allotment society", "", "wed"],
        [" ", "sharpen the hedge shears", "garden", ""],
        ["!", "pay water bill (overdue)", "", "3d"],
      ]
        .map(
          ([mark, text, tag, due]) =>
            `<li class="grid grid-cols-[3ch_1fr_10ch_5ch]"><span class="${mark === "!" ? "text-red" : mark === "x" ? "text-muted" : ""}">[${mark}]</span><span class="${mark === "x" ? "text-muted line-through" : ""}">${text}</span><span class="text-cyan">${tag ? `#${tag}` : ""}</span><span class="text-right text-muted">${due}</span></li>`,
        )
        .join("")}</ul>
      <p class="mt-4 text-muted">[a] add  [x] done  [e] edit  [/] find  [tab] lists</p>`,
    )}
    ${pane(
      "shell",
      `<p><span class="text-brand">$</span> tidy add "net the brassicas" #garden --due fri</p><p class="text-muted">added 13 · inbox</p><p><span class="text-brand">$</span> tidy sync</p><p class="text-red">error: remote 'allotment' did not answer in 5 s; kept 13 local changes</p><p><span class="text-brand">$</span> <i class="inline-block h-[1.1em] w-[1ch] translate-y-[2px] animate-pulse bg-ink"></i></p>`,
      "lg:col-span-2",
    )}
  </main>
  <footer data-name="Status bar" class="flex justify-between bg-ink px-4 py-1 text-paper"><span>NORMAL · inbox</span><span>13 tasks · 1 overdue · synced 2 min ago</span></footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
