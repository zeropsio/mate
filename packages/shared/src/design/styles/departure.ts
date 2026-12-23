import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Archivo:wght@400;600;800&family=Archivo+Narrow:wght@500;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.95 0.01 230);
  --color-surface: oklch(0.995 0.003 230);
  --color-ink: oklch(0.24 0.04 255);
  --color-muted: oklch(0.5 0.03 250);
  --color-line: oklch(0.85 0.015 240);
  --color-brand: oklch(0.45 0.16 260);
  --color-brand-ink: oklch(0.99 0.003 230);
  --color-amber: oklch(0.82 0.15 80);
  --font-display: "Archivo", system-ui, sans-serif;
  --font-body: "Archivo", system-ui, sans-serif;
  --font-label: "Archivo Narrow", system-ui, sans-serif;
  --color-amber-ink: oklch(0.24 0.04 255);
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.17 0.03 255);
  --color-surface: oklch(0.22 0.035 255);
  --color-ink: oklch(0.95 0.01 230);
  --color-muted: oklch(0.7 0.02 240);
  --color-line: oklch(0.32 0.03 250);
  --color-brand: oklch(0.7 0.13 255);
  --color-brand-ink: oklch(0.17 0.03 255);
}
`;

const guidance = `Do
- Travel as tickets: every booking is a boarding pass, a wide card with a perforated stub (a dashed vertical line and two half-circle notches cut by radial-gradient).
- Codes are the hero: airport or station codes in 56 to 80 px extra bold, the city small under them, a line with a plane or train mark between.
- Labels in the narrow face, uppercase, 11 to 12 px, muted, above each value (Gate, Seat, Boards).
- Amber only for what changed (a new gate, a delay); blue for the one action.
- A barcode block on the stub.
- Working pages: fields are on the ticket's white with the narrow uppercase label above; tables are legs of the journey, codes bold, times tabular; a page heading stays under 48 px and codes stay the largest figures.
Never
- Maps as decoration, photographs of places, or rounded pill tickets.`;

const pass = (
  from: string,
  fromCity: string,
  to: string,
  toCity: string,
  details: ReadonlyArray<[string, string, boolean?]>,
) =>
  `<article class="grid overflow-hidden rounded-2xl bg-surface shadow-[0_12px_30px_-18px_oklch(0.2_0.05_255/0.4)] lg:grid-cols-[1fr_14rem]"><div class="p-8"><div class="flex items-center gap-6"><p><span class="block text-[64px] leading-none font-extrabold lg:text-[80px]">${from}</span><span class="font-label text-[13px] text-muted uppercase">${fromCity}</span></p><div class="flex flex-1 items-center gap-2 text-muted" aria-hidden="true"><i class="h-px flex-1 border-t-2 border-dashed border-line"></i>✈<i class="h-px flex-1 border-t-2 border-dashed border-line"></i></div><p class="text-right"><span class="block text-[64px] leading-none font-extrabold lg:text-[80px]">${to}</span><span class="font-label text-[13px] text-muted uppercase">${toCity}</span></p></div><dl class="mt-8 grid grid-cols-4 gap-4">${details.map(([k, v, changed]) => `<div><dt class="font-label text-[12px] text-muted uppercase">${k}</dt><dd class="text-[20px] font-semibold ${changed ? "rounded bg-amber px-1.5 text-amber-ink w-fit" : ""}">${v}</dd></div>`).join("")}</dl></div><div class="relative flex flex-col justify-between border-t-2 border-dashed border-line p-6 lg:border-t-0 lg:border-l-2"><i class="absolute -top-3 -left-3 hidden size-6 rounded-full bg-paper lg:block"></i><i class="absolute -bottom-3 -left-3 hidden size-6 rounded-full bg-paper lg:block"></i><p class="font-label text-[12px] text-muted uppercase">Passenger<br /><span class="text-[16px] font-bold text-ink normal-case">Ines Barros</span></p><div class="mt-4 h-16 bg-[repeating-linear-gradient(90deg,var(--color-ink)_0_2px,transparent_2px_4px,var(--color-ink)_4px_7px,transparent_7px_9px)]" aria-label="Barcode"></div></div></article>`;

const sample = `<!doctype html>
<title>Your trip to Porto</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="flex items-center justify-between px-6 py-6 lg:px-16"><p class="text-[20px] font-extrabold">northbound</p><a class="rounded-lg bg-brand px-5 py-2.5 text-[15px] font-semibold text-brand-ink">Check in</a></header>
  <main class="mx-auto grid max-w-5xl gap-8 px-6 pb-20">
    <div><p class="font-label text-[13px] text-muted uppercase">Trip · 3 travellers</p><h1 class="text-[40px] font-extrabold lg:text-[56px]">Porto, 4–11 June</h1></div>
    ${pass("CPH", "Copenhagen", "OPO", "Porto", [
      ["Flight", "NB 1408"],
      ["Boards", "06:35"],
      ["Gate", "B14", true],
      ["Seat", "17A"],
    ])}
    ${pass("OPO", "Porto", "CPH", "Copenhagen", [
      ["Flight", "NB 1409"],
      ["Boards", "18:10"],
      ["Gate", "—"],
      ["Seat", "Pick"],
    ])}
    <p class="rounded-xl bg-surface p-5 text-[15px]"><span class="rounded bg-amber px-1.5 text-amber-ink font-semibold">Gate changed</span> Your flight to Porto now boards from B14, a four minute walk from security.</p>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
