/**
 * How a side-panel page stands, at its row's end in the Mate's menu, read from that fact's own
 * owner through its object's door, only while the menu is open (each component mounts with its
 * row): its cost from billing's 30 days of the Mate's project (`placeSpend`), read at most hourly
 * and shared with Services. Until its answer the row stands without it, and the answer fades in at
 * the row's end; one that fails says nothing, never a guess.
 *
 * The other rows stand without a state until their owner has a door a menu may read:
 * - Persona and Tools: the persona is the Mate's settings (`serverEnvironment`) and the tools its
 *   list (`mcpServersEnvironment`); a new reader of either grows the owner map's raw reads.
 * - Vault: its count (`vaultCount`) needs both of the vault's variable reads, two requests.
 * - Your computers: whether any is connected arrives only on its view's stream.
 */
import { placeSpend, type PlaceSpendRead } from "@t3tools/client-runtime/data/projections/place";
import { formatCents } from "@t3tools/shared/usageFormat";
import { Atom } from "effect/reactivity";
import type { ReactNode } from "react";

import type { SurfacePageStates } from "~/components/RightPanelTabs";
import { Text } from "~/components/ui/text";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

const READING_SPEND = Atom.make<PlaceSpendRead>({ kind: "reading" });

/** A row's state as it arrives: faded in at the row's end, which held its room for nothing. */
function Arrived({ children }: { readonly children: string }) {
  return (
    <Text
      className="animate-zerops-appear motion-reduce:animate-none"
      render={<span />}
      truncate
      variant="meta"
    >
      {children}
    </Text>
  );
}

function ServicesState({ projectId }: { readonly projectId: string }) {
  const orgId = useAccountOrgId();
  const spend = useProjection(
    placeSpend,
    orgId === null ? null : { orgId, projectId },
    READING_SPEND,
  );
  if (spend.kind !== "read") return null;
  return <Arrived>{`${formatCents(spend.totalCents)} in 30 days`}</Arrived>;
}

/**
 * Each page's state where its owner holds one; `crew` is the crew's own line, drawn by the
 * crew's card. Rendered with the menu's rows, so nothing is read while the menu is shut.
 */
export function panelPageStates({
  projectId,
  crew,
}: {
  /** The Mate's own Zerops project; none while it is not known. */
  readonly projectId: string | undefined;
  readonly crew: ReactNode;
}): SurfacePageStates {
  return {
    crew,
    services: projectId === undefined ? undefined : <ServicesState projectId={projectId} />,
  };
}
