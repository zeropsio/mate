import { ChevronRightIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import type { PlaceVault } from "../vault/placeVault.logic";
import { vaultOverview } from "../vault/vaultOverview.logic";
import { useProjectVault } from "../vault/VaultPanelContainer";
import { PAGE_GROUP } from "./pageLayout";

export function ProjectVaults({
  places,
  mates,
  open,
}: {
  readonly places: ReadonlyArray<PlaceVault>;
  readonly mates: ReadonlyArray<PlaceVault>;
  readonly open: ((vault: PlaceVault) => void) | undefined;
}) {
  if (open === undefined || (places.length === 0 && mates.length === 0)) {
    return (
      <Text render={<p />} variant="description">
        No vaults are available for this project.
      </Text>
    );
  }
  const groups = [
    { title: "Places", vaults: places },
    { title: "Mates", vaults: mates },
  ] as const;
  return (
    <div className="grid min-w-0 gap-6">
      {groups.map(({ title, vaults }) =>
        vaults.length === 0 ? null : (
          <div className={PAGE_GROUP} key={title}>
            <SectionHeader title={title} />
            <List edges render={<ul />}>
              {vaults.map((vault) => (
                <li key={vault.projectId}>
                  <ProjectVaultRow
                    mateName={title === "Mates" ? vault.name : null}
                    open={open}
                    vault={vault}
                  />
                </li>
              ))}
            </List>
          </div>
        ),
      )}
    </div>
  );
}

function ProjectVaultRow({
  vault,
  open,
  mateName,
}: {
  readonly vault: PlaceVault;
  readonly open: (vault: PlaceVault) => void;
  readonly mateName: string | null;
}) {
  const overview = vaultOverview(useProjectVault(vault.projectId), mateName);
  return (
    <Row
      control={
        <>
          {overview.attention ? (
            <Badge aria-label="Needs attention" dot role="img" tone="warning" />
          ) : null}
          <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        </>
      }
      controlStays
      line={overview.line}
      lineWraps
      pressable
      render={<Button onClick={() => open(vault)} variant="bare" />}
      setting
      size="sm"
      title={vault.name}
    />
  );
}
