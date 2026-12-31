/**
 * How a place's chip is drawn: its dot and its state word. What a place's chip says is its line's
 * (`placeLine`), in words `chipWords`; this only draws it — the menu's chips and jump box, the
 * project's Overview and its Places, and the place page.
 *
 * Pure: no React, no clock, no store.
 */
import { MOVED_AWAY } from "@t3tools/client-runtime/zerops/movedAway";
import { PRODUCTION_FAILED } from "@t3tools/client-runtime/zerops/work/placeLine";
import type {
  ChipLabel,
  ChipState,
  ProductionChip,
} from "@t3tools/client-runtime/data/projections/place";
import type { GroupFlowStop } from "@t3tools/client-runtime/zerops";

/** A stop's dot on its tag and in the jump box: a colour for a state, hollow for a stop on purpose, a spinner while moving. */
export type ChipDot = "ok" | "attention" | "failed" | "off" | "hollow" | "spinner";

const MAIN_DOT: Record<ChipState, ChipDot> = {
  unverified: "off",
  unknown: "off",
  ok: "ok",
  waiting: "ok",
  releasing: "spinner",
  // oxlint-disable-next-line t3code/tone-meaning -- a release that failed left the last one running: it needs you, it is not down
  failed: "attention",
  down: "failed",
  lacking: "attention",
  restarting: "spinner",
  moving: "spinner",
  stopped: "hollow",
  "moved-away": "off",
  creating: "spinner",
  empty: "off",
};

/** A stop's dot, by the state its chip says: on its tag and in the jump box. */
export function chipDot(chip: ProductionChip): ChipDot {
  if (chip.git !== undefined)
    return chip.git.standing === "pushing"
      ? "spinner"
      : chip.git.blocked || chip.git.standing === "partly" || chip.git.standing === "refused"
        ? "attention"
        : "off";
  // Serving what cannot be told is not known to be healthy.
  if (chip.untold !== undefined && (chip.state === "ok" || chip.state === "waiting")) return "off";
  return MAIN_DOT[chip.state];
}

/**
 * A place's state in one word — production's or a stage's — said the same on every surface that
 * states it: the overview's card, the project's page and its column, the project row's places tag. The live audit
 * (2026-10-28) read one running production as Running, Healthy and Deployed, and one empty one as
 * Not added, Not released yet and Nothing deployed yet. Short, so no column truncates it.
 */
export function placeStateWord(label: ChipLabel, state: Exclude<ChipState, "moving">): string {
  switch (state) {
    case "moved-away":
      return MOVED_AWAY;
    case "lacking":
      return "Missing a value";
    case "restarting":
      return "Restarting…";
    case "ok":
    case "waiting":
      return PLACE_RUNNING_WORD;
    case "unverified":
      return "Checking what runs…";
    case "unknown":
      return "Unknown";
    case "releasing":
      return "Deploying…";
    case "failed":
      return label === "prod" ? PRODUCTION_FAILED : "Deploy failed";
    case "down":
      return "Down";
    case "stopped":
      return "Stopped";
    case "creating":
      return "Setting up…";
    case "empty":
      return label === "prod" ? "Not released yet" : "Not deployed yet";
  }
}

/** A place that runs what was deployed there, nothing wrong: the one word for it. */
export const PLACE_RUNNING_WORD = "Running";

/** A listed stop's dot, by where its last deploy stands. */
export const STOP_DOT: Record<GroupFlowStop["state"], ChipDot> = {
  deployed: "ok",
  deploying: "spinner",
  // oxlint-disable-next-line t3code/tone-meaning -- a deploy that failed left the last one running: it needs you, it is not down
  failed: "attention",
  empty: "off",
  checking: "off",
};
