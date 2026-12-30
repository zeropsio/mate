/**
 * ZeropsLogins — the logins beyond the defaults (crew mode's *Runs on*,
 * PRD §2.3, Δ15).
 *
 * A login is one coding agent signed in to one account in this project. The
 * defaults are the drivers' default instances, one per agent, and stay exactly
 * what the agent-auth feed (`ZeropsAgentAuth`) says about them — the platform
 * flag, `~/.claude`, `~/.codex`, … ({@link agentCredentialSegments}). Every
 * other login is a further Claude Code or Codex provider instance Mate made,
 * with its own home `~/.mate/logins/<id>`:
 *
 * - a second Claude account: `CLAUDE_CONFIG_DIR` is that home, and its
 *   credential is `<home>/.credentials.json`;
 * - a Claude API key: the same, with `ANTHROPIC_API_KEY` stored for that
 *   instance alone (the settings' secret store); either Claude home starts
 *   with zcp's MCP server and a finished onboarding ({@link seedClaudeConfig});
 * - a second Codex account: a shadow home over `~/.codex` (the driver's auth
 *   overlay), so it shares zcp's MCP config and keeps its own `auth.json`.
 *
 * Such a login has no platform flag — the flag is the agent's, and it stays
 * the default's. Its own CLI check, run with its home in the environment,
 * decides whether it is signed in, and its signer is its own — whoever this
 * server saw sign it in, kept under its id (`zeropsSignIns`): a second Claude
 * login never inherits the first one's signer (D6 per login).
 *
 * @module ZeropsLogins
 */

import { classifyZeropsAgentAuth, zeropsLoginTitle } from "@t3tools/shared/zeropsAgentAuth";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { ServerConfig } from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { NO_CLAUDE_TOKEN } from "../spi/agentProjectToken.ts";
import { ProviderRuntimeEventBus } from "../spi/ProviderRuntimeEventBus.ts";
import { readCodexAccountAuth } from "../spi/codexAccount.ts";
import { readGrokSignIn } from "../spi/agentSignInChecks.ts";
import { ProviderInstances } from "../spi/providerInstances.ts";
import { subscribeBeforeSnapshot } from "../utils/subscribeBeforeSnapshot.ts";
import {
  completeLoginCheck,
  inconclusiveVerification,
  spawnAgentAuthProbe,
  verifyAgentAuth,
  type AgentAuthVerification,
} from "./ZeropsAgentAuthVerify.ts";
import { watchWithFallback, type WatcherHandle } from "./ZeropsAgentAuthWatcher.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { loginActRefusal } from "./loginActs.ts";
import {
  agentIdForDriverKind,
  defaultInstanceIdForAgent,
  driverKindForAgent,
  type ProviderInstanceConfig,
  type ServerProviderAuthStatus,
  type ProviderInstanceEdit,
  ProviderInstanceId,
  type ServerProvider,
  type ServerSettingsEditRefused,
  type ServerSettingsError,
  type SessionSubject,
  type ZeropsAgentAuthSnapshot,
  type ZeropsAgentId,
  ZeropsAgentLoginError,
  type ZeropsAuthVerification,
  type ZeropsLogin,
  type ZeropsLoginAccount,
  type ZeropsLoginAddInput,
  type ZeropsLoginKind,
  type ZeropsLoginState,
  type ZeropsUserId,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import { ZeropsProjectSigners, type ProjectSigners } from "./ZeropsProjectSigners.ts";
import {
  type ExtraLoginAgent,
  extraLoginAgent,
  isExtraLoginAgent,
  makeExtraLoginId,
} from "./zeropsLoginIds.ts";
import { ZeropsSignIns, type SignInStore } from "./zeropsSignIns.ts";
import { turnAuthFailure } from "./zeropsTurnAuthFailure.ts";

/** One login beyond the defaults, as the settings hold it. */
export interface MateLogin {
  readonly id: string;
  readonly agent: ExtraLoginAgent;
  readonly kind: ZeropsLoginKind;
  readonly label: string;
  /** Absolute: `<home directory>/.mate/logins/<id>`. */
  readonly home: string;
  /** An API key login's key is stored; never true for an account. */
  readonly keyStored: boolean;
}

/** The environment variable that carries an API key login's key. */
const API_KEY_VARIABLE = "ANTHROPIC_API_KEY";

/** Where every login beyond the defaults keeps its home. */
const mateLoginHome = (homeDir: string, id: string): string => `${homeDir}/.mate/logins/${id}`;

/** The home a login's instance names: Claude's config dir, or Codex's shadow home. */
const HOME_FIELD: Readonly<Record<ExtraLoginAgent, "homePath" | "shadowHomePath">> = {
  "claude-code": "homePath",
  codex: "shadowHomePath",
};

const expandHome = (value: string, homeDir: string): string =>
  value === "~" ? homeDir : value.startsWith("~/") ? `${homeDir}${value.slice(1)}` : value;

const configString = (config: unknown, field: string): string | undefined => {
  if (typeof config !== "object" || config === null) return undefined;
  const value = (config as Record<string, unknown>)[field];
  return typeof value === "string" ? value.trim() : undefined;
};

/** The label back out of the display name Mate wrote ({@link zeropsLoginTitle}). */
const labelOf = (agent: ZeropsAgentId, kind: ZeropsLoginKind, displayName: string): string => {
  const base = zeropsLoginTitle({ agent, kind, label: "" });
  if (displayName === base) return "";
  return displayName.startsWith(`${base} · `) ? displayName.slice(base.length + 3) : displayName;
};

/**
 * The logins beyond the defaults among the configured provider instances:
 * an instance is one exactly when Mate made it — a login id of its driver
 * (`zeropsLoginIds.ts`) whose home is that id's own under `~/.mate/logins`.
 * Anything else, a second instance configured by hand included, keeps
 * today's rule and is gated as its driver's default login.
 */
function readMateLogins(
  providerInstances: Readonly<Record<string, ProviderInstanceConfig>>,
  homeDir: string,
): ReadonlyArray<MateLogin> {
  const logins: MateLogin[] = [];
  for (const [id, entry] of Object.entries(providerInstances)) {
    const agent = extraLoginAgent(id);
    if (agent === undefined || entry.driver !== driverKindForAgent(agent)) continue;
    const home = mateLoginHome(homeDir, id);
    const configured = configString(entry.config, HOME_FIELD[agent]);
    if (configured === undefined || expandHome(configured, homeDir) !== home) continue;
    const key =
      agent === "claude-code"
        ? entry.environment?.findLast((variable) => variable.name === API_KEY_VARIABLE)
        : undefined;
    const kind: ZeropsLoginKind = key === undefined ? "subscription" : "apiKey";
    logins.push({
      id,
      agent,
      kind,
      label: labelOf(agent, kind, entry.displayName ?? ""),
      home,
      keyStored: key !== undefined && key.value.trim() !== "",
    });
  }
  return logins;
}

/**
 * The provider instance a new login is: its driver, the title every surface
 * shows as its display name, its home, and — for an API key — the key as a
 * sensitive variable, which the settings keep in their secret store.
 */
function mateLoginInstance(
  login: Pick<MateLogin, "id" | "agent" | "kind" | "label"> & {
    readonly apiKey?: string | undefined;
  },
  homeDir: string,
): ProviderInstanceConfig {
  return {
    driver: driverKindForAgent(login.agent),
    displayName: zeropsLoginTitle(login),
    config: { [HOME_FIELD[login.agent]]: mateLoginHome(homeDir, login.id) },
    ...(login.apiKey === undefined
      ? {}
      : { environment: [{ name: API_KEY_VARIABLE, value: login.apiKey, sensitive: true }] }),
  };
}

/**
 * Whether a login beyond the defaults can run a turn. It has no platform
 * flag, so its credential and its own CLI check decide: a credential the
 * check has not answered for yet is `registering`, one the check refused is
 * `needs-reauth`. An API key is signed in the moment it is stored.
 */
function mateLoginState(facts: {
  readonly kind: ZeropsLoginKind;
  readonly keyStored: boolean;
  readonly credPresent: boolean;
  readonly providerAuth: ServerProviderAuthStatus;
  readonly verification?: ZeropsAuthVerification;
}): ZeropsLoginState {
  if (facts.kind === "apiKey") return facts.keyStored ? "authorized" : "not-authorized";
  if (!facts.credPresent) return "not-authorized";
  switch (facts.providerAuth) {
    case "authenticated":
      return "authorized";
    case "unauthenticated":
      return "needs-reauth";
    case "unknown":
      return "registering";
  }
}

/** What a login's own watcher and check found. */
export interface MateLoginFacts {
  readonly credPresent: boolean;
  readonly providerAuth: ServerProviderAuthStatus;
  readonly verification?: ZeropsAuthVerification;
}

/**
 * A login beyond the defaults as the feed lists it. Its signer travels only
 * with a credential (or a stored key) that exists, as the agents' does: a
 * record left behind by a login since removed names an owner for nothing.
 */
function mateLoginRow(
  login: MateLogin,
  facts: MateLoginFacts,
  signer: ZeropsUserId | undefined,
): ZeropsLogin {
  const held = login.kind === "apiKey" ? login.keyStored : facts.credPresent;
  return {
    id: login.id,
    agent: login.agent,
    label: login.label,
    kind: login.kind,
    default: false,
    state: mateLoginState({ ...facts, kind: login.kind, keyStored: login.keyStored }),
    token: false,
    ...(facts.verification === undefined ? {} : { verification: facts.verification }),
    ...(held && signer !== undefined && signer.length > 0 ? { signedInBy: signer } : {}),
  };
}

/** A default login, as its agent row says. */
const defaultLoginRow = (
  agent: ZeropsAgentAuthSnapshot["agents"][number],
  account: ZeropsLoginAccount | undefined,
): ZeropsLogin => ({
  id: defaultInstanceIdForAgent(agent.agentId),
  agent: agent.agentId,
  label: "",
  kind: "subscription",
  default: true,
  state: classifyZeropsAgentAuth(agent).kind,
  token: agent.flagToken,
  ...(agent.verification === undefined ? {} : { verification: agent.verification }),
  ...(agent.registration === undefined ? {} : { registration: agent.registration }),
  ...(agent.authorizedBy === undefined ? {} : { signedInBy: agent.authorizedBy.subject }),
  ...(agent.login === undefined ? {} : { login: agent.login }),
  ...(account === undefined ? {} : { account }),
});

/**
 * The snapshot with every login listed: the defaults from their agent rows,
 * then `extras`, each with the account it last said it is (`accounts`, by signer key: an agent's
 * own login by its agent, any other by its id). The agent rows themselves are left exactly as
 * they are — everything that reads them (the band, the picker, the flag) sees today's snapshot.
 */
export function withLogins(
  snapshot: ZeropsAgentAuthSnapshot,
  extras: ReadonlyArray<ZeropsLogin>,
  accounts: Readonly<Record<string, ZeropsLoginAccount>> = {},
): ZeropsAgentAuthSnapshot {
  if (!snapshot.available) return snapshot;
  return {
    ...snapshot,
    logins: [
      ...snapshot.agents.map((agent) => defaultLoginRow(agent, accounts[agent.agentId])),
      ...extras.map((row) => {
        const account = accounts[row.id];
        return account === undefined ? row : { ...row, account };
      }),
    ],
  };
}

/**
 * What each signed-in login's account says it is now, by signer key: an agent's own login (its
 * driver's default instance) by its agent, any other by its instance id. A key, which names no
 * account, says nothing.
 */
export function loginAccountsOf(
  providers: ReadonlyArray<ServerProvider>,
): ReadonlyArray<readonly [string, ZeropsLoginAccount]> {
  return providers.flatMap((provider) => {
    const email = provider.auth.email;
    if (provider.auth.status !== "authenticated" || email === undefined) return [];
    const agent = agentIdForDriverKind(provider.driver);
    if (agent === undefined) return [];
    const key =
      provider.instanceId === defaultInstanceIdForAgent(agent) ? agent : provider.instanceId;
    const plan = provider.auth.label;
    return [[key, plan === undefined ? { email } : { email, plan }] as const];
  });
}

/** The per-project flags a finished first run leaves — what spares a project's trust dialog. */
const PROJECT_ONBOARDING_FLAGS = [
  "hasTrustDialogAccepted",
  "hasCompletedProjectOnboarding",
] as const;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The `.claude.json` a new Claude login's home starts with. Claude reads its
 * global config from `$CLAUDE_CONFIG_DIR/.claude.json`, and zcp writes its MCP
 * server and the finished onboarding only into the default's `~/.claude.json`
 * (`../zcp/internal/init/adapters/claude.go`): without this the login would
 * have no zcp tools and would show the first-run screens.
 *
 * Carried: `mcpServers`, `theme`, and each project's trust and onboarding
 * flags; onboarding is always finished. Never carried: the account
 * (`oauthAccount`, `userID`), a key's pre-approval, a project's history —
 * those are the default login's own.
 */
export function seedClaudeConfig(defaultConfig: unknown): Record<string, unknown> {
  const source = isRecord(defaultConfig) ? defaultConfig : {};
  const projects: Record<string, Record<string, unknown>> = {};
  if (isRecord(source["projects"])) {
    for (const [path, project] of Object.entries(source["projects"])) {
      if (!isRecord(project)) continue;
      const flags = Object.fromEntries(
        PROJECT_ONBOARDING_FLAGS.filter((flag) => project[flag] === true).map((flag) => [
          flag,
          true,
        ]),
      );
      if (Object.keys(flags).length > 0) projects[path] = flags;
    }
  }
  return {
    hasCompletedOnboarding: true,
    ...(typeof source["theme"] === "string" ? { theme: source["theme"] } : {}),
    ...(isRecord(source["mcpServers"]) ? { mcpServers: source["mcpServers"] } : {}),
    ...(Object.keys(projects).length > 0 ? { projects } : {}),
  };
}

// ---------------------------------------------------------------------------
// I/O
// ---------------------------------------------------------------------------

/** A login's agent and the home its CLI keeps the login in. */
export interface AgentHome {
  readonly agent: ZeropsAgentId;
  readonly home: string;
}

/**
 * The home each agent's own login works with, under the home directory: Claude's and Codex's own
 * config directories, and the home directory itself for the agents that keep their login under it.
 */
const OWN_LOGIN_HOME: Readonly<Record<ZeropsAgentId, ReadonlyArray<string>>> = {
  "claude-code": [".claude"],
  codex: [".codex"],
  antigravity: [],
  grok: [],
};

/**
 * The file each agent's CLI writes its login into, inside its login's home — what a sign-in moves
 * and the feeds watch. Presence only: nothing here is ever read for content.
 * - Antigravity: `agy`'s own token file, read where no keyring answers (traced, `agy` 1.5.12).
 * - Grok Build: `~/.grok/auth.json` (the CLI's own documentation).
 */
const CREDENTIAL_IN_HOME: Readonly<Record<ZeropsAgentId, ReadonlyArray<string>>> = {
  "claude-code": [".credentials.json"],
  codex: ["auth.json"],
  antigravity: [".gemini", "antigravity-cli", "antigravity-oauth-token"],
  grok: [".grok", "auth.json"],
};

/**
 * Files a sign-in may write beside its credential, moved with it when it does: Antigravity reads
 * the scopes the person granted from its own config directory before its token (traced).
 */
const COMPANIONS_IN_HOME: Readonly<Record<ZeropsAgentId, ReadonlyArray<ReadonlyArray<string>>>> = {
  "claude-code": [],
  codex: [],
  antigravity: [[".config", "antigravity", "credential-user-scope"]],
  grok: [],
};

/** The home an agent's own login works with. */
export const ownLoginHome = (agent: ZeropsAgentId, homeDir: string): string =>
  [homeDir, ...OWN_LOGIN_HOME[agent]].join("/");

/** Where an agent's own login keeps its credential, as path segments under the home directory. */
export const agentCredentialSegments = (agent: ZeropsAgentId): ReadonlyArray<string> => [
  ...OWN_LOGIN_HOME[agent],
  ...CREDENTIAL_IN_HOME[agent],
];

/** The credential a login's CLI writes into its home ({@link CREDENTIAL_IN_HOME}). */
export const mateLoginCredentialPath = (login: AgentHome): string =>
  [login.home, ...CREDENTIAL_IN_HOME[login.agent]].join("/");

/** Each file a sign-in may write beside its credential ({@link COMPANIONS_IN_HOME}), in `from` and in `to`. */
export const mateLoginCompanions = (
  agent: ZeropsAgentId,
  from: string,
  to: string,
): ReadonlyArray<{ readonly from: string; readonly to: string }> =>
  COMPANIONS_IN_HOME[agent].map((segments) => ({
    from: [from, ...segments].join("/"),
    to: [to, ...segments].join("/"),
  }));

/**
 * The environment a login's CLI runs with — its sign-in, its status check, its logout. Claude and
 * Codex take their home from a variable of their own; the others keep their login under the home
 * directory, so that is what their home is — `XDG_CONFIG_HOME` inside it, or Antigravity would
 * write beside it. Claude reads a token the project set before its home, so none is inherited: the
 * login in that home is the one signed in, checked and signed out.
 */
export const mateLoginEnvironment = (login: AgentHome): Readonly<Record<string, string>> => {
  switch (login.agent) {
    case "claude-code":
      return { ...NO_CLAUDE_TOKEN, CLAUDE_CONFIG_DIR: login.home };
    case "codex":
      return { CODEX_HOME: login.home };
    case "antigravity":
    case "grok":
      return { HOME: login.home, XDG_CONFIG_HOME: `${login.home}/.config` };
  }
};

/**
 * Asks an agent's own CLI, run with `env` — a login's home ({@link mateLoginEnvironment}), none for
 * a default login — whether it is signed in.
 */
export const verifyAgentIn =
  (
    processRunner: ProcessRunner.ProcessRunner["Service"],
    spawner: ChildProcessSpawner.ChildProcessSpawner["Service"],
    crypto: SecureRandom.SecureRandom["Service"],
    cwd: string,
  ) =>
  (
    agent: ZeropsAgentId,
    env: Readonly<Record<string, string>>,
  ): Effect.Effect<AgentAuthVerification> => {
    const codexHome = env["CODEX_HOME"];
    return verifyAgentAuth(agent, {
      spawn: spawnAgentAuthProbe(processRunner, cwd, env),
      codexAccount: readCodexAccountAuth({
        cwd,
        ...(codexHome === undefined ? {} : { homePath: codexHome }),
      }).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner)),
      grokSignIn: readGrokSignIn({ ...process.env, ...env }).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
        Effect.provideService(SecureRandom.SecureRandom, crypto),
      ),
    });
  };

/** How long a burst of credential events waits before the one check it asks for. */
const CHECK_DEBOUNCE = Duration.seconds(1);

type Instances = Readonly<Record<string, ProviderInstanceConfig>>;

const decodeUnknownJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));
const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

export class ZeropsLogins extends Context.Service<
  ZeropsLogins,
  {
    /** Every login beyond the defaults, oldest first, without a walker's `login` (that is `ZeropsAgentLogin`'s). */
    readonly latest: Effect.Effect<ReadonlyArray<ZeropsLogin>>;
    readonly changes: Stream.Stream<ReadonlyArray<ZeropsLogin>>;
    readonly subscribe: Effect.Effect<
      {
        readonly latest: ReadonlyArray<ZeropsLogin>;
        readonly changes: Stream.Stream<ReadonlyArray<ZeropsLogin>>;
      },
      never,
      Scope.Scope
    >;
    /**
     * Whether each login holds a credential, by id, as its own check found it — only once a
     * check has answered, never the "not signed in" a row reads while none has. A login gone
     * from the settings reads as holding none.
     */
    readonly credentials: Stream.Stream<ReadonlyArray<readonly [string, boolean]>>;
    /** The login beyond the defaults configured under `id`, if there is one. */
    readonly resolve: (id: string) => Effect.Effect<MateLogin | undefined>;
    /**
     * Asks the login's own CLI again — a sign-in just succeeded, or a sign-out ran — and
     * publishes what it says, with the login's signer as it stands then.
     */
    readonly recheckNow: (id: string) => Effect.Effect<void>;
    /**
     * An operator's check of `loginId`, a login of `agentId` beyond the defaults: asks its CLI
     * again ({@link recheckNow}), refused to a person other than its signer (`loginActs.ts`).
     */
    readonly check: (
      agentId: ZeropsAgentId,
      loginId: string,
      asker: SessionSubject,
    ) => Effect.Effect<void, ZeropsAgentLoginError>;
    /**
     * *Add another login*: the instance, its home, and for an API key the key
     * — stored for that instance alone, never published. An API key has no
     * sign-in to walk: the session that stores it (`subject`) signs it in.
     */
    readonly add: (
      input: ZeropsLoginAddInput,
      subject: SessionSubject,
    ) => Effect.Effect<{ readonly id: string }, ZeropsAgentLoginError>;
    /** The login now under `id`: another value once it was removed and another took the id. */
    readonly standing: (id: string) => Effect.Effect<LoginStanding | undefined>;
    /**
     * Drops the login's instance (and with it its key) and its home. Signing it out first is the
     * caller's, which takes time: `standing` names the login it signed out, and a login that has
     * taken its id since stays.
     */
    readonly forget: (
      id: string,
      standing?: LoginStanding,
    ) => Effect.Effect<void, ZeropsAgentLoginError>;
    /**
     * Forgets an account nobody ever signed in: one added for a sign-in its person cancelled. One
     * signed in once stays, its sign-in ended or not.
     */
    readonly forgetUnused: (id: string) => Effect.Effect<void, ZeropsAgentLoginError>;
  }
>()("t3/zerops/ZeropsLogins") {}

/** One login for as long as it stands under its id; compared, never read. */
export type LoginStanding = Pick<WatcherHandle, "dispose">;

export interface ZeropsLoginsOptions {
  readonly isZeropsEnvironment: boolean;
  /** Where `~/.mate/logins` lives: `os.homedir()`, as the drivers resolve `~`. */
  readonly homeDir: string;
  /** The configured provider instances, secrets materialized (`ServerSettingsService.getSettings`). */
  readonly readInstances: Effect.Effect<Instances, ServerSettingsError>;
  /** Every later change to them. */
  readonly instanceChanges: Stream.Stream<unknown>;
  /**
   * Makes the one edit `decide` answers for the instances as they are, with no other settings
   * write in between. Answers the instances after it.
   */
  readonly editInstances: <A>(
    decide: (current: Instances) => Effect.Effect<readonly [ProviderInstanceEdit | null, A]>,
  ) => Effect.Effect<readonly [Instances, A], ServerSettingsError | ServerSettingsEditRefused>;
  /** The login's own agent asked whether it accepts the login in its home ({@link mateLoginEnvironment}). */
  readonly verify: (login: MateLogin) => Effect.Effect<AgentAuthVerification>;
  /** Told when a login's verified status changes, so the model picker's snapshot catches up. */
  readonly reconcile?: (id: string, verified: ServerProviderAuthStatus) => Effect.Effect<void>;
  /** Who this server saw sign each login in (`ZeropsProjectSigners.signers`); absent, none names one. */
  readonly readSigners?: Effect.Effect<ProjectSigners>;
  /** Every later move of `readSigners` (`ZeropsProjectSigners.changes`). */
  readonly signerChanges?: Stream.Stream<void>;
  /**
   * The provider instances whose turn just failed signed out (`turnAuthFailure`): a login listed
   * here is checked at once. Absent, a turn's failure is not heard here.
   */
  readonly turnAuthFailures?: Stream.Stream<string>;
  /** Where an API key login's signer is kept (`zeropsSignIns`); absent, nobody signs one in. */
  readonly signIns?: SignInStore;
  readonly watch: (target: string, fallbackDir: string, onChange: () => void) => WatcherHandle;
  /** Defaults to {@link CHECK_DEBOUNCE}; shortened by tests. */
  readonly checkDebounce?: Duration.Duration;
}

const UNKNOWN_FACTS: MateLoginFacts = { credPresent: false, providerAuth: "unknown" };

const rowsEqual = (a: ReadonlyArray<ZeropsLogin>, b: ReadonlyArray<ZeropsLogin>): boolean =>
  a.length === b.length &&
  a.every((row, index) => {
    const other = b[index]!;
    return (
      row.id === other.id &&
      row.label === other.label &&
      row.kind === other.kind &&
      row.state === other.state &&
      row.verification?.status === other.verification?.status &&
      row.verification?.checkedAt === other.verification?.checkedAt &&
      row.verification?.reason === other.verification?.reason &&
      row.verification?.generation === other.verification?.generation &&
      row.signedInBy === other.signedInBy
    );
  });

/**
 * What a login-targeted sign-in or check acts on: the login beyond the defaults under `loginId`,
 * an account of `agentId`; never an API key, which has nothing to sign in, and never another
 * agent's login.
 */
export const resolveLoginTarget = (
  zeropsLogins: Pick<ZeropsLogins["Service"], "resolve">,
  agentId: ZeropsAgentId,
  loginId: string,
) =>
  Effect.gen(function* () {
    const login = yield* zeropsLogins.resolve(loginId);
    if (login === undefined || login.agent !== agentId) {
      return yield* new ZeropsAgentLoginError({
        reason: "unknown-login",
        detail: "No such login of this agent on this project.",
      });
    }
    if (login.kind === "apiKey") {
      return yield* new ZeropsAgentLoginError({
        reason: "invalid-login",
        detail: "An API key login has nothing to sign in.",
      });
    }
    return { id: login.id, env: mateLoginEnvironment(login) };
  });

/** Who this server saw sign the login `loginId` in, as its row says; none for a row naming nobody. */
export const loginSigner = (rows: ReadonlyArray<ZeropsLogin>, loginId: string) =>
  rows.find((row) => row.id === loginId)?.signedInBy;

/** {@link ZeropsLogins}' `check`, over its own reads. */
const checkLogin =
  (logins: Pick<ZeropsLogins["Service"], "resolve" | "latest" | "recheckNow">) =>
  (agentId: ZeropsAgentId, loginId: string, asker: SessionSubject) =>
    Effect.gen(function* () {
      yield* resolveLoginTarget(logins, agentId, loginId);
      const refusal = loginActRefusal(
        "check",
        { signer: loginSigner(yield* logins.latest, loginId) },
        asker,
      );
      if (refusal !== undefined) return yield* refusal;
      yield* logins.recheckNow(loginId);
    });

/**
 * The service where there is no Zerops project (a fixture scene, a plain T3
 * server): no logins beyond the defaults, and none to add.
 */
export const unavailable = Effect.gen(function* () {
  const changes = yield* PubSub.sliding<ReadonlyArray<ZeropsLogin>>(1);
  const latest = Effect.succeed<ReadonlyArray<ZeropsLogin>>([]);
  const refused = new ZeropsAgentLoginError({
    reason: "unavailable",
    detail: "This environment keeps no logins beyond the default ones.",
  });
  return ZeropsLogins.of({
    latest,
    changes: Stream.fromPubSub(changes),
    subscribe: subscribeBeforeSnapshot(changes, latest, yield* Semaphore.make(1)),
    credentials: Stream.empty,
    resolve: () => Effect.succeed(undefined),
    recheckNow: () => Effect.void,
    check: checkLogin({
      resolve: () => Effect.succeed(undefined),
      latest,
      recheckNow: () => Effect.void,
    }),
    add: () => Effect.fail(refused),
    standing: () => Effect.succeed(undefined),
    forget: () => Effect.fail(refused),
    forgetUnused: () => Effect.void,
  });
});

type AddedLogin = Result.Result<{ readonly id: string }, ZeropsAgentLoginError>;

export const make = (options: ZeropsLoginsOptions) =>
  Effect.gen(function* () {
    if (!options.isZeropsEnvironment) return yield* unavailable;

    const changes = yield* PubSub.sliding<ReadonlyArray<ZeropsLogin>>(4);
    const subscribeMutex = yield* Semaphore.make(1);
    const credentialAnswers = yield* PubSub.unbounded<ReadonlyArray<readonly [string, boolean]>>();

    const {
      homeDir,
      readInstances,
      instanceChanges,
      editInstances,
      verify,
      reconcile,
      readSigners,
      signerChanges,
      turnAuthFailures,
      signIns,
      watch,
      checkDebounce = CHECK_DEBOUNCE,
    } = options;
    const fs = yield* FileSystem.FileSystem;

    const logins = yield* Ref.make<ReadonlyArray<MateLogin>>([]);
    const facts = yield* Ref.make<Readonly<Record<string, MateLoginFacts>>>({});
    const published = yield* Ref.make<ReadonlyArray<ZeropsLogin>>([]);
    // Plain maps, as `ZeropsAgentAuth`'s queues: handles, never compared as data.
    const watchers = new Map<string, WatcherHandle>();
    // One check pipeline for every login: a watcher event (or a request) marks
    // its login pending, and the debounced drain checks each pending login
    // once, one at a time — single-flight without a fiber per login, and with
    // nothing to interrupt when a login goes away.
    const pending = new Set<string>();
    const generations = new Map<string, number>();
    const checks = yield* Queue.unbounded<void>();
    // One edit at a time, so the list ends on the last one's instances.
    const writeLock = yield* Semaphore.make(1);

    const rows = Effect.gen(function* () {
      const signers = readSigners === undefined ? {} : yield* readSigners;
      const current = yield* Ref.get(logins);
      const known = yield* Ref.get(facts);
      return current.map((login) =>
        mateLoginRow(login, known[login.id] ?? UNKNOWN_FACTS, signers[login.id]),
      );
    });

    // One publish at a time: a read and its publish are never overtaken by a newer read's.
    const publishMutex = yield* Semaphore.make(1);
    const publish = Effect.gen(function* () {
      const next = yield* rows;
      if (rowsEqual(next, yield* Ref.get(published))) return;
      yield* Ref.set(published, next);
      yield* PubSub.publish(changes, next);
    }).pipe(publishMutex.withPermits(1));

    const requestCheck = (id: string) =>
      Effect.gen(function* () {
        generations.set(id, (generations.get(id) ?? 0) + 1);
        yield* Ref.update(facts, (current) => ({
          ...current,
          [id]: {
            ...(current[id] ?? UNKNOWN_FACTS),
            verification: { status: "checking" as const },
          },
        }));
        pending.add(id);
        Queue.offerUnsafe(checks, undefined);
        yield* publish;
      });

    const probeCredential = (login: MateLogin) =>
      fs
        .exists(mateLoginCredentialPath(login))
        .pipe(
          Effect.catchCause((cause) =>
            Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.undefined,
          ),
        );
    const unreadCredential = inconclusiveVerification("The login credential could not be read.");

    const check = (id: string) =>
      Effect.gen(function* () {
        const login = (yield* Ref.get(logins)).find((entry) => entry.id === id);
        if (login === undefined) return;
        const generation = generations.get(id) ?? 0;
        const watcher = watchers.get(id);
        const before = (yield* Ref.get(facts))[id] ?? UNKNOWN_FACTS;
        const present = login.kind === "apiKey" ? false : yield* probeCredential(login);
        const credPresent = present ?? before.credPresent;
        // An API key has nothing for a CLI to confirm; an absent credential
        // is signed out without asking.
        let verification: AgentAuthVerification | undefined;
        if (login.kind !== "apiKey") {
          if (present === undefined) verification = yield* unreadCredential;
          else if (present) verification = yield* completeLoginCheck(() => verify(login));
          else
            verification = { status: "unauthenticated", checkedAt: yield* Clock.currentTimeMillis };
        }
        // A check belongs to the login home and credential generation it started with.
        if (
          watchers.get(id) !== watcher ||
          generations.get(id) !== generation ||
          !(yield* Ref.get(logins)).some((entry) => entry.id === id && entry.home === login.home)
        )
          return;
        const providerAuth = verification?.status ?? "unknown";
        yield* Effect.logInfo("zerops logins: verification", { id, credPresent, providerAuth });
        yield* Ref.update(facts, (current) => ({
          ...current,
          [id]: {
            credPresent,
            providerAuth,
            ...(verification === undefined
              ? {}
              : { verification: { ...verification, generation } }),
          },
        }));
        // An API key login's credential is its stored key, not a file it never has.
        if (present !== undefined) {
          yield* PubSub.publish(credentialAnswers, [
            [id, login.kind === "apiKey" ? login.keyStored : present],
          ]);
        }
        yield* publish;
        if (reconcile !== undefined && providerAuth !== before.providerAuth) {
          yield* reconcile(id, providerAuth);
        }
      });

    yield* Stream.fromQueue(checks).pipe(
      Stream.debounce(checkDebounce),
      Stream.mapEffect(() =>
        Effect.forEach(
          [...pending].map((id) => {
            pending.delete(id);
            return id;
          }),
          check,
          { discard: true },
        ),
      ),
      Stream.runDrain,
      Effect.catchCause((cause) => Effect.logWarning("zerops logins: checks stopped", { cause })),
      Effect.forkScoped,
    );

    /**
     * Brings the list, and a watcher per login, in line with the settings: a
     * login that appeared is watched and checked, one that went away stops
     * being watched and forgets what was found.
     */
    const sync = (instances: Instances) =>
      Effect.gen(function* () {
        const next = readMateLogins(instances, homeDir);
        const nextIds = new Set(next.map((login) => login.id));
        for (const [id, handle] of watchers) {
          if (nextIds.has(id)) continue;
          handle.dispose();
          watchers.delete(id);
          generations.delete(id);
          pending.delete(id);
        }
        yield* Ref.set(logins, next);
        const gone = Object.keys(yield* Ref.get(facts)).filter((id) => !nextIds.has(id));
        yield* Ref.update(facts, (current) =>
          Object.fromEntries(Object.entries(current).filter(([id]) => nextIds.has(id))),
        );
        if (gone.length > 0) {
          yield* PubSub.publish(
            credentialAnswers,
            gone.map((id) => [id, false] as const),
          );
        }
        for (const login of next) {
          if (!watchers.has(login.id)) {
            const handle = watch(mateLoginCredentialPath(login), login.home, () => {
              if (watchers.get(login.id) !== handle) return;
              generations.set(login.id, (generations.get(login.id) ?? 0) + 1);
              pending.add(login.id);
              Queue.offerUnsafe(checks, undefined);
            });
            watchers.set(login.id, handle);
            const present = login.kind === "apiKey" ? false : yield* probeCredential(login);
            const initialFacts =
              present === undefined
                ? { ...UNKNOWN_FACTS, verification: yield* unreadCredential }
                : { ...UNKNOWN_FACTS, credPresent: present };
            yield* Ref.update(facts, (current) => ({
              ...current,
              [login.id]: initialFacts,
            }));
            if (present !== undefined) yield* requestCheck(login.id);
          }
        }
        yield* publish;
      });

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        for (const handle of watchers.values()) handle.dispose();
        watchers.clear();
      }),
    );

    // A row's signer moves without a settings change: a sign-in is recorded or cleared.
    // Subscribed before the first publish.
    if (signerChanges !== undefined) {
      yield* signerChanges.pipe(
        Stream.runForEach(() => publish),
        Effect.catchCause((cause) =>
          Effect.logWarning("zerops logins: signer changes stopped", { cause }),
        ),
        Effect.forkScoped({ startImmediately: true }),
      );
    }

    // A settings change can wait behind a later edit. Read the current instances under the same lock.
    const refresh = readInstances.pipe(
      Effect.flatMap(sync),
      Effect.catch((cause) =>
        Effect.logWarning("zerops logins: could not read the settings", { cause }),
      ),
    );
    // Settings that cannot be read at the start list the default logins until their next change.
    yield* readInstances.pipe(
      Effect.catch((cause) =>
        Effect.logWarning("zerops logins: could not read the settings", { cause }).pipe(
          Effect.as<Instances>({}),
        ),
      ),
      Effect.flatMap(sync),
      writeLock.withPermits(1),
    );
    yield* instanceChanges.pipe(
      Stream.runForEach(() => refresh.pipe(writeLock.withPermits(1))),
      Effect.catchCause((cause) =>
        Effect.logWarning("zerops logins: settings changes stopped", { cause }),
      ),
      Effect.forkScoped,
    );

    if (turnAuthFailures !== undefined) {
      yield* turnAuthFailures.pipe(
        Stream.runForEach((id) =>
          Effect.gen(function* () {
            const listed = (yield* Ref.get(logins)).some((login) => login.id === id);
            if (listed) yield* requestCheck(id);
          }),
        ),
        Effect.catchCause((cause) =>
          Effect.logWarning("zerops logins: turn auth failures stopped", { cause }),
        ),
        Effect.forkScoped,
      );
    }

    const recheckNow = (id: string) => requestCheck(id);

    const resolve = (id: string) =>
      Ref.get(logins).pipe(Effect.map((current) => current.find((login) => login.id === id)));

    const add: ZeropsLogins["Service"]["add"] = (input, subject) =>
      Effect.gen(function* () {
        const agent = input.agent;
        if (!isExtraLoginAgent(agent)) {
          return yield* new ZeropsAgentLoginError({
            reason: "invalid-login",
            detail: `${zeropsLoginTitle({ agent, kind: "subscription", label: "" })} signs in with one account: only Claude Code and Codex take another login.`,
          });
        }
        const apiKey = input.apiKey;
        const valid =
          input.kind === "apiKey"
            ? agent === "claude-code" && apiKey !== undefined
            : apiKey === undefined;
        if (!valid) {
          return yield* new ZeropsAgentLoginError({
            reason: "invalid-login",
            detail:
              input.kind === "apiKey"
                ? "An API key login is a Claude one, and it needs its key."
                : "An account signs in through its agent's own login, not with a key.",
          });
        }
        const [next, added] = yield* editInstances<AddedLogin>((current) =>
          Effect.gen(function* () {
            const id = makeExtraLoginId({ ...input, agent }, new Set(Object.keys(current)));
            // The home exists before the instance does, so the driver and the
            // login's watcher find it at once.
            const home = mateLoginHome(homeDir, id);
            yield* fs.makeDirectory(home, { recursive: true }).pipe(Effect.orDie);
            if (agent === "claude-code") {
              // zcp's MCP server and a finished onboarding, before its first
              // login — see `seedClaudeConfig`. Unreadable defaults seed the
              // onboarding alone.
              const defaults = yield* fs.readFileString(`${homeDir}/.claude.json`).pipe(
                Effect.flatMap(decodeUnknownJson),
                Effect.orElseSucceed(() => undefined),
              );
              yield* fs
                .writeFileString(`${home}/.claude.json`, encodeJson(seedClaudeConfig(defaults)), {
                  mode: 0o600,
                })
                .pipe(Effect.orDie);
            }
            const instance = mateLoginInstance({ ...input, agent, id, apiKey }, homeDir);
            const instanceId = ProviderInstanceId.make(id);
            // A removed login may have left its signer under this id.
            const freed = yield* Effect.result(signIns?.save(id, undefined) ?? Effect.void);
            if (Result.isFailure(freed)) return [null, Result.fail(freed.failure)] as const;
            // A turn may name the instance the moment it stands: it then meets this login, which
            // nobody has signed yet, never the agent's default one.
            yield* Ref.update(logins, (listed) => [
              ...listed,
              ...readMateLogins({ [instanceId]: instance }, homeDir).filter(
                (login) => login.id === id,
              ),
            ]);
            return [{ kind: "add", instanceId, instance }, Result.succeed({ id })] as const;
          }),
        ).pipe(
          Effect.orDie,
          Effect.onError(() => refresh),
        );
        const { id } = yield* Effect.fromResult(added);
        const by = zeropsUserIdOf(subject);
        if (input.kind === "apiKey" && signIns !== undefined && by !== undefined) {
          yield* signIns.save(id, { by }).pipe(Effect.onError(() => sync(next)));
        }
        yield* sync(next);
        return { id };
      }).pipe(writeLock.withPermits(1));

    // A login's watcher is made when it appears and disposed of when it goes.
    const standing: ZeropsLogins["Service"]["standing"] = (id) =>
      Effect.sync(() => watchers.get(id));

    const forget: ZeropsLogins["Service"]["forget"] = (id, was) =>
      writeLock.withPermits(1)(
        Effect.gen(function* () {
          const login = yield* resolve(id);
          if (login === undefined || (was !== undefined && watchers.get(id) !== was)) {
            return yield* new ZeropsAgentLoginError({
              reason: "unknown-login",
              detail: "No such login on this project.",
            });
          }
          const [next] = yield* editInstances((current) => {
            const driver = current[id]?.driver;
            const instanceId = ProviderInstanceId.make(id);
            return Effect.succeed([
              driver === undefined ? null : { kind: "remove", instanceId, driver },
              undefined,
            ] as const);
          }).pipe(Effect.orDie);
          yield* sync(next);
          yield* fs.remove(login.home, { recursive: true, force: true }).pipe(
            Effect.uninterruptible,
            Effect.catch((cause) =>
              Effect.logWarning("zerops logins: could not remove a login's home", { id, cause }),
            ),
          );
        }),
      );

    const forgetUnused: ZeropsLogins["Service"]["forgetUnused"] = (id) =>
      Effect.gen(function* () {
        const login = yield* resolve(id);
        if (login === undefined || login.kind === "apiKey") return;
        const signedAt = signIns === undefined ? {} : yield* signIns.signedAt;
        if (signedAt[id] !== undefined || (yield* probeCredential(login)) !== false) return;
        yield* forget(id);
      });

    const latest = Ref.get(published);

    return ZeropsLogins.of({
      latest,
      changes: Stream.fromPubSub(changes),
      subscribe: subscribeBeforeSnapshot(changes, latest, subscribeMutex),
      credentials: Stream.fromPubSub(credentialAnswers),
      resolve,
      recheckNow,
      check: checkLogin({ resolve, latest, recheckNow }),
      add,
      standing,
      forget,
      forgetUnused,
    });
  });

export const layer = Layer.effect(
  ZeropsLogins,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const settings = yield* ServerSettingsService;
    const verifyIn = verifyAgentIn(
      yield* ProcessRunner.ProcessRunner,
      yield* ChildProcessSpawner.ChildProcessSpawner,
      yield* SecureRandom.SecureRandom,
      config.cwd,
    );
    const projectSigners = yield* ZeropsProjectSigners;
    const signIns = yield* ZeropsSignIns;
    const providerInstances = yield* ProviderInstances;
    const bus = yield* ProviderRuntimeEventBus;
    // Each account a login says it is, kept with its sign-in's record: it names the login after
    // its sign-in ends.
    if (isZeropsEnvironment(config))
      yield* providerInstances.snapshots.pipe(
        Stream.runForEach((providers) =>
          Effect.forEach(
            loginAccountsOf(providers),
            ([key, account]) => signIns.noteAccount(key, account),
            { discard: true },
          ),
        ),
        Effect.catchCause((cause) =>
          Effect.logWarning("zerops logins: accounts not kept", { cause }),
        ),
        Effect.forkScoped,
      );
    return yield* make({
      isZeropsEnvironment: isZeropsEnvironment(config),
      homeDir: config.homeDir,
      readInstances: settings.getSettings.pipe(Effect.map((current) => current.providerInstances)),
      instanceChanges: settings.streamChanges,
      editInstances: (decide) =>
        settings
          .updateSettingsFrom((current) =>
            current.pipe(
              Effect.flatMap(({ providerInstances: held }) => decide(held)),
              Effect.map(
                ([edit, answer]) =>
                  [edit === null ? null : { providerInstance: edit }, answer] as const,
              ),
            ),
          )
          .pipe(Effect.map(([next, answer]) => [next.providerInstances, answer] as const)),
      verify: (login) => verifyIn(login.agent, mateLoginEnvironment(login)),
      reconcile: providerInstances.reconcileInstanceAuth,
      readSigners: projectSigners.signers,
      signerChanges: projectSigners.changes,
      turnAuthFailures: bus.events.pipe(
        Stream.map(turnAuthFailure),
        Stream.filter((failure) => failure !== undefined),
        Stream.map(({ instanceId }) => instanceId),
      ),
      signIns,
      watch: watchWithFallback,
    });
  }),
).pipe(Layer.provide(ProcessRunner.layer));
