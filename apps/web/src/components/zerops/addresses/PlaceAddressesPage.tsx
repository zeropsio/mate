/**
 * The addresses page fed from the account, drawn in Settings' column under its place or Mate
 * (`?sub=addresses`): it shows that place as `placePage` (the place door) reads it,
 * holding what the projection needs that nothing else holds — the project's own routings listing
 * where the organization's are refused to the viewer, and billing's add-ons for the own IPv4's
 * price — only while it stands.
 *
 * Each write is one of the account's operations (`runAddressWrite`). Ours in flight, and why the
 * last of each failed, are kept per place for as long as the session runs, so a page left and
 * opened again still shows them, and drawn on the place at once
 * (`withOwnWrites`): the organization's search finds a write seconds after Zerops took it.
 */
import {
  NOT_READ_ADDRESSES,
  PROJECT_ROUTINGS_LISTING,
  type PlaceAddresses,
  type Projection,
} from "@t3tools/client-runtime/data";
import { placePage } from "@t3tools/client-runtime/data/projections/place";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useState } from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { captureAccountLifetime } from "~/zerops/accountLifetime";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useAccountDataOptional, useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";

import { withOwnWrites, type AddressesPlaceKind, type AddressWrite } from "./addresses.logic";
import { AddressesPage, type OwnIpv4Offer } from "./AddressesPage";
import {
  forgetTrouble,
  NO_PLACE_FLIGHTS,
  placeKeyOf,
  runAddressWrite,
  useAddressFlights,
  type PlaceKey,
} from "./addressFlights";

interface PlaceFacts {
  /** The Zerops project's own name; `undefined` while its row is not read. */
  readonly name: string | undefined;
  readonly ipv4: OwnIpv4Offer;
}

/** The place's name and its own IPv4's offer, from its row and billing's add-ons. */
const placeFacts: Projection<PlaceKey, PlaceFacts> = {
  name: "addressesPlaceFacts",
  keyOf: placeKeyOf,
  derive: (read, { orgId, projectId }) => {
    const project = read.fact("project", projectId);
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
    switch (project.kind) {
      case "known":
        return { name: project.value.name, ipv4 };
      case "unknown":
      case "withheld":
      case "deleted":
        return { name: undefined, ipv4 };
    }
  },
  equals: sameValue,
};

const NOT_READ = Atom.make<PlaceAddresses>(NOT_READ_ADDRESSES);
const NO_FACTS = Atom.make<PlaceFacts>({ name: undefined, ipv4: { state: "reading" } });

/** One place's writes, as the page shows them and asks for them. */
function useAddressWriter(place: PlaceKey | null) {
  const operations = useAccountOperations();
  const held = useAddressFlights((state) =>
    place === null ? NO_PLACE_FLIGHTS : (state.byPlace[placeKeyOf(place)] ?? NO_PLACE_FLIGHTS),
  );
  const write = useCallback(
    async (write: AddressWrite, how?: { readonly quiet: boolean }): Promise<boolean> => {
      if (place === null) return false;
      // A sign-out mid-flight must not write state back onto the next account.
      const { taken } = await runAddressWrite(
        operations,
        place,
        write,
        captureAccountLifetime(),
        how?.quiet === true,
      );
      return taken;
    },
    [operations, place],
  );
  const forget = useCallback(
    (control: string) => {
      if (place !== null) forgetTrouble(place, control);
    },
    [place],
  );
  return useMemo(
    () => ({
      own: Object.values(held.flights),
      busy: new Map(Object.entries(held.flights).map(([key, write]) => [key, write.kind])),
      trouble: new Map(Object.entries(held.trouble)),
      unsure: new Set(Object.keys(held.unsure)),
      write,
      forget,
    }),
    [forget, held, write],
  );
}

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
  groupId,
  place: shownPlace,
  intent,
  domain,
}: {
  readonly orgId: string;
  readonly projectId: string;
  /** The application that supplies the place's name when the opener has only its id. */
  readonly groupId?: string | undefined;
  readonly place?: { readonly name: string; readonly kind: AddressesPlaceKind } | undefined;
  readonly intent?: "add-domain" | undefined;
  readonly domain?: string | undefined;
}) {
  const key = useMemo(() => ({ orgId, projectId }), [orgId, projectId]);
  const shownKey = `${orgId}/${projectId}/${intent ?? ""}/${domain ?? ""}`;
  const { operate, administer } = useProjectCapabilities(projectId);
  const again = useAccountDataOptional()?.retry;
  const read = useProjection(placePage, key, NOT_READ);
  useDetailDemand("publicRouting", PROJECT_ROUTINGS_LISTING, read.readsProject ? projectId : null);
  useDetailDemand("projectAddons", undefined, administer ? orgId : null);
  const facts = useProjection(placeFacts, key, NO_FACTS);
  const application = useApplicationPlaces(groupId ?? "");
  const nowMs = useMinuteClock(shownKey);
  const { own, busy, trouble, unsure, write, forget } = useAddressWriter(key);
  const place = useMemo(() => withOwnWrites(read, own), [own, read]);
  const environment = application.places.find((each) => each.projectId === projectId);
  const mate = application.groupFlow?.mates.find((each) => each.projectId === projectId);
  const placeKind = shownPlace?.kind ?? environment?.kind ?? (mate ? "mate" : undefined);
  const placeName =
    shownPlace?.name ??
    (environment === undefined
      ? undefined
      : environmentTitle(environment.kind, environment.name)) ??
    mate?.name ??
    facts.name ??
    "This project";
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
      place={place}
      placeKind={placeKind}
      placeName={placeName}
      projectId={projectId}
      startAdding={intent === "add-domain"}
      trouble={trouble}
      unsure={unsure}
      zeropsUrl={zeropsProjectUrl(projectId)}
    />
  );
}
