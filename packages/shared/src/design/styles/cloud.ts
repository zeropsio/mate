import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.985 0.004 280);
  --color-surface: oklch(1 0 0 / 0.7);
  --color-ink: oklch(0.22 0.03 280);
  --color-muted: oklch(0.5 0.03 280);
  --color-line: oklch(0.9 0.015 280);
  --color-brand: oklch(0.56 0.2 280);
  --color-brand-ink: oklch(0.99 0 0);
  --color-peach: oklch(0.88 0.08 50);
  --color-lilac: oklch(0.84 0.09 300);
  --color-mint: oklch(0.9 0.07 170);
  --radius-panel: 24px;
  --font-display: "Inter", system-ui, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.16 0.025 280);
  --color-surface: oklch(0.22 0.03 280 / 0.7);
  --color-ink: oklch(0.96 0.01 280);
  --color-muted: oklch(0.72 0.02 280);
  --color-line: oklch(0.32 0.03 280);
  --color-brand: oklch(0.7 0.17 280);
  --color-peach: oklch(0.45 0.08 40);
  --color-lilac: oklch(0.42 0.1 300);
  --color-mint: oklch(0.42 0.07 170);
}
`;

const guidance = `Do
- A product launch, soft and clear: the ground is a mesh of three pastel glows (radial gradients of peach, lilac, mint) behind the hero only.
- Panels float on it: white at 70 %, background blur 16 px, a 1 px line, corners 24 px, a long soft shadow.
- Headline 64 to 80 px, semibold, tight (-0.03em); one violet for the primary action and links.
- Show the product as an app window drawn with panels and rows, never a photo.
- Social proof as a single quiet row of names, not logos.
Never
- More than one glow area per page, dark sections in the light theme, or heavy borders.`;

const sample = `<!doctype html>
<title>Notewell — meeting notes that write themselves</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <div class="bg-[radial-gradient(at_15%_20%,var(--color-peach)_0%,transparent_45%),radial-gradient(at_85%_15%,var(--color-lilac)_0%,transparent_45%),radial-gradient(at_60%_80%,var(--color-mint)_0%,transparent_50%)]">
    <header data-name="Header" class="flex items-center justify-between px-6 py-6 lg:px-16"><p class="flex items-center gap-2 text-[18px] font-semibold"><i class="size-6 rounded-lg bg-brand"></i>Notewell</p><nav class="hidden gap-8 text-[15px] text-muted md:flex"><a>Product</a><a>Pricing</a><a>Changelog</a></nav><a class="rounded-full bg-ink px-5 py-2.5 text-[14px] font-medium text-paper">Sign in</a></header>
    <section data-name="Hero" class="px-6 pt-16 pb-24 text-center lg:px-16 lg:pt-24">
      <p class="mx-auto w-fit rounded-full border border-line bg-surface px-4 py-1.5 text-[13px] text-muted backdrop-blur-[16px]">New · works with every calendar</p>
      <h1 class="mx-auto mt-6 max-w-[16ch] text-[52px] leading-[1.02] font-semibold tracking-[-0.03em] lg:text-[80px]">Meeting notes that write themselves</h1>
      <p class="mx-auto mt-6 max-w-[44ch] text-[18px] text-muted">Notewell listens, writes the decisions and who does what, and sends them before you are back at your desk.</p>
      <div class="mt-8 flex justify-center gap-3"><a class="rounded-full bg-brand px-7 py-3.5 text-[15px] font-medium text-brand-ink">Try it free</a><a class="rounded-full border border-line bg-surface px-7 py-3.5 text-[15px] backdrop-blur-[16px]">See a sample</a></div>
      <div class="mx-auto mt-16 grid max-w-5xl gap-4 rounded-panel border border-line bg-surface p-4 text-left shadow-[0_30px_80px_-30px_oklch(0.4_0.1_280/0.35)] backdrop-blur-[16px] lg:grid-cols-[14rem_1fr]">
        <aside class="grid gap-1 text-[14px]"><p class="rounded-xl bg-paper px-3 py-2 font-medium">Weekly product sync</p><p class="px-3 py-2 text-muted">Design review</p><p class="px-3 py-2 text-muted">1:1 with Sam</p></aside>
        <div class="rounded-2xl bg-paper p-6"><p class="text-[13px] text-muted">Thu 14 Oct · 32 min · 6 people</p><h2 class="mt-1 text-[22px] font-semibold">Decisions</h2><ul class="mt-3 grid gap-2 text-[15px]"><li>✓ Ship the calendar sync on the 28th</li><li>✓ Drop the PDF export for now</li></ul><h2 class="mt-5 text-[22px] font-semibold">Who does what</h2><ul class="mt-3 grid gap-2 text-[15px]"><li class="flex justify-between"><span>Write the launch post</span><span class="text-muted">Ana · Mon</span></li><li class="flex justify-between"><span>Fix time zones in reminders</span><span class="text-muted">Joe · Wed</span></li></ul></div>
      </div>
    </section>
  </div>
  <section data-name="Trusted by" class="px-6 py-12 text-center text-[14px] text-muted lg:px-16">Used every week by teams at Fernhill, Corvid Labs, Paloma Health and 3,000 others</section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
