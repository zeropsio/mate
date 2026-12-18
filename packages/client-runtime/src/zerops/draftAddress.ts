import { changeOfZcpAnswer, type ChangeLink, type HqChange } from "@t3tools/shared/hqChanges";

import { addressAt, openFrontDoor } from "./addressFirst.ts";
import type { AppAddress } from "./placeAddresses.ts";
import { readRecord, readString, readZeropsCardSource } from "./cards/decode.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import { COPY_WORDS, PHASE_WORDS } from "./phaseWords.ts";
import type { ZeropsCall } from "./model/types.ts";

/** A Draft copy a handover named: its change, and a pooled copy's lease acquisition. */
type HandedCopy = { readonly change: ChangeLink; readonly acquiredAt?: string };

export type DraftAddress =
  | { readonly kind: "live"; readonly address: AppAddress; readonly href: string }
  | {
      readonly kind: "unavailable";
      readonly address?: AppAddress;
      /** The change a handover named for it, where its copy no longer serves there. */
      readonly change?: ChangeLink;
    };

const hostOf = (url: string) => (isBrowsableUrl(url) ? new URL(url).hostname : undefined);

function sameChange(left: ChangeLink, right: ChangeLink): boolean {
  return left.appId === right.appId && left.number === right.number;
}

/**
 * The ready Draft's copies in a handover (zcp spec-mate, describe-change `draftCopies`): its own
 * answer, or the description an open-change with `description=` nests under `description`.
 */
function handedCopies(action: unknown, answer: Readonly<Record<string, unknown>>) {
  const described =
    action === "describe-change"
      ? answer
      : action === "open-change"
        ? readRecord(answer.description)
        : undefined;
  const copies = described?.draftCopies;
  if (!Array.isArray(copies)) return [];
  return copies.flatMap((entry: unknown) => {
    const copy = readRecord(entry);
    const url = readString(copy?.url);
    if (url === undefined) return [];
    const acquiredAt = readString(copy?.acquiredAt);
    return [{ url, ...(acquiredAt === undefined ? {} : { acquiredAt }) }];
  });
}

/** zcp's handover names the copies it saw serving a ready Draft, each by its address. */
export function handedDraftAddresses(
  calls: ReadonlyArray<Pick<ZeropsCall, "toolName" | "input" | "status" | "resultText">>,
): ReadonlyMap<string, ReadonlyArray<HandedCopy>> {
  const addresses = new Map<string, HandedCopy[]>();
  for (const call of calls) {
    if (call.toolName !== "zerops_workflow" || call.status !== "completed") continue;
    const answer = readZeropsCardSource(call)?.document;
    if (answer === undefined) continue;
    const copies = handedCopies(call.input.action, answer);
    const change = copies.length === 0 ? null : changeOfZcpAnswer(answer);
    if (change === null) continue;
    for (const { url, acquiredAt } of copies) {
      const host = hostOf(url);
      if (host === undefined) continue;
      const entries = addresses.get(host) ?? [];
      entries.push({ change, ...(acquiredAt === undefined ? {} : { acquiredAt }) });
      addresses.set(host, entries);
    }
  }
  return addresses;
}

const sameInstant = (left: string, right: string) =>
  left === right || Date.parse(left) === Date.parse(right);

/**
 * Whether the address serves the handed copy: the same change, and for a pooled copy the same
 * lease acquisition — a pool hands the host out again, to another change or to this one anew.
 */
function servesCopy(address: AppAddress, groupId: string, handed: HandedCopy): boolean {
  const served = address.change;
  if (address.kind !== "draft" || served === undefined) return false;
  if (!sameChange(handed.change, { appId: groupId, number: served.number })) return false;
  if (handed.acquiredAt === undefined) return true;
  return served.acquiredAt !== undefined && sameInstant(served.acquiredAt, handed.acquiredAt);
}

/** Undefined leaves an unrelated link alone. An exact owned address or handover answers here. */
export function draftAddress(input: {
  readonly url: string;
  readonly groupId: string;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly handovers: ReadonlyMap<string, ReadonlyArray<HandedCopy>>;
}): DraftAddress | undefined {
  const host = hostOf(input.url);
  if (host === undefined) return undefined;
  const address = addressAt(input.addresses, host);
  const handed = (input.handovers.get(host) ?? []).filter(
    ({ change }) => change.appId === input.groupId,
  );
  if (
    address !== undefined &&
    (handed.length === 0 || handed.every((copy) => servesCopy(address, input.groupId, copy)))
  ) {
    return address.open
      ? { kind: "live", address, href: input.url }
      : { kind: "unavailable", address };
  }
  const first = handed[0];
  if (first === undefined) return undefined;
  // The copy no longer serves there: the link names its change where every handover agrees.
  return handed.every(({ change }) => sameChange(change, first.change))
    ? { kind: "unavailable", change: first.change }
    : { kind: "unavailable" };
}

/** A Draft's version as its address names it: its title and number. */
export interface DraftAddressVersion {
  readonly title?: string | undefined;
  readonly number?: number;
  /** The accepted version its Draft is newer than, while its Preview runs that version. */
  readonly newerThan?: number;
}

/**
 * What a review opens: the Draft copy that serves the work it shows; an accepted version's Preview
 * only while that Preview serves exactly this version of this change (a Preview is its Mate's and
 * holds whatever its latest Accept put there); and once the work is live the address people open
 * at Production (`openFrontDoor`), once it answers. A Draft or Preview its Mate wakes is opened
 * asleep too, where opening wakes it.
 */
export function reviewAddresses(
  addresses: ReadonlyArray<AppAddress>,
  change: Pick<HqChange, "mateProjectId" | "number">,
  look: { readonly draft: boolean; readonly version?: { readonly number: number } | undefined },
) {
  const matching = addresses.filter(
    (address) =>
      address.listed &&
      address.mate?.projectId === change.mateProjectId &&
      address.change?.number === change.number,
  );
  return {
    draft: look.draft ? matching.find(({ kind }) => kind === "draft") : undefined,
    preview: look.draft
      ? undefined
      : matching.find(
          ({ kind, change: served }) =>
            kind === "preview" &&
            served?.preview?.kind === "version" &&
            served.preview.number === look.version?.number,
        ),
    live: openFrontDoor(addresses.filter(({ place }) => place === "production")),
  };
}

export function draftVersionParts({
  title,
  number,
  newerThan,
}: DraftAddressVersion): ReadonlyArray<string | undefined> {
  return [
    title,
    number === undefined ? undefined : `#${number}`,
    newerThan === undefined ? undefined : COPY_WORDS.newerThan(newerThan),
    "temporary",
  ];
}

const hasWord = (word: string | undefined): word is string => word !== undefined && word !== "";

/** A Draft version's address line: Draft, its title, #N and that it is temporary. */
export function draftAddressLine(version: DraftAddressVersion): ReadonlyArray<string> {
  return [PHASE_WORDS.draft, ...draftVersionParts(version)].filter(hasWord);
}
