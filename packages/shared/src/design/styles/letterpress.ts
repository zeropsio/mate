import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400&family=IM+Fell+English+SC&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.955 0.018 88);
  --color-surface: oklch(0.925 0.022 86);
  --color-ink: oklch(0.25 0.03 265);
  --color-muted: oklch(0.48 0.025 265);
  --color-line: oklch(0.8 0.02 85);
  --color-brand: oklch(0.47 0.13 28);
  --color-brand-ink: oklch(0.97 0.015 88);
  --font-display: "IM Fell English SC", "EB Garamond", Georgia, serif;
  --font-body: "EB Garamond", Georgia, serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.02 265);
  --color-surface: oklch(0.24 0.022 265);
  --color-ink: oklch(0.92 0.02 86);
  --color-muted: oklch(0.72 0.02 86);
  --color-line: oklch(0.36 0.02 265);
  --color-brand: oklch(0.68 0.13 32);
  --color-brand-ink: oklch(0.2 0.02 265);
}
`;

const guidance = `Do
- One column, 34 to 38 em wide, centred like a printed sheet; body 20 to 21 px Garamond, leading 1.6.
- Titles in the Fell small capitals, letter-spaced 0.06em; a section opens with a fleuron (❦ ✣ ☙) and a drop cap.
- The ink is a deep blue-black pressed into cotton paper: titles get a faint impression (text-shadow 0 1px 0 of the surface colour).
- The red is for the issue number, a drop cap and the reply link; nothing else.
- Separate sections with a centred row of three dots or a short double rule.
- Sign a letter with a name in italic, then a place and a day.
- Working pages: fields are a bottom rule on the cotton paper with a small-caps label; tables are set like a printed index, a dotted leader and the figure; the column stays 38 em wide.
Never
- Sans serif, icons, filled buttons, cards or columns.
- More than one picture; if any, a line drawing like a woodcut.
- Bold type: emphasis is italic.`;

const sample = `<!doctype html>
<title>Letters from the Lowland, No. 48</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <main class="mx-auto max-w-[38rem] px-6 py-16 lg:py-24">
    <header data-name="Masthead" class="text-center">
      <p class="text-[13px] tracking-[0.3em] text-muted uppercase">A letter, every other Sunday</p>
      <h1 class="mt-5 font-display text-[44px] leading-tight tracking-[0.06em] [text-shadow:0_1px_0_var(--color-surface)] lg:text-[64px]">Letters from the Lowland</h1>
      <p class="mt-3 text-[17px] text-muted italic">Number <span class="text-brand not-italic">XLVIII</span> · the first frost · 14 November 2027</p>
      <div class="mx-auto mt-8 flex max-w-56 flex-col gap-[3px]" aria-hidden="true"><i class="h-px bg-ink"></i><i class="h-px bg-ink"></i></div>
    </header>

    <article data-name="Letter" class="mt-12 text-[20px] leading-[1.62] lg:text-[21px]">
      <p class="text-center text-[26px] text-brand" aria-hidden="true">❦</p>
      <h2 class="mt-4 text-center font-display text-[26px] tracking-[0.06em]">On keeping a fire in a damp house</h2>
      <p class="mt-8 hyphens-auto first-letter:float-left first-letter:mr-2 first-letter:font-display first-letter:text-[84px] first-letter:leading-[0.8] first-letter:text-brand" lang="en">There is a week, every year, when the dykes go silver before breakfast and the house decides it has had enough of being warm. The stove sulks. The kindling, dry on Tuesday, has drunk the river air overnight and will not take.</p>
      <p class="mt-5 indent-8 hyphens-auto" lang="en">My neighbour, who has lit the same range for fifty-one winters, says the trick is not the wood but the draught: open the low door a finger's width, wait for the chimney to remember which way is up, and only then feed it. I have tried this four mornings now. It works on three of them.</p>
      <p class="mt-5 indent-8 hyphens-auto" lang="en">On the fourth I sat with my coat on and read your letters instead, which is perhaps the point of a fire that will not light.</p>
      <p class="mt-10 text-center tracking-[0.6em] text-muted" aria-hidden="true">· · ·</p>
      <h2 class="mt-8 text-center font-display text-[22px] tracking-[0.06em]">From your letters</h2>
      <blockquote class="mt-6 border-l border-line pl-6 italic">“We burn apple prunings. They smell of the orchard and hiss like a kettle.”<footer class="mt-2 text-[17px] text-muted not-italic">— Ruth, at Oostkerke</footer></blockquote>
      <blockquote class="mt-6 border-l border-line pl-6 italic">“Newspaper twisted into knots, never balls. Balls burn in a breath.”<footer class="mt-2 text-[17px] text-muted not-italic">— Teun, on a barge at Damme</footer></blockquote>
      <p class="mt-12 text-right italic">With a warm hand, from a cold room,<br />Mariken<br /><span class="text-[17px] text-muted not-italic">Lissewege, Sunday</span></p>
    </article>

    <footer data-name="Reply" class="mt-16 border-t border-line pt-8 text-center text-[17px]">
      <p>Write back by post, or <a class="text-brand underline decoration-1 underline-offset-4">by letter here</a>. Every one is read; some are printed.</p>
      <p class="mt-3 text-[14px] tracking-[0.2em] text-muted uppercase">1,204 readers · set in Garamond · never a picture</p>
    </footer>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
