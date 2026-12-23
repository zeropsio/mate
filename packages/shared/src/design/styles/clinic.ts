import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.985 0.006 95);
  --color-surface: oklch(0.95 0.024 150);
  --color-sage: oklch(0.84 0.05 152);
  --color-ink: oklch(0.21 0.02 160);
  --color-muted: oklch(0.41 0.02 160);
  --color-line: oklch(0.8 0.022 150);
  --color-brand: oklch(0.47 0.12 252);
  --color-brand-ink: oklch(0.99 0.004 95);
  --color-brand-soft: oklch(0.94 0.03 252);
  --font-display: "Atkinson Hyperlegible", Verdana, sans-serif;
  --font-body: "Atkinson Hyperlegible", Verdana, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.014 165);
  --color-surface: oklch(0.255 0.022 158);
  --color-sage: oklch(0.42 0.045 155);
  --color-ink: oklch(0.96 0.008 95);
  --color-muted: oklch(0.8 0.02 150);
  --color-line: oklch(0.42 0.02 158);
  --color-brand: oklch(0.8 0.095 250);
  --color-brand-ink: oklch(0.18 0.03 252);
  --color-brand-soft: oklch(0.3 0.045 252);
}
`;

const guidance = `Do
- Atkinson Hyperlegible only: body 19 px (never under 18), small text 16 px, headings 700 at 28 to 48 px, leading 1.5 for running text.
- Show every state three ways: a shape, a word and only then a colour. Done is a filled ink circle with a tick and the time; Today is a ring of thick segments, one per exercise, the ones left drawn thin and dashed, or a 2 px brand border with the words "Up next"; Later is a dashed circle with the date it starts; Rest is a thin circle with a dash.
- Draw progress as SVG rings (stroke-linecap round, rotated -90°, track in stroke-line), the count written inside in words a person would say: "3 of 4".
- Touch targets at least 56 px tall (min-h-14), with 12 px or more between them. One blue (bg-brand text-brand-ink) for the main action on a screen; others are outlined (border-2 border-brand text-brand) or text links underlined.
- Panels are bg-surface (soft sage) or paper with a 2 px line, rounded-3xl, no shadows. Exercise figures sit on bg-sage tiles, drawn in thick round strokes (stroke-ink, 5 to 6 units) with the movement as a brand arrow.
- Reassure in plain words: say what is normal ("a bit of ache is fine"), what to do if it is not, and who to call.
- Charts label their values in HTML text at 16 px or more, so they stay readable at 320 px.
- Working pages: fields are 56 px tall with a 2 px line and the label above at 19 px; tables say each state in words with its shape; headings stay under 48 px.
Never
- Colour alone for a state, or red and green for good and bad.
- Text under 16 px, light weights, all caps, or grey text that fails AA on its ground.
- Medical jargon without the plain meaning beside it.
- Dense tables, tiny icon buttons, or more than one blue button in view.
- Cheerful exclamation marks, streak badges or confetti: progress is shown, not celebrated.`;

const sample = `<!doctype html>
<title>Northfield Physio · Today</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper text-ink font-body text-[19px] leading-normal antialiased">
  <header data-name="Header" class="border-b-2 border-line">
    <div class="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-5 py-4 lg:px-10">
      <a class="flex items-center gap-3">
        <svg viewBox="0 0 40 40" class="size-10 shrink-0" aria-hidden="true"><circle cx="20" cy="20" r="19" class="fill-sage" /><path d="M13 29 C13 20 16 14 20 11 C24 14 27 20 27 29" class="fill-none stroke-ink" stroke-width="3" stroke-linecap="round" /><circle cx="20" cy="22" r="3.2" class="fill-ink" /></svg>
        <span class="text-[18px] font-bold leading-tight whitespace-nowrap sm:text-[20px]">Northfield Physio</span>
      </a>
      <nav class="hidden items-center gap-2 text-[18px] lg:flex">
        <a class="flex min-h-12 items-center rounded-xl bg-surface px-4 font-bold">Today</a><a class="flex min-h-12 items-center px-4">Exercises</a><a class="flex min-h-12 items-center px-4">Appointments</a><a class="flex min-h-12 items-center gap-2 px-4">Messages <span class="rounded-full bg-ink px-2 text-[16px] font-bold text-paper">1</span></a>
      </nav>
      <a class="flex min-h-12 items-center gap-3 text-[18px]"><span class="hidden sm:inline">Ines Haddad</span><span class="grid size-11 place-items-center rounded-full border-2 border-ink font-bold">IH</span></a>
    </div>
  </header>

  <main class="mx-auto max-w-[1240px] px-5 pt-8 pb-20 lg:px-10 lg:pt-12">
    <div class="grid gap-6 lg:grid-cols-12 lg:gap-8">
      <section data-name="Today" class="flex flex-col rounded-3xl bg-surface p-6 lg:col-span-8 lg:p-10">
        <div class="flex flex-col gap-8 sm:flex-row sm:items-center lg:mb-10 lg:gap-12">
          <div class="relative mx-auto size-48 shrink-0 sm:mx-0 lg:size-56">
            <svg viewBox="0 0 120 120" class="size-full" role="img" aria-label="3 of 4 exercises done today">
              <path d="M63.49 10.12 A50 50 0 0 1 109.88 56.51 M109.88 63.49 A50 50 0 0 1 63.49 109.88 M56.51 109.88 A50 50 0 0 1 10.12 63.49" class="fill-none stroke-ink" stroke-width="13" />
              <path d="M10.12 56.51 A50 50 0 0 1 56.51 10.12" class="fill-none stroke-muted" stroke-width="3" stroke-dasharray="5 4" />
            </svg>
            <div class="absolute inset-0 grid place-content-center text-center">
              <span class="text-[48px] leading-none font-bold lg:text-[56px]">3 <span class="text-[24px] lg:text-[28px]">of</span> 4</span>
              <span class="mt-1 text-[18px] text-muted">done today</span>
            </div>
          </div>
          <div>
            <p class="text-[18px] text-muted">Wednesday 23 December</p>
            <h1 class="mt-1 text-[2.25rem] leading-[1.15] font-bold lg:text-[3rem]">Good morning, Ines.</h1>
            <p class="mt-3 max-w-[30rem] text-[19px] leading-relaxed lg:text-[21px]">Three done before nine. One left: the wall sit, about four minutes.</p>
            <div class="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
              <button class="min-h-14 rounded-2xl bg-brand px-7 text-[19px] font-bold text-brand-ink">Start the wall sit</button>
              <a class="flex min-h-14 items-center text-[18px] underline decoration-2 underline-offset-4">I can't today</a>
            </div>
          </div>
        </div>

        <ol data-name="This week" aria-label="This week" class="mt-10 grid grid-cols-4 gap-x-1 gap-y-6 border-t-2 border-line pt-7 lg:mt-auto text-center sm:grid-cols-7 sm:gap-3">
          <li class="flex flex-col items-center gap-2"><span class="text-[16px] font-bold">Mon</span><svg viewBox="0 0 44 44" class="size-10 sm:size-12" aria-hidden="true"><circle cx="22" cy="22" r="20" class="fill-ink" /><path d="M13 22.5 L19.5 29 L31 16" class="fill-none stroke-paper" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" /></svg><span class="text-[16px] text-muted">Done</span></li>
          <li class="flex flex-col items-center gap-2"><span class="text-[16px] font-bold">Tue</span><svg viewBox="0 0 44 44" class="size-10 sm:size-12" aria-hidden="true"><circle cx="22" cy="22" r="20" class="fill-ink" /><path d="M13 22.5 L19.5 29 L31 16" class="fill-none stroke-paper" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" /></svg><span class="text-[16px] text-muted">Done</span></li>
          <li class="flex flex-col items-center gap-2"><span class="rounded-md bg-ink px-1.5 text-[16px] font-bold text-paper">Wed</span><svg viewBox="0 0 44 44" class="size-10 sm:size-12" aria-hidden="true"><path d="M23.88 4.10 A18 18 0 0 1 39.90 20.12 M39.90 23.88 A18 18 0 0 1 23.88 39.90 M20.12 39.90 A18 18 0 0 1 4.10 23.88" class="fill-none stroke-ink" stroke-width="5" /><path d="M4.10 20.12 A18 18 0 0 1 20.12 4.10" class="fill-none stroke-muted" stroke-width="2" stroke-dasharray="3 3" /></svg><span class="text-[16px] font-bold">Today</span></li>
          <li class="flex flex-col items-center gap-2"><span class="text-[16px] font-bold">Thu</span><svg viewBox="0 0 44 44" class="size-10 sm:size-12" aria-hidden="true"><circle cx="22" cy="22" r="19" class="fill-none stroke-muted" stroke-width="2" stroke-dasharray="4 4" /><rect x="15" y="15" width="14" height="14" rx="2" class="fill-brand" /></svg><span class="text-[16px] text-muted">Visit</span></li>
          <li class="flex flex-col items-center gap-2"><span class="text-[16px] font-bold">Fri</span><svg viewBox="0 0 44 44" class="size-10 sm:size-12" aria-hidden="true"><circle cx="22" cy="22" r="19" class="fill-none stroke-line" stroke-width="2" /><path d="M15 22 H29" class="stroke-muted" stroke-width="3" stroke-linecap="round" /></svg><span class="text-[16px] text-muted">Rest</span></li>
          <li class="flex flex-col items-center gap-2"><span class="text-[16px] font-bold">Sat</span><svg viewBox="0 0 44 44" class="size-10 sm:size-12" aria-hidden="true"><circle cx="22" cy="22" r="19" class="fill-none stroke-muted" stroke-width="2" stroke-dasharray="4 4" /></svg><span class="text-[16px] text-muted">Later</span></li>
          <li class="flex flex-col items-center gap-2"><span class="text-[16px] font-bold">Sun</span><svg viewBox="0 0 44 44" class="size-10 sm:size-12" aria-hidden="true"><circle cx="22" cy="22" r="19" class="fill-none stroke-muted" stroke-width="2" stroke-dasharray="4 4" /></svg><span class="text-[16px] text-muted">Later</span></li>
        </ol>
      </section>

      <aside data-name="Next appointment" class="flex flex-col rounded-3xl border-2 border-line p-6 lg:col-span-4 lg:p-8">
        <h2 class="text-[18px] font-bold text-muted">Your next appointment</h2>
        <p class="mt-4 text-[2.25rem] leading-[1.1] font-bold lg:text-[2.6rem]">Thursday<br />14:20</p>
        <p class="mt-2 text-[19px]">24 December, tomorrow</p>
        <dl class="mt-6 grid gap-4 border-t-2 border-line pt-6 text-[18px]">
          <div class="flex gap-4"><dt class="w-16 shrink-0 text-muted">With</dt><dd class="font-bold">Amara, your physio</dd></div>
          <div class="flex gap-4"><dt class="w-16 shrink-0 text-muted">Where</dt><dd><b>Room 3</b>, first floor. The lift is on your left as you come in.</dd></div>
          <div class="flex gap-4"><dt class="w-16 shrink-0 text-muted">Bring</dt><dd>Shorts or loose trousers, and your trainers.</dd></div>
        </dl>
        <div class="mt-auto grid gap-3 pt-8">
          <button class="min-h-14 rounded-2xl border-2 border-brand px-6 text-[19px] font-bold text-brand">Reschedule</button>
          <a class="flex min-h-12 items-center justify-center text-[18px] underline decoration-2 underline-offset-4">Add to my calendar</a>
        </div>
      </aside>
    </div>

    <div class="mt-16 grid gap-12 lg:mt-20 lg:grid-cols-12 lg:gap-8">
      <section data-name="Exercise plan" class="lg:col-span-8">
        <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 class="text-[2rem] leading-tight font-bold lg:text-[2.5rem]">Your exercises this week</h2>
          <p class="text-[18px] text-muted">Right knee · week 4 of 8</p>
        </div>
        <ol class="mt-7 grid gap-4">
          <li class="grid grid-cols-[6rem_1fr] items-start gap-4 rounded-3xl border-2 border-line p-4 sm:grid-cols-[11rem_1fr_auto] sm:items-center sm:gap-6 sm:p-5">
            <svg viewBox="0 0 160 100" class="h-auto w-full rounded-2xl bg-sage" role="img" aria-label="Lying on your back, sliding one heel towards you">
              <path d="M10 88 H150" class="stroke-ink/30" stroke-width="2" /><circle cx="24" cy="74" r="8" class="fill-ink" />
              <path d="M34 77 L80 79 L146 82 M80 79 L106 55 L126 84" class="fill-none stroke-ink" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M142 94 H116" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round" /><path d="M122 89 L115 94 L122 99" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <div><h3 class="text-[21px] leading-snug font-bold">Heel slides</h3><p class="mt-1 text-[18px]">2 sets of 10</p><p class="mt-1 hidden text-[18px] leading-relaxed text-muted sm:block">Lying down, slide your heel towards you, then back.</p></div>
            <p class="col-span-2 flex items-center gap-3 text-[18px] sm:col-span-1 sm:w-36"><svg viewBox="0 0 32 32" class="size-8 shrink-0" aria-hidden="true"><circle cx="16" cy="16" r="15" class="fill-ink" /><path d="M9.5 16.5 L14 21 L22.5 12" class="fill-none stroke-paper" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" /></svg><span><b>Done</b><span class="block text-[16px] text-muted">08:10</span></span></p>
          </li>
          <li class="grid grid-cols-[6rem_1fr] items-start gap-4 rounded-3xl border-2 border-line p-4 sm:grid-cols-[11rem_1fr_auto] sm:items-center sm:gap-6 sm:p-5">
            <svg viewBox="0 0 160 100" class="h-auto w-full rounded-2xl bg-sage" role="img" aria-label="Lying on your back, lifting one straight leg">
              <path d="M10 88 H150" class="stroke-ink/30" stroke-width="2" /><circle cx="24" cy="74" r="8" class="fill-ink" />
              <path d="M34 77 L80 79 L144 50 M80 79 L104 56 L122 84" class="fill-none stroke-ink" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M150 74 C156 66 156 58 151 50" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round" /><path d="M145 54 L151 48 L155 56" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <div><h3 class="text-[21px] leading-snug font-bold">Straight leg raise</h3><p class="mt-1 text-[18px]">3 sets of 8, hold 3 seconds</p><p class="mt-1 hidden text-[18px] leading-relaxed text-muted sm:block">Tighten your thigh first, then lift to the height of the other knee.</p></div>
            <p class="col-span-2 flex items-center gap-3 text-[18px] sm:col-span-1 sm:w-36"><svg viewBox="0 0 32 32" class="size-8 shrink-0" aria-hidden="true"><circle cx="16" cy="16" r="15" class="fill-ink" /><path d="M9.5 16.5 L14 21 L22.5 12" class="fill-none stroke-paper" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" /></svg><span><b>Done</b><span class="block text-[16px] text-muted">08:16</span></span></p>
          </li>
          <li class="grid grid-cols-[6rem_1fr] items-start gap-4 rounded-3xl border-2 border-line p-4 sm:grid-cols-[11rem_1fr_auto] sm:items-center sm:gap-6 sm:p-5">
            <svg viewBox="0 0 160 100" class="h-auto w-full rounded-2xl bg-sage" role="img" aria-label="Lying on your back with knees bent, lifting your hips">
              <path d="M10 88 H150" class="stroke-ink/30" stroke-width="2" /><circle cx="22" cy="76" r="8" class="fill-ink" />
              <path d="M33 80 L84 54 L114 44 L124 84 M33 82 L62 85" class="fill-none stroke-ink" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M84 40 V22" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round" /><path d="M78 28 L84 21 L90 28" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <div><h3 class="text-[21px] leading-snug font-bold">Bridge</h3><p class="mt-1 text-[18px]">3 sets of 10, hold 5 seconds</p><p class="mt-1 hidden text-[18px] leading-relaxed text-muted sm:block">Squeeze your bottom and lift until you are a straight line.</p></div>
            <p class="col-span-2 flex items-center gap-3 text-[18px] sm:col-span-1 sm:w-36"><svg viewBox="0 0 32 32" class="size-8 shrink-0" aria-hidden="true"><circle cx="16" cy="16" r="15" class="fill-ink" /><path d="M9.5 16.5 L14 21 L22.5 12" class="fill-none stroke-paper" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" /></svg><span><b>Done</b><span class="block text-[16px] text-muted">08:24</span></span></p>
          </li>
          <li class="relative grid grid-cols-[6rem_1fr] items-start gap-4 rounded-3xl border-2 border-brand bg-brand-soft p-4 sm:grid-cols-[11rem_1fr_auto] sm:items-center sm:gap-6 sm:p-5">
            <svg viewBox="0 0 160 100" class="h-auto w-full rounded-2xl bg-sage" role="img" aria-label="Back flat against a wall, knees bent as if sitting">
              <path d="M10 88 H150" class="stroke-ink/30" stroke-width="2" /><path d="M44 8 V88" class="stroke-ink/50" stroke-width="4" />
              <circle cx="58" cy="20" r="8" class="fill-ink" />
              <path d="M56 31 L56 62 L94 62 L94 86 L106 86 M56 38 L72 54" class="fill-none stroke-ink" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M118 30 A16 16 0 1 1 117.9 30" class="fill-none stroke-brand" stroke-width="3" /><path d="M134 38 V46 L139 49" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <div><p class="text-[16px] font-bold text-brand">Up next</p><h3 class="text-[21px] leading-snug font-bold">Wall sit</h3><p class="mt-1 text-[18px]">3 times, hold 30 seconds</p><p class="mt-1 hidden text-[18px] leading-relaxed text-muted sm:block">Only go as low as feels all right. Rest a minute between.</p></div>
            <button class="col-span-2 min-h-14 rounded-2xl bg-brand px-7 text-[19px] font-bold text-brand-ink sm:col-span-1 sm:w-36">Start</button>
          </li>
          <li class="grid grid-cols-[6rem_1fr] items-start gap-4 rounded-3xl border-2 border-dashed border-line p-4 sm:grid-cols-[11rem_1fr_auto] sm:items-center sm:gap-6 sm:p-5">
            <svg viewBox="0 0 160 100" class="h-auto w-full rounded-2xl bg-sage/60" role="img" aria-label="Standing on a step, lowering one heel slowly to the floor">
              <path d="M10 88 H150" class="stroke-ink/30" stroke-width="2" /><rect x="24" y="60" width="54" height="28" rx="3" class="fill-none stroke-ink/60" stroke-width="3" />
              <circle cx="62" cy="11" r="7.5" class="fill-ink" />
              <path d="M62 21 L62 40 L68 50 L64 60 M62 40 L80 51 L88 74 M62 26 L52 40" class="fill-none stroke-ink" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M104 52 V76" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round" /><path d="M98 70 L104 77 L110 70" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <div><h3 class="text-[21px] leading-snug font-bold">Step-downs</h3><p class="mt-1 text-[18px]">2 sets of 8, slowly</p><p class="mt-1 hidden text-[18px] leading-relaxed text-muted sm:block">Amara will show you this one on Thursday.</p></div>
            <p class="col-span-2 flex items-center gap-3 text-[18px] sm:col-span-1 sm:w-36"><svg viewBox="0 0 32 32" class="size-8 shrink-0" aria-hidden="true"><circle cx="16" cy="16" r="14" class="fill-none stroke-muted" stroke-width="2" stroke-dasharray="4 3.3" /></svg><span><b>Later</b><span class="block text-[16px] text-muted">from 28 Dec</span></span></p>
          </li>
        </ol>
      </section>

      <div class="grid content-start gap-6 lg:col-span-4 lg:gap-8">
        <section data-name="Pain diary" class="rounded-3xl bg-surface p-6 lg:p-8">
          <h2 class="text-[1.6rem] leading-tight font-bold">Pain diary</h2>
          <p class="mt-1 text-[16px] text-muted">Last 14 days. 0 is no pain, 10 the worst.</p>
          <div class="mt-6 flex h-40 items-end gap-[3px] sm:gap-1.5" role="img" aria-label="Pain from 6 on 10 December down to 2 today">
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">6</span><span class="block h-[60%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">6</span><span class="block h-[60%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">5</span><span class="block h-[50%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">6</span><span class="block h-[60%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">5</span><span class="block h-[50%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">5</span><span class="block h-[50%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">4</span><span class="block h-[40%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">4</span><span class="block h-[40%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">5</span><span class="block h-[50%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">3</span><span class="block h-[30%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">3</span><span class="block h-[30%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">3</span><span class="block h-[30%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6">2</span><span class="block h-[20%] rounded-t-md bg-sage"></span></span>
            <span class="flex h-full flex-1 flex-col justify-end text-center"><span class="text-[16px] leading-6 font-bold">2</span><span class="block h-[20%] rounded-t-md bg-ink"></span></span>
          </div>
          <div class="mt-2 flex justify-between border-t-2 border-ink pt-2 text-[16px] text-muted"><span>10 Dec</span><span class="font-bold text-ink">Today</span></div>
          <p class="mt-5 text-[19px] leading-relaxed">Down from 6 to 2 in two weeks. That is just what we hoped for.</p>
          <p class="mt-4 flex min-h-12 items-center justify-between gap-4 rounded-2xl bg-paper px-4 py-2 text-[18px]"><span>This morning: <b>2</b>, stiff on the stairs</span><a class="shrink-0 underline decoration-2 underline-offset-4">Change</a></p>
        </section>

        <section data-name="Message" class="rounded-3xl border-2 border-line p-6 lg:p-8">
          <div class="flex items-center gap-4">
            <span class="grid size-14 shrink-0 place-items-center rounded-full bg-sage text-[22px] font-bold">A</span>
            <p class="leading-tight"><b class="block text-[19px]">Amara, your physio</b><span class="text-[16px] text-muted">Yesterday at 17:42</span></p>
          </div>
          <p class="mt-5 text-[19px] leading-relaxed">Lovely work on the bridges, Ines. On the wall sit, only go as low as feels all right. A bit of ache afterwards is normal; a sharp pain means stop and tell me. See you Thursday.</p>
          <button class="mt-6 min-h-14 w-full rounded-2xl border-2 border-brand px-6 text-[19px] font-bold text-brand">Reply to Amara</button>
        </section>
      </div>
    </div>
  </main>

  <footer data-name="Help" class="bg-surface">
    <div class="mx-auto flex max-w-[1240px] flex-col gap-2 px-5 py-8 text-[18px] sm:flex-row sm:items-center sm:justify-between lg:px-10">
      <p><b>Sudden or sharp pain, or 8 and above?</b> Stop the exercise and call us.</p>
      <p class="text-[21px] font-bold tabular-nums">01632 960 418</p>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
