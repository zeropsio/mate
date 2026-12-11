/**
 * The addresses page fed from the account, drawn in Settings' column under its place or Mate
 * (`?sub=addresses`): it shows that place as `placePage` (the place door) reads it,
 * holding what the projection needs that nothing else holds — the project's own routings listing
 * where the organization's are refused to the viewer, and billing's add-ons for the own IPv4's
 * price — only while it stands.
 *
 * Each write is one of the account's operations, which the store holds: ours under way, why the
 * last of each stopped and which may have landed are the place door's answer (`placeWrites`), so a
 * page left and opened again still shows them (`usePlaceWrites`).
 */
import type { Projection } from "@t3tools/client-runtime/data";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { usePlaceWrites } from "~/zerops/usePlaceAddresses";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useAccountDataOptional, useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";

import type { AddressesPlaceKind } from "./addresses.logic";
import { AddressesPage, type OwnIpv4Offer } from "./AddressesPage";

interface PlaceKey {
  readonly orgId: string;
  readonly projectId: string;
}

interface PlaceFacts {
  readonly ipv4: OwnIpv4Offer;
}

/** The place's own IPv4's offer, from billing's add-ons. */
const placeFacts: Projection<PlaceKey, PlaceFacts> = {
  name: "addressesPlaceFacts",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    const addons = read.fact("projectAddons", orgId);
    let ipv4: OwnIpv4Offer;
    switch (addons.kind) {
      case "known": {
        const offer = addons.value.ipv4.find((each) => each.projectId === projectId);
        ipv4 =
          offer?.unitPrice === undefined
            ? { state: "unavailable", enabled: offer?.enabled === true }
            : {
                state: "known",
                price: offer.unitPrice,
                enabled: offer.enabled,
                ...(offer.validTill === undefined ? {} : { validTill: offer.validTill }),
              };
        break;
      }
      case "unknown":
        ipv4 = { state: "reading" };
        break;
      case "withheld":
      case "deleted":
        ipv4 = { state: "unavailable" };
        break;
    }
    return { ipv4 };
  },
  equals: sameValue,
};

const NO_FACTS = Atom.make<PlaceFacts>({ ipv4: { state: "reading" } });

/** How often "Checked 3 minutes ago" moves on. */
const CLOCK_MS = 30_000;

/** A fresh clock for each place and domain shown, moving while the page stands. */
function useMinuteClock(shownKey: string): number {
  const [clock, setClock] = useState(() => ({ shownKey, nowMs: Date.now() }));
  if (clock.shownKey !== shownKey) setClock({ shownKey, nowMs: Date.now() });
  useEffect(() => {
    const timer = setInterval(() => setClock({ shownKey, nowMs: Date.now() }), CLOCK_MS);
    return () => clearInterval(timer);
  }, [shownKey]);
  return clock.nowMs;
}

/**
 * One place's addresses as a page in the column: Production, a Stage or a Mate's workspace, opened
 * on a domain or in the field that adds one. What the projection needs that nothing else holds is
 * read while the page stands.
 */
export function PlaceAddressesPage({
  orgId,
  projectId,
  place,
  intent,
  domain,
}: {
  readonly orgId: string;
  readonly projectId: string;
  /** The place as its opener names it: Production, a Stage, or a Mate's workspace. */
  readonly place: { readonly name: string; readonly kind: AddressesPlaceKind };
  readonly intent?: "add-domain" | undefined;
  readonly domain?: string | undefined;
}) {
  const key = useMemo(() => ({ orgId, projectId }), [orgId, projectId]);
  const shownKey = `${orgId}/${projectId}/${intent ?? ""}/${domain ?? ""}`;
  const { operate, administer } = useProjectCapabilities(projectId);
  const again = useAccountDataOptional()?.retry;
  useDetailDemand("projectAddons", undefined, administer ? orgId : null);
  const facts = useProjection(placeFacts, key, NO_FACTS);
  const nowMs = useMinuteClock(shownKey);
  const { place: shown, busy, trouble, unsure, write, forget } = usePlaceWrites(key);
  return (
    <AddressesPage
      again={again}
      busy={busy}
      canBuyIpv4={administer}
      canWrite={operate}
      domain={domain}
      forget={forget}
      ipv4={facts.ipv4}
      key={shownKey}
      nowMs={nowMs}
      onWrite={write}
      place={shown}
      placeKind={place.kind}
      placeName={place.name}
      projectId={projectId}
      startAdding={intent === "add-domain"}
      trouble={trouble}
      unsure={unsure}
      zeropsUrl={zeropsProjectUrl(projectId)}
    />
  );
}
