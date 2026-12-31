import { defineFlow } from "./mount";
import { KEYS, KeysPage, type KeysPageProps } from "./voice-and-pictures.fixtures";
import states from "./voice-and-pictures.states";

const ANA = { name: "Ana", me: false } as const;
const MIRA = { name: "Mira", me: false } as const;

export default defineFlow(states, {
  view: (props: KeysPageProps) => <KeysPage {...props} />,
  frame: "page",
  states: {
    "org-both": { page: "keys", whose: "organization", keys: KEYS.both },
    "org-managing": {
      page: "keys",
      whose: "organization",
      keys: KEYS.both,
      managing: "openrouter",
    },
    "org-calls": { page: "keys", whose: "organization", keys: KEYS.both, managing: "openai" },
    "org-asked": {
      page: "keys",
      whose: "organization",
      keys: {},
      line: "Ana and Ben want to talk with their Mates.",
    },
    "org-not-giver": {
      page: "keys",
      whose: "organization",
      managing: "openrouter",
      keys: {
        openrouter: { ...KEYS.both.openrouter, giver: MIRA, pays: ["pictures"] },
        openai: { ...KEYS.both.openai, giver: MIRA },
      },
    },
    "org-none": { page: "keys", whose: "organization", keys: {} },
    "org-adding": {
      page: "keys",
      whose: "organization",
      keys: { openai: KEYS.both.openai },
      formOpen: { provider: "openrouter", draft: { typed: "sk-or-typed-in-the-drawing" } },
    },
    "org-trouble": {
      page: "keys",
      whose: "organization",
      keys: {
        ...KEYS.both,
        openrouter: {
          ...KEYS.both.openrouter,
          trouble: "OpenRouter has no credit left on the key. Nothing is made on it.",
        },
      },
    },
    "you-own": {
      page: "keys",
      whose: "own",
      keys: {
        openrouter: {
          giver: { ...ANA, me: true },
          on: "29 Dec",
          pays: ["pictures", "videos"],
          month: { spentUsd: 0.36, limitUsd: 25 },
        },
      },
    },
    "you-none": { page: "keys", whose: "own", keys: {} },
    usage: { page: "usage" },
    "usage-day": { page: "usage", usage: { initialDay: "2026-12-15" } },
    "usage-member": { page: "usage", member: true },
  },
});
