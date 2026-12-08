import {
  PRODUCTION_FAILED,
  failedProductionRelease,
  productionStanding,
} from "@t3tools/client-runtime/zerops/work/placeLine";
/**
 * How a place's chip is drawn: its tone, its dot, its words and what a Mate is asked to fix. What
 * a place's chip says is its line's (`placeLine`); this only draws it — the menu's chips and jump
 * box, the project's Overview and its Places, and the place page.
 *
 * Pure: no React, no clock, no store.
 */
import type {
  ChipLabel,
  ChipState,
  ProductionChip,
} from "@t3tools/client-runtime/data/projections/place";
import type { GroupFlowStop, ReleaseFailure } from "@t3tools/client-runtime/zerops";
import {
  cannotTellWhatRuns,
  changesCountWords,
} from "@t3tools/client-runtime/zerops/projectAttention";

import type { FixProblem } from "~/zerops/fixRequest";

/** What is on its way, as the chip says it: a roll back by what it goes back to. */
function onItsWayWords(chip: ProductionChip): string | undefined {
  if (chip.next === undefined) return undefined;
  return productionStanding({ inFlight: chip.next, rollsBackTo: chip.rollsBackTo }).text;
}

const lowerFirst = (words: string) => `${words.charAt(0).toLowerCase()}${words.slice(1)}`;

/** A stop's dot on its tag and in the jump box: a colour for a state, hollow for a stop on purpose, a spinner while moving. */
export type ChipDot = "ok" | "attention" | "failed" | "off" | "hollow" | "spinner";

/**
 * The chip's whole ground and ink: neutral while nothing is wrong or nothing
 * is known, amber while the last release or deploy did not go through and
 * the old one still serves, red while it is down (S3) — and hollow while it
 * is stopped on purpose, which is off rather than wrong.
 */
type ChipTone = "neutral" | "off" | "dash" | "amber" | "red";

/** The chip as it is drawn: its word and its tone. */
interface ChipFace {
  readonly tone: ChipTone;
  /** The one word on it. */
  readonly label: ChipLabel;
  /** The whole state in a sentence: its accessible name. */
  readonly words: string;
}

const TONE: Record<ChipState, ChipTone> = {
  unverified: "neutral",
  ok: "neutral",
  waiting: "neutral",
  releasing: "neutral",
  creating: "neutral",
  empty: "dash",
  failed: "amber",
  down: "red",
  stopped: "off",
};

const TIER_WORD: Record<ChipLabel, string> = { prod: "Production", stage: "Stage" };

/** What else is true of a stop down or stopped: a release on its way, else changes waiting. */
function alongside(chip: ProductionChip): string | undefined {
  const coming = onItsWayWords(chip);
  if (coming !== undefined) return lowerFirst(coming);
  if (chip.waiting !== undefined) {
    return `${changesCountWords(chip.waiting, chip.waitingAtLeast === true, chip.changeCount)} waiting`;
  }
  return undefined;
}

/** One of several stages, in words: "qa is down", "qa's last deploy failed". */
function stagePhrase({ name, state }: { readonly name: string; readonly state: ChipState }) {
  switch (state) {
    case "unverified":
      return `${name}: runtime not verified`;
    case "ok":
    case "waiting":
      return `${name} is healthy`;
    case "releasing":
      return `${name} is deploying`;
    case "failed":
      return `${name}'s last deploy failed`;
    case "down":
      return `${name} is down`;
    case "stopped":
      return `${name} is stopped`;
    case "creating":
      return `${name} is being set up`;
    case "empty":
      return `nothing is deployed to ${name} yet`;
  }
}

/** Healthy, unless what a service runs cannot be told: then that, never healthy. */
function healthyWord(chip: ProductionChip): string {
  if (chip.untold === undefined) return "healthy";
  const words = cannotTellWhatRuns(chip.untold);
  return `${words.charAt(0).toLowerCase()}${words.slice(1)}`;
}

/** The whole state in a sentence, what the chip no longer draws included. */
function chipWords(chip: ProductionChip): string {
  if (chip.stages !== undefined && chip.stages.length > 1) {
    return `Stages: ${chip.stages.map(stagePhrase).join(", ")}`;
  }
  const tier = TIER_WORD[chip.label];
  const named = (rest: string) =>
    chip.version === undefined ? `${tier}, ${rest}` : `${tier} ${chip.version}, ${rest}`;
  switch (chip.state) {
    case "unverified":
      return named(chip.readLine ?? "runtime not verified");
    case "ok":
      return named(healthyWord(chip));
    // What waits is the release's, said once on the heading's line: the place is healthy.
    case "waiting":
      return named(healthyWord(chip));
    case "releasing":
      return named(lowerFirst(onItsWayWords(chip) ?? "deploying"));
    // The release that did not go out is the line's; production still serves the one before.
    case "failed":
      return named(chip.label === "prod" ? healthyWord(chip) : "the last deploy failed");
    case "down":
    case "stopped": {
      const also = alongside(chip);
      return also === undefined ? `${tier} is ${chip.state}` : `${tier} is ${chip.state}, ${also}`;
    }
    case "creating":
      return `${tier} is being set up`;
    case "empty": {
      return `${tier}, nothing ${chip.label === "prod" ? "released" : "deployed"} yet`;
    }
  }
}

/**
 * The pill as D draws it: whether the place serves. A release that did not go out leaves
 * production serving the one before it, so production's pill stays neutral and the amber is the
 * release's own, on the project's environment tag (`projectSitesStatus`); a stage's failed deploy
 * keeps its amber.
 */
export function chipFace(chip: ProductionChip): ChipFace {
  if (chip.git !== undefined)
    return {
      label: chip.label,
      tone:
        chip.git.standing === "refused" ||
        chip.git.standing === "partly" ||
        chip.git.standing === "unresolved"
          ? "amber"
          : "neutral",
      words: chip.git.line,
    };
  const tone = chip.label === "prod" && chip.state === "failed" ? "neutral" : TONE[chip.state];
  const words = chipWords(chip);
  return { tone, label: chip.label, words };
}

/** The words that join names: "app", "app and api", "app, api and web". */
function joined(names: ReadonlyArray<string>): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

const MAIN_DOT: Record<ChipState, ChipDot> = {
  unverified: "off",
  ok: "ok",
  waiting: "ok",
  releasing: "spinner",
  failed: "attention",
  down: "failed",
  stopped: "hollow",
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
export function placeStateWord(label: ChipLabel, state: ChipState): string {
  switch (state) {
    case "ok":
    case "waiting":
      return PLACE_RUNNING_WORD;
    case "unverified":
      return "Checking what runs…";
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
  failed: "attention",
  empty: "off",
  checking: "off",
};

/**
 * What "Ask <your Mate> to fix it" writes into the Mate's composer (S6):
 * what failed, when, HQ's words, and the ask — for a release that
 * did not go through and for production down, both at once where both are
 * true; for a stage whose last deploy failed, or which is down, by its name.
 * Nothing to fix otherwise: a stop stopped on purpose is fine.
 */
export function fixProblemOf(input: {
  readonly chip: ProductionChip;
  readonly failure: ReleaseFailure | undefined;
  readonly down: ReadonlyArray<string>;
  /** A stage's name under the heading. */
  readonly name?: string | undefined;
  /** What the stop runs, where the chip's version says something else (a stage's branch). */
  readonly serving?: string | undefined;
}): FixProblem | undefined {
  const { chip } = input;
  const production = chip.label === "prod";
  const tier = production
    ? "Production"
    : input.name === undefined || input.name === "stage"
      ? "The stage"
      : `The ${input.name} stage`;
  const failure = production ? input.failure : undefined;
  const runs = production ? (input.serving ?? chip.version) : input.serving;
  if (chip.state === "down") {
    const which = input.down.length === 0 ? "its services" : joined(input.down);
    const last = production && runs !== undefined ? `${runs} was the last release. ` : "";
    if (failure !== undefined) {
      return {
        what: `${tier} is down: ${which} failed on the platform. ${productionStanding(failedProductionRelease(failure)).text}`,
        at: failure.at,
        error: failure.error,
        ask: `${last}Find out why, bring it back, and release again.`,
      };
    }
    return {
      what: `${tier} is down: ${which} failed on the platform`,
      at: undefined,
      error: undefined,
      ask: `${last}Find out why and bring it back.`,
    };
  }
  if (chip.state === "stopped") {
    if (failure === undefined) return undefined;
    return {
      what: productionStanding(failedProductionRelease(failure)).text,
      at: failure.at,
      error: failure.error,
      ask: "Production is stopped. Find out why, fix it, and release again.",
    };
  }
  if (chip.state !== "failed") return undefined;
  const serving = runs === undefined ? "" : `${runs} is still serving. `;
  if (!production) {
    return {
      what: `${tier}'s last deploy failed`,
      at: undefined,
      error: undefined,
      ask: `${serving}Find out why and fix it.`,
    };
  }
  if (failure === undefined) {
    return {
      what: "Production's last deploy failed",
      at: undefined,
      error: undefined,
      ask: `${serving}Find out why, fix it, and release again.`,
    };
  }
  return {
    what: productionStanding(failedProductionRelease(failure)).text,
    at: failure.at,
    error: failure.error,
    ask: `${serving}Find out why, fix it, and release again.`,
  };
}
