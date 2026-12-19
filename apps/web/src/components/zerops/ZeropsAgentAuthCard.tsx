import {
  AGENT_OWNERSHIP_RECOVERY_LABEL,
  ZEROPS_AGENT_NAMES,
} from "@t3tools/client-runtime/zerops/agentSignIn";
import { agentSignInStanding } from "@t3tools/client-runtime/zerops/agentLogin";
import { SIGN_IN_WORDS } from "@t3tools/client-runtime/zerops/signInWords";
import { crewLoginRunsWord } from "@t3tools/client-runtime/zerops/crew/phrases";
import { mateLoginSignerLine, type MateLoginRow } from "@t3tools/client-runtime/zerops/logins";
import type {
  ZeropsAgentAuthSnapshot,
  ZeropsAgentId,
  ZeropsLoginAddInput,
  ZeropsLoginKind,
  ZeropsUserId,
} from "@t3tools/contracts";
import { ChevronRightIcon, EllipsisIcon } from "lucide-react";
import { Fragment, useId, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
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
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { AgentSettingsRow } from "./AgentSettingsRow";
import type { OpenZeropsAgentSignIn } from "./useZeropsAgentSignInDialog";
import {
  agentRowView,
  agentsInCatalogueOrder,
  primaryAgentSignIn,
  type AgentRowView,
} from "./ZeropsAgentAuthCard.logic";

const NO_LOGINS: ReadonlyArray<MateLoginRow> = [];

interface LoginActionStatus {
  readonly pending: boolean;
  readonly error: string | undefined;
}

export interface AgentSettingsActions {
  readonly available: boolean;
  readonly signIn: OpenZeropsAgentSignIn;
  readonly cancel: (agentId: ZeropsAgentId, loginId?: string) => void;
  readonly recheck: (agentId: ZeropsAgentId, loginId?: string) => void;
  readonly signOut?: ((agentId: ZeropsAgentId) => void) | undefined;
  readonly signOutStatus?: ((agentId: ZeropsAgentId) => LoginActionStatus) | undefined;
  readonly addLogin?: ((input: ZeropsLoginAddInput) => Promise<boolean>) | undefined;
  readonly addLoginError?: string | undefined;
  readonly signOutLogin?: ((login: MateLoginRow) => void) | undefined;
  readonly removeLogin?: ((login: MateLoginRow) => void) | undefined;
  readonly loginStatus?: ((loginId: string) => LoginActionStatus) | undefined;
}

export function ZeropsAgentAuthCard({
  snapshot,
  logins = NO_LOGINS,
  viewer,
  nameOf,
  signInDemanded = false,
  conversationAgentId,
  actions,
  usageLimit,
  embedded = false,
  children,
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
  readonly embedded?: boolean;
  readonly children?: ReactNode;
}) {
  const [addingLogin, setAddingLogin] = useState<ZeropsAgentId | null>(null);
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
    return {
      id,
      defaults,
      extra,
      status,
      view: agentRowView(agent, { ...options, loginCount: extra.length + 1 }),
      defaultView:
        extra.length > 0 ? agentRowView(agent, { ...options, loginCount: 1 }) : undefined,
    };
  });
  const primary = signInDemanded ? primaryAgentSignIn(rows, conversationAgentId) : undefined;
  // The agents nobody signed in to wait behind one row, once another stands above them: a list of
  // bare "Sign in" rows is no news, and the one the conversation needs stays in view.
  const [othersShown, setOthersShown] = useState(false);
  const unsigned = rows.filter(
    ({ id, view, extra }) => view.action === "sign-in" && extra.length === 0 && id !== primary,
  );
  const folded =
    !othersShown && unsigned.length > 1 && unsigned.length < rows.length ? unsigned : [];
  const content = (
    <>
      {rows
        .filter((row) => !folded.includes(row))
        .map(({ id, defaults, extra, status, view, defaultView }) => (
          <Fragment key={id}>
            <AgentSettingsRow
              agentId={id}
              line={view.action === "add-login" ? view.line : loginLine(view.line, defaults)}
              tone={view.tone}
              control={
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
            {defaultView !== undefined && view.action === "add-login" && (
              <Row
                size="sm"
                className="ms-11"
                title={defaults?.title ?? "Default login"}
                line={loginLine(defaultView.line, defaults)}
                controlStays
                control={
                  actions &&
                  defaultView.action && (
                    <AgentControl
                      agentId={id}
                      action={defaultView.action}
                      signOut={defaultView.signOut === true}
                      actions={actions}
                      pending={status?.pending ?? false}
                      onAddLogin={() => setAddingLogin(id)}
                    />
                  )
                }
              />
            )}
            {extra.map((login) => (
              <ExtraLoginRow
                key={login.id}
                login={login}
                viewer={viewer}
                nameOf={nameOf}
                actions={actions}
              />
            ))}
          </Fragment>
        ))}
      {children}
      {/* The door to the agents not signed in goes last, after every agent row. */}
      {folded.length === 0 ? null : (
        <Row
          meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
          onClick={() => setOthersShown(true)}
          pressable
          render={<button type="button" />}
          size="sm"
          title={`Sign in another agent (${String(folded.length)})`}
        />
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
  return embedded ? (
    <div data-zerops-agent-auth-card>{content}</div>
  ) : (
    <Card size="rows" data-zerops-agent-auth-card>
      {content}
    </Card>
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
      className={signOut ? "min-w-0 flex-1" : "w-full"}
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
    <span className="flex w-full items-center gap-1">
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

function loginLine(line: string | undefined, login: MateLoginRow | undefined) {
  const runsOn =
    login === undefined || login.crewmates.length === 0
      ? undefined
      : crewLoginRunsWord(login.crewmates, login.lead);
  return [line, runsOn].filter(Boolean).join(" · ") || undefined;
}

function ExtraLoginRow({
  login,
  viewer,
  nameOf,
  actions,
}: {
  readonly login: MateLoginRow;
  readonly viewer: ZeropsUserId | undefined;
  readonly nameOf: ((subject: string) => string | undefined) | undefined;
  readonly actions: AgentSettingsActions | undefined;
}) {
  const standing = agentSignInStanding(login, login.login);
  const signer = mateLoginSignerLine(login, viewer, nameOf);
  const status = actions?.loginStatus?.(login.id);
  const disabled = actions?.available !== true || status?.pending === true;
  const other = login.signedInBy !== undefined && login.signedInBy !== viewer;
  // A subscription with its credential in this container holds a login, whatever its check says;
  // reconnect names a login the project had that this container lacks (ZeropsTurnAdmission).
  const holds =
    login.kind === "subscription" &&
    login.state !== "not-authorized" &&
    login.state !== "reconnect";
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
        ...(holds && !other && standing.action !== "continue" && actions.signOutLogin
          ? [{ label: "Sign out", press: () => actions.signOutLogin?.(login) }]
          : []),
        ...(!other && actions.removeLogin
          ? [{ label: "Remove…", press: () => actions.removeLogin?.(login) }]
          : []),
      ]
    : [];
  return (
    <Row
      className="ms-11"
      controlStays
      data-login-id={login.id}
      data-zerops-login-row
      size="sm"
      title={login.title}
      line={loginLine(
        status?.error ?? (standing.phase === "none" ? signer : standing.label),
        login,
      )}
      control={
        offers.length === 1 ? (
          <Button disabled={disabled} onClick={offers[0]?.press} size="sm" variant="ghost">
            {offers[0]?.label}
          </Button>
        ) : offers.length > 1 ? (
          <Menu>
            <MenuTrigger
              disabled={disabled}
              render={
                <Button aria-label={login.title + " actions"} size="icon-sm" variant="ghost" />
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
    />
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
