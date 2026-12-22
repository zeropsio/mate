/**
 * A Mate's proposal to connect an MCP server, carried out as the person: Add writes it for every
 * agent the Mate runs, with the keys the person typed on the card. Sign in for an agent the Mate
 * names opens that agent's sign-in here; for the conversation's agent alone (a Mate that names
 * none), the conversation's Tools opens the matching server. What the
 * person decided is kept at HQ by proposal id (`proposalRecord.ts`); how the server stands comes
 * from the Mate's server list, so a reload draws it as it stands. Added from here, it names its
 * proposal: the Mate carries the Add to its end whatever becomes of this tab and keeps how it ended,
 * and tells the conversation that proposed it once its agent can use it.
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
  canAdd,
  mcpAddedInPart,
  mcpAddInput,
  mcpAskFace,
  mcpKeyUpdate,
  mcpProgress,
  mcpProposalStatus,
  mcpProposalView,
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
      progress={mcpProgress(proposal, status, mateName, signIns)}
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
  const nameOf = usePersonNames(home?.orgId, "you");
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

/** How long after its approval an Add is surely at the Mate, if it left the tab at all. */
const ADD_REACHES_MS = 5_000;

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
  // The Mate keeps each Add and how it ended; its list answers once an Add running now has ended.
  const keepsAdds = list?.adds !== undefined;
  const { refresh } = mcp;
  /** The approval HQ holds with no end: the Mate's list, read since, says what became of it. */
  const approvedAt = handle.decision?.state === "running" ? handle.decision.at : null;
  const [readFor, setReadFor] = useState<string | null>(null);
  useEffect(() => {
    if (!keepsAdds || approvedAt === null || readFor === approvedAt) return;
    // Another screen may hear of the approval before the Mate has its Add.
    // At most that long, whatever the clock that wrote the approval says.
    const left = Date.parse(approvedAt) + ADD_REACHES_MS - Date.now();
    const wait = Math.min(ADD_REACHES_MS, Math.max(0, left));
    const timer = window.setTimeout(() => {
      refresh();
      setReadFor(approvedAt);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [approvedAt, keepsAdds, readFor, refresh]);
  // Once that read answered, a later read of the same list takes nothing back.
  const [answeredFor, setAnsweredFor] = useState<string | null>(null);
  const answered =
    approvedAt !== null && readFor === approvedAt && !mcp.state.busy && mcp.state.error === null;
  if (answered && answeredFor !== approvedAt) setAnsweredFor(approvedAt);
  const [busy, setBusy] = useState(false);
  const status = mcpProposalStatus({
    proposal,
    stage,
    failure: handle.decision?.state === "failed" ? handle.decision.message : undefined,
    list,
    readSince: approvedAt !== null && answeredFor === approvedAt && !busy,
    driver,
    logins: mcp.logins,
  });
  const signIns = mcpServerSignIns(list, name, driver, mcp.logins);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** The agent whose sign-in runs in this card's dialog. */
  const [signing, setSigning] = useState<McpSigner | null>(null);
  if (signing !== null && list !== null && !mcpSignInWaits(signIns, signing)) setSigning(null);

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
    if (busy || !canAdd(status) || approveBlocked !== undefined) return;
    const mapped = mcpAddInput(proposal, values, list?.agents ?? []);
    if ("refused" in mapped) {
      setRefusal(mapped.refused);
      return;
    }
    setRefusal(undefined);
    setBusy(true);
    try {
      if (keepsAdds) {
        // Both leave with the press: the Mate carries the Add to its end, HQ shows it approved.
        if (handle.decision === undefined) {
          void handle.record(mine({ state: "running", at: new Date().toISOString() }));
        }
        const result = await mcp.act({
          kind: "add",
          input: { ...mapped.input, proposal: proposal.id },
        });
        if (!result.ok) setRefusal(result.message);
        return;
      }
      // An older Mate keeps no Add, so its card's end is written from here (REMOVE once no Mate
      // answers its list without `adds`). Nothing is written before HQ kept the approval: no card
      // anywhere offers Add twice.
      if (!(await decide(mine({ state: "running", at: new Date().toISOString() })))) return;
      const result = await mcp.act({
        kind: "add",
        input: { ...mapped.input, proposal: proposal.id },
      });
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
        // A failed Add says why in the card's own line.
        refusal={
          status.kind === "add-failed" ? undefined : (refusal ?? mcpAddedInPart(proposal, list))
        }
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
