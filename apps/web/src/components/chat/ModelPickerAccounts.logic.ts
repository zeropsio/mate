/**
 * The model picker's agents and their accounts. An agent is a driver (Claude Code, Codex, …); its
 * accounts are the instances of that driver the picker lists, each a login of the Mate: the head of
 * the agent's page lists them, a row each, and the models under it are the one picked's. Add an
 * account is the one door to another: the reader's accounts on their other Mates first, then a
 * second account, a key, and the agents nobody signed in here yet.
 *
 * What only an open picker needs is read here, while it is open: the logins' remembered accounts,
 * whose an account is, and the reader's other connected Mates. That Mate has to be awake to say
 * what is left of its account: nothing here connects one. The picker's rows draw these answers.
 *
 * @module ModelPickerAccounts.logic
 */
import { useAtomValue } from "@effect/atom-react";
import { shownHqProjectPeopleAtom } from "@t3tools/client-runtime/data";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import { zeropsAgentAuthView } from "@t3tools/client-runtime/zerops/agentLogin";
import {
  AGENT_SIGN_IN_CARDS,
  ZEROPS_AGENT_NAMES,
} from "@t3tools/client-runtime/zerops/agentSignIn";
import { SIGN_IN_WORDS } from "@t3tools/client-runtime/zerops/signInWords";
import {
  agentIdForDriverKind,
  type EnvironmentId,
  type ProviderDriverKind,
  type ProviderInstanceId,
  type ProviderOptionDescriptor,
  type ProviderOptionSelection,
  type ServerProvider,
  type ZeropsLoginAccount,
} from "@t3tools/contracts";
import { accountKey } from "@t3tools/shared/usageLimits";
import { useCallback, useMemo } from "react";

import { noticeDoor } from "~/lib/notices";
import { useEnvironment } from "~/state/environments";
import { environmentPresentations } from "~/state/presentation";
import { useAtomCommand } from "~/state/use-atom-command";
import { zeropsCommands } from "~/state/zeropsCommands";
import { useAccountOrgId } from "~/zerops/accountData";
import type { ZeropsMateDirectory } from "~/zerops/mateIdentities";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "../../providerInstances";
import { mateSettingsLocation } from "../settingsNext/mates/mates.logic";
import { useMateSettingsLocation } from "../settingsNext/mates/useMateSettingsLocation";
import { agentPlanLeft, type AgentLimitClock } from "./agentUsageLimit";
import type { ModelPickerAgentPanels } from "./ModelListPanel";
import type { AccountRowProps } from "~/components/zerops/accounts/AccountRow";

/** One agent as the picker lists it: its accounts in the picker's order, and the one it opens on. */
export interface PickerAgent {
  readonly driverKind: ProviderDriverKind;
  readonly name: string;
  readonly accounts: ReadonlyArray<ProviderInstanceEntry>;
  /** The account its page opens on: the one in use, else its first that runs, else its first. */
  readonly chosen: ProviderInstanceEntry;
  /** Its chosen account runs here now, its models listed. */
  readonly runs: boolean;
}

/** The agent's own name ("Claude Code"), never an account's. */
function pickerAgentName(
  driverKind: ProviderDriverKind,
  accounts: ReadonlyArray<ProviderInstanceEntry>,
): string {
  const agent = agentIdForDriverKind(driverKind);
  if (agent !== undefined) return ZEROPS_AGENT_NAMES[agent];
  return (accounts.find((entry) => entry.isDefault) ?? accounts[0])?.displayName ?? driverKind;
}

/**
 * The entries grouped by agent, in the order their first account stands. `paneled`: an account
 * that shows a panel instead of its models (a sign-in, a list that could not be read).
 */
export function pickerAgents(
  entries: ReadonlyArray<ProviderInstanceEntry>,
  activeInstanceId: ProviderInstanceId,
  paneled: ReadonlySet<ProviderInstanceId> | undefined,
): ReadonlyArray<PickerAgent> {
  const runs = (entry: ProviderInstanceEntry) =>
    isProviderInstancePickerReady(entry) && !paneled?.has(entry.instanceId);
  const byDriver = new Map<ProviderDriverKind, ProviderInstanceEntry[]>();
  for (const entry of entries) {
    const accounts = byDriver.get(entry.driverKind) ?? [];
    accounts.push(entry);
    byDriver.set(entry.driverKind, accounts);
  }
  return [...byDriver].map(([driverKind, accounts]) => {
    const chosen =
      accounts.find((entry) => entry.instanceId === activeInstanceId) ??
      accounts.find(runs) ??
      accounts[0]!;
    return {
      driverKind,
      name: pickerAgentName(driverKind, accounts),
      accounts,
      chosen,
      runs: runs(chosen),
    };
  });
}

/** "Claude Max Subscription" as an account's row says it: "Max"; "ChatGPT Pro 20x Subscription": "Pro 20x". */
function planName(label: string | undefined): string | undefined {
  const short = label
    ?.replace(/^(?:Claude|ChatGPT)\s+/iu, "")
    .replace(/\s+Subscription$/iu, "")
    .trim();
  return short === undefined || short.length === 0 ? undefined : short;
}

/** An API key: paid by use, with no quota and no address. */
const isApiKey = (snapshot: ServerProvider): boolean => snapshot.auth.type === "apiKey";

/**
 * Whose account an instance is, as its row names it: its address and plan as its agent reports
 * them, else as its login last said (`remembered`, once its sign-in ended); a key by its name.
 */
export function accountName(
  entry: Pick<ProviderInstanceEntry, "displayName" | "snapshot">,
  remembered: ZeropsLoginAccount | undefined,
): { readonly who: string; readonly plan: string | undefined } {
  if (isApiKey(entry.snapshot)) return { who: entry.displayName, plan: undefined };
  const signedIn = entry.snapshot.auth.status === "authenticated";
  const email = (signedIn ? entry.snapshot.auth.email : undefined) ?? remembered?.email;
  const plan = (signedIn ? entry.snapshot.auth.label : undefined) ?? remembered?.plan;
  return { who: email ?? entry.displayName, plan: planName(plan) };
}

/** The agents that take a second account on one Mate. */
type SecondAccountAgent = "claude-code" | "codex";
const takesSecondAccount = (agent: string | undefined): agent is SecondAccountAgent =>
  agent === "claude-code" || agent === "codex";

/** One of the reader's accounts, signed in on another of their connected Mates only. */
interface AccountElsewhere {
  readonly key: string;
  readonly driverKind: ProviderDriverKind;
  readonly agent: SecondAccountAgent;
  readonly email: string;
  readonly plan: string | undefined;
  readonly usageLimits: ServerProvider["usageLimits"];
}

/** The Mate's Agents page, where a key is added. */
export type AgentsPage = ReturnType<typeof mateSettingsLocation>;

export interface PickerAccounts {
  /** The account a login last said it is, kept after its sign-in ended. */
  readonly remembered: (entry: ProviderInstanceEntry) => ZeropsLoginAccount | undefined;
  /** Whose an account somebody else signed in is, by name where the reader knows it. */
  readonly signerName: (entry: ProviderInstanceEntry) => string | undefined;
  readonly elsewhere: ReadonlyArray<AccountElsewhere>;
  /** Adds a second account of `agent` here and signs it in; `null` where this Mate takes none. */
  readonly addAccount: ((agent: SecondAccountAgent) => void) | null;
  /** The Mate's Agents page; `null` while it is not known. */
  readonly agentsPage: AgentsPage | null;
}

/** Each of the reader's own accounts on their other connected Mates that this Mate does not hold. */
function useAccountsElsewhere(
  environmentId: EnvironmentId | null,
  heldKeys: ReadonlySet<string>,
  directory: ZeropsMateDirectory,
): ReadonlyArray<AccountElsewhere> {
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const people = useAtomValue(shownHqProjectPeopleAtom);
  return useMemo(() => {
    if (environmentId === null) return [];
    const found = new Map<string, AccountElsewhere>();
    for (const [id, presentation] of presentations) {
      if (id === environmentId) continue;
      const projectId = directory.get(id)?.projectId;
      // Only a Mate HQ names the reader's own: a colleague's account is never offered.
      if (projectId === undefined || people[projectId]?.mine !== true) continue;
      for (const provider of presentation.serverConfig?.providers ?? []) {
        const agent = agentIdForDriverKind(provider.driver);
        const email = provider.auth.email;
        if (
          !takesSecondAccount(agent) ||
          !provider.enabled ||
          provider.auth.status !== "authenticated" ||
          email === undefined ||
          isApiKey(provider)
        )
          continue;
        const key = accountKey(provider.driver, email);
        if (key === null || heldKeys.has(key) || found.has(key)) continue;
        found.set(key, {
          key,
          driverKind: provider.driver,
          agent,
          email,
          plan: planName(provider.auth.label),
          usageLimits: provider.usageLimits,
        });
      }
    }
    return [...found.values()];
  }, [directory, environmentId, heldKeys, people, presentations]);
}

/** The Mate's Agents page, by its project in the menu. */
function useAgentsPage(
  environmentId: EnvironmentId | null,
  directory: ZeropsMateDirectory,
): AgentsPage | null {
  const mate = environmentId === null ? undefined : (directory.get(environmentId) ?? undefined);
  const location = useMateSettingsLocation(mate?.groupId, mate?.projectId);
  return location === null
    ? null
    : mateSettingsLocation(location.params.groupId, location.search.mate, "agents");
}

/** What the open picker knows of its Mate's accounts (`PickerAccounts`). */
export function usePickerAccounts(
  panels: ModelPickerAgentPanels | undefined,
  entries: ReadonlyArray<ProviderInstanceEntry>,
  requestClose: () => void,
): PickerAccounts {
  const environmentId = panels?.environmentId ?? null;
  const snapshot = zeropsAgentAuthView(useZeropsAgentAuth(environmentId)).snapshot;
  const nameOf = usePersonNames(useAccountOrgId() ?? undefined);
  const takesLogins =
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.mateLogins === true;
  const runAdd = useAtomCommand(zeropsCommands.loginAdd, "zerops login add");
  const logins = snapshot?.logins;
  const remembered = useCallback(
    (entry: ProviderInstanceEntry) =>
      logins?.find((login) => login.id === entry.instanceId)?.account,
    [logins],
  );
  const heldKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const entry of entries) {
      const key = accountKey(
        entry.driverKind,
        entry.snapshot.auth.email ?? remembered(entry)?.email,
      );
      if (key !== null) keys.add(key);
    }
    return keys;
  }, [entries, remembered]);
  const directory = useZeropsMateDirectory();
  const elsewhere = useAccountsElsewhere(environmentId, heldKeys, directory);
  const agentsPage = useAgentsPage(environmentId, directory);
  const addAccount = useCallback(
    (agent: SecondAccountAgent) => {
      if (environmentId === null || panels === undefined) return;
      requestClose();
      void runAdd({ environmentId, input: { agent, kind: "subscription", label: "" } }).then(
        (result) => {
          if (result._tag === "Success") panels.openSignIn(agent, result.value.id);
          else if (!isAtomCommandInterrupted(result))
            noticeDoor.add({ type: "error", title: "Couldn't add the account" });
        },
      );
    },
    [environmentId, panels, requestClose, runAdd],
  );
  const signerName = useCallback(
    (entry: ProviderInstanceEntry) => {
      const availability = panels?.availability(entry);
      return availability?.kind === "someone-else" && availability.signerId !== undefined
        ? nameOf(availability.signerId)
        : undefined;
    },
    [nameOf, panels],
  );
  return {
    remembered,
    signerName,
    elsewhere,
    addAccount: takesLogins && panels !== undefined ? addAccount : null,
    agentsPage,
  };
}

/** What is left of an account, in its row's terms; `null` where its agent says none. */
function leftOf(usage: Pick<ServerProvider, "usageLimits">, clock: AgentLimitClock) {
  const plan = agentPlanLeft(usage, clock);
  return plan === null
    ? null
    : { left: plan.left, words: plan.words, resets: plan.resets, every: plan.every };
}

/** An account of the reader's on another Mate: its press signs it in here, as a second login. */
function elsewhereRow(
  account: AccountElsewhere,
  clock: AgentLimitClock,
  onSignIn: (() => void) | null,
): AccountRowProps {
  return {
    id: account.key,
    address: account.email,
    plan: account.plan,
    left: leftOf(account, clock),
    press: onSignIn === null ? undefined : "Sign in here",
    onPress: onSignIn ?? undefined,
  };
}

/** Whether `entry`'s own account cannot serve the next message: used up, or somebody else's. */
function cannotServe(
  entry: ProviderInstanceEntry,
  panels: ModelPickerAgentPanels | undefined,
  clock: AgentLimitClock,
): boolean {
  return (
    panels?.availability(entry)?.kind === "someone-else" ||
    agentPlanLeft(entry.snapshot, clock)?.left === 0
  );
}

/**
 * An agent's account rows under its head. The one whose models stand below carries the check where
 * there are several; a press on another picks it (`onPick`, keeping the model) at home, else shows
 * its models (`onView`). One that needs a sign-in keeps its row with that press; somebody else's is
 * named, never its address or quota, and cannot be picked. Where the one in use cannot serve, the
 * accounts here with room stand right under it, else the reader's on another Mate, a sign-in away.
 */
export function accountRows(input: {
  readonly agent: PickerAgent;
  readonly shown: ProviderInstanceEntry;
  readonly home: boolean;
  readonly panels: ModelPickerAgentPanels | undefined;
  readonly accounts: PickerAccounts;
  readonly clock: AgentLimitClock;
  /** Signed in but unable to run: its Mate's reason. */
  readonly cannotRun: (entry: ProviderInstanceEntry) => string | null;
  readonly onPick: (entry: ProviderInstanceEntry) => void;
  readonly onView: (entry: ProviderInstanceEntry) => void;
  readonly requestClose: () => void;
}): ReadonlyArray<AccountRowProps> {
  const { agent, panels, accounts, clock, shown } = input;
  const several = agent.accounts.length > 1;
  const stuck = input.home && cannotServe(shown, panels, clock);
  const hasRoom = (entry: ProviderInstanceEntry) =>
    panels?.availability(entry)?.kind !== "someone-else" &&
    (agentPlanLeft(entry.snapshot, clock)?.left ?? 0) > 0;
  const roomHere = stuck ? agent.accounts.filter((entry) => entry !== shown && hasRoom(entry)) : [];
  const rest = agent.accounts.filter((entry) => entry !== shown && !roomHere.includes(entry));
  const ordered = stuck ? [shown, ...roomHere, ...rest] : agent.accounts;
  const id = agentIdForDriverKind(agent.driverKind);
  const add = accounts.addAccount;
  const addHere = takesSecondAccount(id) && add !== null ? () => add(id) : null;
  const elsewhere =
    stuck && roomHere.length === 0
      ? accounts.elsewhere
          .filter(
            (account) =>
              account.driverKind === agent.driverKind &&
              (agentPlanLeft(account, clock)?.left ?? 0) > 0,
          )
          .map((account) => elsewhereRow(account, clock, addHere))
      : [];

  const row = (entry: ProviderInstanceEntry): AccountRowProps => {
    const on = several && entry.instanceId === shown.instanceId;
    const availability = panels?.availability(entry);
    if (availability?.kind === "someone-else") {
      const name = accounts.signerName(entry);
      return {
        id: entry.instanceId,
        address: name === undefined ? "A colleague’s account" : `${name}’s account`,
        line: name === undefined ? "Only they can use it" : `Only ${name} can use it`,
        on,
        theirs: true,
      };
    }
    const { who, plan } = accountName(entry, accounts.remembered(entry));
    const signIn = panels?.signIn(entry) ?? null;
    if (signIn !== null)
      return {
        id: entry.instanceId,
        address: who,
        plan,
        line: SIGN_IN_WORDS.needs,
        lineTone: "attention",
        press: SIGN_IN_WORDS.press,
        onPress: () => {
          input.requestClose();
          signIn();
        },
      };
    const paneled = panels?.render(entry, input.requestClose) != null;
    const reason = paneled ? null : input.cannotRun(entry);
    if (reason !== null)
      return { id: entry.instanceId, address: who, plan, line: reason, lineTone: "failed" };
    const key = isApiKey(entry.snapshot);
    return {
      id: entry.instanceId,
      address: who,
      plan,
      left: key ? null : leftOf(entry.snapshot, clock),
      line: key
        ? "Paid by use"
        : entry.snapshot.usageLimits?.unavailable?.reason === "probeFailed"
          ? "Could not read limits"
          : availability?.kind === "signing-in"
            ? `${SIGN_IN_WORDS.signingIn}…`
            : undefined,
      on,
      onPress:
        !several || entry.instanceId === shown.instanceId
          ? undefined
          : input.home && !paneled
            ? () => input.onPick(entry)
            : () => input.onView(entry),
    };
  };

  const head = ordered.slice(0, 1 + roomHere.length).map(row);
  return [...head, ...elsewhere, ...ordered.slice(1 + roomHere.length).map(row)];
}

/** One way to add an account, a line each. */
export type AddWay =
  | { readonly kind: "account"; readonly row: AccountRowProps }
  | {
      readonly kind: "add";
      readonly key: string;
      readonly agent: PickerAgent;
      readonly title: string;
      readonly press: string;
      readonly onPress: () => void;
      /** It opens this page rather than acting here. */
      readonly to?: AgentsPage;
    }
  | {
      readonly kind: "agent";
      readonly agent: PickerAgent;
      /** It only needs signing in: its row starts that, else it opens its page. */
      readonly signIn: (() => void) | null;
    };

/**
 * Add an account: `elsewhere`, the reader's accounts on their other Mates; then `ways`, a second
 * account of each agent that takes one, a Claude key, and the agents nobody signed in here yet. A
 * sign-in never leaves the Mate it was made on, so each is signed in here once.
 */
export function addWays(input: {
  readonly agents: ReadonlyArray<PickerAgent>;
  /** Agents with no account that runs here: a sign-in, or their page. */
  readonly waiting: ReadonlyArray<PickerAgent>;
  readonly accounts: PickerAccounts;
  readonly clock: AgentLimitClock;
  readonly signIn: (agent: PickerAgent) => (() => void) | null;
  readonly requestClose: () => void;
}): { readonly elsewhere: ReadonlyArray<AddWay>; readonly ways: ReadonlyArray<AddWay> } {
  const { accounts } = input;
  const add = accounts.addAccount;
  const page = accounts.agentsPage ?? undefined;
  const waiting = new Set(input.waiting.map((agent) => agent.driverKind));
  const elsewhere: ReadonlyArray<AddWay> =
    add === null
      ? []
      : accounts.elsewhere.map((account) => ({
          kind: "account",
          row: elsewhereRow(account, input.clock, () => add(account.agent)),
        }));
  const ways: AddWay[] = [];
  if (add !== null)
    for (const agent of input.agents) {
      const id = agentIdForDriverKind(agent.driverKind);
      if (!takesSecondAccount(id) || waiting.has(agent.driverKind)) continue;
      ways.push({
        kind: "add",
        key: `another:${agent.driverKind}`,
        agent,
        title: `Another ${AGENT_SIGN_IN_CARDS[id].brand} account`,
        press: SIGN_IN_WORDS.press,
        onPress: () => add(id),
      });
    }
  const claude = input.agents.find(
    (agent) => agentIdForDriverKind(agent.driverKind) === "claude-code",
  );
  if (claude !== undefined && page !== undefined)
    ways.push({
      kind: "add",
      key: "claude-key",
      agent: claude,
      title: "Claude API key",
      press: "Add a key",
      onPress: input.requestClose,
      to: page,
    });
  for (const agent of input.waiting) {
    if (agent.driverKind !== "opencode")
      ways.push({ kind: "agent", agent, signIn: input.signIn(agent) });
    else if (page !== undefined)
      ways.push({
        kind: "add",
        key: "opencode-key",
        agent,
        title: agent.name,
        press: "Add a key",
        onPress: input.requestClose,
        to: page,
      });
  }
  return { elsewhere, ways };
}

/**
 * The model's choices as they stand, to carry to another account of the agent on the same model:
 * each one chosen, none where it is the model's default.
 */
export type KeptChoices = ReadonlyArray<ProviderOptionSelection>;
export function keptChoices(descriptors: ReadonlyArray<ProviderOptionDescriptor>): KeptChoices {
  return descriptors.flatMap((descriptor) =>
    descriptor.currentValue === undefined
      ? []
      : [{ id: descriptor.id, value: descriptor.currentValue }],
  );
}
