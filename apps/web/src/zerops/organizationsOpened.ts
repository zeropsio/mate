/**
 * The organizations this person last opened here, newest first, by membership: a long list of them
 * starts with these. Kept in this browser, under the signed-in account's key, and never sent anywhere.
 */
import { ForwardCompatibleArray } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useEffect } from "react";

import { storedValue } from "../lib/storedState";
import { useZeropsSessionOptional } from "./sessionContext";

const organizationsOpenedPreference = storedValue(
  "mate:zerops:organizations-opened",
  ForwardCompatibleArray(Schema.String),
  [],
);

/** More than the list shows as last used, so a left organization costs it no row. */
const KEPT = 12;

export function withOrganizationOpened(
  opened: ReadonlyArray<string>,
  membershipId: string,
): ReadonlyArray<string> {
  return [membershipId, ...opened.filter((entry) => entry !== membershipId)].slice(0, KEPT);
}

export function useOrganizationsOpened(): ReadonlyArray<string> {
  return organizationsOpenedPreference.useValue()[0];
}

export function useRecordOrganizationOpened(): void {
  const membershipId = useZeropsSessionOptional()?.activeOrganization?.membershipId;
  const [, setOpened] = organizationsOpenedPreference.useValue();
  useEffect(() => {
    if (membershipId !== undefined)
      setOpened((opened) => withOrganizationOpened(opened, membershipId));
  }, [membershipId, setOpened]);
}
