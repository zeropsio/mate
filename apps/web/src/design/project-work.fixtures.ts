/**
 * Each record's Dev work as `devWork` answers it (`DevWorkRead`): made-up projects of two
 * organizations (one holding Kanboard, Mate Web, xyz, Nursery Demo, Mosaic, Wiki; the other p2-red,
 * p2-team, p2-empty), written as the answer's own type. Flows import these; none computes an answer.
 */
import type { DevWorkRead } from "@t3tools/client-runtime/data/devWork";

const NONE_TOGETHER: DevWorkRead["together"] = { state: undefined, noAddress: false };

const kanboard: DevWorkRead = {
  line: "1 Mate · 1 Draft open",
  together: NONE_TOGETHER,
};

const mateweb: DevWorkRead = {
  line: "6 Mates · 2 Drafts open",
  together: { state: undefined, noAddress: false },
};

const xyz: DevWorkRead = {
  line: "3 Mates · No Draft open",
  together: NONE_TOGETHER,
};

const nursery: DevWorkRead = {
  line: "3 Mates · 6 Drafts open",
  together: {
    state: { word: "none can merge: GitHub disconnected", tone: "danger", moving: false },
    noAddress: true,
  },
};

const wiki: DevWorkRead = {
  line: "1 Mate · No Draft open",
  together: NONE_TOGETHER,
};

const p2red: DevWorkRead = {
  line: "1 Mate · No Draft open",
  together: NONE_TOGETHER,
};

const p2team: DevWorkRead = {
  line: "4 Mates · 2 Drafts open",
  together: { state: undefined, noAddress: true },
};

const p2empty: DevWorkRead = {
  line: "No Mates yet",
  together: NONE_TOGETHER,
};

const mosaic: DevWorkRead = {
  line: "2 Mates · 3 Drafts open",
  together: { state: { word: "all ready to try", tone: "info", moving: false }, noAddress: false },
};

export const devWorkFixtures = {
  kanboard,
  mateweb,
  xyz,
  nursery,
  wiki,
  p2red,
  p2team,
  p2empty,
  mosaic,
} as const satisfies Readonly<Record<string, DevWorkRead>>;
