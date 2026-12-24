import { CHANGE_SITES_WORDS } from "@t3tools/client-runtime/zerops/changeSites";
import { useNavigate } from "@tanstack/react-router";

import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { PlaceAddressesPage } from "~/components/zerops/addresses/PlaceAddressesPage";
import { ProjectVaultPanel } from "~/components/zerops/vault/VaultPanelContainer";
import { useProjectVault } from "~/zerops/useProjectVault";
import { useAccountDataOptional } from "~/zerops/accountData";

import { SettingsSubPage } from "../SettingsSubPage";
import type { PlaceSubPageId, SettingsSearch } from "../settingsNext.logic";
import { useValues } from "../values/useValues";
import { valuesPageLine, ValuesVault, ValuesVaultBody } from "../values/ValuesVault";
import type { placeSubPage } from "./places.logic";

// Addresses is named as a tile's *N more* names where it leads.
const TITLES = {
  addresses: CHANGE_SITES_WORDS.addressesHome,
  vault: "Vault",
} satisfies Record<PlaceSubPageId, string>;

/** A place's Addresses or Vault as a page under Places, its trail leading back to the place. */
export function PlaceSubPage({
  groupId,
  place,
  page,
  sub,
  addresses,
}: {
  readonly groupId: string;
  /** The place's key in the URL (`placeAnswers`). */
  readonly place: string;
  readonly page: ReturnType<typeof placeSubPage>;
  readonly sub: PlaceSubPageId;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
}) {
  const navigate = useNavigate();
  const orgId = useAccountDataOptional()?.orgId ?? null;
  const known = page.kind === "known" ? page : undefined;
  const scope =
    sub === "vault" && orgId !== null && known !== undefined
      ? { orgId, projectId: known.projectId }
      : null;
  const vault = useProjectVault(scope?.projectId ?? null);
  const values = useValues(scope, vault);
  const trail = [
    {
      label: known?.row.name ?? "Places",
      onClick: () =>
        void navigate({
          to: "/group/$groupId/settings",
          params: { groupId },
          search: known === undefined ? { tab: "places" } : { tab: "places", place },
        }),
    },
    { label: TITLES[sub] },
  ];
  return (
    <SettingsSubPage
      line={sub === "vault" && known !== undefined ? valuesPageLine(values.kind) : undefined}
      trail={trail}
    >
      {page.kind === "missing" ? (
        <Text render={<p />} variant="description">
          This place is not here: it was deleted, or your Zerops role does not read it.
        </Text>
      ) : orgId === null || known === undefined ? (
        <Loading count={3} label={`Reading ${TITLES[sub]}`} shape="rows" />
      ) : sub === "addresses" ? (
        <PlaceAddressesPage
          domain={addresses.domain}
          intent={addresses.intent}
          orgId={orgId}
          place={{
            name: known.row.name,
            kind: known.row.kind === "production" ? "production" : "stage",
          }}
          projectId={known.projectId}
        />
      ) : (
        <ValuesVaultBody kind={values.kind}>
          <ProjectVaultPanel
            actor="environment"
            body={ValuesVault}
            offerOf={values.offerOf}
            onReveal={values.onReveal}
            project={{ orgId, projectId: known.projectId }}
            who={{ kind: "environment", name: known.row.name }}
          />
        </ValuesVaultBody>
      )}
    </SettingsSubPage>
  );
}
