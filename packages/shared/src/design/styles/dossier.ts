import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Libertinus+Mono&family=Antonio:wght@700&family=Nothing+You+Could+Do&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.8 0.022 165);
  --color-surface: oklch(0.86 0.018 165);
  --color-ink: oklch(0.2 0.012 70);
  --color-muted: oklch(0.36 0.015 100);
  --color-line: oklch(0.62 0.02 150);
  --color-brand: oklch(0.47 0.18 27);
  --color-brand-ink: oklch(0.97 0.012 90);
  --color-lamp: oklch(0.84 0.02 165);
  --color-manila: oklch(0.84 0.085 86);
  --color-manila-deep: oklch(0.74 0.09 80);
  --color-manila-ink: oklch(0.24 0.03 70);
  --color-page: oklch(0.965 0.014 92);
  --color-page-ink: oklch(0.2 0.012 70);
  --color-page-muted: oklch(0.42 0.015 80);
  --color-page-line: oklch(0.76 0.02 85);
  --color-stamp: oklch(0.48 0.19 27);
  --color-stamp-blue: oklch(0.36 0.075 265);
  --color-redact: oklch(0.14 0.005 60);
  --color-clip: oklch(0.62 0.01 240);
  --font-display: "Libertinus Mono", "Courier New", monospace;
  --font-body: "Libertinus Mono", "Courier New", monospace;
  --font-stamp: "Antonio", "Arial Narrow", sans-serif;
  --font-hand: "Nothing You Could Do", cursive;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.16 0.012 160);
  --color-surface: oklch(0.22 0.014 160);
  --color-ink: oklch(0.9 0.025 88);
  --color-muted: oklch(0.72 0.025 88);
  --color-line: oklch(0.36 0.015 150);
  --color-brand: oklch(0.65 0.18 27);
  --color-brand-ink: oklch(0.15 0.01 60);
  --color-lamp: oklch(0.36 0.04 85);
  --color-manila: oklch(0.6 0.075 84);
  --color-manila-deep: oklch(0.49 0.07 80);
  --color-manila-ink: oklch(0.15 0.02 70);
  --color-page: oklch(0.8 0.04 88);
  --color-page-ink: oklch(0.18 0.012 70);
  --color-page-muted: oklch(0.35 0.02 80);
  --color-page-line: oklch(0.62 0.035 85);
  --color-stamp: oklch(0.39 0.17 27);
  --color-stamp-blue: oklch(0.3 0.075 265);
  --color-redact: oklch(0.11 0.005 60);
  --color-clip: oklch(0.5 0.01 240);
}
`;

const guidance = `Do
- A case file on a desk: the body is the desk (bg-paper), a manila folder (bg-manila, text-manila-ink) with a labelled tab lies on it, and everything read is a typed sheet (bg-page, text-page-ink) lying in or beside the folder, turned by half a degree to two degrees, with a hard 2 px shadow.
- One typewriter face for everything typed, 15 px on a 1.65 line, about 56 characters to a line. No bold: emphasis is capitals with 0.18em spacing, an underline, or a word struck twice (a 0.6 px text-shadow of its own colour). A few words sit a little faint (opacity 75 %), as a ribbon leaves them.
- The signature: black redaction bars (bg-redact) over a name or a date inside typed sentences, and a rubber stamp turned 4 to 8 degrees: condensed bold capitals in a double frame, red for a status (text-stamp), blue-black for a date or a registry mark (text-stamp-blue).
- Sheets carry their furniture: two punched holes at the head, a file number and "Sheet 1 of 9" typed top right, numbered paragraphs, a signature in the pen hand over a typed name.
- Evidence is paper-clipped: a drawn black-and-white photograph with grain and a white border, a typed caption under it; a routing slip with pen initials.
- Section tabs stand down the folder's right edge with their words set vertically; the open one is page white.
- The dark theme is the same file under a desk lamp: the desk near black with a warm pool of light, manila and sheets dimmed warm, their text still dark.
- Working pages: a form is a printed form (a grid of 1 px boxes that share their rules, an 11 px capital label in each box's corner, the typed answer below it, one red button); a table is a typed register (capital headings over a double rule, hairlines between rows, a small stamp in the status column); a dashboard is a cover sheet of typed figures with units; headings never exceed 22 px.
Never
- Rounded cards, soft shadows, colour fills other than manila, a second typeface for text, more than two stamps on a sheet, or redaction bars as decoration where no word would stand.`;

const faint = (text: string) => `<span class="opacity-75">${text}</span>`;
const heavy = (text: string) => `<span class="[text-shadow:0.6px_0_0_currentColor]">${text}</span>`;
/** A word blacked out: a bar as wide as the letters it covers. */
const redact = (letters: number) =>
  `<span role="img" aria-label="struck out" class="mx-[0.2ch] inline-block h-[1.1em] w-[${letters}ch] translate-y-[0.2em] bg-redact"></span>`;

const stamp = (lines: ReadonlyArray<string>, tone: "stamp" | "stamp-blue", classes: string) =>
  `<p class="w-fit border-[3px] border-${tone} p-[3px] font-stamp font-bold text-${tone} uppercase opacity-90 mix-blend-multiply ${classes}"><span class="block border border-${tone} px-3 py-1.5 text-center">${lines.map((line, index) => `<span class="block ${index === 0 ? "text-[28px] leading-none tracking-[0.1em]" : "mt-1 text-[24px] leading-none tracking-[0.08em]"}">${line}</span>`).join("")}</span></p>`;

const mark = (word: string, tone: "stamp" | "stamp-blue") =>
  `<span class="inline-block -rotate-3 border-2 border-${tone} px-1.5 pt-px font-stamp text-[13px] leading-[1.25] font-bold tracking-[0.12em] text-${tone} uppercase">${word}</span>`;

/** The two punched holes at a sheet's head: what lies under the sheet shows through them. */
const holes = (under: "manila-deep" | "paper") =>
  `<div class="absolute top-3 left-1/2 flex -translate-x-1/2 gap-20" aria-hidden="true"><i class="size-3.5 rounded-full bg-${under}"></i><i class="size-3.5 rounded-full bg-${under}"></i></div>`;

const sheet = "relative bg-page text-page-ink shadow-[2px_3px_0_oklch(0.2_0.02_70/0.22)]";

const photograph = `<svg viewBox="0 0 400 290" class="block w-full" role="img" aria-label="The lighter aground off the quay, a dark lamp post on the wall">
  <defs><filter id="dossier-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" /><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  1.1 0 0 0 -0.25" /></filter></defs>
  <rect width="400" height="290" class="fill-page" /><rect width="400" height="290" class="fill-page-ink/25" />
  <path d="M0 0h400v70c-60 14-140 20-220 12S60 60 0 76z" class="fill-page/40" />
  <path d="M0 132c50-8 96-4 150-10s110-18 250-12v22H0z" class="fill-page-ink/35" />
  <path d="M250 112l8-26h6l4 26M300 110l5-34h5l5 34" class="fill-page-ink/45" />
  <rect y="132" width="400" height="158" class="fill-page-ink/55" />
  <path d="M0 170c40 4 80-6 120 0s70 8 120 2 100-8 160 0M30 214c50 6 90-6 150 0s120 6 220-4M0 252c70 8 140-8 220 0s110 4 180-2" class="fill-none stroke-page/30" stroke-width="2" />
  <g transform="rotate(-7 250 190)"><path d="M150 170h200l-16 38H170z" class="fill-page-ink/90" /><rect x="286" y="146" width="38" height="24" class="fill-page-ink/80" /><rect x="294" y="152" width="8" height="8" class="fill-page/50" /><path d="M170 170v-8h96v8" class="fill-page-ink/70" /><path d="M150 170l-10-4" class="stroke-page-ink/90" stroke-width="3" /></g>
  <path d="M150 196c-30 24-60 22-98 12" class="fill-none stroke-page-ink/80" stroke-width="1.5" />
  <path d="M0 118h78v172H0z" class="fill-page-ink/85" /><path d="M0 112h86v10H0z" class="fill-page-ink/70" />
  <path d="M30 112V94h10v18M58 112V98h9v14" class="fill-page-ink/90" />
  <path d="M46 112V36h4v76M48 38h22v-4H48z" class="fill-page-ink/90" /><path d="M62 38h14l-3 12H65z" class="fill-page-ink/75" />
  <path d="M96 20l40 22M330 250l44 16M210 60l6 30" class="stroke-page/50" stroke-width="1" />
  <rect width="400" height="290" filter="url(#dossier-grain)" />
</svg>`;

const clip = `<svg viewBox="0 0 30 74" class="absolute -top-7 left-9 z-10 h-[74px] w-[30px] rotate-[7deg]" aria-hidden="true"><path d="M9 22v32a6 6 0 0 0 12 0V14a9 9 0 0 0-18 0v44" class="fill-none stroke-clip" stroke-width="3" stroke-linecap="round" /></svg>`;

const route = (to: string, initials: string, date: string) =>
  `<tr class="border-t border-page-line"><td class="py-1.5 pr-3">${to}</td><td class="py-1.5 pr-3 font-hand text-[19px] leading-none text-stamp-blue">${initials}</td><td class="py-1.5 text-right">${date}</td></tr>`;

const box = (label: string, answer: string, classes = "") =>
  `<div class="border-r border-b border-page-ink px-3 pt-1.5 pb-2 ${classes}"><p class="text-[11px] tracking-[0.08em] text-page-muted uppercase">${label}</p><p class="mt-0.5 text-[15px] leading-[1.55]">${answer}</p></div>`;

const exhibit = (letter: string, what: string, held: string, status: string) =>
  `<tr class="border-t border-page-line align-top"><td class="py-2 pr-3">${letter}</td><td class="py-2 pr-3">${what}</td><td class="hidden py-2 pr-3 sm:table-cell">${held}</td><td class="py-2 text-right">${status}</td></tr>`;

const field = (label: string, value: string) =>
  `<label class="grid gap-1 text-[11px] tracking-[0.08em] text-page-muted uppercase">${label}<input class="border border-page-ink bg-page px-3 py-2 text-[15px] tracking-normal text-page-ink normal-case" value="${value}" /></label>`;

const tabs: ReadonlyArray<readonly [string, boolean]> = [
  ["Summary", true],
  ["Statements", false],
  ["Exhibits", false],
  ["Routing", false],
];

const sample = `<!doctype html>
<title>File</title>
<meta name="viewport" content="width=1440" />
<body class="relative isolate bg-paper font-body text-ink">
  <div class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[1100px] bg-radial-[at_42%_40%] from-lamp to-paper to-70%" aria-hidden="true"></div>
  <header data-name="Header" class="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 pt-6 pb-5 text-[14px]">
    <p class="tracking-[0.18em] uppercase">${heavy("Fernwood Harbour Board")} <span class="text-muted">· Registry of files</span></p>
    <nav class="flex flex-wrap items-center gap-x-6 gap-y-2"><a class="underline underline-offset-4">Files</a><a>Index</a><a>Requests</a><a>Rules of the room</a><a class="bg-brand px-4 py-2 text-brand-ink">Request this file</a></nav>
  </header>
  <main class="mx-auto max-w-[1280px] px-4 pb-16">
    <section data-name="Folder">
      <div class="flex flex-wrap items-end justify-between gap-x-6">
        <div class="rounded-t-md bg-manila px-4 pt-2.5 pb-1.5"><p class="border border-page-line bg-page px-3 py-1 text-[14px] tracking-[0.06em] text-page-ink uppercase">HB/61/114 · Loss of the lighter ${heavy("Mira")}</p></div>
        <p class="hidden pb-2 text-[13px] text-muted md:block">File 114 of 312 · opened 6 Nov 1961 · closed 2 Feb 1962</p>
      </div>
      <div class="relative rounded-tr-md rounded-b-md bg-manila text-manila-ink shadow-[3px_4px_0_oklch(0.2_0.02_70/0.25)]">
        <ul class="flex flex-wrap gap-1 px-4 pt-3 lg:absolute lg:top-10 lg:left-full lg:flex-col lg:flex-nowrap lg:p-0">
          ${tabs.map(([name, open]) => `<li class="rounded-t-md px-2 py-1 font-stamp text-[13px] font-bold tracking-[0.1em] uppercase lg:tracking-[0.14em] lg:rounded-t-none lg:rounded-r-md lg:px-1.5 lg:py-4 lg:[writing-mode:vertical-rl] ${open ? "border border-page bg-page text-page-ink" : "border border-manila-deep bg-manila text-manila-ink"}">${name}</li>`).join("")}
        </ul>
        <div class="grid lg:grid-cols-2">
          <div data-name="Typed sheet" class="p-4 sm:p-7">
            <article class="${sheet} -rotate-[0.5deg] px-5 pt-10 pb-7 text-[15px] leading-[1.65] sm:px-10">
              ${holes("manila-deep")}
              <p class="text-[13px] text-page-muted">HB/61/114 · Sheet 1 of 9</p>
              <h1 class="mt-6 text-[19px] leading-snug tracking-[0.2em] uppercase"><span class="underline decoration-1 underline-offset-[5px]">${heavy("Incident review")}</span></h1>
              <dl class="mt-4 grid grid-cols-[auto_1fr] gap-x-4">
                <dt class="tracking-[0.08em] uppercase">Subject</dt><dd>Loss of the lighter MIRA off the north quay</dd>
                <dt class="tracking-[0.08em] uppercase">Date</dt><dd>Friday 3 November 1961, about 21.40 hrs</dd>
                <dt class="tracking-[0.08em] uppercase">Officer</dt><dd>Juno Marsh, Deputy Harbour Master</dd>
              </dl>
              <div class="relative mt-4 space-y-3">
                <p>1. At about 21.40 hrs the lighter MIRA, laden with 38 tons of grain for Hearth & Hull, parted her after mooring at No. 4 berth and ${faint("drifted across")} the fairway. The night watchman, Ben Calder, states that the quay lamp at the berth was ${heavy("not lit")} and that he had reported it to ${redact(11)} on the Tuesday. No entry of that report is found in ${faint("the day book.")}</p>
                <p>2. She grounded on the Spit at 22.15 and was holed. Cargo lost: 31 tons. No person was hurt. The tug ${redact(8)} did not answer the first call; her master's account is at ${faint("sheet 6.")}</p>
                <p>3. <span class="tracking-[0.18em] uppercase">Finding.</span> The Board is unable to say who ordered the lamp to be left dark. ${redact(9)} ${redact(13)} declined to attend.</p>
                ${stamp(["Closed", "Unresolved"], "stamp", "mt-4 ml-auto -rotate-[7deg] sm:absolute sm:-right-4 sm:-bottom-16 sm:mt-0")}
              </div>
              <div class="mt-7 flex items-end justify-between gap-4">
                <p><span class="block font-hand text-[30px] leading-none text-stamp-blue">J. Marsh</span><span class="mt-1 block border-t border-page-ink pt-1 text-[13px]">Deputy Harbour Master</span></p>
              </div>
              ${stamp(["Received", "6 Nov 1961"], "stamp-blue", "absolute top-7 right-5 hidden origin-top-right rotate-[4deg] scale-[0.7] sm:block")}
            </article>
          </div>
          <div data-name="Evidence" class="grid content-start gap-7 border-manila-deep p-4 pt-8 sm:p-7 sm:pt-10 lg:border-l-2">
            <figure class="${sheet} ml-auto w-full max-w-[470px] rotate-[1.5deg] p-3 pb-3">
              ${clip}
              ${photograph}
              <figcaption class="pt-2.5 text-[13px] leading-snug">EXHIBIT C. No. 4 berth and the Spit, morning of 4 Nov. Lamp post at left.</figcaption>
            </figure>
            <div class="${sheet} w-full max-w-[400px] -rotate-[1.5deg] px-5 py-4 text-[14px] leading-snug">
              <p class="flex justify-between tracking-[0.18em] uppercase"><span>${heavy("Routing slip")}</span><span class="text-page-muted">HB 7</span></p>
              <table class="mt-2 w-full">
                <thead><tr class="text-left text-[11px] tracking-[0.08em] text-page-muted uppercase"><th class="pb-1 font-normal">Pass to</th><th class="pb-1 font-normal">Initials</th><th class="pb-1 text-right font-normal">Date</th></tr></thead>
                <tbody>
                  ${route("Harbour Master", "J.M.", "7.11.61")}
                  ${route("Board's solicitor", "A.R.", "9.11.61")}
                  ${route("Insurers", "", "")}
                  ${route("Registry", "B.C.", "2.2.62")}
                </tbody>
              </table>
              <p class="mt-2 border-t border-page-ink pt-2 text-[13px]">Return to Registry. Do not remove sheets.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
    <h2 data-name="Loose sheets heading" class="mt-12 border-b border-ink pb-1 text-[15px] tracking-[0.18em] uppercase">${heavy("Loose in the file")} <span class="text-muted normal-case tracking-normal">· three of nine sheets</span></h2>
    <div class="mt-6 grid gap-8 lg:grid-cols-[4fr_5fr_3fr]">
      <article data-name="Statement" class="${sheet} rotate-[0.6deg] self-start px-5 pt-10 pb-6 text-[15px]">
        ${holes("paper")}
        <p class="flex justify-between text-[13px] text-page-muted"><span>Form HB 12</span><span>Sheet 4 of 9</span></p>
        <h3 class="mt-2 tracking-[0.18em] uppercase">${heavy("Statement of a witness")}</h3>
        <div class="mt-3 grid grid-cols-2 border-t border-l border-page-ink">
          ${box("1. Name", "CALDER, Ben")}
          ${box("2. Years of service", "14")}
          ${box("3. Occupation", "Night watchman, north quay", "col-span-2")}
          ${box("4. Where were you at 21.40 hrs?", "In the watch hut at No. 3 berth, with the kettle on.", "col-span-2")}
          ${box("5. What did you see or hear?", `A rope going, like a gunshot. I ran out and the MIRA was ${faint("already off")} the wall. The lamp at No. 4 was dark. It had been dark since ${redact(7)}, when ${redact(10)} took the fuse for the crane.`, "col-span-2")}
          ${box("6. Signed", `<span class="font-hand text-[24px] leading-none text-stamp-blue">B. Calder</span>`)}
          ${box("7. Taken by", `<span class="font-hand text-[24px] leading-none text-stamp-blue">A.R.</span> ${mark("7 Nov 1961", "stamp-blue")}`)}
        </div>
      </article>
      <article data-name="Exhibits" class="${sheet} -rotate-[0.4deg] self-start px-5 pt-10 pb-6 text-[14px] leading-snug sm:px-7">
        ${holes("paper")}
        <p class="flex justify-between text-[13px] text-page-muted"><span>HB/61/114</span><span>Sheet 8 of 9</span></p>
        <h3 class="mt-2 text-[15px] tracking-[0.18em] uppercase">${heavy("Register of exhibits")}</h3>
        <table class="mt-3 w-full">
          <thead><tr class="border-b-[3px] border-double border-page-ink text-left text-[11px] tracking-[0.08em] uppercase"><th class="pr-3 pb-1 font-normal">No.</th><th class="pr-3 pb-1 font-normal">Description</th><th class="hidden pr-3 pb-1 font-normal sm:table-cell">Held at</th><th class="pb-1 text-right font-normal">Status</th></tr></thead>
          <tbody>
            ${exhibit("A", "Day book, north quay, Oct to Nov 1961", "Registry", mark("Seen", "stamp-blue"))}
            ${exhibit("B", "After mooring rope, 9 fathoms, parted", "Store 2", mark("Seen", "stamp-blue"))}
            ${exhibit("C", "Photograph, No. 4 berth, 4 Nov", "This file", mark("Seen", "stamp-blue"))}
            ${exhibit("D", "Fuse, 30 amp, from the quay lamp", "Not found", mark("Missing", "stamp"))}
            ${exhibit("E", `Log of the tug ${redact(8)}, 3 Nov`, redact(9), mark("Withheld", "stamp"))}
            ${exhibit("F", "Tally sheets, Hearth & Hull, 38 tons", "Registry", mark("Returned", "stamp-blue"))}
          </tbody>
        </table>
        <p class="mt-3 border-t border-page-ink pt-2 text-[13px] text-page-muted">6 exhibits entered, 4 seen by the reviewing officer.</p>
      </article>
      <form data-name="Request" class="${sheet} rotate-[1deg] self-start border-t-2 border-dashed border-page-ink px-5 py-5">
        <p class="flex justify-between text-[13px] text-page-muted"><span>Form HB 3</span><span>Tear here</span></p>
        <h3 class="mt-2 text-[15px] tracking-[0.18em] uppercase">${heavy("Request to read")}</h3>
        <div class="mt-3 grid gap-3">
          ${field("Reader's name", "Mira Lindqvist")}
          ${field("Ticket no.", "R 2207")}
          ${field("Reason", "Family history")}
          <button type="button" class="bg-brand px-4 py-2.5 text-[15px] tracking-[0.08em] text-brand-ink uppercase">Request this file</button>
        </div>
        <p class="mt-3 text-[13px] leading-snug text-page-muted">Files are brought up at 10.00 and 14.00. Pencil only at the tables.</p>
      </form>
    </div>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
