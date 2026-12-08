import { useNavigate } from "@tanstack/react-router";

import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { PlaceAddressesPage } from "~/components/zerops/addresses/PlaceAddressesPage";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useAccountDataOptional } from "~/zerops/accountData";

import { SettingsSubPage } from "../SettingsSubPage";
import type { PlaceSubPageId, SettingsSearch } from "../settingsNext.logic";
import { useValues } from "../values/useValues";
import { valuesPageLine, ValuesVault } from "../values/ValuesVault";
import type { placeSubPage } from "./places.logic";

const TITLES = { addresses: "Addresses", vault: "Vault" } satisfies Record<PlaceSubPageId, string>;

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
      label: known?.row.title ?? "Places",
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
      {page.kind === "unavailable" ? (
        <Failure cause="Couldn't read this project's places" size="line" />
      ) : page.kind === "missing" ? (
        <Text render={<p />} variant="description">
          This place is not here: it was deleted, or your Zerops role does not read it.
        </Text>
      ) : orgId === null || known === undefined ? (
        <Loading count={3} label={`Reading ${TITLES[sub]}`} shape="rows" />
      ) : sub === "addresses" ? (
        <PlaceAddressesPage
          domain={addresses.domain}
          groupId={groupId}
          intent={addresses.intent}
          orgId={orgId}
          place={
            known.row.kind === "production" || known.row.kind === "stage"
              ? { name: known.row.title, kind: known.row.kind }
              : undefined
          }
          projectId={known.projectId}
        />
      ) : (
        <ProjectVaultPanel
          actor="environment"
          body={ValuesVault}
          offerOf={values.offerOf}
          onReveal={values.onReveal}
          project={{ orgId, projectId: known.projectId }}
          who={{ kind: "environment", name: known.row.title }}
        />
      )}
    </SettingsSubPage>
  );
}
