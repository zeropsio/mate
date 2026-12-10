import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import {
  mcpAgentCannot,
  type EnvironmentId,
  type McpServerAddInput,
  type ProviderDriverKind,
  type ThreadId,
} from "@t3tools/contracts";
import { ChevronDownIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { useEnvironment } from "~/state/environments";
import { useProposalDecisions } from "~/zerops/proposalRecord";
import { useKnownMate } from "~/zerops/useZeropsMates";

import { AskCard, AskFooter } from "../ask/AskCard";
import { ConversationWatchContext } from "../chat/conversationWatch";
import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Failure } from "../ui/failure";
import { Fact, Facts } from "../ui/facts";
import { Input } from "../ui/input";
import { Loading } from "../ui/loading";
import { PageHeader } from "../ui/page-header";
import { Row } from "../ui/row";
import { ScrollArea } from "../ui/scroll-area";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "../ui/sheet";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { Text } from "../ui/text";
import { Textarea } from "../ui/textarea";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { McpProposalCardContainer } from "../zerops/proposal/McpProposalCardContainer";
import type { McpProposal } from "../zerops/proposal/mcpProposal.logic";
import {
  agentDisplayName,
  BLANK_SIGN_IN,
  buildMcpRows,
  mcpAppRedirects,
  mcpRunKey,
  mcpEditSecrets,
  mcpSecretsFormText,
  mcpSignInStart,
  mcpWhere,
  readMcpAddForm,
  readMcpSecretsForm,
  readMcpSignInEdit,
  type McpAddForm,
  type McpAddFormErrors,
  type McpEditSecrets,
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

const MCP_WORDS = {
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
  editEnv: "Edit environment",
  editHeaders: "Edit sign-in and headers",
  editHint: "Leave •••••• to keep a value. Take a line out to drop it.",
  save: "Save",
  addTitle: (mate: string) => "Add a tool for " + mate,
  addLine: "An MCP server, by address or command",
  addPress: (mate: string) => "Add for " + mate,
  addNote: (mate: string) => "Goes to " + mate + "’s agents",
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

interface McpProposalRow {
  readonly id: string;
  readonly name: string;
  readonly line: string;
  readonly card: ReactNode;
}

/**
 * Over a conversation (a sheet, rule E), in its right panel, or as a Mate's Tools page in
 * Settings' column (rule A).
 */
type ToolsPresentation =
  | { readonly kind: "sheet"; readonly close: () => void }
  | { readonly kind: "panel" }
  | { readonly kind: "page" };

interface ConversationTools {
  readonly threadId: ThreadId;
  readonly driver: ProviderDriverKind | null;
  readonly proposals: ReadonlyArray<McpProposal>;
  readonly run: Parameters<typeof mcpRunKey>[0];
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
  const { state, refresh, act, signIn, awaitSignIn } = useMcpServers({
    environmentId: props.environmentId,
    threadId: conversation?.threadId,
    ...(conversation === undefined ? {} : { runKey: mcpRunKey(conversation.run) }),
  });
  const knownMate = useKnownMate(props.environmentId);
  const mateName = props.mateName ?? knownMate?.name;
  const environment = useEnvironment(props.environmentId);
  const connection = environment?.connection.phase;
  // An older Mate can't tell when a sign-in on its page finished: the list's next read shows it.
  const tells = environment?.serverConfig?.environment?.capabilities.mcpSignInAwait === true;
  const offline =
    connection === "offline" || connection === "reconnecting" || connection === "error";
  const all = conversation?.proposals ?? [];
  const decided = useProposalDecisions(all.map((proposal) => proposal.id));
  const proposals =
    conversation === undefined
      ? []
      : all.flatMap((proposal): McpProposalRow[] => {
          const entry = decided(proposal.id);
          const stage = entry.decision?.state;
          if (!entry.known || stage === "done" || stage === "declined") return [];
          return [
            {
              id: proposal.id,
              name: proposal.params.server.name,
              line:
                stage === "running"
                  ? "Adding…"
                  : stage === "failed"
                    ? "Couldn’t add it"
                    : (mateName ?? MATE_WORD) + " proposes it",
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
      awaitSignIn={tells ? awaitSignIn : null}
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

/** The same tool rows and forms appear in the Mate’s sheet and the Chief’s panel. */
export function McpPanelBody(props: {
  readonly state: McpTabState;
  readonly presentation: ToolsPresentation;
  /** Null for configuration reads and while the conversation has no agent. */
  readonly driver: ProviderDriverKind | null;
  readonly writable: boolean;
  readonly offline?: boolean | undefined;
  readonly act: (action: McpAction) => Promise<McpActionResult>;
  readonly signIn: (name: string) => Promise<McpSignInResult>;
  readonly awaitSignIn: ((name: string, flow: string) => Promise<McpActionResult>) | null;
  readonly onRetry: () => void;
  readonly mateName?: string | undefined;
  readonly proposals?: ReadonlyArray<McpProposalRow> | undefined;
  readonly focus?: { readonly server: string } | undefined;
}) {
  const { state, driver, writable, focus, presentation } = props;
  const mate = props.mateName ?? "this Mate";
  const title = props.mateName === undefined ? "Tools" : mate + "’s tools";
  const line =
    driver === null ? undefined : "As " + agentDisplayName(driver) + " in this conversation";
  const phone = useMediaQuery("max-sm");
  const rows = useMemo(
    () => (state.list === null ? [] : buildMcpRows(state.list, driver, writable)),
    [driver, state.list, writable],
  );
  const [disclosed, setDisclosed] = useState({
    focus,
    names: new Set(focus === undefined ? [] : [focus.server]),
  });
  if (disclosed.focus !== focus) {
    setDisclosed({
      focus,
      names: focus === undefined ? disclosed.names : new Set([...disclosed.names, focus.server]),
    });
  }
  const disclose = (name: string, open: boolean) => {
    setDisclosed((previous) => {
      const names = new Set(previous.names);
      if (open) names.add(name);
      else names.delete(name);
      return { ...previous, names };
    });
  };
  const [adding, setAdding] = useState(false);
  const [signing, setSigning] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const unavailable = props.offline === true || state.error !== null;
  const act = async (action: McpAction) => {
    setFailure(null);
    const answer = await props.act(action);
    if (!answer.ok) setFailure(answer.message);
    return answer;
  };
  const action = writable ? (
    <Button
      disabled={adding || unavailable || state.list === null}
      onClick={() => setAdding(true)}
      size="sm"
      variant="secondary"
    >
      Add a tool…
    </Button>
  ) : null;
  const tryAgain = <InlineButton onClick={props.onRetry}>Try again</InlineButton>;
  const listed = new Set(rows.map((row) => row.name.toLowerCase()));
  const proposals = (props.proposals ?? []).filter((item) => !listed.has(item.name.toLowerCase()));
  const footer =
    state.list === null ? null : props.offline ? (
      <Badge dot tone="warning">
        {mate} is not answering
      </Badge>
    ) : state.error !== null ? (
      <Failure
        action={tryAgain}
        cause="Couldn’t read the tools."
        details={state.error}
        role="alert"
        size="line"
      />
    ) : failure !== null ? (
      <Text role="alert" variant="error">
        {failure}
      </Text>
    ) : null;
  const { list } = state;
  const body =
    list === null ? (
      state.error === null && !props.offline ? (
        <Card size="rows" variant="flat">
          <Loading label="Tools" shape="rows" count={3} />
        </Card>
      ) : (
        <Failure
          action={props.offline ? undefined : tryAgain}
          cause={props.offline ? mate + " is not answering" : "Couldn’t read the tools."}
          details={state.error ?? undefined}
          role="alert"
          size="line"
        />
      )
    ) : (
      <div className="flex flex-col gap-3">
        {adding && writable ? (
          <McpAddCard
            act={act}
            agents={list.agents}
            disabled={unavailable}
            existing={list.servers.map((entry) => entry.name)}
            mate={mate}
            onClose={() => setAdding(false)}
            onAdded={(name) => {
              setAdding(false);
              disclose(name, true);
            }}
          />
        ) : null}
        {rows.length > 0 || proposals.length > 0 ? (
          <Card className="gap-1" render={<ul />} size="rows" variant="flat">
            {rows.map((row) => (
              <ToolRow
                act={act}
                agents={list.agents}
                disabled={unavailable}
                focus={focus?.server === row.name ? focus : undefined}
                key={row.name}
                onOpenChange={(open) => disclose(row.name, open)}
                onSignIn={() => setSigning(row.name)}
                open={disclosed.names.has(row.name)}
                row={row}
              />
            ))}
            {proposals.map((proposal) => {
              const id = "proposal:" + proposal.id;
              const open = disclosed.names.has(id);
              return (
                <li data-mcp-proposal={proposal.id} key={id}>
                  <Collapsible onOpenChange={(next) => disclose(id, next)} open={open}>
                    <ToolRowHead
                      name={proposal.name}
                      line={open ? null : proposal.line}
                      open={open}
                    />
                    <CollapsiblePanel>
                      <div className="mx-3 pb-3">{proposal.card}</div>
                    </CollapsiblePanel>
                  </Collapsible>
                </li>
              );
            })}
          </Card>
        ) : null}
        {!rows.some((row) => row.origin === "mate") ? (
          <Card variant="slot">
            <Row
              title="None added"
              line={"A tool gives " + mate + "’s agents a service to work with"}
              size="sm"
              lineWraps
            />
          </Card>
        ) : null}
      </div>
    );
  const signingTool = rows.find((row) => row.name === signing);
  const signInOpen = signingTool !== undefined && signingTool.signIn !== "out" && writable;
  if (signing !== null && list !== null && !signInOpen) setSigning(null);
  const signInDialog = !signInOpen ? null : (
    <ToolSignInDialog
      act={props.act}
      awaitSignIn={props.awaitSignIn}
      close={() => setSigning(null)}
      disabled={unavailable}
      key={signingTool.name}
      name={signingTool.name}
      refresh={props.onRetry}
      signIn={props.signIn}
    />
  );

  if (presentation.kind === "panel") {
    return (
      <div
        aria-busy={state.busy}
        className="relative flex h-full min-h-0 min-w-0 flex-col"
        data-mcp-panel
      >
        <PageHeader actions={action} line={line} size="panel" title={title} />
        <ScrollArea className="min-h-0 flex-1">
          <div className={cn("px-4 pt-1 pb-5", footer !== null && "pb-16")}>{body}</div>
        </ScrollArea>
        {footer === null ? null : (
          <SheetFooter className="absolute inset-x-0 bottom-0 sm:justify-start">
            {footer}
          </SheetFooter>
        )}
        {signInDialog}
      </div>
    );
  }
  if (presentation.kind === "page") {
    return (
      <div aria-busy={state.busy} className="grid min-w-0 gap-3" data-mcp-panel>
        <PageHeader actions={action} line={line} size="panel" title={title} />
        {body}
        {footer === null ? null : <div className="flex min-w-0 items-center gap-2">{footer}</div>}
        {signInDialog}
      </div>
    );
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) presentation.close();
      }}
    >
      <SheetPopup
        aria-busy={state.busy}
        data-mcp-panel
        grab={phone}
        side={phone ? "bottom" : "right"}
      >
        <SheetHeader>
          <div className="flex min-h-7 min-w-0 items-center justify-between gap-2 pe-8">
            <SheetTitle className="min-w-0">
              <span className="block truncate">{title}</span>
            </SheetTitle>
            {action}
          </div>
          {line === undefined ? null : <SheetDescription>{line}</SheetDescription>}
        </SheetHeader>
        <SheetPanel>{body}</SheetPanel>
        {footer === null ? null : (
          <SheetFooter className="shrink-0 sm:justify-start">{footer}</SheetFooter>
        )}
        {signInDialog}
      </SheetPopup>
    </Sheet>
  );
}

function ToolNotice({ notice }: { readonly notice: NonNullable<McpServerRow["notice"]> }) {
  switch (notice.kind) {
    case "off":
      return (
        <Badge dot hollow>
          Off
        </Badge>
      );
    case "auth":
      return (
        <Badge dot tone="warning">
          Needs a sign-in
        </Badge>
      );
    case "failed":
      return (
        <Badge className="max-w-full" dot tone="danger">
          <span className="truncate">Failed: {notice.reason}</span>
        </Badge>
      );
    case "connecting":
      return (
        <Badge dot tone="info">
          Connecting…
        </Badge>
      );
  }
}

function ToolRowHead(props: {
  readonly name: string;
  readonly open: boolean;
  readonly kind?: string | undefined;
  readonly line?: ReactNode;
}) {
  return (
    <CollapsibleTrigger
      render={
        <Row
          badges={props.kind && <Text variant="meta">{props.kind}</Text>}
          className="min-h-14 items-center"
          meta={
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "size-4 transition-transform motion-reduce:transition-none",
                props.open && "rotate-180",
              )}
            />
          }
          pressable
          render={<button type="button" />}
          size="sm"
          title={props.name}
          line={props.line}
        />
      }
    />
  );
}

type ToolWork =
  | "idle"
  | "confirm-off"
  | "confirm-remove"
  | "turning-on"
  | "turning-off"
  | "removing"
  | "reconnecting"
  | "signing-out";

function ToolRow(props: {
  readonly row: McpServerRow;
  readonly agents: ReadonlyArray<ProviderDriverKind>;
  readonly open: boolean;
  readonly disabled: boolean;
  readonly focus?: { readonly server: string } | undefined;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSignIn: () => void;
  readonly act: (action: McpAction) => Promise<McpActionResult>;
}) {
  const { row, act, disabled, focus } = props;
  const element = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focus !== undefined) element.current?.scrollIntoView({ block: "nearest" });
  }, [focus]);
  const [work, setWork] = useState<ToolWork>("idle");
  const [editing, setEditing] = useState<"settings" | "key" | null>(null);
  const busy = work !== "idle" && work !== "confirm-off" && work !== "confirm-remove";
  const held = disabled || busy || editing !== null;
  const run = async (next: ToolWork, action: McpAction) => {
    setWork(next);
    await act(action);
    setWork("idle");
  };
  const toggle = (enabled: boolean) =>
    void run(enabled ? "turning-on" : "turning-off", {
      kind: "setEnabled",
      name: row.name,
      enabled,
    });
  const turning = work === "turning-on" || work === "turning-off";
  const kind =
    row.origin === "builtin"
      ? "Built in"
      : row.origin === "repo"
        ? "From the repository"
        : undefined;
  return (
    <li data-mcp-server={row.name} data-mcp-status={row.notice?.kind ?? "calm"} ref={element}>
      <Collapsible
        open={props.open}
        onOpenChange={(open) => {
          if (!open && (work === "confirm-off" || work === "confirm-remove")) setWork("idle");
          props.onOpenChange(open);
        }}
      >
        <ToolRowHead
          kind={kind}
          name={row.origin === "builtin" && row.name === "zerops" ? "Zerops" : row.name}
          open={props.open}
          line={props.open || row.notice === null ? null : <ToolNotice notice={row.notice} />}
        />
        <CollapsiblePanel>
          <div className="flex flex-col gap-1 px-2 pb-3 sm:px-3" data-mcp-details={row.name}>
            {row.notice !== null && row.notice.kind !== "off" && row.notice.kind !== "auth" ? (
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-1">
                <Text className="min-w-0 break-words" variant="note">
                  {row.notice.kind === "failed" ? row.notice.reason : "Connecting…"}
                </Text>
                {row.reconnect ? (
                  <Button
                    disabled={held}
                    onClick={() => void run("reconnecting", { kind: "reconnect", name: row.name })}
                    size="sm"
                    variant="ghost"
                  >
                    {work === "reconnecting" ? <Spinner size="xs" /> : null}
                    Try again
                  </Button>
                ) : null}
              </div>
            ) : null}
            {row.signIn !== null || row.addKey ? (
              <Row
                controlStays
                size="sm"
                title="Sign-in"
                control={
                  <Button
                    disabled={held}
                    onClick={() => {
                      if (row.addKey) setEditing("key");
                      else if (row.signIn === "in") props.onSignIn();
                      else void run("signing-out", { kind: "signOut", name: row.name });
                    }}
                    size="sm"
                    variant="ghost"
                  >
                    {work === "signing-out" ? <Spinner size="xs" /> : null}
                    {row.addKey ? "Add key" : row.signIn === "in" ? "Sign in" : "Sign out"}
                  </Button>
                }
              />
            ) : row.notice?.kind === "auth" ? (
              <Text className="px-3 py-1" render={<p />} variant="note">
                Needs a sign-in
              </Text>
            ) : null}
            {row.origin === "mate" ? (
              <Row
                className="min-h-14 items-center"
                controlStays
                size="sm"
                title="Use it"
                line={
                  turning ? (work === "turning-on" ? "Turning on…" : "Turning off…") : undefined
                }
                control={
                  <Switch
                    aria-label={"Use " + row.name}
                    checked={turning ? work === "turning-on" : row.enabled}
                    disabled={held || !row.configurable || work === "confirm-remove"}
                    onCheckedChange={(enabled) => {
                      if (enabled) toggle(true);
                      else setWork("confirm-off");
                    }}
                  />
                }
              />
            ) : null}
            <Row
              controlStays
              size="sm"
              title="Connects to"
              lineWraps
              line={
                <Text className="break-all" variant="code">
                  {row.config.kind === "url" ? row.config.url : row.config.line}
                </Text>
              }
              control={
                row.configurable ? (
                  <Button
                    disabled={held}
                    onClick={() => setEditing("settings")}
                    size="sm"
                    variant="ghost"
                  >
                    Edit…
                  </Button>
                ) : undefined
              }
            />
            {row.agentsLine === null ? null : (
              <Text className="px-3" render={<p />} variant="note">
                {row.agentsLine}
              </Text>
            )}
            {row.cannot.map((reason) => (
              <Text className="px-3" key={reason} render={<p />} variant="note">
                {reason}
              </Text>
            ))}
            {kind === undefined ? null : (
              <Text className="px-3" render={<p />} variant="note">
                {row.origin === "builtin" ? "Comes with every Mate" : "Kept in the repository"}
              </Text>
            )}
            {row.tools.length > 0 ? <ToolFacts tools={row.tools} /> : null}
            {editing === null || !row.configurable ? null : (
              <ToolEditor
                act={act}
                agents={props.agents}
                close={() => setEditing(null)}
                disabled={disabled}
                forKey={editing === "key"}
                row={row}
              />
            )}
            {row.configurable && (work === "confirm-off" || work === "confirm-remove") ? (
              <div className="flex flex-wrap items-center gap-2 px-3 pt-1">
                <Text variant="note">
                  {work === "confirm-off"
                    ? "Stop using " + row.name + " in this Mate?"
                    : "Remove " + row.name + " from this Mate?"}
                </Text>
                <Button
                  disabled={disabled || editing !== null}
                  onClick={() => {
                    if (work === "confirm-off") toggle(false);
                    else void run("removing", { kind: "remove", name: row.name });
                  }}
                  size="sm"
                  variant={work === "confirm-off" ? "secondary" : "destructive"}
                >
                  {work === "confirm-off" ? "Confirm" : "Remove"}
                </Button>
                <Button onClick={() => setWork("idle")} size="sm" variant="ghost">
                  Cancel
                </Button>
              </div>
            ) : row.configurable && editing === null ? (
              <div className="px-3 pt-1">
                <Button
                  disabled={held}
                  onClick={() => setWork("confirm-remove")}
                  size="sm"
                  variant="destructive-ghost"
                >
                  {work === "removing" ? <Spinner size="xs" /> : null}
                  Remove…
                </Button>
              </div>
            ) : null}
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </li>
  );
}

function ToolFacts({ tools }: { readonly tools: McpServerRow["tools"] }) {
  const [all, setAll] = useState(false);
  const shown = all ? tools : tools.slice(0, 6);
  const groups = [
    { mark: "reads", label: "Reads" },
    { mark: "changes", label: "Changes" },
    { mark: null, label: "Tools" },
  ] as const;
  return (
    <div className="px-3">
      <Facts>
        {groups.map(({ mark, label }) => {
          const names = shown.filter((tool) => tool.mark === mark);
          return names.length === 0 ? null : (
            <Fact key={label} label={label}>
              <span className="flex flex-wrap items-center gap-1">
                {names.map((tool) =>
                  tool.description === null ? (
                    <Badge key={tool.name}>{tool.name}</Badge>
                  ) : (
                    <Tooltip key={tool.name}>
                      <TooltipTrigger render={<span />}>
                        <Badge>{tool.name}</Badge>
                      </TooltipTrigger>
                      <TooltipPopup variant="rich">{tool.description}</TooltipPopup>
                    </Tooltip>
                  ),
                )}
              </span>
            </Fact>
          );
        })}
      </Facts>
      {tools.length > shown.length ? (
        <InlineButton onClick={() => setAll(true)} tone="muted">
          {tools.length - shown.length} more
        </InlineButton>
      ) : null}
    </div>
  );
}

function ToolEditor(props: {
  readonly row: McpServerRow;
  readonly agents: ReadonlyArray<ProviderDriverKind>;
  readonly close: () => void;
  readonly forKey: boolean;
  readonly disabled: boolean;
  readonly act: (action: McpAction) => Promise<McpActionResult>;
}) {
  const { row } = props;
  const remote = row.config.kind === "url";
  const start = mcpSignInStart(row);
  const [fields, setFields] = useState<McpSignInFields>(() =>
    props.forKey ? { ...start, choice: "header" } : start,
  );
  const [text, setText] = useState(() => mcpSecretsFormText(row.secrets.kind, row.secrets.names));
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const read = readMcpSecretsForm(row.secrets.kind, text);
    if (!read.ok) {
      setError(read.error);
      return;
    }
    const signIn = remote
      ? readMcpSignInEdit(start, fields)
      : { ok: true as const, auth: undefined };
    if (!signIn.ok) {
      setError(signIn.error);
      return;
    }
    setSaving(true);
    setError(undefined);
    const secrets: McpEditSecrets = remote ? mcpEditSecrets(read, start, fields) : read;
    const answer = await props.act({
      kind: "update",
      name: row.name,
      values: secrets.values,
      keep: secrets.keep,
      ...(secrets.renamed === undefined ? {} : { renamed: secrets.renamed }),
      ...(signIn.auth === undefined ? {} : { auth: signIn.auth }),
    });
    setSaving(false);
    if (answer.ok) props.close();
  };
  return (
    <form
      className="flex flex-col gap-3 px-3 py-2"
      data-mcp-editing
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.disabled && !saving) void save();
      }}
    >
      {remote ? (
        <SignInFields
          editing
          fields={fields}
          onChange={setFields}
          redirects={mcpAppRedirects(props.agents)}
        />
      ) : null}
      <FieldLine
        error={undefined}
        hint={row.secrets.kind === "env" ? MCP_WORDS.envHint : MCP_WORDS.headersHint}
        label={row.secrets.kind === "env" ? MCP_WORDS.env : MCP_WORDS.headers}
      >
        <Textarea
          aria-label={row.secrets.kind === "env" ? MCP_WORDS.editEnv : MCP_WORDS.editHeaders}
          autoCapitalize="off"
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
          rows={3}
          size="sm"
          spellCheck={false}
          value={text}
        />
      </FieldLine>
      <Text variant="note">{MCP_WORDS.editHint}</Text>
      {error === undefined ? null : (
        <Text variant="error" role="alert">
          {error}
        </Text>
      )}
      <div className="flex items-center gap-2">
        <Button disabled={props.disabled || saving} size="sm" type="submit">
          {saving ? <Spinner size="xs" /> : null}
          {MCP_WORDS.save}
        </Button>
        <Button disabled={saving} onClick={props.close} size="sm" variant="ghost">
          {MCP_WORDS.cancel}
        </Button>
      </div>
    </form>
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
