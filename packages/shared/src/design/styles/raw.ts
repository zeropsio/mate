import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Cousine:wght@400;700&family=Tinos:ital,wght@0,400;0,700;1,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(1 0 0);
  --color-surface: oklch(0.94 0 0);
  --color-ink: oklch(0.13 0 0);
  --color-muted: oklch(0.4 0 0);
  --color-line: oklch(0.13 0 0);
  --color-brand: oklch(0.94 0.19 106);
  --color-brand-ink: oklch(0.13 0 0);
  --color-link: oklch(0.45 0.29 264);
  --color-visited: oklch(0.38 0.18 305);
  --font-display: "Tinos", "Times New Roman", serif;
  --font-body: "Tinos", "Times New Roman", serif;
  --font-mono: "Cousine", "Courier New", monospace;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.13 0 0);
  --color-surface: oklch(0.22 0 0);
  --color-ink: oklch(0.97 0 0);
  --color-muted: oklch(0.76 0 0);
  --color-line: oklch(0.97 0 0);
  --color-brand: oklch(0.92 0.19 106);
  --color-brand-ink: oklch(0.13 0 0);
  --color-link: oklch(0.8 0.14 222);
  --color-visited: oklch(0.8 0.12 312);
}
`;

const guidance = `Do
- Use what the browser gives, on purpose: Tinos (Times) for everything you read, Cousine (Courier) for labels, dates, times and numbers, links as text-link with a plain underline, visited links text-visited, native inputs and selects with a 2 px border-line.
- Build the page as an honest grid of hard boxes: one 3 px border-line frame, boxes split by 3 px rules (border-b-3, border-r-3), 2 px rules inside a box, no gap between boxes.
- Labels are font-mono 12 to 13 px, bold, uppercase, tracked 0.08em; numbers are tabular.
- Make type big where it matters and only there: the name at 96 to 140 px uppercase leading 0.85, one huge count (seats left, days to go), section heads at 40 to 56 px; body 18 to 20 px.
- One highlighter mark per screen: bg-brand with text-brand-ink behind the single most urgent phrase (a deadline, a closing date). Never two.
- Tables are real tables with 2 px rules; on a phone each row becomes a stacked box with mono labels (before:content-[attr(data-label)]).
- Buttons are boxes with a 3 px border, mono bold uppercase, bg-surface; a pressed state is just inverted (bg-ink text-paper).
- Working pages: this style is already working: fields are the browser's own with a 3 px border, tables are hard boxes; nothing changes.
Never
- Rounded corners, shadows, gradients, transparency or any easing: no radius anywhere, not even on inputs.
- Icons or drawings; arrows and marks are characters (→, ↑, ✕, §).
- Grey text below 16 px for anything someone must read; muted is for dates and notes.
- A second accent or a coloured button; links are the only colour besides the one yellow mark.
- Centred layouts, hero sections, cards with padding and air: it is a notice board, not a landing page.
- Faking brokenness (overlaps, glitches, wrong fonts): it is plain and deliberate, never sloppy.`;

const sample = `<!doctype html>
<title>Night School of Lower Wend, winter term 2027</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper p-2 font-body text-[19px] leading-normal text-ink md:p-4">
  <div class="border-3 border-line">
    <nav data-name="Links" class="flex flex-wrap gap-x-4 gap-y-1 border-b-3 border-line px-3 py-2 text-[18px]">
      <a class="text-link underline">Courses</a><a class="text-link underline">Sign up</a><a class="text-visited underline">Rules</a><a class="text-link underline">Announcements</a><a class="text-link underline">Teach a course</a><span class="font-mono text-[14px] text-muted md:ml-auto">Updated 21 Dec 2026</span>
    </nav>

    <header data-name="Title" class="grid md:grid-cols-12">
      <div class="border-b-3 border-line p-3 md:col-span-8 md:border-r-3 md:p-5">
        <p class="font-mono text-[13px] font-bold tracking-[0.08em] uppercase">Free evening courses, taught by neighbours · since 1987</p>
        <h1 class="mt-4 font-display font-bold tracking-[-0.02em]"><span class="block text-[3.7rem] leading-[0.82] uppercase md:text-[7rem] lg:text-[12.6rem]">Night<br />School</span><span class="mt-2 block text-[2.2rem] leading-none font-normal italic md:text-[3.5rem] lg:mt-3 lg:text-[5.2rem]">of Lower Wend</span></h1>
      </div>
      <div class="grid border-b-3 border-line md:col-span-4">
        <div class="border-b-3 border-line p-3 md:p-5">
          <p class="font-mono text-[13px] font-bold tracking-[0.08em] uppercase">Winter term 2027</p>
          <p class="mt-1 text-[26px] leading-tight">11 January to 26 March, Monday to Thursday evenings.</p>
          <p class="mt-3 text-[20px]"><mark class="bg-brand px-1 text-brand-ink [box-decoration-break:clone]">Sign-up closes Friday 8 January, 21:00.</mark></p>
          <p class="mt-6 max-w-[22rem] font-mono text-[14px] leading-relaxed"><span class="block">WHERE: Community Hall, 3 Chapel Lane, and the rooms named below.</span><span class="block">DOORS: 18:30. KEYS: library desk.</span></p>
        </div>
        <div class="flex items-end gap-4 p-3 md:p-5">
          <span class="font-display text-[7rem] leading-[0.8] font-bold tabular-nums">41</span>
          <span class="pb-2 text-[20px] leading-tight">seats left of 112,<br />in 9 courses. Cost: nothing.</span>
        </div>
      </div>
    </header>

    <section data-name="Courses" class="border-b-3 border-line">
      <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 p-3 md:px-5 md:pt-5">
        <h2 class="font-display text-[2.6rem] leading-none font-bold uppercase md:text-[3.5rem]">This term</h2>
        <p class="font-mono text-[14px]">10 evenings each · bring a pen · <a class="text-link underline">print this list</a></p>
      </div>
      <table class="mt-2 block w-full border-collapse md:table">
        <thead class="hidden font-mono text-[12px] font-bold tracking-[0.08em] uppercase md:table-header-group">
          <tr><th class="border-t-3 border-line px-3 py-2 text-left">No.</th><th class="border-t-3 border-line px-3 py-2 text-left">Course</th><th class="border-t-3 border-line px-3 py-2 text-left">Teacher</th><th class="border-t-3 border-line px-3 py-2 text-left">Room</th><th class="border-t-3 border-line px-3 py-2 text-left">Evenings</th><th class="border-t-3 border-line px-3 py-2 text-right">Seats</th></tr>
        </thead>
        <tbody class="block px-3 md:table-row-group md:px-0">
          <tr class="grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-1 border-t-2 border-line py-3 md:table-row md:py-0">
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top row-span-5 font-mono text-[15px] md:border-t-2">01</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[20px] leading-tight md:text-[19px]"><a class="text-visited underline">Bread without a mixer</a></td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Teacher">Odile Fenwick</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Room">Bakery back room, Quay Street</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:whitespace-nowrap">Mon 19:00–21:00</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:text-right md:whitespace-nowrap"><b class="tabular-nums">2</b> of 8 left</td>
          </tr>
          <tr class="grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-1 border-t-2 border-line py-3 md:table-row md:py-0">
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top row-span-5 font-mono text-[15px] md:border-t-2">02</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[20px] leading-tight md:text-[19px]"><a class="text-visited underline">Fix your own bicycle</a></td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Teacher">Ansel Ruiz</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Room">Old fire station, bay 2</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:whitespace-nowrap">Tue 18:30–20:30</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:text-right md:whitespace-nowrap"><b>FULL</b> · <a class="text-link underline">waiting list</a></td>
          </tr>
          <tr class="grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-1 border-t-2 border-line py-3 md:table-row md:py-0">
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top row-span-5 font-mono text-[15px] md:border-t-2">03</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[20px] leading-tight md:text-[19px]"><a class="text-link underline">Letters to the council, and being heard</a></td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Teacher">Margit Oyelaran</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Room">Library reading room</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:whitespace-nowrap">Wed 19:00–20:30</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:text-right md:whitespace-nowrap"><b class="tabular-nums">9</b> of 20 left</td>
          </tr>
          <tr class="grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-1 border-t-2 border-line py-3 md:table-row md:py-0">
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top row-span-5 font-mono text-[15px] md:border-t-2">04</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[20px] leading-tight md:text-[19px]"><a class="text-link underline">Knots, splices and lashings</a></td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Teacher">Joss Tamberlane</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Room">Boathouse, slip 1</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:whitespace-nowrap">Thu 18:00–20:00</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:text-right md:whitespace-nowrap"><b class="tabular-nums">5</b> of 10 left</td>
          </tr>
          <tr class="grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-1 border-t-2 border-line py-3 md:table-row md:py-0">
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top row-span-5 font-mono text-[15px] md:border-t-2">05</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[20px] leading-tight md:text-[19px]"><a class="text-link underline">Accounts for small clubs</a></td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Teacher">Ruth Abernethy</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Room">Hall, room 2</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:whitespace-nowrap">Thu 19:30–21:00</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:text-right md:whitespace-nowrap"><b class="tabular-nums">11</b> of 16 left</td>
          </tr>
          <tr class="grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-1 border-t-2 border-line py-3 md:table-row md:py-0">
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top row-span-5 font-mono text-[15px] md:border-t-2">06</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[20px] leading-tight md:text-[19px]"><a class="text-visited underline">Drawing hands</a></td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Teacher">Pell Wicklow</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Room">Hall, room 1</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:whitespace-nowrap">Mon 19:00–21:00</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:text-right md:whitespace-nowrap"><b class="tabular-nums">1</b> of 14 left</td>
          </tr>
          <tr class="grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-1 border-t-2 border-line py-3 md:table-row md:py-0">
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top row-span-5 font-mono text-[15px] md:border-t-2">07</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[20px] leading-tight md:text-[19px]"><a class="text-link underline">Mending knitwear</a></td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Teacher">Hetty Varga</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Room">Hall, room 2</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:whitespace-nowrap">Tue 19:00–21:00</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:text-right md:whitespace-nowrap"><b class="tabular-nums">6</b> of 10 left</td>
          </tr>
          <tr class="grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-1 border-t-2 border-line py-3 md:table-row md:py-0">
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top row-span-5 font-mono text-[15px] md:border-t-2">08</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[20px] leading-tight md:text-[19px]"><a class="text-link underline">House electrics, safely</a></td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Teacher">Dov Petrakis</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Room">Old fire station, bay 1</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:whitespace-nowrap">Wed 18:30–20:30</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:text-right md:whitespace-nowrap"><b class="tabular-nums">4</b> of 12 left</td>
          </tr>
          <tr class="grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-1 border-t-2 border-line py-3 md:table-row md:py-0">
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top row-span-5 font-mono text-[15px] md:border-t-2">09</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[20px] leading-tight md:text-[19px]"><a class="text-link underline">First aid for parents</a></td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Teacher">Ilse Morrow</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top text-[17px] before:mr-2 before:font-mono before:text-[11px] before:font-bold before:tracking-[0.08em] before:uppercase before:content-[attr(data-label)] md:before:hidden" data-label="Room">Hall, room 1</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:whitespace-nowrap">Wed 19:00–21:00</td>
            <td class="block border-line md:table-cell md:border-t-2 md:px-3 md:py-2.5 md:align-top col-start-2 font-mono text-[14px] md:text-right md:whitespace-nowrap"><b class="tabular-nums">3</b> of 10 left</td>
          </tr>
        </tbody>
      </table>
    </section>

    <div class="grid md:grid-cols-12">
      <section data-name="Sign up" class="border-b-3 border-line p-3 md:col-span-5 md:border-r-3 md:border-b-0 md:p-5">
        <h2 class="font-display text-[2.6rem] leading-none font-bold uppercase md:text-[3.5rem]">Sign up</h2>
        <p class="mt-2">One course each, so more neighbours get in. We write back by Monday 11 January.</p>
        <form class="mt-5 grid gap-4">
          <label class="grid gap-1"><span class="font-mono text-[13px] font-bold tracking-[0.08em] uppercase">Your name</span><input class="border-2 border-line bg-paper px-2 py-1.5 text-[19px]" value="Agnes Pike" /></label>
          <label class="grid gap-1"><span class="font-mono text-[13px] font-bold tracking-[0.08em] uppercase">Street and number (Lower Wend only)</span><input class="border-2 border-line bg-paper px-2 py-1.5 text-[19px]" value="22 Chapel Lane" /></label>
          <label class="grid gap-1"><span class="font-mono text-[13px] font-bold tracking-[0.08em] uppercase">Phone or e-mail</span><input class="border-2 border-line bg-paper px-2 py-1.5 text-[19px]" placeholder="so we can tell you yes" /></label>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="grid gap-1"><span class="font-mono text-[13px] font-bold tracking-[0.08em] uppercase">Course</span><select class="border-2 border-line bg-paper px-1 py-1.5 text-[19px]"><option>04 Knots, splices…</option></select></label>
            <label class="grid gap-1"><span class="font-mono text-[13px] font-bold tracking-[0.08em] uppercase">If that is full</span><select class="border-2 border-line bg-paper px-1 py-1.5 text-[19px]"><option>07 Mending knitwear</option></select></label>
          </div>
          <label class="flex items-start gap-2"><input type="checkbox" checked class="mt-1.5 size-4 accent-ink" /><span>I can bring a folding chair.</span></label>
          <div class="flex flex-wrap items-center gap-4">
            <button class="border-3 border-line bg-surface px-5 py-2 font-mono text-[15px] font-bold tracking-[0.08em] uppercase">Send my name →</button>
            <span class="font-mono text-[13px] text-muted">or a note in the library box</span>
          </div>
        </form>
      </section>

      <section data-name="Rules" class="border-b-3 border-line p-3 md:col-span-4 md:border-r-3 md:border-b-0 md:p-5">
        <h2 class="font-display text-[2.6rem] leading-none font-bold uppercase md:text-[3.5rem]">Rules</h2>
        <ol class="mt-4 grid gap-3">
          <li class="grid grid-cols-[2rem_1fr]"><span class="font-mono text-[15px] font-bold">§1</span><span>Every course is free. Nobody pays, nobody is paid.</span></li>
          <li class="grid grid-cols-[2rem_1fr]"><span class="font-mono text-[15px] font-bold">§2</span><span>Come on time. The hall door locks at 19:15.</span></li>
          <li class="grid grid-cols-[2rem_1fr]"><span class="font-mono text-[15px] font-bold">§3</span><span>Miss two evenings in a row and your seat goes to the waiting list.</span></li>
          <li class="grid grid-cols-[2rem_1fr]"><span class="font-mono text-[15px] font-bold">§4</span><span>Teachers are neighbours, not staff. Be kind, and help stack the chairs.</span></li>
          <li class="grid grid-cols-[2rem_1fr]"><span class="font-mono text-[15px] font-bold">§5</span><span>Children over twelve are welcome with an adult.</span></li>
          <li class="grid grid-cols-[2rem_1fr]"><span class="font-mono text-[15px] font-bold">§6</span><span>Rooms are left as found by 21:30. No selling.</span></li>
        </ol>
        <p class="mt-6 border-t-2 border-line pt-3 italic">Broke a rule by accident? Say so. That is the whole procedure.</p>
      </section>

      <section data-name="Announcements" class="p-3 md:col-span-3 md:p-5">
        <h2 class="font-display text-[2.6rem] leading-none font-bold uppercase md:text-[2.5rem] lg:text-[3.5rem]">News</h2>
        <dl class="mt-4">
          <div class="border-t-2 border-line py-3"><dt class="font-mono text-[14px] font-bold">21.12.2026</dt><dd class="mt-1">Heating in Hall room 2 is fixed. Thank you, Dov.</dd></div>
          <div class="border-t-2 border-line py-3"><dt class="font-mono text-[14px] font-bold">18.12.2026</dt><dd class="mt-1">Bicycles is full. <a class="text-link underline">Waiting list</a> at the library desk.</dd></div>
          <div class="border-t-2 border-line py-3"><dt class="font-mono text-[14px] font-bold">12.12.2026</dt><dd class="mt-1">New: knots with Joss at the boathouse. Wear boots.</dd></div>
          <div class="border-t-2 border-line py-3"><dt class="font-mono text-[14px] font-bold">02.12.2026</dt><dd class="mt-1">Wanted: someone to teach Spanish for the market. <a class="text-visited underline">Write to Ruth.</a></dd></div>
        </dl>
      </section>
    </div>

    <footer data-name="Footer" class="flex flex-wrap justify-between gap-x-6 gap-y-2 border-t-3 border-line px-3 py-2 font-mono text-[13px]">
      <span>Written in a text editor by Ruth Abernethy, 9 Chapel Lane. Printed copies at the library desk.</span>
      <a class="text-link underline">↑ Top</a>
    </footer>
  </div>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
