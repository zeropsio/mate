import { changeOfZcpAnswer, type ChangeLink, type HqChange } from "@t3tools/shared/hqChanges";

import { addressAt, openFrontDoor, servesCopy } from "./addressFirst.ts";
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

const readList = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

/**
 * The ready Draft's addresses in a handover (zcp spec-mate, describe-change `draftUrls`), each with
 * its pooled copy's lease acquisition where `draftCopies` names one: its own answer, or the
 * description an open-change with `description=` nests under `description`. Every zcp writes
 * `draftUrls`, so a handover from before `draftCopies` still names its change.
 */
function handedCopies(action: unknown, answer: Readonly<Record<string, unknown>>) {
  const described =
    action === "describe-change"
      ? answer
      : action === "open-change"
        ? readRecord(answer.description)
        : undefined;
  if (described === undefined) return [];
  const acquired = new Map<string, string>();
  for (const entry of readList(described.draftCopies)) {
    const copy = readRecord(entry);
    const url = readString(copy?.url);
    const acquiredAt = readString(copy?.acquiredAt);
    if (url !== undefined && acquiredAt !== undefined) acquired.set(url, acquiredAt);
  }
  return readList(described.draftUrls).flatMap((entry) => {
    const url = readString(entry);
    if (url === undefined) return [];
    const acquiredAt = acquired.get(url);
    return [acquiredAt === undefined ? { url } : { url, acquiredAt }];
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
  // Every handover of the host names one change, and the address serves the latest one's copy: a
  // pooled host's earlier acquisitions by that change are its past, never a reason to refuse now.
  const latest = handed.at(-1);
  const oneChange = handed.every(
    ({ change }) => latest !== undefined && sameChange(change, latest.change),
  );
  if (
    address !== undefined &&
    (latest === undefined ||
      (oneChange &&
        servesCopy(
          address,
          latest.acquiredAt === undefined
            ? { number: latest.change.number }
            : { number: latest.change.number, acquiredAt: latest.acquiredAt },
        )))
  ) {
    return address.open
      ? { kind: "live", address, href: input.url }
      : { kind: "unavailable", address };
  }
  if (latest === undefined) return undefined;
  // The copy no longer serves there: the link names its change where every handover agrees.
  return oneChange ? { kind: "unavailable", change: latest.change } : { kind: "unavailable" };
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
