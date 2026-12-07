import { Link } from "@tanstack/react-router";
import {
  settingsAccess,
  type PlaceAddresses,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { usePlaceAccessPeople } from "~/components/zerops/projects/ProjectPeople";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useAccountDataOptional, useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import type { FixProblem } from "~/zerops/fixRequest";
import { usePlaceAddresses } from "~/zerops/ownDomain";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";

import { gitPlaceReachLine, placeReachLine } from "../access/access.logic";
import { valuesPanelKind, vaultCount, type ValuesPanelKind } from "../values/values.logic";
import { ValuesDoor, ValuesVault } from "../values/ValuesVault";
import { PlaceAddressRows } from "./PlaceAddressRows";
import { placesOffers, type SettingsPlaceRow } from "./places.logic";

export interface PlaceInformationProps {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly domain?: string | undefined;
  readonly structure: boolean;
  readonly fixer?:
    | { readonly mate: string; readonly ask: (problem: FixProblem) => void }
    | undefined;
}

const UNREAD_ACCESS = Atom.make<SettingsAccessRead>({
  projects: {},
  stages: {},
});

export function PlaceInformation(props: PlaceInformationProps) {
  const orgId = useAccountDataOptional()?.orgId;
  const { place } = props;
  if (place.hidden) return null;
  if (orgId != null && place.projectId !== undefined)
    return <ZeropsPlaceInformation {...props} orgId={orgId} projectId={place.projectId} />;
  if (orgId != null && place.git && place.id !== undefined)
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
  return <PlaceInformationRows {...props} accessLine={gitPlaceReachLine(read.stages[stageId])} />;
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
  const { view: access, summary } = usePlaceAccessPeople({
    projectId,
    kind: place.kind,
    name: place.title,
  });
  return (
    <PlaceInformationRows
      {...props}
      accessLine={placeReachLine(access, projectId, summary)}
      addresses={addresses}
      onOpenAddresses={canReadAddresses ? openAddresses : undefined}
      onRetryAddresses={account?.retry}
      vault={{
        kind: valuesPanelKind(vault),
        line: vaultCount(vault),
        panel: (
          <ProjectVaultPanel
            actor="environment"
            body={ValuesVault}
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
  groupId,
  structure,
  fixer,
  accessLine,
  addresses,
  onOpenAddresses,
  onRetryAddresses,
  vault,
}: PlaceInformationProps & {
  readonly accessLine?: string | undefined;
  readonly addresses?: PlaceAddresses | undefined;
  readonly onOpenAddresses?: ((domain?: string) => void) | undefined;
  readonly onRetryAddresses?: (() => void) | undefined;
  readonly vault?: {
    readonly kind: ValuesPanelKind;
    readonly line: string;
    readonly panel?: ReactNode;
  };
}) {
  const offers = placesOffers({
    structure,
    place: {
      state: place.state,
      vault: vault?.kind,
      fix:
        fixer === undefined || place.problem === undefined
          ? undefined
          : { mate: fixer.mate, problem: place.problem },
      failedDeploy: place.failedDeploy,
    },
  });
  const failure = offers.failedDeploy;
  const fix = offers.fix;
  return (
    <>
      {fixer === undefined || fix === undefined ? null : (
        <div className="flex min-w-0 flex-wrap gap-2 pb-3 ps-8 pe-3" data-settings-place-fix="">
          <Button onClick={() => fixer.ask(fix.problem)} size="sm" variant="secondary">
            Ask {fix.mate} to fix it
          </Button>
          {failure === undefined ? null : failure.kind === "check" ? (
            <Button
              render={<a href={failure.url} rel="noreferrer" target="_blank" />}
              size="sm"
              variant="ghost"
            >
              Open the failed check <ArrowUpRightIcon aria-hidden="true" />
            </Button>
          ) : (
            <Button
              render={
                <Link params={{ groupId, projectId: failure.id }} to="/group/$groupId/$projectId" />
              }
              size="sm"
              variant="ghost"
            >
              See the failed deploy
            </Button>
          )}
        </div>
      )}
      {place.git === undefined ? (
        <>
          <Separator />
          <PlaceAddressRows
            onOpen={onOpenAddresses}
            onRetry={onRetryAddresses}
            place={place}
            read={addresses}
          />
        </>
      ) : null}
      {vault === undefined && accessLine === undefined ? null : (
        <>
          <Separator />
          <div className="min-w-0 p-1.5">
            {vault === undefined || offers.vault === undefined ? null : (
              <ValuesDoor
                line={<Text variant="remark">{vault.line}</Text>}
                name={place.title}
                title={<Text variant="heading">Vault</Text>}
                verb={offers.vault}
              >
                {vault.panel}
              </ValuesDoor>
            )}
            {accessLine === undefined ? null : (
              <Row
                line={<Text variant="remark">{accessLine}</Text>}
                lineWraps
                meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
                pressable
                render={
                  <Link
                    params={{ groupId }}
                    search={{ tab: "access" }}
                    to="/group/$groupId/settings"
                  />
                }
                size="sm"
                title={<Text variant="heading">Who reaches it</Text>}
              />
            )}
          </div>
        </>
      )}
    </>
  );
}
