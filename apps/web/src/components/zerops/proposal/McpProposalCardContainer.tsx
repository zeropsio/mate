/**
 * A Mate's proposal to connect an MCP server, carried out as the person: Add writes it for every
 * agent the Mate runs, with the keys the person typed on the card. The conversation's Tools opens
 * the matching server when sign-in is needed. What the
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
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { NEED_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { use, useCallback, useEffect, useState, type ComponentProps } from "react";

import { useConversationToolsStore } from "~/conversationToolsStore";
import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { useProposalDecision } from "~/zerops/proposalRecord";
import { noteMcp } from "~/zerops/mcpTurnNotes";
import { useMcpServers } from "../../mcp/useMcpServers";
import { AskCardSighted, offerAsk, withdrawAsk } from "../../ask/askReveal";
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
  busy,
  ...card
}: Omit<ComponentProps<typeof McpProposalCard>, "askId" | "face" | "progress" | "view"> & {
  readonly proposal: McpProposal;
  readonly mateName: string;
  readonly status: McpProposalStatus;
  readonly approveBlocked: string | undefined;
  readonly agents: ReadonlyArray<ProviderDriverKind>;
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
  /** When the Mate proposed it, where its conversation says: the indicator orders it by it. */
  readonly askedAt?: string | undefined;
}

/** The conversation's key the card offers its ask under; `null` outside a conversation. */
const threadKeyOf = (environmentId: EnvironmentId, threadId: ThreadId | null): string | null =>
  threadId === null ? null : scopedThreadKey(scopeThreadRef(environmentId, threadId));

export function McpProposalCardContainer(props: McpProposalHomeProps) {
  const { proposal, environmentId } = props;
  const home = useZeropsEnvironmentProject(environmentId);
  const handle = useProposalDecision(proposal.id, home?.projectId, proposal.kind);
  const stage = proposalStage(handle.decision, handle.runningHere);
  const mate = useKnownMate(environmentId);
  const mateName = mate?.name ?? "Your Mate";
  const chief = mate?.chief === true;
  const nameOf = usePersonNames(home?.orgId);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const threadKey = threadKeyOf(environmentId, props.threadId);
  const declined = stage === "declined";
  useEffect(() => {
    if (declined && threadKey !== null) withdrawAsk(threadKey, proposal.id);
  }, [declined, proposal.id, threadKey]);
  // A declined card asks the Mate for nothing.
  if (declined) {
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
      chief={chief}
      mateName={mateName}
      stage={stage}
      threadKey={threadKey}
    />
  );
}

function LiveMcpProposal(
  props: McpProposalHomeProps & {
    readonly threadKey: string | null;
    readonly handle: ReturnType<typeof useProposalDecision>;
    readonly homeKnown: boolean;
    readonly chief: boolean;
    readonly mateName: string;
    readonly stage: ReturnType<typeof proposalStage>;
  },
) {
  const { proposal, environmentId, handle, stage, mateName, chief } = props;
  const name = proposal.params.server.name;
  const mcp = useMcpServers({ environmentId, threadId: props.threadId ?? undefined });
  const { list, error } = mcp.state;
  const status = mcpProposalStatus({
    proposal,
    stage,
    failure: handle.decision?.state === "failed" ? handle.decision.message : undefined,
    list,
    driver: isProviderDriverKind(props.driver) ? props.driver : null,
  });
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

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
        ? "Reading what was decided…"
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

  // It waits on the person while undecided, or while its agent waits for a sign-in: then the
  // indicator counts it, where this is the conversation's own card.
  const need =
    status.kind === "proposed"
      ? NEED_WORDS.add
      : status.kind === "needs-sign-in"
        ? NEED_WORDS.signIn
        : null;
  const sighted = use(AskCardSighted);
  const { threadKey, askedAt = "" } = props;
  const title = proposal.params.server.title;
  useEffect(() => {
    if (threadKey === null || !sighted) return;
    if (need === null) withdrawAsk(threadKey, proposal.id);
    else
      offerAsk(threadKey, { key: proposal.id, anchor: proposal.id, title, need, since: askedAt });
  }, [askedAt, need, proposal.id, sighted, threadKey, title]);

  return (
    <McpProposalCardContent
      agents={list?.agents ?? []}
      approveBlocked={approveBlocked}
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
      onSignIn={() => {
        if (props.threadId !== null) {
          useConversationToolsStore
            .getState()
            .open(scopeThreadRef(environmentId, props.threadId), { chief, server: name });
        }
      }}
      proposal={proposal}
      refusal={refusal}
      status={status}
    />
  );
}
