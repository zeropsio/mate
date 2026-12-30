import { useAtomValue } from "@effect/atom-react";
import { hqMateOverviewAtom } from "@t3tools/client-runtime/data";
import { zeropsAgentAuthView } from "@t3tools/client-runtime/zerops/agentLogin";
import { recordedAgentSignIns } from "@t3tools/client-runtime/zerops/mateSignIn";
import {
  agentIdForDriverKind,
  agentIdForProviderInstance,
  isZeropsAgentId,
  type EnvironmentId,
} from "@t3tools/contracts";
import { mateSigners } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";

import type { ReactNode } from "react";

import { PageRows } from "~/components/settingsNext/pageRows";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { useThreadShell } from "~/state/entities";
import { useEnvironment } from "~/state/environments";
import { useAtomCommand } from "~/state/use-atom-command";
import { zeropsCommands } from "~/state/zeropsCommands";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { useAgentLoginCancel } from "~/zerops/useAgentLoginCancel";
import { useAgentSignOut } from "~/zerops/useAgentSignOut";
import { useMateClaim } from "~/zerops/useMateClaim";
import { useMateLogins } from "~/zerops/useMateLogins";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";

import { useAgentLimitClock, agentUsageLimitLines } from "../chat/agentUsageLimit";
import { accountLeft } from "./accounts/AccountRow";
import { AgentSettingsRow } from "./AgentSettingsRow";
import { OpenCodeAgentKeys, useOpenCodeKeyed } from "./OpenCodeAgentKeys";
import { ZeropsAgentAuthCard, type AgentSettingsActions } from "./ZeropsAgentAuthCard";
import { recordedAgentRows } from "./ZeropsAgentAuthCard.logic";
import { claimThenSignIn } from "./ZeropsAgentSignIn.logic";

/**
 * Rows a Mate's Agents page holds while it is read: an account, and the agents not signed in (Codex,
 * Antigravity, Grok, OpenCode).
 */
const ARRIVING_ROWS = 5;

const NO_SIGNERS = Atom.make<ReturnType<typeof mateSigners.derive>>(undefined);
const EMPTY = Atom.make(() => undefined);

/**
 * What is left of the account the Mate's own conversation runs on ("38% left this week"): its
 * Agents door says it. None while its conversation, its agent or its quota is not read.
 */
export function useMateAgentLeft(
  environmentId: EnvironmentId | null,
  projectId: string,
): string | undefined {
  const environment = useEnvironment(environmentId);
  const mainId = useAtomValue(hqMateOverviewAtom(projectId), (answer) => answer?.main?.id);
  const main = useThreadShell(
    environmentId === null || mainId === undefined ? null : { environmentId, threadId: mainId },
  );
  const clock = useAgentLimitClock();
  const instance = main?.modelSelection.instanceId;
  const provider = environment?.serverConfig?.providers.find(
    ({ instanceId }) => instanceId === instance,
  );
  return provider === undefined ? undefined : accountLeft(provider.usageLimits, clock)?.words;
}

/**
 * A Mate's Agents page: its line with Add an account, its agents' accounts and the agents not signed
 * in. Hooks are scoped to this Mate. An HQ digest can name a signer before its own feed answers.
 */
export function ZeropsAgentSettings({
  environmentId,
  mateName,
  projectId,
  orgId,
  writable,
  signInDemanded = false,
  openAgentSignIn,
  face,
  top,
}: {
  readonly environmentId: EnvironmentId | null;
  /** The Mate's name, which its agent rows name among who runs on each. */
  readonly mateName?: string | undefined;
  readonly projectId?: string | undefined;
  readonly orgId?: string | undefined;
  readonly writable: boolean;
  readonly signInDemanded?: boolean;
  readonly openAgentSignIn: AgentSettingsActions["signIn"];
  /** The Mate's face, on the account its conversation runs on. */
  readonly face?: ReactNode;
  /** The page's line, with its press. */
  readonly top: (press: ReactNode) => ReactNode;
}) {
  const auth = useZeropsAgentAuth(environmentId);
  // Keep the raw credential evidence here. The send gate and sign-in dialog treat an unrecorded
  // credential as signed out, while this row can say why it is unusable.
  const authView = zeropsAgentAuthView(auth, { includeUnrecorded: true });
  const snapshot = authView.snapshot?.available === true ? authView.snapshot : null;
  const environment = useEnvironment(environmentId);
  const capabilities = environment?.serverConfig?.environment?.capabilities;
  // Its first connection is under way: the rows it will show hold their place, so nothing below moves
  // when they arrive (a Mate's page was 300 px shorter for its first half second).
  const arriving =
    environment?.connection.phase === "available" || environment?.connection.phase === "connecting";
  const available =
    environment?.connection.phase === "connected" &&
    auth?.state === "known" &&
    auth.freshness.kind === "live";
  const viewer = useZeropsSessionOptional()?.user?.id;
  const nameOf = usePersonNames(orgId);
  const cancel = useAgentLoginCancel(environmentId);
  const signOut = useAgentSignOut(environmentId);
  const checkAuth = useAtomCommand(zeropsCommands.agentAuthCheck, "zerops agent auth check");
  const digest = useAtomValue(
    projectId === undefined ? EMPTY : hqMateOverviewAtom(projectId),
    (answer) => (snapshot === null ? answer?.logins : undefined),
  );
  const signersOrgId = useAccountOrgId();
  const signers = useProjection(
    mateSigners,
    signersOrgId === null || projectId === undefined
      ? null
      : { orgId: signersOrgId, projectId: projectId },
    NO_SIGNERS,
  );
  const mainId = useAtomValue(
    projectId === undefined ? EMPTY : hqMateOverviewAtom(projectId),
    (answer) => answer?.main?.id,
  );
  const main = useThreadShell(
    environmentId === null || mainId === undefined ? null : { environmentId, threadId: mainId },
  );
  const mainInstance = main?.modelSelection.instanceId;
  // The Mate itself runs on an agent too: its row names it with the crewmates.
  const logins = useMateLogins(
    environmentId,
    mateName === undefined || mainInstance === undefined
      ? null
      : { name: mateName, instanceId: mainInstance },
  );
  const preferred =
    agentIdForDriverKind(
      environment?.serverConfig?.providers.find(({ instanceId }) => instanceId === mainInstance)
        ?.driver,
    ) ?? agentIdForProviderInstance(mainInstance);
  const claim = useMateClaim(
    orgId === undefined || projectId === undefined ? null : { orgId, projectId },
  );
  const limitClock = useAgentLimitClock();
  const activity = projectId === undefined ? EMPTY : mateActivityAtom(projectId);
  const limitedProvider = useAtomValue(activity, (answer) => answer?.limitProvider);
  const pausedUntil = useAtomValue(activity, (answer) => answer?.pausedUntil);
  const providerName = limitedProvider?.toLowerCase();
  const limitedAgent = isZeropsAgentId(providerName)
    ? providerName
    : providerName === "claude" || providerName === "claude code"
      ? "claude-code"
      : agentIdForDriverKind(limitedProvider);
  // Each agent at its usage limit says so, its reset in the reader's own time.
  const usageLimit = agentUsageLimitLines(
    environment?.serverConfig?.providers ?? [],
    limitedAgent === undefined || pausedUntil === undefined
      ? undefined
      : { agent: limitedAgent, until: new Date(pausedUntil).toISOString() },
    limitClock,
  );
  const actions: AgentSettingsActions | undefined =
    writable && environmentId !== null
      ? {
          available,
          signIn: openAgentSignIn,
          cancel,
          recheck: (agentId, loginId) => {
            void checkAuth({
              environmentId,
              input: { agentId, ...(loginId === undefined ? {} : { loginId }) },
            });
          },
          signOut: capabilities?.agentSignOut === true ? signOut.signOut : undefined,
          signOutStatus: signOut.statusFor,
          addLogin:
            capabilities?.mateLogins === true
              ? async (input) => {
                  // An API key's add is its sign-in: it claims a Mate that names no owner, as an account's does.
                  const id = await new Promise<string | undefined>((resolve) => {
                    void claimThenSignIn({
                      claim: input.kind === "apiKey" ? claim : null,
                      start: () => resolve(logins.add(input)),
                    });
                  });
                  if (id === undefined) return false;
                  if (input.kind === "subscription") openAgentSignIn(input.agent, id);
                  return true;
                }
              : undefined,
          addLoginError: logins.addError,
          signOutLogin: capabilities?.agentSignOut === true ? logins.signOut : undefined,
          removeLogin: capabilities?.mateLogins === true ? logins.remove : undefined,
          loginStatus: logins.statusFor,
        }
      : undefined;
  const openCodeInstalled = environment?.serverConfig?.providers.some(
    (provider) => provider.driver === "opencode" && provider.installed,
  );
  const keyed = useOpenCodeKeyed(environmentId);
  const openCode =
    environmentId === null || openCodeInstalled !== true
      ? undefined
      : {
          keyed,
          rows: (
            <OpenCodeAgentKeys
              runsOn={logins.runsOn}
              environmentId={environmentId}
              writable={writable}
            />
          ),
        };

  if (snapshot !== null)
    return (
      <ZeropsAgentAuthCard
        accounts={{
          providers: environment?.serverConfig?.providers ?? [],
          working: mainInstance,
          face,
        }}
        snapshot={snapshot}
        logins={logins.rowsOf(snapshot)}
        viewer={viewer}
        nameOf={nameOf}
        actions={actions}
        signInDemanded={signInDemanded}
        conversationAgentId={preferred}
        usageLimit={usageLimit}
        openCode={openCode}
        top={top}
      />
    );
  const recorded = recordedAgentRows(recordedAgentSignIns(digest, signers), viewer, nameOf);
  const unknown = authView.unknown;
  return (
    <>
      {top(null)}
      {recorded.length === 0 && unknown === null && openCode === undefined ? null : (
        <PageRows aria-busy={auth?.state === "reading" || arriving ? "true" : undefined}>
          {recorded.map(({ id, line }) => (
            <AgentSettingsRow key={id} agentId={id} line={line} />
          ))}
          {recorded.length === 0 &&
            unknown !== null &&
            (auth?.state === "reading" || arriving ? (
              <div role="status" aria-label={unknown.text}>
                {Array.from({ length: ARRIVING_ROWS }, (_, index) => (
                  <div aria-hidden="true" className="flex h-14 items-center gap-3 px-5" key={index}>
                    <Skeleton className="size-8" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                ))}
              </div>
            ) : (
              <Text className="px-5 py-2" render={<p />} variant="description">
                {unknown.text}
              </Text>
            ))}
          {openCode?.rows}
        </PageRows>
      )}
    </>
  );
}
