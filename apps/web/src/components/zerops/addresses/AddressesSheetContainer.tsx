/**
 * The addresses sheet fed from the account, mounted once above every view (`AddressesSheetHost`):
 * whichever door opened it (`useAddressesSheet`), it shows that place as the `addresses`
 * projection reads it, holding what the projection needs that nothing else holds — the project's
 * own routings listing where the organization's are refused to the viewer, and billing's add-ons
 * for the own IPv4's price — only while it is open.
 *
 * Each write is one of the account's operations (`runAddressWrite`). Ours in flight, and why the
 * last of each failed, are kept per place for as long as the session runs, so a sheet closed,
 * opened again still shows them, and drawn on the place at once
 * (`withOwnWrites`): the organization's search finds a write seconds after Zerops took it.
 */
import {
  addresses,
  PROJECT_ROUTINGS_LISTING,
  type PlaceAddresses,
  type Projection,
} from "@t3tools/client-runtime/data";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useState } from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { captureAccountLifetime } from "~/zerops/accountLifetime";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useAccountDataOptional, useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";

import { withOwnWrites, type AddressWrite } from "./addresses.logic";
import { AddressesSheet, type OwnIpv4Offer } from "./AddressesSheet";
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

const NOT_READ = Atom.make<PlaceAddresses>({
  state: "reading",
  domains: [],
  zerops: [],
  ips: { zoneHasSharedV4: false },
  portsState: "reading",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
});
const NO_FACTS = Atom.make<PlaceFacts>({ name: undefined, ipv4: { state: "reading" } });

/** One place's writes, as the sheet shows them and asks for them. */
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

/** A fresh clock for each popup, moving while open and still while it leaves. */
function useMinuteClock(running: boolean, popupKey: string | null): number {
  const [clock, setClock] = useState(() => ({ popupKey, nowMs: Date.now() }));
  if (clock.popupKey !== popupKey) setClock({ popupKey, nowMs: Date.now() });
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setClock({ popupKey, nowMs: Date.now() }), CLOCK_MS);
    return () => clearInterval(timer);
  }, [running, popupKey]);
  return clock.nowMs;
}

/**
 * The one addresses sheet, over whatever is on screen: the place the last door opened, until the
 * person closes it. The place stays drawn while the sheet leaves, holding nothing, and goes once
 * it has left.
 */
export function AddressesSheetHost() {
  const target = useAddressesSheet((state) => state.target);
  const close = useAddressesSheet((state) => state.close);
  const [shown, setShown] = useState(target);
  if (target !== null && target !== shown) setShown(target);
  const open = target !== null;
  const selection = useMemo(() => {
    if (shown === null) return null;
    const { orgId, projectId, intent, domain } = shown;
    return {
      key: { orgId, projectId },
      popupKey: `${orgId}/${projectId}/${intent ?? ""}/${domain ?? ""}`,
    };
  }, [shown]);
  const key = selection?.key ?? null;
  const { operate, administer } = useProjectCapabilities(key?.projectId);
  const again = useAccountDataOptional()?.retry;
  const read = useProjection(addresses, key, NOT_READ);
  useDetailDemand(
    "publicRouting",
    PROJECT_ROUTINGS_LISTING,
    open && read.readsProject ? (key?.projectId ?? null) : null,
  );
  useDetailDemand("projectAddons", undefined, open && administer ? (key?.orgId ?? null) : null);
  const facts = useProjection(placeFacts, key, NO_FACTS);
  const application = useApplicationPlaces(shown?.groupId ?? "");
  const nowMs = useMinuteClock(open, selection?.popupKey ?? null);
  const { own, busy, trouble, unsure, write, forget } = useAddressWriter(key);
  const place = useMemo(() => withOwnWrites(read, own), [own, read]);
  const environment = application.places.find((each) => each.projectId === key?.projectId);
  const mate = application.groupFlow?.mates.find((each) => each.projectId === key?.projectId);
  const placeKind = shown?.place?.kind ?? environment?.kind ?? (mate ? "mate" : undefined);
  const placeName =
    shown?.place?.name ??
    (environment === undefined
      ? undefined
      : environmentTitle(environment.kind, environment.name)) ??
    mate?.name ??
    facts.name ??
    "This project";
  return (
    <AddressesSheet
      contents={
        selection === null
          ? null
          : {
              key: selection.popupKey,
              body: {
                again,
                busy,
                canBuyIpv4: administer,
                canWrite: operate,
                domain: shown?.domain,
                forget,
                ipv4: facts.ipv4,
                nowMs,
                onWrite: write,
                place,
                placeKind,
                placeName,
                projectId: selection.key.projectId,
                startAdding: shown?.intent === "add-domain",
                trouble,
                unsure,
                zeropsUrl: zeropsProjectUrl(selection.key.projectId),
              },
            }
      }
      onClose={close}
      onClosed={() => {
        if (useAddressesSheet.getState().target === null) setShown(null);
      }}
      open={open}
    />
  );
}
