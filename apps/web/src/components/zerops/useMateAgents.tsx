import { mateLoginRows } from "@t3tools/client-runtime/zerops/logins";
import { zeropsAgentAuthView } from "@t3tools/client-runtime/zerops/agentLogin";
import type {
  CrewSnapshot,
  EnvironmentId,
  ScopedThreadRef,
  ZeropsAgentId,
} from "@t3tools/contracts";
import { useMemo, useState } from "react";

import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { useEnvironment } from "~/state/environments";
import { useAtomCommand } from "~/state/use-atom-command";
import { zeropsCommands } from "~/state/zeropsCommands";
import { automatedAgentsLine } from "~/zerops/automatedMate.logic";
import { useAgentLoginCancel } from "~/zerops/useAgentLoginCancel";
import { useAgentSignOut } from "~/zerops/useAgentSignOut";
import { useAutomatedKey } from "~/zerops/useAutomationSettings";
import { useMateLogins } from "~/zerops/useMateLogins";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { OpenCodeAgentKeys } from "./OpenCodeAgentKeys";
import { ZeropsAgentAuthCard } from "./ZeropsAgentAuthCard";
import { ZeropsAgentSignInDialog } from "./ZeropsAgentSignIn";

/** The same agent controls in the Mate's home card and its Settings. The dialogs stay mounted
 * outside whichever card or tray holds the rows. */
export function useMateAgents({
  environmentId,
  threadRef,
  mate,
  crew,
  density,
  signInDemanded,
  conversationAgentId,
}: {
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly mate: { readonly name: string; readonly automated?: boolean | undefined } | undefined;
  readonly crew: CrewSnapshot | null;
  readonly density: "card" | "compact";
  readonly signInDemanded?: boolean | undefined;
  readonly conversationAgentId?: ZeropsAgentId | undefined;
}) {
  const read = useZeropsAgentAuth(environmentId);
  const { snapshot, unknown } = useMemo(() => zeropsAgentAuthView(read), [read]);
  const capabilities = useEnvironment(environmentId)?.serverConfig?.environment?.capabilities;
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const cancelLogin = useAgentLoginCancel(environmentId);
  const checkAuth = useAtomCommand(zeropsCommands.agentAuthCheck, "zerops agent auth check");
  const agentSignOut = useAgentSignOut(environmentId);
  const mateLogins = useMateLogins(environmentId);
  const mateProject = useZeropsEnvironmentProject(environmentId);
  const loginSignerName = useHqPersonNames(mateProject?.orgId);
  const automatedKey = useAutomatedKey();

  const logins = mateLoginRows(snapshot, crew);
  const [authorizationAgentId, setAuthorizationAgentId] = useState<ZeropsAgentId | null>(null);
  const authorizationAgent = snapshot?.agents.find(
    (agent) => agent.agentId === authorizationAgentId,
  );
  const [authorizationLoginId, setAuthorizationLoginId] = useState<string | null>(null);
  const authorizationLogin = logins.find(
    (login) => !login.default && login.id === authorizationLoginId,
  );

  const dialogs = (
    <>
      {authorizationAgent === undefined ? null : (
        <ZeropsAgentSignInDialog
          agentId={authorizationAgent.agentId}
          environmentId={environmentId}
          mateName={mate?.name ?? null}
          onClose={() => setAuthorizationAgentId(null)}
          threadRef={threadRef}
        />
      )}
      {authorizationLogin === undefined ? null : (
        <ZeropsAgentSignInDialog
          agentId={authorizationLogin.agent}
          environmentId={environmentId}
          login={{
            id: authorizationLogin.id,
            agentId: authorizationLogin.agent,
            title: authorizationLogin.title,
            login: authorizationLogin.login,
          }}
          mateName={mate?.name ?? null}
          onClose={() => setAuthorizationLoginId(null)}
          threadRef={threadRef}
        />
      )}
    </>
  );

  if (mate?.automated === true) {
    const agents = (
      <Text render={<p />} variant="description" data-zerops-surface="automated-mate-agents">
        {automatedAgentsLine(mate.name, automatedKey)}
      </Text>
    );
    return { agents, dialogs };
  }
  if (snapshot?.available !== true) {
    const agents =
      unknown === null ? null : (
        <p
          className={cn(
            "text-muted-foreground text-body",
            unknown.afterMs > 0 && "animate-zerops-appear",
          )}
          data-zerops-agent-auth-unknown
          style={unknown.afterMs > 0 ? { animationDelay: `${unknown.afterMs}ms` } : undefined}
        >
          {unknown.text}
        </p>
      );
    return { agents, dialogs };
  }

  const signOutPending = new Set(
    snapshot.agents
      .filter((agent) => agentSignOut.statusFor(agent.agentId).pending)
      .map((agent) => agent.agentId),
  );
  const signOutError = new Map(
    snapshot.agents.flatMap((agent) => {
      const error = agentSignOut.statusFor(agent.agentId).error;
      return error === undefined ? [] : [[agent.agentId, error] as const];
    }),
  );
  const agents = (
    <ZeropsAgentAuthCard
      density={density}
      openCodeEnvironmentId={environmentId ?? undefined}
      otherAgents={
        environmentId === null ? undefined : <OpenCodeAgentKeys environmentId={environmentId} />
      }
      signInDemanded={signInDemanded}
      conversationAgentId={conversationAgentId}
      onRecheck={(agentId, loginId) => {
        if (environmentId === null) return;
        void checkAuth({
          environmentId,
          input: { agentId, ...(loginId === undefined ? {} : { loginId }) },
        });
      }}
      onCancel={cancelLogin}
      onSignIn={setAuthorizationAgentId}
      onSignOut={agentSignOut.signOut}
      signOutError={signOutError}
      signOutPending={signOutPending}
      signOutSupported={capabilities?.agentSignOut === true}
      snapshot={snapshot}
      viewerSubject={viewerSubject}
      logins={logins}
      nameOf={loginSignerName}
      onAddLogin={
        capabilities?.mateLogins === true
          ? (input) => {
              void mateLogins.add(input).then((id) => {
                if (id !== undefined && input.kind === "subscription") setAuthorizationLoginId(id);
              });
            }
          : undefined
      }
      addLoginError={mateLogins.addError}
      onSignInLogin={(login) => setAuthorizationLoginId(login.id)}
      onCancelLogin={(login) => cancelLogin(login.agent, login.id)}
      onSignOutLogin={mateLogins.signOut}
      onRemoveLogin={mateLogins.remove}
      loginStatus={mateLogins.statusFor}
    />
  );
  return { agents, dialogs };
}
