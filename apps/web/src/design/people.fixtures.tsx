/**
 * Everyone on the canvas, over the plant shop's checkout. Juno writes Home the way a shell-writing
 * agent does (no call names the file, so its hand has no screen until a change lands): new words in
 * the headline, a new section, colours, then the section taken away again, over and over. In the
 * other state its subagent draws Cart · V2 beside Cart, named only by what it was started for, and
 * Ana, a crewmate, changes Product with calls that name the file. In the live state Juno and two
 * subagents each draw a version of Home a whole section per save, 8 to 15 s apart as a real run
 * saves, each screen growing as it is drawn, one save landing while the one before is still walked.
 */
import type { DesignText } from "@t3tools/shared/design/model";

import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import type { DesignSessionStore } from "~/components/zerops/designs/designSession";
import { SessionInspector } from "~/components/zerops/designs/inspector/SessionInspector";
import type { DesignHand, DesignSource } from "~/components/zerops/designs/source";

import {
  DESIGN_FILES,
  DESIGN_PATH,
  memoryFiles,
  memoryWrite,
  noAssets,
  textOf,
} from "./canvas.fixtures";
import { NOW } from "./time.fixtures";

export type PeopleSceneKind =
  | "walk"
  | "several"
  | "live"
  | "visit"
  | "view-only"
  | "asked"
  | "start";

const HOME = DESIGN_FILES["home.html"]!;
const CART = DESIGN_FILES["cart.html"]!;
const PRODUCT = DESIGN_FILES["product.html"]!;

const CARE = `    <section class="grid grid-cols-3 gap-6" data-name="Care cards">
      <div class="flex flex-col gap-3 rounded-card bg-card p-6"><h3 class="font-display text-xl">Light</h3><p class="text-muted">Bright, never direct: a metre from a south window.</p></div>
      <div class="flex flex-col gap-3 rounded-card bg-card p-6"><h3 class="font-display text-xl">Water</h3><p class="text-muted">When the top two centimetres are dry, about once a week.</p></div>
      <div class="flex flex-col gap-3 rounded-card bg-card p-6"><h3 class="font-display text-xl">Feed</h3><p class="text-muted">Once a month from spring to autumn, never in winter.</p></div>
    </section>
  </main>`;

/** Juno's writes to Home, one after another: each is the file as it then stands. */
const HOME_STEPS: ReadonlyArray<string> = [
  HOME.replace("Plants that settle in and stay.", "Plants that stay green all year."),
  HOME.replace("Plants that settle in and stay.", "Plants that stay green all year.").replace(
    "  </main>",
    CARE,
  ),
  HOME.replace("Plants that settle in and stay.", "Plants that stay green all year.")
    .replace("  </main>", CARE)
    .replace("tracking-wide text-brand uppercase", "tracking-wide text-clay uppercase")
    .replace("from-moss to-sand", "from-clay to-sand"),
  HOME,
];

/** The subagent's Cart · V2, drawn in four writes. */
const CART_V2_STEPS: ReadonlyArray<string> = (() => {
  const head = CART.replace("<title>Cart</title>", "<title>Cart · V2</title>");
  const at = head.indexOf("  <main");
  const top = head.slice(0, at);
  return [
    `${top}  <main class="mx-auto flex max-w-3xl flex-col gap-10 px-10 py-16">
    <h1 class="font-display text-5xl">Two plants, almost home.</h1>
  </main>
</body>
`,
    `${top}  <main class="mx-auto flex max-w-3xl flex-col gap-10 px-10 py-16">
    <h1 class="font-display text-5xl">Two plants, almost home.</h1>
    <div class="grid grid-cols-2 gap-6">
      <div class="aspect-square rounded-card bg-moss"></div>
      <div class="aspect-square rounded-card bg-sand"></div>
    </div>
  </main>
</body>
`,
    `${top}  <main class="mx-auto flex max-w-3xl flex-col gap-10 px-10 py-16">
    <h1 class="font-display text-5xl">Two plants, almost home.</h1>
    <div class="grid grid-cols-2 gap-6">
      <div class="aspect-square rounded-card bg-moss"></div>
      <div class="aspect-square rounded-card bg-sand"></div>
    </div>
    <div class="flex items-center justify-between border-t border-line pt-6 text-lg"><span>Total</span><span>€96</span></div>
    <x-button>Go to checkout</x-button>
  </main>
</body>
`,
  ];
})();

const JUNO: DesignHand = {
  id: "juno",
  name: "Juno",
  face: "sky",
  screen: null,
  looking: false,
  words: null,
  by: "mate",
  of: null,
  copy: false,
  writing: false,
  waiting: false,
  conversation: "juno",
  alone: null,
};

const SUBAGENT: DesignHand = {
  id: "juno-cart",
  name: "Cart · V2",
  face: "violet",
  screen: null,
  looking: false,
  words: "Cart · V2",
  by: "subagent",
  of: "Juno",
  copy: false,
  writing: false,
  waiting: false,
  conversation: "juno",
  // Juno runs on an agent that stops only whole.
  alone: null,
};

const ANA: DesignHand = {
  id: "ana",
  name: "Ana",
  face: "amber",
  screen: "product.html",
  looking: false,
  words: null,
  by: "crewmate",
  of: null,
  copy: false,
  writing: true,
  waiting: false,
  conversation: "ana",
  alone: null,
};

/**
 * A version drawn as a real run saves it: the page's head, then a whole section per save, each
 * making the screen taller. `title` names it, `tone` gives its sections their own ground.
 */
function sectionsOf(title: string, tone: string, width = 1440): ReadonlyArray<string> {
  const head = `<!doctype html>
<title>${title}</title>
<meta name="viewport" content="width=${String(width)}" />
<body class="bg-ground font-sans text-ink">
  <main class="mx-auto flex max-w-5xl flex-col gap-14 px-12 py-16">
`;
  const foot = `  </main>
</body>
`;
  const sections = [
    `    <section class="flex flex-col gap-5" data-name="Hero">
      <p class="text-sm tracking-wide text-brand uppercase">New this week</p>
      <h1 class="font-display text-6xl">Plants that ask for very little.</h1>
      <p class="max-w-xl text-lg text-muted">Ferns, palms and trailing pothos that forgive a missed watering and still look their best.</p>
      <div class="flex gap-3"><x-button>Shop the shade</x-button><x-button variant="ghost">How we pick them</x-button></div>
    </section>
`,
    `    <section class="grid grid-cols-3 gap-6" data-name="Picks">
      <div class="flex flex-col gap-3 rounded-card bg-${tone} p-6"><div class="aspect-square rounded-card bg-moss"></div><h3 class="font-display text-xl">Bird's nest fern</h3><p class="text-muted">€28</p></div>
      <div class="flex flex-col gap-3 rounded-card bg-${tone} p-6"><div class="aspect-square rounded-card bg-sand"></div><h3 class="font-display text-xl">Parlour palm</h3><p class="text-muted">€34</p></div>
      <div class="flex flex-col gap-3 rounded-card bg-${tone} p-6"><div class="aspect-square rounded-card bg-clay"></div><h3 class="font-display text-xl">Golden pothos</h3><p class="text-muted">€19</p></div>
    </section>
`,
    `    <section class="flex flex-col gap-4 rounded-card bg-card p-10" data-name="Care">
      <h2 class="font-display text-4xl">Care in three lines</h2>
      <p class="text-muted">Bright, never direct: a metre from a south window.</p>
      <p class="text-muted">Water when the top two centimetres are dry, about once a week.</p>
      <p class="text-muted">Feed once a month from spring to autumn, never in winter.</p>
    </section>
`,
    `    <section class="grid grid-cols-2 items-center gap-10" data-name="Story">
      <div class="aspect-[4/3] rounded-card bg-moss"></div>
      <div class="flex flex-col gap-4"><h2 class="font-display text-4xl">Grown slowly, sent quickly.</h2><p class="text-muted">Every plant spends a season in our glasshouse before it travels, so it arrives used to a home.</p></div>
    </section>
`,
    `    <section class="flex items-center justify-between border-t border-line pt-8" data-name="Footer">
      <p class="font-display text-2xl">Fernwood</p>
      <p class="text-muted">Free delivery over €60 · Returns within 30 days</p>
    </section>
`,
  ];
  return sections.map((_, count) => head + sections.slice(0, count + 1).join("") + foot);
}

/** Three writers of the live run: Juno and two subagents it started, each on a version of its own. */
const LIVE: ReadonlyArray<{
  readonly hand: DesignHand;
  readonly steps: ReadonlyArray<string>;
  /** Seconds between its saves, as a real run's agent spends them: 8 to 15 s a section. */
  readonly gaps: ReadonlyArray<number>;
}> = [
  {
    hand: { ...JUNO, screen: "home.v2.html" },
    steps: sectionsOf("Home · V2", "card"),
    // Its second save comes while the first is still walked.
    gaps: [4, 1.6, 11, 9, 13],
  },
  {
    hand: {
      ...SUBAGENT,
      id: "juno-shade",
      name: "Shade picks",
      words: "Shade picks",
      screen: "home.v3.html",
      writing: true,
    },
    steps: sectionsOf("Home · V3", "sand"),
    gaps: [8, 12, 8, 14, 10],
  },
  {
    hand: {
      ...SUBAGENT,
      id: "juno-care",
      name: "Care guide",
      words: "Care guide",
      face: "rose",
      screen: "home-phone.v2.html",
      writing: true,
    },
    // A phone page, narrower than its writer's plate far out.
    steps: sectionsOf("Home, phone · V2", "moss", 390),
    gaps: [12, 9, 15, 8, 12],
  },
];

/**
 * A new design started from words, as a real run makes it: empty while Juno reads; its theme alone;
 * then three subagents each write their page's first section, about at once, and go on a section
 * at a time.
 */
const START: ReadonlyArray<{ readonly hand: DesignHand; readonly steps: ReadonlyArray<string> }> = [
  ["juno-home", "Home", "violet", "home.html", "card"],
  ["juno-mend", "What we mend", "rose", "mend.html", "sand"],
  ["juno-join", "Join in", "amber", "join.html", "moss"],
].map(([id, name, face, screen, tone]) => ({
  hand: {
    ...SUBAGENT,
    id: id!,
    name: name!,
    words: name!,
    face: face!,
    screen: screen!,
    writing: true,
  },
  steps: sectionsOf(name!, tone!),
}));
/** When the theme lands, the first pages come, and each next section after them. */
const START_THEME_MS = 4000;
const START_PAGES_MS = 9000;
const START_SECTION_MS = 3500;

/** How long between two of Juno's writes. */
const WRITE_MS = 2600;

export function peopleScene(kind: PeopleSceneKind): DesignCanvasProps {
  let files: ReadonlyMap<string, DesignText> =
    kind === "start" ? new Map() : memoryFiles(DESIGN_FILES);
  let hands: ReadonlyArray<DesignHand> =
    kind === "walk" || kind === "visit" || kind === "view-only" || kind === "asked"
      ? [JUNO]
      : kind === "live"
        ? LIVE.map((one) => ({ ...one.hand, screen: null }))
        : kind === "start"
          ? [JUNO, ...START.map((one) => ({ ...one.hand, screen: null, writing: false }))]
          : [JUNO, SUBAGENT, ANA];
  let session: DesignSessionStore | null = null;
  // What Juno's turn does now, as its working card would say it.
  let doing: string | null = null;
  const sourceNow = (): DesignSource => ({
    path: DESIGN_PATH,
    state: "live",
    files,
    assets: noAssets,
    // A colleague's design: looked at while its owner's Mate draws it, never changed.
    mayEdit: kind !== "visit" && kind !== "view-only",
    write,
    putAsset: async (file) => `assets/${file.name}`,
    hands,
    doing: doing === null ? null : { conversation: JUNO.conversation, words: doing },
    // Ana saved a minute ago through her own Mate, with no room to show her: the saves say it.
    ...(kind === "walk"
      ? {
          lastSave: {
            at: new Date(NOW - 70_000).toISOString(),
            by: [{ kind: "person" as const, id: "ana", name: "Ana" }],
          },
        }
      : {}),
  });
  const sync = () => session?.getState().sync(sourceNow());
  const write = memoryWrite(
    () => files,
    (next) => {
      files = next;
      sync();
    },
  );
  const put = (file: string, text: string) => {
    files = new Map(files).set(file, textOf(file, text));
  };
  const live = () => {
    // Each writer saves on its own clock; the run starts again once the last has saved.
    let longest = 0;
    for (const { hand, steps, gaps } of LIVE) {
      let at = 0;
      for (const [index, text] of steps.entries()) {
        at += (gaps[index] ?? 10) * 1000;
        setTimeout(() => {
          put(hand.screen!, text);
          // Started with no screen, as a subagent is until its first write names one.
          hands = hands.map((one) => (one.id === hand.id ? hand : one));
          sync();
        }, at);
      }
      longest = Math.max(longest, at);
    }
    setTimeout(() => {
      files = memoryFiles(DESIGN_FILES);
      hands = LIVE.map((one) => ({ ...one.hand, screen: null }));
      sync();
      setTimeout(live, 2000);
    }, longest + 6000);
  };
  const asked = () => {
    // The person had Home selected as they asked: the turn's words come as its working card's.
    session?.getState().select({ kind: "screens", screens: ["home.html"] });
    const said: ReadonlyArray<readonly [number, string | null]> = [
      [600, "starting"],
      [1400, "reading your pages"],
      [3200, "thinking"],
      [3500, "drawing"],
      [9000, "looking at the page"],
      [12000, null],
    ];
    for (const [at, words] of said)
      setTimeout(() => {
        doing = words;
        sync();
      }, at);
    setTimeout(() => {
      put("home.html", HOME_STEPS[1]!);
      sync();
    }, 6000);
  };
  const begin = () => {
    // Juno writes the theme; then it waits for the three it started, each at its page.
    setTimeout(() => {
      put("design.json", `{ "name": "Repair table" }`);
      put("theme.css", DESIGN_FILES["theme.css"]!);
      put("parts/button.html", DESIGN_FILES["parts/button.html"]!);
      hands = hands.map((one) => (one.id === JUNO.id ? { ...one, screen: "theme.css" } : one));
      sync();
    }, START_THEME_MS);
    for (const [index, { hand, steps }] of START.entries()) {
      for (const [section, text] of steps.entries()) {
        setTimeout(
          () => {
            put(hand.screen!, text);
            hands = hands
              .filter((one) => one.id !== JUNO.id)
              .map((one) => (one.id === hand.id ? hand : one));
            sync();
          },
          START_PAGES_MS + index * 300 + section * START_SECTION_MS,
        );
      }
    }
  };
  const start = () => {
    if (kind === "start") {
      begin();
      return;
    }
    if (kind === "live") {
      live();
      return;
    }
    if (kind === "asked") {
      asked();
      return;
    }
    let tick = 0;
    setInterval(() => {
      put("home.html", HOME_STEPS[tick % HOME_STEPS.length]!);
      if (kind === "several") {
        // The subagent draws its version and starts again; Ana changes a price back and forth.
        const step = tick % (CART_V2_STEPS.length + 1);
        if (step === CART_V2_STEPS.length) {
          files = new Map(files);
          (files as Map<string, DesignText>).delete("cart.v2.html");
        } else put("cart.v2.html", CART_V2_STEPS[step]!);
        put(
          "product.html",
          tick % 2 === 0 ? PRODUCT.replace(`amount="64"`, `amount="58"`) : PRODUCT,
        );
      }
      tick += 1;
      sync();
    }, WRITE_MS);
  };
  return {
    source: sourceNow(),
    inspector: <SessionInspector />,
    mate: "Juno",
    ...(kind === "visit"
      ? {
          look: {
            words: "Ana's design",
            press: { label: "Edit in Mira", onPress: () => {} },
          },
        }
      : kind === "view-only"
        ? { look: { words: "View only", press: null } }
        : {}),
    onStopHand: (hand) => {
      hands = hands.filter((one) => one.conversation !== hand.conversation);
      sync();
    },
    onSession: (store) => {
      if (session === store) return;
      session = store;
      setTimeout(start, 1500);
    },
  };
}
