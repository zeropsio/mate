/**
 * A Mate's proposal, carried out as the person. An approved restart, start or stop, a domain, an
 * access change (one change per person found among the organization's members, as an
 * application's People start it) and a message to another Mate or to the person's own Chief are
 * one start at HQ (`approve-proposal`): HQ writes the decision, carries the effect out on the
 * person's token — a message through its mailbox — and records how it ended, whatever becomes of
 * this tab, and every tab draws that record; its maker alone is offered Continue where it waits
 * for their sign-in. A value is the same one start, whose effect is the restarts of the services
 * that read it, then the vault panel's write from this tab: HQ sees the write at Zerops with the
 * tab closed, and takes the approval back where none came. What the person decided is kept at HQ by proposal id (`proposalRecord.ts`), so a
 * reload draws it as it was and no card offers Approve twice. A reveal is its own card
 * (`RevealAskContainer`), as is the release offer (`ProductionAskContainers`).
 */
import { useTimelineRowReading, useTimelineRowSettling } from "~/components/chat/timelineRowReads";
import {
  NOT_READ_PROJECTS,
  NOT_READ_VAULT,
  vaultAtom,
  vaultRestarts,
  type VaultRestarts,
  hqProjectPerson,
  projectOperator,
  initialStream,
  inventoryPlacementStatus,
  hqOperationOf,
  organizationMembers,
  PROPOSAL_EFFECT,
  proposalEffectMoved,
  proposalEffectOf,
  proposalOperationOf,
  type ProposalOperation,
  organizationProjects,
  projectsGrants,
  accountReadsAtom,
  shownHqProjectPeopleAtom,
  type HqProjectPeople,
  type MembersRead,
  type ProjectGrantsRead,
} from "@t3tools/client-runtime/data";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { placeKind, type PlaceKind } from "@t3tools/client-runtime/data/projections/place";
import type { HqOperation, HqProposalEffect } from "@t3tools/client-runtime/zerops/hq";
import {
  askedMateNames,
  type ZeropsOperation,
  type ZeropsProposal,
} from "@t3tools/client-runtime/zerops/model";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { createContext, use, useCallback, useEffect, useMemo, useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useOperationPresses } from "~/zerops/useOperationPresses";
import { useOpenMate } from "~/zerops/useOpenMate";
import { usePlacePage } from "~/zerops/usePlaceAddresses";
import { useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";
import { useKnownMate, useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { writesOf } from "~/zerops/vaultRestartsAtHq";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";
import {
  DECISION_UNREAD,
  decisionUnknownWords,
  useProposalDecision,
  useProposalOperationId,
  type ProposalDecision,
} from "~/zerops/proposalRecord";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { useOpenAddresses } from "~/components/zerops/addresses/openAddresses";
import { NO_ACCOUNT_LINE } from "../../settings/teamSettings.logic";
import { hqProjectsChanges } from "@t3tools/client-runtime/zerops/projectPeople";
import { useVaultWriter } from "../vault/VaultPanelContainer";
import { restartingWords } from "../vault/readerRestarts";
import { McpProposalCardContainer } from "./McpProposalCardContainer";
import { ReleaseOfferAsk } from "./ProductionAskContainers";
import { ProposalCard, type ProposalCardProps } from "./ProposalCard";
import { RevealAsk } from "./RevealAskContainer";
import { endProjectOperationIntent } from "../ZeropsOperationEnd.logic";
import {
  chiefAsk,
  chiefMessageTarget,
  domainProposalRecords,
  domainProposalState,
  envProposalWrite,
  proposalMessage,
  proposalRecipient,
  proposalCardStage,
  approvalFailureWords,
  ENV_SET_MAX_READERS,
  accessAskLines,
  accessPlanReading,
  accessProposalPlan,
  approveAuthority,
} from "./proposal.logic";
import { failureWords } from "@t3tools/shared/failureWords";

const UNKNOWN_PERSON = Atom.make<HqProjectPeople | undefined>(undefined);
const NO_EFFECT = Atom.make<HqOperation | undefined>(undefined);
const NO_OWN_EFFECT = Atom.make<ProposalOperation | undefined>(undefined);
const UNDECIDED = Atom.make<boolean | undefined>(undefined);
const NO_PLACE_KIND = Atom.make<PlaceKind | null>(null);

const UNREAD = Atom.make(NOT_READ_VAULT);

const UNREAD_MEMBERS = Atom.make<MembersRead>({
  fact: { kind: "unknown" },
  coverage: "unknown",
  stream: initialStream({ parent: null, mode: "sampled" }),
  link: null,
  members: [],
  status: "loading",
  settled: false,
  refused: false,
});

const UNREAD_PROJECTS = Atom.make(NOT_READ_PROJECTS);

const UNREAD_GRANTS = Atom.make<Readonly<Record<string, ProjectGrantsRead>>>({});

type PlacementsRead = ReturnType<typeof inventoryPlacementStatus.derive>;

const UNREAD_PLACEMENTS = Atom.make<PlacementsRead>({
  complete: false,
  live: false,
  reconnecting: false,
});

/** A scope's read can still answer: neither lost nor refused. */
const scopeAnswers = (scope: Pick<PlacementsRead, "downSince" | "unavailableReason">) =>
  scope.downSince === undefined && scope.unavailableReason === undefined;

/**
 * The newest release ask of the conversation the cards stand in, by its proposal id: an earlier
 * one says another took its place. `null` where the conversation holds none, or outside one.
 */
export const NewestReleaseAskContext = createContext<string | null>(null);

/** The card for an operation that proposes; nothing for any other. */
export function ProposalCardContainer({
  operation,
  environmentId,
  threadId = null,
  driver = null,
}: {
  readonly operation: ZeropsOperation;
  readonly environmentId: EnvironmentId | null;
  /** The conversation the card is in: whose agent an MCP server's sign-in is. */
  readonly threadId?: ThreadId | null;
  readonly driver?: string | null;
}) {
  const proposal = operation.proposal;
  const newestReleaseAsk = use(NewestReleaseAskContext);
  if (proposal === undefined || environmentId === null) return null;
  if (proposal.kind === "mcp.add") {
    return (
      <McpProposalCardContainer
        driver={driver}
        environmentId={environmentId}
        proposal={proposal}
        threadId={threadId}
      />
    );
  }
  // A reveal approves nothing to run: the person sees a value, on their screen only.
  if (proposal.kind === "env.reveal")
    return <RevealAsk environmentId={environmentId} proposal={proposal} />;
  // A release is never made from the card: it opens the review.
  if (proposal.kind === "release.offer")
    return (
      <ReleaseOfferAsk
        askedAt={operation.anchorAt}
        environmentId={environmentId}
        newerAsk={newestReleaseAsk !== null && newestReleaseAsk !== proposal.id}
        proposal={proposal}
      />
    );
  return <Proposal environmentId={environmentId} proposal={proposal} />;
}

function Proposal({
  proposal,
  environmentId,
}: {
  readonly proposal: Exclude<ZeropsProposal, { readonly kind: "mcp.add" | "release.offer" }>;
  readonly environmentId: EnvironmentId;
}) {
  // The conversation's own project: the organization every approval acts in, and where HQ keeps
  // what was decided of it.
  const home = useZeropsEnvironmentProject(environmentId);
  const openAddresses = useOpenAddresses();
  const person = useProjection(hqProjectPerson, home === undefined ? null : home, UNKNOWN_PERSON);
  const chief = chiefMessageTarget(person?.chief?.projectId);
  // The project HQ carries an approved effect out on, as navigation shows it there: a message's
  // named Mate's, any other effect's the one it acts on.
  const effectProjectId =
    proposal.kind === "mate.message"
      ? proposal.params.to.projectId
      : proposal.kind === "chief.message"
        ? chief.kind === "chief"
          ? chief.projectId
          : undefined
        : (proposal.projectId ?? home?.projectId);
  const effect = useProjection(
    proposalEffectOf,
    home === undefined || effectProjectId === undefined
      ? null
      : { orgId: home.orgId, projectId: effectProjectId },
    NO_EFFECT,
  );
  // The operation that is this proposal's own: what its Continue and End act on.
  const ownId = useProposalOperationId(proposal.id);
  const own = useProjection(
    proposalOperationOf,
    home === undefined || ownId === undefined ? null : { orgId: home.orgId, operationId: ownId },
    NO_OWN_EFFECT,
  );
  const decisionHandle = useProposalDecision(
    proposal.id,
    home?.projectId,
    proposal.kind,
    `${proposalEffectMoved(effect)}/${proposalEffectMoved(own?.operation)}`,
  );
  const {
    decision,
    known,
    sending,
    unreachable,
    record,
    approve: startApproval,
    readAgain,
  } = decisionHandle;
  // A value this tab writes once HQ took its approval.
  const [writing, setWriting] = useState(false);
  const stage = proposalCardStage({ decision, sending: sending || writing });
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  // Who decided it when: the card's settled line.
  const nameOf = usePersonNames(home?.orgId, "you");
  const viewer = useZeropsSessionOptional()?.user?.id;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  // HQ's operation waiting for its maker's fresh sign-in: theirs alone to continue.
  const waiting = stage === "running" ? hqOperationOf(own?.operation, PROPOSAL_EFFECT) : undefined;
  // Its Continue and End: one press each, said and held from the account's state of it.
  const waitingPresses = useOperationPresses(
    waiting?.kind === "waiting" && waiting.yours && home !== undefined && own !== undefined
      ? {
          kind: "continue-operation",
          orgId: home.orgId,
          id: waiting.id,
          projectId: own.projectId,
        }
      : undefined,
    waiting === undefined || own === undefined
      ? undefined
      : endProjectOperationIntent(waiting, home?.orgId, own.projectId),
    waiting?.kind === "waiting" ? waiting.press : undefined,
  );
  const onContinue = waitingPresses.continue?.press;
  const onEnd = waitingPresses.end?.press;
  const readOnlyChief = proposal.kind === "chief.message" && person?.chief?.mine !== true;
  // The card's own project, where an approval runs as the person who approves it.
  const target = useMemo(
    () =>
      home === undefined || proposal.projectId === undefined
        ? null
        : { orgId: home.orgId, projectId: proposal.projectId },
    [home, proposal.projectId],
  );
  const operatesHome = useProjection(projectOperator, home ?? null, UNDECIDED);
  // A message's asked Mate's project: who sends it must work there too (HQ's rule); any other
  // proposal's own project.
  const operatedPlace = useMemo(
    () =>
      home === undefined || proposal.kind !== "mate.message"
        ? target
        : { orgId: home.orgId, projectId: proposal.params.to.projectId },
    [home, proposal, target],
  );
  const operatesTarget = useProjection(projectOperator, operatedPlace, UNDECIDED);
  // Where it acts: the card's chip.
  const tier = useProjection(placeKind, target, NO_PLACE_KIND);
  const readOnlyReason = readOnlyChief
    ? person?.chief === undefined
      ? "Finding this Mate's Chief…"
      : "Only this Mate's person can ask their Chief."
    : approveAuthority(
        proposal,
        operatesHome,
        operatesTarget,
        proposal.kind === "mate.message"
          ? {
              operates: operatesTarget,
              project:
                askedMateNames(proposal.params.to).project ||
                `${proposal.params.to.mateName}'s project`,
            }
          : undefined,
      );
  const proposer = useKnownMate(environmentId);
  const directory = useZeropsMateDirectory();
  const recipient = useMemo(
    () =>
      proposal.kind === "mate.message"
        ? proposalRecipient(directory.values(), proposal.params.to)
        : undefined,
    [directory, proposal],
  );
  // A value's vault is read while the card offers to write it, and while the write waits to show.
  const vaultProjectId =
    proposal.kind === "env.set" && (stage === "open" || stage === "running")
      ? proposal.projectId
      : null;
  useDetailDemand("projectVariables", undefined, vaultProjectId);
  useDetailDemand("serviceVariable", undefined, vaultProjectId);
  useDetailDemand("process", "history", vaultProjectId);
  const view = useAtomValue(proposal.kind === "env.set" ? vaultAtom(proposal.projectId) : UNREAD);
  const vaultProject = useMemo(
    () =>
      home === undefined || proposal.kind !== "env.set"
        ? undefined
        : { orgId: home.orgId, projectId: proposal.projectId },
    [home, proposal],
  );
  const { run, write } = useVaultWriter(vaultProject, view);
  // A domain's project's addresses: what approving it puts in place besides it, then how far it
  // is from answering.
  const domainPlace = useMemo(
    () =>
      home === undefined || proposal.kind !== "domain.add" || stage === "declined"
        ? null
        : { orgId: home.orgId, projectId: proposal.projectId },
    [home, proposal, stage],
  );
  const place = usePlacePage(domainPlace);
  // Its records and their state come with the addresses: a conversation opening waits for them.
  useTimelineRowReading(domainPlace !== null && place.state === "reading");
  // An access change's people are found among the organization's members while its card offers it.
  const accessOrg =
    home === undefined || proposal.kind !== "access.set" || stage !== "open"
      ? null
      : { orgId: home.orgId, clientId: home.orgId };
  useDetailDemand("organizationMembers", undefined, accessOrg?.clientId ?? null);
  const members = useProjection(organizationMembers, accessOrg, UNREAD_MEMBERS);
  // The projects it may write — the organization's, never the Headquarters project — and whose
  // each Mate is, which HQ says once its placements are read: before that, nobody's is no answer.
  const roster = useProjection(organizationProjects, accessOrg?.orgId ?? null, UNREAD_PROJECTS);
  const placements = useProjection(
    inventoryPlacementStatus,
    accessOrg?.orgId ?? null,
    UNREAD_PLACEMENTS,
  );
  // What each person reaches on its projects today: each project's own row, held while it is read.
  const accessProjectKey =
    accessOrg === null || proposal.kind !== "access.set"
      ? ""
      : proposal.params.projects.map(({ id }) => id).join(",");
  const demandDetail = useAtomValue(accountReadsAtom)?.demandDetail;
  useEffect(() => {
    if (demandDetail === undefined || accessProjectKey === "") return;
    const releases = accessProjectKey
      .split(",")
      .map((ownerId) => demandDetail({ family: "project", listing: "project", ownerId }));
    return () => {
      for (const release of releases) release();
    };
  }, [demandDetail, accessProjectKey]);
  const grants = useProjection(
    projectsGrants,
    accessOrg === null || accessProjectKey === ""
      ? null
      : { orgId: accessOrg.orgId, projectIds: accessProjectKey.split(",") },
    UNREAD_GRANTS,
  );
  const projectPeople = useAtomValue(shownHqProjectPeopleAtom);
  const accessPlan = useMemo(
    () =>
      proposal.kind !== "access.set"
        ? null
        : accessProposalPlan({
            proposal,
            members: { known: members.fact.kind === "known", list: members.members },
            owners: Object.fromEntries(
              proposal.params.projects.map(({ id }) => {
                const people = projectPeople[id];
                return [
                  id,
                  !placements.complete
                    ? undefined
                    : people?.owned === true
                      ? people.owner?.userId
                      : null,
                ];
              }),
            ),
            projects: roster.complete
              ? new Map(roster.projects.map(({ id, name }) => [id, name]))
              : undefined,
            grants,
          }),
    [grants, members, placements.complete, projectPeople, proposal, roster],
  );
  // Its lines come with what it reads of the organization: a conversation opening waits for them,
  // briefly, while its card offers it and the read it is held for is under way. A card decided
  // reads nothing, and held every open of its conversation for the whole wait.
  const accessReading =
    accessOrg !== null &&
    accessPlanReading(accessPlan, {
      members: members.status === "loading",
      projects: roster.read === "reading" && scopeAnswers(roster),
      owners: !placements.complete && scopeAnswers(placements),
    });
  useTimelineRowSettling(accessReading);
  const openMate = useOpenMate();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const envWrite = proposal.kind === "env.set" ? envProposalWrite(view, proposal) : null;
  // What setting it restarts, read off the vault before the write: the running services that read
  // it and the ones zcp named, once each; the readers that run nothing now are named instead.
  // zcp's names (running then or not) are held to each service's status now.
  const envRestarts = useMemo((): VaultRestarts | null => {
    if (proposal.kind !== "env.set" || envWrite === null || "refused" in envWrite) return null;
    const named = [
      ...(proposal.params.restart ?? []),
      ...(proposal.params.notRunning ?? []).map((hostname) => ({
        serviceId: view.scopes.find((scope) => scope.hostname === hostname)?.id ?? hostname,
        hostname,
      })),
    ];
    return vaultRestarts(view, [envWrite], named);
  }, [envWrite, proposal, view]);
  // The restarts an approval from this tab sent to HQ: what the card says restarts while HQ runs them.
  const [sentPlan, setSentPlan] = useState<VaultRestarts | null>(null);
  const approveBlocked =
    home === undefined
      ? "Reading your organization…"
      : unreachable
        ? "Reaching your organization's HQ…"
        : !known
          ? decisionUnknownWords(decisionHandle)
          : proposal.kind === "chief.message" && chief.kind === "unknown"
            ? "Finding this Mate's Chief…"
            : envWrite !== null && "refused" in envWrite
              ? envWrite.refused
              : envRestarts !== null && envRestarts.restart.length > ENV_SET_MAX_READERS
                ? `More than ${ENV_SET_MAX_READERS} services read ${proposal.kind === "env.set" ? proposal.params.key : "it"}: set it in the Vault, which restarts them in parts.`
                : proposal.kind === "domain.add" && place.state === "reading"
                  ? "Reading the project's addresses…"
                  : proposal.kind === "domain.add" && place.state === "failed"
                    ? `You can't see ${proposal.projectName ?? "this project"}'s addresses.`
                    : accessPlan?.kind === "held"
                      ? accessPlan.words
                      : undefined;
  // A read under way, never one that failed or was refused: the press waits for it in place.
  const approveWaits =
    home === undefined ||
    (!unreachable &&
      (known
        ? (proposal.kind === "chief.message" && chief.kind === "unknown") ||
          (envWrite !== null && "refused" in envWrite && view.status === "unread") ||
          (proposal.kind === "domain.add" && place.state === "reading") ||
          accessReading
        : !decisionHandle.unread));

  /** A decision made here, recorded as the person's. */
  const mine = useCallback(
    (next: ProposalDecision): ProposalDecision =>
      viewer === undefined ? next : { ...next, by: viewer },
    [viewer],
  );
  /**
   * An approved value's restarts as the card says them while HQ runs them: those this tab sent,
   * else, in another tab or after a reload, those the vault names now. Until HQ saw the value
   * written, its operation holds no project and nothing restarts.
   */
  const envRestartPhase = (): ProposalCardProps["restartPhase"] => {
    if (proposal.kind !== "env.set" || stage !== "running" || writing) return undefined;
    if (sentPlan === null && own === undefined) return undefined;
    const plan = sentPlan ?? envRestarts;
    if (plan === null || plan.restart.length === 0) return undefined;
    return { kind: "restarting", words: restartingWords(plan.restart) };
  };

  /** Records the person's decision at HQ: false, saying why, where HQ did not keep it. */
  const decide = async (next: ProposalDecision): Promise<boolean> => {
    setRefusal(undefined);
    const refused = await record(mine(next));
    if (refused !== null) setRefusal(refused);
    return refused === null;
  };

  /** The reviewed effect HQ carries out, with its operation's id; why not where there is none. */
  const approvalOf = ():
    | { readonly id: string; readonly effect: HqProposalEffect }
    | { readonly refused: string }
    | null => {
    switch (proposal.kind) {
      case "service.restart":
      case "service.start":
      case "service.stop":
        return {
          id: randomUUID(),
          effect: {
            kind: proposal.kind,
            projectId: proposal.projectId,
            serviceId: proposal.serviceId,
          },
        };
      case "domain.add":
        return {
          id: randomUUID(),
          effect: {
            kind: "domain.add",
            projectId: proposal.projectId,
            serviceId: proposal.serviceId,
            domains: proposal.params.domains,
            port: proposal.params.port,
          },
        };
      case "access.set": {
        if (accessPlan?.kind !== "ready") return { refused: "Nobody to give access to." };
        const changes = hqProjectsChanges(accessPlan.changes, members.members);
        if (changes === null) return { refused: NO_ACCOUNT_LINE };
        const started = changes.map((change) => ({ id: randomUUID(), change }));
        // The approval's operation is one of its changes': HQ runs one per person.
        return { id: started[0]!.id, effect: { kind: "access.set", changes: started } };
      }
      case "mate.message":
        return {
          // The message HQ sends takes this id, and the Mate finds the conversation that asked by the
          // proposal its call made (`engine/read/askedIn.ts`): the answer comes back there.
          id: proposal.id,
          effect: {
            kind: "mate.message",
            toProjectId: proposal.params.to.projectId,
            words: proposalMessage(proposal.params),
          },
        };
      case "chief.message":
        if (chief.kind !== "chief") return { refused: "You have no Chief to ask." };
        return {
          id: randomUUID(),
          effect: {
            kind: "chief.message",
            toProjectId: chief.projectId,
            words: chiefAsk(proposal.params, {
              mateName: proposer?.name ?? "Your Mate",
              projectName: proposal.projectName ?? "its project",
            }),
          },
        };
      default:
        // A value is written from this tab once its approval stands (`approveValue`).
        return null;
    }
  };

  /**
   * A value's approval started at HQ, then the value written from this tab: HQ restarts the
   * services that read it once Zerops holds it, and records how that ended. A write Zerops refused
   * is told to HQ, which takes the approval back: the card opens again, saying why.
   */
  const approveValue = async () => {
    if (
      home === undefined ||
      proposal.kind !== "env.set" ||
      envWrite === null ||
      "refused" in envWrite
    )
      return;
    const plan = envRestarts ?? { restart: [], notRunning: [], deploying: [] };
    const id = randomUUID();
    const marked = (kind: "mark-restarts-written" | "mark-restarts-unwritten") =>
      void run({ kind, orgId: home.orgId, projectId: proposal.projectId, id });
    setWriting(true);
    try {
      const refused = await startApproval(id, {
        kind: "env.set",
        projectId: proposal.projectId,
        serviceIds: plan.restart.map((service) => service.serviceId),
        writes: writesOf(envWrite.scope),
        keys: [envWrite.write.key],
      });
      if (refused !== null) {
        setRefusal(refused.words);
        return;
      }
      const { outcome, change } = await write(envWrite.scope, envWrite.write);
      if (!outcome.ok) {
        setRefusal(outcome.message ?? "Zerops did not write it.");
        // Not known to be refused: HQ looks for the write at Zerops itself.
        if (outcome.unsure !== true) marked("mark-restarts-unwritten");
        return;
      }
      marked("mark-restarts-written");
      // The project's own Mate hears of it with its next message, as of a write in its panel.
      if (change !== null) recordVaultWrite(proposal.projectId, change);
      setSentPlan(plan);
    } finally {
      setWriting(false);
    }
  };

  const approve = async () => {
    if (
      readOnlyChief ||
      (proposal.kind === "chief.message" && chief.kind !== "chief") ||
      busy ||
      stage !== "open" ||
      home === undefined ||
      approveBlocked !== undefined
    )
      return;
    setBusy(true);
    setRefusal(undefined);
    try {
      const approval = approvalOf();
      if (approval === null) {
        await approveValue();
        return;
      }
      if ("refused" in approval) {
        setRefusal(approval.refused);
        return;
      }
      // One start: HQ records the decision and the end, the card draws them.
      const refused = await startApproval(approval.id, approval.effect);
      if (refused !== null) setRefusal(refused.words);
    } catch (cause) {
      setRefusal(failureWords(cause, "It could not be carried out."));
    } finally {
      setBusy(false);
    }
  };

  const restartPhase = envRestartPhase();
  return (
    <ProposalCard
      approveBlocked={approveBlocked}
      approveWaits={approveBlocked !== undefined && approveWaits}
      onReadAgain={approveBlocked === DECISION_UNREAD ? readAgain : undefined}
      domainState={
        proposal.kind === "domain.add" ? domainProposalState(place, proposal) : undefined
      }
      domainRecords={
        proposal.kind === "domain.add" ? domainProposalRecords(place, proposal) : undefined
      }
      onOpenAddresses={
        proposal.kind === "domain.add" && domainPlace !== null
          ? () => openAddresses({ projectId: domainPlace.projectId })
          : undefined
      }
      access={
        proposal.kind !== "access.set"
          ? undefined
          : accessPlan?.kind === "ready"
            ? { lines: accessPlan.lines, dropped: accessPlan.dropped }
            : { lines: accessAskLines(proposal), dropped: [] }
      }
      chiefTarget={proposal.kind === "chief.message" ? chief : undefined}
      decidedAt={
        decision === undefined ? null : formatDayAwareTimestamp(decision.at, timestampFormat)
      }
      decidedBy={decision?.by === undefined ? null : (nameOf(decision.by) ?? null)}
      doneWords={decision?.state === "done" ? decision.words : undefined}
      restarts={
        envRestarts === null
          ? undefined
          : {
              restart: envRestarts.restart.map((each) => each.hostname),
              notRunning: envRestarts.notRunning.map((each) => each.hostname),
            }
      }
      restartPhase={restartPhase}
      homeProjectId={home?.projectId ?? null}
      readOnlyReason={readOnlyReason}
      failure={
        decision?.state === "failed" ? approvalFailureWords(proposal, decision.message) : undefined
      }
      mateName={proposer?.name ?? "Your Mate"}
      onApprove={() => void approve()}
      onContinue={onContinue}
      onEnd={onEnd}
      waiting={waitingPresses}
      continuePress={waiting?.kind === "waiting" ? waiting.press : undefined}
      onDecline={() => void decide({ state: "declined", at: new Date().toISOString() })}
      declines={proposal.kind === "mate.message" && !readOnlyChief && operatesHome !== false}
      onOpenRecipient={
        proposal.kind === "mate.message"
          ? () => openMate({ projectId: proposal.params.to.projectId })
          : proposal.kind === "chief.message" && chief.kind === "chief"
            ? () => openMate({ projectId: chief.projectId })
            : undefined
      }
      onSetUpChief={
        proposal.kind === "chief.message" && chief.kind === "none" && !readOnlyChief
          ? () => void navigate({ to: "/chief" })
          : undefined
      }
      proposal={proposal}
      recipient={recipient}
      refusal={refusal}
      stage={stage}
      tier={tier}
    />
  );
}
