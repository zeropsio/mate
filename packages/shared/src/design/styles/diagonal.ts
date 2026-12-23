import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@700;800;900&family=Golos+Text:wght@400;500;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.89 0.04 85);
  --color-surface: oklch(0.93 0.035 88);
  --color-ink: oklch(0.17 0.01 60);
  --color-muted: oklch(0.38 0.02 60);
  --color-line: oklch(0.17 0.01 60);
  --color-brand: oklch(0.52 0.21 28);
  --color-brand-ink: oklch(0.96 0.025 88);
  --font-display: "Big Shoulders Display", "Arial Narrow", sans-serif;
  --font-body: "Golos Text", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.16 0.008 60);
  --color-surface: oklch(0.21 0.01 60);
  --color-ink: oklch(0.91 0.04 85);
  --color-muted: oklch(0.74 0.035 85);
  --color-line: oklch(0.91 0.04 85);
  --color-brand: oklch(0.64 0.22 30);
  --color-brand-ink: oklch(0.14 0.008 60);
}
`;

const guidance = `Do
- One slant for the whole page: 20 degrees, rising to the right. Headline type is set along it (a block turned -rotate-20), bars and chips lean with it (-skew-x-20 with the text skewed back), dividers are bands of stripes cut at the same angle.
- The signature: a red wedge (a triangle, clip-path polygon(0 0, 100% 50%, 0 100%), turned to the slant) driving its point into a black circle. Once a page, in the first screen, as large as the screen allows.
- Three inks only: red, black and the unbleached paper. No greys but the muted ink of small text, no tints, no gradients, no shadows, no rounded corners except the circle.
- Display type is Big Shoulders Display at 800 or 900, capitals only, line height 0.9, from 40 px for a section's name to a tenth of the screen's width for the call. Words stand as bars: black bar with paper letters, red letters on paper, paper letters on the wedge.
- Small text is Golos Text 15 to 16 px in tight justified blocks, squared to the screen, never slanted: the calm the slanted parts push against. A block starts under a 6 px black rule.
- One flat silhouette may speak (a megaphone, a raised hand): black, with a halftone of dots in two sizes for its light and its shade, never an outline drawing, never a photograph.
- Red marks what moves a person: the wedge, the row numbers, the one action. Never a red paragraph.
- Working pages: fields are 3 px black boxes with a capital display label above; the main action is a red bar the field's height with an arrow; tables are rows under 6 px rules with the number in red display figures and states as leaning chips; a page heading stays at 96 px or less and only the first screen's call is slanted.
Never
- Lower-case display type, a second accent colour, centred layouts, thin hairlines, or slanted body text.`;

const film = (
  number: string,
  day: string,
  title: string,
  facts: string,
  seats: number,
  state: "Seats" | "Last rows" | "Full",
) =>
  `<li class="grid grid-cols-[4.5rem_1fr] items-center gap-x-5 gap-y-2 border-t-[6px] border-line py-3 lg:grid-cols-[5.5rem_1fr_12.5rem_8.5rem] lg:gap-x-7"><span class="font-display text-[64px] leading-[0.85] font-black text-brand lg:text-[76px]">${number}</span><span><span class="block font-display text-[20px] leading-none font-extrabold uppercase">${day}</span><span class="mt-1 block font-display text-[32px] leading-[0.95] font-black uppercase lg:text-[38px]">${title}</span><span class="mt-1 block text-[15px] text-muted">${facts}</span></span><span class="col-span-2 flex items-center gap-3 lg:col-span-1" aria-label="${seats} of 10 rows taken"><span class="flex gap-[3px] pl-1" aria-hidden="true">${Array.from(
    { length: 10 },
    (_unused, index) =>
      `<i class="block h-7 w-3 -skew-x-20 ${index < seats ? "bg-ink" : "border-2 border-line"}"></i>`,
  ).join(
    "",
  )}</span><span class="text-[13px] font-bold whitespace-nowrap uppercase">${seats}/10 rows</span></span><span class="col-span-2 pl-2 lg:col-span-1 lg:pl-0 lg:text-right"><span class="inline-block -skew-x-20 px-4 py-1.5 ${state === "Full" ? "bg-ink text-paper" : state === "Last rows" ? "bg-brand text-brand-ink" : "border-[3px] border-line"}"><span class="inline-block skew-x-20 font-display text-[20px] leading-none font-extrabold uppercase">${state}</span></span></span></li>`;

const megaphone = `<svg viewBox="0 0 230 170" class="h-auto w-full" aria-hidden="true"><defs><pattern id="diagonal-dots-light" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="1.5" class="fill-ink"/></pattern><pattern id="diagonal-dots-shade" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="3.4" class="fill-ink"/></pattern></defs><path d="M36 66 178 14v142L36 104z" class="fill-paper"/><path d="M36 66 178 14v71H36z" fill="url(#diagonal-dots-light)"/><path d="M36 85h142v71L36 104z" fill="url(#diagonal-dots-shade)"/><path d="M36 66 178 14v142L36 104z" fill="none" stroke-width="6" stroke-linejoin="miter" class="stroke-ink"/><path d="M8 64h30v42H8z" class="fill-ink"/><ellipse cx="180" cy="85" rx="15" ry="76" class="fill-ink"/><path d="m76 112 30 9-10 46H70z" class="fill-ink"/><path d="M200 44l26-12M204 85h26M200 126l26 12" fill="none" stroke-width="7" class="stroke-brand"/></svg>`;

const sample = `<!doctype html>
<title>Winter season</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b-[6px] border-line px-5 py-4 lg:px-12">
    <p class="font-display text-[26px] leading-none font-black uppercase">Fernwood Film Club</p>
    <nav class="flex flex-wrap gap-x-7 gap-y-1 font-display text-[18px] leading-none font-extrabold uppercase"><a class="border-b-4 border-brand pb-1">Season</a><a>The hall</a><a>Join</a><a>Projector fund</a></nav>
    <p class="-skew-x-20 bg-ink px-4 py-1.5"><span class="inline-block skew-x-20 font-display text-[18px] leading-none font-extrabold text-paper uppercase">Season 9 · Winter</span></p>
  </header>

  <section data-name="Call" class="@container relative overflow-hidden border-b-[6px] border-line">
    <div class="relative aspect-[4/5] overflow-hidden sm:aspect-[5/4] lg:aspect-[1440/810]">
      <div class="absolute top-[52cqw] right-[-22cqw] aspect-square w-[84cqw] rounded-full bg-ink sm:top-[22cqw] sm:right-[-12cqw] sm:w-[62cqw] lg:top-[-7cqw] lg:right-[-5cqw] lg:w-[42cqw]"><p class="absolute top-[24%] left-[12%] -rotate-20 font-display leading-[0.8] font-black text-paper uppercase lg:top-[27%] lg:left-[19%]"><span class="block pl-[10cqw] text-[26cqw] sm:text-[19cqw] lg:pl-[7cqw] lg:text-[15cqw]">12</span><span class="block text-[4.4cqw] tracking-[0.06em] whitespace-nowrap sm:text-[3.6cqw] lg:text-[2.7cqw]">Films · one projector</span></p></div>
      <div class="absolute top-[97.7cqw] left-[-15.3cqw] flex h-[26cqw] w-[78cqw] origin-left -rotate-20 items-center bg-brand [clip-path:polygon(0_0,100%_50%,0_100%)] sm:top-[58cqw] sm:left-[-10cqw] sm:h-[22cqw] sm:w-[82cqw] lg:top-[42.1cqw] lg:left-[-6.7cqw] lg:h-[20cqw] lg:w-[88cqw]"><p class="pl-[19cqw] font-display text-[max(13px,3.6cqw)] leading-[1.05] font-black text-brand-ink uppercase sm:pl-[14cqw] sm:text-[3cqw] lg:pl-[12cqw] lg:text-[2.5cqw]">Thursdays at eight<br />The old dye works</p></div>
      <div class="absolute top-[36cqw] left-[-5cqw] flex origin-top-left -rotate-20 items-center gap-[2.5cqw] sm:top-[26cqw] sm:left-[-2cqw] lg:top-[21cqw] lg:left-[1cqw] lg:gap-[1.8cqw]">
        <div class="w-[20cqw] shrink-0 sm:w-[15cqw] lg:w-[15cqw]">${megaphone}</div>
        <div>
          <p class="mb-[1cqw] inline-block bg-ink px-[1.4cqw] py-[0.5cqw] font-display text-[max(11px,1.35cqw)] leading-none font-extrabold tracking-[0.08em] text-paper uppercase lg:mb-[0.6cqw] lg:px-[0.9cqw] lg:py-[0.35cqw]">The members' call · January to March</p>
          <h1 class="font-display text-[13cqw] leading-[0.88] font-black uppercase sm:text-[9.5cqw] lg:text-[8.6cqw]">Twelve<br /><span class="ml-[6cqw] text-brand lg:ml-[4cqw]">Thursdays</span></h1>
        </div>
      </div>
    </div>
    <div class="relative border-t-[6px] border-line bg-paper p-5 lg:absolute lg:top-[39cqw] lg:left-[66.5cqw] lg:w-[29.5cqw] lg:border-t-[6px] lg:bg-transparent lg:px-0 lg:pt-[0.9cqw] lg:pb-0">
      <p class="font-display text-[20px] leading-none font-extrabold uppercase">Bring a chair. We bring the light.</p>
      <p class="mt-2 text-justify text-[15px] leading-[1.4] hyphens-auto">Eighty-six neighbours own one 16 mm projector and the right to a wall of the old dye works. Each Thursday one of us chooses a film, another threads it, and the rest carry chairs. A season card is twelve evenings.</p>
      <p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2"><a class="inline-flex items-center gap-3 bg-brand px-5 py-2.5 font-display text-[22px] leading-none font-black text-brand-ink uppercase">Take a season card <span aria-hidden="true">→</span></a><a class="border-b-4 border-line pb-0.5 font-display text-[20px] leading-none font-extrabold uppercase">One evening, €4</a></p>
    </div>
  </section>

  <div class="h-5 bg-[image:repeating-linear-gradient(110deg,var(--color-ink)_0_12px,transparent_12px_24px)]" aria-hidden="true"></div>

  <section data-name="Season" class="mx-auto grid max-w-[1320px] gap-x-12 gap-y-8 px-5 py-10 lg:grid-cols-[1fr_18rem] lg:px-12 lg:py-12">
    <div>
      <div class="flex flex-wrap items-end justify-between gap-4">
        <h2 class="-skew-x-20 bg-ink px-6 py-2"><span class="inline-block skew-x-20 font-display text-[44px] leading-none font-black text-paper uppercase lg:text-[56px]">The first four</span></h2>
        <p class="font-display text-[20px] leading-none font-extrabold uppercase">Doors 19:30 · Reel one 20:00 sharp</p>
      </div>
      <ol class="mt-8 border-b-[6px] border-line">
        ${film("01", "Thu 14 Jan", "The Salt Carriers", "Chosen by Ana · 1958 · 94 min · black and white", 10, "Full")}
        ${film("02", "Thu 21 Jan", "Night Shift at the Dye Works", "Chosen by Ben · 1963 · 71 min · shot in this hall", 8, "Last rows")}
        ${film("03", "Thu 28 Jan", "A Bicycle for Mira", "Chosen by Mira · 1971 · 88 min · with a short before", 5, "Seats")}
        ${film("04", "Thu 4 Feb", "The Ninth Loom", "Chosen by Juno · 1949 · 102 min · interval and soup", 4, "Seats")}
      </ol>
    </div>
    <aside class="grid content-start gap-8 sm:grid-cols-2 lg:grid-cols-1">
      <div class="border-t-[6px] border-line pt-3"><p class="font-display text-[22px] leading-none font-extrabold uppercase">How a film is chosen</p><p class="mt-2 text-justify text-[15px] leading-[1.4] hyphens-auto">Any member may put a title in the tin by the door. Three are drawn on the last Thursday of the season and argued for, two minutes each. The loudest chairs win.</p></div>
      <div class="bg-ink p-5 text-paper"><p class="font-display text-[88px] leading-[0.8] font-black">86</p><p class="mt-2 font-display text-[22px] leading-none font-extrabold uppercase">Members own the projector</p><p class="mt-2 text-[15px] leading-[1.4]">Fourteen joined since the autumn. The hall seats one hundred and ten when the looms are pushed back.</p></div>
      <div class="border-t-[6px] border-line pt-3"><p class="font-display text-[22px] leading-none font-extrabold uppercase">What a card costs</p><dl class="mt-2 text-[15px]"><div class="flex justify-between border-b-2 border-line py-1.5"><dt>Season, twelve evenings</dt><dd class="font-bold">€36</dd></div><div class="flex justify-between border-b-2 border-line py-1.5"><dt>One evening</dt><dd class="font-bold">€4</dd></div><div class="flex justify-between py-1.5"><dt>Under sixteen, on a lap or a crate</dt><dd class="font-bold">€0</dd></div></dl></div>
    </aside>
  </section>

  <div class="h-5 bg-[image:repeating-linear-gradient(110deg,var(--color-brand)_0_12px,transparent_12px_24px)]" aria-hidden="true"></div>

  <section data-name="Join" class="mx-auto grid max-w-[1320px] gap-x-12 gap-y-10 px-5 py-10 lg:grid-cols-[1fr_1fr] lg:px-12 lg:py-12">
    <div class="relative overflow-hidden bg-brand p-6 text-brand-ink lg:p-10">
      <p class="origin-top-left font-display text-[72px] leading-[0.85] font-black uppercase lg:translate-y-20 lg:-rotate-20 lg:text-[120px]">Carry<br />a chair</p>
      <p class="mt-6 max-w-[26rem] text-justify text-[16px] leading-[1.4] hyphens-auto lg:mt-24">A member gives one evening in six: threading, sweeping, soup or the door. Nobody is paid and nobody is turned away for the lack of four euros. Say what you can carry and we will find the Thursday.</p>
    </div>
    <form class="grid content-start gap-5">
      <h2 class="font-display text-[48px] leading-[0.9] font-black uppercase lg:text-[64px]">Take a season card</h2>
      <label class="grid gap-1.5"><span class="font-display text-[18px] leading-none font-extrabold uppercase">Your name</span><input class="h-12 border-[3px] border-line bg-surface px-3 text-[16px]" value="Mira Lindqvist" /></label>
      <div class="grid gap-5 sm:grid-cols-2">
        <label class="grid gap-1.5"><span class="font-display text-[18px] leading-none font-extrabold uppercase">Cards</span><input class="h-12 border-[3px] border-line bg-surface px-3 text-[16px]" value="2" /></label>
        <label class="grid gap-1.5"><span class="font-display text-[18px] leading-none font-extrabold uppercase">Chairs you bring</span><input class="h-12 border-[3px] border-line bg-surface px-3 text-[16px]" value="3" /></label>
      </div>
      <fieldset class="grid gap-2"><legend class="mb-1.5 font-display text-[18px] leading-none font-extrabold uppercase">One evening in six, I will</legend><div class="flex flex-wrap gap-x-3 gap-y-3 pl-2">${[
        "Thread the reel",
        "Keep the door",
        "Make the soup",
        "Sweep",
      ]
        .map(
          (task, index) =>
            `<span class="-skew-x-20 px-4 py-2 ${index === 2 ? "bg-ink text-paper" : "border-[3px] border-line"}"><span class="inline-block skew-x-20 font-display text-[20px] leading-none font-extrabold uppercase">${task}</span></span>`,
        )
        .join("")}</div></fieldset>
      <p class="flex flex-wrap items-center gap-x-5 gap-y-3"><button type="button" class="inline-flex h-12 items-center gap-3 bg-brand px-6 font-display text-[24px] leading-none font-black text-brand-ink uppercase">Count me in <span aria-hidden="true">→</span></button><span class="text-[15px] text-muted">Two cards, €72, paid at the door on the first night.</span></p>
    </form>
  </section>

  <footer data-name="Footer" class="border-t-[6px] border-line">
    <div class="h-8 bg-[image:repeating-linear-gradient(110deg,var(--color-ink)_0_18px,transparent_18px_36px)]" aria-hidden="true"></div>
    <p class="flex flex-wrap justify-between gap-x-8 gap-y-1 px-5 py-4 font-display text-[18px] leading-none font-extrabold uppercase lg:px-12"><span>Fernwood Film Club, a members' co-operative</span><span>The old dye works, Mill Lane</span><span>Printed in three inks</span></p>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
