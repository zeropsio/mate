import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;700&family=Space+Mono&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.13 0.02 270);
  --color-surface: oklch(0.18 0.03 270);
  --color-ink: oklch(0.96 0.01 260);
  --color-muted: oklch(0.68 0.03 260);
  --color-line: oklch(0.3 0.04 270);
  --color-brand: oklch(0.78 0.13 210);
  --color-brand-ink: oklch(0.13 0.02 270);
  --color-flare: oklch(0.8 0.16 60);
  --font-display: "Space Grotesk", system-ui, sans-serif;
  --font-body: "Space Grotesk", system-ui, sans-serif;
  --font-mono: "Space Mono", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.97 0.006 260);
  --color-surface: oklch(0.93 0.01 260);
  --color-ink: oklch(0.2 0.03 270);
  --color-muted: oklch(0.45 0.03 270);
  --color-line: oklch(0.84 0.02 260);
  --color-brand: oklch(0.52 0.14 230);
  --color-brand-ink: oklch(0.97 0.006 260);
  --color-flare: oklch(0.55 0.15 55);
}
`;

const guidance = `Do
- Night-first launch page: near-black violet, the planet drawn with one radial gradient and a thin ring, orbits as 1 px ellipses.
- Precise thin type: headlines light (300) and large, numbers in the mono with units (km, m/s, T−).
- A single cyan for the action and live data; a warm flare only for the countdown.
- Specs in a hairline table; status lines start with a small dot.
- Stars as a few 1 to 2 px dots, never a busy field.
- Working pages: fields are 1 px line boxes with a light label; tables are mono figures with units, right-aligned; a page heading stays under 64 px.
Never
- Glow on text, neon gradients across sections, glassy cards or heavy bold type.`;

const sample = `<!doctype html>
<title>Halyard — rideshare to sun-synchronous orbit</title>
<meta name="viewport" content="width=1440" />
<body class="overflow-hidden bg-paper font-body text-ink antialiased">
  <header data-name="Header" class="flex items-center justify-between px-6 py-6 lg:px-16"><p class="text-[18px] font-medium tracking-[0.3em]">HALYARD</p><nav class="flex gap-8 text-[14px] text-muted"><a>Missions</a><a>Payloads</a><a class="text-ink">Book a slot</a></nav></header>

  <section data-name="Hero" class="relative grid min-h-[680px] items-center px-6 lg:grid-cols-2 lg:px-16">
    <div class="relative z-10">
      <p class="font-mono text-[13px] text-flare">T−12 d 04 h 31 m · Mission 14</p>
      <h1 class="mt-5 text-[56px] leading-[1.02] font-light tracking-[-0.02em] lg:text-[92px]">Your satellite, in orbit by spring</h1>
      <p class="mt-6 max-w-[38ch] text-[18px] text-muted">Shared launches to 550 km sun-synchronous orbit, every six weeks, from €4,900 per kilogram.</p>
      <div class="mt-8 flex gap-4"><a class="rounded-full bg-brand px-7 py-3.5 text-[15px] font-medium text-brand-ink">Reserve a slot</a><a class="rounded-full border border-line px-7 py-3.5 text-[15px]">Payload guide</a></div>
    </div>
    <div class="relative h-[560px]" aria-label="A planet with a thin ring and two orbits, one satellite on the outer">
      <div class="absolute top-1/2 left-1/2 size-[340px] -translate-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,oklch(0.55_0.12_230),oklch(0.25_0.08_260)_60%,oklch(0.15_0.03_270))]"></div>
      <div class="absolute top-1/2 left-1/2 h-[180px] w-[560px] -translate-1/2 -rotate-12 rounded-[50%] border border-brand/60"></div>
      <div class="absolute top-1/2 left-1/2 h-[300px] w-[640px] -translate-1/2 rotate-6 rounded-[50%] border border-line"></div>
      <i class="absolute top-[22%] right-[6%] size-2.5 rounded-full bg-brand"></i>
      <i class="absolute top-[12%] left-[20%] size-0.5 bg-ink"></i><i class="absolute top-[70%] left-[8%] size-px bg-ink"></i><i class="absolute top-[85%] right-[30%] size-0.5 bg-ink"></i>
    </div>
  </section>

  <section data-name="Specs" class="mx-6 mb-20 grid border-t border-line lg:mx-16 lg:grid-cols-4">
    ${[
      ["Orbit", "550 km SSO"],
      ["Payload mass", "1–180 kg"],
      ["Next launch", "14 March 2028"],
      ["Slots left", "6 of 24"],
    ]
      .map(
        ([k, v]) =>
          `<div class="border-b border-line py-6 lg:border-r lg:border-b-0 lg:px-6 lg:first:pl-0 lg:last:border-r-0"><p class="text-[13px] text-muted">${k}</p><p class="mt-1 font-mono text-[24px]">${v}</p></div>`,
      )
      .join("")}
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
