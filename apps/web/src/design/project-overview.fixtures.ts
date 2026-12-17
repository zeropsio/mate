/**
 * The Mates each project record of the design flow holds (`project-places`): the Mates tab's
 * records, and Mates they do not hold, from the production projects read on 2026-12-09.
 */
import type { MateCardState } from "@t3tools/client-runtime/data/mateCard";

import { matesFixtures, mate, OPERATE, RUNNING, type MatesRecord } from "./project-mates.fixtures";

const signIn: MateCardState = {
  word: "Needs sign-in",
  tone: "warning",
  cause: "Its agent is signed out",
  fix: { verb: "signIn", label: "Sign in", offered: true, who: undefined },
};

/** Mates the Mates tab's records do not hold, by record. */
const ownMates = {
  kanboard: {
    whoseTogether: undefined,
    add: true,
    cards: [
      mate("Tam", "sky", "squircle", {
        whose: "Yours",
        work: "#4 Redesign the Kanban board",
        reach: OPERATE,
      }),
    ],
  },
  xyz: {
    whoseTogether: undefined,
    add: true,
    cards: [
      mate("Toby", "amber", "clover", { whose: "Yours", reach: OPERATE }, signIn),
      mate("Lux", "violet", "gem", { whose: "Automated", automated: true }),
      mate("Gael", "coral", "pentagon", { whose: "Automated", automated: true }),
    ],
  },
  nursery: {
    whoseTogether: undefined,
    add: true,
    cards: [
      mate("Mira", "violet", "gem", { whose: "Alex’s" }),
      mate("Ines", "sky", "squircle", {
        whose: "Automated",
        automated: true,
        work: "4 Drafts open",
      }),
      mate("Raya", "olive", "clover", {
        whose: "Automated",
        automated: true,
        work: "2 Drafts open",
      }),
    ],
  },
  mosaic: {
    whoseTogether: undefined,
    add: true,
    cards: [
      mate(
        "Emil",
        "amber",
        "clover",
        { whose: "Ivan’s", work: "3 Drafts open" },
        { ...RUNNING, word: "Paused until 3:40 PM", tone: "warning" },
      ),
    ],
  },
  wiki: {
    whoseTogether: undefined,
    add: true,
    cards: [mate("Theo", "sky", "gem", { whose: "Yours", reach: OPERATE })],
  },
  p2red: {
    whoseTogether: undefined,
    add: true,
    cards: [mate("Red", "coral", "squircle", { whose: "Yours", reach: OPERATE })],
  },
  p2empty: { whoseTogether: undefined, add: true, cards: [] },
} as const satisfies Readonly<Record<string, MatesRecord>>;

/** Each record's Mates. */
export const overviewMates = {
  kanboard: ownMates.kanboard,
  mateweb: matesFixtures.mateweb,
  xyz: ownMates.xyz,
  nursery: ownMates.nursery,
  mosaic: ownMates.mosaic,
  wiki: ownMates.wiki,
  p2red: ownMates.p2red,
  p2team: matesFixtures.p2team,
  p2empty: ownMates.p2empty,
  many: matesFixtures.many,
  "xyz-reader": matesFixtures["xyz-reader"],
} as const satisfies Readonly<Record<string, MatesRecord>>;
