import { useAtomValue } from "@effect/atom-react";
import { shownHqMateIdentitiesAtom, type VaultChange } from "@t3tools/client-runtime/data";

import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { useRuntimeStops } from "~/components/zerops/ZeropsGroupDetail";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import type { VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";
import { ProjectVaultPanel } from "~/components/zerops/vault/VaultPanelContainer";
import { useAccountOrgId } from "~/zerops/accountData";
import { useFlowNavigation } from "~/zerops/projectFlows";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";

import { settingsSections } from "../settingsNext.logic";
import { ValuesDoor, ValuesVault } from "./ValuesVault";

export function ValuesSection({ groupId }: { readonly groupId: string }) {
  const orgId = useAccountOrgId();
  const { groupsRead, knownGroups, readFailure } = useFlowNavigation(orgId);
  const stops = useRuntimeStops(groupId);
  const identities = useAtomValue(shownHqMateIdentitiesAtom);

  // A Mate can also serve as a Stage. Both point to its one Vault.
  const places = new Map<string, VaultPanelBodyProps["who"]>();
  for (const { projectId, name, tier } of stops) {
    places.set(projectId, { kind: "environment", name: environmentTitle(tier, name) });
  }
  for (const mate of Object.values(identities)) {
    if (mate.groupId === groupId) {
      places.set(mate.projectId, {
        kind: "mate",
        name: mate.name,
        tint: mate.tint,
        shape: mate.shape,
      });
    }
  }

  return (
    <Section title={settingsSections.values.title}>
      {groupsRead && !knownGroups.has(groupId) ? (
        <Failure cause="No access" size="line">
          Deleted or access removed
        </Failure>
      ) : orgId !== null && places.size > 0 ? (
        <Card variant="flat">
          <List>
            {[...places].map(([projectId, who]) => (
              <ValuesDoor key={`${orgId}/${projectId}`} name={who.name}>
                <ProjectVaultPanel
                  actor={who.kind}
                  body={ValuesVault}
                  project={{ orgId, projectId }}
                  who={who}
                  {...(who.kind === "mate"
                    ? { onWritten: (change: VaultChange) => recordVaultWrite(projectId, change) }
                    : {})}
                />
              </ValuesDoor>
            ))}
          </List>
        </Card>
      ) : readFailure === undefined ? (
        groupsRead ? (
          <EmptyState size="row">No vaults available.</EmptyState>
        ) : (
          <Loading label="Reading places" shape="rows" />
        )
      ) : (
        <Failure cause={readFailure} role="alert" size="line" />
      )}
    </Section>
  );
}
