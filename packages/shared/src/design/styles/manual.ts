import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,500;0,700;1,400&family=Schibsted+Grotesk:wght@400;500;600;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.172 0.006 255);
  --color-surface: oklch(0.205 0.007 255);
  --color-well: oklch(0.142 0.006 255);
  --color-ink: oklch(0.945 0.006 85);
  --color-muted: oklch(0.72 0.01 255);
  --color-faint: oklch(0.61 0.01 255);
  --color-line: oklch(0.31 0.008 255);
  --color-brand: oklch(0.76 0.145 48);
  --color-brand-ink: oklch(0.17 0.02 48);
  --color-syn-key: oklch(0.8 0.06 290);
  --color-syn-str: oklch(0.83 0.09 145);
  --color-syn-num: oklch(0.82 0.08 230);
  --color-syn-fn: oklch(0.96 0.005 85);
  --color-syn-com: oklch(0.6 0.012 255);
  --font-display: "Schibsted Grotesk", "Helvetica Neue", Arial, sans-serif;
  --font-body: "Schibsted Grotesk", "Helvetica Neue", Arial, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, Menlo, monospace;
  --text-label: 0.6875rem;
  --text-label--line-height: 1rem;
  --text-code: 0.875rem;
  --text-code--line-height: 1.625rem;
}
@custom-variant light (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.985 0.004 85);
  --color-surface: oklch(0.955 0.006 85);
  --color-well: oklch(0.968 0.007 85);
  --color-ink: oklch(0.2 0.01 255);
  --color-muted: oklch(0.47 0.012 255);
  --color-faint: oklch(0.52 0.01 255);
  --color-line: oklch(0.87 0.008 85);
  --color-brand: oklch(0.52 0.17 42);
  --color-brand-ink: oklch(0.985 0.004 85);
  --color-syn-key: oklch(0.45 0.13 295);
  --color-syn-str: oklch(0.47 0.11 150);
  --color-syn-num: oklch(0.48 0.13 245);
  --color-syn-fn: oklch(0.2 0.01 255);
  --color-syn-com: oklch(0.5 0.012 255);
}
`;

const guidance = `Do
- Number every section the way a printed manual does (4, 4.1, 4.2) and hang the number in the left margin in font-mono text-label brand; the heading itself is font-display 26 to 28 px semibold, tracking-tight.
- Put margin notes beside the prose on wide screens: a 200 to 220 px column, font-body 13 px muted, opened by a small brand reference mark that also sits superscript in the sentence it explains. On a phone the note follows its paragraph, indented under a 1 px border-line.
- Make code the hero: full measure plus the margin column, bg-well (deeper than the page in night), text-code font-mono, line numbers in faint, a filename tab on the top rule, a Copy control with its shortcut. Colour syntax only with syn-key, syn-str, syn-num, syn-fn and syn-com spans.
- Mark one line per block at most: bg-brand/10 with a 2 px brand bar at its left edge, and say in a margin note why it matters.
- Set prose at 17 px, leading 1.65, 60 to 70 characters a line; inline code is font-mono 0.9em in ink with a 1 px border-line, no fill.
- Option tables: name in font-mono ink, type in syn-key, default in font-mono muted, explanation in body; rows divided by border-line, the head in font-mono text-label uppercase.
- Brand is one hue and appears only as marks: section numbers, reference marks, the current nav item's bar, the highlighted line, the callout's rule. Night is the base theme; check light too.
- Callouts are a 2 px brand rule on the left and a font-mono label (Caution, Note), never a tinted box.
- Working pages: fields are boxes on surface with a 1 px line and a mono label; tables are the option tables of a manual, name in mono, type in brand; headings keep their margin number.
Never
- A grey rounded box for code, a gradient, a shadow, or rounded corners above 4 px.
- A second accent hue for links, warnings or buttons: links are ink with a border-line underline that turns brand on hover.
- Icons from a set or emoji in the nav, callouts or headings; numbers and words carry the hierarchy.
- Centred text, a hero, cards in a grid, or headings without their section number.
- Prose wider than 70 characters, or margin notes longer than four short lines.
- Syntax colours outside code, or brand inside code except the highlighted line's bar.
- Code that wraps on a phone: let the block scroll sideways inside overflow-x-auto, never the page.`;

const sample = `<!doctype html>
<title>Retries and backoff · Ferry manual</title>
<meta name="viewport" content="width=1440" />
<body lang="en" class="bg-paper text-ink font-body antialiased">
  <header data-name="Top bar" class="sticky top-0 z-10 border-b border-line bg-paper">
    <div class="flex h-14 items-center gap-4 px-4 lg:gap-8 lg:px-8">
      <a class="flex items-center gap-2.5">
        <svg viewBox="0 0 20 20" class="size-5" aria-hidden="true"><rect x="2" y="4" width="16" height="3" class="fill-ink" /><rect x="2" y="9" width="11" height="3" class="fill-ink" /><rect x="2" y="14" width="6" height="3" class="fill-brand" /></svg>
        <span class="font-display text-lg font-bold tracking-tight">Ferry</span>
        <span class="font-mono text-label text-muted">manual</span>
      </a>
      <span class="hidden rounded-sm border border-line px-1.5 font-mono text-label text-muted sm:inline">v2.4</span>
      <nav class="hidden gap-6 text-sm text-muted lg:flex">
        <a class="text-ink">Guide</a><a>Reference</a><a>Changelog</a><a>Source</a>
      </nav>
      <div class="ml-auto hidden h-8 w-72 items-center gap-2 rounded-sm border border-line px-2.5 text-sm text-muted md:flex">
        <svg viewBox="0 0 16 16" class="size-3.5 fill-none stroke-muted" stroke-width="1.5" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" /></svg>
        <span>Search the manual</span>
        <kbd class="ml-auto rounded-sm border border-line px-1 font-mono text-label">/</kbd>
      </div>
      <button class="ml-auto h-8 rounded-sm border border-line px-3 font-mono text-label uppercase tracking-wider md:hidden">Menu</button>
    </div>
  </header>

  <div class="lg:grid lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)_224px]">
    <aside data-name="Sections" class="hidden border-r border-line px-6 py-8 lg:block">
      <p class="font-mono text-label uppercase tracking-[0.14em] text-faint">Guide</p>
      <ol class="mt-3 space-y-0.5 text-[15px]">
        <li><a class="flex gap-3 py-1.5 text-muted"><span class="w-5 font-mono text-label leading-6 text-faint">1</span>Introduction</a></li>
        <li><a class="flex gap-3 py-1.5 text-muted"><span class="w-5 font-mono text-label leading-6 text-faint">2</span>Producing jobs</a></li>
        <li><a class="flex gap-3 py-1.5 text-muted"><span class="w-5 font-mono text-label leading-6 text-faint">3</span>Workers and leases</a></li>
        <li class="relative">
          <span class="absolute top-2 bottom-2 -left-6 w-0.5 bg-brand"></span>
          <a class="flex gap-3 py-1.5 font-medium text-ink"><span class="w-5 font-mono text-label leading-6 text-brand">4</span>Retries and backoff</a>
          <ol class="mb-2 ml-8 space-y-1 border-l border-line pl-3 text-sm text-muted">
            <li>When Ferry retries</li><li class="text-ink">Backoff curves</li><li>Options</li><li>Retries in SQL</li>
          </ol>
        </li>
        <li><a class="flex gap-3 py-1.5 text-muted"><span class="w-5 font-mono text-label leading-6 text-faint">5</span>Dead letters</a></li>
        <li><a class="flex gap-3 py-1.5 text-muted"><span class="w-5 font-mono text-label leading-6 text-faint">6</span>Scheduled jobs</a></li>
        <li><a class="flex gap-3 py-1.5 text-muted"><span class="w-5 font-mono text-label leading-6 text-faint">7</span>Idempotency keys</a></li>
      </ol>
      <p class="mt-8 font-mono text-label uppercase tracking-[0.14em] text-faint">Operating</p>
      <ol class="mt-3 space-y-0.5 text-[15px] text-muted">
        <li><a class="flex gap-3 py-1.5"><span class="w-5 font-mono text-label leading-6 text-faint">8</span>Migrations</a></li>
        <li><a class="flex gap-3 py-1.5"><span class="w-5 font-mono text-label leading-6 text-faint">9</span>Partitioning queues</a></li>
        <li><a class="flex gap-3 py-1.5"><span class="w-5 font-mono text-label leading-6 text-faint">10</span>Metrics and traces</a></li>
      </ol>
      <p class="mt-8 font-mono text-label uppercase tracking-[0.14em] text-faint">Reference</p>
      <ol class="mt-3 space-y-0.5 text-[15px] text-muted">
        <li><a class="flex gap-3 py-1.5"><span class="w-5 font-mono text-label leading-6 text-faint">A</span>TypeScript API</a></li>
        <li><a class="flex gap-3 py-1.5"><span class="w-5 font-mono text-label leading-6 text-faint">B</span>SQL schema</a></li>
        <li><a class="flex gap-3 py-1.5"><span class="w-5 font-mono text-label leading-6 text-faint">C</span>ferry CLI</a></li>
      </ol>
    </aside>

    <main data-name="Article" class="min-w-0 px-5 pt-8 pb-16 lg:pt-14 lg:pr-12 lg:pl-20">
            <header data-name="Title" class="relative mt-3 lg:mt-0">
        <span class="hidden font-mono text-[56px] leading-none font-medium text-brand lg:absolute lg:block lg:top-1 lg:-left-[4.25rem] lg:text-[56px]">4</span>
        <p class="font-mono text-label uppercase tracking-[0.14em] text-muted"><span class="text-brand lg:text-muted">Chapter 4</span> · Handling failure<span class="hidden sm:inline"> · 9 min</span></p>
        <h1 class="mt-2 font-display text-[40px] leading-[1.02] font-bold tracking-[-0.03em] lg:mt-0 lg:text-[60px]">Retries and backoff</h1>
        <p class="mt-5 max-w-[38rem] text-lg leading-relaxed text-muted lg:text-xl">A job that throws is not lost. Ferry writes the failure, waits, and runs the job again, until it succeeds or runs out of attempts. This chapter is how to choose the wait.</p>
      </header>

      <section data-name="4.1 When Ferry retries" class="mt-12 lg:mt-16">
        <h2 class="relative flex items-baseline gap-3 font-display text-[26px] leading-tight font-semibold tracking-tight lg:block"><span class="font-mono text-sm font-medium text-brand lg:absolute lg:top-2 lg:-left-14">4.1</span>When Ferry retries a job</h2>
        <div class="mt-4 grid gap-4 xl:grid-cols-[minmax(0,38rem)_13rem] xl:gap-12">
          <p class="text-[17px] leading-[1.65]">An attempt fails when the handler throws, when its promise rejects, or when it outlives its <code class="rounded-sm border border-line px-1 font-mono text-[0.9em]">timeout</code>. Ferry then writes a row to <code class="rounded-sm border border-line px-1 font-mono text-[0.9em]">ferry.job_attempts</code>, sets the job's <code class="rounded-sm border border-line px-1 font-mono text-[0.9em]">run_after</code> to a moment in the future, and releases its lease. Any worker may pick it up again; it need not be the one that failed.<sup class="ml-0.5 font-mono text-[11px] text-brand">a</sup></p>
          <p class="border-l border-line pl-3 text-[13px] leading-5 text-muted xl:border-0 xl:pl-0"><span class="mr-1 font-mono text-brand">a</span>A job that returns is never retried. To end one early without failing, return <code class="font-mono text-ink">Outcome.skip()</code>.</p>
        </div>
        <div data-name="Callout" class="mt-8 max-w-[38rem] border-l-2 border-brand py-1 pl-5">
          <p class="font-mono text-label font-medium uppercase tracking-[0.14em] text-brand">Caution · at least once</p>
          <p class="mt-2 text-[15px] leading-relaxed">A worker that crashes after charging a card but before committing will charge it again on the next attempt. Make the handler idempotent, or give the job an idempotency key (7.2).</p>
        </div>
      </section>

      <section data-name="4.2 Backoff curves" class="mt-14 lg:mt-20">
        <h2 class="relative flex items-baseline gap-3 font-display text-[26px] leading-tight font-semibold tracking-tight lg:block"><span class="font-mono text-sm font-medium text-brand lg:absolute lg:top-2 lg:-left-14">4.2</span>Backoff curves</h2>
        <div class="mt-4 grid gap-4 xl:grid-cols-[minmax(0,38rem)_13rem] xl:gap-12">
          <p class="text-[17px] leading-[1.65]">The backoff decides how long a failed job sleeps before attempt <i>n</i>. A payment provider that is down for a minute wants short waits that grow fast; a partner API with a rate limit wants long, even ones. The queue below sends invoices and retries everything except a voided invoice.<sup class="ml-0.5 font-mono text-[11px] text-brand">b</sup></p>
          <p class="border-l border-line pl-3 text-[13px] leading-5 text-muted xl:border-0 xl:pl-0"><span class="mr-1 font-mono text-brand">b</span>Line 6 is the whole policy. Each wait is base × factor<sup>n−2</sup>, capped at <span class="font-mono text-ink">max</span>, then spread by <span class="font-mono text-ink">jitter</span>.</p>
        </div>

        <figure data-name="Code: TypeScript" class="-mx-5 mt-8 lg:mx-0 lg:-ml-16">
          <div class="flex items-end justify-between">
            <span class="-mb-px ml-5 flex items-center gap-2 border border-b-0 lg:ml-16 border-line bg-well px-3 py-1.5 font-mono text-label text-ink">
              <span class="size-1.5 bg-brand"></span>src/queues/invoices.ts
            </span>
            <button class="mr-5 mb-1.5 flex items-center gap-2 font-mono text-label text-muted lg:mr-0">Copy <kbd class="rounded-sm border border-line px-1">C</kbd></button>
          </div>
          <div class="overflow-x-auto border-t border-line bg-well py-4 font-mono text-code [font-variant-ligatures:none]">
            <div class="w-max min-w-full">
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">1</span><span class="pr-6 whitespace-pre"><span class="text-syn-key">import</span> { defineQueue, backoff } <span class="text-syn-key">from</span> <span class="text-syn-str">"@ferry/core"</span>;</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">2</span><span class="pr-6 whitespace-pre"><span class="text-syn-key">import</span> { mailer } <span class="text-syn-key">from</span> <span class="text-syn-str">"../mail"</span>;</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">3</span><span class="pr-6 whitespace-pre"> </span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">4</span><span class="pr-6 whitespace-pre"><span class="text-syn-key">export const</span> invoices = <span class="text-syn-fn font-medium">defineQueue</span>(<span class="text-syn-str">"invoices.send"</span>, {</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">5</span><span class="pr-6 whitespace-pre">  maxAttempts: <span class="text-syn-num">8</span>,</span></div>
              <div class="relative flex bg-brand/10"><span class="absolute inset-y-0 left-0 w-0.5 bg-brand"></span><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-brand select-none">6</span><span class="pr-6 whitespace-pre">  backoff: backoff.<span class="text-syn-fn font-medium">exponential</span>({ base: <span class="text-syn-str">"2s"</span>, factor: <span class="text-syn-num">2</span>, max: <span class="text-syn-str">"15m"</span> }),</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">7</span><span class="pr-6 whitespace-pre">  jitter: <span class="text-syn-num">0.2</span>,</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">8</span><span class="pr-6 whitespace-pre">  retryOn: (err) <span class="text-syn-key">=&gt;</span> err.code !== <span class="text-syn-str">"INVOICE_VOID"</span>,</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">9</span><span class="pr-6 whitespace-pre">});</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">10</span><span class="pr-6 whitespace-pre"> </span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">11</span><span class="pr-6 whitespace-pre">invoices.<span class="text-syn-fn font-medium">work</span>(<span class="text-syn-key">async</span> (job, ctx) <span class="text-syn-key">=&gt;</span> {</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">12</span><span class="pr-6 whitespace-pre">  <span class="text-syn-key">const</span> invoice = <span class="text-syn-key">await</span> ctx.db.invoices.<span class="text-syn-fn font-medium">find</span>(job.data.invoiceId);</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">13</span><span class="pr-6 whitespace-pre">  <span class="text-syn-key">await</span> mailer.<span class="text-syn-fn font-medium">send</span>(invoice); <span class="text-syn-com italic">// a 5xx throws, so Ferry retries it</span></span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">14</span><span class="pr-6 whitespace-pre">});</span></div>
            </div>
          </div>
        </figure>

        <div class="mt-10 grid gap-4 xl:grid-cols-[minmax(0,1fr)_13rem] xl:gap-12">
          <figure data-name="Figure 4.2" class="min-w-0">
            <div class="overflow-x-auto">
              <svg viewBox="0 0 640 176" class="h-auto w-[560px] sm:w-full" role="img" aria-label="When each of eight attempts runs under three backoff strategies">
                <g class="fill-muted font-mono" font-size="11">
                  <text x="0" y="40">fixed 30s</text><text x="0" y="80">linear 10s</text><text x="0" y="120" class="fill-ink">exponential</text>
                </g>
                <g class="stroke-line" stroke-width="1">
                  <path d="M96 36 H630 M96 76 H630 M96 116 H630" />
                  <path d="M96 146 H630" class="stroke-faint" />
                  <path d="M96 146 v5 M185 146 v5 M274 146 v5 M363 146 v5 M452 146 v5 M541 146 v5 M630 146 v5" class="stroke-faint" />
                </g>
                <g class="fill-faint font-mono" font-size="10" text-anchor="middle">
                  <text x="96" y="166">0</text><text x="185" y="166">1 min</text><text x="274" y="166">2 min</text><text x="363" y="166">3 min</text><text x="452" y="166">4 min</text><text x="541" y="166">5 min</text>
                </g>
                <g class="fill-paper stroke-muted" stroke-width="1.5">
                  <circle cx="96" cy="36" r="3.5" /><circle cx="140.5" cy="36" r="3.5" /><circle cx="185" cy="36" r="3.5" /><circle cx="229.5" cy="36" r="3.5" /><circle cx="274" cy="36" r="3.5" /><circle cx="318.5" cy="36" r="3.5" /><circle cx="363" cy="36" r="3.5" /><circle cx="407.5" cy="36" r="3.5" />
                  <circle cx="96" cy="76" r="3.5" /><circle cx="110.8" cy="76" r="3.5" /><circle cx="140.5" cy="76" r="3.5" /><circle cx="185" cy="76" r="3.5" /><circle cx="244.3" cy="76" r="3.5" /><circle cx="318.5" cy="76" r="3.5" /><circle cx="407.5" cy="76" r="3.5" /><circle cx="511.3" cy="76" r="3.5" />
                </g>
                <rect x="96" y="111" width="376.7" height="10" class="fill-brand/15" />
                <g class="fill-brand">
                  <circle cx="96" cy="116" r="3.5" /><circle cx="99" cy="116" r="3.5" /><circle cx="104.9" cy="116" r="3.5" /><circle cx="116.8" cy="116" r="3.5" /><circle cx="140.5" cy="116" r="3.5" /><circle cx="188" cy="116" r="3.5" /><circle cx="282.9" cy="116" r="3.5" /><circle cx="472.7" cy="116" r="3.5" />
                </g>
                <text x="480" y="104" class="fill-ink font-mono" font-size="10">attempt 8 · 4m 14s</text>
              </svg>
            </div>
            <figcaption class="mt-3 max-w-[38rem] text-[13px] leading-5 text-muted"><span class="font-mono text-ink">Fig. 4.2</span> When each of eight attempts runs, without jitter. Exponential retries crowd the first minute, when most outages end, and then back right off.</figcaption>
          </figure>
          <p class="border-l border-line pl-3 text-[13px] leading-5 text-muted xl:border-0 xl:pt-24 xl:pl-0"><span class="mr-1 font-mono text-brand">c</span>With jitter 0.2 the eighth attempt lands between 3 min 23 s and 5 min 5 s, so a thousand failed jobs do not return in the same second.</p>
        </div>
      </section>

      <section data-name="4.3 Options" class="mt-14 lg:mt-20">
        <h2 class="relative flex items-baseline gap-3 font-display text-[26px] leading-tight font-semibold tracking-tight lg:block"><span class="font-mono text-sm font-medium text-brand lg:absolute lg:top-2 lg:-left-14">4.3</span>Options</h2>
        <p class="mt-4 max-w-[38rem] text-[17px] leading-[1.65]">Set these on <code class="rounded-sm border border-line px-1 font-mono text-[0.9em]">defineQueue</code> for every job in the queue, or on <code class="rounded-sm border border-line px-1 font-mono text-[0.9em]">enqueue</code> for one job. Durations are strings with a unit: <span class="font-mono text-[0.9em]">ms</span>, <span class="font-mono text-[0.9em]">s</span>, <span class="font-mono text-[0.9em]">m</span>, <span class="font-mono text-[0.9em]">h</span>.</p>
        <div data-name="Options table" class="mt-6 border-t border-ink text-[15px] md:border-t-0 [font-variant-ligatures:none]">
          <div class="hidden gap-x-6 border-b border-ink py-2 font-mono text-label uppercase tracking-[0.12em] text-muted md:grid md:grid-cols-[8.5rem_10rem_12rem_minmax(0,1fr)]"><span>Name</span><span>Type</span><span>Default</span><span>What it does</span></div>
          <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line py-3 md:grid-cols-[8.5rem_10rem_12rem_minmax(0,1fr)] md:gap-x-6"><span class="font-mono text-sm text-ink">maxAttempts</span><span class="font-mono text-sm text-syn-key">number</span><span class="order-4 col-span-2 font-mono text-sm text-muted md:order-none md:col-span-1"><span class="text-faint md:hidden">default </span>5</span><span class="order-3 col-span-2 leading-snug md:order-none md:col-span-1">Attempts in all, the first included. <span class="font-mono text-sm">1</span> turns retries off.</span></div>
          <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line py-3 md:grid-cols-[8.5rem_10rem_12rem_minmax(0,1fr)] md:gap-x-6"><span class="font-mono text-sm text-ink">backoff</span><span class="font-mono text-sm text-syn-key">Backoff</span><span class="order-4 col-span-2 font-mono text-sm text-muted md:order-none md:col-span-1"><span class="text-faint md:hidden">default </span>exponential(1s, 2, 10m)</span><span class="order-3 col-span-2 leading-snug md:order-none md:col-span-1">How long to wait before attempt <i>n</i>: fixed, linear, exponential or your own function.</span></div>
          <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line py-3 md:grid-cols-[8.5rem_10rem_12rem_minmax(0,1fr)] md:gap-x-6"><span class="font-mono text-sm text-ink">jitter</span><span class="font-mono text-sm text-syn-key">number 0–1</span><span class="order-4 col-span-2 font-mono text-sm text-muted md:order-none md:col-span-1"><span class="text-faint md:hidden">default </span>0.1</span><span class="order-3 col-span-2 leading-snug md:order-none md:col-span-1">Spreads each wait by up to this share, either way.</span></div>
          <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line py-3 md:grid-cols-[8.5rem_10rem_12rem_minmax(0,1fr)] md:gap-x-6"><span class="font-mono text-sm text-ink">retryOn</span><span class="font-mono text-sm text-syn-key">(err) =&gt; boolean</span><span class="order-4 col-span-2 font-mono text-sm text-muted md:order-none md:col-span-1"><span class="text-faint md:hidden">default </span>every error</span><span class="order-3 col-span-2 leading-snug md:order-none md:col-span-1">Return false to fail the job at once, with no more attempts.</span></div>
          <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line py-3 md:grid-cols-[8.5rem_10rem_12rem_minmax(0,1fr)] md:gap-x-6"><span class="font-mono text-sm text-ink">timeout</span><span class="font-mono text-sm text-syn-key">Duration</span><span class="order-4 col-span-2 font-mono text-sm text-muted md:order-none md:col-span-1"><span class="text-faint md:hidden">default </span>"30s"</span><span class="order-3 col-span-2 leading-snug md:order-none md:col-span-1">An attempt that runs longer is failed and its lease released.</span></div>
          <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line py-3 md:grid-cols-[8.5rem_10rem_12rem_minmax(0,1fr)] md:gap-x-6"><span class="font-mono text-sm text-ink">onExhausted</span><span class="font-mono text-sm text-syn-key">"dead" | "drop"</span><span class="order-4 col-span-2 font-mono text-sm text-muted md:order-none md:col-span-1"><span class="text-faint md:hidden">default </span>"dead"</span><span class="order-3 col-span-2 leading-snug md:order-none md:col-span-1">After the last attempt: keep the job in <span class="font-mono text-sm">ferry.dead</span> (chapter 5) or delete it.</span></div>
        </div>
      </section>

      <section data-name="4.4 Retries in SQL" class="mt-14 lg:mt-20">
        <h2 class="relative flex items-baseline gap-3 font-display text-[26px] leading-tight font-semibold tracking-tight lg:block"><span class="font-mono text-sm font-medium text-brand lg:absolute lg:top-2 lg:-left-14">4.4</span>Retries in SQL</h2>
        <div class="mt-4 grid gap-4 xl:grid-cols-[minmax(0,38rem)_13rem] xl:gap-12">
          <p class="text-[17px] leading-[1.65]">Every attempt is a row, so the question “how often does the invoice mailer fail, and how long do jobs wait?” is one query in <span class="font-mono text-[0.9em]">psql</span>.<sup class="ml-0.5 font-mono text-[11px] text-brand">d</sup></p>
          <p class="border-l border-line pl-3 text-[13px] leading-5 text-muted xl:border-0 xl:pl-0"><span class="mr-1 font-mono text-brand">d</span>Attempt rows are kept for 14 days. <span class="font-mono text-ink">ferry.retention</span> changes it (B.3).</p>
        </div>
        <figure data-name="Code: SQL" class="-mx-5 mt-8 lg:mx-0 lg:-ml-16">
          <div class="flex items-end justify-between">
            <span class="-mb-px ml-5 flex items-center gap-2 border border-b-0 lg:ml-16 border-line bg-well px-3 py-1.5 font-mono text-label text-ink"><span class="size-1.5 bg-faint"></span>psql · ferry_prod</span>
            <button class="mr-5 mb-1.5 flex items-center gap-2 font-mono text-label text-muted lg:mr-0">Copy <kbd class="rounded-sm border border-line px-1">C</kbd></button>
          </div>
          <div class="overflow-x-auto border-t border-line bg-well py-4 font-mono text-code [font-variant-ligatures:none]">
            <div class="w-max min-w-full">
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">1</span><span class="pr-6 whitespace-pre"><span class="text-syn-key">select</span> attempt, <span class="text-syn-fn font-medium">count</span>(*) <span class="text-syn-key">as</span> failures,</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">2</span><span class="pr-6 whitespace-pre">       <span class="text-syn-fn font-medium">percentile_disc</span>(<span class="text-syn-num">0.5</span>) <span class="text-syn-key">within group</span> (<span class="text-syn-key">order by</span> run_after - failed_at) <span class="text-syn-key">as</span> median_wait</span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">3</span><span class="pr-6 whitespace-pre">  <span class="text-syn-key">from</span> ferry.job_attempts</span></div>
              <div class="relative flex bg-brand/10"><span class="absolute inset-y-0 left-0 w-0.5 bg-brand"></span><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-brand select-none">4</span><span class="pr-6 whitespace-pre"> <span class="text-syn-key">where</span> queue = <span class="text-syn-str">'invoices.send'</span> <span class="text-syn-key">and</span> failed_at &gt; now() - <span class="text-syn-key">interval</span> <span class="text-syn-str">'24 hours'</span></span></div>
              <div class="flex"><span class="w-10 shrink-0 pr-4 text-right lg:w-16 lg:pr-5 text-faint select-none">5</span><span class="pr-6 whitespace-pre"> <span class="text-syn-key">group by</span> attempt <span class="text-syn-key">order by</span> attempt;</span></div>
            </div>
            <div class="mt-4 w-max min-w-full border-t border-line pt-4 pl-10 text-muted lg:pl-16">
              <div class="grid grid-cols-[5rem_6rem_8rem] whitespace-pre"><span>attempt</span><span class="text-right">failures</span><span class="text-right">median_wait</span></div>
              <div class="grid grid-cols-[5rem_6rem_8rem] whitespace-pre text-ink tabular-nums"><span>1</span><span class="text-right">1,284</span><span class="text-right">00:00:02</span></div>
              <div class="grid grid-cols-[5rem_6rem_8rem] whitespace-pre text-ink tabular-nums"><span>2</span><span class="text-right">311</span><span class="text-right">00:00:04</span></div>
              <div class="grid grid-cols-[5rem_6rem_8rem] whitespace-pre text-ink tabular-nums"><span>3</span><span class="text-right">74</span><span class="text-right">00:00:08</span></div>
              <div class="grid grid-cols-[5rem_6rem_8rem] whitespace-pre text-ink tabular-nums"><span>4</span><span class="text-right">19</span><span class="text-right">00:00:16</span></div>
              <div class="grid grid-cols-[5rem_6rem_8rem] whitespace-pre text-ink tabular-nums"><span>5</span><span class="text-right">6</span><span class="text-right">00:00:32</span></div>
              <div class="mt-1 text-syn-com italic">(5 rows)</div>
            </div>
          </div>
        </figure>
        <p class="mt-6 max-w-[38rem] text-[17px] leading-[1.65]">Read it downwards: of 1,284 first attempts that failed yesterday, six were still failing at the fifth. If the bottom rows grow, the provider is not having a bad minute; move the queue to <code class="rounded-sm border border-line px-1 font-mono text-[0.9em]">backoff.fixed("5m")</code> until it recovers.</p>
      </section>

      <nav data-name="Pager" class="mt-16 grid gap-px border-y border-line sm:grid-cols-2">
        <a class="py-5 sm:pr-6"><span class="font-mono text-label uppercase tracking-[0.14em] text-muted">Previous · 3</span><span class="mt-1 block font-display text-xl font-semibold">Workers and leases</span></a>
        <a class="border-t border-line py-5 sm:border-t-0 sm:border-l sm:pl-6 sm:text-right"><span class="font-mono text-label uppercase tracking-[0.14em] text-muted">Next · 5</span><span class="mt-1 block font-display text-xl font-semibold">Dead letters</span></a>
      </nav>
    </main>

    <aside data-name="On this page" class="hidden xl:block">
      <div class="sticky top-14 px-6 py-14">
        <p class="font-mono text-label uppercase tracking-[0.14em] text-faint">On this page</p>
        <ol class="mt-3 space-y-2 text-sm text-muted">
          <li class="flex gap-3"><span class="w-7 font-mono text-label leading-5 text-faint">4.1</span>When Ferry retries</li>
          <li class="relative flex gap-3 text-ink"><span class="absolute top-0.5 bottom-0.5 -left-6 w-0.5 bg-brand"></span><span class="w-7 font-mono text-label leading-5 text-brand">4.2</span>Backoff curves</li>
          <li class="flex gap-3"><span class="w-7 font-mono text-label leading-5 text-faint">4.3</span>Options</li>
          <li class="flex gap-3"><span class="w-7 font-mono text-label leading-5 text-faint">4.4</span>Retries in SQL</li>
        </ol>
        <dl class="mt-10 space-y-3 border-t border-line pt-5 text-[13px]">
          <div><dt class="font-mono text-label uppercase tracking-[0.14em] text-faint">Applies to</dt><dd class="mt-0.5 font-mono text-ink">@ferry/core 2.4.x</dd></div>
          <div><dt class="font-mono text-label uppercase tracking-[0.14em] text-faint">Postgres</dt><dd class="mt-0.5 font-mono text-ink">14 to 17</dd></div>
          <div><dt class="font-mono text-label uppercase tracking-[0.14em] text-faint">Revised</dt><dd class="mt-0.5 font-mono text-ink">11 Dec 2026</dd></div>
        </dl>
        <div class="mt-8 space-y-2 font-mono text-label text-muted">
          <p class="flex justify-between"><span>Previous</span><kbd class="rounded-sm border border-line px-1">[</kbd></p>
          <p class="flex justify-between"><span>Next</span><kbd class="rounded-sm border border-line px-1">]</kbd></p>
          <p class="flex justify-between"><span>Edit this page</span><kbd class="rounded-sm border border-line px-1">E</kbd></p>
        </div>
      </div>
    </aside>
  </div>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
