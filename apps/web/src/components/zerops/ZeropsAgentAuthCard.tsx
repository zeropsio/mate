import {
  AGENT_OWNERSHIP_RECOVERY_LABEL,
  ZEROPS_AGENT_NAMES,
} from "@t3tools/client-runtime/zerops/agentSignIn";
import { agentSignInStanding, loginFor } from "@t3tools/client-runtime/zerops/agentLogin";
import { SIGN_IN_WORDS } from "@t3tools/client-runtime/zerops/signInWords";
import { crewRunsLine, type CrewRunsOn } from "@t3tools/client-runtime/zerops/crew/phrases";
import { mateLoginSignerLine, type MateLoginRow } from "@t3tools/client-runtime/zerops/logins";
import {
  agentIdForDriverKind,
  type ServerProvider,
  type ZeropsAgentAuthSnapshot,
  type ZeropsAgentId,
  type ZeropsLoginAddInput,
  type ZeropsLoginKind,
  type ZeropsUserId,
} from "@t3tools/contracts";
import { EllipsisIcon, PlusIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { type AgentLimitClock, useAgentLimitClock } from "~/components/chat/agentUsageLimit";
import { PageRow, PageRows } from "~/components/settingsNext/pageRows";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { extraLoginSignsOut, type LoginActOf, type LoginActStatus } from "~/zerops/loginAct.logic";
import { AccountQuota, AccountWho, accountLeft } from "./accounts/AccountRow";
import { AgentLine, AgentSettingsRow, AgentTile } from "./AgentSettingsRow";
import type { OpenZeropsAgentSignIn } from "./useZeropsAgentSignInDialog";
import {
  agentRowView,
  agentsInCatalogueOrder,
  loginActFailure,
  primaryAgentSignIn,
  type AgentRowView,
} from "./ZeropsAgentAuthCard.logic";

const NO_LOGINS: ReadonlyArray<MateLoginRow> = [];
const NO_ACCOUNTS: AgentAccounts = { providers: [] };

export interface AgentSettingsActions {
  readonly available: boolean;
  readonly signIn: OpenZeropsAgentSignIn;
  readonly cancel: (agentId: ZeropsAgentId, loginId?: string) => void;
  readonly recheck: (agentId: ZeropsAgentId, loginId?: string) => void;
  readonly signOut?: ((agentId: ZeropsAgentId) => void) | undefined;
  readonly signOutStatus?: ((agentId: ZeropsAgentId) => LoginActStatus) | undefined;
  readonly addLogin?: ((input: ZeropsLoginAddInput) => Promise<boolean>) | undefined;
  readonly addLoginError?: string | undefined;
  readonly signOutLogin?: ((login: MateLoginRow) => void) | undefined;
  readonly removeLogin?: ((login: MateLoginRow) => void) | undefined;
  readonly loginStatus?: LoginActOf | undefined;
}

/** What a Mate's agents say of their accounts: each instance's address, plan and quota. */
export interface AgentAccounts {
  /** The Mate's providers (`serverConfig.providers`), one per login. */
  readonly providers: ReadonlyArray<ServerProvider>;
  /** The instance the Mate's own conversation runs on: its account wears the Mate's face. */
  readonly working?: string | undefined;
  readonly face?: ReactNode;
}

/** OpenCode's row, and whether a key is set on it: keyed, it is signed in. */
export interface OpenCodeRows {
  readonly rows: ReactNode;
  readonly keyed: boolean;
}

/** The instance a login answers through: its own, or for an older Mate the agent's first. */
function providerOf(
  providers: ReadonlyArray<ServerProvider>,
  agent: ZeropsAgentId,
  loginId: string | undefined,
): ServerProvider | undefined {
  if (loginId !== undefined) {
    const own = providers.find(({ instanceId }) => instanceId === loginId);
    if (own !== undefined) return own;
  }
  return providers.find((provider) => agentIdForDriverKind(provider.driver) === agent);
}

/**
 * A Mate's agents as its Agents page lists them: a section per agent signed in here, each account a
 * row (its address and plan, what is left of it and when that is back, its presses behind More),
 * the Mate's face on the one its conversation runs on; then every agent nobody signed in to, each
 * with its press, under "Not signed in". `top` draws the page's line with its one press, Add an
 * account.
 */
export function ZeropsAgentAuthCard({
  snapshot,
  logins = NO_LOGINS,
  viewer,
  nameOf,
  signInDemanded = false,
  conversationAgentId,
  actions,
  usageLimit,
  accounts = NO_ACCOUNTS,
  openCode,
  top,
}: {
  readonly snapshot: ZeropsAgentAuthSnapshot;
  readonly logins?: ReadonlyArray<MateLoginRow>;
  readonly viewer?: ZeropsUserId | undefined;
  readonly nameOf?: ((subject: string) => string | undefined) | undefined;
  readonly signInDemanded?: boolean;
  readonly conversationAgentId?: ZeropsAgentId | undefined;
  readonly actions?: AgentSettingsActions | undefined;
  /** Each agent at its usage limit, by agent: the line its row says it in. */
  readonly usageLimit?: Partial<Record<ZeropsAgentId, string>> | undefined;
  readonly accounts?: AgentAccounts;
  readonly openCode?: OpenCodeRows | undefined;
  /** The page's line, with the press given to it; none draws none. */
  readonly top?: ((press: ReactNode) => ReactNode) | undefined;
}) {
  const [addingLogin, setAddingLogin] = useState<ZeropsAgentId | null>(null);
  const clock = useAgentLimitClock();
  const rows = agentsInCatalogueOrder(snapshot.agents).map((agent) => {
    const id = agent.agentId;
    const defaults = logins.find((login) => login.default && login.agent === id);
    const extra = logins.filter((login) => !login.default && login.agent === id);
    const status = actions?.signOutStatus?.(id);
    const options = {
      viewer,
      nameOf,
      writable: actions !== undefined,
      canSignOut: actions?.signOut !== undefined,
      canAddLogin: actions?.addLogin !== undefined,
      signOutError: status?.error,
      usageLimit: usageLimit?.[id],
    };
    // Its section names the agent: its first row is its default account's, never a count of them.
    return {
      id,
      defaults,
      extra,
      status,
      view: agentRowView(agent, { ...options, loginCount: 1 }),
      // A reader is offered no sign-in: an agent nobody signed in to is one with no credential.
      bare: agent.authorizedBy === undefined && !agent.flagToken && !agent.credPresent,
    };
  });
  const primary = signInDemanded ? primaryAgentSignIn(rows, conversationAgentId) : undefined;
  const unsigned = rows.filter(
    ({ view, extra, bare }) =>
      extra.length === 0 && (view.action === "sign-in" || (actions === undefined && bare)),
  );
  const signed = rows.filter((row) => !unsigned.includes(row));
  const opens = (agentId: ZeropsAgentId) =>
    actions?.addLogin !== undefined && signed.some(({ id }) => id === agentId)
      ? () => setAddingLogin(agentId)
      : () => actions?.signIn(agentId);
  const add =
    actions === undefined ? null : (
      <Menu>
        <MenuTrigger
          disabled={!actions.available}
          render={<Button size="sm" variant="secondary" />}
        >
          <PlusIcon aria-hidden="true" />
          Add an account
        </MenuTrigger>
        <MenuPopup align="end">
          {rows.map(({ id }) => (
            <MenuItem key={id} onClick={opens(id)}>
              {ZEROPS_AGENT_NAMES[id]}
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
    );
  return (
    <>
      {top?.(add)}
      {signed.map(({ id, defaults, extra, status, view }) => {
        const provider = providerOf(accounts.providers, id, defaults?.id);
        return (
          <Section data-agent-id={id} key={id} title={ZEROPS_AGENT_NAMES[id]}>
            <PageRows>
              <AccountLine
                agentId={id}
                badges={
                  provider !== undefined && provider.instanceId === accounts.working
                    ? accounts.face
                    : undefined
                }
                fix={view.tone !== undefined || FIXES.has(view.action)}
                line={crewRunsLine(view.line, defaults)}
                provider={provider}
                runs={defaults}
                title={defaults?.title ?? ZEROPS_AGENT_NAMES[id]}
                tone={view.tone}
                clock={clock}
                end={
                  actions &&
                  view.action && (
                    <AgentControl
                      agentId={id}
                      action={view.action}
                      signOut={view.signOut === true}
                      actions={actions}
                      primary={id === primary}
                      pending={status?.pending ?? false}
                      onAddLogin={() => setAddingLogin(id)}
                    />
                  )
                }
              />
              {extra.map((login) => (
                <ExtraLoginRow
                  actions={actions}
                  badges={login.id === accounts.working ? accounts.face : undefined}
                  clock={clock}
                  key={login.id}
                  login={login}
                  nameOf={nameOf}
                  provider={providerOf(accounts.providers, id, login.id)}
                  viewer={viewer}
                />
              ))}
            </PageRows>
          </Section>
        );
      })}
      {openCode?.keyed === true ? (
        <Section title="OpenCode">
          <PageRows>{openCode.rows}</PageRows>
        </Section>
      ) : null}
      {unsigned.length === 0 && openCode?.keyed !== false ? null : (
        <Section title="Not signed in">
          <PageRows>
            {unsigned.map(({ id, status, view }) => (
              <AgentSettingsRow
                agentId={id}
                control={
                  actions &&
                  view.action && (
                    <AgentControl
                      agentId={id}
                      action={view.action}
                      actions={actions}
                      primary={id === primary}
                      pending={status?.pending ?? false}
                      onAddLogin={() => setAddingLogin(id)}
                    />
                  )
                }
                key={id}
              />
            ))}
            {openCode?.keyed === false ? openCode.rows : null}
          </PageRows>
        </Section>
      )}
      {addingLogin !== null && actions?.addLogin !== undefined && (
        <AddLoginDialog
          agentId={addingLogin}
          error={actions.addLoginError}
          available={actions.available}
          onAdd={actions.addLogin}
          onClose={() => setAddingLogin(null)}
        />
      )}
    </>
  );
}

/** The verbs that mend what an account's line says is wrong: the line says it, not its quota. */
const FIXES: ReadonlySet<AgentRowView["action"]> = new Set([
  "sign-in-again",
  "record-sign-in",
  "use-my-account",
  "continue",
  "cancel",
  "retry-sign-in",
  "check-again",
  "register-again",
  "retry-sign-out",
]);

/**
 * One account: its address and plan (its login's name where its agent names no address), then
 * what is left of it, or where it asks something or is under way, what its standing says.
 */
function AccountLine({
  agentId,
  provider,
  title,
  line,
  tone,
  fix,
  runs,
  badges,
  end,
  clock,
}: {
  readonly agentId: ZeropsAgentId;
  readonly provider: ServerProvider | undefined;
  readonly title: string;
  readonly line: string | undefined;
  readonly tone?: "warning" | "danger" | undefined;
  /** The standing's line goes before its quota. */
  readonly fix: boolean;
  readonly runs?: CrewRunsOn | undefined;
  readonly badges?: ReactNode;
  readonly end?: ReactNode;
  readonly clock: AgentLimitClock;
}) {
  const left = fix ? null : accountLeft(provider?.usageLimits, clock);
  const runsOn = runs === undefined ? undefined : crewRunsLine(undefined, runs);
  const also = runsOn === undefined ? [] : [runsOn];
  return (
    <PageRow
      badges={badges}
      end={end}
      lead={<AgentTile agentId={agentId} />}
      line={
        left === null ? (
          <AgentLine line={line} tone={tone} />
        ) : (
          <AccountQuota also={also} left={left} />
        )
      }
      title={<AccountWho address={provider?.auth.email ?? title} plan={provider?.auth.label} />}
    />
  );
}

/** A further login of an agent, its offers behind More, or its one press where it has one. */
function ExtraLoginRow({
  login,
  viewer,
  nameOf,
  actions,
  provider,
  badges,
  clock,
}: {
  readonly login: MateLoginRow;
  readonly viewer: ZeropsUserId | undefined;
  readonly nameOf: ((subject: string) => string | undefined) | undefined;
  readonly actions: AgentSettingsActions | undefined;
  readonly provider: ServerProvider | undefined;
  readonly badges?: ReactNode;
  readonly clock: AgentLimitClock;
}) {
  const standing = agentSignInStanding(login, loginFor(login.login, viewer));
  const signer = mateLoginSignerLine(login, viewer, nameOf);
  const status = actions?.loginStatus?.(login);
  const failure = loginActFailure(status);
  const disabled = actions?.available !== true || status?.pending === true;
  const other = login.signedInBy !== undefined && login.signedInBy !== viewer;
  const offers: ReadonlyArray<{ readonly label: string; readonly press: () => void }> = actions
    ? [
        ...(standing.action === "continue"
          ? [
              { label: "Continue sign-in", press: () => actions.signIn(login.agent, login.id) },
              { label: "Cancel", press: () => actions.cancel(login.agent, login.id) },
            ]
          : []),
        ...(standing.action === "check-again" && !other
          ? [{ label: "Check again", press: () => actions.recheck(login.agent, login.id) }]
          : []),
        ...(standing.action === "sign-in" || standing.action === "review"
          ? [
              {
                label: other ? AGENT_OWNERSHIP_RECOVERY_LABEL : "Sign in",
                press: () => actions.signIn(login.agent, login.id),
              },
            ]
          : []),
        ...(standing.action === "none" &&
        login.state === "authorized" &&
        login.kind === "subscription"
          ? [
              {
                label: other ? AGENT_OWNERSHIP_RECOVERY_LABEL : "Switch account…",
                press: () => actions.signIn(login.agent, login.id),
              },
            ]
          : []),
        ...(extraLoginSignsOut(login, viewer, status) &&
        standing.action !== "continue" &&
        actions.signOutLogin
          ? [{ label: "Sign out", press: () => actions.signOutLogin?.(login) }]
          : []),
        ...(!other && actions.removeLogin
          ? [{ label: "Remove…", press: () => actions.removeLogin?.(login) }]
          : []),
      ]
    : [];
  const said = failure ?? (standing.phase === "none" ? undefined : standing.label);
  const left = said === undefined ? accountLeft(provider?.usageLimits, clock) : null;
  const runs = crewRunsLine(undefined, login);
  return (
    <PageRow
      badges={badges}
      end={
        offers.length === 1 ? (
          <Button disabled={disabled} onClick={offers[0]?.press} size="sm" variant="secondary">
            {offers[0]?.label}
          </Button>
        ) : offers.length > 1 ? (
          <Menu>
            <MenuTrigger
              disabled={disabled}
              render={
                <Button aria-label={`More for ${login.title}`} size="icon-sm" variant="ghost" />
              }
            >
              <EllipsisIcon aria-hidden="true" />
            </MenuTrigger>
            <MenuPopup align="end">
              {offers.map(({ label, press }) => (
                <MenuItem key={label} onClick={press}>
                  {label}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        ) : undefined
      }
      lead={<AgentTile agentId={login.agent} />}
      line={
        left === null ? (
          <AgentLine
            line={crewRunsLine(said ?? signer, login)}
            tone={failure === undefined ? undefined : "danger"}
          />
        ) : (
          <AccountQuota also={runs === undefined ? [] : [runs]} left={left} />
        )
      }
      title={
        <AccountWho address={provider?.auth.email ?? login.title} plan={provider?.auth.label} />
      }
    />
  );
}

const ACTION_WORDS = {
  "sign-in": [SIGN_IN_WORDS.press, "secondary"],
  "sign-in-again": [SIGN_IN_WORDS.press, "secondary"],
  "record-sign-in": [SIGN_IN_WORDS.press, "secondary"],
  "use-my-account": [AGENT_OWNERSHIP_RECOVERY_LABEL, "secondary"],
  continue: ["Continue sign-in", "secondary"],
  cancel: ["Cancel", "secondary"],
  "retry-sign-in": ["Try again", "secondary"],
  "switch-account": ["Switch account…", "secondary"],
  "check-again": ["Check again", "secondary"],
  "register-again": ["Register again", "secondary"],
  "retry-sign-out": ["Try again", "secondary"],
  "add-login": ["Add another login…", "secondary"],
} as const;

/**
 * The verbs that act over a credential the agent already has: only these let the dialog offer
 * another login. A first "Sign in" starts the sign-in at once.
 */
const OVER_A_CREDENTIAL: ReadonlySet<NonNullable<AgentRowView["action"]>> = new Set([
  "sign-in-again",
  "use-my-account",
  "record-sign-in",
  "switch-account",
]);

function AgentControl({
  agentId,
  action,
  actions,
  pending,
  primary = false,
  signOut = false,
  onAddLogin,
}: {
  readonly agentId: ZeropsAgentId;
  readonly action: NonNullable<AgentRowView["action"]>;
  /** Sign out beside the action, behind the row's menu. */
  readonly signOut?: boolean;
  readonly actions: AgentSettingsActions;
  readonly pending: boolean;
  readonly primary?: boolean;
  readonly onAddLogin: () => void;
}) {
  const disabled = !actions.available || pending;
  const accountActions = ZEROPS_AGENT_NAMES[agentId] + " account actions";
  const addLogin = actions.addLogin === undefined ? undefined : onAddLogin;
  if (action === "account-menu") {
    return (
      <Menu>
        <MenuTrigger
          disabled={disabled}
          render={<Button aria-label={accountActions} size="icon-sm" variant="ghost" />}
        >
          <EllipsisIcon aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuItem onClick={() => actions.signIn(agentId, undefined, addLogin)}>
            Switch account…
          </MenuItem>
          <MenuItem onClick={() => actions.signOut?.(agentId)}>Sign out</MenuItem>
        </MenuPopup>
      </Menu>
    );
  }
  const [label, weight] = ACTION_WORDS[action];
  const variant = primary ? "primary" : weight;
  const press = () => {
    switch (action) {
      case "cancel":
        actions.cancel(agentId);
        break;
      case "check-again":
      case "register-again":
        actions.recheck(agentId);
        break;
      case "retry-sign-out":
        actions.signOut?.(agentId);
        break;
      case "add-login":
        onAddLogin();
        break;
      default:
        actions.signIn(agentId, undefined, OVER_A_CREDENTIAL.has(action) ? addLogin : undefined);
    }
  };
  const button = (
    <Button
      data-agent-action={action}
      disabled={disabled}
      onClick={press}
      size="sm"
      variant={variant}
    >
      {label}
    </Button>
  );
  if (!signOut) return button;
  return (
    <span className="flex items-center gap-1">
      {button}
      <Menu>
        <MenuTrigger
          disabled={disabled}
          render={<Button aria-label={accountActions} size="icon-sm" variant="ghost" />}
        >
          <EllipsisIcon aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuItem onClick={() => actions.signOut?.(agentId)}>Sign out</MenuItem>
        </MenuPopup>
      </Menu>
    </span>
  );
}

/** Adding an account names the login. The sign-in dialog handles the provider's steps. */
function AddLoginDialog({
  agentId,
  error,
  available,
  onAdd,
  onClose,
}: {
  readonly agentId: ZeropsAgentId;
  readonly error: string | undefined;
  readonly available: boolean;
  readonly onAdd: (input: ZeropsLoginAddInput) => Promise<boolean>;
  readonly onClose: () => void;
}) {
  const [kind, setKind] = useState<ZeropsLoginKind>("subscription");
  const [label, setLabel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [pending, setPending] = useState(false);
  const labelId = useId();
  const keyId = useId();
  const needsKey = kind === "apiKey";
  const ready = needsKey ? apiKey.trim().length > 0 : label.trim().length > 0;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Add a {ZEROPS_AGENT_NAMES[agentId]} login</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!available || !ready || pending) return;
            setPending(true);
            void onAdd({
              agent: agentId,
              kind,
              label: label.trim(),
              ...(needsKey ? { apiKey: apiKey.trim() } : {}),
            }).then((added) => {
              if (added) onClose();
              else setPending(false);
            });
          }}
        >
          <DialogPanel>
            {agentId === "claude-code" && (
              <ToggleGroup
                aria-label="Login type"
                onValueChange={([next]) => {
                  if (next === "subscription" || next === "apiKey") setKind(next);
                }}
                value={[kind]}
                variant="segmented"
              >
                <Toggle value="subscription">Another account</Toggle>
                <Toggle value="apiKey">API key</Toggle>
              </ToggleGroup>
            )}
            <div className="space-y-1">
              <Label htmlFor={labelId}>{needsKey ? "Name (optional)" : "Name"}</Label>
              <Input
                id={labelId}
                maxLength={32}
                onChange={(event) => setLabel(event.target.value)}
                value={label}
              />
            </div>
            {needsKey && (
              <div className="space-y-1">
                <Label htmlFor={keyId}>Anthropic API key</Label>
                <Input
                  autoComplete="off"
                  id={keyId}
                  onChange={(event) => setApiKey(event.target.value)}
                  spellCheck={false}
                  type="password"
                  value={apiKey}
                />
              </div>
            )}
            {error !== undefined && <Text variant="error">{error}</Text>}
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button size="sm" variant="ghost" />}>Cancel</DialogClose>
            <Button disabled={!available || !ready || pending} size="sm" type="submit">
              {needsKey ? "Add key" : "Add and sign in"}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
