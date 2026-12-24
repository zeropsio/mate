/**
 * The design canvas over a design that paints: a lamp maker's site with a shader hero, glass over
 * it, layered gradient fills with grain and a chart a script draws, its inspector carrying paint's
 * sections. The forty-screen state is the one frames are counted on: forty screens, each with a
 * shader, of which only the twelve largest in view may move.
 */
import type { DesignText } from "@t3tools/shared/design/model";

import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import type { DesignSessionStore } from "~/components/zerops/designs/designSession";
import { SessionInspector } from "~/components/zerops/designs/inspector/SessionInspector";
import type { DesignSource } from "~/components/zerops/designs/source";

import { memoryFiles, memoryWrite, FIXTURE_ORDER } from "./canvas.fixtures";
import { FIXTURE_SCRIPTS, FIXTURE_SHADERS } from "./paint.code.fixtures";

export type PaintSceneKind =
  | "hero"
  | "layers"
  | "picture"
  | "photo"
  | "chart"
  | "effects"
  | "masks"
  | "forty";

const THEME = `@import url("https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600&family=Inter:wght@400;500;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.975 0.012 80);
  --color-surface: oklch(0.93 0.025 75);
  --color-ink: oklch(0.22 0.02 50);
  --color-muted: oklch(0.52 0.02 60);
  --color-line: oklch(0.86 0.02 70);
  --color-brand: oklch(0.64 0.17 45);
  --color-brand-ink: oklch(0.98 0.01 80);
  --font-display: "Fraunces", Georgia, serif;
  --font-body: "Inter", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.19 0.015 50);
  --color-surface: oklch(0.24 0.02 50);
  --color-ink: oklch(0.94 0.012 80);
  --color-muted: oklch(0.7 0.02 70);
  --color-line: oklch(0.34 0.02 50);
  --color-brand: oklch(0.74 0.15 50);
}
`;

const shader = (id: string) => FIXTURE_SHADERS[id] ?? "";
const script = (id: string) => FIXTURE_SCRIPTS[id] ?? "";
const SHADER_IDS = Object.keys(FIXTURE_SHADERS);

const HOME = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <section data-name="Hero" data-shader="shaders/glow-mesh.glsl" class="flex min-h-[640px] flex-col items-start justify-end gap-8 px-20 pb-20">
    <p class="text-sm font-medium uppercase tracking-[0.18em] text-muted">Lantern Works · Spring 2027</p>
    <h1 class="max-w-3xl font-display text-7xl leading-[1.02] font-semibold">Light that keeps the evening slow.</h1>
    <div data-name="Glass card" class="flex items-center gap-6 rounded-2xl px-6 py-4 backdrop-blur-[16px] [backdrop-filter:blur(16px)_saturate(1.8)] bg-[rgb(255_255_255/0.35)] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.5)]">
      <span class="text-lg font-semibold">Hand-blown, made to order</span>
      <a class="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper">See the lamps</a>
    </div>
  </section>
  <section data-name="Makers" class="grid grid-cols-3 gap-6 px-20 py-20">
    <article data-name="Glass" data-grain="0.18" class="flex min-h-[260px] flex-col justify-end gap-2 rounded-3xl p-8 text-brand-ink bg-[image:radial-gradient(at_20%_20%,_oklch(0.75_0.15_60)_0%,_transparent_60%),_radial-gradient(at_80%_30%,_oklch(0.6_0.18_25)_0%,_transparent_55%),_radial-gradient(at_60%_90%,_oklch(0.45_0.12_300)_0%,_transparent_60%)] bg-ink">
      <h2 class="font-display text-3xl">The glass</h2>
      <p class="text-sm opacity-80">Blown at 1,100 °C by two people, one breath each.</p>
    </article>
    <article data-name="Brass" class="flex min-h-[260px] flex-col justify-end gap-2 rounded-3xl p-8 bg-[image:linear-gradient(135deg,_oklch(0.82_0.09_85/0.85)_0%,_oklch(0.6_0.1_70/0.9)_100%),_url(assets/brass.png)] [background-size:auto,_120px]">
      <h2 class="font-display text-3xl">The brass</h2>
      <p class="text-sm text-ink/70">Turned, brushed, never lacquered: it darkens with you.</p>
    </article>
    <article data-name="Linen" data-shader="shaders/paper.glsl" class="flex min-h-[260px] flex-col justify-end gap-2 rounded-3xl p-8">
      <h2 class="font-display text-3xl">The linen</h2>
      <p class="text-sm text-muted">Shades woven in Kortrijk, undyed.</p>
    </article>
  </section>
  <section data-name="Orders" class="flex items-end gap-16 px-20 pb-24">
    <div class="flex flex-col gap-3">
      <h2 class="font-display text-4xl">Orders this week</h2>
      <p class="max-w-sm text-muted">Every lamp is made after it is ordered. This is how busy the workshop is.</p>
    </div>
    <div data-name="Chart" data-script="scripts/bars.js" data-values="14, 22, 9, 28, 19, 31, 24" class="h-56 flex-1"></div>
  </section>
</body>
`;

const STUDIO = `<!doctype html>
<title>Studio</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ink font-body text-paper antialiased">
  <section data-name="Night" data-shader="shaders/aurora.glsl" class="flex min-h-[560px] flex-col justify-center gap-6 px-20">
    <h1 class="max-w-2xl font-display text-6xl leading-tight">Open studio, every first Thursday after dark.</h1>
    <p class="max-w-lg text-lg text-paper/70">Come and watch the furnace. Bring nothing; take a lamp home.</p>
  </section>
  <section data-name="Dates" class="grid grid-cols-[1fr_360px] gap-16 px-20 py-20">
    <div class="flex flex-col gap-4">
      <h2 class="font-display text-3xl">Next evenings</h2>
      <p class="text-paper/70">Doors at seven. The last blowing is at nine.</p>
      <img data-name="Kiln photo" src="assets/brass.png" alt="The kiln's mouth at night" class="mt-6 h-64 w-full rounded-2xl object-cover" />
    </div>
    <div data-name="Calendar" data-script="scripts/calendar.js" data-month="4" data-marked="1, 15, 29" data-ink="var(--color-paper)" class="rounded-2xl bg-[rgb(255_255_255/0.06)] p-6"></div>
  </section>
</body>
`;

/** Each effect on what an element shows: a picture, a heading and a card, five columns. */
const EFFECTS_SCREEN = `<!doctype html>
<title>Effects</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <section data-name="Effects" class="grid grid-cols-5 gap-8 p-16">
${[
  ["ripple split", "Rippled photo"],
  ["halftone", "Halftone photo"],
  ["pixelate", "Pixel photo"],
  ["split", "Split photo"],
  ["glow", "Glowing photo"],
]
  .map(
    ([effect, name]) => `    <div class="flex flex-col gap-6">
      <img data-name="${name}" data-effect="${effect}" src="assets/brass.png" alt="Brass, turned" class="h-56 w-full rounded-2xl object-cover" />
      <h2 data-effect="${effect}" class="font-display text-5xl font-semibold text-brand">Lantern</h2>
      <article data-effect="${effect}" class="flex flex-col gap-2 rounded-2xl bg-surface p-6"><h3 class="font-display text-2xl">Open studio</h3><p class="text-sm text-muted">First Thursday, doors at seven</p><span class="w-fit rounded-full bg-brand px-3 py-1 text-sm text-brand-ink">Free</span></article>
    </div>`,
  )
  .join("\n")}
  </section>
</body>
`;

/** Masks as Use as mask writes them: by words, by a drawing, by a rounded box, by a picture. */
const MASKS_SCREEN = `<!doctype html>
<title>Masks</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink antialiased">
  <section data-name="Masks" class="grid grid-cols-2 gap-12 p-16">
    <div class="relative">
      <h2 data-name="Glow" data-mask class="invisible font-display text-[180px] leading-none font-semibold tracking-tight">Glow</h2>
      <div data-name="Ember" class="absolute inset-0 bg-linear-to-br from-brand via-ink to-brand"></div>
    </div>
    <div class="relative h-72">
      <svg data-mask class="invisible absolute inset-0 size-full" viewBox="0 0 400 300"><path d="M60 150 C60 40 200 20 260 70 C330 130 380 120 360 210 C340 290 200 280 140 250 C80 220 60 200 60 150 Z" /></svg>
      <div data-shader="shaders/aurora.glsl" class="absolute inset-0"></div>
    </div>
    <div class="relative h-72 [clip-path:inset(20px_40px_20px_40px_round_48px)]">
      <div class="invisible absolute inset-[20px_40px] rounded-[48px] bg-ink"></div>
      <div data-shader="shaders/aurora.glsl" class="absolute inset-0"></div>
    </div>
    <div class="relative h-72 [mask-image:url(assets/brass.png)] [mask-size:288px_288px] [mask-repeat:no-repeat]">
      <img src="assets/brass.png" alt="Brass mask" class="invisible size-72" />
      <div class="absolute inset-0 bg-brand"></div>
    </div>
  </section>
</body>
`;

const FILES: Readonly<Record<string, string>> = {
  "design.json": `${JSON.stringify({ name: "Lantern Works", places: { "home.html": { x: 0, y: 0 }, "studio.html": { x: 1560, y: 0 }, "effects.html": { x: 3120, y: 0 }, "masks.html": { x: 4680, y: 0 } } }, null, 2)}\n`,
  "theme.css": THEME,
  "home.html": HOME,
  "studio.html": STUDIO,
  "effects.html": EFFECTS_SCREEN,
  "masks.html": MASKS_SCREEN,
  "shaders/glow-mesh.glsl": shader("glow-mesh"),
  "shaders/paper.glsl": shader("paper"),
  "shaders/aurora.glsl": shader("aurora"),
  "scripts/bars.js": script("bars"),
  "scripts/calendar.js": script("calendar"),
};

/** Forty screens in rows of eight, each a hero with one of the design's shaders. */
function fortyFiles(): Record<string, string> {
  const out: Record<string, string> = { "theme.css": THEME };
  const places: Record<string, { x: number; y: number }> = {};
  for (let index = 0; index < 40; index += 1) {
    const id = SHADER_IDS[index % SHADER_IDS.length]!;
    const picked = { id, name: /@name (.+)/u.exec(shader(id))?.[1] ?? id, text: shader(id) };
    const file = `screen-${index + 1}.html`;
    out[`shaders/${picked.id}.glsl`] = picked.text;
    out[file] = `<!doctype html>
<title>${picked.name} ${index + 1}</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <section data-name="Hero" data-shader="shaders/${picked.id}.glsl" class="flex min-h-[700px] items-end px-20 pb-20">
    <h1 class="max-w-3xl font-display text-7xl font-semibold">${picked.name}, screen ${index + 1}</h1>
  </section>
  <section class="grid grid-cols-3 gap-6 p-20">
    <div class="h-40 rounded-2xl bg-surface"></div><div class="h-40 rounded-2xl bg-surface"></div><div class="h-40 rounded-2xl bg-surface"></div>
  </section>
</body>
`;
    places[file] = { x: (index % 8) * 1560, y: Math.floor(index / 8) * 1200 };
  }
  out["design.json"] = `${JSON.stringify({ name: "Forty", places }, null, 2)}\n`;
  return out;
}

/** One picture, at an address with underscores in its signature as a Mate's are. */
const ASSETS: DesignSource["assets"] = new Map([
  ["assets/brass.png", { revision: "r1", url: "/icon-512.png?sig=k_9_x" }],
]);

/** What the Mate's tracer answers for the picture, in each look: its own document, size and all. */
const TRACED = {
  flat: `<?xml version="1.0" encoding="UTF-8"?>
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="512" height="512">
<path d="M0,0H512V512H0Z" fill="#1F2A24"/>
<path d="M256,96C344,96,416,168,416,256S344,416,256,416S96,344,96,256S168,96,256,96Z" fill="#C2603B"/>
<path d="M256,176C300,176,336,212,336,256S300,336,256,336S176,300,176,256S212,176,256,176Z" fill="#F3C969"/>
</svg>`,
  bw: `<?xml version="1.0" encoding="UTF-8"?>
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="512" height="512">
<path d="M256,96C344,96,416,168,416,256S344,416,256,416S96,344,96,256S168,96,256,96ZM256,176C212,176,176,212,176,256S212,336,256,336S336,300,336,256S300,176,256,176Z" fill="#000000"/>
</svg>`,
} as const;

const SELECTED: Readonly<Record<PaintSceneKind, { screen: string; name: string } | null>> = {
  hero: { screen: "home.html", name: "Hero" },
  picture: { screen: "home.html", name: "Brass" },
  photo: { screen: "studio.html", name: "Kiln photo" },
  layers: { screen: "home.html", name: "Glass" },
  chart: { screen: "home.html", name: "Chart" },
  effects: { screen: "effects.html", name: "Rippled photo" },
  masks: { screen: "masks.html", name: "Glow" },
  forty: null,
};

export function mount(kind: PaintSceneKind): DesignCanvasProps {
  let files: ReadonlyMap<string, DesignText> = memoryFiles(kind === "forty" ? fortyFiles() : FILES);
  let session: DesignSessionStore | null = null;
  const sourceNow = (): DesignSource => ({
    path: "app/design/lantern",
    state: "live",
    files,
    assets: ASSETS,
    mayEdit: true,
    order: FIXTURE_ORDER,
    write,
    putAsset: async (file) => `assets/${file.name.replace(/[^\w.-]+/gu, "-")}`,
    vectorise: async (_file, look) => TRACED[look],
    hands: [],
  });
  const write = memoryWrite(
    () => files,
    (next) => {
      files = next;
      session?.getState().sync(sourceNow());
    },
  );
  const select = (store: DesignSessionStore) => {
    const wanted = SELECTED[kind];
    if (wanted === null) return;
    const unsubscribe = store.subscribe((state) => {
      if (!state.screens.every((screen) => state.heights.has(screen))) return;
      unsubscribe();
      const node = [...(state.tree(wanted.screen)?.nodes.values() ?? [])].find(
        (each) => each.attributes.get("data-name") === wanted.name,
      );
      if (!node) return;
      setTimeout(() => {
        store.getState().select({ kind: "nodes", screen: wanted.screen, nodes: [node.id] });
        store.getState().fitSelection();
      }, 300);
    });
  };
  return {
    source: sourceNow(),
    inspector: <SessionInspector />,
    onSession: (store) => {
      if (session === store) return;
      session = store;
      select(store);
    },
  };
}
