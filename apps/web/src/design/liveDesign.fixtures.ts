/**
 * A turn that draws in the Mate's design, for the live card harness (`?script=design`): a real
 * turn's length and shape (thoughts between, reads, a page written in several pieces, looks in the
 * browser, the answer streaming), with the design's files as they stand at each second.
 *
 * - `?pages=one` (the default) one page that stood is changed; `new` a new page in pieces;
 *   `three` a new design of three pages; `six`; `twenty`; `phone` a phone's page of a desktop one;
 *   `theme` the theme alone; `removed` a page taken away; `versions` three versions of one page;
 * - `?by=steps` (the default) its calls name the files they write; `command` it writes through a
 *   shell, which names no file, and the server says what was drawn a second later (`drew`);
 *   `agents` three subagents write a page each at once while it waits on them;
 * - `?then` it works on something else for minutes after it drew;
 * - `?kept=<file>` (with `pages=versions`) that version was kept after the turn: the others are gone
 *   and it is the page.
 *
 * Fixtures only, all invented.
 */
import type { DesignText } from "@t3tools/shared/design/model";

import type { SheetHand } from "~/components/zerops/designs/app/TurnDesigns";
import type { DrawnFile } from "~/components/zerops/designs/app/drawnFiles.logic";
import type { GivenHistory } from "~/components/zerops/designs/app/usePagesThen";

import { CHECKOUT_PATH, PANEL_DESIGN_FILES } from "./designs.screens.fixtures";
import type { LiveItem as Item, LiveRun as Run } from "./liveCardHarness";

/** What the harness's address asks of the run. */
export interface DrawingAsk {
  readonly pages: string;
  readonly by: string;
  readonly then: boolean;
  readonly kept: string | null;
  /**
   * What happened to the design after the turn: `changed` a person drew on its first page since
   * (the history holds the turn's own state), `unsaved` the same with no saved history to read.
   */
  readonly since: string | null;
  /** The harness's clock: the ISO time of a second of the run. */
  readonly iso: (second: number) => string;
}
let BY = "steps";
let THEN = false;
let KEPT: string | null = null;
let ISO: (second: number) => string = () => "";

const DESIGN_PATH = CHECKOUT_PATH;
const CHECKOUT = PANEL_DESIGN_FILES[CHECKOUT_PATH] ?? new Map<string, DesignText>();
const pageOf = (design: string, file: string) => PANEL_DESIGN_FILES[design]?.get(file)?.text ?? "";
const HOME = pageOf(CHECKOUT_PATH, "home.html");
const BAG = pageOf(CHECKOUT_PATH, "cart.html");
const PAY = pageOf(CHECKOUT_PATH, "pay-phone.html");
const PLANS = pageOf("app/design/pricing", "subscriptions.html");
const WELCOME = pageOf("app/design/onboarding", "welcome.html");
const TASTE = pageOf("app/design/onboarding", "taste.html");
const titled = (text: string, title: string) =>
  text.replace(/<title>.*<\/title>/u, `<title>${title}</title>`);

/** A page as far as its `piece`th of `of` pieces: its head, and that much of its body's lines. */
function pieceOf(text: string, piece: number, of: number): string {
  if (piece >= of) return text;
  const lines = text.split("\n");
  const body = lines.findIndex((line) => line.startsWith("<body"));
  const end = lines.findIndex((line) => line.startsWith("</body"));
  const kept = Math.max(1, Math.round(((end - body - 1) * piece) / of));
  return [...lines.slice(0, body + 1 + kept), "</body>", ""].join("\n");
}

const HOME_PHONE = `<!doctype html>
<title>Home, phone</title>
<meta name="viewport" content="width=390, height=844" />
<body class="bg-page font-body text-ink">
  <header class="flex items-center justify-between px-5 py-4"><span class="font-display text-xl">Hearth &amp; Hull</span><span class="text-sm text-muted">Bag · 2</span></header>
  <section data-name="Hero" class="px-5 pt-6">
    <p class="text-xs uppercase tracking-[0.2em] text-brand">Roasted on Tuesdays</p>
    <h1 class="mt-4 font-display text-4xl leading-[1.05]">Small lots from farms we visit every harvest.</h1>
    <p class="mt-4 text-muted">Three coffees a season, roasted the week they ship.</p>
    <x-button class="mt-6 w-full" label="Shop this season"></x-button>
  </section>
  <div class="mx-5 mt-8 aspect-[4/3] rounded-3xl bg-[radial-gradient(circle_at_30%_25%,oklch(0.78_0.09_70),oklch(0.45_0.11_40)_70%)]"></div>
  <section data-name="This season" class="grid gap-3 px-5 py-8">
    <article class="rounded-2xl border border-line bg-card p-5"><h3 class="font-display text-2xl">Kiamabara</h3><p class="text-sm text-muted">Kenya · blackcurrant, raw sugar</p><p class="mt-3 text-lg">€18 · 250 g</p></article>
    <article class="rounded-2xl border border-line bg-card p-5"><h3 class="font-display text-2xl">La Primavera</h3><p class="text-sm text-muted">Guatemala · cocoa, red apple</p><p class="mt-3 text-lg">€15 · 250 g</p></article>
  </section>
</body>
`;

/** Home as the turn leaves it, a change at a time: its headline, its kicker, its prices, its press. */
const HOME_CHANGES: ReadonlyArray<readonly [string, string]> = [
  [
    "Small lots from farms we visit every harvest.",
    "This season: three coffees, each with its farm.",
  ],
  ["Roasted on Tuesdays", "Autumn harvest"],
  ['<p class="mt-4 text-lg">€18 · 250 g</p>', '<p class="mt-4 font-display text-3xl">€18</p>'],
  ['<p class="mt-4 text-lg">€15 · 250 g</p>', '<p class="mt-4 font-display text-3xl">€15</p>'],
  ['<p class="mt-4 text-lg">€17 · 250 g</p>', '<p class="mt-4 font-display text-3xl">€17</p>'],
  ["Shop this season", "Choose your coffee"],
];
const homeAfter = (changes: number) =>
  HOME_CHANGES.slice(0, changes).reduce((text, [from, to]) => text.replace(from, to), HOME);

const THEME = CHECKOUT.get("theme.css")?.text ?? "";
const THEME_AFTER = THEME.replace("oklch(0.52 0.13 45)", "oklch(0.5 0.12 150)");

/** What a write left of a file as it landed: null, the file is gone. */
interface Landed {
  readonly from: number;
  readonly at: number;
  readonly file: string;
  readonly text: string | null;
  readonly how: "added" | "changed" | "removed";
  /** A call of the run names the file; else only the server's word says it was drawn. */
  readonly named: boolean;
  readonly by: string;
}

const FACES = ["coral:pentagon", "amber:hexagon", "violet:clover"] as const;
const HELPERS = ["Ana", "Mira", "Ben"] as const;

const look = (file: string | null) =>
  file === null
    ? `http://127.0.0.1:3773/api/mate/design/sheet?design=${encodeURIComponent(DESIGN_PATH)}`
    : `http://127.0.0.1:3773/api/mate/design/screen?design=${encodeURIComponent(DESIGN_PATH)}&screen=${file}`;

const heredoc = (file: string) =>
  [
    "python3 - <<'PY'",
    "from pathlib import Path",
    `page = Path('${DESIGN_PATH}/${file}')`,
    "text = page.read_text() if page.exists() else ''",
    "page.write_text(render(text))",
    "PY",
  ].join("\n");

/** The run as it is built, a step after another on one clock. */
function script(base: ReadonlyMap<string, DesignText>) {
  let t = 0.3;
  let n = 0;
  const items: Item[] = [];
  const landed: Landed[] = [];
  const id = (kind: string) => `${kind}${String(++n)}`;
  const api = {
    now: () => t,
    wait(seconds: number) {
      t += seconds;
    },
    think(seconds: number, text: string) {
      items.push({ id: id("t"), kind: "thought", start: t, end: t + seconds, text });
      t += seconds + 0.3;
    },
    read(...names: string[]) {
      for (const name of names) {
        items.push({
          id: id("r"),
          kind: "read",
          start: t,
          end: t + 0.12,
          name: `${DESIGN_PATH}/${name}`,
        });
        t += 0.2;
      }
      t += 0.3;
    },
    search(pattern: string) {
      items.push({ id: id("s"), kind: "search", start: t, end: t + 0.2, name: pattern });
      t += 0.5;
    },
    /** A write of `file`, which then stands as `text`. */
    draw(
      file: string,
      seconds: number,
      text: string | null,
      how: Landed["how"] = "changed",
      at = t,
      by = "",
    ) {
      const named = BY === "steps" && text !== null && by === "";
      if (by !== "") {
        // A subagent's write: no call of the run's own.
      } else if (named) {
        items.push({
          id: id("e"),
          kind: "edit",
          start: at,
          end: at + seconds,
          name: `${DESIGN_PATH}/${file}`,
        });
      } else {
        items.push({
          id: id("c"),
          kind: "command",
          start: at,
          end: at + seconds,
          words: "",
          code: text === null ? `rm ${DESIGN_PATH}/${file}` : heredoc(file),
        });
      }
      landed.push({ from: at, at: at + seconds, file, text, how, named, by });
      if (at === t) t += seconds + 0.4;
    },
    look(file: string | null, seconds: number) {
      items.push({ id: id("b"), kind: "browser", start: t, end: t + seconds, page: look(file) });
      t += seconds + 0.4;
    },
    run(words: string, code: string, seconds: number, output?: string) {
      items.push({
        id: id("c"),
        kind: "command",
        start: t,
        end: t + seconds,
        words,
        code,
        ...(output === undefined ? {} : { output }),
      });
      t += seconds + 0.4;
    },
    helpers(words: string, seconds: number) {
      items.push({ id: id("h"), kind: "helpers", start: t, end: t + seconds, words });
    },
  };
  const end = (ask: string, answer: string, streams = 5): Run & { readonly draws: Draws } => {
    if (THEN) {
      api.think(3, "The pages stand. Now the checkout's route has to read the same three coffees.");
      for (let index = 0; index < 40; index++) {
        if (index % 4 === 0)
          api.run(
            "Run the checkout's tests",
            `npm test -- checkout-${String(index)}`,
            4,
            "12 passing",
          );
        else if (index % 4 === 2)
          api.think(2.5, "The bag's sum reads the price in cents; the page shows euros.");
        else api.read(`../../src/routes/checkout-${String(index)}.ts`);
        api.wait(1);
      }
    }
    return {
      ask,
      items,
      write: t + 0.4,
      end: t + 0.4 + streams,
      answer,
      draws: drawsOf(base, landed),
    };
  };
  return { ...api, end };
}

export interface Draws {
  readonly at: (t: number) => {
    readonly files: ReadonlyMap<string, DesignText>;
    readonly drew: ReadonlyArray<DrawnFile> | undefined;
    readonly hands: ReadonlyArray<SheetHand>;
    /** The design's saved history at `t`: the turn's own sitting once it has written. */
    readonly history: GivenHistory;
  };
}

const titleOf = (text: string) => /<title>(.*)<\/title>/u.exec(text)?.[1] ?? "";

/** The Mate's sitting of the writes landed by `t`, as the design's history tells it; none before. */
function turnSitting(
  landed: ReadonlyArray<Landed>,
  files: ReadonlyMap<string, DesignText>,
): GivenHistory["sittings"] {
  if (landed.length === 0) return [];
  const written = [...new Set(landed.map((each) => each.file))];
  return [
    {
      id: "turn",
      from: ISO(Math.min(...landed.map((each) => each.at))),
      at: ISO(Math.max(...landed.map((each) => each.at))),
      by: [{ kind: "mate" }],
      files: written,
      names: Object.fromEntries(
        written.flatMap((file) => {
          const text = files.get(file)?.text;
          return text === undefined || !file.endsWith(".html") ? [] : [[file, titleOf(text)]];
        }),
      ),
    },
  ];
}

/** The server says what was drawn this long after a write no call names landed. */
const DREW_AFTER = 1;

function drawsOf(base: ReadonlyMap<string, DesignText>, landed: ReadonlyArray<Landed>): Draws {
  const kept = new Map<string, ReturnType<Draws["at"]>>();
  return {
    at(t) {
      const done = landed.filter((each) => each.at <= t);
      const told = landed.filter((each) => !each.named && each.at + DREW_AFTER <= t);
      const under = landed.filter((each) => each.from <= t && t < each.at);
      const key = `${String(done.length)}/${String(told.length)}/${under.map((each) => each.file).join()}`;
      const held = kept.get(key);
      if (held !== undefined) return held;
      const files = new Map(base);
      for (const each of done.toSorted((a, b) => a.at - b.at)) {
        if (each.text === null) files.delete(each.file);
        else
          files.set(each.file, {
            file: each.file,
            revision: `${each.file}@${String(each.at)}`,
            text: each.text,
          });
      }
      const drew = new Map<string, DrawnFile>();
      for (const each of told)
        drew.set(each.file, {
          design: DESIGN_PATH.split("/").at(-1)!,
          file: each.file,
          how: drew.get(each.file)?.how === "added" && each.how !== "removed" ? "added" : each.how,
        });
      const made = {
        files,
        history: { sittings: turnSitting(done, files), past: () => files },
        drew: drew.size === 0 ? undefined : [...drew.values()],
        hands: under.map((each): SheetHand => ({
          id: `hand-${each.by}-${each.file}`,
          name: each.by === "" ? "Nova" : each.by,
          face: each.by === "" ? "sky:circle" : FACES[HELPERS.indexOf(each.by as "Ana") % 3]!,
          screen: each.file,
        })),
      };
      kept.set(key, made);
      return made;
    },
  };
}

const bare = (): Map<string, DesignText> =>
  new Map(
    ["design.json", "theme.css", "parts/button.html"].flatMap((file) => {
      const kept = CHECKOUT.get(file);
      return kept === undefined ? [] : [[file, kept] as const];
    }),
  );

const THOUGHT_READ =
  "The home page leads with the roaster's line and buries the coffees under it. I'll read the page and the theme first, then bring the three coffees up and give each its price in the display face.";
const THOUGHT_LOOK =
  "The headline wraps to three lines at 1440 and pushes the cards under the fold. Shorter words, and the kicker can say the season.";
const THOUGHT_PRICE =
  "The prices sit in the body face under the notes and read as a footnote. They are what the page is for.";
const THOUGHT_LAST = "One more look at the press: it should say what happens, not where it goes.";

/** One page that stood, changed in six writes with two looks between. */
function one(): Run & { readonly draws: Draws } {
  const s = script(CHECKOUT);
  s.think(3.4, THOUGHT_READ);
  s.read("design.json", "theme.css", "home.html", "parts/button.html");
  s.search("This season");
  s.think(2.6, "Three cards in one grid; the hero takes 620 px before them.");
  s.draw("home.html", 6.5, homeAfter(1));
  s.think(1.8, "Now the kicker, in the season's words.");
  s.draw("home.html", 3.2, homeAfter(2));
  s.look("home.html", 4.2);
  s.think(4.1, THOUGHT_LOOK);
  s.read("cart.html");
  s.draw("home.html", 4.8, homeAfter(3));
  s.draw("home.html", 2.4, homeAfter(4));
  s.draw("home.html", 2.2, homeAfter(5));
  s.think(3.2, THOUGHT_PRICE);
  s.search("€18");
  s.read("pay-phone.html");
  s.look("home.html", 3.6);
  s.think(2.8, THOUGHT_LAST);
  s.draw("home.html", 3.4, homeAfter(6));
  s.look("home.html", 3.1);
  s.think(2.2, "It reads in one glance now: season, three coffees, three prices.");
  return s.end(
    "Make the home page lead with this season's three coffees, and give each its price.",
    [
      "[Home](/var/www/app/design/checkout/home.html) now leads with **this season's three coffees**. Each card says its farm's notes and its price in the display face, and the press says *Choose your coffee*.",
      "",
      "The headline is one line shorter, so the cards stand above the fold at 1440. The bag and the phone's pay page are unchanged.",
    ].join("\n"),
    6,
  );
}

/** A new page written in pieces, looked at, fixed. */
function newPage(file: string, text: string, ask: string, answer: string) {
  const s = script(new Map([...CHECKOUT].filter(([name]) => name !== file)));
  s.think(
    3.2,
    "A new page beside the ones that stand: I'll read the desktop one and the theme, then write it top down.",
  );
  s.read("design.json", "theme.css", "home.html", "parts/button.html");
  s.think(2.4, "390 wide: one column, the picture under the words, the cards stacked.");
  s.draw(file, 7.5, pieceOf(text, 1, 4), "added");
  s.draw(file, 5.2, pieceOf(text, 2, 4));
  s.think(1.9, "Then the picture and the season's cards.");
  s.draw(file, 4.6, pieceOf(text, 3, 4));
  s.draw(file, 4.1, text);
  s.look(file, 4.4);
  s.think(
    3.6,
    "The second card's notes wrap under the price at 390. The cards take the width; the price goes under the notes.",
  );
  s.draw(file, 3.3, text.replace("text-4xl", "text-[2.5rem]"));
  s.search("Shop this season");
  s.read("cart.html");
  s.look(file, 3.2);
  s.look("home.html", 2.9);
  s.think(2.6, "Both read as one page at two sizes: same words, same order.");
  s.draw(file, 2.4, text.replace("text-4xl", "text-[2.5rem]").replace("Bag · 2", "Bag"));
  s.think(1.8, "Done: nothing left under the fold that the desktop page shows above it.");
  return s.end(ask, answer, 6);
}

/** A new design of `pages`, each written in `pieces`, by its own calls or by a subagent each. */
function several(
  pages: ReadonlyArray<readonly [string, string]>,
  pieces: number,
  ask: string,
  answer: string,
) {
  const s = script(bare());
  s.think(
    3,
    "Nothing stands yet but the theme and the button. I'll read both, then draw the pages in the order a buyer meets them.",
  );
  s.read("design.json", "theme.css", "parts/button.html");
  if (BY === "agents") {
    s.think(2.2, "Three pages that share only the theme: one helper each.");
    const from = s.now();
    pages.forEach(([file, text], index) => {
      const by = HELPERS[index % HELPERS.length]!;
      let at = from + 2 + index * 1.7;
      for (let piece = 1; piece <= pieces; piece++) {
        const seconds = 5 + ((index + piece) % 3) * 1.6;
        s.draw(
          file,
          seconds,
          pieceOf(text, piece, pieces),
          piece === 1 ? "added" : "changed",
          at,
          by,
        );
        at += seconds + 1.2;
      }
    });
    const longest = 2 + pages.length * 1.7 + pieces * 9;
    s.helpers(`Waiting for ${String(Math.min(3, pages.length))} subagents`, longest);
    s.wait(longest + 0.4);
  } else {
    pages.forEach(([file, text], index) => {
      if (index > 0 && index < 4)
        s.think(1.6 + (index % 2), `Then ${file.replace(/\.html$/u, "")}, on the same grid.`);
      for (let piece = 1; piece <= pieces; piece++)
        s.draw(
          file,
          pages.length > 6 ? 2.6 : 3.2 + ((index + piece) % 3) * 1.4,
          pieceOf(text, piece, pieces),
          piece === 1 ? "added" : "changed",
        );
    });
  }
  s.look(null, 4.2);
  s.think(
    3.1,
    "The pages share one top bar and one measure. The bag's summary sits a line low beside its list.",
  );
  s.draw(pages[1]![0], 3, pages[1]![1].replace("py-14", "py-12"));
  s.look(pages[1]![0], 3.3);
  s.think(2, "Level now.");
  return s.end(ask, answer, 6);
}

const THREE: ReadonlyArray<readonly [string, string]> = [
  ["home.html", HOME],
  ["cart.html", BAG],
  ["pay-phone.html", PAY],
];
const SIX: ReadonlyArray<readonly [string, string]> = [
  ...THREE,
  ["plans.html", PLANS],
  ["welcome.html", WELCOME],
  ["taste.html", TASTE],
];
const TWENTY_NAMES = [
  "Home",
  "Bag",
  "Plans",
  "Welcome",
  "Taste",
  "Gift",
  "Journal",
  "Brewing",
  "Farms",
  "Stores",
];
const TWENTY: ReadonlyArray<readonly [string, string]> = Array.from({ length: 20 }, (_, index) => [
  `page-${String(index + 1).padStart(2, "0")}.html`,
  titled(
    [HOME, BAG, PLANS, WELCOME, TASTE][index % 5]!,
    `${TWENTY_NAMES[index % 10]!}${index < 10 ? "" : " 2"}`,
  ),
]);

const CHECKOUT_ANSWER = [
  "The checkout has three pages on the theme's warm paper and brick:",
  "",
  "- [Home](/var/www/app/design/checkout/home.html) leads with this season's three coffees.",
  "- [Bag](/var/www/app/design/checkout/cart.html) sums up with free shipping over €30.",
  "- Pay is a phone's single step, in `app/design/checkout/pay-phone.html`.",
  "",
  "They share the button component, so a change to it shows on all three.",
].join("\n");

function theme(): Run & { readonly draws: Draws } {
  const s = script(CHECKOUT);
  s.think(3, "Only the brand's colour changes: it lives in the theme, and every page reads it.");
  s.read("theme.css", "design.json");
  s.think(2, "Brick to a moss green at the same lightness, so the white on it still reads.");
  s.draw("theme.css", 3.4, THEME_AFTER);
  s.look(null, 4.5);
  s.think(2.4, "The press and the kicker carry it; nothing else moved.");
  return s.end(
    "Try the brand in moss green instead of brick.",
    "The brand colour is now a **moss green** at the same lightness as the brick, so every press and kicker on the three pages changed with it and the white on them still reads.",
    4,
  );
}

function removed(): Run & { readonly draws: Draws } {
  const gift = titled(TASTE, "Gift");
  const s = script(
    new Map([...CHECKOUT, ["gift.html", { file: "gift.html", revision: "gift@1", text: gift }]]),
  );
  s.think(
    2.8,
    "The gift page has no way in since the bag lost its link. I'll check nothing else points at it.",
  );
  s.read("home.html", "cart.html");
  s.search("gift.html");
  s.draw("gift.html", 1.2, null, "removed");
  s.look(null, 3.8);
  s.think(2, "Three pages, none with a dead link.");
  return s.end(
    "Take the gift page out, nothing links to it.",
    "The Gift page is gone. Nothing in Home, the Bag or Pay pointed at it.",
    3,
  );
}

const VERSION_FILES = ["home.v2.html", "home.v3.html", "home.v4.html"] as const;
const versionText = (n: number) =>
  titled(
    HOME.replace(
      "Small lots from farms we visit every harvest.",
      [
        "Coffee from farms we know by name.",
        "Every harvest, three farms, three coffees.",
        "Roasted Tuesday. At your door Thursday.",
      ][n]!,
    ),
    `Home · ${["Farms by name", "Three and three", "Tuesday to Thursday"][n]!}`,
  );

/** Three versions of Home, a subagent each; `?kept=` one of them kept since. */
function versions(): Run & { readonly draws: Draws } {
  const s = script(CHECKOUT);
  s.think(
    2.8,
    "Three takes on the hero's line, each on a copy of Home so the page itself stays as it is.",
  );
  s.read("home.html", "theme.css");
  const from = s.now();
  VERSION_FILES.forEach((file, index) => {
    const by = HELPERS[index]!;
    const at = from + 1.5 + index * 1.4;
    s.draw(file, 9 + index * 2.5, pieceOf(versionText(index), 2, 3), "added", at, by);
    s.draw(file, 5 + index, versionText(index), "changed", at + 10.5 + index * 2.5, by);
  });
  s.helpers("Waiting for 3 subagents", 26);
  s.wait(26.4);
  s.look(null, 4);
  s.think(2.2, "Three lines, one layout: they differ only where they should.");
  const run = s.end(
    "Give me three versions of the home page's headline.",
    "Three versions of **Home** stand beside it, each with another headline. Keep the one you want on the canvas; the other two go.",
    4,
  );
  if (KEPT === null) return run;
  // Kept since: the version is the page, and the versions' files are gone.
  const keptText = versionText(VERSION_FILES.indexOf(KEPT as "home.v2.html"));
  const after = new Map(CHECKOUT);
  after.set("home.html", {
    file: "home.html",
    revision: "home@kept",
    text: titled(keptText, "Home"),
  });
  const keptAt = run.end + 1.5;
  let since: ReturnType<Draws["at"]> | undefined;
  return {
    ...run,
    draws: {
      at: (t) => {
        const stands = run.draws.at(t);
        if (t < keptAt) return stands;
        if (since !== undefined) return since;
        // The person's own sitting: the page changed, the versions gone; the turn's holds them.
        const then = run.draws.at(run.end);
        return (since = {
          ...stands,
          files: after,
          history: {
            sittings: [
              {
                id: "kept",
                from: ISO(keptAt),
                at: ISO(keptAt),
                by: [{ kind: "person" }],
                files: ["home.html", ...VERSION_FILES],
                names: { "home.html": "Home" },
              },
              ...then.history.sittings,
            ],
            past: () => then.files,
          },
        });
      },
    },
  };
}

const RUNS: Readonly<Record<string, () => Run & { readonly draws: Draws }>> = {
  one,
  new: () =>
    newPage(
      "home-phone.html",
      HOME_PHONE,
      "Draw this for a phone too.",
      "The [phone page](/var/www/app/design/checkout/home-phone.html) shows the same words in one column: the line, the press, the picture, then this season's coffees stacked. I checked it at 390 pixels beside the desktop page.",
    ),
  phone: () =>
    newPage(
      "home-phone.html",
      HOME_PHONE,
      "Draw this for a phone too.",
      "The [phone page](/var/www/app/design/checkout/home-phone.html) shows the same words in one column: the line, the press, the picture, then this season's coffees stacked. I checked it at 390 pixels beside the desktop page.",
    ),
  three: () =>
    several(THREE, 2, "Draw the checkout: home, the bag and paying on a phone.", CHECKOUT_ANSWER),
  six: () =>
    several(
      SIX,
      1,
      "Draw the whole shop: home, bag, pay, plans and the two first-box pages.",
      "Six pages stand, on one theme: Home, the Bag, Pay on a phone, Subscriptions, and the first box's Welcome and Taste.",
    ),
  twenty: () =>
    several(
      TWENTY,
      1,
      "Draw every page of the shop, both seasons.",
      "Twenty pages stand: the ten of this season and their ten for the next, on one theme and one top bar.",
    ),
  theme,
  removed,
  versions,
};

/** The run the address asks for. */
export function drawingRun(ask: DrawingAsk): Run & { readonly draws: Draws } {
  BY = ask.by;
  THEN = ask.then;
  KEPT = ask.kept;
  ISO = ask.iso;
  const run = (RUNS[ask.pages] ?? one)();
  return ask.since === null ? run : changedSince(run, ask.since === "unsaved");
}

/** `run`, its first page drawn on by a person once it has ended: another page's drawing under its name. */
function changedSince(
  run: Run & { readonly draws: Draws },
  unsaved: boolean,
): Run & { readonly draws: Draws } {
  const sinceAt = run.end + 1.5;
  let since: ReturnType<Draws["at"]> | undefined;
  return {
    ...run,
    draws: {
      at: (t) => {
        const stands = run.draws.at(t);
        if (t < sinceAt) return stands;
        if (since !== undefined) return since;
        const then = run.draws.at(run.end);
        const file = then.history.sittings[0]?.files.find((each) => each.endsWith(".html"));
        const stood = file === undefined ? undefined : then.files.get(file);
        if (file === undefined || stood === undefined) return stands;
        const files = new Map(then.files);
        files.set(file, {
          file,
          revision: `${file}@since`,
          text: titled(TASTE, titleOf(stood.text)),
        });
        return (since = {
          ...stands,
          files,
          history: {
            sittings: unsaved
              ? []
              : [
                  {
                    id: "since",
                    from: ISO(sinceAt),
                    at: ISO(sinceAt),
                    by: [{ kind: "person" }],
                    files: [file],
                    names: { [file]: titleOf(stood.text) },
                  },
                  ...then.history.sittings,
                ],
            past: () => then.files,
          },
        });
      },
    },
  };
}
