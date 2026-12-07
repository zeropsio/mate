import type { ZeropsAgentId } from "@t3tools/contracts";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import type { ReactNode } from "react";

import { OpenCodeIcon } from "~/components/Icons";
import { Dot } from "~/components/ui/dot";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { ZeropsAgentLogo } from "./ZeropsAgentLogo";

/** One two-line height and one end slot, including rows whose line or verb is absent. */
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
    <Row
      size="md"
      holdLine
      controlStays
      data-agent-id={agentId}
      data-zerops-agent-auth-row
      lead={
        <LogoTile size="md">
          {agentId === "opencode" ? (
            <OpenCodeIcon aria-hidden="true" />
          ) : (
            <ZeropsAgentLogo agentId={agentId} fallback={ZEROPS_AGENT_NAMES[agentId].charAt(0)} />
          )}
        </LogoTile>
      }
      title={agentId === "opencode" ? "OpenCode" : ZEROPS_AGENT_NAMES[agentId]}
      line={
        line === undefined ? undefined : (
          <span className={tone === "danger" ? "text-status-failed-text" : undefined}>
            {tone && <Dot className="me-1.5 align-middle" size="sm" tone={tone} />}
            {line}
          </span>
        )
      }
      control={
        <span className="flex w-34 justify-end" data-agent-action-slot>
          {control}
        </span>
      }
    />
  );
}
