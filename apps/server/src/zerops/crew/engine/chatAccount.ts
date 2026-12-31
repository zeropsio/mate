/**
 * Which of a person's accounts of one agent a crew runs on. A crewmate is set on an agent; the
 * account it spends is the one the Mate's chat runs on as a run begins or goes on, since that is
 * where a person says which account their work is for. A crew spread over several accounts of an
 * agent was spread by hand, so it keeps them, all but those nobody is signed in to any more.
 *
 * @module crew/engine/chatAccount
 */
import type { ServerProvider } from "@t3tools/contracts";
import type { CrewDefinition } from "@t3tools/shared/crewHome";

import { DEFAULT_CREW_LOGIN } from "./state.ts";

type Account = Pick<ServerProvider, "instanceId" | "driver" | "enabled" | "auth">;

const signedIn = (account: Account | undefined): boolean =>
  account !== undefined && account.enabled && account.auth.status !== "unauthenticated";

/**
 * `definition` with each crewmate on the account it runs on now, and the accounts any moved to;
 * `null` when nobody moves. `chat`: the login the Mate's chat runs on. The agent stays, so its
 * model and effort do too.
 */
export const onChatAccount = (
  definition: CrewDefinition,
  accounts: ReadonlyArray<Account>,
  chat: string | undefined,
): { readonly definition: CrewDefinition; readonly logins: ReadonlyArray<string> } | null => {
  const accountOf = (login: string) => accounts.find((account) => account.instanceId === login);
  const loginOf = (spec: { readonly login?: string | undefined }) =>
    spec.login ?? DEFAULT_CREW_LOGIN;
  const moved = new Set<string>();
  const members = definition.members.map((spec) => {
    const from = accountOf(loginOf(spec));
    if (from === undefined) return spec;
    const used = new Set(
      definition.members.map(loginOf).filter((login) => accountOf(login)?.driver === from.driver),
    );
    const gone = !signedIn(from);
    if (used.size > 1 && !gone) return spec;
    const open = accounts.filter((account) => account.driver === from.driver && signedIn(account));
    const to = open.find((account) => account.instanceId === chat) ?? (gone ? open[0] : undefined);
    if (to === undefined || to.instanceId === from.instanceId) return spec;
    moved.add(to.instanceId);
    return { ...spec, login: to.instanceId as string };
  });
  return moved.size === 0 ? null : { definition: { ...definition, members }, logins: [...moved] };
};
