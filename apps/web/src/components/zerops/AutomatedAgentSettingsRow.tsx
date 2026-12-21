import { useAutomatedKey } from "~/zerops/useAutomationSettings";

import { AgentSettingsRow } from "./AgentSettingsRow";

/** An automated Mate runs OpenCode on its organization's key. */
export function AutomatedAgentSettingsRow({
  organization = "the organization",
  spent,
  outOfCredit = false,
  keyRefused = false,
}: {
  readonly organization?: string | undefined;
  readonly spent?: string | undefined;
  readonly outOfCredit?: boolean;
  readonly keyRefused?: boolean;
}) {
  const key = useAutomatedKey();
  const label = `${organization}’s API key`;
  const line =
    key === "missing"
      ? `No API key · an Owner or Admin of ${organization} adds one`
      : keyRefused
        ? `API key refused · an Owner or Admin of ${organization} replaces it`
        : outOfCredit
          ? `Out of credit · ${label}`
          : spent === undefined
            ? label
            : `${label} · ${spent}`;
  return (
    <AgentSettingsRow
      agentId="opencode"
      line={line}
      tone={keyRefused || outOfCredit || key === "missing" ? "warning" : undefined}
    />
  );
}
