import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Albert+Sans:wght@400;500;600;700&family=Doto:wght@700;900&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.875 0.013 85);
  --color-surface: oklch(0.945 0.012 90);
  --color-ink: oklch(0.26 0.01 70);
  --color-muted: oklch(0.43 0.012 75);
  --color-line: oklch(0.78 0.013 85);
  --color-brand: oklch(0.67 0.19 45);
  --color-brand-ink: oklch(0.2 0.02 60);
  --color-well: oklch(0.84 0.014 85);
  --color-knob: oklch(0.29 0.008 70);
  --color-knob-top: oklch(0.36 0.008 70);
  --color-knob-ink: oklch(0.93 0.01 90);
  --color-lcd: oklch(0.79 0.05 122);
  --color-lcd-ink: oklch(0.25 0.035 140);
  --color-grille: oklch(0.3 0.01 70);
  --font-display: "Albert Sans", system-ui, sans-serif;
  --font-body: "Albert Sans", system-ui, sans-serif;
  --font-mono: "Doto", ui-monospace, monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.15 0.004 260);
  --color-surface: oklch(0.215 0.005 260);
  --color-ink: oklch(0.93 0.006 90);
  --color-muted: oklch(0.72 0.008 90);
  --color-line: oklch(0.34 0.006 260);
  --color-brand: oklch(0.73 0.18 50);
  --color-brand-ink: oklch(0.18 0.02 60);
  --color-well: oklch(0.12 0.004 260);
  --color-knob: oklch(0.7 0.006 90);
  --color-knob-top: oklch(0.82 0.005 90);
  --color-knob-ink: oklch(0.2 0.01 70);
  --color-lcd: oklch(0.84 0.075 122);
  --color-lcd-ink: oklch(0.24 0.04 140);
  --color-grille: oklch(0.07 0.004 260);
}
`;

const guidance = `Do
- The page is an instrument's front: modules are faceplates (surface on paper, rounded-[14px], a 1 px line edge, a light top edge and one soft shadow under), a slotted screw in each corner of the main one.
- Every setting is a control you could turn or flip: a round knob for a range, a toggle for on and off, a slide switch for one of a few, a row of keys for presets. A plain text field only where words are typed.
- The signature is the knob with its printed scale: a dark knurled cap (aluminium in the dark theme), an orange pointer, ticks from seven to five o'clock and the figures printed outside them. One large knob (260 to 300 px) for the thing the page is about, small ones (120 to 150 px) for the rest.
- Labels are engraved: 11 px, weight 600, uppercase, 0.16em tracking, muted, centred under their control. Headings stay small and plain (20 to 28 px, weight 500).
- Read-outs sit in an LCD window (lcd ground, lcd-ink, an inset shadow) in the dot-matrix face, 64 to 96 px for the one figure, with its unit small beside it; its decimal point and colon are drawn as small lcd-ink squares, never typed (the dot face's own are ornaments). Figures elsewhere are tabular in the sans.
- Orange is the signal only: a pointer, a lit LED (with its glow), the level of a meter. Never orange text, never an orange button.
- Recesses (grilles, switch tracks, wells) use well with an inset shadow; raised parts (keys, knobs) a 2 px hard edge under plus a short soft shadow. A pressed key loses its edge and sits 2 px lower with its LED lit.
- Working pages: a form is a faceplate of labelled controls in a 3 or 4 column grid, text fields as LCD windows; a table is a faceplate with engraved column heads, 1 px line rules and an LED in the first column for the live row; a dashboard is LCD read-outs over knobs; page titles stay under 32 px.
Never
- Glass blur, glow behind panels, gradients across a panel, or same-colour embossing where nothing has an edge.
- Icons where an engraved word fits, pill buttons, or a second accent colour.`;

const engraved = "text-[11px] font-semibold tracking-[0.16em] text-muted uppercase";

const at = (radius: number, degrees: number): readonly [string, string] => {
  const turn = (degrees * Math.PI) / 180;
  return [(100 + radius * Math.sin(turn)).toFixed(1), (100 - radius * Math.cos(turn)).toFixed(1)];
};

/**
 * A knob with its printed scale: `marks` stand at the long ticks from seven to five o'clock,
 * `between` short ticks stand between each two, the pointer at `value` (0 to 1) of the sweep.
 */
const knob = (
  marks: ReadonlyArray<string>,
  between: number,
  value: number,
  type: number,
  size: string,
) => {
  const steps = (marks.length - 1) * (between + 1);
  const ticks: string[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const long = step % (between + 1) === 0;
    const degrees = -135 + (270 * step) / steps;
    const [x1, y1] = at(long ? 62 : 65, degrees);
    const [x2, y2] = at(72, degrees);
    ticks.push(`M${x1} ${y1}L${x2} ${y2}`);
  }
  const labels = marks
    .map((mark, index) => {
      const [x, y] = at(87, -135 + (270 * index) / (marks.length - 1));
      return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="${type}" class="fill-ink font-semibold">${mark}</text>`;
    })
    .join("");
  const pointer = -135 + 270 * value;
  return `<svg viewBox="0 0 200 176" class="${size}" aria-hidden="true"><path d="${ticks.join("")}" class="stroke-ink" stroke-width="1.6" stroke-linecap="round"/>${labels}<g class="drop-shadow-[0_5px_4px_oklch(0_0_0/0.35)]"><circle cx="100" cy="100" r="54" class="fill-knob"/></g><circle cx="100" cy="100" r="51.5" fill="none" class="stroke-knob-top" stroke-width="4" stroke-dasharray="1.6 2.4"/><circle cx="100" cy="100" r="43" class="fill-knob-top"/><circle cx="100" cy="100" r="43" fill="none" class="stroke-knob" stroke-width="1"/><path d="M66 82A38 38 0 0 1 118 66.500" fill="none" class="stroke-knob-ink/25" stroke-width="1.500" stroke-linecap="round"/><g transform="rotate(${pointer.toFixed(1)} 100 100)"><path d="M100 60V84" class="stroke-brand" stroke-width="5" stroke-linecap="round"/></g></svg>`;
};

const dial = (label: string, picture: string) =>
  `<div class="flex flex-col items-center gap-1">${picture}<span class="${engraved}">${label}</span></div>`;

const led = (on: boolean) =>
  `<i class="block size-2 rounded-full ${on ? "bg-brand shadow-[0_0_7px_1px_var(--color-brand)]" : "bg-well shadow-[inset_0_1px_1px_oklch(0_0_0/0.4)]"}"></i>`;

const key = (face: string, label: string, on = false) =>
  `<div class="flex min-w-0 flex-col items-center gap-2">${led(on)}<span class="grid h-11 w-full place-items-center rounded-[5px] border border-line bg-surface text-[17px] font-semibold tabular-nums ${on ? "translate-y-[2px] shadow-[inset_0_1px_2px_oklch(0_0_0/0.25)]" : "shadow-[0_2px_0_var(--color-line),0_5px_6px_-3px_oklch(0_0_0/0.35)]"}">${face}</span>${label === "" ? "" : `<span class="${engraved} max-w-full truncate">${label}</span>`}</div>`;

const toggle = (label: string, on: boolean) =>
  `<div class="flex flex-col items-center gap-2"><span class="relative block h-7 w-[52px] rounded-full bg-well shadow-[inset_0_1px_3px_oklch(0_0_0/0.4)]"><i class="absolute top-1 ${on ? "right-1" : "left-1"} block size-5 rounded-full bg-knob shadow-[0_1px_2px_oklch(0_0_0/0.45)]"></i></span><span class="flex items-center gap-2 ${engraved}">${led(on)}${label}</span></div>`;

const slide = (choices: ReadonlyArray<string>, picked: number) =>
  `<div><div class="relative h-8 rounded-[5px] bg-well shadow-[inset_0_1px_3px_oklch(0_0_0/0.4)]"><i class="absolute top-1 bottom-1 block rounded-[3px] bg-knob bg-[image:repeating-linear-gradient(90deg,transparent_0_5px,var(--color-knob-top)_5px_7px)] bg-[size:auto] shadow-[0_1px_2px_oklch(0_0_0/0.45)] ${["left-[4px]", "left-[calc(25%+2px)]", "left-[calc(50%+1px)]", "left-[calc(75%-1px)]"][picked] ?? "left-[4px]"} w-[calc(25%-5px)]"></i></div><div class="mt-2 grid grid-cols-4 text-center ${engraved}">${choices.map((choice, index) => `<span class="${index === picked ? "text-ink" : ""}">${choice}</span>`).join("")}</div></div>`;

const bars = (level: number, tone = "bg-lcd-ink") =>
  `<span class="flex items-end gap-[3px]" aria-hidden="true">${[6, 9, 12, 15, 18].map((height, index) => `<i class="block w-[4px] h-[${height}px] ${index < level ? tone : `${tone} opacity-25`}"></i>`).join("")}</span>`;

const screw = (place: string) =>
  `<i class="absolute ${place} block size-3 rounded-full bg-well bg-[image:linear-gradient(40deg,transparent_42%,var(--color-muted)_42%_58%,transparent_58%)] shadow-[inset_0_1px_1px_oklch(0_0_0/0.35)]" aria-hidden="true"></i>`;

const plate =
  "rounded-[14px] border border-line bg-surface shadow-[inset_0_1px_0_oklch(1_0_0/0.5),0_16px_24px_-18px_oklch(0_0_0/0.45)] dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.08),0_16px_24px_-14px_oklch(0_0_0/0.9)]";

const window_ =
  "rounded-[6px] bg-lcd text-lcd-ink shadow-[inset_0_2px_5px_oklch(0_0_0/0.4),0_1px_0_oklch(1_0_0/0.35)] dark:shadow-[inset_0_2px_5px_oklch(0_0_0/0.4),0_0_18px_-4px_var(--color-lcd)]";

const preset = (
  number: string,
  station: string,
  what: string,
  frequency: string,
  band: string,
  level: number,
  on = false,
) =>
  `<li class="grid grid-cols-[0.75rem_2rem_1fr_auto] items-center gap-x-3 border-b border-line py-3 last:border-b-0 sm:grid-cols-[0.75rem_2rem_1fr_5.5rem_3rem_2.5rem]">${led(on)}<span class="grid h-8 place-items-center rounded-[4px] border border-line text-[14px] font-semibold shadow-[0_2px_0_var(--color-line)]">${number}</span><span class="min-w-0"><span class="block truncate text-[16px] font-medium">${station}</span><span class="block truncate text-[13px] text-muted">${what}</span></span><span class="text-right text-[16px] tabular-nums">${frequency}</span><span class="hidden ${engraved} sm:block">${band}</span><span class="hidden justify-self-end sm:block">${bars(level, "bg-ink")}</span></li>`;

const sample = `<!doctype html>
<title>Kitchen radio</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="mx-auto flex max-w-[1296px] flex-wrap items-end justify-between gap-x-10 gap-y-4 px-5 pt-8 pb-6 lg:px-10">
    <div><p class="${engraved}">Fernwood · Model R-2</p><h1 class="mt-1 text-[28px] leading-tight font-medium">Kitchen radio</h1></div>
    <nav class="flex flex-wrap items-center gap-x-7 gap-y-2 ${engraved}"><a class="border-b-2 border-ink pb-1 text-ink">Radio</a><a class="pb-1">Presets</a><a class="pb-1">Alarm</a><a class="pb-1">Manual</a></nav>
  </header>
  <main class="mx-auto flex max-w-[1296px] flex-col gap-6 px-5 pb-16 lg:px-10">
    <section data-name="Front" class="relative grid grid-cols-[minmax(0,1fr)] gap-8 p-6 sm:p-9 lg:grid-cols-[17rem_minmax(0,1fr)_21rem] lg:gap-10 ${plate}">
      ${screw("top-3 left-3")}${screw("top-3 right-3")}${screw("bottom-3 left-3")}${screw("right-3 bottom-3")}
      <div data-name="Speaker" class="flex flex-col gap-4">
        <div class="min-h-40 flex-1 rounded-[8px] bg-[image:radial-gradient(circle,var(--color-grille)_1.8px,transparent_2.4px)] bg-[size:10px_10px] [background-repeat:round]" aria-hidden="true"></div>
        <div class="flex items-center justify-between gap-4">${toggle("Power", true)}<p class="text-right ${engraved}">Mono 3 in<br />12 W</p></div>
      </div>
      <div data-name="Display and keys" class="flex min-w-0 flex-col gap-7">
        <div class="flex flex-col gap-3 px-5 py-4 ${window_}">
          <div class="flex items-center justify-between text-[12px] font-semibold tracking-[0.14em] uppercase"><span>FM · Stereo</span><span class="flex items-center gap-3">${bars(4)}<span class="tabular-nums">10:42</span></span></div>
          <p class="flex items-baseline gap-3 font-mono leading-none font-black"><span class="flex items-end text-[54px] sm:text-[96px]"><span>94</span><i class="mx-[0.08em] mb-[0.14em] block size-[0.1em] bg-current"></i><span>70</span></span><span class="text-[18px] sm:text-[28px]">MHz</span></p>
          <p class="truncate border-t border-lcd-ink/30 pt-2.5 text-[15px] font-semibold">Low Tide FM · The Harbour Hour with Ana</p>
        </div>
        <div class="flex flex-wrap items-end justify-between gap-x-10 gap-y-5"><div class="min-w-[12rem] max-w-xs flex-1"><p class="mb-2.5 ${engraved}">Band</p>${slide(["FM", "DAB", "BT", "AUX"], 0)}</div><div class="flex gap-7">${toggle("Stereo", true)}${toggle("Loud", false)}</div></div>
        <div><p class="mb-2.5 ${engraved}">Presets</p><div class="grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-6">${key("1", "Tide", true)}${key("2", "Fen")}${key("3", "Kettle")}${key("4", "Night")}${key("5", "World")}${key("6", "Empty")}</div></div>
      </div>
      <div data-name="Knobs" class="flex flex-col items-center gap-3">
        ${dial("Tuning · MHz", knob(["88", "92", "96", "100", "104", "108"], 3, 0.335, 12, "w-[230px] sm:w-[260px] lg:w-[300px]"))}
        <div class="flex gap-3 sm:gap-6">${dial("Volume", knob(["0", "", "", "", "", "10"], 1, 0.42, 19, "w-[112px] sm:w-[132px]"))}${dial("Tone", knob(["−", "", "0", "", "+"], 1, 0.62, 21, "w-[112px] sm:w-[132px]"))}</div>
      </div>
    </section>
    <div class="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <section data-name="Presets" class="p-6 sm:p-7 ${plate}">
        <div class="flex items-baseline justify-between gap-4"><h2 class="text-[20px] font-medium">Stored stations</h2><p class="${engraved}">5 of 6 keys</p></div>
        <ul class="mt-3 border-t border-ink">
          ${preset("1", "Low Tide FM", "The Harbour Hour until 11:00", "94.70", "FM", 4, true)}
          ${preset("2", "Fen FM", "Farming news, then the tide tables", "101.20", "FM", 3)}
          ${preset("3", "Kettle", "Talk and old jazz, no adverts", "11C", "DAB", 5)}
          ${preset("4", "Night Desk", "Off air until 22:00", "12A", "DAB", 5)}
          ${preset("5", "World", "News on the hour", "96.40", "FM", 2)}
        </ul>
        <div class="mt-5 flex flex-wrap items-center gap-4"><a class="rounded-[5px] border border-line bg-surface px-5 py-2.5 text-[14px] font-semibold shadow-[0_2px_0_var(--color-line),0_5px_6px_-3px_oklch(0_0_0/0.35)]">Store 94.70 on key 6</a><p class="text-[14px] text-muted">Hold a key for two seconds on the radio to do the same.</p></div>
      </section>
      <section data-name="Alarm and sleep" class="flex flex-col gap-6 p-6 sm:p-7 ${plate}">
        <div class="flex items-baseline justify-between gap-4"><h2 class="text-[20px] font-medium">Wake and sleep</h2><p class="${engraved}">Next · Thu 06:45</p></div>
        <div class="grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center">
          <div class="flex flex-col gap-4">
            <p class="flex items-baseline justify-between gap-3 px-4 py-3 font-mono leading-none font-black ${window_}"><span class="flex items-center text-[48px]"><span>06</span><i class="mx-[0.1em] flex flex-col gap-[0.16em]"><b class="block size-[0.1em] bg-current"></b><b class="block size-[0.1em] bg-current"></b></i><span>45</span></span><span class="text-[18px]">Radio</span></p>
            <div class="grid grid-cols-7 gap-1.5">${key("M", "", true)}${key("T", "", true)}${key("W", "", true)}${key("T", "", true)}${key("F", "", true)}${key("S", "")}${key("S", "")}</div>
          </div>
          ${dial("Sleep · min", knob(["0", "15", "30", "45", "60", "90"], 2, 0.4, 17, "w-[160px]"))}
        </div>
        <div class="flex flex-wrap items-start justify-between gap-5 border-t border-line pt-5">${toggle("Alarm", true)}${toggle("Rise slowly", true)}${toggle("Snooze", false)}${toggle("Light", false)}</div>
        <div class="mt-auto flex items-center gap-4"><span class="${engraved}">Wake level</span><span class="flex flex-1 gap-1" aria-hidden="true">${Array.from({ length: 16 }, (_, index) => `<i class="block h-3 flex-1 rounded-[1px] ${index < 9 ? "bg-brand" : "bg-well shadow-[inset_0_1px_1px_oklch(0_0_0/0.3)]"}"></i>`).join("")}</span><span class="text-[14px] font-semibold tabular-nums">9 of 16</span></div>
      </section>
    </div>
    <footer data-name="Rating plate" class="flex flex-wrap items-center justify-between gap-x-10 gap-y-2 px-2 ${engraved}"><p>Fernwood Radio Works · Made to be mended</p><p>R-2 · 230 V ~ 50 Hz · 12 W · No. 004 318</p></footer>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
