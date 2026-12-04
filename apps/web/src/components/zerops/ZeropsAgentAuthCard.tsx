import {
  AGENT_OWNERSHIP_RECOVERY_LABEL,
  AGENT_SIGN_IN_LABELS,
  ZEROPS_AGENT_NAMES,
} from "@t3tools/client-runtime/zerops/agentSignIn";
/**
 * One row per agent CLI (Claude Code, Codex): its authorization state and,
 * when the user needs to act, a "Sign in" button — or, while a server-driven
 * login session (S7 follow-up F8) is actually running, whatever THAT phase
 * needs: a disabled placeholder while the server navigates the CLI's own
 * menus, an "Open sign-in link" + copy actions once a URL (and, for Codex, a
 * device code) is known, a "paste the code" prompt, or a retry
 * button on failure.
 *
 * The button's handler is a prop — this component never reaches the
 * terminal or the RPC layer itself, so it renders with `renderToStaticMarkup`
 * alone. `useAgentLogin` is what the handler actually does (asks the server
 * to run the login and opens the terminal panel so the user can watch it);
 * whether its header demands a sign-in is the conversation's admission
 * (`agentAdmission`), handed in as `signInDemanded`: the Mate's own agent, not any agent.
 *
 * Crew mode's *Runs on* (PRD §4.3) makes it a list of logins, not two fixed
 * agents: under each agent's own row come its further logins — a second
 * account, an API key — each saying whose it is and which crewmates run on it,
 * then *Add another login* where the server keeps logins. Without `logins` the
 * card is exactly the two agent rows it always was.
 */
import { Card } from "../ui/card";
import {
  defaultInstanceIdForAgent,
  defaultInstanceIdForDriver,
  ProviderDriverKind,
} from "@t3tools/contracts";
import type {
  EnvironmentId,
  ProviderInstanceId,
  ZeropsAgentAuth,
  ZeropsAgentAuthSnapshot,
  ZeropsAgentId,
  ZeropsLoginAddInput,
  ZeropsLoginKind,
  ZeropsUserId,
} from "@t3tools/contracts";
import {
  agentOwnershipNeedsAttention,
  agentOwnershipNotice,
  resolveAgentOwnership,
  type ZeropsAgentOwnership,
} from "@t3tools/client-runtime/zerops/agentOwnership";

import { crewLoginRunsWord } from "@t3tools/client-runtime/zerops/crew/phrases";
import { mateLoginSignerLine, type MateLoginRow } from "@t3tools/client-runtime/zerops/logins";
import { Fragment, useId, useState, type ReactNode } from "react";

import { formatTimestamp } from "~/timestampFormat";
import { ZeropsAgentLogo } from "./ZeropsAgentLogo";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  agentAuthAction,
  agentAuthLabel,
  agentLoginLabel,
  classifyAgentRowLogin,
  type ZeropsAgentLoginPresentation,
} from "@t3tools/client-runtime/zerops/agentLogin";
import { resolveAgentAuthorizer } from "@t3tools/client-runtime/zerops/agentOwnership";
import { OpenCodeAgentLine } from "./OpenCodeAgentKeys";
import { STATUS_BADGE_TONE } from "./primitives";
import { Badge } from "~/components/ui/badge";
import { LogoTile } from "~/components/ui/logo-tile";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { List } from "~/components/ui/list";
import { Separator } from "~/components/ui/separator";

export function ZeropsAgentAuthCard({
  snapshot,
  conversationAgentId,
  agentId,
  signInDemanded = false,
  viewerSubject,
  onSignIn,
  onManage,
  onCancel,
  onRecheck,
  signOutSupported,
  onSignOut,
  signOutPending,
  signOutError,
  otherAgents,
  openCodeEnvironmentId,
  density = "card",
  ...loginProps
}: {
  readonly snapshot: ZeropsAgentAuthSnapshot;
  readonly agentId?: ZeropsAgentId | undefined;
  readonly onManage?: ((instanceId: ProviderInstanceId) => void) | undefined;
  /** Agents Mate signs nobody in to, whose model providers sign in here (OpenCode's keys). */
  readonly otherAgents?: ReactNode;
  /** The environment whose OpenCode the compact list names in a line of its own, where it has it. */
  readonly openCodeEnvironmentId?: EnvironmentId | undefined;
  /**
   * `card` (default): every agent's controls in a card of their own. `compact` (inside the
   * Mate's home card): one line per agent — its name, its state, one verb — and every control
   * one press away, opened by itself while a sign-in runs or needs the person.
   */
  readonly density?: "card" | "compact";
  /**
   * Whether the conversation's own agent cannot work until somebody signs it in
   * (`agentAdmission(...).attention`). Another agent's missing sign-in only
   * offers its row's button: Milo, signed in to Claude, once sat under
   * "Authorize coding agents" because Codex was not.
   */
  readonly signInDemanded?: boolean | undefined;
  /**
   * The agent the conversation runs on, where it is one this card signs in. Signed in, the card
   * says so, and every other agent not signed in shrinks to a quiet line under it.
   */
  readonly conversationAgentId?: ZeropsAgentId | undefined;
  /** The signed-in Zerops user id, so a row can say whose login it is (D6). */
  readonly viewerSubject?: ZeropsUserId | undefined;
  readonly onSignIn: (agentId: ZeropsAgentId) => void;
  readonly onCancel: (agentId: ZeropsAgentId) => void;
  /** Whether the environment advertises `capabilities.agentSignOut`; absent or false hides Sign out (older servers). */
  readonly signOutSupported?: boolean | undefined;
  readonly onSignOut?: ((agentId: ZeropsAgentId) => void) | undefined;
  readonly signOutPending?: ReadonlySet<ZeropsAgentId> | undefined;
  readonly signOutError?: ReadonlyMap<ZeropsAgentId, string> | undefined;
} & ZeropsLoginsProps) {
  // This is where agents are managed, so it stays up as long as the feed is
  // available; the header alone demands, and only while the conversation's own
  // agent needs a sign-in.
  const own = snapshot.agents.find((agent) => agent.agentId === conversationAgentId);
  const ownSignedIn = !signInDemanded && own !== undefined && agentAuthAction(own) === "none";
  const rows = (
    <ZeropsAgentAuthRows
      agentId={agentId}
      quietOffers={agentId === undefined && ownSignedIn}
      onCancel={onCancel}
      onManage={onManage}
      onRecheck={onRecheck}
      onSignIn={onSignIn}
      onSignOut={onSignOut}
      signOutError={signOutError}
      signOutPending={signOutPending}
      signOutSupported={signOutSupported}
      snapshot={snapshot}
      viewerSubject={viewerSubject}
      {...loginProps}
    />
  );
  if (agentId !== undefined) return rows;
  if (density === "compact")
    return (
      <CompactAgents
        demanded={signInDemanded}
        logins={loginProps.logins ?? NO_LOGINS}
        loginStatus={loginProps.loginStatus}
        addLoginError={loginProps.addLoginError}
        onSignIn={onSignIn}
        onManage={onManage}
        otherAgents={otherAgents}
        openCodeEnvironmentId={openCodeEnvironmentId}
        rows={rows}
        signOutError={signOutError}
        snapshot={snapshot}
        viewerSubject={viewerSubject}
      />
    );
  return (
    <Card className="@container overflow-hidden" data-zerops-agent-auth-card variant="flat">
      <header className="px-4 py-2.5">
        <h3 className="text-body font-semibold text-foreground">
          {signInDemanded ? "Authorize coding agents" : "Coding agents"}
        </h3>
        <Text className="mt-0.5" render={<p />} variant="note">
          {/* Signed in, its row says it: the header only says whose access it is. */}
          {ownSignedIn
            ? "Access is shared by this project."
            : "Sign in inside this Zerops Control Plane. Access is shared by this project."}
        </Text>
      </header>
      <Separator />
      {rows}
      {otherAgents}
    </Card>
  );
}

/**
 * The coding agents as the Mate's home card lists them: one line each — its mark, its name, its
 * state and one verb (*Sign in* where that is all it needs, else *Manage* opens Settings).
 * A sign-in running or asking for the person, a check that failed, or a
 * refusal draws its controls in place: nothing that needs a hand hides.
 */
function CompactAgents({
  snapshot,
  demanded,
  logins,
  loginStatus,
  addLoginError,
  signOutError,
  viewerSubject,
  onSignIn,
  onManage,
  rows,
  otherAgents,
  openCodeEnvironmentId,
}: {
  readonly snapshot: ZeropsAgentAuthSnapshot;
  readonly demanded: boolean;
  readonly logins: ReadonlyArray<MateLoginRow>;
  readonly loginStatus: ((loginId: string) => ZeropsLoginActionStatus) | undefined;
  readonly addLoginError: string | undefined;
  readonly signOutError: ReadonlyMap<ZeropsAgentId, string> | undefined;
  readonly viewerSubject: ZeropsUserId | undefined;
  readonly onSignIn: (agentId: ZeropsAgentId) => void;
  readonly onManage: ((instanceId: ProviderInstanceId) => void) | undefined;
  readonly rows: ReactNode;
  readonly otherAgents: ReactNode;
  readonly openCodeEnvironmentId: EnvironmentId | undefined;
}) {
  const needsHand =
    demanded ||
    addLoginError !== undefined ||
    (signOutError?.size ?? 0) > 0 ||
    snapshot.agents.some((agent) => {
      const login = classifyAgentRowLogin(agent);
      const action = agentAuthAction(agent);
      return (
        (login.kind !== "none" && login.kind !== "succeeded") ||
        action === "check-again" ||
        action === "register-again" ||
        agent.verification?.reason !== undefined ||
        agent.registration?.reason !== undefined
      );
    }) ||
    logins.some(
      (login) =>
        !login.default &&
        (LOGIN_IN_PROGRESS_PHASES.has(login.login?.phase ?? "") ||
          loginStatus?.(login.id).error !== undefined),
    );
  if (needsHand)
    return (
      <div className="@container min-w-0" data-zerops-agent-auth-card data-density="compact">
        <div className="-mx-3.5">
          {rows}
          {otherAgents}
        </div>
      </div>
    );
  return (
    <List
      aria-label="The coding agents it works through"
      className="flex min-w-0 flex-col"
      data-zerops-agent-auth-card
      data-density="compact"
      render={<ul />}
    >
      {snapshot.agents.map((agent) => {
        const login = classifyAgentRowLogin(agent);
        const action = agentAuthAction(agent);
        const ownership = resolveAgentOwnership({
          credPresent: agent.credPresent,
          authorizedBy: resolveAgentAuthorizer(agent, viewerSubject),
          viewerSubject,
        });
        // Whose login it is, is a fact of the row and never an alarm: a colleague's Mate works
        // through its person's login, and whoever reads along is asked for nothing. Where the
        // viewer is the one who must sign in, the conversation asks them.
        const status = agentStatusPresentation(agent, login, true);
        const signedIn = action === "none" && status.tone === "ok";
        const word = signedIn
          ? ownership === "mine"
            ? "signed in by you"
            : agentOwnershipNeedsAttention(ownership)
              ? "signed in by another member"
              : agent.state === "authorized-token"
                ? "signed in by a project token"
                : "signed in"
          : status.label;
        const extra = logins.filter((entry) => !entry.default && entry.agent === agent.agentId);
        const signInOnly = action === "sign-in" && login.kind === "none" && extra.length === 0;
        return (
          <li
            // One size for the row: the agent's name and its state words share a baseline, and a
            // state said with a dot takes the row's size (it once took the page's, a size larger).
            className="flex min-h-10 min-w-0 items-center justify-between gap-3 py-1.5 text-body"
            data-agent-id={agent.agentId}
            data-zerops-agent-line=""
            key={agent.agentId}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <AgentLogo agentId={agent.agentId} size="sm" />
              <span className="shrink-0 font-medium text-foreground">
                {ZEROPS_AGENT_NAMES[agent.agentId]}
              </span>
              {status.tone === "ok" || status.tone === "off" ? (
                <span className="min-w-0 truncate text-muted-foreground">
                  {extra.length === 0
                    ? word
                    : `${word} · ${String(extra.length)} more ${extra.length === 1 ? "login" : "logins"}`}
                </span>
              ) : (
                <Badge dot tone={STATUS_BADGE_TONE[status.tone]}>
                  {word}
                </Badge>
              )}
            </span>
            {signInOnly || onManage !== undefined ? (
              <Button
                onClick={() =>
                  signInOnly
                    ? onSignIn(agent.agentId)
                    : onManage?.(defaultInstanceIdForAgent(agent.agentId))
                }
                size="sm"
                variant={signInOnly ? "link" : "ghost"}
              >
                {signInOnly ? "Sign in" : "Manage"}
              </Button>
            ) : null}
          </li>
        );
      })}
      {openCodeEnvironmentId === undefined || onManage === undefined ? null : (
        <OpenCodeAgentLine
          environmentId={openCodeEnvironmentId}
          onManage={() => onManage(defaultInstanceIdForDriver(ProviderDriverKind.make("opencode")))}
        />
      )}
    </List>
  );
}

/** No logins beyond the agent rows: a server that lists none. */
const NO_LOGINS: ReadonlyArray<MateLoginRow> = [];

/** A login's pending action and its last failure, from `useMateLogins`. */
interface ZeropsLoginActionStatus {
  readonly pending: boolean;
  readonly error: string | undefined;
}

/**
 * The logins beyond each agent's own (crew mode's *Runs on*). Every handler
 * absent hides its action; `onAddLogin` absent — a server without
 * `capabilities.mateLogins` — hides *Add another login*.
 */
interface ZeropsLoginsProps {
  readonly onRecheck?: ((agentId: ZeropsAgentId, loginId?: string) => void) | undefined;
  /** Every login, as `mateLoginRows` lists them; the defaults lend their crewmates to the agent rows. */
  readonly logins?: ReadonlyArray<MateLoginRow> | undefined;
  /** A signer's name, where the client knows it. */
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
  readonly onAddLogin?: ((input: ZeropsLoginAddInput) => void) | undefined;
  /** Why the last add was refused. */
  readonly addLoginError?: string | undefined;
  readonly onSignInLogin?: ((login: MateLoginRow) => void) | undefined;
  readonly onCancelLogin?: ((login: MateLoginRow) => void) | undefined;
  readonly onSignOutLogin?: ((login: MateLoginRow) => void) | undefined;
  readonly onRemoveLogin?: ((login: MateLoginRow) => void) | undefined;
  readonly loginStatus?: ((loginId: string) => ZeropsLoginActionStatus) | undefined;
}

/**
 * The rows alone — one per agent CLI, each followed by its further logins —
 * for a surface that already says why they are there (an empty conversation
 * asking for a sign-in) and needs no card header repeating it.
 */
function ZeropsAgentAuthRows({
  snapshot,
  agentId,
  viewerSubject,
  onSignIn,
  onManage,
  onCancel,
  onRecheck,
  signOutSupported,
  onSignOut,
  signOutPending,
  signOutError,
  logins = NO_LOGINS,
  nameOf,
  onAddLogin,
  addLoginError,
  onSignInLogin,
  onCancelLogin,
  onSignOutLogin,
  onRemoveLogin,
  loginStatus,
  quietOffers = false,
}: {
  readonly snapshot: ZeropsAgentAuthSnapshot;
  readonly agentId: ZeropsAgentId | undefined;
  readonly onManage: ((instanceId: ProviderInstanceId) => void) | undefined;
  /** The conversation's agent is signed in: another agent's bare sign-in is a quiet line, not a row. */
  readonly quietOffers?: boolean | undefined;
  readonly viewerSubject?: ZeropsUserId | undefined;
  readonly onSignIn: (agentId: ZeropsAgentId) => void;
  readonly onCancel: (agentId: ZeropsAgentId) => void;
  readonly signOutSupported?: boolean | undefined;
  readonly onSignOut?: ((agentId: ZeropsAgentId) => void) | undefined;
  readonly signOutPending?: ReadonlySet<ZeropsAgentId> | undefined;
  readonly signOutError?: ReadonlyMap<ZeropsAgentId, string> | undefined;
} & ZeropsLoginsProps) {
  // One authorized agent is enough to work: the other's row is then an
  // offer, not a demand (the audit run, 2026-09-17: Codex's "Action
  // required" stayed lit after Claude Code was signed in).
  const anotherAuthorized = (agent: ZeropsAgentAuth) =>
    snapshot.agents.some(
      (other) => other.agentId !== agent.agentId && agentAuthAction(other) === "none",
    );
  // Nothing of its own to show — no sign-in running, no further login — so all it offers is a
  // sign-in, which the signed-in conversation does not need.
  const offerOnly = (agent: ZeropsAgentAuth) =>
    quietOffers &&
    agentAuthAction(agent) === "sign-in" &&
    classifyAgentRowLogin(agent).kind === "none" &&
    !logins.some((login) => login.agent === agent.agentId && !login.default);
  const agents =
    agentId === undefined
      ? snapshot.agents
      : snapshot.agents.filter((agent) => agent.agentId === agentId);
  const offers = agents.filter(offerOnly);
  return (
    <List data-zerops-agent-auth-rows>
      {agents
        .filter((agent) => !offerOnly(agent))
        .map((agent) => (
          <Fragment key={agent.agentId}>
            <ZeropsAgentAuthRow
              agent={agent}
              runsOn={logins.find((login) => login.default && login.agent === agent.agentId)}
              onCancel={onCancel}
              onRecheck={onRecheck}
              onSignIn={onSignIn}
              onManage={
                onManage === undefined
                  ? undefined
                  : () => onManage(defaultInstanceIdForAgent(agent.agentId))
              }
              onSignOut={onSignOut}
              quiet={anotherAuthorized(agent)}
              signOutError={signOutError?.get(agent.agentId)}
              signOutPending={signOutPending?.has(agent.agentId) ?? false}
              signOutSupported={signOutSupported ?? false}
              viewerSubject={viewerSubject}
            />
            {logins
              .filter((login) => !login.default && login.agent === agent.agentId)
              .map((login) => (
                <ZeropsLoginRow
                  key={login.id}
                  login={login}
                  nameOf={nameOf}
                  onRecheck={onRecheck}
                  onCancel={onCancelLogin}
                  onRemove={onRemoveLogin}
                  onSignIn={onSignInLogin}
                  onSignOut={onSignOutLogin}
                  status={loginStatus?.(login.id)}
                  viewerSubject={viewerSubject}
                />
              ))}
            {onAddLogin === undefined ? null : (
              <AddLoginControl agentId={agent.agentId} error={addLoginError} onAdd={onAddLogin} />
            )}
          </Fragment>
        ))}
      {offers.map((agent) => (
        <Text
          className="flex flex-wrap items-center gap-x-2 px-4 py-2"
          render={<p />}
          variant="note"
          key={agent.agentId}
          data-agent-id={agent.agentId}
          data-zerops-agent-offer
        >
          <span>{ZEROPS_AGENT_NAMES[agent.agentId]} isn’t signed in.</span>
          <Button size="sm" variant="link" onClick={() => onSignIn(agent.agentId)}>
            {AGENT_SIGN_IN_LABELS[agent.agentId]}
          </Button>
        </Text>
      ))}
    </List>
  );
}

function ZeropsAgentAuthRow({
  agent,
  runsOn,
  viewerSubject,
  quiet,
  onSignIn,
  onManage,
  onCancel,
  onRecheck,
  signOutSupported,
  onSignOut,
  signOutPending,
  signOutError,
}: {
  readonly agent: ZeropsAgentAuth;
  /** This agent's own login, for the crewmates that run on it. */
  readonly runsOn?: Pick<MateLoginRow, "crewmates" | "lead"> | undefined;
  readonly viewerSubject?: ZeropsUserId | undefined;
  /** Another agent is signed in, so this one's sign-in is an offer. */
  readonly onRecheck?: ((agentId: ZeropsAgentId, loginId?: string) => void) | undefined;
  readonly quiet: boolean;
  readonly onSignIn: (agentId: ZeropsAgentId) => void;
  readonly onManage: (() => void) | undefined;
  readonly onCancel: (agentId: ZeropsAgentId) => void;
  readonly signOutSupported: boolean;
  readonly onSignOut?: ((agentId: ZeropsAgentId) => void) | undefined;
  readonly signOutPending: boolean;
  readonly signOutError?: string | undefined;
}) {
  const login = classifyAgentRowLogin(agent);
  const label = login.kind === "none" ? agentAuthLabel(agent) : agentLoginLabel(login);
  const status = agentStatusPresentation(agent, login, quiet);
  // Whose subscription a turn here would spend. Silent for your own agent —
  // telling someone their own login is theirs is noise on every screen.
  const ownership = resolveAgentOwnership({
    credPresent: agent.credPresent,
    authorizedBy: resolveAgentAuthorizer(agent, viewerSubject),
    viewerSubject,
  });
  const ownershipNotice = agentOwnershipNotice(ownership);

  return (
    <div
      className="flex flex-col items-stretch gap-2.5 px-4 py-2.5 text-body @sm:flex-row @sm:items-center @sm:justify-between"
      data-agent-id={agent.agentId}
      data-agent-state={agent.state}
      data-agent-login-phase={login.kind}
      data-zerops-agent-auth-row
    >
      <div className="flex min-w-0 items-center gap-3" data-zerops-agent-identity>
        <AgentLogo agentId={agent.agentId} />
        <div className="min-w-0">
          <span className="block leading-5 font-medium text-foreground">
            {ZEROPS_AGENT_NAMES[agent.agentId]}
          </span>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <Badge dot tone={STATUS_BADGE_TONE[status.tone]}>
              {status.label}
            </Badge>
            {label === status.label ? null : (
              <Text className="min-w-0" variant="note">
                {label}
              </Text>
            )}
          </div>
          {/* A check that holds says nothing a clock adds; one that did not, when it ran. */}
          {agent.verification?.status === "authenticated" &&
          agent.verification.reason === undefined ? null : (
            <AuthCheckedAt at={agent.verification?.checkedAt} />
          )}
          <RunsOnLine runsOn={runsOn} />
        </div>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1.5 ps-11 @sm:items-end @sm:ps-0">
        {ownershipNotice === undefined ? null : (
          <p
            className={
              agentOwnershipNeedsAttention(ownership)
                ? "text-caption leading-4 text-warning"
                : "text-caption leading-4 text-muted-foreground"
            }
            data-zerops-agent-ownership={ownership}
          >
            {ownershipNotice}
          </p>
        )}
        {agent.verification?.reason === undefined &&
        agent.registration?.reason === undefined ? null : (
          <Text render={<p />} variant="error">
            {agent.verification?.reason ?? agent.registration?.reason}
          </Text>
        )}
        {(agentAuthAction(agent) === "check-again" ||
          agentAuthAction(agent) === "register-again") &&
        onRecheck !== undefined &&
        ownership !== "someone-else" ? (
          <Button size="md" variant="primary" onClick={() => onRecheck(agent.agentId)}>
            {agentAuthAction(agent) === "check-again" ? "Check again" : "Register again"}
          </Button>
        ) : (
          <ZeropsAgentAuthActionSlot
            agent={agent}
            login={login}
            onCancel={onCancel}
            onSignIn={onSignIn}
            onSignOut={onSignOut}
            ownership={ownership}
            signOutError={signOutError}
            signOutPending={signOutPending}
            signOutSupported={signOutSupported}
          />
        )}
        {onManage === undefined ? null : (
          <Button size="sm" variant="ghost" onClick={onManage}>
            Manage
          </Button>
        )}
      </div>
    </div>
  );
}

/** The receipt's source time, without a clock or a background recheck. */
function AuthCheckedAt({ at }: { readonly at: number | undefined }) {
  if (at === undefined) return null;
  const iso = new Date(at).toISOString();
  return (
    <Text render={<p />} variant="meta">
      Last checked <time dateTime={iso}>{formatTimestamp(iso, "locale")}</time>
    </Text>
  );
}

/** Which crewmates run on a login, the lead named as the lead; nothing when none does. */
function RunsOnLine({
  runsOn,
}: {
  readonly runsOn?: Pick<MateLoginRow, "crewmates" | "lead"> | undefined;
}) {
  if (runsOn === undefined || runsOn.crewmates.length === 0) return null;
  return (
    <Text className="mt-0.5" render={<p />} variant="note" data-zerops-login-crewmates>
      {crewLoginRunsWord(runsOn.crewmates, runsOn.lead)}
    </Text>
  );
}

const LOGIN_IN_PROGRESS_PHASES: ReadonlySet<string> = new Set([
  "starting",
  "menu",
  "awaiting-browser",
  "awaiting-code",
  "verifying-code",
]);

/** A further login's status: its login walker while one runs, else its own state. */
function loginStatusPresentation(login: MateLoginRow): {
  readonly label: string;
  readonly tone: "attention" | "busy" | "failed" | "off" | "ok";
} {
  switch (login.login?.phase) {
    case "starting":
    case "menu":
    case "verifying-code":
      return { label: "Signing in", tone: "busy" };
    case "awaiting-browser":
    case "awaiting-code":
      return { label: "Action required", tone: "attention" };
    case "failed":
      if (login.state !== "authorized") return { label: "Sign-in failed", tone: "failed" };
      break;
    default:
      break;
  }
  if (login.verification?.status === "checking") return { label: "Checking", tone: "busy" };
  if (login.verification?.status === "unknown" && login.verification.checkedAt !== undefined)
    return { label: "Couldn't verify", tone: "failed" };
  switch (login.state) {
    case "authorized":
      return { label: login.kind === "apiKey" ? "Added" : "Authorized", tone: "ok" };
    case "registering":
      return { label: "Checking", tone: "busy" };
    case "reconnect":
    case "needs-reauth":
      return { label: "Sign in again", tone: "attention" };
    case "not-authorized":
      return { label: login.kind === "apiKey" ? "No key" : "Not signed in", tone: "off" };
  }
}

/**
 * One login beyond its agent's own: whose it is, which crewmates run on it,
 * and what can be done — sign it in, sign it out (your own account), remove
 * it. A login somebody else signed in serves only their crews (N9).
 */
function ZeropsLoginRow({
  login,
  viewerSubject,
  nameOf,
  status,
  onSignIn,
  onCancel,
  onRecheck,
  onSignOut,
  onRemove,
}: {
  readonly login: MateLoginRow;
  readonly viewerSubject?: ZeropsUserId | undefined;
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
  readonly onRecheck?: ((agentId: ZeropsAgentId, loginId?: string) => void) | undefined;
  readonly status?: ZeropsLoginActionStatus | undefined;
  readonly onSignIn?: ((login: MateLoginRow) => void) | undefined;
  readonly onCancel?: ((login: MateLoginRow) => void) | undefined;
  readonly onSignOut?: ((login: MateLoginRow) => void) | undefined;
  readonly onRemove?: ((login: MateLoginRow) => void) | undefined;
}) {
  const presentation = loginStatusPresentation(login);
  const signer = mateLoginSignerLine(login, viewerSubject, nameOf);
  const someoneElses = login.signedInBy !== undefined && login.signedInBy !== viewerSubject;
  const signerName = login.signedInBy === undefined ? "" : (nameOf?.(login.signedInBy) ?? "");
  const walking = login.login !== undefined && LOGIN_IN_PROGRESS_PHASES.has(login.login.phase);
  const signedIn = login.state === "authorized" || login.state === "registering";
  const pending = status?.pending ?? false;

  return (
    <div
      className="flex flex-col items-stretch gap-2.5 px-4 py-2.5 text-body @sm:flex-row @sm:items-center @sm:justify-between"
      data-login-id={login.id}
      data-login-state={login.state}
      data-zerops-login-row
    >
      <div className="flex min-w-0 items-center gap-3">
        <AgentLogo agentId={login.agent} />
        <div className="min-w-0">
          <span className="block leading-5 font-medium text-foreground">{login.title}</span>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <Badge dot tone={STATUS_BADGE_TONE[presentation.tone]}>
              {presentation.label}
            </Badge>
            {signer === presentation.label ? null : (
              <Text className="min-w-0" variant="note">
                {signer}
              </Text>
            )}
          </div>
          <AuthCheckedAt at={login.verification?.checkedAt} />
          <RunsOnLine runsOn={login} />
        </div>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1.5 ps-11 @sm:items-end @sm:ps-0">
        {someoneElses && signedIn ? (
          <Text render={<p />} variant="note">
            {signerName.trim().length === 0
              ? "Only their crews can use it."
              : `Only ${signerName.trim()}'s crews can use it.`}
          </Text>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 @sm:justify-end">
          {walking && onSignIn !== undefined ? (
            <Button
              data-zerops-login-sign-in
              onClick={() => {
                onSignIn(login);
              }}
              size="md"
              variant="primary"
            >
              Continue authorization
            </Button>
          ) : null}
          {walking && onCancel !== undefined ? (
            <Button
              onClick={() => {
                onCancel(login);
              }}
              size="sm"
              variant="ghost"
            >
              Cancel
            </Button>
          ) : null}
          {!walking &&
          login.verification?.status === "unknown" &&
          login.verification.checkedAt !== undefined &&
          !someoneElses &&
          onRecheck !== undefined ? (
            <Button
              disabled={pending}
              size="md"
              variant="primary"
              onClick={() => onRecheck(login.agent, login.id)}
            >
              Check again
            </Button>
          ) : null}
          {!walking &&
          login.verification?.status !== "unknown" &&
          login.verification?.status !== "checking" &&
          !signedIn &&
          login.kind === "subscription" &&
          onSignIn !== undefined ? (
            <Button
              data-zerops-login-sign-in
              disabled={pending}
              onClick={() => {
                onSignIn(login);
              }}
              size="md"
              variant={someoneElses ? "link" : "primary"}
            >
              {someoneElses ? AGENT_OWNERSHIP_RECOVERY_LABEL : "Sign in"}
            </Button>
          ) : null}
          {!walking &&
          signedIn &&
          login.kind === "subscription" &&
          !someoneElses &&
          onSignOut !== undefined ? (
            <Button
              data-zerops-login-sign-out
              disabled={pending}
              onClick={() => {
                onSignOut(login);
              }}
              size="sm"
              variant="ghost"
            >
              Sign out
            </Button>
          ) : null}
          {onRemove === undefined ? null : (
            <Button
              data-zerops-login-remove
              disabled={pending}
              onClick={() => {
                onRemove(login);
              }}
              size="sm"
              variant="ghost"
            >
              {pending ? "Working…" : "Remove"}
            </Button>
          )}
        </div>
        {login.verification?.reason === undefined ? null : (
          <Text render={<p />} variant="error">
            {login.verification.reason}
          </Text>
        )}
        {status?.error === undefined ? null : (
          <Text
            className="w-full @sm:text-right"
            data-zerops-login-error
            render={<p />}
            variant="error"
          >
            {status.error}
          </Text>
        )}
      </div>
    </div>
  );
}

/**
 * *Add another login* under an agent: for Claude a second account or an API
 * key, for Codex a second account. An account is signed in right after it is
 * added; a key is stored for that login alone.
 */
function AddLoginControl({
  agentId,
  error,
  onAdd,
}: {
  readonly agentId: ZeropsAgentId;
  readonly error?: string | undefined;
  readonly onAdd: (input: ZeropsLoginAddInput) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ZeropsLoginKind>("subscription");
  const [label, setLabel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const labelId = useId();
  const keyId = useId();
  const needsKey = kind === "apiKey";
  const ready = needsKey ? apiKey.trim().length > 0 : label.trim().length > 0;

  if (!open) {
    return (
      // The ghost button's own padding carries its words onto the rows' logo edge.
      <div className="py-2 pr-4 pl-2.5">
        <Button
          data-zerops-add-login={agentId}
          onClick={() => {
            setOpen(true);
          }}
          size="sm"
          variant="ghost"
        >
          + Add another login
        </Button>
        {error === undefined ? null : (
          <Text className="ps-1.5" render={<p />} variant="error">
            {error}
          </Text>
        )}
      </div>
    );
  }

  return (
    <form
      className="space-y-2 px-4 py-2.5"
      data-zerops-add-login-form={agentId}
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        onAdd({
          agent: agentId,
          kind,
          label: label.trim(),
          ...(needsKey ? { apiKey: apiKey.trim() } : {}),
        });
        setOpen(false);
        setLabel("");
        setApiKey("");
      }}
    >
      {agentId === "claude-code" ? (
        <ToggleGroup
          aria-label="Sign in with"
          onValueChange={(value) => {
            const next = value[0];
            if (next === "subscription" || next === "apiKey") setKind(next);
          }}
          value={[kind]}
          variant="segmented"
        >
          <Toggle value="subscription">Another account</Toggle>
          <Toggle value="apiKey">API key</Toggle>
        </ToggleGroup>
      ) : null}
      <div className="space-y-1">
        <Label htmlFor={labelId}>{needsKey ? "Name (optional)" : "Name"}</Label>
        <Input
          id={labelId}
          maxLength={32}
          onChange={(event) => {
            setLabel(event.target.value);
          }}
          placeholder="work"
          value={label}
        />
      </div>
      {needsKey ? (
        <div className="space-y-1">
          <Label htmlFor={keyId}>Anthropic API key</Label>
          <Input
            autoComplete="off"
            id={keyId}
            onChange={(event) => {
              setApiKey(event.target.value);
            }}
            spellCheck={false}
            type="password"
            value={apiKey}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          onClick={() => {
            setOpen(false);
          }}
          size="sm"
          type="button"
          variant="ghost"
        >
          Cancel
        </Button>
        <Button disabled={!ready} size="md" type="submit" variant="primary">
          {needsKey ? "Add key" : "Add and sign in"}
        </Button>
      </div>
    </form>
  );
}

function AgentLogo({
  agentId,
  size = "md",
}: {
  readonly agentId: ZeropsAgentId;
  /** `sm`: a compact line's 22 px mark. */
  readonly size?: "sm" | "md";
}) {
  return (
    <LogoTile data-zerops-agent-logo={agentId} size={size}>
      <ZeropsAgentLogo agentId={agentId} />
    </LogoTile>
  );
}

function agentStatusPresentation(
  agent: ZeropsAgentAuth,
  login: ZeropsAgentLoginPresentation,
  quiet: boolean,
): { readonly label: string; readonly tone: "attention" | "busy" | "failed" | "off" | "ok" } {
  switch (login.kind) {
    case "starting":
    case "menu":
      return { label: "Signing in", tone: "busy" };
    case "verifying-code":
      return { label: "Checking the code", tone: "busy" };
    case "confirming":
      return { label: "Confirming", tone: "busy" };
    case "awaiting-browser":
    case "awaiting-code":
      return { label: "Action required", tone: "attention" };
    case "succeeded":
      return { label: "Authorized", tone: "ok" };
    case "failed":
      return { label: "Sign-in failed", tone: "failed" };
    case "none": {
      const action = agentAuthAction(agent);
      if (action === "sign-in") {
        return quiet
          ? { label: agentAuthLabel(agent), tone: "off" }
          : { label: "Action required", tone: "attention" };
      }
      if (action === "check-again" || action === "register-again")
        return { label: agentAuthLabel(agent), tone: "failed" };
      if (action === "registering" && agent.verification?.status === "checking")
        return { label: "Checking", tone: "busy" };
      if (action === "registering" && agent.registration?.status === "accepted")
        return { label: "Registration accepted", tone: "off" };
      if (action === "registering") {
        return { label: "Registering", tone: "busy" };
      }
      return { label: agentAuthLabel(agent), tone: "ok" };
    }
  }
}

function ZeropsAgentAuthActionSlot({
  agent,
  login,
  onSignIn,
  onCancel,
  onSignOut,
  ownership,
  signOutSupported,
  signOutPending,
  signOutError,
}: {
  readonly agent: ZeropsAgentAuth;
  readonly login: ZeropsAgentLoginPresentation;
  readonly onSignIn: (agentId: ZeropsAgentId) => void;
  readonly onCancel: (agentId: ZeropsAgentId) => void;
  readonly onSignOut?: ((agentId: ZeropsAgentId) => void) | undefined;
  readonly ownership: ZeropsAgentOwnership;
  readonly signOutSupported: boolean;
  readonly signOutPending: boolean;
  readonly signOutError?: string | undefined;
}) {
  switch (login.kind) {
    case "none":
      return (
        <ZeropsAgentAuthActionButton
          agent={agent}
          onSignIn={onSignIn}
          onSignOut={onSignOut}
          ownership={ownership}
          signOutError={signOutError}
          signOutPending={signOutPending}
          signOutSupported={signOutSupported}
        />
      );
    case "starting":
    case "menu":
    case "awaiting-browser":
    case "awaiting-code":
    case "verifying-code":
      return (
        <div className="flex flex-wrap items-center gap-2 @sm:justify-end">
          <Button
            data-zerops-agent-primary-action
            onClick={() => {
              onSignIn(agent.agentId);
            }}
            size="md"
            variant="primary"
          >
            Continue authorization
          </Button>
          <CancelLoginButton agentId={agent.agentId} onCancel={onCancel} />
        </div>
      );
    case "confirming":
    case "succeeded":
      return null;
    case "failed":
      return (
        <Button
          onClick={() => {
            onSignIn(agent.agentId);
          }}
          size="md"
          variant="primary"
        >
          Review authorization
        </Button>
      );
  }
}

function CancelLoginButton({
  agentId,
  onCancel,
}: {
  readonly agentId: ZeropsAgentId;
  readonly onCancel: (agentId: ZeropsAgentId) => void;
}) {
  return (
    <Button
      onClick={() => {
        onCancel(agentId);
      }}
      size="sm"
      variant="ghost"
    >
      Cancel
    </Button>
  );
}

/**
 * Once an agent is fully authorized (D6 round 5), the row is never a dead
 * end: a token-authorized agent belongs to the project, not a person, so
 * there is nothing to switch or sign out (`ZeropsAgentLoginErrorReason`'s
 * `"token-authorized"` is the server saying the same thing); everyone else
 * gets an account action (their own login: "Switch account"; anybody
 * else's, or nobody recorded: "Use my account") and, only where the
 * environment advertises `capabilities.agentSignOut`, "Sign out".
 */
function ZeropsAgentAuthActionButton({
  agent,
  onSignIn,
  onSignOut,
  ownership,
  signOutSupported,
  signOutPending,
  signOutError,
}: {
  readonly agent: ZeropsAgentAuth;
  readonly onSignIn: (agentId: ZeropsAgentId) => void;
  readonly onSignOut?: ((agentId: ZeropsAgentId) => void) | undefined;
  readonly ownership: ZeropsAgentOwnership;
  readonly signOutSupported: boolean;
  readonly signOutPending: boolean;
  readonly signOutError?: string | undefined;
}) {
  const action = agentAuthAction(agent);
  if (action === "sign-in") {
    return (
      <Button
        data-zerops-agent-primary-action={ownership !== "someone-else" || undefined}
        onClick={() => {
          onSignIn(agent.agentId);
        }}
        size="md"
        variant={ownership === "someone-else" ? "link" : "primary"}
      >
        {ownership === "someone-else"
          ? AGENT_OWNERSHIP_RECOVERY_LABEL
          : AGENT_SIGN_IN_LABELS[agent.agentId]}
      </Button>
    );
  }
  if (action === "registering" && agent.registration?.status === "accepted") return null;
  if (action === "registering") {
    // The watcher marks this within seconds of the credential artifact
    // appearing — there is nothing for the user to click while it does.
    return (
      <Button disabled size="sm" variant="secondary">
        {agent.verification?.status === "checking" ? "Checking…" : "Registering…"}
      </Button>
    );
  }
  if (action !== "none") return null;

  if (agent.state === "authorized-token") {
    return (
      <Text render={<p />} variant="note">
        Authorized by a project token
      </Text>
    );
  }

  if (ownership !== "mine" && ownership !== "someone-else" && ownership !== "unrecorded") {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 @sm:justify-end">
      <Button
        {...(ownership === "mine"
          ? { "data-zerops-agent-switch-account": true }
          : { "data-zerops-agent-use-my-account": true })}
        onClick={() => {
          onSignIn(agent.agentId);
        }}
        size="sm"
        variant={ownership === "someone-else" ? "link" : "secondary"}
      >
        {ownership === "mine" ? "Switch account" : AGENT_OWNERSHIP_RECOVERY_LABEL}
      </Button>
      {signOutSupported && onSignOut !== undefined ? (
        <Button
          data-zerops-agent-sign-out
          disabled={signOutPending}
          onClick={() => {
            onSignOut(agent.agentId);
          }}
          size="sm"
          variant="ghost"
        >
          {signOutPending ? "Signing out…" : "Sign out"}
        </Button>
      ) : null}
      {signOutError === undefined ? null : (
        <Text
          className="w-full @sm:text-right"
          data-zerops-agent-sign-out-error
          render={<p />}
          variant="error"
        >
          {signOutError}
        </Text>
      )}
    </div>
  );
}
