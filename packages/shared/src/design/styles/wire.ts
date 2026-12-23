import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Roboto+Flex:opsz,wght@8..144,400;8..144,600;8..144,800&family=Roboto+Mono:wght@500&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.99 0 0);
  --color-surface: oklch(0.965 0.004 250);
  --color-ink: oklch(0.2 0.01 250);
  --color-muted: oklch(0.5 0.01 250);
  --color-line: oklch(0.9 0.005 250);
  --color-brand: oklch(0.56 0.23 25);
  --color-brand-ink: oklch(0.99 0 0);
  --color-update: oklch(0.5 0.14 255);
  --font-display: "Roboto Flex", system-ui, sans-serif;
  --font-body: "Roboto Flex", system-ui, sans-serif;
  --font-mono: "Roboto Mono", ui-monospace, monospace;
  --color-update-ink: oklch(0.99 0 0);
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.17 0.008 250);
  --color-surface: oklch(0.21 0.01 250);
  --color-ink: oklch(0.95 0.005 250);
  --color-muted: oklch(0.7 0.01 250);
  --color-line: oklch(0.3 0.01 250);
  --color-brand: oklch(0.66 0.2 25);
  --color-brand-ink: oklch(0.17 0.008 250);
}
`;

const guidance = `Do
- A live news file: entries newest first, each with its time in the mono font in a left rail, a 1 px line down the rail and a dot at each entry.
- A red LIVE mark that pulses, only while the story is live; "Updated" entries carry a blue tag.
- Headline 40 to 56 px extra bold, tight; entries 17 px with bold first lines.
- Key points boxed at the top: three short bullets, no more.
- Quotes as a thick left border with the speaker's role.
- Working pages: fields are 1 px boxes with a bold label; tables are the timeline itself, the time in the mono rail; a page heading stays under 48 px.
Never
- Sensational words, autoplay, stock photos or ads between entries.`;

const entry = (time: string, title: string, body: string, tag = "") =>
  `<li class="relative grid grid-cols-[4.5rem_1fr] gap-6 pb-10"><span class="pt-0.5 font-mono text-[14px] text-muted">${time}</span><i class="absolute top-2 left-[5.4rem] size-2.5 rounded-full bg-ink"></i><div class="pl-6">${tag ? `<span class="rounded bg-update px-1.5 py-0.5 text-[12px] font-semibold text-update-ink">${tag}</span>` : ""}<p class="mt-1 text-[18px] font-semibold">${title}</p><p class="mt-1 text-[17px] leading-relaxed">${body}</p></div></li>`;

const sample = `<!doctype html>
<title>Live: storm Hester reaches the coast</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="border-b border-line px-6 py-4 lg:px-16"><p class="text-[20px] font-extrabold">The Coast Courier</p></header>
  <main class="mx-auto max-w-3xl px-6 py-10">
    <p class="flex items-center gap-2 text-[14px] font-semibold text-brand"><i class="size-2.5 animate-pulse rounded-full bg-brand"></i>LIVE · updated 2 minutes ago</p>
    <h1 class="mt-3 text-[40px] leading-[1.05] font-extrabold tracking-[-0.02em] lg:text-[56px]">Storm Hester reaches the coast: ferries stopped, schools shut</h1>
    <section data-name="Key points" class="mt-8 rounded-lg bg-surface p-6"><h2 class="text-[14px] font-semibold text-muted uppercase">Key points</h2><ul class="mt-3 grid list-disc gap-2 pl-5 text-[17px]"><li>Gusts of 130 km/h at Westpoint; an amber warning until 06:00</li><li>All ferries stopped; the coast road is shut north of the harbour</li><li>About 4,200 homes without power</li></ul></section>
    <ol data-name="Entries" class="relative mt-10 before:absolute before:top-2 before:bottom-0 before:left-[5.7rem] before:w-px before:bg-line">
      ${entry("21:48", "Power back for 1,100 homes", "The grid company says crews restored lines at Saltby and Ember Bay; the rest may wait until morning.", "Updated")}
      ${entry("21:20", "Coast road shut", "Police closed the road north of the harbour after waves came over the wall at the lifeboat station.")}
      <li class="relative grid grid-cols-[4.5rem_1fr] gap-6 pb-10"><span class="pt-0.5 font-mono text-[14px] text-muted">20:55</span><i class="absolute top-2 left-[5.4rem] size-2.5 rounded-full bg-ink"></i><blockquote class="border-l-4 border-ink pl-5 text-[20px] leading-snug">“Stay indoors tonight. Nobody needs to be on the sea front to watch it.”<footer class="mt-2 text-[15px] text-muted">— Dana Kerr, harbour master</footer></blockquote></li>
      ${entry("20:30", "Ferries stopped", "All crossings to the islands are cancelled until tomorrow noon; the operator will refund tickets.")}
    </ol>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
