import { useNavigate } from "@tanstack/react-router";

import { Loading } from "~/components/ui/loading";
import { PlaceAddressesPage } from "~/components/zerops/addresses/PlaceAddressesPage";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useAccountDataOptional } from "~/zerops/accountData";

import { SettingsSubPage } from "../SettingsSubPage";
import type { PlaceSubPage as PlaceSubPageId, SettingsSearch } from "../settingsNext.logic";
import { useValues } from "../values/useValues";
import { valuesPageLine, ValuesVault } from "../values/ValuesVault";
import type { SettingsPlaceRow } from "./places.logic";

const TITLES = { addresses: "Addresses", vault: "Vault" } satisfies Record<PlaceSubPageId, string>;

/** A place's Addresses or Vault as a page under Places, its trail leading back to the place. */
export function PlaceSubPage({
  groupId,
  projectId,
  row,
  sub,
  addresses,
}: {
  readonly groupId: string;
  readonly projectId: string;
  /** The place as Places lists it; `undefined` while its rows are read. */
  readonly row: SettingsPlaceRow | undefined;
  readonly sub: PlaceSubPageId;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
}) {
  const navigate = useNavigate();
  const orgId = useAccountDataOptional()?.orgId ?? null;
  const vault = useProjectVault(sub === "vault" && orgId !== null ? projectId : null);
  const values = useValues(sub === "vault" && orgId !== null ? { orgId, projectId } : null, vault);
  const name = row?.title;
  const trail = [
    {
      label: name ?? "Places",
      onClick: () =>
        void navigate({
          to: "/group/$groupId/settings",
          params: { groupId },
          search: { tab: "places", place: projectId },
        }),
    },
    { label: TITLES[sub] },
  ];
  return (
    <SettingsSubPage
      line={sub === "vault" ? valuesPageLine(values.kind) : undefined}
      trail={trail}
    >
      {orgId === null || row === undefined ? (
        <Loading count={3} label={`Reading ${TITLES[sub]}`} shape="rows" />
      ) : sub === "addresses" ? (
        <PlaceAddressesPage
          domain={addresses.domain}
          groupId={groupId}
          intent={addresses.intent}
          orgId={orgId}
          place={
            row.kind === "production" || row.kind === "stage"
              ? { name: row.title, kind: row.kind }
              : undefined
          }
          projectId={projectId}
        />
      ) : (
        <ProjectVaultPanel
          actor="environment"
          body={ValuesVault}
          offerOf={values.offerOf}
          onReveal={values.onReveal}
          project={{ orgId, projectId }}
          who={{ kind: "environment", name: row.title }}
        />
      )}
    </SettingsSubPage>
  );
}
