import type { HqEnvironmentId } from "@t3tools/contracts";
import type { HqOperationFailure } from "@t3tools/shared/hqOperationFailure";

import { offered } from "../addressAnswers.ts";
import type { AppAddress } from "../appAddresses.ts";
import { OUTSIDE_MATE } from "../groupFlow.ts";
import { operationFailureWords } from "../hq/operationFailure.ts";
import { WORK_PLACE_WORDS } from "../phaseWords.ts";
import { isPlatformSubdomain } from "../publicRoutes.ts";
import type { ReleaseOutcome } from "../reviewVerdict.ts";
import { stageLine, type StageReader, type StageStanding } from "./stageLine.ts";

interface ProductionChipEvidence {
  readonly state:
    | "ok"
    | "waiting"
    | "releasing"
    | "failed"
    | "down"
    | "stopped"
    | "creating"
    | "empty"
    | "unverified";
  readonly version?: string;
  readonly next?: string;
  readonly rollsBackTo?: string;
  readonly readLine?: string;
  readonly git?: { readonly line: string };
}

export interface ProductionStandingInput {
  readonly outcome?: ReleaseOutcome | undefined;
  /** The tag of the release described by the outcome. */
  readonly tag?: string | undefined;
  readonly inFlight?: string | null | undefined;
  readonly requestedBy?: { readonly mine: boolean; readonly name?: string | undefined } | undefined;
  readonly chip?: ProductionChipEvidence | undefined;
  readonly lacksOwnDomain?: boolean | undefined;
  readonly outside?: boolean | undefined;
  readonly offer?: string | undefined;
  readonly progress?: string | undefined;
  readonly since?: string | undefined;
  readonly failure?: HqOperationFailure | undefined;
}

interface ProductionStanding {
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
    | "unknown";
  readonly text: string;
  readonly tone?: "busy" | "failed";
  readonly tag?: string | undefined;
  readonly offer?: string | undefined;
  readonly byline?: string | undefined;
  readonly at?: string | undefined;
  readonly reason?: string | undefined;
  readonly details?: string | undefined;
  readonly domainLine?: string;
}

/** The current release takes precedence over the version Production was serving before it. */
export function productionStanding(input: ProductionStandingInput): ProductionStanding {
  const { outcome, chip, inFlight, requestedBy, failure } = input;
  if (input.outside) return { kind: "outside", text: OUTSIDE_MATE };
  if (outcome?.kind === "releasing" || inFlight != null || chip?.state === "releasing") {
    const tag = inFlight ?? input.tag ?? chip?.next;
    const text =
      chip?.rollsBackTo === undefined
        ? `${tag ?? "The release"} goes live`
        : `Rolling back to ${chip.rollsBackTo}`;
    const progress = input.progress ?? (outcome?.kind === "releasing" ? outcome.clock : undefined);
    const byline =
      requestedBy === undefined
        ? undefined
        : requestedBy.mine
          ? "You started it"
          : `Started by ${requestedBy.name ?? "someone else"}`;
    return {
      kind: "releasing",
      tone: "busy",
      tag,
      byline,
      text: progress === undefined ? text : `${text} · ${progress}`,
    };
  }
  if (
    outcome?.kind === "failed" ||
    outcome?.kind === "stalled" ||
    chip?.state === "failed" ||
    failure !== undefined
  ) {
    const tag = input.tag ?? chip?.next;
    const stalled = outcome?.kind === "stalled";
    return {
      kind: stalled ? "stalled" : "failed",
      tone: "failed",
      tag,
      text: `${tag ?? "The release"} ${stalled ? "hasn’t gone live" : "didn’t go live"}`,
      reason:
        failure !== undefined
          ? operationFailureWords(failure)
          : stalled
            ? "HQ couldn’t confirm that Production took the release"
            : "Production couldn’t deploy the release",
      details:
        outcome?.kind === "failed"
          ? (outcome.error ?? outcome.detail)
          : outcome?.kind === "stalled"
            ? outcome.error
            : undefined,
    };
  }
  if (chip?.state === "down") return { kind: "down", text: "Down" };
  if (chip?.state === "stopped") return { kind: "stopped", text: "Stopped" };
  if (chip?.state === "creating")
    return { kind: "creating", text: "Setting up Production", tone: "busy" };
  if (chip?.git !== undefined) return { kind: "unknown", text: chip.git.line };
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
      text: input.since === undefined ? `runs ${tag}` : `runs ${tag} · since ${input.since}`,
      at: outcome?.kind === "released" ? outcome.at : undefined,
      ...(input.lacksOwnDomain
        ? { domainLine: "On a Zerops address · Put it on your domain" }
        : {}),
    };
  }
  if (input.offer !== undefined)
    return { kind: "offered", offer: input.offer, text: `${input.offer} goes live next` };
  return { kind: "none", text: WORK_PLACE_WORDS.first };
}

type PlaceAddress = Pick<AppAddress, "url" | "part" | "answers">;

/** Open the project's own domain when offered, otherwise its first address. */
export function putLiveAddress(addresses: ReadonlyArray<{ readonly url: string }>) {
  return addressLink(addresses.find(({ url }) => !isPlatformSubdomain(url)) ?? addresses[0]);
}

function addressLink(first: { readonly url: string } | undefined) {
  if (first === undefined) return undefined;
  return { url: first.url, host: first.url.replace(/^[a-z]+:\/\//iu, "").replace(/\/+$/u, "") };
}

type Place = { readonly addresses: ReadonlyArray<PlaceAddress> } & (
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

function stageTitle(name: string | undefined) {
  const own = name?.trim() ?? "";
  if (own === "" || /^[a-z0-9]+(?:-[a-z0-9]+)*-stage$/u.test(own)) return "Stage";
  return own.charAt(0).toLocaleUpperCase() + own.slice(1);
}

/** Settings and the Board show the same place. Release readers get commit-scoped Stage facts. */
export function placeLine(
  place: Place,
  reader: StageReader | { readonly kind: "settings"; readonly canAdd: boolean },
) {
  const addresses = place.addresses.filter(({ answers }) =>
    offered({ place: place.kind, answers }),
  );
  if (place.kind === "production") {
    const web = addresses.filter(({ part }) => part === "web");
    return {
      ...productionStanding(place.standing),
      tier: place.kind,
      title: "Production",
      place: place.place,
      address: putLiveAddress(web.length > 0 ? web : addresses),
    };
  }
  const address = addressLink(
    addresses.find(({ url }) => isPlatformSubdomain(url)) ?? addresses[0],
  );
  const line = stageLine(
    place.standing,
    reader.kind === "settings" ? { ...reader, kind: "board" } : reader,
  );
  return line === undefined
    ? undefined
    : { ...line, tier: place.kind, title: stageTitle(place.name), address };
}
