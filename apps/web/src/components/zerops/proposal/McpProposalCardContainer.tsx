/**
 * A Mate's proposal to connect an MCP server, carried out as the person: Add writes it for every
 * agent the Mate runs, with the keys the person typed on the card. Sign in for an agent the Mate
 * names opens that agent's sign-in here; for the conversation's agent alone (a Mate that names
 * none), the conversation's Tools opens the matching server. What the
 * person decided is kept at HQ by proposal id (`proposalRecord.ts`); how the server stands comes
 * from the Mate's server list, so a reload draws it as it stands. Once added from here, the Mate's
 * next message tells its agent which agents have it (`mcpTurnNotes.ts`).
 */
import {
  isProviderDriverKind,
  type EnvironmentId,
  type ProviderDriverKind,
  type ThreadId,
} from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useCallback, useEffect, useState, type ComponentProps } from "react";

import { useConversationToolsStore } from "~/conversationToolsStore";
import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import {
  DECISION_UNREAD,
  decisionUnknownWords,
  useProposalDecision,
} from "~/zerops/proposalRecord";
import { noteMcp } from "~/zerops/mcpTurnNotes";
import {
  mcpServerSignIns,
  mcpSignInWaits,
  type McpAgentSignIn,
  type McpSigner,
} from "../../mcp/mcpSignIns";
import { ToolSignInDialog } from "../../mcp/ToolSignInDialog";
import { useMcpServers } from "../../mcp/useMcpServers";
import { McpProposalCard } from "./McpProposalCard";
import {
  mcpAddInput,
  mcpAskFace,
  mcpKeyUpdate,
  mcpProgress,
  mcpProposalStatus,
  mcpProposalView,
  mcpTurnNote,
  type McpProposal,
  type McpProposalStatus,
} from "./mcpProposal.logic";
import { proposalStage } from "./proposal.logic";
import type { ProposalDecision } from "~/zerops/proposalRecord";

/** Draw the active proposal over its current state, with the actions its owner supplies. */
export function McpProposalCardContent({
  proposal,
  mateName,
  status,
  approveBlocked,
  agents,
  signIns,
  busy,
  ...card
}: Omit<ComponentProps<typeof McpProposalCard>, "askId" | "face" | "progress" | "view"> & {
  readonly proposal: McpProposal;
  readonly mateName: string;
  readonly status: McpProposalStatus;
  readonly approveBlocked: string | undefined;
  readonly agents: ReadonlyArray<ProviderDriverKind>;
  /** Each agent's sign-in as the Mate says it (`mcpServerSignIns`). */
  readonly signIns: ReadonlyArray<McpAgentSignIn>;
  readonly busy: boolean;
}) {
  const view = mcpProposalView({ proposal, mateName, status, approveBlocked, agents });
  const face = mcpAskFace({
    view,
    status,
    busy,
    title: proposal.params.server.title,
    signsIn:
      proposal.params.server.auth.kind === "oauth" ||
      proposal.params.server.auth.kind === "oauth-app",
    signInsTold: signIns.length > 0,
    keyed: proposal.params.credentials.length > 0,
    by: null,
    at: null,
  });
  return (
    <McpProposalCard
      {...card}
      askId={proposal.id}
      face={face}
      progress={mcpProgress(
        proposal,
        status,
        status.kind === "needs-sign-in" ? status.agent : null,
        signIns,
      )}
      view={view}
    />
  );
}

interface McpProposalHomeProps {
  readonly proposal: McpProposal;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  /** The conversation's agent: whose state the card carries, and who signs in. */
  readonly driver: string | null;
  readonly inTools?: boolean;
  /** The Tools view could not read the Mate: the card holds its actions. */
  readonly disabled?: boolean;
}

export function McpProposalCardContainer(props: McpProposalHomeProps) {
  const { proposal, environmentId } = props;
  const home = useZeropsEnvironmentProject(environmentId);
  const handle = useProposalDecision(proposal.id, home?.projectId, proposal.kind);
  const stage = proposalStage(handle.decision, handle.runningHere);
  const mate = useKnownMate(environmentId);
  const mateName = mate?.name ?? "Your Mate";
  const nameOf = usePersonNames(home?.orgId);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  // A declined card asks the Mate for nothing.
  if (stage === "declined") {
    const view = mcpProposalView({
      proposal,
      mateName,
      status: { kind: "declined" },
      approveBlocked: undefined,
      agents: [],
    });
    const decision = handle.decision;
    return (
      <McpProposalCard
        askId={proposal.id}
        face={mcpAskFace({
          view,
          status: { kind: "declined" },
          busy: false,
          title: proposal.params.server.title,
          signsIn: false,
          signInsTold: false,
          keyed: false,
          by: decision?.by === undefined ? null : (nameOf(decision.by) ?? null),
          at: decision === undefined ? null : formatDayAwareTimestamp(decision.at, timestampFormat),
        })}
        view={view}
      />
    );
  }
  return (
    <LiveMcpProposal
      {...props}
      handle={handle}
      homeKnown={home !== undefined}
      mateName={mateName}
      stage={stage}
    />
  );
}

function LiveMcpProposal(
  props: McpProposalHomeProps & {
    readonly handle: ReturnType<typeof useProposalDecision>;
    readonly homeKnown: boolean;
    readonly mateName: string;
    readonly stage: ReturnType<typeof proposalStage>;
  },
) {
  const { proposal, environmentId, handle, stage, mateName } = props;
  const name = proposal.params.server.name;
  const mcp = useMcpServers({ environmentId, threadId: props.threadId ?? undefined });
  const { list, error } = mcp.state;
  const driver = isProviderDriverKind(props.driver) ? props.driver : null;
  const status = mcpProposalStatus({
    proposal,
    stage,
    failure: handle.decision?.state === "failed" ? handle.decision.message : undefined,
    list,
    driver,
    logins: mcp.logins,
  });
  const signIns = mcpServerSignIns(list, name, driver, mcp.logins);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  /** The agent whose sign-in runs in this card's dialog. */
  const [signing, setSigning] = useState<McpSigner | null>(null);
  if (signing !== null && list !== null && !mcpSignInWaits(signIns, signing)) setSigning(null);

  // How it stands now, for the agent's next message: told only of a server added from here.
  useEffect(() => {
    if (list === null) return;
    const line = mcpTurnNote(proposal, list);
    if (line !== null) noteMcp(environmentId, { kind: "seen", name, line });
  }, [environmentId, list, name, proposal]);

  const approveBlocked = !props.homeKnown
    ? "Reading your organization…"
    : handle.unreachable
      ? "Reaching your organization's HQ…"
      : !handle.known
        ? decisionUnknownWords(handle)
        : list === null
          ? (error ?? `Reading ${mateName}'s MCP servers…`)
          : undefined;

  const viewer = useZeropsSessionOptional()?.user?.id;
  /** A decision made here, recorded as the person's. */
  const mine = (next: ProposalDecision): ProposalDecision =>
    viewer === undefined ? next : { ...next, by: viewer };

  const decide = useCallback(
    async (next: ProposalDecision): Promise<boolean> => {
      const refused = await handle.record(next);
      if (refused !== null) setRefusal(refused);
      return refused === null;
    },
    [handle],
  );

  const add = async (values: Readonly<Record<string, string>>) => {
    if (busy || stage !== "open" || approveBlocked !== undefined) return;
    const mapped = mcpAddInput(proposal, values, list?.agents ?? []);
    if ("refused" in mapped) {
      setRefusal(mapped.refused);
      return;
    }
    setRefusal(undefined);
    setBusy(true);
    try {
      // Nothing is written before HQ kept the approval: no card anywhere offers Add twice.
      if (!(await decide(mine({ state: "running", at: new Date().toISOString() })))) return;
      noteMcp(environmentId, { kind: "added", name });
      const result = await mcp.act({ kind: "add", input: mapped.input });
      await decide(
        mine(
          result.ok
            ? { state: "done", at: new Date().toISOString() }
            : { state: "failed", at: new Date().toISOString(), message: result.message },
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <McpProposalCardContent
        agents={list?.agents ?? []}
        approveBlocked={approveBlocked}
        onReadAgain={approveBlocked === DECISION_UNREAD ? handle.readAgain : undefined}
        busy={busy}
        disabled={props.disabled}
        inTools={props.inTools}
        mateName={mateName}
        onAdd={(values) => void add(values)}
        onChangeKey={async (values) => {
          const mapped = mcpKeyUpdate(proposal, values);
          if ("refused" in mapped) {
            setRefusal(mapped.refused);
            return false;
          }
          setRefusal(undefined);
          const result = await mcp.act({ kind: "update", name, values: mapped.values, keep: [] });
          if (!result.ok) setRefusal(result.message);
          return result.ok;
        }}
        onTryAgain={() => {
          setRefusal(undefined);
          void mcp.act({ kind: "reconnect", name }).then((result) => {
            if (!result.ok) setRefusal(result.message);
          });
        }}
        onDecline={() => void decide(mine({ state: "declined", at: new Date().toISOString() }))}
        onSignIn={(signer) => {
          if (signer !== null) setSigning(signer);
          else if (props.threadId !== null) {
            useConversationToolsStore
              .getState()
              .open(scopeThreadRef(environmentId, props.threadId), { server: name });
          }
        }}
        proposal={proposal}
        refusal={refusal}
        signIns={signIns}
        status={status}
      />
      {signing === null ? null : (
        <ToolSignInDialog
          act={mcp.act}
          agent={signing.agent}
          awaitSignIn={mcp.awaitSignIn}
          close={() => setSigning(null)}
          disabled={props.disabled === true}
          key={signing.instanceId}
          name={name}
          refresh={mcp.refresh}
          signIn={(server) => mcp.signIn(server, signing)}
        />
      )}
    </>
  );
}
