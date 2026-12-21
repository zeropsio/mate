/**
 * How each set-up page stands, at its row's end in the Mate's menu, read from that fact's own
 * owner only while the menu is open (each component mounts with its row): the persona from the
 * Mate's settings the connection already holds; its tools from the tools list the Tools page reads
 * (kept, so the page opens on it); its cost from billing's 30 days of the Mate's project, read at
 * most hourly and shared with Services; its vault from the two variable reads the Vault page holds.
 * Until its answer the row stands without it, and the answer fades in at the row's end; one that
 * fails says nothing, never a guess. The Mac has no such owner: whether one is paired arrives only
 * on its live view's stream, which the menu does not open.
 */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { placeSpend, type PlaceSpendRead } from "@t3tools/client-runtime/data/projections/place";
import { countWords } from "@t3tools/shared/listWords";
import { formatCents } from "@t3tools/shared/usageFormat";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useMemo, type ReactNode } from "react";

import { Text } from "~/components/ui/text";
import { useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { vaultCount } from "~/components/settingsNext/values/values.logic";
import { mcpServersEnvironment } from "~/state/mcpServers";
import { serverEnvironment } from "~/state/server";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import type { MateSetupStates } from "./MateSetupMenu";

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

function PersonaState({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  if (settings === null) return null;
  return <Arrived>{settings.persona?.name ?? "None"}</Arrived>;
}

/** The tools the person added; Mate's own built-in tool every Mate has takes no count. */
function ToolsState({
  environmentId,
  threadId,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
}) {
  const target = useMemo(
    () => ({ environmentId, input: threadId === null ? {} : { threadId } }),
    [environmentId, threadId],
  );
  const list = Option.getOrNull(
    AsyncResult.value(useAtomValue(mcpServersEnvironment.list(target))),
  );
  if (list === null) return null;
  const added = list.servers.filter((server) => !server.managed).length;
  return <Arrived>{added === 0 ? "None" : countWords(added, "tool")}</Arrived>;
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

function VaultState({ projectId }: { readonly projectId: string }) {
  // Only the whole vault counts: one of its two reads alone would say a smaller number first.
  const view = useProjectVault(projectId, false);
  const { values } = vaultCount(view);
  if (!view.complete || values === undefined) return null;
  return <Arrived>{values === 0 ? "None" : countWords(values, "value")}</Arrived>;
}

/**
 * Each set-up row's state where its owner holds one; `crew` is the crew's own line, drawn by the
 * crew's card. Rendered with the menu's rows, so nothing is read while the menu is shut.
 */
export function mateSetupStates({
  environmentId,
  threadId,
  projectId,
  crew,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  /** The Mate's own Zerops project; none while it is not known. */
  readonly projectId: string | undefined;
  readonly crew: ReactNode;
}): MateSetupStates {
  return {
    vault: projectId === undefined ? undefined : <VaultState projectId={projectId} />,
    tools: <ToolsState environmentId={environmentId} threadId={threadId} />,
    persona: <PersonaState environmentId={environmentId} />,
    crew,
    services: projectId === undefined ? undefined : <ServicesState projectId={projectId} />,
  };
}
