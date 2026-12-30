import type { ZeropsAgentId } from "@t3tools/contracts";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import type { ReactNode } from "react";

import { OpenCodeIcon } from "~/components/Icons";
import { PageRow } from "~/components/settingsNext/pageRows";
import { Dot } from "~/components/ui/dot";
import { LogoTile } from "~/components/ui/logo-tile";
import { ZeropsAgentLogo } from "./ZeropsAgentLogo";

/** An agent's mark, on the tile every row of a Mate's Agents page leads with. */
export function AgentRowTile({ agentId }: { readonly agentId: ZeropsAgentId | "opencode" }) {
  return (
    <LogoTile size="md">
      {agentId === "opencode" ? (
        <OpenCodeIcon aria-hidden="true" />
      ) : (
        <ZeropsAgentLogo agentId={agentId} fallback={ZEROPS_AGENT_NAMES[agentId].charAt(0)} />
      )}
    </LogoTile>
  );
}

/** An agent row's line, its dot where it asks something, red where it failed. */
function AgentLine({
  line,
  tone,
}: {
  readonly line: string | undefined;
  readonly tone?: "warning" | "danger" | undefined;
}) {
  if (line === undefined) return null;
  return (
    <span className={tone === "danger" ? "text-status-failed-text" : undefined}>
      {tone && <Dot className="me-1.5 align-middle" size="sm" tone={tone} />}
      {line}
    </span>
  );
}

/** An agent by its name, with its line and its one press at the row's end. */
export function AgentSettingsRow({
  agentId,
  line,
  tone,
  control,
}: {
  readonly agentId: ZeropsAgentId | "opencode";
  readonly line?: string | undefined;
  readonly tone?: "warning" | "danger" | undefined;
  readonly control?: ReactNode;
}) {
  return (
    <PageRow
      end={control === null || control === false ? undefined : control}
      lead={<AgentRowTile agentId={agentId} />}
      line={line === undefined ? undefined : <AgentLine line={line} tone={tone} />}
      title={agentId === "opencode" ? "OpenCode" : ZEROPS_AGENT_NAMES[agentId]}
    />
  );
}
