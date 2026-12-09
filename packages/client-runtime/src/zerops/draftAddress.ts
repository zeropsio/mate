import { changeOfZcpAnswer, type ChangeLink, type HqChange } from "@t3tools/shared/hqChanges";

import { addressAt } from "./addressFirst.ts";
import type { AppAddress } from "./placeAddresses.ts";
import { readRecord, readStringArray, readZeropsCardSource } from "./cards/decode.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import { PHASE_WORDS } from "./phaseWords.ts";
import type { ZeropsCall } from "./model/types.ts";

type HandedDraft = { readonly change: ChangeLink; readonly at: number };
type AddressChange = Pick<HqChange, keyof ChangeLink | "acceptedVersion" | "versions">;

export type DraftAddress =
  | { readonly kind: "live"; readonly address: AppAddress; readonly href: string }
  | { readonly kind: "accepted"; readonly change: ChangeLink; readonly version: number }
  | {
      readonly kind: "unavailable";
      readonly address?: AppAddress;
      /** The change a handover named for it, where no listed address answers. */
      readonly change?: ChangeLink;
    };

const hostOf = (url: string) => (isBrowsableUrl(url) ? new URL(url).hostname : undefined);

function sameChange(left: ChangeLink, right: ChangeLink): boolean {
  return left.appId === right.appId && left.repo === right.repo && left.number === right.number;
}

/**
 * The ready Draft's addresses in a handover: describe-change's own answer, or the description an
 * open-change with `description=` nests under `description` (zcp spec-mate, describe-change).
 */
function handedDraftUrls(action: unknown, answer: Readonly<Record<string, unknown>>) {
  switch (action) {
    case "describe-change":
      return readStringArray(answer.draftUrls);
    case "open-change":
      return readStringArray(readRecord(answer.description)?.draftUrls);
    default:
      return [];
  }
}

/** zcp's handover records the exact addresses it saw serving a ready Draft. */
export function handedDraftAddresses(
  calls: ReadonlyArray<
    Pick<ZeropsCall, "toolName" | "input" | "status" | "resultText" | "startedAt" | "settledAt">
  >,
): ReadonlyMap<string, ReadonlyArray<HandedDraft>> {
  const addresses = new Map<string, HandedDraft[]>();
  for (const call of calls) {
    if (call.toolName !== "zerops_workflow" || call.status !== "completed") continue;
    const answer = readZeropsCardSource(call)?.document;
    if (answer === undefined) continue;
    const urls = handedDraftUrls(call.input.action, answer);
    const change = urls.length === 0 ? null : changeOfZcpAnswer(answer);
    if (change === null) continue;
    const at = Date.parse(call.settledAt ?? call.startedAt);
    if (!Number.isFinite(at)) continue;
    for (const url of urls) {
      const host = hostOf(url);
      if (host === undefined) continue;
      const entries = addresses.get(host) ?? [];
      entries.push({ change, at });
      addresses.set(host, entries);
    }
  }
  return addresses;
}

/** The first acceptance after this handover, where HQ's loaded history can prove which one. */
function versionAfter(change: AddressChange, at: number): number | undefined {
  const versions = [
    ...(change.versions ?? []),
    ...(change.acceptedVersion === undefined ? [] : [change.acceptedVersion]),
  ];
  const next = versions
    .sort((left, right) => left.number - right.number)
    .find((version) => Date.parse(version.acceptedAt) >= at);
  if (next === undefined) return undefined;
  // A page of version history can start after this handover's acceptance.
  if (next.number > 1 && !versions.some((version) => version.number === next.number - 1))
    return undefined;
  return next.number;
}

/** Undefined leaves an unrelated link alone. An exact owned address or handover answers here. */
export function draftAddress(input: {
  readonly url: string;
  readonly groupId: string;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly handovers: ReadonlyMap<string, ReadonlyArray<HandedDraft>>;
  readonly changes: ReadonlyArray<AddressChange> | undefined;
}): DraftAddress | undefined {
  const host = hostOf(input.url);
  if (host === undefined) return undefined;
  const address = addressAt(input.addresses, host);
  const handed = (input.handovers.get(host) ?? []).filter(
    ({ change }) => change.appId === input.groupId,
  );
  const first = handed[0];
  const currentChange = address?.change;
  if (
    address !== undefined &&
    (first === undefined ||
      (address.kind === "draft" &&
        currentChange !== undefined &&
        handed.every(({ change }) =>
          sameChange(change, { appId: input.groupId, ...currentChange }),
        )))
  ) {
    return address.open
      ? { kind: "live", address, href: input.url }
      : { kind: "unavailable", address };
  }
  if (first === undefined) return undefined;
  const change = input.changes?.find((change) => sameChange(change, first.change));
  if (change === undefined) return { kind: "unavailable", change: first.change };
  const version = versionAfter(change, first.at);
  if (
    version === undefined ||
    !handed.every(
      (draft) =>
        sameChange(draft.change, first.change) && versionAfter(change, draft.at) === version,
    )
  )
    return { kind: "unavailable", change: first.change };
  return { kind: "accepted", change: first.change, version };
}

/** A Draft's version as its address names it: its title and number. */
export interface DraftAddressVersion {
  readonly title?: string | undefined;
  readonly number?: number;
}

/**
 * What a review opens: the Draft copy that serves the work it shows; an accepted version's Preview
 * only while that Preview serves exactly this version of this change (a Preview is its Mate's and
 * holds whatever its latest Accept put there); and once the work is live the Production's first
 * open address.
 */
export function reviewAddresses(
  addresses: ReadonlyArray<AppAddress>,
  change: Pick<HqChange, "mateProjectId" | "repo" | "number">,
  look: { readonly draft: boolean; readonly version?: { readonly number: number } | undefined },
) {
  const matching = addresses.filter(
    (address) =>
      address.open &&
      address.mate?.projectId === change.mateProjectId &&
      address.change?.repo === change.repo &&
      address.change.number === change.number,
  );
  const sites = {
    draft: look.draft ? matching.find(({ kind }) => kind === "draft") : undefined,
    preview: look.draft
      ? undefined
      : matching.find(
          ({ kind, change: served }) =>
            kind === "preview" &&
            served?.preview?.kind === "version" &&
            served.preview.number === look.version?.number,
        ),
    live: addresses.find(({ open, place }) => open && place === "production"),
  };
  return { ...sites, open: changeOpen(sites) };
}

export function draftVersionParts({
  title,
  number,
}: DraftAddressVersion): ReadonlyArray<string | undefined> {
  return [title, number === undefined ? undefined : `#${number}`, "temporary"];
}

const hasWord = (word: string | undefined): word is string => word !== undefined && word !== "";

/** A Draft version's address line: Draft, its title, #N and that it is temporary. */
export function draftAddressLine(version: DraftAddressVersion): ReadonlyArray<string> {
  return [PHASE_WORDS.draft, ...draftVersionParts(version)].filter(hasWord);
}

/** Which copy of a change its card's one Open goes to, and its address there. */
export interface ChangeOpen {
  /** `dev`: its Draft as its Mate left it; `preview`: the version the reader accepted, built. */
  readonly slot: "dev" | "preview";
  readonly address: AppAddress;
}

/**
 * A change's one Open, as `reviewAddresses` answers it: its Draft's dev version while it waits for an Accept
 * (also once a push voided one), the accepted version's Preview after; none where neither serves.
 * Built on today's addresses until HQ answers a change's Open itself.
 */
export function changeOpen(sites: {
  readonly draft: AppAddress | undefined;
  readonly preview: AppAddress | undefined;
}): ChangeOpen | undefined {
  if (sites.draft !== undefined) return { slot: "dev", address: sites.draft };
  if (sites.preview !== undefined) return { slot: "preview", address: sites.preview };
  return undefined;
}
