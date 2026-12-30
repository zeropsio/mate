/**
 * A reveal, carried out as the person: the value is found in its project's vault (read only once
 * they press) and read through the vault's own reveal with their access — Zerops' confirmation in
 * its window where it asks for one. HQ records that they revealed it (who, which key, when) before
 * it is shown; one HQ did not keep is not shown. Shown, the value lives in this component's memory
 * only, until it hides: never the store, browser storage, the conversation or the Mate, which is
 * told nothing. The first reveal is the proposal's approval in HQ's decision record, so a reload
 * and every device say to whom it was revealed and when.
 */
import {
  NOT_READ_VAULT,
  SLOW_AFTER_MS,
  initialStream,
  REVEAL_UNRECORDABLE,
  organizationMembers,
  projectOperator,
  projectsGrants,
  vaultAtom,
  type MembersRead,
  type ProjectGrantsRead,
} from "@t3tools/client-runtime/data";
import { placeKind, type PlaceKind } from "@t3tools/client-runtime/data/projections/place";
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type { EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { use, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import {
  DECISION_UNREAD,
  decisionUnknownWords,
  useProposalDecision,
} from "~/zerops/proposalRecord";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";
import { useVaultReveal } from "~/zerops/useVaultReveal";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { useHeldFor } from "~/zerops/useHeldFor";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { canShowSecret, watchSecret } from "../../ask/askSecret.logic";
import { KeptTimelineContext } from "../../chat/keptTimelineContext";
import { SUDO_REFUSAL, revealRefusalWords } from "../vault/vaultGroups.logic";
import { VaultStepUp } from "../vault/VaultStepUp";
import { RevealAskCard } from "./RevealAskCard";
import {
  isRoleRefusal,
  revealAskState,
  revealersOf,
  revealRule,
  revealTarget,
  type RevealAuthority,
  type RevealPhase,
} from "./reveal.logic";

const UNREAD_VAULT = Atom.make(NOT_READ_VAULT);
const UNDECIDED = Atom.make<boolean | undefined>(undefined);
const NO_PLACE_KIND = Atom.make<PlaceKind | null>(null);
const UNREAD_GRANTS = Atom.make<Readonly<Record<string, ProjectGrantsRead>>>({});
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

export function RevealAsk({
  proposal,
  environmentId,
}: {
  readonly proposal: Extract<ZeropsProposal, { kind: "env.reveal" }>;
  readonly environmentId: EnvironmentId;
}) {
  // The conversation's own project: the organization it reveals in, and where HQ keeps the record.
  const home = useZeropsEnvironmentProject(environmentId);
  const decisionHandle = useProposalDecision(proposal.id, home?.projectId, proposal.kind);
  const { decision, known, unreachable, record } = decisionHandle;
  const nameOf = usePersonNames(home?.orgId, "you");
  const viewer = useZeropsSessionOptional()?.user?.id;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const proposer = useKnownMate(environmentId);
  const reveal = useVaultReveal(home?.orgId ?? null);

  const [phase, setPhase] = useState<RevealPhase>({ kind: "idle" });
  const [value, setValue] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  // The project's vault is read once the person presses, and released once the value is out.
  const reading = phase.kind === "revealing" ? proposal.projectId : null;
  useDetailDemand("projectVariables", undefined, reading);
  useDetailDemand("serviceVariable", undefined, reading);
  const view = useAtomValue(reading === null ? UNREAD_VAULT : vaultAtom(reading));

  // Whether the viewer works in this project, from their own Zerops evidence.
  const target = useMemo(
    () => (home === undefined ? null : { orgId: home.orgId, projectId: proposal.projectId }),
    [home, proposal.projectId],
  );
  const operates = useProjection(projectOperator, target, UNDECIDED);
  const tier = useProjection(placeKind, target, NO_PLACE_KIND);
  // Someone else's to reveal: the viewer cannot work there, or Zerops refused their role.
  const others =
    target !== null && (operates === false || phase.kind === "refused") ? target : null;
  useDetailDemand("organizationMembers", undefined, others?.orgId ?? null);
  const members = useProjection(
    organizationMembers,
    others === null ? null : { orgId: others.orgId, clientId: others.orgId },
    UNREAD_MEMBERS,
  );
  const grants = useProjection(
    projectsGrants,
    others === null ? null : { orgId: others.orgId, projectIds: [others.projectId] },
    UNREAD_GRANTS,
  );
  const authority = useMemo<RevealAuthority>(
    () =>
      others === null
        ? { kind: "may" }
        : {
            kind: "others",
            rule: revealRule(proposal, tier),
            names: revealersOf(members.members, grants[others.projectId], others.projectId, viewer),
          },
    [grants, members.members, others, proposal, tier, viewer],
  );

  const blocked =
    home === undefined || reveal === undefined
      ? "Reading your organization…"
      : unreachable
        ? "Connecting to your organization…"
        : !known
          ? decisionUnknownWords(decisionHandle)
          : operates === undefined
            ? "Reading your project access…"
            : undefined;
  // A read under way, never one that failed: the press waits for it in place.
  const waits =
    home === undefined ||
    reveal === undefined ||
    (!unreachable && (known ? operates === undefined : !decisionHandle.unread));

  const hide = () => {
    setValue(null);
    setPhase({ kind: "idle" });
  };
  const visible = use(KeptTimelineContext)?.shown ?? true;
  const pending = useRef<ReturnType<typeof watchSecret> | null>(null);
  const approve = useEffectEvent(() => {
    if (decision !== undefined) return;
    void record({
      state: "running",
      at: new Date().toISOString(),
      ...(viewer === undefined ? {} : { by: viewer }),
    });
  });
  useLayoutEffect(() => {
    if (phase.kind !== "revealing" && phase.kind !== "shown") return;
    if (!visible || !canShowSecret(document)) {
      hide();
      return;
    }
    if (phase.kind === "shown") {
      approve();
      return;
    }
    const request = watchSecret(window, document, hide);
    pending.current = request;
    return request.stop;
  }, [phase.kind, visible]);
  useEffect(() => {
    const request = pending.current;
    if (phase.kind !== "revealing" || request === null || !request.check()) return;
    if (reveal === undefined) return;
    const found = revealTarget(view, proposal);
    if (found.kind === "reading") return;
    if (found.kind === "missing") {
      setPhase({ kind: "failed", words: found.words });
      return;
    }
    pending.current = null;
    void (async () => {
      const answer = await reveal({
        projectId: proposal.projectId,
        view,
        scope: found.scope,
        id: found.id,
      });
      if (!request.check()) return;
      if (!answer.ok) {
        const words = revealRefusalWords(answer.code);
        setPhase(
          answer.code === SUDO_REFUSAL
            ? { kind: "confirming" }
            : answer.code === REVEAL_UNRECORDABLE
              ? { kind: "stuck", words }
              : isRoleRefusal(answer.code)
                ? { kind: "refused", words }
                : { kind: "failed", words },
        );
        return;
      }
      setValue(answer.value);
      setPhase({ kind: "shown" });
    })();
  }, [phase.kind, proposal, reveal, view]);

  const slow = useHeldFor(phase.kind === "revealing", SLOW_AFTER_MS);
  const state = revealAskState({
    phase,
    slow,
    decision,
    by: decision?.by === undefined ? null : (nameOf(decision.by) ?? null),
    at: decision === undefined ? null : formatDayAwareTimestamp(decision.at, timestampFormat),
    authority,
  });
  return (
    <RevealAskCard
      blocked={blocked}
      waits={blocked !== undefined && waits}
      onReadAgain={blocked === DECISION_UNREAD ? decisionHandle.readAgain : undefined}
      confirm={
        <VaultStepUp
          onConfirmed={() => {
            setPhase({ kind: "revealing" });
          }}
        />
      }
      homeProjectId={home?.projectId ?? null}
      mateName={proposer?.name ?? "Your Mate"}
      mayReveal={authority.kind === "may"}
      mayRetry={phase.kind !== "stuck"}
      onHide={hide}
      onNotNow={() => {
        setRefusal(undefined);
        void record({
          state: "declined",
          at: new Date().toISOString(),
          ...(viewer === undefined ? {} : { by: viewer }),
        }).then((refused) => {
          if (refused !== null) setRefusal(refused);
        });
      }}
      onReveal={() => {
        if (blocked !== undefined || phase.kind === "revealing" || authority.kind !== "may") return;
        setRefusal(undefined);
        setPhase({ kind: "revealing" });
      }}
      proposal={proposal}
      refusal={refusal}
      state={state}
      tier={tier}
      value={value}
    />
  );
}
