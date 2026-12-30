/**
 * Pictures and films made on a key, on the canvas: Juno is the Mate, Hearth & Hull the organisation,
 * Mira its Owner, Ana a member who presses on her own Mate and on Mira's. Every offer is invented,
 * its models' names and prices too: HQ's offer names them in the product.
 */
import { designAgentOf, type DesignMade } from "~/components/zerops/designs/agent";
import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import type { MadeDraft } from "~/components/zerops/designs/pictures/MadeCard";
import type { DesignMaking } from "~/components/zerops/designs/source";
import type { ScreenNode } from "@t3tools/shared/design/model";
import type { MadeAct, MadeKind, MadeOffer } from "~/zerops/made/madeStanding";

import { canvasScene } from "./canvas.fixtures";

const ORGANIZATION = "Hearth & Hull";

const PICTURES: MadeOffer["pictures"] = {
  models: [
    {
      id: "quill-3",
      name: "Quill 3",
      acts: ["new", "another", "change", "wider"],
      ratios: ["1:1", "4:3", "3:2", "16:9", "21:9", "5:6"],
      aboutUsd: 0.04,
    },
    {
      id: "lumen-2",
      name: "Lumen 2",
      acts: ["new", "another", "change"],
      ratios: ["1:1", "4:3", "16:9"],
      aboutUsd: 0.07,
    },
    { id: "cutter", name: "Cutter", acts: ["cutout"], ratios: ["1:1"], aboutUsd: 0.01 },
  ],
};

const FILMS: MadeOffer["films"] = {
  models: [
    {
      id: "reel-fast",
      name: "Reel Fast",
      perSecondUsd: 0.08,
      seconds: [4, 6, 8],
      ratios: ["16:9", "9:16"],
      resolution: "720p",
      sound: false,
    },
  ],
};

/** The organisation's key pays Ana's makes on her own Mate: $38 of her $50 left this month. */
const ORG_KEY: MadeOffer = {
  organization: ORGANIZATION,
  admins: ["Mira"],
  admin: false,
  payer: "organization",
  provider: "openrouter",
  pictures: PICTURES,
  films: FILMS,
  left: { usd: 38, of: 50 },
};

const OWN_KEY: MadeOffer = { ...ORG_KEY, payer: "own", left: { usd: 18.6, of: 25 } };

const NO_KEY_CLEAN: MadeOffer = {
  organization: ORGANIZATION,
  admins: ["Mira"],
  admin: false,
  payer: null,
  pictures: null,
  films: null,
  missing: { reason: "no-key" },
  ask: null,
};

export const MADE_OFFERS = {
  org: ORG_KEY,
  own: OWN_KEY,
  "org-owner": { ...ORG_KEY, admin: true },
  member: NO_KEY_CLEAN,
  "member-asked": { ...NO_KEY_CLEAN, ask: { state: "asked", at: "today at 14:05" } },
  owner: { ...NO_KEY_CLEAN, admin: true },
  "not-here": { ...NO_KEY_CLEAN, missing: { reason: "not-here", mateOf: "Mira" } },
  "not-here-owner": {
    ...NO_KEY_CLEAN,
    admin: true,
    missing: { reason: "not-here", mateOf: "Ben" },
  },
  "calls-only": {
    ...NO_KEY_CLEAN,
    missing: { reason: "not-on", provider: "openai", giver: { name: "Mira", me: false } },
  },
  "calls-only-giver": {
    ...NO_KEY_CLEAN,
    admin: true,
    missing: { reason: "not-on", provider: "openai", giver: { name: "Mira", me: true } },
  },
  "films-never": {
    ...ORG_KEY,
    provider: "openai",
    films: null,
    payer: null,
    missing: {
      reason: "not-on",
      provider: "openai",
      giver: { name: "Mira", me: false },
      never: true,
    },
  },
  "spent-member": { ...ORG_KEY, trouble: { reason: "no-credit" } },
  "spent-owner": { ...ORG_KEY, admin: true, trouble: { reason: "no-credit" } },
  "limit-member": {
    ...ORG_KEY,
    left: { usd: 0, of: 10 },
    trouble: { reason: "over-limit", limit: "person", of: 10, again: "1 January" },
  },
  "limit-owner": {
    ...ORG_KEY,
    admin: true,
    left: { usd: 0, of: 50 },
    trouble: { reason: "over-limit", limit: "key", of: 50, again: "1 January" },
  },
  "refused-owner": { ...ORG_KEY, admin: true, trouble: { reason: "key-refused" } },
  "refused-member": { ...ORG_KEY, trouble: { reason: "key-refused" } },
} satisfies Record<string, MadeOffer>;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const madeHost = (
  offer: MadeOffer,
  shown?: { kind: MadeKind; act: MadeAct; draft?: MadeDraft },
): DesignMade => ({
  offer,
  presses: {
    make: () => wait(700).then(() => null),
    saveKey: () => wait(900).then(() => null),
    ask: () => {},
    takeBack: () => {},
    letIt: () => {},
    check: () => {},
    settings: <a href="#settings" />,
  },
  ...(shown === undefined ? {} : { shown }),
});

/** Claude behind the composer, Codex signed in beside it (`codex`), and the Mate's maker. */
const agentWith = (made: DesignMade | undefined, codex = false) => ({
  ...designAgentOf({
    driver: "claudeAgent",
    models: [],
    drawers: codex
      ? [
          {
            instanceId: "codex-ana",
            name: "Codex",
            driver: "codex",
            model: "gpt-5.5",
            switchable: true,
          },
        ]
      : [],
    severalAgents: codex,
  }),
  made,
});

type IdOf = (pick: (node: ScreenNode) => boolean, nth?: number) => string | null;

const HERO = (node: ScreenNode) => node.attributes.get("class")?.includes("aspect-[5/6]") === true;
const ROOM = (node: ScreenNode) => node.attributes.get("class")?.includes("aspect-[4/3]") === true;

const ANA = { kind: "person", id: "p-ana", name: "Ana", picture: null } as const;
const MIRA = { kind: "person", id: "p-mira", name: "Mira", picture: null } as const;

/** Juno makes four pictures at once and a film, for Ana, Mira and its own agent. */
const SEVERAL = (idOf: IdOf): ReadonlyArray<DesignMaking> => {
  const now = Date.now();
  const at = (pick: typeof HERO, nth: number, making: Omit<DesignMaking, "screen" | "element">) => {
    const element = idOf(pick, nth);
    return element === null ? [] : [{ ...making, screen: "home.html", element }];
  };
  return [
    ...at(HERO, 0, { id: "m1", kind: "film", by: ANA, since: now - 72_000 }),
    ...at(ROOM, 0, { id: "m2", kind: "picture", by: ANA, since: now - 4_000 }),
    ...at(ROOM, 1, { id: "m3", kind: "picture", by: MIRA, since: now - 14_000 }),
    ...at(ROOM, 2, { id: "m4", kind: "picture", by: { kind: "mate" }, since: now - 21_000 }),
  ];
};

const FAILED = (idOf: IdOf): ReadonlyArray<DesignMaking> => {
  const element = idOf(HERO);
  const room = idOf(ROOM, 1);
  return [
    ...(element === null
      ? []
      : [
          {
            id: "f1",
            screen: "home.html",
            element,
            kind: "film" as const,
            by: ANA,
            since: Date.now() - 300_000,
            failed: "OpenRouter could not make the film. Nothing was charged.",
          },
        ]),
    ...(room === null
      ? []
      : [
          {
            id: "f2",
            screen: "home.html",
            element: room,
            kind: "picture" as const,
            by: ANA,
            since: Date.now() - 30_000,
            failed: "OpenRouter refused these words. Nothing was charged.",
          },
        ]),
  ];
};

type Scene = {
  readonly on?: "box" | "photo";
  readonly offer?: keyof typeof MADE_OFFERS;
  readonly card?: { kind: MadeKind; act: MadeAct; draft?: MadeDraft };
  readonly codex?: boolean;
  readonly making?: "several" | "failed";
};

/** A canvas with Home's hero box (or its photo) selected and the Mate's maker beside it. */
export function madeScene({
  on = "box",
  offer = "org",
  card,
  codex = false,
  making,
}: Scene): DesignCanvasProps {
  const scene = canvasScene(
    on === "photo" ? "made-photo" : "made-box",
    making === undefined ? {} : { making: making === "several" ? SEVERAL : FAILED },
  );
  return { ...scene, agent: agentWith(madeHost(MADE_OFFERS[offer], card), codex) };
}
