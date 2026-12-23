/**
 * The Mates Settings › Coding agents lists (`codingAgentMates`), read from the app's environments,
 * HQ's sign-ins and the menu; and a found setting of one Mate's coding agents (its usage providers)
 * landing on the Mate the app is connected to, as it did when the page opened on the first of them.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  matesRecordedAgents,
  matesWaitingForSignIn,
} from "@t3tools/client-runtime/data/projections/mate";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { useEnvironments } from "../../state/environments";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { menuTreeAtom } from "../../zerops/menuRows";
import { useZeropsSession } from "../../zerops/sessionContext";
import { useMateRows } from "../../zerops/useMateRows";
import { useZeropsMateDirectory } from "../../zerops/useZeropsMates";
import { codingAgentMates, type CodingAgentMates } from "./codingAgentMates.logic";
import { searchableSetting } from "./settingsSearch";

const NO_SIGN_INS = Atom.make<ReturnType<typeof matesWaitingForSignIn.derive>>({});
const NO_AGENTS = Atom.make<ReturnType<typeof matesRecordedAgents.derive>>({});

export function useCodingAgentMates(): CodingAgentMates {
  const { environments, isReady } = useEnvironments();
  const directory = useZeropsMateDirectory();
  const orgId = useAccountOrgId();
  const viewer = useZeropsSession().user?.id;
  const key = orgId === null || viewer === undefined ? null : { orgId, viewer };
  const signIns = useProjection(matesWaitingForSignIn, key, NO_SIGN_INS);
  const agents = useProjection(matesRecordedAgents, key, NO_AGENTS);
  const rows = useMateRows();
  const groups = useAtomValue(menuTreeAtom).groups;
  const connected = useMemo(
    () =>
      environments
        .filter((environment) => environment.connection.phase === "connected")
        .map(({ environmentId, label }) => ({ environmentId, label })),
    [environments],
  );

  const hash = useLocation({ select: (location) => location.hash });
  const navigate = useNavigate();
  const target = searchableSetting("usage-providers").id;
  const first =
    connected.find(({ environmentId }) => (directory.get(environmentId) ?? null) !== null) ??
    connected[0];
  useEffect(() => {
    if (hash.replace(/^#/, "") !== target || first === undefined) return;
    void navigate({
      to: "/settings/providers",
      search: { environmentId: first.environmentId },
      hash: target,
      replace: true,
    });
  }, [first, hash, navigate, target]);

  return useMemo(
    () => codingAgentMates({ isReady, directory, signIns, rows, agents, groups, connected }),
    [agents, connected, directory, groups, isReady, rows, signIns],
  );
}
