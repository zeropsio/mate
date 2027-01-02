/**
 * Tools: what this Mate's coding agents can use right now and, where something doesn't work, why
 * and what to do. Rows group by what needs the person: Needs you (the Mate's proposals, a
 * sign-in, a key, a failure to try again), Ready, Not checked yet, Off, then what Claude Code's
 * plugins bring. Every tool is the side panel's row (`PanelRows`): its letters on a tile, its name,
 * one line (each installed agent as a mark, then what matters most), its state or the one thing to
 * do, and the unfold mark. An open row's facts stand under it on the name's edge, one label column,
 * with maintenance quiet at its foot: one outlined action, a quiet Turn off or on, and Remove alone
 * at the right edge. "Add a tool" at the first group's end opens the add card at the page's top; a
 * sign-in runs in its own dialog (`ToolSignInDialog`).
 *
 * Every Mate's conversation opens it as a side-panel page; a Mate's Settings show it as a page.
 * A person who only reads the Mate sees each tool's state, never an action on it.
 *
 * `McpPanelBody` draws the Tools surface. `McpPanel` supplies the Mate's reads and commands.
 */
import { ToolsHelp } from "../zerops/AgentHelp";
import { InlineFold } from "~/components/ui/opens";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import type {
  EnvironmentId,
  McpServerAddInput,
  ProviderDriverKind,
  ThreadId,
} from "@t3tools/contracts";
import { PlugIcon, PlusIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useEnvironment } from "~/state/environments";
import { useProposalDecisions } from "~/zerops/proposalRecord";
import { useKnownMate } from "~/zerops/useZeropsMates";

import { ConversationWatchContext } from "../chat/conversationWatch";
import { PROVIDER_ICON_BY_PROVIDER } from "../chat/providerIconUtils";
import { PageRow, PageRows } from "../settingsNext/pageRows";
import {
  PanelEmpty,
  PanelFailure,
  PanelGroup,
  PanelPageBody,
  PanelReading,
  PanelRowEnd,
  PanelRows,
} from "../sidePanel/PanelPageParts";
import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Failure } from "../ui/failure";
import { Fact, Facts } from "../ui/facts";
import { Input } from "../ui/input";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { Section } from "../ui/section";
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
  type McpAppRedirect,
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
  title: "Tools",
  readFailed: "Couldn't read the tools.",
  tryAgain: "Try again",
  none: "No tools added",
  noneLine: (mate: string) =>
    `${mate} already has everything Mate comes with. Add Linear, Sentry or your own.`,
  addTool: "Add a tool",
  pageNoneTitle: "No tools yet",
  pageNone: "Linear, Sentry or your own",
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
  keptIn: "Kept in",
  fromRepo: "this repo's .mcp.json; edit it there",
  agents: "Agents",
  reconnect: "Reconnect",
  signIn: "Sign in",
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
  const decided = useProposalDecisions(
    all.map((proposal) => proposal.id),
    knownMate?.projectId,
  );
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

  // The page's press stands at its first group's end; the spinner's place beside it is kept, so its
  // coming and going moves nothing.
  const press = (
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
          <PlusIcon />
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
          action={
            <Button onClick={props.onRetry} size="sm" variant="secondary">
              {MCP_WORDS.tryAgain}
            </Button>
          }
          cause={MCP_WORDS.readFailed}
          details={state.error}
          role="alert"
        />
      )}

      {adding && writable && state.list !== null ? (
        <McpAddCard
          act={addAct}
          agents={state.list.agents}
          disabled={unavailable}
          existing={state.list.servers.map((entry) => entry.name)}
          failure={failure}
          mate={mate}
          onClose={() => {
            setFailure(null);
            setAdding(false);
          }}
          onAdded={(name) => {
            setAdding(false);
            toggleOpen(name, true);
          }}
        />
      ) : null}

      {shown.map((group, index) => (
        <PanelGroup
          action={index === 0 ? press : undefined}
          count={group.count}
          data-mcp-group={group.id}
          key={group.id}
          title={MCP_WORDS.groups[group.id]}
        >
          <PanelRows>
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
          </PanelRows>
        </PanelGroup>
      ))}

      {pluginRows.length > 0 ? (
        <PanelGroup
          action={shown.length === 0 ? press : undefined}
          count={pluginRows.length}
          data-mcp-group="plugins"
          title={MCP_WORDS.plugins}
        >
          <Text render={<p />} variant="note">
            {MCP_WORDS.pluginsHow}
          </Text>
          <PanelRows>
            {pluginRows.map((row) => (
              <PluginRow
                key={row.key}
                onOpenChange={(next) => toggleOpen(`plugin:${row.key}`, next)}
                open={open.names.has(`plugin:${row.key}`)}
                row={row}
              />
            ))}
          </PanelRows>
        </PanelGroup>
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
    // On a Mate's Agents page: one section, nothing added yet one row with its press.
    const empty = held !== null && state.list !== null;
    return (
      <Section help={<ToolsHelp />} title={MCP_WORDS.title}>
        {empty ? (
          <PageRows>
            <PageRow
              end={
                writable ? (
                  <Button
                    disabled={unavailable}
                    onClick={() => setAdding(true)}
                    size="sm"
                    variant="secondary"
                  >
                    {MCP_WORDS.addTool}
                  </Button>
                ) : undefined
              }
              lead={
                <LogoTile>
                  <PlugIcon />
                </LogoTile>
              }
              line={MCP_WORDS.pageNone}
              title={<span className="text-muted-foreground">{MCP_WORDS.pageNoneTitle}</span>}
            />
          </PageRows>
        ) : (
          (held ?? (
            <div aria-busy={state.busy} className="flex flex-col gap-7" data-mcp-panel>
              {content}
            </div>
          ))
        )}
      </Section>
    );
  }
  return (
    held ?? (
      <div aria-busy={state.busy} className="contents" data-mcp-panel>
        <PanelPageBody>{content}</PanelPageBody>
      </div>
    )
  );
}

// ── A row ──────────────────────────────────────────────────────────

/** Each installed agent as its own icon with a dot for its state; the words in its tooltip. */
function AgentMarks({ marks }: { readonly marks: McpServerRow["marks"] }) {
  return (
    <span
      className="pointer-events-auto relative flex shrink-0 items-center gap-1.5"
      data-mcp-agents
    >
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
 * A tool's row, which unfolds what it holds under it, on its name's edge. The whole row is the
 * press: its trigger lies under the row's words, and only the row's own press (Sign in, Review)
 * and the agents' marks stand above it.
 */
function UnfoldingRow(props: {
  readonly label: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly letters: string;
  readonly title: ReactNode;
  readonly line: ReactNode;
  readonly meta?: ReactNode;
  /** The one thing the row asks of the person, beside its unfold mark. */
  readonly press?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Collapsible onOpenChange={props.onOpenChange} open={props.open}>
      <div className="relative">
        <CollapsibleTrigger
          aria-label={props.label}
          className="absolute inset-0 rounded-card outline-none transition-colors duration-150 hover:bg-item-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-panel-open:bg-item-hover motion-reduce:transition-none"
        />
        <div className="pointer-events-none">
          <Row
            control={
              <>
                {props.press === undefined || props.press === null ? null : (
                  <span className="pointer-events-auto flex items-center">{props.press}</span>
                )}
                <PanelRowEnd does="unfolds" open={props.open} />
              </>
            }
            lead={<LogoTile>{props.letters}</LogoTile>}
            line={props.line}
            meta={props.meta}
            size="md"
            title={props.title}
          />
        </div>
      </div>
      <CollapsiblePanel>
        {/* On the name's edge: the row's 10 px, its 32 px mark and the 12 px after it. */}
        <div className="flex flex-col gap-3 ps-13.5 pe-2.5 pt-1 pb-3">{props.children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** A plugin's server: its plugin and its state; Mate can change nothing, so only a failure unfolds. */
function PluginRow(props: {
  readonly row: McpPluginRow;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { row } = props;
  const letters = mcpTileInitials(row.name);
  const state = (
    <Badge dot tone={STATUS_BADGE_TONE[row.tone]}>
      <span data-mcp-state-words>{row.words}</span>
    </Badge>
  );
  return (
    <div data-mcp-plugin-row data-mcp-state={row.state}>
      {row.error === null ? (
        <Row
          control={<PanelRowEnd does="none" />}
          controlStays
          lead={<LogoTile>{letters}</LogoTile>}
          line={row.from}
          meta={state}
          size="md"
          title={row.name}
        />
      ) : (
        <UnfoldingRow
          label={`${row.name}: ${row.words}`}
          letters={letters}
          line={`${row.from}: ${row.error}`}
          meta={state}
          onOpenChange={props.onOpenChange}
          open={props.open}
          title={row.name}
        >
          <Facts>
            <Fact label={MCP_WORDS.error}>
              <span className="whitespace-pre-wrap break-words font-mono text-status-failed-text">
                {row.error}
              </span>
            </Fact>
          </Facts>
        </UnfoldingRow>
      )}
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
    <div data-mcp-proposal={proposal.id}>
      <UnfoldingRow
        label={`${proposal.name}: ${proposal.line}`}
        letters={mcpTileInitials(proposal.name)}
        line={proposal.reason}
        meta={proposal.line}
        onOpenChange={props.onOpenChange}
        open={props.open}
        press={
          props.open ? null : (
            <Button onClick={() => props.onOpenChange(true)} size="sm" variant="primary">
              {MCP_WORDS.review}
            </Button>
          )
        }
        title={proposal.name}
      >
        {proposal.card}
      </UnfoldingRow>
    </div>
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
  const element = useRef<HTMLDivElement>(null);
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
  const press =
    right.kind === "state" ? null : (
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

  // The line: the agents as marks, then the one thing the state can't say, else what it runs.
  const words =
    row.cannot.length > 0
      ? row.cannot.join(" ")
      : right.kind === "action" && right.action !== "tryAgain" && right.action !== "addKey"
        ? null
        : (row.note?.text ?? null);

  return (
    <div
      data-mcp-group={row.group}
      data-mcp-server={row.name}
      data-mcp-state={row.state}
      ref={element}
    >
      <UnfoldingRow
        label={`${row.name}: ${right.kind === "state" ? right.words : right.label}`}
        letters={row.initials}
        line={
          <span className="flex min-w-0 items-center gap-2">
            {row.marks.length > 0 ? <AgentMarks marks={row.marks} /> : null}
            {words === null ? (
              <span className="min-w-0 truncate">{row.runs}</span>
            ) : (
              <span
                className={cn(
                  "min-w-0 truncate",
                  row.note?.kind === "error" &&
                    row.cannot.length === 0 &&
                    "text-status-failed-text",
                )}
                data-mcp-note={row.note?.kind}
              >
                {words}
              </span>
            )}
          </span>
        }
        meta={
          right.kind === "state" ? (
            <Badge dot tone={STATUS_BADGE_TONE[right.tone]}>
              <span data-mcp-state-words>{right.words}</span>
            </Badge>
          ) : null
        }
        onOpenChange={props.onOpenChange}
        open={props.open}
        press={press}
        title={row.name}
      >
        <div className="flex flex-col gap-3" data-mcp-details={row.name}>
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
                  redirects={mcpAppRedirects(props.agents, { row, fields: signInFields })}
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
              {editError === null ? null : <Failure cause={editError} role="alert" size="line" />}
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
          {failure === null ? null : <Failure cause={failure} role="alert" size="line" />}
        </div>
      </UnfoldingRow>
    </div>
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
        <InlineFold onClick={() => setAll(true)}>
          {MCP_WORDS.more(names.length - shown.length)}
        </InlineFold>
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
  readonly redirects: ReadonlyArray<McpAppRedirect>;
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
 * "Add a tool": one card, headed like a tool's row, its fields under it: where it connects, its
 * name, how it signs in and only the fields that needs. The agents that can't use it as set up are
 * named before it is added, from the same table the Mate's list reads.
 */
function McpAddCard(props: {
  readonly disabled: boolean;
  readonly existing: ReadonlyArray<string>;
  readonly agents: ReadonlyArray<ProviderDriverKind>;
  readonly mate: string;
  /** Why the Mate refused the last add. */
  readonly failure: string | null;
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
  const read = readMcpAddForm(full, props.existing, props.agents);
  const blocked = read.support?.blocked ?? null;
  const cannot = read.support?.refused.map((item) => item.message).join(" ") || blocked;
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
  const title = MCP_WORDS.addTitle(props.mate);
  return (
    <form
      aria-label={title}
      data-mcp-add
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <PanelRows>
        <Row
          lead={
            <LogoTile>
              <PlugIcon />
            </LogoTile>
          }
          line={MCP_WORDS.addLine}
          size="md"
          title={title}
        />
        {/* On the row's mark edge, the card's whole width: fields and presses on one inset. */}
        <div className="flex flex-col gap-3 px-2.5 pt-3 pb-2.5">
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
              redirects={mcpAppRedirects(read.support?.eligible ?? props.agents)}
            />
          )}
          {cannot === null ? null : (
            <Text render={<p />} variant="note" data-mcp-add-cannot>
              {cannot}
            </Text>
          )}
          <Text variant="note">{MCP_WORDS.addNote(props.mate)}</Text>
          {props.failure === null ? null : (
            <Failure cause={props.failure} role="alert" size="line" />
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Button
              disabled={!filled || pending || props.disabled || blocked !== null}
              size="sm"
              type="submit"
              variant="primary"
            >
              {pending ? <Spinner size="xs" /> : null}
              {MCP_WORDS.addPress(props.mate)}
            </Button>
            <Button disabled={pending} onClick={props.onClose} size="sm" variant="ghost">
              {MCP_WORDS.cancel}
            </Button>
          </div>
        </div>
      </PanelRows>
    </form>
  );
}
