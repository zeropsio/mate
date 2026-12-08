import {
  settingsAccess,
  type PlaceAddresses,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";

import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useAccountDataOptional, useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";

import { useValues } from "../values/useValues";
import { vaultCount, type ValuesPanelKind } from "../values/values.logic";
import { ValuesDoor, ValuesVault } from "../values/ValuesVault";
import { PlaceAddressRows } from "./PlaceAddressRows";
import { gitRepositoryReach, type SettingsPlaceRow } from "./places.logic";

export interface PlaceInformationProps {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly domain?: string | undefined;
}

const UNREAD_ACCESS = Atom.make<SettingsAccessRead>({ projects: {}, stages: {} });

export function PlaceInformation(props: PlaceInformationProps) {
  const orgId = useAccountDataOptional()?.orgId;
  const { place } = props;
  if (orgId != null && place.projectId !== undefined)
    return <ZeropsPlaceInformation {...props} orgId={orgId} projectId={place.projectId} />;
  if (orgId != null && place.git?.kind === "target" && place.id !== undefined)
    return <GitPlaceInformation {...props} orgId={orgId} stageId={place.id} />;
  return <PlaceInformationRows {...props} />;
}

function GitPlaceInformation({
  orgId,
  stageId,
  ...props
}: PlaceInformationProps & { readonly orgId: string; readonly stageId: string }) {
  const { groupId } = props;
  const key = useMemo(
    () => ({ orgId, appId: groupId, projectIds: [], stageIds: [stageId] }),
    [orgId, groupId, stageId],
  );
  const read = useProjection(settingsAccess, key, UNREAD_ACCESS);
  const host = useSettingsReadHost("access");
  useEffect(() => host?.demand(key), [host, key]);
  return <PlaceInformationRows {...props} gitAccess={read.stages[stageId]} />;
}

function ZeropsPlaceInformation({
  orgId,
  projectId,
  ...props
}: PlaceInformationProps & { readonly orgId: string; readonly projectId: string }) {
  const { domain, place } = props;
  const account = useAccountDataOptional();
  const addresses = usePlaceAddresses(projectId);
  const { read: canReadAddresses } = useProjectCapabilities(projectId);
  const openAddresses = useCallback(
    (domain?: string) =>
      useAddressesSheet.getState().open({
        orgId,
        projectId,
        place: { name: place.title, kind: place.kind },
        ...(domain === undefined ? {} : { domain }),
      }),
    [orgId, projectId, place.title, place.kind],
  );
  const openedFromLink = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!domain) {
      openedFromLink.current = undefined;
      return;
    }
    if (!canReadAddresses) return;
    const key = `${orgId}/${projectId}/${domain}`;
    if (openedFromLink.current === key) return;
    openedFromLink.current = key;
    openAddresses(domain);
  }, [canReadAddresses, domain, openAddresses, orgId, projectId]);
  const vault = useProjectVault(projectId);
  const values = useValues({ orgId, projectId }, vault);
  return (
    <PlaceInformationRows
      {...props}
      addresses={addresses}
      onOpenAddresses={canReadAddresses ? openAddresses : undefined}
      onRetryAddresses={account?.retry}
      vault={{
        kind: values.kind,
        line: vaultCount(vault),
        panel: (
          <ProjectVaultPanel
            actor="environment"
            body={ValuesVault}
            offerOf={values.offerOf}
            onReveal={values.onReveal}
            project={{ orgId, projectId }}
            who={{ kind: "environment", name: place.title }}
          />
        ),
      }}
    />
  );
}

export function PlaceInformationRows({
  place,
  gitAccess,
  addresses,
  onOpenAddresses,
  onRetryAddresses,
  vault,
}: PlaceInformationProps & {
  readonly gitAccess?: SettingsAccessRead["stages"][string];
  readonly addresses?: PlaceAddresses | undefined;
  readonly onOpenAddresses?: ((domain?: string) => void) | undefined;
  readonly onRetryAddresses?: (() => void) | undefined;
  readonly vault?: {
    readonly kind: ValuesPanelKind;
    readonly line: string;
    readonly panel?: ReactNode;
  };
}) {
  const git = place.git;
  const gitPlace = git?.kind === "target";
  return (
    <>
      {git === undefined ? null : git.links.length === 0 ? (
        <Row
          holdLine
          line={git.checkFailed === true ? <Text variant="error">CI failed</Text> : undefined}
          size="sm"
          title={<BranchName branch={git.branch} />}
        />
      ) : (
        git.links.map(({ repo, href }) => (
          <Row
            externalHref={href}
            holdLine
            key={repo}
            line={
              git.checkFailed === true ? (
                <Text variant="error">CI failed</Text>
              ) : gitPlace ? (
                gitRepositoryReach(gitAccess, repo)
              ) : undefined
            }
            size="sm"
            title={
              gitPlace ? (
                repo
              ) : (
                <BranchName branch={git.branch} repo={git.links.length === 1 ? undefined : repo} />
              )
            }
          />
        ))
      )}
      {gitPlace ? null : (
        <PlaceAddressRows
          onOpenAddresses={onOpenAddresses}
          onRetry={onRetryAddresses}
          place={place}
          read={addresses}
        />
      )}
      {vault === undefined ? null : (
        <ValuesDoor line={vault.line} name={place.title} rowTrigger title="Vault" verb={vault.kind}>
          {vault.panel}
        </ValuesDoor>
      )}
    </>
  );
}

function BranchName({
  branch,
  repo,
}: {
  readonly branch: string;
  readonly repo?: string | undefined;
}) {
  return (
    <>
      {branch} <Text variant="remark">{repo ?? "branch"}</Text>
    </>
  );
}
