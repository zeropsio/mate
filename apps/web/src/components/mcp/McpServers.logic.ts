/** Configuration and conversation state for the Tools sheet and the Chief's Tools page. */
import {
  mcpSignInPageRefusal,
  MCP_APP_REDIRECTS,
  PROVIDER_DISPLAY_NAMES,
  type McpServerAddInput,
  type McpServerAuth,
  type McpServerEntry,
  type McpServerTransport,
  type McpServersList,
  type ProviderDriverKind,
} from "@t3tools/contracts";

export interface McpToolRow {
  readonly name: string;
  readonly description: string | null;
  readonly mark: "reads" | "changes" | null;
}

export interface McpServerRow {
  readonly name: string;
  readonly origin: "builtin" | "repo" | "mate";
  readonly enabled: boolean;
  readonly notice:
    | { readonly kind: "off" | "auth" | "connecting" }
    | { readonly kind: "failed"; readonly reason: string }
    | null;
  readonly agentsLine: string | null;
  readonly cannot: ReadonlyArray<string>;
  readonly tools: ReadonlyArray<McpToolRow>;
  readonly secrets: {
    readonly kind: "env" | "headers";
    readonly names: ReadonlyArray<string>;
  };
  readonly config:
    | { readonly kind: "command"; readonly line: string }
    | { readonly kind: "url"; readonly url: string };
  readonly auth: McpServerEntry["auth"];
  readonly configurable: boolean;
  readonly addKey: boolean;
  readonly signIn: "in" | "out" | null;
  readonly reconnect: boolean;
}

export function agentDisplayName(driver: ProviderDriverKind): string {
  return PROVIDER_DISPLAY_NAMES[driver] ?? driver;
}

type SplitCommandLine =
  | { readonly ok: true; readonly words: string[] }
  | { readonly ok: false; readonly error: string };

/**
 * Splits a command line the way a POSIX shell would for plain words: blanks
 * separate, single quotes are literal, double quotes take `\"`, `\\`, `\$` and
 * `` \` `` escapes, and a backslash outside quotes escapes the next character.
 * Nothing expands: `$HOME` stays `$HOME`.
 */
export function splitCommandLine(line: string): SplitCommandLine {
  const words: string[] = [];
  let word = "";
  let inWord = false;
  let quote: "'" | '"' | null = null;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]!;
    if (quote === "'") {
      if (char === "'") quote = null;
      else word += char;
      continue;
    }
    if (quote === '"') {
      if (char === '"') {
        quote = null;
      } else if (char === "\\" && index + 1 < line.length && '"\\$`'.includes(line[index + 1]!)) {
        word += line[index + 1];
        index += 1;
      } else {
        word += char;
      }
      continue;
    }
    if (char === "\\") {
      if (index + 1 >= line.length) return { ok: false, error: "The line ends in a backslash." };
      word += line[index + 1];
      inWord = true;
      index += 1;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      inWord = true;
      continue;
    }
    if (/\s/.test(char)) {
      if (inWord) words.push(word);
      word = "";
      inWord = false;
      continue;
    }
    word += char;
    inWord = true;
  }
  if (quote !== null) return { ok: false, error: "A quote isn't closed." };
  if (inWord) words.push(word);
  return { ok: true, words };
}

const PLAIN_WORD = /^[A-Za-z0-9@%+=:,./_-]+$/;

function quoteWord(word: string): string {
  if (PLAIN_WORD.test(word)) return word;
  return `'${word.replaceAll("'", `'\\''`)}'`;
}

/** A command and its arguments as one line `splitCommandLine` reads back the same. */
export function formatCommandLine(command: string, args: ReadonlyArray<string>): string {
  return [command, ...args].map(quoteWord).join(" ");
}

// ── Env and header lines ──────────────────────────────────────────────

type ParsedLines =
  | { readonly ok: true; readonly value: Record<string, string> }
  | { readonly ok: false; readonly error: string };

function parseLines(
  text: string,
  options: {
    readonly separator: string;
    readonly shape: string;
    readonly valid: RegExp;
    readonly what: string;
    readonly sameKey: (key: string) => string;
  },
): ParsedLines {
  const value: Record<string, string> = {};
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const at = line.indexOf(options.separator);
    const lineNo = `Line ${String(index + 1)}`;
    const key = at > 0 ? line.slice(0, at).trim() : "";
    if (key === "") return { ok: false, error: `${lineNo}: write ${options.shape}.` };
    if (!options.valid.test(key)) {
      return { ok: false, error: `${lineNo}: ${key} isn't ${options.what}.` };
    }
    const same = options.sameKey(key);
    if (seen.has(same)) return { ok: false, error: `${lineNo}: ${key} is set twice.` };
    seen.add(same);
    value[key] = line.slice(at + options.separator.length).trim();
  }
  return { ok: true, value };
}

/** `KEY=value` a line; blank lines and `#` notes are skipped. */
export function parseEnvLines(text: string): ParsedLines {
  return parseLines(text, {
    separator: "=",
    shape: "KEY=value",
    valid: /^[A-Za-z_][A-Za-z0-9_]*$/,
    what: "a variable name",
    sameKey: (key) => key,
  });
}

/** `Name: value` a line; header names are the same whatever their case. */
export function parseHeaderLines(text: string): ParsedLines {
  return parseLines(text, {
    separator: ":",
    shape: "Name: value",
    valid: /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/,
    what: "a header name",
    sameKey: (key) => key.toLowerCase(),
  });
}

// ── Rows ──────────────────────────────────────────────────────────────

function toolMark(tool: { readonly readOnly?: boolean; readonly destructive?: boolean }) {
  if (tool.destructive === true || tool.readOnly === false) return "changes" as const;
  if (tool.readOnly === true) return "reads" as const;
  return null;
}

function originOf(entry: McpServerEntry): McpServerRow["origin"] {
  return entry.managed ? "builtin" : entry.scope === "project" ? "repo" : "mate";
}

function isEnabled(entry: McpServerEntry): boolean {
  return entry.agents.some((agent) => agent.state !== "disabled");
}

function rowNotice(
  enabled: boolean,
  agent: McpServerEntry["agents"][number] | undefined,
): McpServerRow["notice"] {
  if (!enabled) return { kind: "off" };
  switch (agent?.state) {
    case "needs-auth":
      return { kind: "auth" };
    case "failed":
      return { kind: "failed", reason: agent.error?.trim() || "It didn't start." };
    case "connecting":
      return { kind: "connecting" };
    default:
      return null;
  }
}

/** Whether the failure is a refusal of the server's key or token. */
const REFUSED_CREDENTIAL = /\b40[13]\b|unauthori[sz]ed|forbidden|invalid[_ ]token|expired/i;
const SIGNING_AGENTS: ReadonlySet<string> = new Set(["claudeAgent", "codex", "opencode"]);

function buildRow(
  entry: McpServerEntry,
  installed: ReadonlyArray<ProviderDriverKind>,
  driver: ProviderDriverKind | null,
  writable: boolean,
): McpServerRow {
  const origin = originOf(entry);
  const remote = entry.transport.type !== "stdio";
  const agent = entry.agents.find((candidate) => candidate.driver === driver);
  const enabled = isEnabled(entry);
  const notice = rowNotice(enabled, agent);
  const configurable = writable && origin === "mate";
  const names = entry.secretNames ?? [];
  const byHeader = remote && names.length > 0 && agent?.signedIn !== true;
  const needsAuth =
    notice?.kind === "auth" ||
    (notice?.kind === "failed" && REFUSED_CREDENTIAL.test(notice.reason));
  const oauth = entry.auth?.kind === "oauth" || entry.auth?.kind === "oauth-app";
  const canSign = writable && driver !== null && SIGNING_AGENTS.has(driver) && remote;
  const signIn =
    !canSign || byHeader
      ? null
      : needsAuth || (notice?.kind === "failed" && oauth)
        ? "in"
        : agent?.state === "connected" &&
            (agent.signedIn === true || (agent.signedIn === undefined && oauth))
          ? "out"
          : null;
  const agents = entry.agents.map((configured) => agentDisplayName(configured.driver));
  return {
    name: entry.name,
    origin,
    enabled,
    notice,
    agentsLine:
      agents.length > 0 &&
      installed.some(
        (installedDriver) =>
          !entry.agents.some((configured) => configured.driver === installedDriver),
      )
        ? `For ${new Intl.ListFormat("en").format(agents)}`
        : null,
    cannot: (entry.cannot ?? []).map((item) => item.reason),
    tools: (agent?.tools ?? []).map((tool) => ({
      name: tool.name,
      description: tool.description?.trim() || null,
      mark: toolMark(tool),
    })),
    config:
      entry.transport.type === "stdio"
        ? {
            kind: "command",
            line: formatCommandLine(entry.transport.command, entry.transport.args),
          }
        : { kind: "url", url: entry.transport.url },
    secrets: { kind: remote ? "headers" : "env", names },
    auth: entry.auth,
    configurable,
    addKey: configurable && needsAuth && byHeader,
    signIn,
    reconnect: writable && notice?.kind === "failed",
  };
}

/** The list describes configuration unless a conversation names the agent it is reading. */
export function buildMcpRows(
  list: McpServersList,
  driver: ProviderDriverKind | null,
  writable: boolean,
): ReadonlyArray<McpServerRow> {
  const order = { mate: 0, repo: 1, builtin: 2 } as const;
  return list.servers
    .map((entry) => buildRow(entry, list.agents, driver, writable))
    .toSorted((left, right) => order[left.origin] - order[right.origin]);
}

// ── The add form ──────────────────────────────────────────────────────

export interface McpAddForm {
  readonly name: string;
  /** A command, a URL (streamable HTTP), or an SSE URL. */
  readonly kind: "command" | "url" | "sse";
  readonly commandLine: string;
  readonly url: string;
  /** Env lines for a command, header lines for a URL. */
  readonly extra: string;
  /** How a URL server signs in. */
  readonly signIn: McpSignInFields;
}

export type McpAddFormErrors = Partial<Record<"name" | "target" | "extra" | "auth", string>>;

/**
 * The add card's one "Where it connects" field, read as the add form's: an http(s) address is a
 * URL server (SSE where its path ends in /sse, as SSE servers' addresses do), anything else a
 * command; with a line saying which, so the person sees what will be written.
 */
export function mcpWhere(text: string): {
  readonly form: Pick<McpAddForm, "kind" | "commandLine" | "url">;
  readonly words: string | null;
} {
  const value = text.trim();
  if (value === "") return { form: { kind: "url", commandLine: "", url: "" }, words: null };
  if (/^https?:\/\//i.test(value)) {
    let sse = false;
    try {
      sse = /\/sse\/?$/i.test(new URL(value).pathname);
    } catch {
      sse = false;
    }
    return sse
      ? {
          form: { kind: "sse", commandLine: "", url: value },
          words: "An SSE server: an older kind not every agent speaks.",
        }
      : { form: { kind: "url", commandLine: "", url: value }, words: "A streamable HTTP server." };
  }
  return {
    form: { kind: "command", commandLine: value, url: "" },
    words: "A command this Mate runs.",
  };
}

// ── How a URL server signs in ─────────────────────────────────────────

/** None · API key · Sign in (when the server asks) · Sign in with your own app. */
export type McpSignInChoice = "none" | "header" | "oauth" | "oauth-app";

export interface McpSignInFields {
  readonly choice: McpSignInChoice;
  readonly headerName: string;
  /** The API key; in the edit form, empty keeps the stored one. */
  readonly key: string;
  /** Space- or comma-separated. */
  readonly scopes: string;
  readonly clientId: string;
  /** Optional; in the edit form, empty keeps the stored one. */
  readonly clientSecret: string;
}

export const BLANK_SIGN_IN: McpSignInFields = {
  choice: "oauth",
  headerName: "Authorization",
  key: "",
  scopes: "",
  clientId: "",
  clientSecret: "",
};

const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

const scopeList = (text: string): string[] =>
  text.split(/[\s,]+/).filter((scope) => scope.length > 0);

/** An Authorization key without a scheme of its own is a bearer token. */
const keyValue = (name: string, key: string): string =>
  name.toLowerCase() === "authorization" && !/\s/.test(key) ? `Bearer ${key}` : key;

type ReadSignIn =
  | { readonly ok: true; readonly auth: McpServerAuth | undefined }
  | { readonly ok: false; readonly error: string };

/**
 * The sign-in fields read into the server's `auth`; `undefined` where it is
 * the agents' own default (a sign-in when asked, no scopes). `keepSecrets`:
 * the edit form, where an empty key or client secret keeps the stored one.
 */
function readSignIn(fields: McpSignInFields, keepSecrets: boolean): ReadSignIn {
  switch (fields.choice) {
    case "none":
      return { ok: true, auth: { kind: "none" } };
    case "header": {
      const name = fields.headerName.trim() || "Authorization";
      if (!HEADER_NAME.test(name)) return { ok: false, error: `${name} isn't a header name.` };
      const key = fields.key.trim();
      if (key === "") {
        // The stored key stays as its header; the server signs in no other way.
        return keepSecrets
          ? { ok: true, auth: { kind: "none" } }
          : { ok: false, error: "Paste the key." };
      }
      return { ok: true, auth: { kind: "header", name, value: keyValue(name, key) } };
    }
    case "oauth": {
      const scopes = scopeList(fields.scopes);
      return { ok: true, auth: scopes.length > 0 ? { kind: "oauth", scopes } : undefined };
    }
    case "oauth-app": {
      const clientId = fields.clientId.trim();
      if (clientId === "") return { ok: false, error: "Give your app's client ID." };
      const secret = fields.clientSecret.trim();
      const scopes = scopeList(fields.scopes);
      return {
        ok: true,
        auth: {
          kind: "oauth-app",
          clientId,
          ...(secret !== "" ? { clientSecret: secret } : {}),
          ...(scopes.length > 0 ? { scopes } : {}),
        },
      };
    }
  }
}

/** The edit form's sign-in fields, from what the server's config says. */
export function mcpSignInStart(row: Pick<McpServerRow, "auth" | "secrets">): McpSignInFields {
  const { auth } = row;
  if (auth?.kind === "oauth-app") {
    return {
      ...BLANK_SIGN_IN,
      choice: "oauth-app",
      clientId: auth.clientId,
      scopes: auth.scopes.join(" "),
    };
  }
  if (auth?.kind === "oauth")
    return { ...BLANK_SIGN_IN, choice: "oauth", scopes: auth.scopes.join(" ") };
  const keyHeader = row.secrets.names.find((name) => name.toLowerCase() === "authorization");
  if (keyHeader !== undefined) return { ...BLANK_SIGN_IN, choice: "header", headerName: keyHeader };
  if (auth?.kind === "none") return { ...BLANK_SIGN_IN, choice: "none" };
  return BLANK_SIGN_IN;
}

/** The edited sign-in: `undefined` when nothing changed, else what to write. */
export function readMcpSignInEdit(start: McpSignInFields, fields: McpSignInFields): ReadSignIn {
  const same = (Object.keys(start) as Array<keyof McpSignInFields>).every(
    (key) => start[key] === fields[key],
  );
  if (same) return { ok: true, auth: undefined };
  const read = readSignIn(fields, true);
  // Choosing a sign-in when asked with no scopes is still a change: it clears the old one.
  if (read.ok && read.auth === undefined) return { ok: true, auth: { kind: "oauth" } };
  return read;
}

export interface McpEditSecrets {
  readonly values: Record<string, string>;
  readonly keep: ReadonlyArray<string>;
  /** The stored key kept under its header's new name, new name → stored name. */
  readonly renamed?: Readonly<Record<string, string>>;
}

/**
 * The edited headers around an API key: a sign-in other than the key drops the key's header; a
 * renamed header takes the key with it, the stored one when the key is left empty.
 */
export function mcpEditSecrets(
  read: { readonly values: Record<string, string>; readonly keep: ReadonlyArray<string> },
  start: McpSignInFields,
  fields: McpSignInFields,
): McpEditSecrets {
  if (start.choice !== "header") return read;
  const stored = start.headerName.trim() || "Authorization";
  const named = fields.headerName.trim() || "Authorization";
  const sameName = stored.toLowerCase() === named.toLowerCase();
  if (fields.choice === "header" && sameName) return read;
  const old = (name: string) => name.toLowerCase() === stored.toLowerCase();
  const without = {
    values: Object.fromEntries(Object.entries(read.values).filter(([name]) => !old(name))),
    keep: read.keep.filter((name) => !old(name)),
  };
  if (fields.choice !== "header") return without;
  return fields.key.trim() === "" ? { ...without, renamed: { [named]: stored } } : without;
}

/** The redirect each installed agent's own-app sign-in needs registered in the app. */
export function mcpAppRedirects(
  agents: ReadonlyArray<ProviderDriverKind>,
): ReadonlyArray<{ readonly agent: string; readonly url: string }> {
  return agents.flatMap((driver) => {
    const redirect = MCP_APP_REDIRECTS[driver];
    return redirect === undefined ? [] : [{ agent: agentDisplayName(driver), url: redirect.url }];
  });
}

type ReadMcpAddForm =
  | { readonly ok: true; readonly input: McpServerAddInput }
  | { readonly ok: false; readonly errors: McpAddFormErrors };

function nameError(name: string, existing: ReadonlyArray<string>): string | null {
  if (name === "") return "Give it a name.";
  if (name.length > 64) return "64 characters at most.";
  if (!/^[a-z0-9_-]+$/i.test(name)) return "Letters, digits, - and _ only.";
  const lower = name.toLowerCase();
  if (existing.some((entry) => entry.toLowerCase() === lower)) {
    return `There's already a server named ${name}.`;
  }
  return null;
}

export function readMcpAddForm(form: McpAddForm, existing: ReadonlyArray<string>): ReadMcpAddForm {
  const errors: McpAddFormErrors = {};
  const name = form.name.trim();
  const badName = nameError(name, existing);
  if (badName !== null) errors.name = badName;

  let transport: McpServerTransport | null = null;
  if (form.kind === "command") {
    const split = splitCommandLine(form.commandLine);
    if (!split.ok) errors.target = split.error;
    else if (split.words.length === 0 || split.words[0]!.trim() === "") {
      errors.target = "Type the command that starts it.";
    } else {
      transport = { type: "stdio", command: split.words[0]!, args: split.words.slice(1) };
    }
  } else {
    const url = form.url.trim();
    if (url === "") errors.target = "Paste the server's URL.";
    else if (!isHttpUrl(url)) errors.target = "That isn't an http or https URL.";
    else transport = { type: form.kind === "sse" ? "sse" : "http", url };
  }
  const signIn = form.kind === "command" ? undefined : readSignIn(form.signIn, false);
  if (signIn !== undefined && !signIn.ok) errors.auth = signIn.error;

  const extra = form.kind === "command" ? parseEnvLines(form.extra) : parseHeaderLines(form.extra);
  if (!extra.ok) errors.extra = extra.error;

  if (Object.keys(errors).length > 0 || transport === null || !extra.ok) {
    return { ok: false, errors };
  }
  const auth = signIn?.ok ? signIn.auth : undefined;
  // An API key is also sent as a plain header: a Mate too old to know `auth` drops it, and
  // would otherwise write the server without its key and say it was added.
  const headers =
    form.kind === "command"
      ? {}
      : { ...extra.value, ...(auth?.kind === "header" ? { [auth.name]: auth.value } : {}) };
  return {
    ok: true,
    input: {
      name,
      transport,
      ...(form.kind === "command"
        ? Object.keys(extra.value).length > 0
          ? { env: extra.value }
          : {}
        : Object.keys(headers).length > 0
          ? { headers }
          : {}),
      ...(auth !== undefined ? { auth } : {}),
    },
  };
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

// ── A server's environment or headers ─────────────────────────────────

/** What stands for a stored value the tab never sees. */
export const MCP_SECRET_MASK = "••••••";

/** The edit form's first text: each name, its value masked. */
export function mcpSecretsFormText(kind: "env" | "headers", names: ReadonlyArray<string>): string {
  return names
    .map((name) => (kind === "env" ? `${name}=${MCP_SECRET_MASK}` : `${name}: ${MCP_SECRET_MASK}`))
    .join("\n");
}

type ReadMcpSecretsForm =
  | {
      readonly ok: true;
      readonly values: Record<string, string>;
      readonly keep: ReadonlyArray<string>;
    }
  | { readonly ok: false; readonly error: string };

/** The edit form read: new values, and the names left masked, whose stored values stay. */
export function readMcpSecretsForm(kind: "env" | "headers", text: string): ReadMcpSecretsForm {
  const parsed = kind === "env" ? parseEnvLines(text) : parseHeaderLines(text);
  if (!parsed.ok) return parsed;
  const values: Record<string, string> = {};
  const keep: string[] = [];
  for (const [name, value] of Object.entries(parsed.value)) {
    if (value === MCP_SECRET_MASK) keep.push(name);
    else values[name] = value;
  }
  return { ok: true, values, keep };
}

// ── Opening a sign-in page ────────────────────────────────────────────

/**
 * Points the tab opened in the press at a sign-in page, only once it is a web address (the Mate
 * checks too); else closes the tab and answers why, in a sentence for the row.
 */
export function openSignInPage(tab: Window | null, url: string): string | null {
  const refused = mcpSignInPageRefusal(url);
  if (refused !== null) {
    tab?.close();
    return `${refused[0]!.toUpperCase()}${refused.slice(1)}.`;
  }
  if (tab !== null) tab.location.href = url;
  else window.open(url, "_blank", "noopener,noreferrer");
  return null;
}

// ── When to read again ────────────────────────────────────────────────

/**
 * What the conversation's agent did that may change what it reports of its tools: its session
 * starting, coming ready or stopping, a turn starting, a turn ending. The tab reads again each
 * time this changes, so a turn's first session is read as it comes up.
 */
export function mcpRunKey(input: {
  readonly phase: string;
  readonly turnId: string | null;
  readonly completedAt: string | null;
}): string {
  return [input.phase, input.turnId ?? "", input.completedAt ?? ""].join("|");
}

// ── Failures ──────────────────────────────────────────────────────────

/** A failed call's own words: the server's `detail`, an error's message, or a plain fallback. */
export function describeMcpFailure(error: unknown): string {
  if (typeof error === "string" && error.trim() !== "") return error;
  if (typeof error === "object" && error !== null) {
    const { detail, message } = error as { detail?: unknown; message?: unknown };
    if (typeof detail === "string" && detail.trim() !== "") return detail;
    if (typeof message === "string" && message.trim() !== "") return message;
  }
  return "The Mate didn't answer.";
}

export interface McpTabState {
  readonly list: McpServersList | null;
  readonly error: string | null;
  readonly busy: boolean;
}
