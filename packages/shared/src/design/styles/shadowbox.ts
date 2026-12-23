import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@400;500;700;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.95 0.02 200);
  --color-surface: oklch(0.99 0.006 200);
  --color-ink: oklch(0.27 0.06 232);
  --color-muted: oklch(0.44 0.055 226);
  --color-line: oklch(0.86 0.035 204);
  --color-brand: oklch(0.82 0.13 68);
  --color-brand-ink: oklch(0.27 0.06 232);
  --color-layer-2: oklch(0.88 0.045 200);
  --color-layer-3: oklch(0.79 0.068 204);
  --color-layer-4: oklch(0.69 0.085 208);
  --color-layer-5: oklch(0.58 0.092 213);
  --color-layer-6: oklch(0.48 0.09 219);
  --color-deep: oklch(0.37 0.08 228);
  --color-shade: oklch(0.26 0.07 232 / 0.3);
  --font-display: "M PLUS Rounded 1c", ui-rounded, system-ui, sans-serif;
  --font-body: "M PLUS Rounded 1c", ui-rounded, system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.045 258);
  --color-surface: oklch(0.26 0.052 256);
  --color-ink: oklch(0.95 0.02 230);
  --color-muted: oklch(0.78 0.04 240);
  --color-line: oklch(0.34 0.055 255);
  --color-brand: oklch(0.9 0.1 85);
  --color-brand-ink: oklch(0.2 0.045 258);
  --color-layer-2: oklch(0.27 0.06 256);
  --color-layer-3: oklch(0.35 0.078 253);
  --color-layer-4: oklch(0.44 0.095 250);
  --color-layer-5: oklch(0.54 0.105 246);
  --color-layer-6: oklch(0.64 0.105 242);
  --color-deep: oklch(0.75 0.09 236);
  --color-shade: oklch(0.1 0.04 262 / 0.5);
}
`;

const guidance = `Do
- The page is cut paper in a deep frame: the ground (bg-paper) is the top sheet, and under it lie layer-2 to layer-6 and deep, one hue stepping evenly, each seen through a hole cut in the one above.
- The signature is the nested hole: three or four layers, each a full sheet with an organic, rounded hole a little smaller than the last and never quite concentric, each casting a soft shadow on the next (drop-shadow of 6 to 10 px in --color-shade). Draw it once large as the hero and small as each card's window.
- A scene lives in the innermost hole as silhouettes cut from layer-5 and layer-6 on deep: hills, a house, trees, a whale. Whatever stands on a hill is cut from the same sheet as the hill.
- The warm accent (brand) is light itself and nothing else: the moon, a lit window, the one action's button. Never two lit things of equal size on a screen.
- Panels are sheets lying on the top layer: bg-surface, corners 28 px, the same soft cast shadow, no border. Buttons and chips are pills; the frame's own corner is 48 px.
- Fields, tracks and wells are holes cut into a sheet: bg-paper or bg-layer-2 with an inset shadow, so they sit lower than the sheet.
- One soft rounded face: titles 800 at 40 to 64 px with tight leading, text 17 px in 500, labels 13 px in 700; nothing in capitals.
- The dark theme is the box lit from behind: the top sheet is the deepest navy and the layers grow lighter towards the back, where the moon is.
- Working pages: a form is one sheet with its fields cut into it (48 px tall, corner 16 px, label above); a table is a sheet whose rows part on a 1 px line and whose head is a 13 px label; a dashboard is sheets on the top layer, each with one small window of layers for its picture and its figure in 800; a page heading sits on the paper, never in a box.
Never
- A border in place of a shadow, a hard or coloured shadow, or a shadow under text.
- A second hue, a gradient fill or a blur: depth comes only from steps of one hue and cast shadows.
- Straight-edged holes, sharp corners, thin outline icons or photographs.`;

const f = (value: number) => Math.round(value * 10) / 10;

/** A closed, hand-cut outline around an ellipse: points pushed in and out by `seed`, joined smoothly. */
const blob = (cx: number, cy: number, rx: number, ry: number, seed: number, wobble = 0.07) => {
  const count = 14;
  const points = Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2;
    // Two slow waves round the outline: a cut by hand bulges here and there, it never spikes.
    const push =
      1 +
      wobble * Math.sin(2 * angle + seed * 1.3) +
      wobble * 0.55 * Math.sin(3 * angle + seed * 2.9);
    return [cx + rx * push * Math.cos(angle), cy + ry * push * Math.sin(angle)] as const;
  });
  const at = (index: number) => points[(index + count) % count]!;
  let path = `M${f(at(0)[0])} ${f(at(0)[1])}`;
  for (let index = 0; index < count; index += 1) {
    const [before, from, to, after] = [at(index - 1), at(index), at(index + 1), at(index + 2)];
    path += `C${f(from[0] + (to[0] - before[0]) / 6)} ${f(from[1] + (to[1] - before[1]) / 6)} ${f(to[0] - (after[0] - from[0]) / 6)} ${f(to[1] - (after[1] - from[1]) / 6)} ${f(to[0])} ${f(to[1])}`;
  }
  return `${path}Z`;
};

/** One sheet of a box: it fills `width` by `height`, has `hole` cut out and casts its shadow below. */
const sheet = (width: number, height: number, hole: string, fill: string, cast: string) =>
  `<path fill-rule="evenodd" d="M-40 -40H${width + 40}V${height + 40}H-40Z ${hole}" class="${fill} ${cast}" />`;

/** A tree cut as one leaf shape, standing at (x, y), `tall` high. */
const tree = (x: number, y: number, tall: number) =>
  `<path d="M${x} ${y}C${f(x - tall * 0.38)} ${f(y - tall * 0.28)} ${f(x - tall * 0.2)} ${f(y - tall * 0.86)} ${x} ${y - tall}C${f(x + tall * 0.2)} ${f(y - tall * 0.86)} ${f(x + tall * 0.38)} ${f(y - tall * 0.28)} ${x} ${y}Z" />`;

const stars = (points: ReadonlyArray<readonly [number, number, number]>) =>
  points.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" />`).join("");

const CAST = "drop-shadow-[0_7px_9px_var(--color-shade)]";
const SMALL_CAST = "drop-shadow-[0_3px_4px_var(--color-shade)]";

const hero = `<svg viewBox="0 0 1280 600" role="img" aria-label="A valley at night seen through four layers of cut paper: a moon, two hills, a small house with a lit window" class="absolute top-0 left-1/2 -ml-[442px] h-[300px] w-[640px] max-w-none lg:static lg:ml-0 lg:block lg:h-auto lg:w-full">
  <rect x="540" y="80" width="700" height="450" class="fill-deep" />
  <circle cx="972" cy="222" r="118" class="fill-brand opacity-10" />
  <circle cx="972" cy="222" r="72" class="fill-brand opacity-20" />
  <circle cx="972" cy="222" r="38" class="fill-brand" />
  <g class="fill-brand opacity-80">${stars([
    [724, 196, 2.5],
    [768, 244, 2],
    [822, 176, 3],
    [868, 226, 2],
    [906, 168, 2.5],
    [1052, 176, 2],
    [1088, 252, 2.5],
    [700, 268, 2],
    [1034, 296, 2],
  ])}</g>
  <path transform="translate(-26 -58)" d="M716 300C716 286 730 278 744 282C750 266 776 262 788 276C804 268 824 280 820 296C834 300 832 316 818 316H730C718 316 712 308 716 300Z" class="fill-layer-6 ${SMALL_CAST}" />
  <path d="M1040 318C1040 308 1050 302 1060 305C1066 294 1086 294 1092 306C1104 304 1112 314 1106 322H1048C1042 322 1038 322 1040 318Z" class="fill-layer-6 ${SMALL_CAST}" />
  <g class="fill-layer-6 ${CAST}">
    <path d="M540 372C620 300 706 292 782 338C842 374 908 322 990 334C1070 346 1130 304 1240 326V540H540Z" />
    ${tree(742, 322, 30)}${tree(760, 330, 22)}
  </g>
  <g class="fill-layer-5 ${CAST}">
    <path d="M540 436C640 384 724 396 806 424C886 452 968 396 1066 404C1130 408 1170 426 1240 418V540H540Z" />
    <rect x="880" y="388" width="44" height="50" rx="3" />
    <path d="M871 392L902 362L933 392Z" stroke-linejoin="round" class="stroke-layer-5 [stroke-width:6]" />
    <rect x="912" y="364" width="8" height="18" rx="2" />
    ${tree(690, 412, 52)}${tree(718, 414, 36)}${tree(1046, 406, 58)}${tree(1076, 410, 38)}
  </g>
  <rect x="895" y="400" width="14" height="16" rx="2.5" class="fill-brand" />
  ${sheet(1280, 600, blob(886, 300, 230, 154, 3), "fill-layer-4", CAST)}
  ${sheet(1280, 600, blob(882, 303, 270, 184, 7), "fill-layer-3", CAST)}
  ${sheet(1280, 600, blob(888, 298, 312, 216, 11), "fill-layer-2", CAST)}
  ${sheet(1280, 600, blob(884, 300, 356, 250, 5), "fill-paper", CAST)}
</svg>`;

/** A card's window: a small box of three layers with a scene in its innermost hole. */
const windowBox = (seed: number, label: string, scene: string) =>
  `<div class="overflow-hidden rounded-[20px]"><svg viewBox="0 0 320 200" role="img" aria-label="${label}" class="block w-full"><rect width="320" height="200" class="fill-deep" />${scene}${sheet(320, 200, blob(160, 102, 98, 64, seed), "fill-layer-4", SMALL_CAST)}${sheet(320, 200, blob(161, 100, 124, 80, seed + 4), "fill-layer-3", SMALL_CAST)}${sheet(320, 200, blob(159, 101, 150, 96, seed + 8), "fill-layer-2", SMALL_CAST)}</svg></div>`;

const whale = `<circle cx="216" cy="68" r="12" class="fill-brand" /><g class="fill-brand opacity-80">${stars(
  [
    [96, 70, 1.6],
    [130, 54, 1.4],
    [168, 64, 1.6],
  ],
)}</g><g class="${SMALL_CAST}"><path d="M102 112C110 84 174 78 202 104C210 95 221 91 232 95C229 104 222 113 212 119C190 135 122 134 102 112Z" class="fill-layer-6" /><path d="M148 80q-5 -13 -15 -13M152 80q5 -13 15 -13" class="fill-none stroke-layer-6 [stroke-linecap:round] [stroke-width:3.5]" /></g><circle cx="124" cy="105" r="2.6" class="fill-deep" /><path d="M40 126q15 -9 30 0t30 0t30 0t30 0t30 0t30 0t30 0t30 0V210H40Z" class="fill-layer-5 ${SMALL_CAST}" />`;

const lighthouse = `<path d="M170 73L268 40V110Z" class="fill-brand opacity-30" /><g class="fill-brand opacity-80">${stars(
  [
    [92, 62, 1.6],
    [118, 86, 1.4],
    [138, 52, 1.6],
  ],
)}</g><path d="M40 138q15 -8 30 0t30 0t30 0t30 0t30 0t30 0t30 0t30 0V210H40Z" class="fill-layer-6 ${SMALL_CAST}" /><g class="fill-layer-5 ${SMALL_CAST}"><path d="M70 170C96 132 136 126 154 138C178 124 226 134 262 170V210H70Z" /><path d="M150 140L156 82H172L178 140Z" /><rect x="153" y="64" width="22" height="18" rx="3" /><path d="M151 66L164 54L177 66Z" /></g><rect x="158" y="68" width="12" height="9" rx="2" class="fill-brand" />`;

const tent = `<circle cx="110" cy="66" r="11" class="fill-brand" /><g class="fill-brand opacity-80">${stars(
  [
    [150, 52, 1.6],
    [190, 70, 1.4],
    [222, 56, 1.6],
    [172, 84, 1.2],
  ],
)}</g><g class="fill-layer-6 ${SMALL_CAST}"><path d="M40 136C90 104 140 112 180 128C220 144 250 116 290 124V210H40Z" />${tree(226, 124, 26)}${tree(242, 128, 18)}</g><g class="fill-layer-5 ${SMALL_CAST}"><path d="M40 158C100 136 160 150 200 154C240 158 262 146 290 150V210H40Z" /><path d="M138 152L166 104L194 152Z" stroke-linejoin="round" class="stroke-layer-5 [stroke-width:4]" />${tree(104, 152, 40)}${tree(122, 154, 28)}</g><path d="M166 118L177 152H155Z" class="fill-brand" />`;

const story = (
  seed: number,
  label: string,
  scene: string,
  name: string,
  line: string,
  time: string,
  age: string,
) =>
  `<article class="rounded-[28px] bg-surface p-3 shadow-[0_16px_28px_-14px_var(--color-shade)]">${windowBox(seed, label, scene)}<div class="px-3 pt-4 pb-2"><h3 class="text-[22px] leading-tight font-extrabold">${name}</h3><p class="mt-1 text-[15px] leading-snug text-muted">${line}</p><div class="mt-4 flex flex-wrap items-center gap-2"><span class="rounded-full bg-paper px-3 py-1 text-[13px] font-bold whitespace-nowrap shadow-[inset_0_1px_3px_var(--color-shade)]">${time}</span><span class="rounded-full bg-paper px-3 py-1 text-[13px] font-bold whitespace-nowrap shadow-[inset_0_1px_3px_var(--color-shade)]">${age}</span><a class="ml-auto rounded-full bg-surface px-4 py-2 text-[14px] font-bold shadow-[0_6px_12px_-5px_var(--color-shade)]">Read</a></div></div></article>`;

const step = (time: string, name: string, note: string, now = false) =>
  `<li class="flex items-center gap-3 border-t border-line py-3 first:border-t-0"><span class="w-12 text-[15px] font-bold text-muted tabular-nums">${time}</span><span class="grid size-7 place-items-center rounded-full ${now ? "bg-brand shadow-[0_4px_8px_-3px_var(--color-shade)]" : "bg-paper shadow-[inset_0_1px_3px_var(--color-shade)]"}">${now ? `<i class="size-2 rounded-full bg-brand-ink"></i>` : ""}</span><span class="flex-1"><span class="block text-[17px] ${now ? "font-extrabold" : "font-medium"}">${name}</span><span class="block text-[14px] text-muted">${note}</span></span></li>`;

const toggle = (label: string, on: boolean) =>
  `<p class="flex items-center justify-between gap-4 text-[16px] font-medium"><span>${label}</span><span class="flex h-7 w-12 items-center rounded-full p-1 shadow-[inset_0_1px_3px_var(--color-shade)] ${on ? "justify-end bg-layer-4" : "bg-paper"}"><i class="size-5 rounded-full bg-surface shadow-[0_2px_4px_var(--color-shade)]"></i></span></p>`;

const sample = `<!doctype html>
<title>Tonight</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[17px] font-medium text-ink">
  <header data-name="Header" class="mx-auto flex max-w-[1312px] flex-wrap items-center gap-x-8 gap-y-2 px-6 py-5 lg:px-10">
    <p class="flex items-center gap-2.5 text-[22px] font-extrabold"><svg viewBox="0 0 32 32" class="size-8" aria-hidden="true"><circle cx="16" cy="16" r="16" class="fill-layer-3" /><circle cx="17" cy="17" r="11.5" class="fill-layer-5" /><circle cx="18" cy="18" r="7" class="fill-brand" /></svg>Tuckaway</p>
    <nav class="flex flex-wrap gap-x-7 text-[15px] font-bold text-muted"><a class="text-ink">Tonight</a><a>Shelf</a><a>Routines</a><a>For grown-ups</a></nav>
    <a class="ml-auto rounded-full bg-surface px-5 py-2.5 text-[15px] font-bold shadow-[0_8px_16px_-8px_var(--color-shade)]">Mira's shelf</a>
  </header>

  <section data-name="Hero" class="mx-auto max-w-[1312px] px-4 lg:px-8">
    <div class="rounded-[36px] bg-surface p-3 shadow-[0_30px_60px_-28px_var(--color-shade)] lg:rounded-[48px] lg:p-4">
      <div class="relative overflow-hidden rounded-[26px] bg-paper lg:rounded-[34px]">
        <div data-name="Hero words" class="relative z-10 p-7 pb-2 lg:absolute lg:top-1/2 lg:left-16 lg:w-[25.5rem] lg:-translate-y-1/2 lg:p-0">
          <p class="text-[14px] font-bold text-muted">Wednesday, lights low at eight</p>
          <h1 class="mt-3 text-[40px] leading-[1.06] font-extrabold tracking-[-0.01em] lg:text-[60px]">Stories that nod off before you.</h1>
          <p class="mt-5 max-w-[22rem] leading-relaxed text-muted">One slow story a night, read aloud or together, and a room that dims a little with every page.</p>
          <p class="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3"><a class="rounded-full bg-brand px-6 py-3.5 text-[16px] font-extrabold text-brand-ink shadow-[0_10px_18px_-8px_var(--color-shade)]">Start tonight's story</a><a class="text-[15px] font-bold underline decoration-2 underline-offset-4">How a night goes</a></p>
        </div>
        <div class="relative h-[300px] lg:h-auto">${hero}</div>
        <div class="pointer-events-none absolute inset-0 rounded-[26px] shadow-[inset_0_10px_26px_var(--color-shade)] lg:rounded-[34px]"></div>
      </div>
    </div>
  </section>

  <section data-name="Stories" class="mx-auto max-w-[1312px] px-6 pt-16 lg:px-10">
    <div class="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
      <h2 class="text-[32px] leading-tight font-extrabold lg:text-[40px]">Three for tonight</h2>
      <p class="text-[15px] text-muted">Picked for Mira, who is five and likes the sea.</p>
    </div>
    <div class="mt-7 grid gap-7 md:grid-cols-3">
      ${story(2, "A whale under a small moon, half in the sea", whale, "The whale who hummed", "She hums the tide in, and the harbour's boats lie down one by one.", "12 minutes", "Ages 4 and up")}
      ${story(6, "A lighthouse on a rock, its lamp lit, a beam over the sea", lighthouse, "The lighthouse keeper's cat", "Ben climbs ninety steps to wind the lamp. The cat has other plans.", "9 minutes", "Ages 3 and up")}
      ${story(9, "A tent with a lit door under pines and a moon", tent, "The tent on Fernwood hill", "Juno counts owls from her sleeping bag and never gets past seven.", "15 minutes", "Ages 5 and up")}
    </div>
  </section>

  <section data-name="Wind down" class="mx-auto grid max-w-[1312px] gap-7 px-6 pt-16 pb-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:px-10">
    <article data-name="Routine" class="rounded-[28px] bg-surface p-7 shadow-[0_16px_28px_-14px_var(--color-shade)] lg:p-9">
      <p class="text-[13px] font-bold text-muted">Tonight's routine</p>
      <h2 class="mt-1 text-[28px] leading-tight font-extrabold">Forty minutes from bath to dark</h2>
      <ol class="mt-5">
        ${step("19:20", "Bath and teeth", "The app stays quiet until you tap it")}
        ${step("19:40", "The whale who hummed", "Twelve minutes, Ana reads", true)}
        ${step("19:55", "Three slow breaths", "The moon on the screen grows and shrinks")}
        ${step("20:00", "Lights low", "The screen goes dark by itself")}
      </ol>
    </article>
    <form data-name="Sleep timer" class="rounded-[28px] bg-surface p-7 shadow-[0_16px_28px_-14px_var(--color-shade)] lg:p-9">
      <p class="text-[13px] font-bold text-muted">Sleep timer</p>
      <p class="mt-1 flex items-baseline justify-between"><span class="text-[28px] leading-tight font-extrabold">Dark in</span><span class="text-[44px] leading-none font-extrabold tabular-nums">20 <span class="text-[18px] font-bold text-muted">min</span></span></p>
      <div class="relative mt-6 h-4 rounded-full bg-paper shadow-[inset_0_2px_4px_var(--color-shade)]" role="slider" aria-label="Minutes until dark" aria-valuenow="20" aria-valuemin="5" aria-valuemax="45"><i class="absolute inset-y-0 left-0 w-[42%] rounded-full bg-layer-4"></i><i class="absolute top-1/2 left-[42%] size-8 -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface shadow-[0_5px_10px_-2px_var(--color-shade)]"></i></div>
      <p class="mt-3 flex justify-between text-[13px] font-bold text-muted"><span>5</span><span>15</span><span>25</span><span>35</span><span>45</span></p>
      <label class="mt-6 block text-[13px] font-bold text-muted">Who is listening<span class="mt-1.5 flex h-12 items-center rounded-2xl bg-paper px-4 text-[17px] font-medium text-ink shadow-[inset_0_2px_4px_var(--color-shade)]">Mira</span></label>
      <div class="mt-6 grid gap-3.5">
        ${toggle("Dim the screen with every page", true)}
        ${toggle("Read aloud in Ana's voice", true)}
        ${toggle("Ring a bell at the end", false)}
      </div>
    </form>
  </section>

  <footer data-name="Footer">
    <p class="mx-auto flex max-w-[1312px] flex-wrap justify-between gap-x-8 gap-y-1 px-6 pb-6 text-[14px] text-muted lg:px-10"><span>Tuckaway, made slowly in Fernwood</span><span>No ads, no streaks, no bright colours after seven</span></p>
    <svg viewBox="0 0 1440 220" preserveAspectRatio="none" aria-hidden="true" class="block h-[130px] w-full lg:h-[220px]">
      <rect width="1440" height="220" class="fill-layer-5" />
      <path d="M0 -60H1440V150C1200 190 1000 120 760 160C520 200 300 130 0 170Z" class="fill-layer-4 ${CAST}" />
      <path d="M0 -60H1440V104C1180 140 980 70 720 112C460 154 260 90 0 124Z" class="fill-layer-3 ${CAST}" />
      <path d="M0 -60H1440V60C1160 96 940 30 700 66C440 104 240 44 0 80Z" class="fill-layer-2 ${CAST}" />
      <path d="M0 -60H1440V18C1140 54 900 -8 680 24C420 60 220 4 0 36Z" class="fill-paper ${CAST}" />
    </svg>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
