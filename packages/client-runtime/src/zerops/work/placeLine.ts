import type { HqEnvironmentId } from "@t3tools/contracts";
import type { HqOperationFailure } from "@t3tools/shared/hqOperationFailure";

import { firstAddress } from "../addressFirst.ts";
import type { AppAddress } from "../placeAddresses.ts";
import { OUTSIDE_MATE, type GroupFlowProduction } from "../groupFlow.ts";
import { operationFailureWords } from "../hq/operationFailure.ts";
import { MAIN_PREVIEW_WORDS } from "../mainPreview.ts";
import { MOVED_AWAY } from "../movedAway.ts";
import { PHASE_WORDS, PLACE_STATE_WORDS, PLACE_WORDS, WORK_PLACE_WORDS } from "../phaseWords.ts";
import { RELEASE_STATUS_UNKNOWN, releaseUnknownWords } from "../release.ts";
import type { ReleaseFailure } from "../releaseFacts.ts";
import {
  platformWork,
  unknownSaying,
  type ProjectStatus,
  type ServiceStatus,
} from "../platformStatus.ts";
import type { ReleaseOutcome } from "../reviewVerdict.ts";
import type { StageLacks } from "../stageLacks.ts";
import { stageLine, type StageReader, type StageStanding } from "./stageLine.ts";

/** What a release on its way says after its version; a narrow line folds it, its version stays. */
export const GOES_LIVE = " goes live";

export type ChipState =
  | "hidden"
  | "removing"
  | "missing-key"
  | "invalid-key"
  | "changed"
  | "behind"
  | "recorded"
  /** Another organization has its project now: nothing here reaches it. */
  | "moved-away"
  | "ok"
  | "waiting"
  | "releasing"
  | "failed"
  | "down"
  | "stopped"
  | "creating"
  | "empty"
  | "unverified"
  /** A Stage whose services read a value its vault lacks (`lacks`). */
  | "lacking"
  /** That Stage while HQ restarts what reads the value it was given. */
  | "restarting"
  /** The platform is at work on it: `platform` names the work. */
  | "moving"
  /** The platform says neither serving nor stopped: `platform` names its word. */
  | "unknown";

export interface ProductionChipEvidence {
  readonly state: ChipState;
  readonly platform?: { readonly object: string; readonly status: ServiceStatus | ProjectStatus };
  readonly version?: string | undefined;
  readonly next?: string | undefined;
  readonly rollsBackTo?: string | undefined;
  readonly readLine?: string | undefined;
  readonly git?: { readonly line: string };
  /** How its last release ended is not known (`ReleaseOutcome`). */
  readonly releaseUnknown?: true;
  /** The values it misses, whatever its state. */
  readonly lacks?: StageLacks | undefined;
}

export interface ProductionStandingInput {
  readonly production?: GroupFlowProduction | undefined;
  readonly outcome?:
    | ReleaseOutcome
    | (Pick<ReleaseFailure, "at" | "error"> & { readonly kind: "refused" })
    | undefined;
  /** The tag of the release described by the outcome. */
  readonly tag?: string | undefined;
  readonly inFlight?: string | null | undefined;
  readonly rollsBackTo?: string | undefined;
  readonly requestedBy?: { readonly mine: boolean; readonly name?: string | undefined } | undefined;
  readonly chip?: ProductionChipEvidence | undefined;
  readonly lacksOwnDomain?: boolean | undefined;
  readonly outside?: boolean | undefined;
  readonly offer?: string | undefined;
  readonly progress?: string | undefined;
  readonly since?: string | undefined;
  readonly failure?: HqOperationFailure | undefined;
}

export interface ProductionStanding {
  readonly kind:
    | "none"
    | "offered"
    | "live"
    | "releasing"
    | "failed"
    | "stalled"
    | "outside"
    | "down"
    | "stopped"
    | "creating"
    | "moved-away"
    | "moving"
    | "unknown";
  readonly text: string;
  readonly label?: string;
  readonly tone?: "busy" | "failed";
  readonly tag?: string | undefined;
  readonly offer?: string | undefined;
  readonly byline?: string | undefined;
  readonly at?: string | undefined;
  readonly reason?: string | undefined;
  readonly details?: string | undefined;
  readonly domainLine?: string;
}

export function failedProductionRelease(failure: ReleaseFailure): ProductionStandingInput {
  return {
    tag: failure.tag,
    outcome:
      failure.kind === "deploy-failed"
        ? { kind: "failed", error: failure.error, at: failure.at, services: failure.services }
        : failure.kind === "not-known"
          ? { kind: "stalled", at: failure.at, unknown: true, error: failure.error }
          : { kind: failure.kind, at: failure.at, error: failure.error },
  };
}

function productionChipEvidence(
  production: GroupFlowProduction,
): ProductionChipEvidence | undefined {
  switch (production.kind) {
    case "absent":
    case "outside":
      return undefined;
    case "unread":
    case "pushed":
      return { state: "unverified", readLine: production.line };
    case "creating":
      return { state: "creating" };
    case "checking":
      return { state: "unverified", readLine: production.stop.readLine ?? production.line };
    case "empty":
      return { state: "empty" };
    case "deploying":
    case "releasing":
      return { state: "releasing" };
    case "deploy-failed":
      return { state: "failed" };
    case "live":
    case "ready-to-release":
      if (production.stop.state === "empty") return { state: "empty" };
      if (production.stop.state === "deploying") return { state: "releasing" };
      return {
        state: "ok",
        ...(production.stop.version === undefined
          ? {}
          : { version: production.stop.version.label }),
      };
  }
}

export const PRODUCTION_RELEASING = PLACE_STATE_WORDS.releasing;
export const PRODUCTION_FAILED = PLACE_STATE_WORDS["release-failed"];

/** What a place runs, as its status says it: the words a line that already shows the tag drops. */
export function runsWords(tag: string): string {
  return `runs ${tag}`;
}

/** The current release takes precedence over the version Production was serving before it. */
export function productionStanding(input: ProductionStandingInput): ProductionStanding {
  const { outcome, production, requestedBy, failure } = input;
  const chip =
    input.chip ?? (production === undefined ? undefined : productionChipEvidence(production));
  if (chip?.state === "moved-away") return { kind: "moved-away", text: MOVED_AWAY };
  const inFlight =
    input.inFlight ?? (production?.kind === "releasing" ? production.tag : undefined);
  if (input.outside || production?.kind === "outside")
    return { kind: "outside", text: OUTSIDE_MATE };
  if (production !== undefined && "stop" in production && production.stop.git !== undefined)
    return { kind: "unknown", text: production.stop.git.line };
  if (production?.kind === "absent") return { kind: "none", text: WORK_PLACE_WORDS.none };
  const unavailable =
    chip?.state === "down" || chip?.state === "stopped"
      ? { kind: chip.state, text: chip.state === "down" ? "Down" : "Stopped" }
      : undefined;
  if (outcome?.kind === "releasing" || inFlight != null || chip?.state === "releasing") {
    const tag = inFlight ?? (outcome?.kind === "releasing" ? input.tag : chip?.next);
    if (outcome?.kind !== "releasing" && tag === undefined)
      return { kind: "releasing", tone: "busy", text: "Deploying…" };
    const rollsBackTo = input.rollsBackTo ?? chip?.rollsBackTo;
    const text =
      rollsBackTo === undefined
        ? `${tag ?? "The release"}${GOES_LIVE}`
        : `Rolling back to ${rollsBackTo}`;
    const progress = input.progress ?? (outcome?.kind === "releasing" ? outcome.clock : undefined);
    const byline =
      requestedBy === undefined
        ? undefined
        : requestedBy.mine
          ? "You started it"
          : `Started by ${requestedBy.name ?? "someone else"}`;
    const releaseLine = progress === undefined ? text : `${text} · ${progress}`;
    if (unavailable !== undefined) {
      return {
        ...unavailable,
        byline: byline === undefined ? releaseLine : `${releaseLine} · ${byline}`,
      };
    }
    return {
      kind: "releasing",
      tone: "busy",
      label: rollsBackTo === undefined ? PRODUCTION_RELEASING : "Rolling back",
      tag,
      byline,
      text: releaseLine,
    };
  }
  if (unavailable !== undefined) return unavailable;
  if (outcome?.kind === "refused") {
    const tag = input.tag ?? chip?.next;
    return {
      kind: "failed",
      tone: "failed",
      label: PRODUCTION_FAILED,
      tag,
      text: `${tag === undefined ? "The release" : `Release ${tag}`} was refused`,
      details: outcome.error,
    };
  }
  if (
    outcome?.kind === "failed" ||
    outcome?.kind === "stalled" ||
    chip?.state === "failed" ||
    failure !== undefined
  ) {
    const tag = outcome?.kind === "released" ? chip?.next : (input.tag ?? chip?.next);
    const stalled = outcome?.kind === "stalled";
    const unknown = stalled ? outcome.unknown === true : chip?.releaseUnknown === true;
    return {
      kind: stalled ? "stalled" : "failed",
      tone: "failed",
      label: unknown ? RELEASE_STATUS_UNKNOWN : PRODUCTION_FAILED,
      tag,
      text: unknown ? releaseUnknownWords(tag) : `${tag ?? "The release"} didn’t go live`,
      reason:
        failure !== undefined
          ? operationFailureWords(failure, "release")
          : stalled
            ? "Couldn’t confirm that Production took the release"
            : "Production couldn’t deploy the release",
      details:
        outcome?.kind === "failed"
          ? (outcome.error ?? outcome.detail)
          : outcome?.kind === "stalled"
            ? outcome.error
            : undefined,
    };
  }
  if (chip?.state === "creating")
    return { kind: "creating", text: "Setting up Production", tone: "busy" };
  if (chip?.git !== undefined) return { kind: "unknown", text: chip.git.line };
  if (chip?.state === "moving" && chip.platform !== undefined)
    return { kind: "moving", text: platformWork(chip.platform.status), tone: "busy" };
  if (chip?.state === "unknown")
    return {
      kind: "unknown",
      text:
        chip.platform === undefined
          ? "Unknown"
          : capitalised(unknownSaying(chip.platform.object, chip.platform.status)),
    };
  if (chip?.state === "unverified")
    return { kind: "unknown", text: chip.readLine ?? "Checking what runs…" };
  const tag =
    (outcome?.kind === "released"
      ? input.tag
      : outcome?.kind === "superseded"
        ? outcome.live
        : undefined) ?? chip?.version;
  if (tag !== undefined) {
    return {
      kind: "live",
      tag,
      offer: input.offer,
      text: input.since === undefined ? runsWords(tag) : `${runsWords(tag)} · since ${input.since}`,
      at: outcome?.kind === "released" ? outcome.at : undefined,
      ...(input.lacksOwnDomain
        ? { domainLine: "On a Zerops address · Put it on your domain" }
        : {}),
    };
  }
  if (chip?.state === "ok" || chip?.state === "waiting") return { kind: "live", text: "Running" };
  if (input.offer !== undefined)
    return { kind: "offered", offer: input.offer, text: `${input.offer} goes live next` };
  return { kind: "none", text: WORK_PLACE_WORDS.first };
}

function addressLink(first: { readonly url: string } | undefined) {
  if (first === undefined) return undefined;
  return { url: first.url, host: first.url.replace(/^[a-z]+:\/\//iu, "").replace(/\/+$/u, "") };
}

type Place = { readonly addresses: ReadonlyArray<AppAddress> } & (
  | {
      readonly kind: "production";
      readonly standing: ProductionStandingInput;
      readonly place?: HqEnvironmentId | undefined;
    }
  | {
      readonly kind: "stage";
      readonly name?: string | undefined;
      readonly standing: StageStanding | undefined;
    }
);

export function environmentTitle(tier: "production" | "stage", name?: string) {
  if (tier === "production") return "Production";
  const own = name?.trim() ?? "";
  if (own === "" || /^[a-z0-9]+(?:-[a-z0-9]+)*-stage$/u.test(own)) return "Stage";
  return own.charAt(0).toLocaleUpperCase() + own.slice(1);
}

/** Settings and the Board show the same place. Release readers get commit-scoped Stage facts. */
export function placeStandingLine(
  place: Place,
  reader: StageReader | { readonly kind: "settings"; readonly canAdd: boolean },
) {
  // A place stands at its first address, by the one rule (`firstAddress`).
  const address = addressLink(firstAddress(place.addresses, { kind: "application" }));
  if (place.kind === "production") {
    return {
      ...productionStanding(place.standing),
      tier: place.kind,
      title: "Production",
      place: place.place,
      address,
    };
  }
  const line = stageLine(
    place.standing,
    reader.kind === "settings" ? { ...reader, kind: "board" } : reader,
  );
  return line === undefined
    ? undefined
    : { ...line, tier: place.kind, title: environmentTitle("stage", place.name), address };
}

/** A place by its own name: a Mate's main preview is "<Mate>'s app", or its stop's word unnamed. */
function placeName({ place, mate }: Pick<AppAddress, "place" | "mate">): string {
  if (place !== "main") return PLACE_WORDS[place];
  return mate === undefined ? PHASE_WORDS.main : MAIN_PREVIEW_WORDS.title(mate.name);
}

/** Keep the place names at the address while using the version and URL reported by HQ. */
export function namedAddress(address: AppAddress): AppAddress {
  const { place, kind, tab, line } = address;
  if (kind === "crew") return address;
  const phase = PHASE_WORDS[place];
  const name = placeName(address);
  return {
    ...address,
    tab: tab.startsWith(phase) ? name + tab.slice(phase.length) : tab,
    // A line that opens on its place's stop word says the place's name there instead.
    line: line[0] === phase ? [name, ...line.slice(1)] : line,
  };
}

const capitalised = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
