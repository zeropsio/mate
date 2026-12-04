/**
 * The addresses sheet fed from the account, mounted once above every view (`AddressesSheetHost`):
 * whichever door opened it (`useAddressesSheet`), it shows that place as the `addresses`
 * projection reads it, holding what the projection needs that nothing else holds — the project's
 * own routings listing where the organization's are refused to the viewer, and billing's add-ons
 * for the own IPv4's price — only while it is open.
 *
 * Each write is one of the account's operations (`runAddressWrite`). Ours in flight, and why the
 * last of each failed, are kept per place for as long as the session runs, so a sheet closed,
 * opened again or moved to another place still shows them, and drawn on the place at once
 * (`withOwnWrites`): the organization's search finds a write seconds after Zerops took it.
 */
import {
  addresses,
  PROJECT_ROUTINGS_LISTING,
  type PlaceAddresses,
  type Projection,
} from "@t3tools/client-runtime/data";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useState } from "react";

import { sameValue } from "~/lib/sameValue";
import { captureAccountLifetime } from "~/zerops/accountLifetime";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useAddressesSheet, type AddressesSheetTarget } from "~/zerops/addressesSheet";
import { useProjectSitesOfGroup } from "~/components/zerops/projectPartsShown";
import { useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";

import { addressPlaces, withOwnWrites, type AddressWrite } from "./addresses.logic";
import { AddressesSheet, AddressesSheetBody, type OwnIpv4Offer } from "./AddressesSheet";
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

/** One place's writes, shared by its address controls. */
export function useAddressWriter(orgId: string | null, projectId: string | undefined) {
  const place = useMemo(
    () => (orgId === null || projectId === undefined ? null : { orgId, projectId }),
    [orgId, projectId],
  );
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
  const contents = useAddressContents(shown, open);
  return (
    <AddressesSheet
      contents={contents}
      onClose={close}
      onClosed={() => {
        if (useAddressesSheet.getState().target === null) setShown(null);
      }}
      open={open}
    />
  );
}

/** Settings keeps the same address controls and in-flight writes in the place's own section. */
export function PlaceAddressesPanel({
  target,
  readOnly,
}: {
  readonly target: AddressesSheetTarget;
  readonly readOnly: boolean;
}) {
  const contents = useAddressContents(target, true);
  return contents === null ? null : (
    <AddressesSheetBody {...contents.body} byService key={contents.key} readOnly={readOnly} />
  );
}

function useAddressContents(shown: AddressesSheetTarget | null, open: boolean) {
  const orgId = shown?.orgId;
  const projectId = shown?.projectId;
  const intent = shown?.intent;
  const selection = useMemo(() => {
    if (orgId === undefined || projectId === undefined) return null;
    return { key: { orgId, projectId }, popupKey: `${orgId}/${projectId}/${intent ?? ""}` };
  }, [orgId, projectId, intent]);
  const key = selection?.key ?? null;
  const groupId = shown?.groupId;
  const read = useProjection(addresses, key, NOT_READ);
  useDetailDemand(
    "publicRouting",
    PROJECT_ROUTINGS_LISTING,
    open && read.readsProject ? (key?.projectId ?? null) : null,
  );
  useDetailDemand("projectAddons", undefined, open ? (key?.orgId ?? null) : null);
  const facts = useProjection(placeFacts, key, NO_FACTS);
  const sites = useProjectSitesOfGroup(groupId);
  const nowMs = useMinuteClock(open, selection?.popupKey ?? null);
  const places = useMemo(
    () => (sites === undefined ? [] : addressPlaces(sites, nowMs)),
    [nowMs, sites],
  );
  const { own, busy, trouble, unsure, write, forget } = useAddressWriter(orgId ?? null, projectId);
  const place = useMemo(() => withOwnWrites(read, own), [own, read]);
  const here = places.find((each) => each.projectId === key?.projectId);
  const placeName = here?.name ?? facts.name ?? "This project";
  const projectName = sites?.projectName ?? placeName;
  return selection === null
    ? null
    : {
        key: selection.popupKey,
        body: {
          busy,
          forget,
          ipv4: facts.ipv4,
          nowMs,
          onPlace: (next: string) =>
            useAddressesSheet.getState().open({
              orgId: selection.key.orgId,
              projectId: next,
              ...(groupId === undefined ? {} : { groupId }),
            }),
          onWrite: write,
          place,
          placeName,
          places,
          projectId: selection.key.projectId,
          projectName,
          startAdding: shown?.intent === "add-domain",
          trouble,
          unsure,
          zeropsUrl: zeropsProjectUrl(selection.key.projectId),
        },
      };
}
