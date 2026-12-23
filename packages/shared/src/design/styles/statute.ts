import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&family=Source+Sans+3:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.985 0.003 250);
  --color-surface: oklch(0.955 0.008 250);
  --color-ink: oklch(0.22 0.03 255);
  --color-muted: oklch(0.48 0.02 255);
  --color-line: oklch(0.86 0.01 250);
  --color-brand: oklch(0.36 0.08 255);
  --color-brand-ink: oklch(0.98 0.003 250);
  --color-amend: oklch(0.55 0.12 55);
  --font-display: "Source Serif 4", Georgia, serif;
  --font-body: "Source Serif 4", Georgia, serif;
  --font-label: "Source Sans 3", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.19 0.02 255);
  --color-surface: oklch(0.23 0.025 255);
  --color-ink: oklch(0.93 0.008 250);
  --color-muted: oklch(0.7 0.015 250);
  --color-line: oklch(0.33 0.02 255);
  --color-brand: oklch(0.72 0.09 255);
  --color-brand-ink: oklch(0.19 0.02 255);
  --color-amend: oklch(0.76 0.12 60);
}
`;

const guidance = `Do
- A legal text people can actually read: numbered clauses (§ 4, 4.1, 4.1.a) hang in a left column; the text runs 36 em wide at 18 px.
- Each clause has a plain-language note beside it in the margin, sans, muted, starting “In short:”.
- Amendments are marked with the amber in the margin and a dated note; struck text stays readable (line-through, muted).
- Definitions in bold the first time, with a dotted underline wherever they come again.
- Navy for links and the contents; everything else ink on white.
- Working pages: fields are 1 px boxes with the label above; tables of clauses keep the § numbers in the left column and the In short note beside; a page heading stays under 44 px.
Never
- Walls of text without numbers, justified text, capitals for emphasis or decorative seals.`;

const clause = (number: string, text: string, note: string, amended = "") =>
  `<div class="grid gap-3 border-t border-line py-6 lg:grid-cols-[5rem_minmax(0,36rem)_1fr] lg:gap-10"><p class="font-label text-[15px] font-semibold text-brand">${number}</p><div class="text-[18px] leading-[1.65]">${text}</div><aside class="font-label text-[14px] leading-snug text-muted ${amended ? "border-l-2 border-amend pl-3" : ""}">${amended ? `<p class="mb-2 text-amend">${amended}</p>` : ""}<p><span class="font-semibold text-ink">In short:</span> ${note}</p></aside></div>`;

const sample = `<!doctype html>
<title>Allotment Tenancy Agreement — Harrow Road Gardens</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Title" class="border-b border-line px-6 py-10 lg:px-16">
    <p class="font-label text-[14px] text-muted">Harrow Road Gardens Society · Agreement v3 · in force from 1 April 2028</p>
    <h1 class="mt-2 font-display text-[40px] font-semibold lg:text-[52px]">Allotment Tenancy Agreement</h1>
    <nav class="mt-6 flex flex-wrap gap-x-6 gap-y-2 font-label text-[15px] text-brand"><a>§ 1 The parties</a><a>§ 2 The plot</a><a>§ 3 Rent</a><a class="font-semibold">§ 4 Use of the plot</a><a>§ 5 Ending the tenancy</a></nav>
  </header>
  <main data-name="Section 4" class="px-6 pb-20 lg:px-16">
    <h2 class="py-8 font-display text-[28px] font-semibold">§ 4 Use of the plot</h2>
    ${clause("4.1", "<p>The <b>Tenant</b> shall keep at least three quarters of the <b>Plot</b> in cultivation for fruit, vegetables or flowers in every growing season.</p>", "Grow things on most of your plot each year.")}
    ${clause("4.2", "<p>The Tenant may keep hens, but not cockerels, in a coop of no more than four square metres, with the written consent of the Committee.</p>", "Hens are fine if you ask first. No cockerels.")}
    ${clause("4.3", '<p>No structure taller than <s class="text-muted">two</s> <span class="text-amend">two and a half</span> metres shall be put up on the <span class="underline decoration-dotted underline-offset-4">Plot</span> without consent.</p>', "Sheds and greenhouses up to 2.5 m need no permission.", "Amended at the AGM, 12 March 2028")}
    ${clause("4.4", "<p>Bonfires are permitted between 1 November and 28 February, after dusk, and only of dry garden waste.</p>", "Winter evenings only, dry garden waste only.")}
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
