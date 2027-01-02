import type { PlaceRowsRead } from "@t3tools/client-runtime/data/projections/place";
import { DomainsHelp, VaultHelp } from "~/components/zerops/project/projectHelp";
import type { ReactElement, ComponentProps } from "react";

import { Loading } from "~/components/ui/loading";
import { PageBody } from "~/components/ui/page";
import { PlaceAddressesPage } from "~/components/zerops/addresses/PlaceAddressesPage";
import { ProjectVaultPanel } from "~/components/zerops/vault/VaultPanelContainer";
import { useProjectVault } from "~/zerops/useProjectVault";
import { useAccountDataOptional } from "~/zerops/accountData";

import type { PlaceAccessPeople } from "../access/AccessSection";
import { PageTop } from "../PageTop";
import { PlacePageLink } from "../SettingsSubPage";
import type { PlaceSubPageId, SettingsSearch } from "../settingsNext.logic";
import { useValues } from "../values/useValues";
import { ValuesVault } from "../values/ValuesVault";
import { ToProject } from "./PlacePage";
import { placePageName, placeSubPage } from "./places.logic";
import { PlaceSettingsPage } from "./PlaceSettingsPage";

/**
 * A place's Domains, Vault or Settings as a page under its place: its name and the way back to the
 * place on its one line. A place that is not there leads to the project's page.
 */
export function PlaceSubPage({
  groupId,
  place,
  rows,
  sub,
  addresses,
  access,
}: {
  readonly groupId: string;
  /** The place's key in the URL (`placeAnswers`). */
  readonly place: string;
  readonly rows: PlaceRowsRead;
  readonly sub: PlaceSubPageId;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
  readonly access: ComponentProps<typeof PlaceAccessPeople>["reads"];
}) {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  if (sub === "settings")
    return <PlaceSettingsPage access={access} groupId={groupId} place={place} rows={rows} />;
  const page = placeSubPage(rows.read, rows.rows, place);
  if (page.kind === "missing") return <ToProject groupId={groupId} />;
  const back = (
    <PlacePageLink groupId={groupId} place={page.kind === "known" ? page.projectId : place} />
  );
  const name = page.kind === "known" ? page.row.name : undefined;
  return sub === "addresses" ? (
    <PlaceDomains addresses={addresses} back={back} name={name} orgId={orgId} page={page} />
  ) : (
    <PlaceVault back={back} name={name} orgId={orgId} page={page} />
  );
}

type KnownPage = Extract<ReturnType<typeof placeSubPage>, { readonly kind: "known" }>;
type ShownPage = KnownPage | { readonly kind: "reading" };

/** A place's domains, every address by the part it reaches, with *Add a domain* on its line. */
function PlaceDomains({
  orgId,
  page,
  name,
  back,
  addresses,
}: {
  readonly page: ShownPage;
  readonly name: string | undefined;
  readonly back: ReactElement;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
  readonly orgId: string | null;
}) {
  const title = name === undefined ? undefined : placePageName(name, "domains");
  if (orgId === null || page.kind !== "known" || title === undefined)
    return (
      <PageBody>
        <PageTop back={back} name={title} />
        <Loading count={3} label="Reading domains" shape="rows" />
      </PageBody>
    );
  return (
    <PlaceAddressesPage
      domain={addresses.domain}
      intent={addresses.intent}
      orgId={orgId}
      place={{
        name: page.row.name,
        kind: page.row.kind === "production" ? "production" : "stage",
      }}
      projectId={page.projectId}
      top={{ name: title, back, help: <DomainsHelp /> }}
    />
  );
}

/** A place's vault: its values by whom they reach. */
function PlaceVault({
  orgId,
  page,
  name,
  back,
}: {
  readonly page: ShownPage;
  readonly name: string | undefined;
  readonly back: ReactElement;
  readonly orgId: string | null;
}) {
  const known = page.kind === "known" ? page : undefined;
  const scope =
    orgId !== null && known !== undefined ? { orgId, projectId: known.projectId } : null;
  const vault = useProjectVault(scope?.projectId ?? null);
  const values = useValues(scope, vault);
  const title = name === undefined ? undefined : placePageName(name, "vault");
  // Until HQ says whether this person edits, the page's line alone: its press comes with the body.
  if (orgId === null || known === undefined || values.kind === "pending")
    return (
      <PageBody data-place-vault="">
        <PageTop back={back} name={title} />
        <Loading count={3} label="Reading values" shape="rows" />
      </PageBody>
    );
  return (
    <div data-place-vault="">
      <ProjectVaultPanel
        actor="environment"
        body={ValuesVault}
        look="page"
        offerOf={values.offerOf}
        project={{ orgId, projectId: known.projectId }}
        top={{ name: title, back, help: <VaultHelp /> }}
        who={{ kind: "environment", name: known.row.name }}
      />
    </div>
  );
}
