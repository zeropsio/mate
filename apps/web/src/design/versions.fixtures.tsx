/**
 * Versions on the design canvas, over the plant shop's checkout: three versions of Home drawn at
 * once by three subagents, standing in a row under it, one or two of them selected. Each state
 * hands `DesignCanvas` a source over files held here, written as the Mate writes them; what the
 * canvas asks of the composer shows as its notice, since no composer stands beside it here.
 */
import type { DesignText } from "@t3tools/shared/design/model";

import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import type { DesignSessionStore } from "~/components/zerops/designs/designSession";
import { SessionInspector } from "~/components/zerops/designs/inspector/SessionInspector";
import type { DesignHand, DesignLibrary, DesignSource } from "~/components/zerops/designs/source";

import {
  DESIGN_FILES,
  DESIGN_PATH,
  memoryFiles,
  memoryWrite,
  noAssets,
  textOf,
  FIXTURE_ORDER,
} from "./canvas.fixtures";

const head = (title: string) => `<!doctype html>
<title>${title}</title>
<meta name="viewport" content="width=1440" />
<body class="bg-ground font-sans text-ink">
  <x-nav active="shop">
    <x-button slot="actions" size="sm">Cart (2)</x-button>
  </x-nav>`;

const SHELF = `      <div class="grid grid-cols-4 gap-6">
        <x-product-card name="Fiddle leaf fig" price="64" tone="moss"></x-product-card>
        <x-product-card name="Snake plant" price="32" tone="sand"></x-product-card>
        <x-product-card name="Terracotta pot, 18 cm" price="18" tone="clay"></x-product-card>
        <x-product-card name="Monstera" price="48" tone="moss"></x-product-card>
      </div>`;

/** Each version as the steps its subagent writes: each step is the file as it then stands. */
const VERSION_PARTS: Readonly<Record<string, { title: string; parts: ReadonlyArray<string> }>> = {
  "home.v2.html": {
    title: "Home · Centred story",
    parts: [
      `  <main class="mx-auto flex max-w-4xl flex-col items-center gap-20 px-10 py-24 text-center">`,
      `    <section class="flex flex-col items-center gap-6" data-name="Hero">
      <p class="text-sm font-medium tracking-wide text-brand uppercase">Spring arrivals</p>
      <h1 class="font-display text-7xl leading-[1.02]">Plants that settle in and stay.</h1>
      <p class="max-w-xl text-lg leading-8 text-muted">Grown slowly in our greenhouse, potted in clay and sent with a care card written for your room.</p>
      <x-button>Shop the season</x-button>
    </section>`,
      `    <div class="grid w-full grid-cols-3 gap-4" data-name="Pictures">
      <div class="aspect-[3/4] rounded-card bg-moss"></div>
      <div class="aspect-[3/4] translate-y-8 rounded-card bg-sand"></div>
      <div class="aspect-[3/4] rounded-card bg-clay"></div>
    </div>`,
      `    <section class="flex w-full flex-col gap-8 text-start" data-name="Bestsellers">
      <h2 class="font-display text-3xl">Bestsellers</h2>
${SHELF}
    </section>`,
      `  </main>`,
    ],
  },
  "home.v3.html": {
    title: "Home · Full-bleed picture",
    parts: [
      `  <section class="relative flex h-[640px] items-end bg-gradient-to-br from-moss via-sand to-clay px-16 pb-16" data-name="Hero">`,
      `    <div class="flex max-w-2xl flex-col gap-5 rounded-card bg-card/90 p-10">
      <h1 class="font-display text-6xl leading-[1.05]">Plants that settle in and stay.</h1>
      <p class="text-lg leading-8 text-muted">Grown slowly, potted in clay, sent with a care card for your room.</p>
      <div class="flex gap-3"><x-button>Shop the season</x-button><x-button variant="ghost">Find your plant</x-button></div>
    </div>`,
      `  </section>
  <main class="mx-auto flex max-w-6xl flex-col gap-8 px-10 py-20">
    <h2 class="font-display text-3xl" data-name="Bestsellers">Bestsellers</h2>
${SHELF}
  </main>`,
    ],
  },
  "home.v4.html": {
    title: "Home · Shelf first",
    parts: [
      `  <main class="mx-auto flex max-w-6xl flex-col gap-10 px-10 py-12">`,
      `    <div class="flex items-end justify-between border-b border-line pb-6" data-name="Hero">
      <h1 class="font-display text-4xl">Spring arrivals</h1>
      <p class="text-muted">48 plants · free delivery over €60</p>
    </div>`,
      `    <section class="flex flex-col gap-8" data-name="Bestsellers">
${SHELF}
${SHELF}
    </section>`,
      `    <div class="flex items-center justify-between rounded-card bg-brand p-8 text-brand-ink" data-name="Care card">
      <p class="font-display text-2xl">Every plant comes with a care card for your room.</p>
      <x-button variant="ghost">How it works</x-button>
    </div>
  </main>`,
    ],
  },
};

const VERSION_FILES = Object.keys(VERSION_PARTS);

function versionText(file: string, steps: number): string {
  const version = VERSION_PARTS[file]!;
  return `${head(version.title)}
${version.parts.slice(0, steps).join("\n")}
</body>
`;
}

const allDrawn = (): Record<string, string> => ({
  ...DESIGN_FILES,
  ...Object.fromEntries(
    VERSION_FILES.map((file) => [file, versionText(file, VERSION_PARTS[file]!.parts.length)]),
  ),
});

/** The subagent the Mate started for each version. */
const SUBAGENTS: ReadonlyArray<DesignHand> = [
  ["home.v2.html", "Centred story", "violet"],
  ["home.v3.html", "Full-bleed picture", "amber"],
  ["home.v4.html", "Shelf first", "olive"],
].map(([screen, name, face]) => ({
  id: `juno-${screen!}`,
  name: name!,
  face: face!,
  screen: screen!,
  looking: false,
  words: name!,
  by: "subagent",
  of: "Juno",
  copy: false,
  writing: true,
  waiting: false,
  conversation: "juno",
  alone: `work-${screen!}`,
}));

/** Notes on Home and beside it: one asked of Juno and answered, one done, one beside the screens. */
const NOTES = `{
  "name": "Checkout",
  "places": {
    "home.html": { "x": 0, "y": 0 },
    "product.html": { "x": 1560, "y": 0 },
    "cart.html": { "x": 3120, "y": 0 }
  },
  "notes": [
    {
      "id": "note-hero",
      "text": "The hero picture feels empty. Could it show a real shelf of plants?",
      "by": "Ada",
      "at": "2026-12-23T09:12:00Z",
      "screen": "home.html",
      "x": 980,
      "y": 140,
      "color": "amber",
      "replies": [
        { "by": "Juno", "at": "2026-12-23T09:14:00Z", "text": "Drew three pots on a shelf in the picture's place; the colours stay the theme's." }
      ]
    },
    {
      "id": "note-prices",
      "text": "Prices without cents everywhere.",
      "by": "Ada",
      "at": "2026-12-23T09:20:00Z",
      "screen": "home.html",
      "x": 120,
      "y": 900,
      "done": true,
      "color": "olive"
    },
    {
      "id": "note-flow",
      "text": "After Cart, the checkout should fit on one screen.",
      "by": "Ada",
      "at": "2026-12-23T09:31:00Z",
      "screen": null,
      "x": 4600,
      "y": 120,
      "color": "sky"
    }
  ]
}
`;

const notesFiles = (): Record<string, string> => ({
  "design.json": NOTES,
  "theme.css": DESIGN_FILES["theme.css"]!,
  "parts/button.html": DESIGN_FILES["parts/button.html"]!,
  "parts/nav.html": DESIGN_FILES["parts/nav.html"]!,
  "parts/price.html": DESIGN_FILES["parts/price.html"]!,
  "parts/product-card.html": DESIGN_FILES["parts/product-card.html"]!,
  "home.html": DESIGN_FILES["home.html"]!,
  "product.html": DESIGN_FILES["product.html"]!,
  "cart.html": DESIGN_FILES["cart.html"]!,
});

/** The plant shop's brand: a library of one badge and a darker green, beside the checkout. */
const BRAND: DesignLibrary = {
  name: "brand",
  path: "app/design/brand",
  state: "live",
  assets: noAssets,
  files: memoryFiles({
    "design.json": `{ "name": "Fernwood brand", "isLibrary": true }\n`,
    "theme.css": "@theme { --color-badge: #1f4d3a; --color-brand: #9a3412; }\n",
    "parts/badge.html": `<template label="New">
  <span class="inline-flex items-center gap-1.5 self-start rounded-full bg-badge px-3 py-1 text-xs font-medium text-white">
    <span class="size-1.5 rounded-full bg-white"></span><slot>{label}</slot>
  </span>
</template>
`,
  }),
};

/** The app's code beside the checkout: three components, one of them gone since it was linked. */
const APP_FILES: Readonly<Record<string, string>> = {
  "appdev/src/components/Button.tsx":
    'export function Button() {\n  return <button className="rounded-full" />;\n}\n',
  "appdev/src/components/Nav.tsx":
    'import { Button } from "./Button";\nexport function Nav() {\n  return (\n    <nav><Button /></nav>\n  );\n}\n',
  "appdev/src/app/header.tsx":
    'import { Button } from "@/components/Button";\nexport default function header() {\n  return (\n    <header><Button /></header>\n  );\n}\n',
  "appdev/src/features/cart/Row.vue": "<template><li /></template>\n",
  "appdev/src/lib/format.ts": "export const price = (n: number) => `€${n}`;\n",
  "appdev/src/pages/index.tsx":
    'import { Button } from "../components/Button";\nexport default function Home() {\n  return <main><Button /></main>;\n}\n',
  "appdev/src/components/Button.test.tsx": "test('button', () => {});\n",
};
const APP_CODE: Pick<DesignSource, "appFiles" | "appFile" | "appMatches"> = {
  appFiles: async () => Object.keys(APP_FILES),
  appFile: async (path) => APP_FILES[path] ?? null,
  appMatches: async (pattern) => {
    const matcher = new RegExp(pattern, "u");
    return Object.entries(APP_FILES).flatMap(([path, text]) =>
      text
        .split("\n")
        .filter((line) => matcher.test(line))
        .map((line) => ({ path, line })),
    );
  },
};

/** The checkout with components linked to the app: one changed on both sides, one just linked, one gone. */
function linkedFiles(): Readonly<Record<string, string>> {
  const manifest = JSON.parse(DESIGN_FILES["design.json"]!) as Record<string, unknown>;
  const links = {
    "parts/button.html": {
      app: "appdev/src/components/Button.tsx",
      at: { part: "00000000", app: "00000000" },
    },
    "parts/nav.html": { app: "appdev/src/components/Nav.tsx" },
    "parts/price.html": { app: "appdev/src/components/Price.tsx" },
  };
  return {
    ...DESIGN_FILES,
    "design.json": `${JSON.stringify({ ...manifest, links }, null, 2)}\n`,
  };
}

/** The checkout using the brand as its library: the hero's line is the library's badge. */
function libraryUserFiles(): Readonly<Record<string, string>> {
  const manifest = JSON.parse(DESIGN_FILES["design.json"]!) as Record<string, unknown>;
  return {
    ...DESIGN_FILES,
    "design.json": `${JSON.stringify({ ...manifest, library: "brand" }, null, 2)}\n`,
    "home.html": DESIGN_FILES["home.html"]!.replace(
      /<p class="text-sm font-medium tracking-wide text-brand uppercase">Spring arrivals<\/p>/u,
      "<x-badge>Spring arrivals</x-badge>",
    ),
  };
}

export type VersionsSceneKind =
  | "ask"
  | "drawing"
  | "drawn"
  | "several"
  | "notes"
  | "picture"
  | "picture-claude"
  | "picture-none"
  | "library"
  | "library-gone"
  | "code";

/** How long a subagent takes between two steps of its version; each starts a moment apart. */
const STEP_MS = 900;

export function versionsScene(kind: VersionsSceneKind): DesignCanvasProps {
  let files: ReadonlyMap<string, DesignText> = memoryFiles(
    kind === "drawn" || kind === "several"
      ? allDrawn()
      : kind === "notes"
        ? notesFiles()
        : kind === "library" || kind === "library-gone"
          ? libraryUserFiles()
          : kind === "code"
            ? linkedFiles()
            : DESIGN_FILES,
  );
  let hands: ReadonlyArray<DesignHand> = [];
  let session: DesignSessionStore | null = null;
  const sourceNow = (): DesignSource => ({
    path: DESIGN_PATH,
    state: "live",
    files,
    assets: noAssets,
    library:
      kind === "library"
        ? BRAND
        : kind === "library-gone"
          ? { ...BRAND, state: "gone", files: new Map() }
          : null,
    ...(kind === "code" ? APP_CODE : {}),
    // A take-in copies the library's files over, as the Mate's server does.
    copyFrom: async (_from, copied) => {
      const next = new Map(files);
      for (const file of copied) {
        const text = BRAND.files.get(file)?.text;
        if (text !== undefined) next.set(file, textOf(file, text));
      }
      files = next;
      sync();
      return copied.map((file) => ({ from: file, file }));
    },
    mayEdit: true,
    order: FIXTURE_ORDER,
    write,
    putAsset: async (file) => `assets/${file.name}`,
    hands,
  });
  const sync = () => session?.getState().sync(sourceNow());
  const write = memoryWrite(
    () => files,
    (next) => {
      files = next;
      sync();
    },
  );
  const draw = () => {
    hands = SUBAGENTS;
    sync();
    const steps = new Map(VERSION_FILES.map((file) => [file, 0]));
    let tick = 0;
    const timer = setInterval(() => {
      tick += 1;
      let left = false;
      for (const [index, file] of VERSION_FILES.entries()) {
        const total = VERSION_PARTS[file]!.parts.length;
        const done = steps.get(file)!;
        // Done, or its subagent stopped: what it drew stays as it is.
        if (done >= total || !hands.some((hand) => hand.screen === file)) continue;
        left = true;
        // Each subagent starts a step after the one before it, and keeps a pace of its own.
        if (tick <= index || (tick + index) % (index + 2) === 0) continue;
        steps.set(file, done + 1);
        files = new Map(files).set(file, textOf(file, versionText(file, done + 1)));
        if (done + 1 === total) hands = hands.filter((hand) => hand.screen !== file);
      }
      if (!left) {
        clearInterval(timer);
        hands = [];
      }
      sync();
    }, STEP_MS);
  };
  const select = (store: DesignSessionStore, screens: ReadonlyArray<string>) => {
    const unsubscribe = store.subscribe((state) => {
      if (!state.screens.every((s) => state.heights.has(s))) return;
      unsubscribe();
      setTimeout(() => {
        store.getState().select({ kind: "screens", screens });
        store.getState().fit(
          ["home.html", ...VERSION_FILES].flatMap((file) => {
            const place = store.getState().places.get(file);
            return place ? [{ ...place, height: store.getState().heights.get(file) ?? 900 }] : [];
          }),
        );
      }, 300);
    });
  };
  // The hero's empty box, as a picture asked of it finds it; the library's badge, for its acts.
  const selectBox = (store: DesignSessionStore, tag = "div") => {
    const unsubscribe = store.subscribe((state) => {
      if (!state.heights.has("home.html")) return;
      unsubscribe();
      setTimeout(() => {
        const tree = store.getState().tree("home.html");
        const box = [...(tree?.nodes.values() ?? [])].find(
          (node) =>
            node.tag === tag &&
            (tag !== "div" || (node.children.length === 0 && node.text === null)),
        );
        if (box) store.getState().select({ kind: "nodes", screen: "home.html", nodes: [box.id] });
      }, 300);
    });
  };
  return {
    source: sourceNow(),
    inspector: <SessionInspector />,
    mate: "Juno",
    // Codex makes pictures; Claude only draws them as SVG. Claude starts a version's subagent on
    // another of its models.
    agent: {
      pictures: new Set(
        kind === "picture-claude" || kind === "picture-none"
          ? ["drawing"]
          : ["picture", "drawing", "another", "cutout"],
      ),
      // On Claude, the Mate's Codex draws pictures for one ask; with none signed in, the sign-in.
      drawers:
        kind === "picture-claude"
          ? [
              {
                instanceId: "codex",
                name: "Codex",
                driver: "codex",
                model: "gpt-6",
                switchable: true,
              },
            ]
          : [],
      drawWith: (drawer) =>
        session?.getState().say(`The composer sends this one ask on ${drawer.name}`),
      signIn: (agent) => session?.getState().say(`The sign-in opens for ${agent}`),
      subagentModels: [
        { id: "opus", name: "Opus" },
        { id: "sonnet", name: "Sonnet" },
        { id: "haiku", name: "Haiku" },
      ],
    },
    // Stopped, one subagent or the turn with all of them leaves, and what they drew stays.
    onStopHand: (stop) => {
      hands = hands.filter((one) =>
        stop.alone === null ? one.conversation !== stop.conversation : one.alone !== stop.alone,
      );
      sync();
    },
    onAsk: (prepared, about, how) => {
      const chip = about?.note === undefined ? "" : `, as its chip: note ${about.note.id}`;
      if (prepared === undefined && chip === "") return;
      // Asked for Home's versions, Juno's subagents draw them a moment later.
      if (kind === "ask" && how?.send === true) setTimeout(draw, 1500);
      session
        ?.getState()
        .say(
          `${how?.send === true ? "Sent as your message" : "In the composer"}${chip}: ${prepared?.words ?? ""}${prepared === undefined ? "" : ` | behind the chip: ${prepared.forMate}`}`,
        );
    },
    onSession: (store) => {
      if (session === store) return;
      session = store;
      // The person asked a moment ago: the subagents start once the canvas stands.
      if (kind === "drawing") setTimeout(draw, 2000);
      if (kind === "ask") select(store, ["home.html"]);
      if (kind === "drawn") select(store, ["home.v3.html"]);
      if (kind === "several") select(store, ["home.v2.html", "home.v4.html"]);
      if (kind === "picture" || kind === "picture-claude" || kind === "picture-none")
        selectBox(store);
      if (kind === "code") store.getState().setColumnPage("components");
      if (kind === "library") {
        store.getState().setColumnPage("components");
        selectBox(store, "x-badge");
      }
    },
  };
}
