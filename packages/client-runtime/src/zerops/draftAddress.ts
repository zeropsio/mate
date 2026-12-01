import { changeOfZcpAnswer, type ChangeLink, type HqChange } from "@t3tools/shared/hqChanges";

import { addressAt, offered, type AppAddress } from "./appAddresses.ts";
import { readStringArray, readZeropsCardSource } from "./cards/decode.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import type { ZeropsCall } from "./model/types.ts";

type HandedDraft = { readonly change: ChangeLink; readonly at: number };
type AddressChange = Pick<HqChange, keyof ChangeLink | "acceptedVersion" | "versions">;

export type DraftAddress =
  | { readonly kind: "live"; readonly address: AppAddress; readonly href: string }
  | { readonly kind: "accepted"; readonly change: ChangeLink; readonly version: number }
  | { readonly kind: "unavailable"; readonly address?: AppAddress };

const hostOf = (url: string) => (isBrowsableUrl(url) ? new URL(url).hostname : undefined);

function sameChange(left: ChangeLink, right: ChangeLink): boolean {
  return left.appId === right.appId && left.repo === right.repo && left.number === right.number;
}

/** zcp's handover records the exact addresses it saw serving a ready Draft. */
export function handedDraftAddresses(
  calls: ReadonlyArray<
    Pick<ZeropsCall, "toolName" | "input" | "status" | "resultText" | "startedAt" | "settledAt">
  >,
): ReadonlyMap<string, ReadonlyArray<HandedDraft>> {
  const addresses = new Map<string, HandedDraft[]>();
  for (const call of calls) {
    if (
      call.toolName !== "zerops_workflow" ||
      call.input.action !== "describe-change" ||
      call.status !== "completed"
    )
      continue;
    const answer = readZeropsCardSource(call)?.document;
    const change = answer === undefined ? null : changeOfZcpAnswer(answer);
    if (change === null) continue;
    const at = Date.parse(call.settledAt ?? call.startedAt);
    if (!Number.isFinite(at)) continue;
    for (const url of readStringArray(answer?.draftUrls)) {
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
      address.kind === "workspace" ||
      (address.kind === "draft" &&
        currentChange !== undefined &&
        handed.every(({ change }) =>
          sameChange(change, { appId: input.groupId, ...currentChange }),
        )))
  ) {
    return offered(address)
      ? { kind: "live", address, href: input.url }
      : { kind: "unavailable", address };
  }
  if (first === undefined) return undefined;
  const change = input.changes?.find((change) => sameChange(change, first.change));
  if (change === undefined) return { kind: "unavailable" };
  const version = versionAfter(change, first.at);
  if (
    version === undefined ||
    !handed.every(
      (draft) =>
        sameChange(draft.change, first.change) && versionAfter(change, draft.at) === version,
    )
  )
    return { kind: "unavailable" };
  return { kind: "accepted", change: first.change, version };
}
