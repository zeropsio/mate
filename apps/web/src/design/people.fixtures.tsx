/**
 * Everyone on the canvas, over the plant shop's checkout. Juno writes Home the way a shell-writing
 * agent does (no call names the file, so its hand has no screen until a change lands): new words in
 * the headline, a new section, colours, then the section taken away again, over and over. In the
 * other state its subagent draws Cart · V2 beside Cart, named only by what it was started for, and
 * Ana, a crewmate, changes Product with calls that name the file.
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

export type PeopleSceneKind = "walk" | "several";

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
};

/** How long between two of Juno's writes. */
const WRITE_MS = 2600;

export function peopleScene(kind: PeopleSceneKind): DesignCanvasProps {
  let files: ReadonlyMap<string, DesignText> = memoryFiles(DESIGN_FILES);
  let hands: ReadonlyArray<DesignHand> = kind === "walk" ? [JUNO] : [JUNO, SUBAGENT, ANA];
  let session: DesignSessionStore | null = null;
  const sourceNow = (): DesignSource => ({
    path: DESIGN_PATH,
    state: "live",
    files,
    assets: noAssets,
    mayEdit: true,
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
  const put = (file: string, text: string) => {
    files = new Map(files).set(file, textOf(file, text));
  };
  const start = () => {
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
