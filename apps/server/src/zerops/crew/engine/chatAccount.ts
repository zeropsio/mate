/**
 * Which of a person's accounts of one agent a crew runs on. A crewmate is set on an agent; the
 * account it spends is the one the Mate's chat runs on as a run begins or goes on, since that is
 * where a person says which account their work is for. A crew spread over several accounts of an
 * agent was spread by hand, so it keeps them, all but those nobody is signed in to any more and
 * those whose plan is at its limit while the chat's has room.
 *
 * @module crew/engine/chatAccount
 */
import type { CrewCommand, ServerProvider } from "@t3tools/contracts";
import type { CrewDefinition } from "@t3tools/shared/crewHome";

import { type CrewState, DEFAULT_CREW_LOGIN, loginHold } from "./state.ts";

type Account = Pick<ServerProvider, "instanceId" | "driver" | "enabled" | "auth">;

const signedIn = (account: Account | undefined): boolean =>
  account !== undefined && account.enabled && account.auth.status !== "unauthenticated";

/**
 * Whether a login's plan holds whoever runs on it in the run `press` begins, by the usage stop it
 * begins with, or goes on with: `loginHold`, less a hold whose renewal has come.
 */
export const plansHeldAsRunBegins = (
  state: Pick<CrewState, "attention" | "run" | "usage">,
  press: CrewCommand,
  now: number,
): ((login: string) => boolean) => {
  const options =
    press._tag === "start" ? press : press._tag === "apply" ? press.start?.options : undefined;
  const run = options === undefined ? state.run : ({ state: "running", options } as const);
  return (login) => {
    const hold = loginHold({ ...state, run }, login);
    return hold !== null && (hold.resetsAt === null || hold.resetsAt > now);
  };
};

/**
 * `definition` with each crewmate on the account it runs on now, and the accounts any moved to;
 * `null` when nobody moves. `chat`: the login the Mate's chat runs on; `holds`: whether a login's
 * plan would hold a crewmate of this run now (`loginHold`). The agent stays, so its model and
 * effort do too.
 */
export const onChatAccount = (
  definition: CrewDefinition,
  accounts: ReadonlyArray<Account>,
  chat: string | undefined,
  holds: (login: string) => boolean,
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
    if (used.size > 1 && !gone && !holds(from.instanceId)) return spec;
    const open = accounts.filter((account) => account.driver === from.driver && signedIn(account));
    const to = open.find((account) => account.instanceId === chat) ?? (gone ? open[0] : undefined);
    if (to === undefined || to.instanceId === from.instanceId) return spec;
    // From one full plan to another nothing is won: the crew stays as it was spread.
    if (used.size > 1 && !gone && holds(to.instanceId)) return spec;
    moved.add(to.instanceId);
    return { ...spec, login: to.instanceId as string };
  });
  return moved.size === 0 ? null : { definition: { ...definition, members }, logins: [...moved] };
};
