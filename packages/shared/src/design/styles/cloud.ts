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
  --color-shadow: oklch(0.4 0.1 280 / 0.3);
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
  --color-shadow: oklch(0 0 0 / 0.5);
  --color-brand-ink: oklch(0.16 0.025 280);
}
`;

const guidance = `Do
- A product launch, soft and clear: the ground is a mesh of three pastel glows (radial gradients of peach, lilac, mint) behind the hero only.
- Panels float on it: surface (70 % white), background blur 16 px, a 1 px line, corners 24 px (rounded-panel), a long soft shadow in the shadow colour.
- Headline 56 to 80 px, semibold, tight (-0.03em); one violet for the primary action, links and the product's own highlights.
- Show the product as an app window drawn with panels, rows and the thing it makes (here a transcript and the notes taken from it), never a photo.
- Below the hero, plain paper: steps, a bento of feature panels, pricing in two cards, questions.
- Social proof as a single quiet row of names and one quote with initials, not logos.
- Working pages: forms are rounded-xl fields on paper with a 1 px line and the label above; tables have no outer border, a muted head row and rows split by line; a page heading stays at 48 px or less.
Never
- More than one glow area per page, dark sections in the light theme, or heavy borders.`;

const speaker = (who: string, tone: string, text: string, marked = "") =>
  `<li class="grid grid-cols-[5.5rem_1fr] gap-3"><span class="flex items-center gap-2 text-[13px] font-medium"><i class="size-2 rounded-full ${tone}"></i>${who}</span><p class="text-[14px] leading-relaxed text-muted">${text}${marked ? ` <mark class="rounded bg-brand/15 px-1 text-ink">${marked}</mark>` : ""}</p></li>`;

const feature = (title: string, text: string, picture: string, span = "") =>
  `<article class="flex flex-col justify-between gap-6 rounded-panel border border-line bg-surface p-6 ${span}"><div class="grow">${picture}</div><div><h3 class="text-[18px] font-semibold tracking-[-0.01em]">${title}</h3><p class="mt-1 text-[15px] leading-relaxed text-muted">${text}</p></div></article>`;

const sample = `<!doctype html>
<title>Notewell — meeting notes that write themselves</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <div data-name="Glow" class="bg-[radial-gradient(at_15%_20%,var(--color-peach)_0%,transparent_45%),radial-gradient(at_85%_15%,var(--color-lilac)_0%,transparent_45%),radial-gradient(at_60%_72%,var(--color-mint)_0%,transparent_38%)]">
    <header data-name="Header" class="flex items-center justify-between px-6 py-6 lg:px-16"><p class="flex items-center gap-2 text-[18px] font-semibold"><i class="size-6 rounded-lg bg-brand"></i>Notewell</p><nav class="hidden gap-8 text-[15px] text-muted md:flex"><a>Product</a><a>Pricing</a><a>Security</a><a>Changelog</a></nav><a class="rounded-full bg-ink px-5 py-2.5 text-[14px] font-medium text-paper">Sign in</a></header>
    <section data-name="Hero" class="px-6 pt-14 pb-24 text-center lg:px-16 lg:pt-20">
      <p class="mx-auto w-fit rounded-full border border-line bg-surface px-4 py-1.5 text-[13px] text-muted backdrop-blur-[16px]">New · works with every calendar</p>
      <h1 class="mx-auto mt-6 max-w-[16ch] text-[52px] leading-[1.02] font-semibold tracking-[-0.03em] lg:text-[80px]">Meeting notes that write themselves</h1>
      <p class="mx-auto mt-6 max-w-[44ch] text-[18px] text-muted">Notewell listens, writes the decisions and who does what, and sends them before you are back at your desk.</p>
      <div class="mt-8 flex justify-center gap-3"><a class="rounded-full bg-brand px-7 py-3.5 text-[15px] font-medium text-brand-ink">Try it free</a><a class="rounded-full border border-line bg-surface px-7 py-3.5 text-[15px] backdrop-blur-[16px]">See a sample</a></div>
      <div data-name="App" class="mx-auto mt-16 grid max-w-6xl gap-4 rounded-panel border border-line bg-surface p-4 text-left shadow-[0_30px_80px_-30px_var(--color-shadow)] backdrop-blur-[16px] lg:grid-cols-[13rem_1.3fr_1fr]">
        <aside class="grid content-start gap-1 text-[14px]"><p class="px-3 pt-1 pb-2 text-[12px] font-medium text-muted">This week</p><p class="rounded-xl bg-paper px-3 py-2 font-medium">Weekly product sync</p><p class="px-3 py-2">Design review</p><p class="px-3 py-2">1:1 with Sam</p><p class="px-3 py-2">Hiring loop, backend</p></aside>
        <div class="rounded-2xl bg-paper p-5">
          <div class="flex items-center justify-between"><p class="text-[13px] text-muted">Thu 14 Oct · 32 min · 6 people</p><p class="flex items-center gap-1.5 text-[12px] font-medium"><i class="size-2 rounded-full bg-brand"></i>Transcript</p></div>
          <svg viewBox="0 0 400 40" class="mt-3 h-10 w-full" aria-hidden="true"><g class="fill-brand/40">${Array.from(
            { length: 80 },
            (_, i) => {
              const h = 6 + Math.round(Math.abs(Math.sin(i * 1.7) * 14 + Math.cos(i * 0.6) * 10));
              return `<rect x="${i * 5}" y="${20 - h / 2}" width="3" height="${h}" rx="1.5"/>`;
            },
          ).join(
            "",
          )}</g><rect x="0" y="0" width="2" height="40" class="fill-brand" transform="translate(212 0)"/></svg>
          <ul class="mt-4 grid gap-3">
            ${speaker("Ana", "bg-peach", "So the sync is ready, the only open thing was time zones.")}
            ${speaker("Joe", "bg-mint", "I can take reminders.", "Joe fixes time zones by Wednesday.")}
            ${speaker("Priya", "bg-lilac", "Then", "we ship calendar sync on the 28th")}
            ${speaker("Sam", "bg-brand", "And the PDF export waits until someone asks twice.")}
          </ul>
        </div>
        <div class="rounded-2xl bg-paper p-5"><h2 class="text-[20px] font-semibold">Decisions</h2><ul class="mt-3 grid gap-2 text-[15px]"><li>✓ Ship the calendar sync on the 28th</li><li>✓ Drop the PDF export for now</li></ul><h2 class="mt-5 text-[20px] font-semibold">Who does what</h2><ul class="mt-3 grid gap-2 text-[15px]"><li class="flex justify-between gap-3"><span>Write the launch post</span><span class="text-muted">Ana · Mon</span></li><li class="flex justify-between gap-3"><span>Fix time zones</span><span class="text-muted">Joe · Wed</span></li></ul><p class="mt-5 rounded-xl bg-brand/10 px-3 py-2 text-[13px]">Sent to 6 people at 10:34</p></div>
      </div>
    </section>
  </div>

  <section data-name="Trusted by" class="px-6 py-10 text-center text-[14px] text-muted lg:px-16">Used every week by teams at Fernhill, Corvid Labs, Paloma Health and 3,000 others</section>

  <section data-name="Steps" class="mx-auto grid max-w-6xl gap-10 px-6 py-16 md:grid-cols-3 lg:px-0">
    ${[
      [
        "1",
        "Invite it once",
        "Add notes@notewell.app to your calendar. It joins every meeting you let it.",
      ],
      ["2", "Talk as usual", "Nobody types. It knows who spoke and when a thing was decided."],
      [
        "3",
        "Read it in a minute",
        "Decisions, owners and dates, in your inbox before the next meeting.",
      ],
    ]
      .map(
        ([n, title, text]) =>
          `<div><p class="grid size-9 place-items-center rounded-full bg-brand/15 text-[15px] font-semibold">${n}</p><h3 class="mt-4 text-[20px] font-semibold tracking-[-0.01em]">${title}</h3><p class="mt-2 text-[16px] leading-relaxed text-muted">${text}</p></div>`,
      )
      .join("")}
  </section>

  <section data-name="Features" class="mx-auto grid max-w-6xl gap-4 px-6 pb-20 md:grid-cols-3 lg:px-0">
    ${feature("Owners, not action items", "Every task has a person and a day, taken from what was said.", `<div class="grid gap-2 text-[14px]"><p class="flex justify-between rounded-xl bg-paper px-3 py-2"><span>Launch post</span><span class="font-medium">Ana · Mon</span></p><p class="flex justify-between rounded-xl bg-paper px-3 py-2"><span>Time zones</span><span class="font-medium">Joe · Wed</span></p></div>`, "md:col-span-2")}
    ${feature("Private by default", "Recordings stay 30 days, notes as long as you keep them.", `<p class="text-[44px] font-semibold tracking-[-0.03em]">30 days</p>`)}
    ${feature("In 31 languages", "Switch mid-sentence; the notes come out in yours.", `<p class="text-[28px] leading-tight font-semibold">Hola · Hej · こんにちは</p>`)}
    ${feature("Asks before it joins", "One click in the invite, never a surprise in the room.", `<p class="w-fit rounded-full border border-line bg-paper px-4 py-2 text-[14px]">Notewell wants to join · <b class="text-brand">Allow</b></p>`, "md:col-span-2")}
  </section>

  <section data-name="Pricing" class="mx-auto grid max-w-4xl gap-6 px-6 pb-20 md:grid-cols-2 lg:px-0">
    <article class="rounded-panel border border-line p-8"><h3 class="text-[18px] font-semibold">Free</h3><p class="mt-2 text-[44px] font-semibold tracking-[-0.03em]">€0</p><p class="text-[15px] text-muted">Ten meetings a month, for one person</p><a class="mt-6 block rounded-full border border-line py-3 text-center text-[15px]">Start free</a></article>
    <article class="rounded-panel border border-brand bg-brand/5 p-8"><h3 class="text-[18px] font-semibold">Team</h3><p class="mt-2 text-[44px] font-semibold tracking-[-0.03em]">€9<span class="text-[16px] font-normal tracking-normal text-muted"> a person, a month</span></p><p class="text-[15px] text-muted">Every meeting, shared notes, admin</p><a class="mt-6 block rounded-full bg-brand py-3 text-center text-[15px] font-medium text-brand-ink">Try it for 14 days</a></article>
  </section>

  <section data-name="Quote" class="mx-auto max-w-3xl px-6 pb-24 text-center">
    <p class="text-[28px] leading-snug font-medium tracking-[-0.02em]">“We stopped writing notes in March. Nobody has asked who was meant to do what since.”</p>
    <p class="mt-6 flex items-center justify-center gap-3 text-[15px]"><span class="grid size-10 place-items-center rounded-full bg-lilac font-semibold">MR</span>Marta Ruiz, head of product at Paloma Health</p>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
