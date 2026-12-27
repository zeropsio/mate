import { changeOfZcpAnswer, type ChangeLink } from "@t3tools/shared/hqChanges";

import { addressAtUrl, addressRoute, servesCopy } from "./addressFirst.ts";
import type { AppAddress } from "./placeAddresses.ts";
import { readRecord, readString, readZeropsCardSource } from "./cards/decode.ts";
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
      const host = addressRoute(url)?.host;
      if (host === undefined) continue;
      const entries = addresses.get(host) ?? [];
      entries.push({ change, ...(acquiredAt === undefined ? {} : { acquiredAt }) });
      addresses.set(host, entries);
    }
  }
  return addresses;
}

/** Whether a link's words were written once `change` was merged or closed: its host is its no more. */
const writtenAfter = (
  writtenAt: string | null | undefined,
  overAt: string | null | undefined,
): boolean => writtenAt != null && overAt != null && Date.parse(writtenAt) > Date.parse(overAt);

/**
 * Undefined leaves an unrelated link alone. An exact owned address or handover answers here. A
 * handover speaks for the links written until its change was over: a Mate goes on using the copy,
 * and what it links there later is not that change's Draft.
 */
export function draftAddress(input: {
  readonly url: string;
  readonly groupId: string;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly handovers: ReadonlyMap<string, ReadonlyArray<HandedCopy>>;
  /** When the link's words were written, where its surface knows. */
  readonly writtenAt?: string | null | undefined;
  /** When a change was merged or closed; nothing while it is open or not read. */
  readonly overAt?: ((change: ChangeLink) => string | null | undefined) | undefined;
}): DraftAddress | undefined {
  const address = addressAtUrl(input.addresses, input.url);
  const host = address?.host ?? addressRoute(input.url)?.host;
  if (host === undefined) return undefined;
  const handed = (input.handovers.get(host) ?? []).filter(
    ({ change }) =>
      change.appId === input.groupId && !writtenAfter(input.writtenAt, input.overAt?.(change)),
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
