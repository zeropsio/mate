/**
 * Tools: what this Mate's coding agents can use right now and, where something doesn't work, why
 * and what to do. Rows group by what needs the person — Needs you (the Mate's proposals, a
 * sign-in, a key, a failure to try again), Ready, Not checked yet, Off — and every row has the same
 * four columns: a neutral tile, the name and its meta line (each installed agent as a mark), a
 * right column holding either the one thing to do or the state, and the chevron. An open row lines
 * its facts up in one label column and keeps maintenance quiet at its foot: one outlined action, a
 * quiet Turn off or on, and Remove alone at the right edge. "Add a tool" at the head's edge opens
 * the same card the Mate proposes with; a sign-in runs in its own dialog (`ToolSignInDialog`).
 *
 * Every Mate's conversation opens it as a side-panel page; a Mate's Settings show it as a page.
 * A person who only reads the Mate sees each tool's state, never an action on it.
 *
 * `McpPanelBody` draws the Tools surface. `McpPanel` supplies the Mate's reads and commands.
 */
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  mcpAgentCannot,
  type EnvironmentId,
  type McpServerAddInput,
  type ProviderDriverKind,
  type ThreadId,
} from "@t3tools/contracts";
import { ChevronRightIcon, PlugIcon, PlusIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useEnvironment } from "~/state/environments";
import { useProposalDecisions } from "~/zerops/proposalRecord";
import { useKnownMate } from "~/zerops/useZeropsMates";

import { AskCard, AskFooter } from "../ask/AskCard";
import { ConversationWatchContext } from "../chat/conversationWatch";
import { PROVIDER_ICON_BY_PROVIDER } from "../chat/providerIconUtils";
import { RightPanelPageEdge } from "../RightPanelPage";
import { PanelEmpty, PanelFailure, PanelPageBody, PanelReading } from "../sidePanel/PanelPageParts";
import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Failure } from "../ui/failure";
import { Fact, Facts } from "../ui/facts";
import { Input } from "../ui/input";
import { List } from "../ui/list";
import { LogoTile } from "../ui/logo-tile";
import { PageHeader } from "../ui/page-header";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { Textarea } from "../ui/textarea";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { STATUS_BADGE_TONE } from "../zerops/primitives";
import { McpProposalCardContainer } from "../zerops/proposal/McpProposalCardContainer";
import type { McpProposal } from "../zerops/proposal/mcpProposal.logic";
import { useAddReadSince } from "./useAddReadSince";
import { mcpPluginRows, type McpPluginRow } from "./mcpPluginRows";
import {
  mcpProposalStands,
  agentDisplayName,
  BLANK_SIGN_IN,
  buildMcpRows,
  groupMcpRows,
  MCP_SECRET_MASK,
  mcpAppRedirects,
  mcpEditSecrets,
  mcpSecretsFormText,
  mcpSignInStart,
  mcpTileInitials,
  mcpWhere,
  readMcpAddForm,
  readMcpSecretsForm,
  readMcpSignInEdit,
  type McpAddForm,
  type McpAddFormErrors,
  type McpEditSecrets,
  type McpRowGroup,
  type McpServerRow,
  type McpSignInChoice,
  type McpSignInFields,
  type McpTabState,
} from "./McpServers.logic";
import { ToolSignInDialog } from "./ToolSignInDialog";
import {
  useMcpServers,
  type McpAction,
  type McpActionResult,
  type McpSignInResult,
} from "./useMcpServers";
import { mcpSignInWaits, type McpLogins, type McpSigner } from "./mcpSignIns";

const NO_LOGINS: McpLogins = [];

const MCP_WORDS = {
  readFailed: "Couldn't read the tools.",
  tryAgain: "Try again",
  none: "No tools added",
  noneLine: (mate: string) =>
    `${mate} already has everything Mate comes with. Add Linear, Sentry or your own.`,
  addTool: "Add a tool",
  groups: {
    waiting: NEEDS_YOU_WORD,
    ready: "Ready",
    unchecked: "Not checked yet",
    off: "Off",
  } satisfies Record<McpRowGroup, string>,
  plugins: "From Claude Code's plugins",
  pluginsHow:
    "Claude Code brings these with its plugins, such as the ones synced from your Claude account. Mate can't sign in to them or change them: sign in or turn the plugin off where you added it in Claude. Your agent works without them.",
  proposedBy: (mate: string) => `Proposed by ${mate}`,
  review: "Review",
  reads: "Reads",
  changes: "Changes",
  tools: "Tools",
  noTools: "None reported yet",
  more: (count: number) => `+ ${String(count)} more`,
  error: "Error",
  runs: "Runs",
  connectsTo: "Connects to",
  signsIn: "Signs in",
  signedIn: "Signed in",
  whenAsked: "In the browser, when the server asks",
  comesWith: "Comes with",
  everyMate: "every Mate (zcp)",
  keptIn: "Kept in",
  fromRepo: "this repo's .mcp.json; edit it there",
  agents: "Agents",
  reconnect: "Reconnect",
  signIn: "Sign in",
  signInAgain: "Sign in again",
  signOut: "Sign out",
  edit: "Edit",
  editEnv: "Edit environment",
  editHeaders: "Edit sign-in and headers",
  signInHow: "How does it sign in?",
  signInNone: "None",
  signInKey: "API key",
  signInWhenAsked: "Sign in",
  signInApp: "Your own app",
  headerName: "Header",
  key: "Key",
  keyHint: "sent as Authorization: Bearer",
  keyKeepHint: "Leave empty to keep the stored key.",
  scopes: "Scopes",
  scopesHint: "optional, space-separated",
  clientId: "Client ID",
  clientSecret: "Client secret",
  clientSecretHint: "optional",
  clientSecretKeepHint: "Leave empty to keep the stored one.",
  redirects: "Register these redirect addresses in your app:",
  editHint: "Leave •••••• to keep a value; take a line out to drop it.",
  save: "Save",
  turnOff: "Turn off",
  turnOn: "Turn on",
  remove: "Remove",
  removeAsk: (name: string) => `Remove ${name} for every coding agent?`,
  keep: "Keep",
  addTitle: (mate: string) => `Add a tool for ${mate}`,
  addLine: "An MCP server, by address or command",
  addPress: (mate: string) => `Add for ${mate}`,
  addNote: (mate: string) => `Goes to ${mate}'s agents, not the chat`,
  where: "Where it connects",
  wherePlaceholder: "https://mcp.example.com/mcp or npx -y some-mcp-server",
  name: "Name",
  namePlaceholder: "e.g. github",
  env: "Environment",
  envHint: "KEY=value, one a line",
  headers: "Headers",
  headersHint: "Name: value, one a line",
  cancel: "Cancel",
} as const;

/** One of the Mate's proposals still waiting on the person, with the card that answers it. */
interface McpProposalRow {
  readonly id: string;
  readonly name: string;
  /** Where it stands: proposed, being added, or failed to add. */
  readonly line: string;
  readonly reason: string | null;
  /** Mounts with the open row, so its reads stay scoped to that disclosure. */
  readonly card: ReactNode;
}

/** A conversation's side-panel page, or a Mate's Tools page in Settings' column. */
type ToolsPresentation = { readonly kind: "panel" } | { readonly kind: "page" };

/** The open conversation: whose agent each row's state is, its proposals, its run. */
interface ConversationTools {
  readonly threadId: ThreadId;
  readonly driver: ProviderDriverKind | null;
  readonly proposals: ReadonlyArray<McpProposal>;
}

export function McpPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly presentation: ToolsPresentation;
  readonly conversation?: ConversationTools | undefined;
  readonly mateName?: string | undefined;
  readonly writable: boolean;
  readonly focus?: { readonly server: string } | undefined;
}) {
  const { conversation } = props;
  const { state, logins, refresh, act, signIn, awaitSignIn } = useMcpServers({
    environmentId: props.environmentId,
    threadId: conversation?.threadId,
  });
  const knownMate = useKnownMate(props.environmentId);
  const mateName = props.mateName ?? knownMate?.name;
  const environment = useEnvironment(props.environmentId);
  const connection = environment?.connection.phase;
  const offline =
    connection === "offline" || connection === "reconnecting" || connection === "error";
  const all = conversation?.proposals ?? [];
  const decided = useProposalDecisions(all.map((proposal) => proposal.id));
  // Read after the newest approval, the Mate's list answers for every one before it.
  const newestApproval = all.reduce<string | null>((newest, { id }) => {
    const decision = decided(id).decision;
    if (decision?.state !== "running") return newest;
    return newest === null || Date.parse(decision.at) > Date.parse(newest) ? decision.at : newest;
  }, null);
  const readSince = useAddReadSince(newestApproval, { state, refresh });
  const proposals =
    conversation === undefined
      ? []
      : all.flatMap((proposal): McpProposalRow[] => {
          const entry = decided(proposal.id);
          if (!entry.known) return [];
          const stands = mcpProposalStands(
            proposal.id,
            entry.decision?.state,
            state.list,
            readSince,
          );
          if (stands === "ended") return [];
          return [
            {
              id: proposal.id,
              name: proposal.params.server.name,
              line:
                stands === "adding"
                  ? "Adding…"
                  : stands === "failed"
                    ? "Couldn’t add it"
                    : MCP_WORDS.proposedBy(mateName ?? MATE_WORD),
              reason: proposal.reason ?? proposal.summary,
              card: (
                <ConversationWatchContext value={!props.writable}>
                  <McpProposalCardContainer
                    disabled={offline || state.error !== null}
                    driver={conversation.driver}
                    environmentId={props.environmentId}
                    inTools
                    proposal={proposal}
                    threadId={conversation.threadId}
                  />
                </ConversationWatchContext>
              ),
            },
          ];
        });
  return (
    <McpPanelBody
      act={act}
      awaitSignIn={awaitSignIn}
      logins={logins}
      driver={conversation?.driver ?? null}
      focus={props.focus}
      mateName={mateName}
      offline={offline}
      onRetry={refresh}
      presentation={props.presentation}
      proposals={proposals}
      signIn={signIn}
      state={state}
      writable={props.writable}
    />
  );
}

export function McpPanelBody(props: {
  readonly state: McpTabState;
  readonly presentation: ToolsPresentation;
  /** The conversation's agent; null for configuration reads and while it has none. */
  readonly driver: ProviderDriverKind | null;
  readonly writable: boolean;
  readonly offline?: boolean | undefined;
  /** The Mate's logins, which name a login where its agent has more than one. */
  readonly logins?: McpLogins | undefined;
  readonly act: (action: McpAction) => Promise<McpActionResult>;
  readonly signIn: (name: string, signer: McpSigner | null) => Promise<McpSignInResult>;
  readonly awaitSignIn: (name: string, flow: string) => Promise<McpActionResult>;
  readonly onRetry: () => void;
  readonly mateName?: string | undefined;
  readonly proposals?: ReadonlyArray<McpProposalRow> | undefined;
  readonly focus?: { readonly server: string } | undefined;
}) {
  const { state, driver, writable, focus, presentation } = props;
  const logins = props.logins ?? NO_LOGINS;
  const mate = props.mateName ?? "this Mate";
  const rows = useMemo(
    () => (state.list === null ? [] : buildMcpRows(state.list, driver, writable, logins)),
    [driver, logins, state.list, writable],
  );
  const listed = new Set(rows.map((row) => row.name.toLowerCase()));
  const proposals = (props.proposals ?? []).filter(
    (proposal) => !listed.has(proposal.name.toLowerCase()),
  );
  const groups = groupMcpRows(rows);
  const pluginRows = useMemo(() => mcpPluginRows(state.list), [state.list]);
  // A press elsewhere (a proposal's card, the palette) opens Tools on one tool: that row opens.
  const [open, setOpen] = useState(() => ({
    focus,
    names: new Set<string>(focus === undefined ? [] : [focus.server]),
  }));
  if (open.focus !== focus) {
    setOpen({
      focus,
      names: focus === undefined ? open.names : new Set([...open.names, focus.server]),
    });
  }
  const toggleOpen = (name: string, next: boolean) =>
    setOpen((current) => {
      const names = new Set(current.names);
      if (next) names.add(name);
      else names.delete(name);
      return { ...current, names };
    });
  const [adding, setAdding] = useState(false);
  /** The tool whose sign-in dialog is open, and the agent it signs in (`null`: the conversation's). */
  const [signing, setSigning] = useState<{
    readonly name: string;
    readonly signer: McpSigner | null;
  } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const unavailable = props.offline === true || state.error !== null;
  const addAct = async (action: McpAction) => {
    setFailure(null);
    const answer = await props.act(action);
    if (!answer.ok) setFailure(answer.message);
    return answer;
  };
  const waiting = groups.find((group) => group.id === "waiting")?.rows ?? [];
  const shown: ReadonlyArray<{ readonly id: McpRowGroup; readonly count: number }> = [
    { id: "waiting" as const, count: proposals.length + waiting.length },
    ...groups
      .filter((group) => group.id !== "waiting")
      .map((group) => ({ id: group.id, count: group.rows.length })),
  ].filter((group) => group.count > 0);

  // The sign-in dialog stands while its tool still waits for one.
  const signingTool = rows.find((row) => row.name === signing?.name);
  const signer = signing?.signer ?? null;
  const signInOpen =
    signingTool !== undefined &&
    (signer === null
      ? signingTool.actions.signIn !== null
      : mcpSignInWaits(signingTool.signIns, signer));
  if (signing !== null && state.list !== null && !signInOpen) setSigning(null);

  // The spinner's place beside the action is kept: its coming and going moves nothing.
  const edge = (
    <span className="flex items-center gap-2">
      <span className="flex size-4 items-center justify-center" data-mcp-busy={state.busy}>
        {state.busy ? <Spinner size="sm" tone="muted" /> : null}
      </span>
      {writable && state.list !== null ? (
        <Button
          disabled={adding || unavailable}
          onClick={() => setAdding(true)}
          size="sm"
          variant="secondary"
        >
          {MCP_WORDS.addTool}
        </Button>
      ) : null}
    </span>
  );

  const content = (
    <>
      {props.offline ? (
        <Badge className="self-start" dot tone="warning">
          {mate} is not answering
        </Badge>
      ) : null}

      {state.error === null || state.list === null ? null : (
        <Failure
          action={<InlineButton onClick={props.onRetry}>{MCP_WORDS.tryAgain}</InlineButton>}
          cause={MCP_WORDS.readFailed}
          details={state.error}
          role="alert"
          size="line"
        />
      )}

      {adding && writable && state.list !== null ? (
        <McpAddCard
          act={addAct}
          agents={state.list.agents}
          disabled={unavailable}
          existing={state.list.servers.map((entry) => entry.name)}
          mate={mate}
          onClose={() => setAdding(false)}
          onAdded={(name) => {
            setAdding(false);
            toggleOpen(name, true);
          }}
        />
      ) : null}
      {failure === null ? null : (
        <Text role="alert" variant="error">
          {failure}
        </Text>
      )}

      {shown.map((group) => (
        <section className="flex flex-col gap-2" data-mcp-group={group.id} key={group.id}>
          <Text className="flex items-center gap-2" render={<h3 />} variant="label">
            {MCP_WORDS.groups[group.id]}
            <span className="tabular-nums" data-mcp-group-count>
              {group.count}
            </span>
          </Text>
          <Card className="overflow-hidden">
            <List className="flex flex-col" render={<ul />}>
              {group.id === "waiting"
                ? proposals.map((proposal) => (
                    <ProposalRowView
                      key={`proposal:${proposal.id}`}
                      onOpenChange={(next) => toggleOpen(`proposal:${proposal.id}`, next)}
                      open={open.names.has(`proposal:${proposal.id}`)}
                      proposal={proposal}
                    />
                  ))
                : null}
              {(groups.find((found) => found.id === group.id)?.rows ?? []).map((row) => (
                <ToolRow
                  act={props.act}
                  agents={state.list?.agents ?? []}
                  focus={focus?.server === row.name ? focus : undefined}
                  key={row.name}
                  onOpenChange={(next) => toggleOpen(row.name, next)}
                  onSignIn={(signer) => setSigning({ name: row.name, signer })}
                  open={open.names.has(row.name)}
                  row={row}
                />
              ))}
            </List>
          </Card>
        </section>
      ))}

      {pluginRows.length > 0 ? (
        <section className="flex flex-col gap-2" data-mcp-group="plugins">
          <Text className="flex items-center gap-2" render={<h3 />} variant="label">
            {MCP_WORDS.plugins}
            <span className="tabular-nums" data-mcp-group-count>
              {pluginRows.length}
            </span>
          </Text>
          <Text variant="meta">{MCP_WORDS.pluginsHow}</Text>
          <Card className="overflow-hidden">
            <List className="flex flex-col" render={<ul />}>
              {pluginRows.map((row) => (
                <PluginRow key={row.key} row={row} />
              ))}
            </List>
          </Card>
        </section>
      ) : null}

      {signInOpen ? (
        <ToolSignInDialog
          act={props.act}
          awaitSignIn={props.awaitSignIn}
          close={() => setSigning(null)}
          disabled={unavailable}
          agent={signer?.agent ?? null}
          key={`${signingTool.name}:${signer?.instanceId ?? ""}`}
          name={signingTool.name}
          refresh={props.onRetry}
          signIn={(name) => props.signIn(name, signer)}
        />
      ) : null}
    </>
  );

  // What stands in the page's place: its read failing or under way, or nothing added yet, with
  // the one press that adds a tool; the list otherwise.
  const held =
    state.list === null ? (
      state.error !== null ? (
        <PanelFailure cause={MCP_WORDS.readFailed} onRetry={props.onRetry} why={state.error} />
      ) : props.offline === true ? (
        <PanelFailure cause={`${mate} is not answering`} onRetry={props.onRetry} />
      ) : (
        <PanelReading label="The tools" />
      )
    ) : rows.length === 0 && proposals.length === 0 && pluginRows.length === 0 && !adding ? (
      <PanelEmpty
        action={
          writable ? (
            <Button
              disabled={unavailable}
              onClick={() => setAdding(true)}
              size="sm"
              variant="secondary"
            >
              <PlusIcon />
              {MCP_WORDS.addTool}
            </Button>
          ) : undefined
        }
        mark={<PlugIcon />}
        title={MCP_WORDS.none}
      >
        {MCP_WORDS.noneLine(mate)}
      </PanelEmpty>
    ) : null;

  if (presentation.kind === "page") {
    return (
      <div aria-busy={state.busy} className="flex min-w-0 flex-col gap-6" data-mcp-panel>
        <PageHeader
          actions={held === null ? edge : null}
          line={`${props.mateName ?? "This Mate"}'s agents use these while they work.`}
          size="panel"
          title={MCP_WORDS.tools}
        />
        {held ?? content}
      </div>
    );
  }
  if (held !== null) return held;
  return (
    <div aria-busy={state.busy} className="contents" data-mcp-panel>
      <RightPanelPageEdge>{edge}</RightPanelPageEdge>
      <PanelPageBody>{content}</PanelPageBody>
    </div>
  );
}

// ── A row ────────────────────────────────────────────────────────────

/** A plugin's server: its name, the plugin and any failure, and its state; nothing to press. */
function PluginRow({ row }: { readonly row: McpPluginRow }) {
  return (
    <li
      className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5"
      data-mcp-plugin-row
      data-mcp-state={row.state}
    >
      <Tile letters={mcpTileInitials(row.name)} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="min-w-0 truncate font-medium text-body">{row.name}</span>
        <span className="line-clamp-2 break-words leading-none">
          <Text variant="meta">{row.meta}</Text>
        </span>
      </span>
      <Badge dot tone={STATUS_BADGE_TONE[row.tone]}>
        <Text variant="meta" data-mcp-state-words>
          {row.words}
        </Text>
      </Badge>
    </li>
  );
}

/** The neutral tile: colour belongs to state, never to what a tool is. */
function Tile({ letters }: { readonly letters: string }) {
  return <LogoTile>{letters}</LogoTile>;
}

/** Each installed agent as its own icon with a dot for its state; the words in its tooltip. */
function AgentMarks({ marks }: { readonly marks: McpServerRow["marks"] }) {
  return (
    <span className="relative flex shrink-0 items-center gap-1.5" data-mcp-agents>
      {marks.map((mark) => {
        const Icon = PROVIDER_ICON_BY_PROVIDER[mark.driver] ?? null;
        return (
          <Tooltip key={mark.driver}>
            <TooltipTrigger
              render={
                <span
                  aria-label={mark.label}
                  className="inline-flex items-center gap-1"
                  data-mcp-agent={mark.driver}
                  data-mcp-agent-tone={mark.tone}
                  role="img"
                />
              }
            >
              {Icon === null ? (
                <span className="text-caption">{agentDisplayName(mark.driver)}</span>
              ) : (
                <Icon aria-hidden className="size-3.5" />
              )}
              <Badge aria-label={mark.label} dot tone={STATUS_BADGE_TONE[mark.tone]} />
            </TooltipTrigger>
            <TooltipPopup>{mark.label}</TooltipPopup>
          </Tooltip>
        );
      })}
    </span>
  );
}

/**
 * The row's four columns. The whole row opens it (the trigger lies under its content); only the
 * right column's action and the agent marks' tooltips stand above it.
 */
function RowHead(props: {
  readonly label: string;
  readonly open: boolean;
  readonly tile: ReactNode;
  readonly title: ReactNode;
  readonly meta: ReactNode;
  readonly right: ReactNode;
}) {
  return (
    <div
      className={cn(
        "group/tool relative grid grid-cols-[32px_minmax(0,1fr)_auto_14px] items-center gap-x-3 px-3 py-2.5 transition-colors duration-150 hover:bg-item-hover",
        props.open && "bg-item-hover",
      )}
    >
      <CollapsibleTrigger
        aria-label={props.label}
        className="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      />
      {props.tile}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex h-5 min-w-0 items-center gap-2">{props.title}</span>
        <Text className="flex h-4.5 min-w-0 items-center gap-2 overflow-hidden" variant="meta">
          {props.meta}
        </Text>
      </span>
      <span className="relative flex min-w-22 items-center justify-end" data-mcp-right>
        {props.right}
      </span>
      <ChevronRightIcon
        aria-hidden="true"
        className={cn(
          "size-3.5 text-muted-foreground transition-transform duration-150",
          props.open && "rotate-90",
        )}
      />
    </div>
  );
}

function ProposalRowView(props: {
  readonly proposal: McpProposalRow;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { proposal } = props;
  return (
    <li data-mcp-proposal={proposal.id}>
      <Collapsible onOpenChange={props.onOpenChange} open={props.open}>
        <RowHead
          label={`${proposal.name}: ${proposal.line}`}
          meta={<span className="truncate">{proposal.reason}</span>}
          open={props.open}
          right={
            props.open ? null : (
              <Button onClick={() => props.onOpenChange(true)} size="sm" variant="primary">
                {MCP_WORDS.review}
              </Button>
            )
          }
          tile={<Tile letters={mcpTileInitials(proposal.name)} />}
          title={
            <>
              <span className="min-w-0 truncate font-medium text-body">{proposal.name}</span>
              <Badge>{proposal.line}</Badge>
            </>
          }
        />
        <CollapsiblePanel>
          {/* Content ends where the head's right column does: padding, chevron and gap (12 + 14 + 12). */}
          <div className="pt-1 pr-9.5 pb-4 pl-13">{proposal.card}</div>
        </CollapsiblePanel>
      </Collapsible>
    </li>
  );
}

type Pending = "reconnect" | "toggle" | "remove" | "signOut" | "save";

function ToolRow(props: {
  readonly row: McpServerRow;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly act: (action: McpAction) => Promise<McpActionResult>;
  /** Opens the sign-in dialog for this tool (`ToolSignInDialog`): `null`, the conversation's agent's. */
  readonly onSignIn: (signer: McpSigner | null) => void;
  readonly agents: ReadonlyArray<ProviderDriverKind>;
  /** The tool a press elsewhere opened Tools on: brought into view. */
  readonly focus?: { readonly server: string } | undefined;
}) {
  const { act, row, focus } = props;
  const element = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focus !== undefined) element.current?.scrollIntoView({ block: "nearest" });
  }, [focus]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [armed, setArmed] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const remote = row.config.kind === "url";
  const signInStart = useMemo(() => mcpSignInStart(row), [row]);
  const [signInFields, setSignInFields] = useState<McpSignInFields>(signInStart);

  const run = async (which: Pending, action: McpAction) => {
    setPending(which);
    setFailure(null);
    const result = await act(action);
    setPending(null);
    setArmed(false);
    if (!result.ok) setFailure(result.message);
  };

  const openEdit = (choice?: McpSignInChoice) => {
    props.onOpenChange(true);
    setEditError(null);
    setSignInFields(choice === undefined ? signInStart : { ...signInStart, choice });
    setEditing(mcpSecretsFormText(row.secrets.kind, row.secrets.names));
  };

  const saveEdit = async (text: string) => {
    const read = readMcpSecretsForm(row.secrets.kind, text);
    if (!read.ok) {
      setEditError(read.error);
      return;
    }
    const signIn = remote
      ? readMcpSignInEdit(signInStart, signInFields)
      : { ok: true as const, auth: undefined };
    if (!signIn.ok) {
      setEditError(signIn.error);
      return;
    }
    setPending("save");
    setEditError(null);
    const edited: McpEditSecrets = remote ? mcpEditSecrets(read, signInStart, signInFields) : read;
    const { values, keep, renamed } = edited;
    const result = await act({
      kind: "update",
      name: row.name,
      values,
      keep,
      ...(renamed !== undefined ? { renamed } : {}),
      ...(signIn.auth !== undefined ? { auth: signIn.auth } : {}),
    });
    setPending(null);
    if (result.ok) setEditing(null);
    else setEditError(result.message);
  };

  const { right } = row;
  const rightColumn =
    right.kind === "state" ? (
      <Badge dot tone={STATUS_BADGE_TONE[right.tone]}>
        <Text variant="meta" data-mcp-state-words>
          {right.words}
        </Text>
      </Badge>
    ) : (
      <Button
        disabled={pending !== null}
        onClick={() => {
          if (right.action === "signIn") props.onSignIn(row.actions.signInFor);
          else if (right.action === "addKey") openEdit("header");
          else void run("reconnect", { kind: "reconnect", name: row.name });
        }}
        size="sm"
        variant="primary"
      >
        {right.action === "tryAgain" && pending === "reconnect" ? <Spinner size="xs" /> : null}
        {right.label}
      </Button>
    );

  // The meta line: the agents as marks, then the one thing the right column can't say.
  const metaWords =
    row.cannot.length > 0
      ? row.cannot.length === 1
        ? row.cannot[0]
        : row.cannot.join(" ")
      : right.kind === "action" && right.action !== "tryAgain" && right.action !== "addKey"
        ? null
        : (row.note?.text ?? null);

  return (
    <li
      data-mcp-group={row.group}
      data-mcp-server={row.name}
      data-mcp-state={row.state}
      ref={element}
    >
      <Collapsible onOpenChange={props.onOpenChange} open={props.open}>
        <RowHead
          label={`${row.name}: ${right.kind === "state" ? right.words : right.label}`}
          meta={
            <>
              {row.marks.length > 0 ? <AgentMarks marks={row.marks} /> : null}
              {metaWords === null ? null : (
                <span
                  className={cn(
                    "min-w-0 truncate",
                    row.note?.kind === "error" &&
                      row.cannot.length === 0 &&
                      "text-status-failed-text",
                  )}
                  data-mcp-note={row.note?.kind}
                >
                  {metaWords}
                </span>
              )}
            </>
          }
          open={props.open}
          right={rightColumn}
          tile={<Tile letters={row.initials} />}
          title={
            <>
              <span
                className={cn(
                  "min-w-0 shrink truncate font-medium text-body",
                  row.state === "disabled" && "text-muted-foreground",
                )}
              >
                {row.name}
              </span>
              <Text className="min-w-0 shrink-[2]" truncate variant="note">
                {row.runs}
              </Text>
            </>
          }
        />
        <CollapsiblePanel>
          {/* Content ends where the head's right column does: padding, chevron and gap (12 + 14 + 12). */}
          <div className="flex flex-col gap-3 pt-2 pr-9.5 pb-3 pl-13" data-mcp-details={row.name}>
            <ToolFacts
              onSignIn={props.onSignIn}
              onSignOut={(signer) =>
                void run("signOut", {
                  kind: "signOut",
                  name: row.name,
                  ...(signer === null ? {} : { signer }),
                })
              }
              pending={pending}
              row={row}
            />

            {editing === null ? null : (
              <form
                className="flex flex-col gap-3"
                data-mcp-editing
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveEdit(editing);
                }}
              >
                {remote ? (
                  <SignInFields
                    editing
                    fields={signInFields}
                    onChange={setSignInFields}
                    redirects={mcpAppRedirects(props.agents)}
                  />
                ) : null}
                <FieldLine
                  error={undefined}
                  hint={row.secrets.kind === "env" ? MCP_WORDS.envHint : MCP_WORDS.headersHint}
                  label={row.secrets.kind === "env" ? MCP_WORDS.env : MCP_WORDS.headers}
                >
                  <Textarea
                    aria-label={
                      row.secrets.kind === "env" ? MCP_WORDS.editEnv : MCP_WORDS.editHeaders
                    }
                    autoCapitalize="off"
                    autoComplete="off"
                    onChange={(event) => setEditing(event.target.value)}
                    rows={3}
                    size="sm"
                    spellCheck={false}
                    value={editing}
                  />
                </FieldLine>
                <Text variant="note">{MCP_WORDS.editHint}</Text>
                {editError === null ? null : (
                  <Text variant="error" role="alert">
                    {editError}
                  </Text>
                )}
                <div className="flex items-center gap-2">
                  <Button disabled={pending !== null} size="sm" type="submit" variant="primary">
                    {pending === "save" ? <Spinner size="xs" /> : null}
                    {MCP_WORDS.save}
                  </Button>
                  <Button
                    disabled={pending !== null}
                    onClick={() => setEditing(null)}
                    size="sm"
                    variant="ghost"
                  >
                    {MCP_WORDS.cancel}
                  </Button>
                </div>
              </form>
            )}

            <ToolFoot
              armed={armed}
              editing={editing !== null}
              onArm={setArmed}
              onEdit={() => openEdit()}
              pending={pending}
              row={row}
              run={run}
            />
            {failure === null ? null : (
              <Text render={<p />} variant="error" role="alert">
                {failure}
              </Text>
            )}
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </li>
  );
}

/** One label column down every open row, so values line up across the tab. */
const TOOLS_SHOWN = 6;

/** A tool's name, its description on hover where the server gave one. */
function ToolNames({ tools }: { readonly tools: ReadonlyArray<McpServerRow["tools"][number]> }) {
  const [all, setAll] = useState(false);
  const names = tools;
  const shown = all ? tools : tools.slice(0, TOOLS_SHOWN);
  return (
    <span className="flex flex-wrap items-center gap-1" data-mcp-tools>
      {shown.map((tool) => {
        const chip = (
          <span className="rounded-control border border-border px-1.5 font-mono text-caption leading-5">
            {tool.name}
          </span>
        );
        return tool.description === null ? (
          <span key={tool.name}>{chip}</span>
        ) : (
          <Tooltip key={tool.name}>
            <TooltipTrigger render={<span />}>{chip}</TooltipTrigger>
            <TooltipPopup variant="rich">{tool.description}</TooltipPopup>
          </Tooltip>
        );
      })}
      {names.length > shown.length ? (
        <InlineButton onClick={() => setAll(true)} tone="muted">
          {MCP_WORDS.more(names.length - shown.length)}
        </InlineButton>
      ) : null}
    </span>
  );
}

function ToolFacts(props: {
  readonly row: McpServerRow;
  readonly pending: Pending | null;
  readonly onSignIn: (signer: McpSigner) => void;
  readonly onSignOut: (signer: McpSigner | null) => void;
}) {
  const { row } = props;
  const reads = row.tools.filter((tool) => tool.mark === "reads");
  const changes = row.tools.filter((tool) => tool.mark === "changes");
  const unmarked = row.tools.filter((tool) => tool.mark === null);
  const error = row.note?.kind === "error" ? row.note.text : null;
  return (
    <Facts data-mcp-facts>
      {reads.length > 0 ? (
        <Fact label={MCP_WORDS.reads}>
          <ToolNames tools={reads} />
        </Fact>
      ) : null}
      {changes.length > 0 ? (
        <Fact label={MCP_WORDS.changes}>
          <ToolNames tools={changes} />
        </Fact>
      ) : null}
      {unmarked.length > 0 || row.tools.length === 0 ? (
        <Fact label={MCP_WORDS.tools}>
          {unmarked.length > 0 ? (
            <ToolNames tools={unmarked} />
          ) : (
            <span className="text-muted-foreground">{MCP_WORDS.noTools}</span>
          )}
        </Fact>
      ) : null}
      {error === null ? null : (
        <Fact label={MCP_WORDS.error}>
          <span className="whitespace-pre-wrap break-words font-mono text-status-failed-text">
            {error}
          </span>
        </Fact>
      )}
      <Fact label={row.config.kind === "command" ? MCP_WORDS.runs : MCP_WORDS.connectsTo}>
        <Text className="break-all" variant="code">
          {row.config.kind === "command" ? row.config.line : row.config.url}
        </Text>
      </Fact>
      {row.signInLabel === null && !row.actions.signOut ? null : (
        <Fact label={MCP_WORDS.signsIn}>
          <span data-mcp-sign-in-label>{row.signInLabel ?? MCP_WORDS.whenAsked}</span>
          {row.actions.signOut ? (
            <>
              {" · "}
              <InlineButton disabled={props.pending !== null} onClick={() => props.onSignOut(null)}>
                {MCP_WORDS.signOut}
              </InlineButton>
            </>
          ) : null}
        </Fact>
      )}
      {row.signIns.length === 0 ? null : (
        <Fact label={MCP_WORDS.signedIn}>
          <span className="flex flex-col" data-mcp-sign-ins>
            {row.signIns.map((item) => (
              <span data-mcp-sign-in-login={item.signer.instanceId} key={item.signer.instanceId}>
                {item.signer.agent} · {item.words}
                {item.press === null ? null : (
                  <>
                    {" · "}
                    <InlineButton
                      disabled={props.pending !== null}
                      onClick={() =>
                        item.press === "signIn"
                          ? props.onSignIn(item.signer)
                          : props.onSignOut(item.signer)
                      }
                    >
                      {item.press === "signIn" ? MCP_WORDS.signIn : MCP_WORDS.signOut}
                    </InlineButton>
                  </>
                )}
              </span>
            ))}
          </span>
        </Fact>
      )}
      {row.secrets.names.length === 0 ? null : (
        <Fact label={row.secrets.kind === "env" ? MCP_WORDS.env : MCP_WORDS.headers}>
          <span className="flex flex-col" data-mcp-secrets>
            {row.secrets.names.map((name) => (
              <Text className="flex min-w-0 gap-2" variant="code" key={name}>
                <span className="min-w-0 truncate">{name}</span>
                <span className="shrink-0 text-muted-foreground">{MCP_SECRET_MASK}</span>
              </Text>
            ))}
          </span>
        </Fact>
      )}
      {row.agentsLine === null ? null : (
        <Fact label={MCP_WORDS.agents}>
          <span data-mcp-agents-line>{row.agentsLine}</span>
        </Fact>
      )}
      {row.origin === "repo" ? <Fact label={MCP_WORDS.keptIn}>{MCP_WORDS.fromRepo}</Fact> : null}
    </Facts>
  );
}

/**
 * The open row's quiet foot: one outlined action (the fix, Reconnect or Turn on), quiet
 * presses after it, and Remove alone at the right edge. Removing asks once, in place.
 */
function ToolFoot(props: {
  readonly row: McpServerRow;
  readonly pending: Pending | null;
  readonly armed: boolean;
  readonly editing: boolean;
  readonly onArm: (armed: boolean) => void;
  readonly onEdit: () => void;
  readonly run: (which: Pending, action: McpAction) => Promise<void>;
}) {
  const { row, pending } = props;
  const busy = pending !== null;
  const spin = (which: Pending) => (pending === which ? <Spinner size="xs" /> : null);
  if (props.armed) {
    return (
      <div className="flex min-h-7 flex-wrap items-center gap-2" data-mcp-actions>
        <span className="text-caption">{MCP_WORDS.removeAsk(row.name)}</span>
        <Button
          disabled={busy}
          onClick={() => void props.run("remove", { kind: "remove", name: row.name })}
          size="sm"
          variant="destructive"
        >
          {spin("remove")}
          {MCP_WORDS.remove}
        </Button>
        <Button disabled={busy} onClick={() => props.onArm(false)} size="sm" variant="ghost">
          {MCP_WORDS.keep}
        </Button>
      </div>
    );
  }
  const off = row.actions.toggle === "on";
  const editable = row.secrets.editable && !props.editing;
  const editLabel = row.secrets.kind === "env" ? MCP_WORDS.editEnv : MCP_WORDS.editHeaders;
  const outlined = off ? "turnOn" : row.actions.reconnect ? "reconnect" : editable ? "edit" : null;
  return (
    <div className="flex min-h-7 flex-wrap items-center gap-2" data-mcp-actions>
      {outlined === "turnOn" ? (
        <Button
          disabled={busy}
          onClick={() =>
            void props.run("toggle", { kind: "setEnabled", name: row.name, enabled: true })
          }
          size="sm"
          variant="secondary"
        >
          {spin("toggle")}
          {MCP_WORDS.turnOn}
        </Button>
      ) : outlined === "reconnect" ? (
        <Button
          disabled={busy}
          onClick={() => void props.run("reconnect", { kind: "reconnect", name: row.name })}
          size="sm"
          variant="secondary"
        >
          {spin("reconnect")}
          {MCP_WORDS.reconnect}
        </Button>
      ) : outlined === "edit" ? (
        <Button disabled={busy} onClick={props.onEdit} size="sm" variant="secondary">
          {editLabel}
        </Button>
      ) : null}
      {editable && outlined !== "edit" ? (
        <Button disabled={busy} onClick={props.onEdit} size="sm" variant="ghost">
          {MCP_WORDS.edit}
        </Button>
      ) : null}
      {row.actions.toggle === "off" ? (
        <Button
          disabled={busy}
          onClick={() =>
            void props.run("toggle", { kind: "setEnabled", name: row.name, enabled: false })
          }
          size="sm"
          variant="ghost"
        >
          {spin("toggle")}
          {MCP_WORDS.turnOff}
        </Button>
      ) : null}
      {row.actions.remove ? (
        <span className="ms-auto">
          <Button
            disabled={busy}
            onClick={() => props.onArm(true)}
            size="sm"
            variant="destructive-ghost"
          >
            {MCP_WORDS.remove}
          </Button>
        </span>
      ) : null}
    </div>
  );
}

// ── Fields ───────────────────────────────────────────────────────────

function FieldLine(props: {
  readonly label: string;
  readonly hint?: string;
  readonly error: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-baseline gap-2 text-caption">
        <span className="font-medium">{props.label}</span>
        {props.hint === undefined ? null : (
          <span className="text-muted-foreground">{props.hint}</span>
        )}
      </span>
      {props.children}
      {props.error === undefined ? null : (
        <Text variant="error" role="alert">
          {props.error}
        </Text>
      )}
    </label>
  );
}

const SIGN_IN_CHOICES: ReadonlyArray<{ readonly value: McpSignInChoice; readonly label: string }> =
  [
    { value: "none", label: MCP_WORDS.signInNone },
    { value: "header", label: MCP_WORDS.signInKey },
    { value: "oauth", label: MCP_WORDS.signInWhenAsked },
    { value: "oauth-app", label: MCP_WORDS.signInApp },
  ];

/** How a URL server signs in: one choice, and only the fields that choice needs. */
function SignInFields(props: {
  readonly fields: McpSignInFields;
  readonly onChange: (fields: McpSignInFields) => void;
  readonly redirects: ReadonlyArray<{ readonly agent: string; readonly url: string }>;
  /** The edit form: an empty key or client secret keeps the stored one. */
  readonly editing?: boolean;
  readonly error?: string | undefined;
}) {
  const { fields } = props;
  const set = (patch: Partial<McpSignInFields>) => props.onChange({ ...fields, ...patch });
  const text = (
    label: string,
    key: "headerName" | "key" | "scopes" | "clientId" | "clientSecret",
    hint?: string,
    secret = false,
  ) => (
    <FieldLine error={undefined} label={label} {...(hint === undefined ? {} : { hint })}>
      <Input
        autoCapitalize="off"
        autoComplete="off"
        nativeInput
        onChange={(event) => set({ [key]: event.target.value })}
        size="sm"
        spellCheck={false}
        type={secret ? "password" : "text"}
        value={fields[key]}
      />
    </FieldLine>
  );
  const bearer = fields.headerName.trim().toLowerCase() === "authorization";
  return (
    <div className="flex flex-col gap-3" data-mcp-sign-in={fields.choice}>
      <div className="flex flex-col gap-1">
        <span className="font-medium text-caption">{MCP_WORDS.signInHow}</span>
        <ToggleGroup
          aria-label={MCP_WORDS.signInHow}
          className="self-start"
          onValueChange={(next) => {
            const choice = SIGN_IN_CHOICES.find((option) => option.value === next[0])?.value;
            if (choice !== undefined) set({ choice });
          }}
          value={[fields.choice]}
          variant="segmented"
        >
          {SIGN_IN_CHOICES.map((option) => (
            <Toggle key={option.value} value={option.value}>
              {option.label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      {fields.choice === "header" ? (
        <>
          {text(MCP_WORDS.headerName, "headerName")}
          {text(
            MCP_WORDS.key,
            "key",
            props.editing ? MCP_WORDS.keyKeepHint : bearer ? MCP_WORDS.keyHint : undefined,
            true,
          )}
        </>
      ) : null}
      {fields.choice === "oauth" ? text(MCP_WORDS.scopes, "scopes", MCP_WORDS.scopesHint) : null}
      {fields.choice === "oauth-app" ? (
        <>
          {text(MCP_WORDS.clientId, "clientId")}
          {text(
            MCP_WORDS.clientSecret,
            "clientSecret",
            props.editing ? MCP_WORDS.clientSecretKeepHint : MCP_WORDS.clientSecretHint,
            true,
          )}
          {text(MCP_WORDS.scopes, "scopes", MCP_WORDS.scopesHint)}
          {props.redirects.length === 0 ? null : (
            <div className="flex flex-col gap-0.5 text-caption" data-mcp-redirects>
              <span className="text-muted-foreground">{MCP_WORDS.redirects}</span>
              {props.redirects.map((redirect) => (
                <span className="flex min-w-0 gap-2" key={redirect.agent}>
                  <span className="shrink-0">{redirect.agent}</span>
                  <Text className="min-w-0 break-all" variant="code">
                    {redirect.url}
                  </Text>
                </span>
              ))}
            </div>
          )}
        </>
      ) : null}
      {props.error === undefined ? null : (
        <Text variant="error" role="alert">
          {props.error}
        </Text>
      )}
    </div>
  );
}

// ── Adding ───────────────────────────────────────────────────────────

const BLANK_FORM: McpAddForm = {
  name: "",
  kind: "command",
  commandLine: "",
  url: "",
  extra: "",
  signIn: BLANK_SIGN_IN,
};

/**
 * "Add a tool": the card the Mate proposes with, filled in by the person — where it connects,
 * its name, how it signs in and only the fields that needs. The agents that can't use it as set
 * up are named before it is added, from the same table the Mate's list reads.
 */
function McpAddCard(props: {
  readonly disabled: boolean;
  readonly existing: ReadonlyArray<string>;
  readonly agents: ReadonlyArray<ProviderDriverKind>;
  readonly mate: string;
  readonly act: (action: McpAction) => Promise<McpActionResult>;
  readonly onAdded: (name: string) => void;
  readonly onClose: () => void;
}) {
  const [where, setWhere] = useState("");
  const [form, setForm] = useState<McpAddForm>(BLANK_FORM);
  const [errors, setErrors] = useState<McpAddFormErrors>({});
  const [pending, setPending] = useState(false);
  const reach = mcpWhere(where);
  const full: McpAddForm = { ...form, ...reach.form };
  const command = full.kind === "command";
  const read = readMcpAddForm(full, props.existing);
  // Who can't use it is known from where it connects and how it signs in, before it has a name.
  const needs = readMcpAddForm({ ...full, name: full.name.trim() || "tool" }, []);
  const cannot = needs.ok
    ? props.agents.flatMap((driver) => mcpAgentCannot(driver, needs.input) ?? [])
    : [];
  const edit = (patch: Partial<McpAddForm>, clears: keyof McpAddFormErrors) => {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      if (current[clears] === undefined) return current;
      const { [clears]: _cleared, ...rest } = current;
      return rest;
    });
  };
  const submit = async () => {
    if (pending || props.disabled) return;
    if (!read.ok) {
      setErrors(read.errors);
      return;
    }
    setErrors({});
    setPending(true);
    const input: McpServerAddInput = read.input;
    const result = await props.act({ kind: "add", input });
    setPending(false);
    if (result.ok) props.onAdded(input.name);
  };
  const filled = form.name.trim() !== "" && where.trim() !== "";
  return (
    <form
      data-mcp-add
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <AskCard
        askId="mcp-add"
        footer={
          <AskFooter
            also={
              <Button
                className="@max-md:basis-full"
                disabled={pending}
                onClick={props.onClose}
                size="md"
                variant="ghost"
              >
                {MCP_WORDS.cancel}
              </Button>
            }
            main={{
              label: MCP_WORDS.addPress(props.mate),
              onPress: () => void submit(),
              disabled: !filled || props.disabled,
            }}
            state={
              pending ? { kind: "working", words: "Adding…", pressed: "main" } : { kind: "waiting" }
            }
          />
        }
        note={MCP_WORDS.addNote(props.mate)}
        kind="mcp-add"
        state={pending ? "working" : "waiting"}
        title={MCP_WORDS.addTitle(props.mate)}
        waits={false}
        where={{ scope: "mate", detail: null }}
      >
        <Text render={<p />} variant="note">
          {MCP_WORDS.addLine}
        </Text>
        <FieldLine error={errors.target} label={MCP_WORDS.where}>
          <Input
            autoCapitalize="off"
            autoComplete="off"
            autoFocus
            nativeInput
            onChange={(event) => {
              setWhere(event.target.value);
              setErrors(({ target: _target, ...rest }) => rest);
            }}
            placeholder={MCP_WORDS.wherePlaceholder}
            size="sm"
            spellCheck={false}
            value={where}
          />
        </FieldLine>
        {reach.words === null ? null : (
          <Text variant="note" data-mcp-reach>
            {reach.words}
          </Text>
        )}
        <FieldLine error={errors.name} label={MCP_WORDS.name}>
          <Input
            autoCapitalize="off"
            autoComplete="off"
            nativeInput
            onChange={(event) => edit({ name: event.target.value }, "name")}
            placeholder={MCP_WORDS.namePlaceholder}
            size="sm"
            spellCheck={false}
            value={form.name}
          />
        </FieldLine>
        {command ? (
          <FieldLine error={errors.extra} hint={MCP_WORDS.envHint} label={MCP_WORDS.env}>
            <Textarea
              autoCapitalize="off"
              autoComplete="off"
              onChange={(event) => edit({ extra: event.target.value }, "extra")}
              rows={2}
              size="sm"
              spellCheck={false}
              value={form.extra}
            />
          </FieldLine>
        ) : (
          <SignInFields
            error={errors.auth}
            fields={form.signIn}
            onChange={(signIn) => edit({ signIn }, "auth")}
            redirects={mcpAppRedirects(props.agents)}
          />
        )}
        {cannot.length === 0 ? null : (
          <Text render={<p />} variant="note" data-mcp-add-cannot>
            {cannot.join(" ")}
          </Text>
        )}
      </AskCard>
    </form>
  );
}
