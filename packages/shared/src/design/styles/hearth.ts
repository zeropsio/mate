import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.968 0.017 92);
  --color-surface: oklch(0.942 0.022 92);
  --color-ink: oklch(0.28 0.052 172);
  --color-muted: oklch(0.47 0.03 165);
  --color-line: oklch(0.84 0.022 115);
  --color-brand: oklch(0.69 0.078 84);
  --color-brand-ink: oklch(0.24 0.045 172);
  --font-display: "Source Serif 4", Georgia, serif;
  --font-body: "Hanken Grotesk", "Helvetica Neue", sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.185 0.02 172);
  --color-surface: oklch(0.225 0.024 172);
  --color-ink: oklch(0.93 0.02 92);
  --color-muted: oklch(0.75 0.025 140);
  --color-line: oklch(0.37 0.026 168);
  --color-brand: oklch(0.77 0.08 84);
  --color-brand-ink: oklch(0.185 0.02 172);
}
`;

const guidance = `Do
- Treat every screen as a page of the member's account book: on desktop a 236 px margin column holds each section's name and folio, then a brass double rule (a 5 px box with border-x border-brand) runs the full height, then the content.
- Set every figure in font-display. Tables and ledgers: tabular-nums lining-nums, right-aligned, always the same number of decimals so the column lines up on the decimal point. Prose: oldstyle-nums, so figures sit in the sentence.
- Close every total with a single rule above (border-t border-ink) and a double rule below (border-b-[3px] border-double border-ink).
- Put plain words beside every figure: what it is, when, and what it means for the member ("from age 61, in today's money").
- Show gains and losses with ▲ and ▼ and the words up or down, in ink. Ranges are honest: say the poor case and the good case, not only the middle.
- One hero figure per screen in font-display semibold at 8 to 9 rem on desktop, the € sign small and muted at the top of the line.
- Body and controls in font-body (Hanken Grotesk) at 15 to 17 px; labels 13 px medium, sentence case, text-muted.
- Brand (brass) only for lines and fills: the margin double rule, the "what if" line in a chart, the selected choice. The primary button is bg-ink text-paper.
- Charts: SVG with preserveAspectRatio none and vector-effect non-scaling-stroke, axis labels in HTML so they stay legible at 320 px; bands as fill-ink at 6 to 12 % opacity.
- Working pages: forms follow the account book: labels in the margin column, figures in the display font; tables are ledgers with the single and double rule under the total; a page heading stays under 48 px.
Never
- Red or green for money, or any traffic-light colour.
- Brass as text colour on paper (it fails contrast), or more than one brass element per block.
- Cards with shadows, rounded tiles or stat widgets; sections are separated by rules and space, like a ledger.
- Uppercase tracked labels, icons beside every heading, or stock-photo optimism ("Your future is bright!").
- Proportional or oldstyle figures in a column of numbers, or a figure without its unit and its date.
- A total without its double rule.`;

const sample = `<!doctype html>
<title>Hearth Mutual · Your pension</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper text-ink font-body text-[16px] antialiased">
  <header data-name="Header" class="border-b border-line">
    <div class="mx-auto flex max-w-[1376px] items-center justify-between gap-4 px-5 py-4 lg:px-16 lg:py-5">
      <a class="flex items-center gap-3">
        <svg viewBox="0 0 32 32" class="size-8 shrink-0" aria-hidden="true">
          <path d="M5 29 V14 C5 7.5 10 3 16 3 C22 3 27 7.5 27 14 V29" class="fill-none stroke-ink" stroke-width="2" />
          <path d="M10 29 V16 C10 12 12.6 9.5 16 9.5 C19.4 9.5 22 12 22 16 V29" class="fill-none stroke-ink" stroke-width="1.2" />
          <path d="M16 27.5 C12.6 25.5 12.8 21.5 16 18 C19.2 21.5 19.4 25.5 16 27.5 Z" class="fill-brand" />
          <path d="M2 29.5 H30" class="stroke-ink" stroke-width="2" />
        </svg>
        <span class="whitespace-nowrap font-display text-[19px] font-semibold tracking-tight lg:text-[23px]">Hearth Mutual</span>
      </a>
      <nav class="hidden items-center gap-9 text-[15px] lg:flex">
        <a class="border-b-2 border-brand pb-1 font-medium">Your pension</a><a class="pb-1 text-muted">Statements</a><a class="pb-1 text-muted">Investments</a><a class="pb-1 text-muted">Members' meeting</a><a class="pb-1 text-muted">Help</a>
      </nav>
      <div class="text-right leading-tight">
        <span class="block text-[14px] font-medium">Edda Varn</span>
        <span class="block whitespace-nowrap text-[13px] text-muted"><span class="hidden sm:inline">Member </span>No. 20 418</span>
      </div>
    </div>
  </header>

  <main class="relative mx-auto max-w-[1376px] px-5 lg:px-16">
    <div aria-hidden="true" class="absolute inset-y-0 left-[300px] hidden w-[5px] border-x border-brand lg:block"></div>

    <section data-name="Your pot" class="grid gap-6 pt-10 pb-14 lg:grid-cols-[236px_1fr] lg:gap-0 lg:pt-16 lg:pb-20">
      <div class="flex items-baseline justify-between border-b border-ink pb-2 lg:block lg:border-0 lg:pr-8 lg:pb-0">
        <h2 class="font-display text-[19px] font-semibold leading-tight">Your pot</h2>
        <p class="text-[13px] text-muted lg:mt-1">23 December 2026 <span class="lg:block lg:mt-6 font-display italic">f. 1</span></p>
      </div>
      <div class="grid gap-12 lg:grid-cols-12 lg:gap-0 lg:pl-14">
        <div class="lg:col-span-7 lg:pr-12">
          <p class="text-[13px] font-medium text-muted">What your pension is worth today</p>
          <p class="mt-2 font-display text-[4.4rem] leading-[0.95] font-semibold tracking-tight lining-nums sm:text-8xl lg:text-[8.75rem]"><span class="mr-1 align-top text-[0.36em] font-normal leading-none text-muted">€</span>184,320</p>
          <p class="mt-7 max-w-[34rem] font-display text-[19px] leading-[1.6] oldstyle-nums lg:text-[21px]">That is <span class="whitespace-nowrap font-semibold">▲ €19,090</span> more than on 1 January. You and Lindqvist Joinery paid in €9,600; the investments earned €9,490 after fees of €631. There is nothing you need to do. Your next contribution goes in on 3 January.</p>
        </div>
        <div class="lg:col-span-5 lg:border-l lg:border-line lg:pl-10">
          <p class="text-[13px] font-medium text-muted">If markets do as they usually do</p>
          <p class="mt-2 font-display text-5xl leading-none font-semibold tracking-tight lining-nums lg:text-6xl">€1,900<span class="ml-2 font-body text-[17px] font-normal tracking-normal text-muted">a month</span></p>
          <p class="mt-4 font-display text-[17px] leading-relaxed oldstyle-nums">from age 61, in September 2047, in today's money. After a poor two decades it could be €1,330; after a good one, €2,720.</p>

          <table class="mt-9 w-full text-[15px]">
            <caption class="pb-2 text-left text-[13px] font-medium text-muted">Paid in this year</caption>
            <tbody class="[&_td]:whitespace-nowrap font-display tabular-nums lining-nums">
              <tr class="border-t border-line"><th scope="row" class="py-2.5 text-left font-body font-normal">You, 6&#8239;% of salary</th><td class="py-2.5 text-right text-[17px]">5,760.00</td></tr>
              <tr class="border-t border-line"><th scope="row" class="py-2.5 text-left font-body font-normal">Lindqvist Joinery, 4&#8239;%</th><td class="py-2.5 text-right text-[17px]">3,840.00</td></tr>
              <tr class="border-t border-ink border-b-[3px] border-b-ink [border-bottom-style:double]"><th scope="row" class="py-2.5 text-left font-body font-semibold">Total, €</th><td class="py-2.5 text-right text-[17px] font-semibold">9,600.00</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section data-name="Projection" class="grid gap-6 py-10 lg:border-t lg:border-line lg:grid-cols-[236px_1fr] lg:gap-0 lg:py-20">
      <div class="flex items-baseline justify-between border-b border-ink pb-2 lg:block lg:border-0 lg:pr-8 lg:pb-0">
        <h2 class="font-display text-[19px] font-semibold leading-tight">Where it could go</h2>
        <p class="text-[13px] text-muted lg:mt-1">Age 40 to 61 <span class="lg:block lg:mt-6 font-display italic">f. 2</span></p>
      </div>
      <div class="lg:pl-14">
        <figure>
          <h3 class="font-display text-[1.75rem] leading-tight text-balance lg:text-[2.1rem]">Your pot from now to 61, in today's money</h3>
          <p class="mt-3 max-w-[40rem] font-display text-[17px] leading-relaxed oldstyle-nums">Nobody knows the next twenty years. The line is the middle of 5,000 simulated futures; the wide band holds 8 in 10 of them, the darker band half.</p>

          <div class="mt-8 flex">
            <div class="relative w-11 shrink-0 font-display text-[13px] tabular-nums lining-nums text-muted lg:w-14">
              <span class="absolute top-0 -translate-y-1/2">€1m</span><span class="absolute top-1/4 -translate-y-1/2">750k</span><span class="absolute top-1/2 -translate-y-1/2">500k</span><span class="absolute top-3/4 -translate-y-1/2">250k</span>
            </div>
            <div class="relative h-60 flex-1 md:h-96">
              <svg viewBox="0 0 720 300" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" role="img" aria-label="Fan chart of your projected pot from €184,320 today to between €399,000 and €817,000 at 61, middle €571,000">
                <path d="M0 0 H720 M0 75 H720 M0 150 H720 M0 225 H720" class="fill-none stroke-line" stroke-width="1" vector-effect="non-scaling-stroke" />
                <path d="M0.0 244.7 L34.3 235.6 L68.6 228.6 L102.9 221.7 L137.1 214.6 L171.4 207.4 L205.7 200.0 L240.0 192.4 L274.3 184.5 L308.6 176.4 L342.9 168.0 L377.1 159.3 L411.4 150.3 L445.7 141.1 L480.0 131.5 L514.3 121.6 L548.6 111.4 L582.9 100.8 L617.1 89.9 L651.4 78.6 L685.7 67.0 L720.0 55.0 L720.0 180.4 L685.7 184.3 L651.4 188.1 L617.1 191.9 L582.9 195.6 L548.6 199.2 L514.3 202.7 L480.0 206.2 L445.7 209.6 L411.4 213.0 L377.1 216.3 L342.9 219.6 L308.6 222.7 L274.3 225.9 L240.0 228.9 L205.7 231.9 L171.4 234.8 L137.1 237.6 L102.9 240.3 L68.6 242.8 L34.3 244.9 L0.0 244.7 Z" class="fill-ink/[0.07]" />
                <path d="M0.0 244.7 L34.3 237.9 L68.6 232.2 L102.9 226.5 L137.1 220.7 L171.4 214.8 L205.7 208.7 L240.0 202.5 L274.3 196.0 L308.6 189.4 L342.9 182.6 L377.1 175.6 L411.4 168.4 L445.7 161.0 L480.0 153.4 L514.3 145.5 L548.6 137.4 L582.9 129.1 L617.1 120.5 L651.4 111.7 L685.7 102.6 L720.0 93.3 L720.0 158.3 L685.7 163.4 L651.4 168.5 L617.1 173.4 L582.9 178.3 L548.6 183.0 L514.3 187.7 L480.0 192.2 L445.7 196.7 L411.4 201.1 L377.1 205.3 L342.9 209.5 L308.6 213.6 L274.3 217.6 L240.0 221.6 L205.7 225.4 L171.4 229.1 L137.1 232.8 L102.9 236.3 L68.6 239.7 L34.3 242.8 L0.0 244.7 Z" class="fill-ink/[0.09]" />
                <path d="M0.0 244.7 L34.3 240.4 L68.6 236.1 L102.9 231.6 L137.1 227.0 L171.4 222.3 L205.7 217.5 L240.0 212.5 L274.3 207.5 L308.6 202.3 L342.9 197.0 L377.1 191.5 L411.4 185.9 L445.7 180.2 L480.0 174.3 L514.3 168.3 L548.6 162.1 L582.9 155.8 L617.1 149.3 L651.4 142.6 L685.7 135.8 L720.0 128.8" class="fill-none stroke-ink" stroke-width="2" vector-effect="non-scaling-stroke" />
                <path d="M0.0 244.7 L34.3 240.1 L68.6 235.3 L102.9 230.5 L137.1 225.5 L171.4 220.4 L205.7 215.2 L240.0 209.8 L274.3 204.3 L308.6 198.7 L342.9 192.9 L377.1 187.0 L411.4 180.9 L445.7 174.7 L480.0 168.3 L514.3 161.8 L548.6 155.1 L582.9 148.3 L617.1 141.2 L651.4 134.0 L685.7 126.6 L720.0 119.1" class="fill-none stroke-brand" stroke-width="2.5" stroke-dasharray="7 5" vector-effect="non-scaling-stroke" />
                <path d="M0 300 H720" class="fill-none stroke-ink" stroke-width="1" vector-effect="non-scaling-stroke" />
              </svg>
              <span class="absolute left-0 top-[81.6%] size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-4 ring-paper"></span>
            </div>
            <div class="relative hidden w-40 shrink-0 font-display text-[15px] leading-tight lining-nums lg:block">
              <p class="absolute top-[18.3%] -translate-y-1/2 pl-4"><span class="block">€817,000</span><span class="font-body text-[13px] text-muted">a good run</span></p>
              <p class="absolute top-[39.7%] -translate-y-full pl-4 pb-1"><span class="block font-semibold">€603,000</span><span class="font-body text-[13px] text-muted">with €100 more a month</span></p>
              <p class="absolute top-[42.9%] pl-4 pt-1"><span class="block font-semibold">€571,000</span><span class="font-body text-[13px] text-muted">the middle</span></p>
              <p class="absolute top-[60.1%] -translate-y-1/2 pl-4"><span class="block">€399,000</span><span class="font-body text-[13px] text-muted">a poor run</span></p>
            </div>
          </div>
          <div class="ml-11 mt-3 flex justify-between font-display text-[13px] tabular-nums lining-nums text-muted lg:ml-14 lg:mr-40">
            <span><b class="font-semibold text-ink">40</b> now</span><span class="hidden sm:inline">45 · 2031</span><span>50 · 2036</span><span class="hidden sm:inline">55 · 2041</span><span><b class="font-semibold text-ink">61</b> · 2047</span>
          </div>
          <dl class="mt-8 grid grid-cols-[1fr_auto] border-t border-ink font-display text-[16px] tabular-nums lining-nums lg:hidden">
            <dt class="border-b border-line py-2 font-body text-[15px]">A good run</dt><dd class="border-b border-line py-2 text-right">817,000</dd>
            <dt class="border-b border-line py-2 font-body text-[15px] font-semibold">The middle</dt><dd class="border-b border-line py-2 text-right font-semibold">571,000</dd>
            <dt class="border-b border-line py-2 font-body text-[15px]">A poor run</dt><dd class="border-b border-line py-2 text-right">399,000</dd>
            <dt class="py-2 font-body text-[15px]"><span class="mr-2 inline-block w-5 border-t-[2.5px] border-dashed border-brand align-middle"></span>With €100 more</dt><dd class="py-2 text-right">603,000</dd>
          </dl>
        </figure>

        <div data-name="What if" class="mt-12 grid gap-8 bg-surface px-4 py-6 lg:grid-cols-12 lg:gap-0 lg:p-10">
          <div class="lg:col-span-5 lg:pr-10">
            <h3 class="font-display text-[1.6rem] leading-tight text-balance lg:text-[1.9rem]">What if I pay a little more each month?</h3>
            <div role="group" aria-label="Extra each month" class="mt-6 grid max-w-[22rem] grid-cols-3 border border-ink text-[15px] tabular-nums">
              <button class="py-2.5 font-medium">+ €50</button>
              <button aria-pressed="true" class="border-x border-ink bg-brand py-2.5 font-semibold text-brand-ink">+ €100</button>
              <button class="py-2.5 font-medium">+ €200</button>
            </div>
            <p class="mt-5 max-w-[26rem] font-display text-[17px] leading-relaxed oldstyle-nums">Your take-home pay drops by about €62, because tax relief adds the other €38. You can change it back any month.</p>
          </div>
          <div class="lg:col-span-7 lg:border-l lg:border-line lg:pl-10">
            <table class="w-full">
              <thead><tr class="text-[13px] text-muted"><th></th><th class="pb-2 text-right font-medium whitespace-nowrap">Now</th><th class="pb-2 pl-4 text-right font-medium whitespace-nowrap"><span class="mr-1.5 inline-block w-4 border-t-[2.5px] border-dashed border-brand align-middle"></span>+&nbsp;€100</th></tr></thead>
              <tbody class="[&_td]:whitespace-nowrap font-display text-[17px] tabular-nums lining-nums lg:text-[19px]">
                <tr class="border-t border-ink"><th scope="row" class="py-3 pr-2 text-left font-body text-[15px] font-normal">Pot at 61</th><td class="py-3 text-right">571,000</td><td class="py-3 pl-4 text-right font-semibold">603,000</td></tr>
                <tr class="border-t border-line"><th scope="row" class="py-3 pr-2 text-left font-body text-[15px] font-normal">A month at 61</th><td class="py-3 text-right">1,900</td><td class="py-3 pl-4 text-right font-semibold">2,010</td></tr>
                <tr class="border-t border-line"><th scope="row" class="py-3 pr-2 text-left font-body text-[15px] font-normal">Costs you a month</th><td class="py-3 text-right text-muted">–</td><td class="py-3 pl-4 text-right font-semibold">62</td></tr>
              </tbody>
            </table>
            <div class="mt-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
              <button class="bg-ink px-3 py-3.5 text-[15px] font-semibold text-paper sm:px-6">Pay €100 more from January</button>
              <a class="text-[14px] font-medium underline decoration-brand decoration-2 underline-offset-4">Talk it through with a member adviser</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section data-name="Investments" class="grid gap-6 py-10 lg:border-t lg:border-line lg:grid-cols-[236px_1fr] lg:gap-0 lg:py-20">
      <div class="flex items-baseline justify-between border-b border-ink pb-2 lg:block lg:border-0 lg:pr-8 lg:pb-0">
        <h2 class="font-display text-[19px] font-semibold leading-tight">Where it is invested</h2>
        <p class="text-[13px] text-muted lg:mt-1">Steady Growth plan <span class="lg:block lg:mt-6 font-display italic">f. 3</span></p>
      </div>
      <div class="lg:pl-14">
        <div class="grid gap-6 lg:grid-cols-12 lg:gap-0">
          <h3 class="font-display text-[1.75rem] leading-tight text-balance lg:col-span-5 lg:text-[2.1rem]">Six holdings, chosen by members' vote</h3>
          <p class="font-display text-[17px] leading-relaxed oldstyle-nums lg:col-span-6 lg:col-start-7 lg:pt-1">71&#8239;% of members are in this plan. From age 52 it moves a little into bonds each year, so a bad year near 61 matters less. Percentages are of your €184,320.</p>
        </div>

        <div class="mt-8 flex h-3 w-full" aria-hidden="true">
          <span class="w-[48%] bg-ink"></span><span class="w-[17.5%] bg-ink/70"></span><span class="w-[14%] bg-ink/35"></span><span class="w-[9.5%] bg-brand"></span><span class="w-[7%] bg-brand/55"></span><span class="w-[4%] bg-line"></span>
        </div>

        <table class="mt-6 w-full">
          <thead class="hidden md:table-header-group"><tr class="text-[13px] text-muted"><th class="pb-2 text-left font-medium">Holding</th><th class="pb-2 text-right font-medium">Share</th><th class="pb-2 text-right font-medium">Value, €</th><th class="pb-2 text-right font-medium">This year</th></tr></thead>
          <tbody class="[&_td]:whitespace-nowrap font-display text-[17px] tabular-nums lining-nums">
            <tr class="border-t border-ink"><th scope="row" class="py-3.5 pr-4 text-left font-body font-normal"><span class="mr-3 inline-block size-2.5 bg-ink align-[1px]"></span><span class="font-medium">Hearth Global Equity Index</span><span class="block pl-[22px] text-[14px] text-muted">Shares in 2,900 companies in 47 countries</span></th><td class="py-3.5 text-right">48.0&#8239;%</td><td class="hidden py-3.5 text-right md:table-cell">88,474.00</td><td class="py-3.5 pl-4 text-right whitespace-nowrap">▲ 9.3&#8239;%</td></tr>
            <tr class="border-t border-line"><th scope="row" class="py-3.5 pr-4 text-left font-body font-normal"><span class="mr-3 inline-block size-2.5 bg-ink/70 align-[1px]"></span><span class="font-medium">Hearth Ethical Europe</span><span class="block pl-[22px] text-[14px] text-muted">310 companies that passed the members' screen</span></th><td class="py-3.5 text-right">17.5&#8239;%</td><td class="hidden py-3.5 text-right md:table-cell">32,256.00</td><td class="py-3.5 pl-4 text-right whitespace-nowrap">▲ 6.1&#8239;%</td></tr>
            <tr class="border-t border-line"><th scope="row" class="py-3.5 pr-4 text-left font-body font-normal"><span class="mr-3 inline-block size-2.5 bg-ink/35 align-[1px]"></span><span class="font-medium">Euro government bonds</span><span class="block pl-[22px] text-[14px] text-muted">Loans to 11 governments, 7 to 15 years</span></th><td class="py-3.5 text-right">14.0&#8239;%</td><td class="hidden py-3.5 text-right md:table-cell">25,805.00</td><td class="py-3.5 pl-4 text-right whitespace-nowrap">▼ 1.2&#8239;%</td></tr>
            <tr class="border-t border-line"><th scope="row" class="py-3.5 pr-4 text-left font-body font-normal"><span class="mr-3 inline-block size-2.5 bg-brand align-[1px]"></span><span class="font-medium">Cooperative housing loans</span><span class="block pl-[22px] text-[14px] text-muted">Mortgages to 1,140 housing co-ops</span></th><td class="py-3.5 text-right">9.5&#8239;%</td><td class="hidden py-3.5 text-right md:table-cell">17,510.00</td><td class="py-3.5 pl-4 text-right whitespace-nowrap">▲ 3.4&#8239;%</td></tr>
            <tr class="border-t border-line"><th scope="row" class="py-3.5 pr-4 text-left font-body font-normal"><span class="mr-3 inline-block size-2.5 bg-brand/55 align-[1px]"></span><span class="font-medium">Green infrastructure</span><span class="block pl-[22px] text-[14px] text-muted">The Nordwind solar and wind farms</span></th><td class="py-3.5 text-right">7.0&#8239;%</td><td class="hidden py-3.5 text-right md:table-cell">12,902.00</td><td class="py-3.5 pl-4 text-right whitespace-nowrap">▲ 2.9&#8239;%</td></tr>
            <tr class="border-t border-line"><th scope="row" class="py-3.5 pr-4 text-left font-body font-normal"><span class="mr-3 inline-block size-2.5 bg-line align-[1px]"></span><span class="font-medium">Cash and deposits</span><span class="block pl-[22px] text-[14px] text-muted">Ready for switches and payments</span></th><td class="py-3.5 text-right">4.0&#8239;%</td><td class="hidden py-3.5 text-right md:table-cell">7,373.00</td><td class="py-3.5 pl-4 text-right whitespace-nowrap">▲ 2.1&#8239;%</td></tr>
            <tr class="border-t border-ink border-b-[3px] border-b-ink [border-bottom-style:double] font-semibold"><th scope="row" class="py-3.5 text-left font-body">Total</th><td class="py-3.5 text-right">100.0&#8239;%</td><td class="hidden py-3.5 text-right md:table-cell">184,320.00</td><td class="py-3.5 pl-4 text-right whitespace-nowrap">▲ 6.0&#8239;%</td></tr>
          </tbody>
        </table>
        <p class="mt-3 text-[14px] text-muted">▲ up, ▼ down, before fees. After fees of 0.35&#8239;% a year your pot grew 5.6&#8239;% in 2026.</p>
      </div>
    </section>

    <section data-name="Statement" class="grid gap-6 pt-10 pb-16 lg:border-t lg:border-line lg:grid-cols-[236px_1fr] lg:gap-0 lg:pt-20 lg:pb-24">
      <div class="flex items-baseline justify-between border-b border-ink pb-2 lg:block lg:border-0 lg:pr-8 lg:pb-0">
        <h2 class="font-display text-[19px] font-semibold leading-tight">Latest statement</h2>
        <p class="text-[13px] text-muted lg:mt-1">Sent 2 December <span class="lg:block lg:mt-6 font-display italic">f. 4</span></p>
      </div>
      <div class="lg:pl-14">
        <div class="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
          <h3 class="font-display text-[1.75rem] leading-tight lg:text-[2.1rem]">November 2026</h3>
          <div class="flex gap-6 text-[14px] font-medium"><a class="underline decoration-line decoration-2 underline-offset-4">Download as PDF</a><a class="underline decoration-line decoration-2 underline-offset-4">All statements</a></div>
        </div>

        <div role="table" aria-label="Statement for November 2026" class="mt-7 font-display text-[17px] tabular-nums lining-nums">
          <div role="row" class="grid grid-cols-[1fr_auto] border-b border-ink pb-2 font-body text-[13px] font-medium text-muted md:grid-cols-[5.5rem_1fr_8.5rem_8.5rem_9.5rem]">
            <span class="hidden md:block">Date</span><span>Entry</span><span class="hidden text-right md:block">Paid in, €</span><span class="hidden text-right md:block">Paid out, €</span><span class="hidden text-right md:block">Balance, €</span><span class="text-right md:hidden">€</span>
          </div>
          <div role="row" class="grid grid-cols-[1fr_auto] gap-x-4 border-b border-line py-3 md:grid-cols-[5.5rem_1fr_8.5rem_8.5rem_9.5rem] md:gap-x-0">
            <span class="col-span-2 font-body text-[13px] text-muted md:col-span-1 md:text-[15px] md:text-ink">1 Nov</span><span class="font-body text-[15px] italic md:pr-4">Brought forward</span><span class="hidden md:block"></span><span class="hidden md:block"></span><span class="text-right">180,412.06</span>
          </div>
          <div role="row" class="grid grid-cols-[1fr_auto] gap-x-4 border-b border-line py-3 md:grid-cols-[5.5rem_1fr_8.5rem_8.5rem_9.5rem] md:gap-x-0">
            <span class="col-span-2 font-body text-[13px] text-muted md:col-span-1 md:text-[15px] md:text-ink">3 Nov</span><span class="font-body text-[15px] md:pr-4">Your contribution <span class="text-muted">6&#8239;% of €8,000 salary</span></span><span class="text-right"><span class="md:hidden">+ </span>480.00</span><span class="hidden md:block"></span><span class="hidden text-right text-muted md:block">180,892.06</span>
          </div>
          <div role="row" class="grid grid-cols-[1fr_auto] gap-x-4 border-b border-line py-3 md:grid-cols-[5.5rem_1fr_8.5rem_8.5rem_9.5rem] md:gap-x-0">
            <span class="col-span-2 font-body text-[13px] text-muted md:col-span-1 md:text-[15px] md:text-ink">3 Nov</span><span class="font-body text-[15px] md:pr-4">Lindqvist Joinery <span class="text-muted">your employer, 4&#8239;%</span></span><span class="text-right"><span class="md:hidden">+ </span>320.00</span><span class="hidden md:block"></span><span class="hidden text-right text-muted md:block">181,212.06</span>
          </div>
          <div role="row" class="grid grid-cols-[1fr_auto] gap-x-4 border-b border-line py-3 md:grid-cols-[5.5rem_1fr_8.5rem_8.5rem_9.5rem] md:gap-x-0">
            <span class="col-span-2 font-body text-[13px] text-muted md:col-span-1 md:text-[15px] md:text-ink">30 Nov</span><span class="font-body text-[15px] md:pr-4">Investment growth <span class="text-muted">the month's ▲ 1.9&#8239;%</span></span><span class="text-right"><span class="md:hidden">+ </span>3,412.37</span><span class="hidden md:block"></span><span class="hidden text-right text-muted md:block">184,624.43</span>
          </div>
          <div role="row" class="grid grid-cols-[1fr_auto] gap-x-4 border-b border-line py-3 md:grid-cols-[5.5rem_1fr_8.5rem_8.5rem_9.5rem] md:gap-x-0">
            <span class="col-span-2 font-body text-[13px] text-muted md:col-span-1 md:text-[15px] md:text-ink">30 Nov</span><span class="font-body text-[15px] md:pr-4">Management charge <span class="text-muted">0.35&#8239;% a year, one twelfth</span></span><span class="hidden md:block"></span><span class="text-right"><span class="md:hidden">− </span>52.62</span><span class="hidden text-right text-muted md:block">184,571.81</span>
          </div>
          <div role="row" class="grid grid-cols-[1fr_auto] gap-x-4 border-b-[3px] border-double border-ink py-3 font-semibold md:grid-cols-[5.5rem_1fr_8.5rem_8.5rem_9.5rem] md:gap-x-0">
            <span class="col-span-2 font-body text-[13px] font-normal text-muted md:col-span-1 md:text-[15px] md:font-semibold md:text-ink">30 Nov</span><span class="font-body text-[15px] md:pr-4">Carried forward</span><span class="hidden text-right md:block">4,212.37</span><span class="hidden text-right md:block">52.62</span><span class="text-right">184,571.81</span>
          </div>
        </div>
        <p class="mt-5 max-w-[44rem] font-display text-[17px] leading-relaxed oldstyle-nums">Since then €800 went in on 3 December and markets moved ▼ €1,051.81, which brings you to €184,320 today. A fall between statements is not a fee and needs nothing from you.</p>
      </div>
    </section>
  </main>

  <footer data-name="Colophon" class="border-t-[3px] border-double border-ink">
    <div class="mx-auto grid max-w-[1376px] gap-6 px-5 py-8 text-[14px] leading-relaxed text-muted lg:grid-cols-[236px_1fr_auto] lg:px-16">
      <p class="font-display text-[17px] font-semibold text-ink">Hearth Mutual</p>
      <p class="max-w-[40rem] lg:pl-14">A pension cooperative owned by its 41,206 members since 1931. There are no shareholders: what the fund earns stays in members' pots. Next members' meeting Saturday 13 March 2027, Corn Exchange, Aldermoor.</p>
      <p class="lg:text-right">Members' desk <span class="font-medium text-ink tabular-nums">0808 157 0418</span><br />Weekdays 8 to 18. A person answers.</p>
    </div>
  </footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
