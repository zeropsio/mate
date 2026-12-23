import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;1,400;1,500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.955 0.018 88);
  --color-surface: oklch(0.995 0.004 95);
  --color-ink: oklch(0.24 0.07 258);
  --color-muted: oklch(0.44 0.06 252);
  --color-line: oklch(0.86 0.03 240);
  --color-brand: oklch(0.5 0.17 252);
  --color-brand-ink: oklch(0.995 0.004 95);
  --color-sky: oklch(0.5 0.17 252);
  --color-haze: oklch(0.9 0.05 225);
  --color-sea: oklch(0.4 0.14 256);
  --color-shade: oklch(0.8 0.05 255);
  --color-pool: oklch(0.8 0.1 205);
  --color-pool-ink: oklch(0.24 0.07 258);
  --color-deep: oklch(0.64 0.13 225);
  --color-light: oklch(0.99 0.01 200);
  --color-pink: oklch(0.74 0.16 2);
  --color-pink-ink: oklch(0.24 0.07 258);
  --color-sun: oklch(0.9 0.16 98);
  --color-sun-ink: oklch(0.24 0.07 258);
  --color-palm: oklch(0.36 0.09 165);
  --font-display: "Playfair Display", Georgia, serif;
  --font-body: "Plus Jakarta Sans", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.05 268);
  --color-surface: oklch(0.275 0.06 270);
  --color-ink: oklch(0.95 0.02 220);
  --color-muted: oklch(0.77 0.045 235);
  --color-line: oklch(0.38 0.06 268);
  --color-brand: oklch(0.84 0.13 195);
  --color-brand-ink: oklch(0.2 0.05 268);
  --color-sky: oklch(0.17 0.06 268);
  --color-haze: oklch(0.44 0.15 325);
  --color-sea: oklch(0.27 0.1 272);
  --color-shade: oklch(0.14 0.045 268);
  --color-pool: oklch(0.84 0.13 195);
  --color-pool-ink: oklch(0.2 0.05 268);
  --color-deep: oklch(0.66 0.13 215);
  --color-light: oklch(0.98 0.03 190);
  --color-pink: oklch(0.72 0.19 355);
  --color-pink-ink: oklch(0.2 0.05 268);
  --color-sun: oklch(0.94 0.08 100);
  --color-sun-ink: oklch(0.2 0.05 268);
  --color-palm: oklch(0.12 0.04 230);
}
`;

const guidance = `Do
- Paint flat: every shape one colour with a hard edge, no outlines, no blur, no gradient except the sky (bg-linear-to-b from-sky to-haze, deep at the top, pale at the horizon).
- One sun for the whole page: every panel is a white wall (bg-surface, square corners) that throws a hard shadow down and to the right, shadow-[18px_18px_0_0_var(--color-shade)]; small things throw 6 px. Shadows inside pictures fall the same way, as flat polygons in the shade colour.
- Water is bg-pool with short wavy lines in the light colour (round caps, 3 to 6 px, larger towards the bottom) and text in text-pool-ink; a pool's far wall is one band of the deep colour.
- Titles in the italic display serif, 40 to 72 px, tight; labels in the sans, 12 px, uppercase, tracked 0.2em, semibold; body 16 to 17 px.
- Pink and sun yellow are accents with navy on them: a door, a float, a round price sticker, one row of a list. The action is the sky blue (the pool's glow at night).
- At night the pool is the lamp: the brightest thing on the page, the walls dusk blue, the horizon magenta.
- Working pages: a form or a table stands on one white wall with its hard shadow; fields are square, 1 px line, the tracked label above; table rows are parted by 1 px lines with figures in the italic serif; a page heading stays under 56 px.
Never
- Blurred or grey shadows, rounded cards, outlines around shapes, photographs, or shadows that fall two ways.`;

const frond = (x: number, y: number, angle: number, scale: number, tone: string) =>
  `<path transform="translate(${x} ${y}) rotate(${angle}) scale(${scale} ${Math.abs(angle) > 90 ? -scale : scale})" class="${tone}" d="M0 0C36 -46 104 -52 156 -8C108 -26 52 -20 0 0Z"/>`;
const crown = (x: number, y: number, scale: number, tone: string, angles: ReadonlyArray<number>) =>
  angles.map((angle) => frond(x, y, angle, scale, tone)).join("");
const ripple = (x: number, y: number, step: number, count: number, width: number) =>
  `<path d="M${x} ${y}q${step / 2} ${-Math.round(step / 3)} ${step} 0${`t${step} 0`.repeat(count - 1)}" class="fill-none stroke-light" stroke-width="${width}" stroke-linecap="round"/>`;

/** The afternoon, painted: sky, sea, a house, a palm and its shadow, a parasol, the pool. */
const scene = (id: string, viewBox: string, fit: string, classes: string) =>
  `<svg viewBox="${viewBox}" preserveAspectRatio="${fit}" class="${classes}" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="[stop-color:var(--color-sky)]"/><stop offset="1" class="[stop-color:var(--color-haze)]"/></linearGradient></defs>
      <rect width="1440" height="374" fill="url(#${id})"/>
      <g class="hidden fill-light dark:block"><circle cx="812" cy="70" r="2"/><circle cx="1010" cy="42" r="1.5"/><circle cx="1196" cy="96" r="2"/><circle cx="1362" cy="52" r="1.5"/><circle cx="1090" cy="128" r="1.5"/><circle cx="668" cy="210" r="1.5"/><circle cx="1404" cy="140" r="2"/><circle cx="886" cy="26" r="1.5"/></g>
      <circle cx="716" cy="104" r="42" class="fill-sun"/>
      <rect y="372" width="1440" height="30" class="fill-sea"/>
      <path d="M868 372l14-24 5 24z" class="fill-surface"/>
      <rect y="400" width="1440" height="240" class="fill-paper"/>
      <path d="M64 580h560l66 42H130z" class="fill-shade"/>
      <path d="M624 120l20 14v460l-20-14z" class="fill-shade"/>
      <rect x="1014" y="158" width="332" height="12" class="fill-surface"/>
      <rect x="1030" y="170" width="300" height="230" class="fill-surface"/>
      <rect x="1030" y="170" width="300" height="10" class="fill-shade"/>
      <path d="M1330 170l70 26v204h-70z" class="fill-shade"/>
      <path d="M1330 400h70l40 26v14h-64z" class="fill-shade"/>
      <rect x="1060" y="212" width="36" height="36" class="fill-sea dark:fill-sun"/>
      <rect x="1262" y="296" width="46" height="104" class="fill-pink"/>
      <path d="M1168 290l58 110" class="fill-none stroke-shade" stroke-width="9"/>
      ${crown(1168, 290, 0.68, "fill-shade", [150, -172, -138, -62, -28, 8, 36])}
      <path d="M970 402C976 310 970 230 960 158" class="fill-none stroke-palm" stroke-width="12" stroke-linecap="round"/>
      ${crown(960, 158, 0.9, "fill-palm", [150, -175, -142, -108, -72, -38, 0, 34])}
      <ellipse cx="852" cy="457" rx="106" ry="12" class="fill-shade"/>
      <rect x="716" y="438" width="122" height="7" class="fill-sun"/>
      <path d="M716 438l-17-31 8-3 21 34z" class="fill-sun"/>
      <rect x="724" y="445" width="5" height="9" class="fill-sea"/><rect x="826" y="445" width="5" height="9" class="fill-sea"/>
      <rect x="787" y="316" width="6" height="138" class="fill-sea"/>
      <path d="M790 236l-100 82h40z" class="fill-pink"/><path d="M790 236l-60 82h40z" class="fill-surface"/><path d="M790 236l-20 82h40z" class="fill-pink"/><path d="M790 236l20 82h40z" class="fill-surface"/><path d="M790 236l60 82h40z" class="fill-pink"/>
      <path d="M748 470h692v10H760z" class="fill-surface"/>
      <path d="M748 470l12 10-80 160h-18z" class="fill-surface"/>
      <path d="M760 480h680v160H680z" class="fill-pool"/>
      <path d="M760 480h680v18H751z" class="fill-deep"/>
      <path d="M904 506v-44a10 10 0 0 1 20 0v6M944 506v-44a10 10 0 0 1 20 0v6" class="fill-none stroke-sea" stroke-width="5" stroke-linecap="round"/>
      ${ripple(812, 524, 26, 3, 3)}${ripple(1010, 518, 26, 2, 3)}${ripple(1136, 526, 26, 4, 3)}${ripple(1326, 520, 26, 3, 3)}
      ${ripple(790, 556, 36, 3, 4)}${ripple(962, 550, 36, 4, 4)}${ripple(1276, 552, 36, 3, 4)}
      ${ripple(752, 594, 48, 3, 5)}${ripple(944, 602, 48, 2, 5)}${ripple(1310, 606, 48, 2, 5)}
      ${ripple(736, 628, 58, 2, 6)}${ripple(1010, 630, 58, 3, 6)}
      <ellipse cx="1196" cy="586" rx="56" ry="23" class="fill-deep"/>
      <ellipse cx="1180" cy="574" rx="56" ry="23" class="fill-pink"/>
      <ellipse cx="1180" cy="571" rx="27" ry="9" class="fill-pool"/>
    </svg>`;

const lane = (
  number: number,
  use: string,
  who: string,
  tone: string,
  swimmers: ReadonlyArray<string>,
) =>
  `<li class="relative flex h-11 items-center gap-3 px-3 ${tone} ${number < 8 ? "border-b-[3px] border-dashed border-light" : ""}"><span class="w-5 font-display text-[20px] italic">${number}</span><span class="text-[14px] font-semibold">${use}</span><span class="hidden text-[13px] sm:inline">${who}</span>${swimmers.map((left) => `<i class="absolute top-1/2 hidden h-[5px] w-6 -translate-y-1/2 bg-light sm:block ${left}"></i>`).join("")}</li>`;
const pass = (name: string, note: string, price: string, sticker = "") =>
  `<li class="relative flex items-baseline justify-between gap-4 border-t border-line py-4"><span><span class="block text-[17px] font-semibold">${name}</span><span class="text-[14px] text-muted">${note}</span></span><span class="font-display text-[40px] leading-none italic">${price}</span>${sticker}</li>`;
const hours = (day: string, time: string) =>
  `<li class="flex justify-between gap-4 border-t border-line py-2 text-[15px]"><span>${day}</span><span class="font-display text-[17px] italic">${time}</span></li>`;
const label = "text-[12px] font-semibold tracking-[0.2em] uppercase";

const sample = `<!doctype html>
<title>The lido</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <section data-name="Hero" class="relative overflow-hidden bg-sky lg:h-[640px]">
    ${scene("poolside-sky", "0 0 1440 640", "xMinYMax slice", "absolute inset-0 hidden h-full w-full lg:block")}
    <header data-name="Header" class="relative flex items-center gap-12 px-4 py-6 text-light lg:px-16">
      <p class="font-display text-[22px] leading-none whitespace-nowrap italic sm:text-[26px]">Fernwood Lido</p>
      <nav class="hidden items-center gap-8 text-[14px] font-medium md:flex"><a>Swim</a><a>Lessons</a><a>Night swim</a><a>The café</a></nav>
      <a class="ml-auto bg-surface px-5 py-2.5 text-[14px] whitespace-nowrap font-semibold text-ink shadow-[6px_6px_0_0_var(--color-sea)]">Buy a pass</a>
    </header>
    <div data-name="Wall" class="relative mx-4 mt-4 bg-surface p-6 lg:absolute lg:top-[120px] lg:left-16 lg:m-0 lg:flex lg:h-[460px] lg:w-[560px] lg:flex-col lg:p-12">
      <p class="${label} text-muted">Open-air pool · since 1962</p>
      <h1 class="mt-4 font-display text-[42px] leading-[1.02] italic lg:text-[62px]">The long afternoon starts at one.</h1>
      <p class="mt-5 max-w-[26rem] text-[16px] leading-relaxed">Eight lanes, fifty metres and water the sun has had all morning. Bring a towel; we keep the shade.</p>
      <div class="mt-6 flex flex-wrap items-center gap-x-7 gap-y-3 lg:mt-auto"><a class="bg-brand px-6 py-3 text-[15px] font-semibold text-brand-ink shadow-[6px_6px_0_0_var(--color-shade)]">Book a lane</a><a class="text-[15px] font-semibold underline decoration-pink decoration-[3px] underline-offset-[6px]">Day pass, €9</a></div>
    </div>
    ${scene("poolside-sky-small", "690 80 750 560", "xMidYMax slice", "mt-6 block h-[300px] w-full lg:hidden")}
  </section>
  <main>
    <section data-name="Facts" class="mx-auto grid max-w-[1440px] grid-cols-2 gap-x-6 gap-y-6 px-4 pt-12 lg:grid-cols-4 lg:px-16 lg:pt-16">
      <p><span class="block font-display text-[44px] leading-none italic lg:text-[56px]">26°</span><span class="${label} mt-2 block text-muted">in the water</span></p>
      <p><span class="block font-display text-[44px] leading-none italic lg:text-[56px]">50 m</span><span class="${label} mt-2 block text-muted">eight lanes</span></p>
      <p><span class="block font-display text-[44px] leading-none italic lg:text-[56px]">21:00</span><span class="${label} mt-2 block text-muted">last swim today</span></p>
      <p><span class="block font-display text-[44px] leading-none italic lg:text-[56px]">31</span><span class="${label} mt-2 block text-muted">in the pool now</span></p>
    </section>
    <section data-name="Today" class="mx-auto grid max-w-[1440px] gap-x-16 gap-y-14 px-4 pt-12 pb-20 lg:grid-cols-[1.3fr_1fr] lg:px-16 lg:pt-14 lg:pb-24">
      <article data-name="Lanes" class="mr-4 bg-surface p-6 shadow-[18px_18px_0_0_var(--color-shade)] lg:mr-0 lg:p-10">
        <div class="flex flex-wrap items-baseline justify-between gap-3"><h2 class="font-display text-[34px] leading-none italic lg:text-[40px]">Who has which lane</h2><p class="${label} text-muted">Now · 14:20</p></div>
        <ol class="mt-7 bg-pool text-pool-ink">
          ${lane(1, "Laps, fast", "under 1:40 a hundred", "", ["left-[52%]", "left-[71%]", "left-[88%]"])}
          ${lane(2, "Laps, fast", "", "", ["left-[44%]", "left-[80%]"])}
          ${lane(3, "Laps, steady", "any stroke", "", ["left-[58%]", "left-[74%]", "left-[90%]"])}
          ${lane(4, "Laps, steady", "", "", ["left-[66%]"])}
          ${lane(5, "Lessons", "with Ana until 15:00", "bg-pink text-pink-ink", ["left-[70%]", "left-[78%]", "left-[86%]"])}
          ${lane(6, "Lessons", "", "bg-pink text-pink-ink", ["left-[72%]", "left-[84%]"])}
          ${lane(7, "Free swim", "floats welcome", "bg-sun text-sun-ink", [])}
          ${lane(8, "Free swim", "", "bg-sun text-sun-ink", [])}
        </ol>
        <p class="mt-5 text-[14px] text-muted">Lanes change on the hour. From 15:00 lanes 5 and 6 go back to laps.</p>
      </article>
      <article data-name="Passes" class="mr-4 bg-surface p-6 shadow-[18px_18px_0_0_var(--color-shade)] lg:mr-0 lg:p-10">
        <div class="flex items-baseline justify-between gap-3"><h2 class="font-display text-[34px] leading-none italic lg:text-[40px]">Come in</h2><p class="${label} text-muted">Summer 2027</p></div>
        <ul class="mt-6 border-b border-line">
          ${pass("Day pass", "all day, in and out as you like", "€9")}
          ${pass("Ten swims", "share them, they never run out", "€72", `<span class="absolute -top-9 right-16 grid size-[68px] sm:-top-5 sm:right-24 rotate-[-10deg] place-items-center rounded-full bg-pink text-center text-[12px] leading-tight font-bold text-pink-ink shadow-[5px_5px_0_0_var(--color-shade)]">most<br />swum</span>`)}
          ${pass("Season", "May to September, night swims too", "€240")}
        </ul>
        <a class="mt-7 inline-block bg-brand px-6 py-3 text-[15px] font-semibold text-brand-ink shadow-[6px_6px_0_0_var(--color-shade)]">Buy a pass</a>
      </article>
    </section>
    <section data-name="Night swim" class="relative overflow-hidden bg-pool text-pool-ink">
      <div class="h-5 bg-deep"></div>
      <svg viewBox="0 0 1440 400" preserveAspectRatio="xMaxYMid slice" class="absolute inset-0 hidden h-full w-full lg:block" aria-hidden="true">
        ${ripple(820, 70, 30, 2, 3)}${ripple(1000, 92, 30, 4, 3)}${ripple(1290, 76, 30, 2, 3)}${ripple(680, 132, 30, 3, 3)}
        ${ripple(1110, 180, 44, 3, 5)}${ripple(760, 226, 44, 2, 5)}${ripple(900, 290, 44, 2, 5)}
        ${ripple(700, 348, 58, 3, 6)}${ripple(1010, 372, 58, 2, 6)}${ripple(1270, 370, 58, 2, 6)}
      </svg>
      <div class="relative mx-auto grid max-w-[1440px] items-end gap-10 px-4 py-14 lg:grid-cols-[1fr_auto] lg:px-16 lg:py-20">
        <div>
          <p class="${label}">Fridays · 19:00 to 22:00</p>
          <h2 class="mt-3 font-display text-[56px] leading-[0.95] italic lg:text-[96px]">Night swim</h2>
          <p class="mt-6 max-w-[30rem] text-[17px] leading-relaxed">The lamps under the water go on at dusk and the lane ropes come out. Ben plays records from the lifeguard's chair until ten.</p>
        </div>
        <div class="flex items-center gap-8">
          <span class="grid size-[104px] rotate-[8deg] place-items-center rounded-full bg-pink text-center font-display text-[30px] leading-none text-pink-ink italic shadow-[6px_6px_0_0_var(--color-deep)]">€6</span>
          <a class="bg-pool-ink px-6 py-3 text-[15px] font-semibold text-light shadow-[6px_6px_0_0_var(--color-deep)]">Keep me a place</a>
        </div>
      </div>
    </section>
    <footer data-name="Hours" class="mx-auto grid max-w-[1440px] gap-x-16 gap-y-10 px-4 py-14 lg:grid-cols-3 lg:px-16 lg:py-20">
      <section><h3 class="${label} text-muted">Hours</h3><ul class="mt-4 border-b border-line">${hours("Monday to Thursday", "6:00 – 21:00")}${hours("Friday", "6:00 – 22:00")}${hours("Saturday and Sunday", "8:00 – 20:00")}</ul></section>
      <section><h3 class="${label} text-muted">Find us</h3><p class="mt-4 text-[15px] leading-relaxed">Lido Walk 4, Fernwood<br />Tram 6 to Baths Road, then follow the smell of sun cream.<br />Bicycles go under the palms.</p></section>
      <section><h3 class="${label} text-muted">House rules</h3><p class="mt-4 font-display text-[24px] leading-snug italic">No running. No phones on the deck. The shade is free.</p></section>
    </footer>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
