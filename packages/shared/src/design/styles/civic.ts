import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(1 0 0);
  --color-surface: oklch(0.955 0.004 250);
  --color-ink: oklch(0.2 0.006 250);
  --color-muted: oklch(0.43 0.01 250);
  --color-line: oklch(0.72 0.008 250);
  --color-brand: oklch(0.47 0.12 150);
  --color-brand-ink: oklch(1 0 0);
  --color-brand-deep: oklch(0.3 0.08 150);
  --color-link: oklch(0.45 0.15 255);
  --color-band: oklch(0.13 0 0);
  --color-band-ink: oklch(1 0 0);
  --color-focus: oklch(0.89 0.18 98);
  --color-focus-ink: oklch(0.13 0 0);
  --color-error: oklch(0.5 0.19 27);
  --font-display: "Public Sans", Arial, sans-serif;
  --font-body: "Public Sans", Arial, sans-serif;
  --radius-*: initial;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.19 0.006 250);
  --color-surface: oklch(0.24 0.008 250);
  --color-ink: oklch(0.96 0.004 250);
  --color-muted: oklch(0.79 0.01 250);
  --color-line: oklch(0.55 0.01 250);
  --color-brand: oklch(0.78 0.15 150);
  --color-brand-ink: oklch(0.15 0.01 150);
  --color-brand-deep: oklch(0.5 0.12 150);
  --color-link: oklch(0.8 0.1 250);
  --color-band: oklch(0.1 0 0);
  --color-band-ink: oklch(1 0 0);
  --color-focus: oklch(0.89 0.18 98);
  --color-focus-ink: oklch(0.13 0 0);
  --color-error: oklch(0.74 0.16 27);
}
`;

const guidance = `Do
- One column, max-w-[640px], left-aligned inside a 1020 px page container; the page reads top to bottom with nothing beside it.
- Body 19 px (text-[19px] leading-[1.5]), one family (Public Sans 400 and 700 only); headings 700: h1 32 px on the phone and 48 px from md, h2 24 px, labels 19 px bold, hints 19 px in text-muted.
- One question per page, the question as the label or legend; a hint under it that says where to find the answer.
- The signature: focus is a 3 px yellow outline (outline-focus) with an inset 2 px ink line ([box-shadow:inset_0_0_0_2px_var(--color-ink)]); a focused link turns bg-focus text-focus-ink with a 4 px ink underline. Show it on one control in any screen.
- Errors: an error summary first (border-4 border-error, "There is a problem", a link per error), then a 5 px error bar left of the field's group and the message in bold text-error above the input.
- Inset text is a 10 px left border (border-l-[10px] border-line) with plain text, no background.
- The primary action is one solid bg-brand button with a 2 px bg-brand-deep bottom edge, sentence case, words of the action ("Continue", "Pay €62").
- Inputs are square with a 2 px ink border, at least 44 px tall, widths that hint at the answer length (a 10-character field for a 10-character answer).
- Working pages: this style is already a working style: keep its one column, its question pages and its error summary; tables have a bold head row and 19 px rows.
Never
- Rounded corners, shadows for depth, gradients, pictures, icons or illustrations: text and rules carry everything.
- A second column, a sidebar, cards, or tinted panels behind questions.
- Placeholder text instead of a hint, or a hint in a tooltip.
- Grey text below AA on paper or a colour as the only signal: errors say so in words.
- Jargon or caps: write "Enter your registration number", never "Vehicle Registration Mark (VRM) required".
- A thin or blue browser focus ring, or hiding focus at all.
- Any colour that is not in the theme; the yellow is for focus only.`;

const sample = `<!doctype html>
<title>Your vehicle – Apply for a resident parking permit – City of Lindwick</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper text-ink font-body text-[19px] leading-[1.5] antialiased">
  <header data-name="Service header" class="bg-band text-band-ink">
    <div class="mx-auto flex max-w-[1020px] flex-wrap items-baseline justify-between gap-x-8 gap-y-1 px-4 py-3 md:px-8">
      <a class="text-[24px] leading-none font-bold tracking-[-0.01em]">City of Lindwick</a>
      <a class="text-[16px] underline underline-offset-4">Sign out</a>
    </div>
    <div class="border-t-[6px] border-brand"></div>
  </header>
  <div class="border-b border-line">
    <div class="mx-auto max-w-[1020px] px-4 py-3 md:px-8">
      <a class="text-[19px] font-bold">Apply for a resident parking permit</a>
    </div>
  </div>

  <main class="mx-auto max-w-[1020px] px-4 pb-16 md:px-8 md:pb-24">
    <div class="max-w-[640px]">
      <a data-name="Back link" class="mt-4 inline-flex items-center gap-2 text-[16px] underline underline-offset-4 md:mt-6"><svg viewBox="0 0 8 13" class="h-3 w-2 fill-ink" aria-hidden="true"><path d="M7 0 L8.4 1.4 3.2 6.5 8.4 11.6 7 13 0.4 6.5Z" /></svg>Back</a>

      <nav data-name="Steps" aria-label="Steps" class="mt-8 md:mt-10">
        <p class="text-[16px] text-muted">Step 2 of 4</p>
        <ol class="mt-2 grid grid-cols-4 gap-1.5 text-[16px] leading-snug">
          <li class="border-t-[5px] border-ink pt-2"><a class="hidden text-link underline underline-offset-4 sm:block">Your address</a><span class="hidden text-muted sm:block">Done</span></li>
          <li class="border-t-[5px] border-brand pt-2 font-bold" aria-current="step"><span class="hidden sm:block">Your vehicle</span></li>
          <li class="border-t-[5px] border-line pt-2 text-muted"><span class="hidden sm:block">Proof of address</span></li>
          <li class="border-t-[5px] border-line pt-2 text-muted"><span class="hidden sm:block">Pay and confirm</span></li>
        </ol>
      </nav>

      <div data-name="Error summary" role="alert" class="mt-10 border-4 border-error p-4 md:p-6">
        <h2 class="text-[24px] leading-tight font-bold">There is a problem</h2>
        <ul class="mt-4">
          <li><a class="font-bold text-error underline underline-offset-4">Enter the registration number as it is on the number plate, like <span class="whitespace-nowrap">LW 4821 K</span></a></li>
        </ul>
      </div>

      <form data-name="Question" class="mt-10">
        <h1 class="text-[32px] leading-[1.1] font-bold tracking-[-0.015em] md:text-[48px]">Your vehicle</h1>
        <p class="mt-4 md:mt-6">The permit is for one vehicle. You can change it later in your account if you sell it or buy a new one.</p>

        <div data-name="Registration number" class="mt-10 border-l-[5px] border-error pl-4">
          <label for="reg" class="block font-bold">Registration number</label>
          <p class="mt-1 text-muted">It is on the number plate and on page 1 of the vehicle registration certificate.</p>
          <p class="mt-2 font-bold text-error"><span class="sr-only">Error:</span>Enter the registration number as it is on the number plate, like <span class="whitespace-nowrap">LW 4821 K</span></p>
          <input id="reg" value="LW4821" autocomplete="off" spellcheck="false" class="mt-2 h-12 w-full max-w-[12ch] border-2 border-ink bg-paper px-2 text-[19px] font-bold tracking-[0.08em] uppercase outline-4 outline-offset-0 outline-focus [box-shadow:inset_0_0_0_2px_var(--color-ink)]" />
        </div>

        <fieldset data-name="Vehicle type" class="mt-10">
          <legend class="font-bold">What type of vehicle is it?</legend>
          <p class="mt-1 text-muted">Choose the one on the registration certificate. Hybrids count as cars.</p>
          <div class="mt-4 space-y-3">
            <label class="flex items-start gap-3">
              <span class="grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink"><span class="size-5 rounded-full bg-ink"></span></span>
              <span class="pt-1.5">Car or small van<span class="block text-muted">Up to 3,500 kg</span></span>
            </label>
            <label class="flex items-start gap-3">
              <span class="size-10 shrink-0 rounded-full border-2 border-ink"></span>
              <span class="pt-1.5">Fully electric car or van</span>
            </label>
            <label class="flex items-start gap-3">
              <span class="size-10 shrink-0 rounded-full border-2 border-ink"></span>
              <span class="pt-1.5">Motorcycle or moped</span>
            </label>
          </div>
        </fieldset>

        <div data-name="Price" class="mt-10 border-l-[10px] border-line py-1 pl-4 md:pl-6">
          <p>A permit costs <b>€62 a year</b>. For a fully electric vehicle it costs <b>€31 a year</b>.</p>
          <p class="mt-3">You pay on step 4. The permit starts on the day we approve it, usually within 3 working days.</p>
        </div>

        <div data-name="Actions" class="mt-10 flex flex-wrap items-center gap-x-8 gap-y-5">
          <button class="w-full bg-brand px-5 pt-2.5 pb-2 text-[19px] leading-snug font-bold text-brand-ink shadow-[0_2px_0_var(--color-brand-deep)] sm:w-auto">Continue</button>
          <a class="underline underline-offset-4 text-link">Save and finish later</a>
        </div>
      </form>

      <section data-name="Help" class="mt-16 border-t-2 border-ink pt-6 md:mt-20">
        <h2 class="text-[24px] leading-tight font-bold">Get help with this form</h2>
        <p class="mt-4">Call the parking office on <b class="whitespace-nowrap">0412 680 3300</b>.</p>
        <dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 tabular-nums">
          <dt class="font-bold">Monday to Friday</dt><dd class="font-bold">8am to 6pm, open now</dd>
          <dt>Saturday</dt><dd>9am to 1pm</dd>
          <dt>Sunday</dt><dd>Closed</dd>
        </dl>
        <p class="mt-3 text-muted">Calls cost the same as a local call. Lines are quietest after 2pm.</p>
        <p class="mt-4"><a class="text-link underline underline-offset-4">Write to us instead</a></p>
      </section>
    </div>
  </main>

  <footer data-name="Footer" class="border-t border-line bg-surface">
    <div class="mx-auto flex max-w-[1020px] flex-col gap-4 px-4 py-8 text-[16px] md:flex-row md:items-start md:justify-between md:px-8">
      <ul class="flex flex-wrap gap-x-6 gap-y-2">
        <li><a class="underline underline-offset-4">Accessibility</a></li>
        <li><a class="underline underline-offset-4">Privacy</a></li>
        <li><a class="underline underline-offset-4">Cookies</a></li>
        <li><a class="underline underline-offset-4">Contact the city</a></li>
      </ul>
      <p class="text-muted">City of Lindwick, Town Hall, Markt 1</p>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
