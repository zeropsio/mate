/**
 * CrewPolicy — the gate: one decision per tool call of a crew thread
 * (CONCEPT §5 *The gate*, PRD §2.3 read-only crewmates). Pure: the caller
 * injects `realpath` and every fact about the turn.
 *
 * Crew sessions run in `dontAsk` with this gate as a total `PreToolUse` hook,
 * so anything not allowed here is denied. It prevents accidents; it is not a
 * security boundary — a shell on the dev service already carries its
 * `GIT_TOKEN`, and D6 is the boundary.
 *
 * - **Every crew thread:** `ToolSearch`, `TodoWrite`, the plan tools
 *   (`TaskCreate`, `TaskUpdate`, `TaskList`, `TaskGet`), the crew's own tools
 *   (`mcp__crew__*`), `Read` — and `Glob`/`Grep` with an explicit root — by
 *   realpath inside the code (`codeRoot`), and zcp's read-only tools.
 *   `zerops_workflow` for `status` only, and the lead's `describe-change` of
 *   its run's Draft on the Mate's copy of it; `zerops_verify` and
 *   `zerops_browser` only while this crewmate's work is shown on dev, or at
 *   any time on a pool container of the writer's own; a reader's browser
 *   on the own app of the writer whose task it reviews, and a reader's and the
 *   lead's on what landed, which the crew's pool containers run beside the copies.
 * - **Writers:** `Write`/`Edit`/`MultiEdit`/`NotebookEdit` only inside their
 *   own copy by realpath, never on another crewmate's `migrations:` paths, and
 *   in a design of the project, which is in no copy of the code: its own
 *   conversation's copy of the design, or the design's folder (`projectDesignsIn`).
 *   `Bash` as `zcp run <host> <command>` to their own host (zeropsio/zcp:
 *   docs/spec-mate.md §6.9a: a dev copy's commands run through `zcp run`, in
 *   a scope of their own, never under the container's SSH task limit), as an
 *   `ssh <host> <payload>` older project guidance still teaches, or as a plain
 *   command whose mount paths become the host's (`onTheHost`); a `zcp run <host>` that
 *   starts any command of a line is taken off (`withoutZcpRun`), as the line already
 *   runs on the host, where zcp is not installed, and one to another host is refused; a leading
 *   `cd <remoteRoot> &&` (or `;`) is dropped — the form the reloaded project
 *   guidance teaches — a payload changes only its copy or `/tmp` and names the
 *   rest of the service's tree only to read it (`laneEscape`), git runs only
 *   read-only subcommands, and the payload is rewritten to run through
 *   `zcp run` in the copy with `CREW_PORT`, the crewmate's `env:` and a timeout. A
 *   command already in exactly that form runs as it is, so a driver that
 *   cannot rewrite a call (Codex) runs it too. A claim or release turn also
 *   runs its one supervisor command exactly as its card names it; no other
 *   command drives the supervisor (`zcp-devsup`).
 *   The `zerops_dev_server` tool is closed to a crewmate in every turn.
 * - **Readers and the lead:** no `Write`, `Edit` or `Bash`. They read with their
 *   agent's own file tools, which reach this gate as `Read`, `Grep` and `Glob`;
 *   on Codex, which reads through commands, their plain commands run in its
 *   read-only sandbox and never reach this gate (`codexThreadProfile.ts`).
 * - **What a crewmate reads** is one rule for every agent (`crewReadable.ts`): the
 *   services' trees and the crewmates' copies under the Mate's tree, and the
 *   plain folders of the Mate's home, never a hidden entry of either or
 *   anything else (`/proc`, `/tmp`); a Codex reader's sandbox holds its commands
 *   to the same. Nor a `.git` internal. The one exception
 *   is Claude Code's saved output of a call in the caller's own session (`SAVED_OUTPUT`).
 *   A writer's commands run on its service, so a plain one that only reads in
 *   the Mate's home runs here (`decideHomeRead`).
 * - **Deny-all:** a crew thread without a live stint gets nothing it asks for.
 *
 * `zerops_deploy` is refused: previews by `sha=` are phase D.
 *
 * @module CrewPolicy
 */
import type { OwnPictures } from "./crewPictures.ts";
import type { CrewMemberKind } from "@t3tools/contracts";
import { KEPT_PICTURE_ID } from "@t3tools/shared/filePreview";
import {
  COPIES_FOLDER,
  copyFolderName,
  DESIGNS_FOLDER,
  projectDesignsIn,
} from "@t3tools/shared/design/format";

import { ZCP_CREW_READ_TOOLS } from "../../zcpReadOnlyTools.ts";
import { isOwnAddress, ownAddressesOf } from "../frameCheck.logic.ts";
import { shellQuote, zcpRunLine } from "../ZeropsWorkspaceAccess.ts";
import { keptPictureFile } from "../zcpPictures.ts";
import type { CrewLane } from "./CrewDefinition.ts";
import { crewReadClosed, inMateHome } from "./crewReadable.ts";
import {
  backToTreeCommand,
  backToTreeScript,
  type DevServerShape,
  showOnDevCommand,
  showOnDevScript,
} from "./crewShowOnDev.ts";

/** A crew turn's commands run at most this long in the crewmate's copy. */
export const CREW_PAYLOAD_TIMEOUT_SECONDS = 600;

/** The SPI's `ToolDecision` shape (`spi/threadToolPolicy.ts`). */
export type GateDecision =
  | { readonly kind: "allow"; readonly updatedInput?: Record<string, unknown> }
  | {
      readonly kind: "deny";
      readonly reason: string;
      /** The call may run once written the way `reason` gives: nothing was closed to the crewmate. */
      readonly rewrite?: true;
    };

export interface GateToolCall {
  readonly toolName: string;
  readonly input: unknown;
  /** The provider's session the call runs in; unknown for a driver whose gate is not told it. */
  readonly sessionId?: string;
  readonly toolUseId?: string;
}

/** Which shaped turn this is; `work` is every ordinary turn. */
export type GateTurn = "work" | "claim-start" | "claim-release";

interface CrewGateMember {
  /** The crew it sits in: with its handle, its seat (`crewLanes.ts`). */
  readonly crew: string;
  readonly handle: string;
  readonly kind: CrewMemberKind;
  /** A writer's copy; readers and the lead have none. */
  readonly lane?: CrewLane;
  readonly crewPort?: number;
  /**
   * A pool writer's: its copy's host is a container of its own, shared with no one, by its
   * private hostname (null while the crew does not know it).
   */
  readonly container?: string | null;
  /**
   * A reader's and the lead's: the writers' own apps its browser opens (`appsToLookAt`), the only
   * unlanded work it does.
   */
  readonly looksAt?: ReadonlyArray<string>;
  /**
   * A reader's and the lead's: the crew's pool containers. Each holds its writer's service with
   * what landed, on any port but the writer's crew port, where its copy's own app runs.
   */
  readonly landedOn?: ReadonlyArray<{
    readonly container: string;
    readonly crewPort: number | null;
  }>;
  /** A reader's and the lead's: the containers of the Mate's own copies of the run's Draft. */
  readonly draftOn?: ReadonlyArray<string>;
  /**
   * A reader's and the lead's: the Mate's own public origin, which names the project's public
   * addresses (`ownAddressesOf`), and the writers' crew ports, where a dev service answers with a
   * copy's own app.
   */
  readonly mateOrigin?: string;
  readonly crewPorts?: ReadonlyArray<number>;
  /** A reader's: the copy of the writer whose task it reviews, where that work not landed yet is. */
  readonly reviewsCopy?: string;
  /** A writer's conversation, whose own copies of the designs it draws in. */
  readonly conversation?: string;
  readonly env: Readonly<Record<string, string>>;
}

export interface LiveGateContext {
  readonly kind: "live";
  readonly member: CrewGateMember;
  /** Other crewmates' `migrations:` globs on this member's host, repo-relative. */
  readonly foreignMigrations: ReadonlyArray<string>;
  /**
   * The Mate's tree: the services' trees and the crewmates' copies in them. Its dot entries are not
   * code: the crew home, zcp's state, agents' settings.
   */
  readonly codeRoot: string;
  /** The home the Mate and its agents run in: its plain folders are the crew's to read (`crewReadable.ts`). */
  readonly home: string;
  /** The canonical path of an absolute, normalized path (symlinks resolved). */
  readonly realpath: (path: string) => string;
  /** What a folder holds, by name; nothing for one that cannot be read. */
  readonly entriesOf: (folder: string) => ReadonlyArray<string>;
  /** The zcp container's cwd, which relative paths resolve against. */
  readonly workspaceRoot: string;
  readonly turn: GateTurn;
  /** This crewmate holds the Show-on-dev claim on its host. */
  readonly holdsClaim: boolean;
  /** The declared dev server a shaped turn moves: its name, port, full command and cwd. */
  readonly devServer?: DevServerShape;
  readonly payloadTimeoutSeconds: number;
}

export type GateContext = LiveGateContext | { readonly kind: "deny-all" };

/** A POSIX path made absolute against `base`, with `.`, `..` and repeated slashes folded. */
const absolutePath = (base: string, path: string): string => {
  const segments: Array<string> = [];
  for (const segment of (path.startsWith("/") ? path : `${base}/${path}`).split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment);
  }
  return `/${segments.join("/")}`;
};

const ALWAYS_ALLOWED = new Set([
  "ToolSearch",
  "TodoWrite",
  "TaskCreate",
  "TaskUpdate",
  "TaskList",
  "TaskGet",
  // As an agent that searches by itself (Codex) does, with nothing here to ask.
  "WebSearch",
]);
export const ZEROPS_TOOL_PREFIX = "mcp__zerops__";
const CREW_TOOL_PREFIX = "mcp__crew__";

/**
 * The tools the gate below refuses a live crewmate whatever the call, by the names its driver
 * lists them under: Claude Code's built-ins outside `decideCrewTool`'s cases, and zcp's tools
 * (zcp `internal/tools/*.go`) outside `decideZerops`'s, `zerops_deploy` too. A live
 * crew thread leaves them out of what its model is sent (about 20k tokens a request). The
 * dev server stays listed: its refusal names the exact command of a claim turn. A zcp tool
 * added later stays listed and refused.
 */
const CREW_UNLISTED_TOOLS: ReadonlyArray<string> = [
  ...[
    "Agent",
    "AskUserQuestion",
    "CronCreate",
    "CronDelete",
    "CronList",
    "EnterWorktree",
    "ExitWorktree",
    "ListAgents",
    "Monitor",
    "PushNotification",
    "RemoteTrigger",
    "ReportFindings",
    "ScheduleWakeup",
    "Skill",
    "Workflow",
  ],
  ...[
    // A public link anyone may open: a crewmate nobody talks to never publishes one by itself.
    "artifact",
    "board_list",
    "board_propose",
    "box",
    "check_log",
    "delete",
    "deploy",
    "deploy_batch",
    "env",
    "import",
    "lease",
    "list_mates",
    "manage",
    "message_mate",
    "mirror",
    "mount",
    "origin",
    "process",
    "propose_create_service",
    "propose_env",
    "propose_mcp",
    "propose_release",
    "propose_reveal",
    "propose_service",
    "publish_page",
    "record_fact",
    "scale",
    "standup",
    "subdomain",
    "workspace_manifest",
  ].map((tool) => `${ZEROPS_TOOL_PREFIX}zerops_${tool}`),
];

/** Claude Code's tools that write files or run commands: the gate refuses them to all but writers. */
const WRITERS_TOOLS: ReadonlyArray<string> = ["Bash", "Edit", "NotebookEdit", "Write"];

/**
 * What a live crewmate's model is not sent. Claude Code offers Grep and Glob only to a session
 * without Bash, so a reader has a search only while Bash is among its unlisted tools.
 */
export const crewUnlistedTools = (kind: CrewMemberKind): ReadonlyArray<string> =>
  kind === "writer" ? CREW_UNLISTED_TOOLS : [...CREW_UNLISTED_TOOLS, ...WRITERS_TOOLS];

const allow: GateDecision = { kind: "allow" };
const deny = (reason: string): GateDecision => ({ kind: "deny", reason });
const askRewrite = (reason: string): GateDecision => ({ kind: "deny", reason, rewrite: true });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isWithin = (path: string, root: string): boolean =>
  path === root || path.startsWith(root.endsWith("/") ? root : `${root}/`);

const hasGitSegment = (path: string): boolean => path.split("/").includes(".git");

/** The lexical and the real path of a tool's path argument. */
const resolvePaths = (
  ctx: LiveGateContext,
  raw: unknown,
): { readonly lexical: string; readonly real: string } | undefined => {
  if (typeof raw !== "string" || raw.length === 0) return undefined;
  const lexical = absolutePath(ctx.workspaceRoot, raw);
  return { lexical, real: absolutePath("/", ctx.realpath(lexical)) };
};

/** Where a crewmate gets what is closed to it: every refusal and rule that says so says this. */
export const MATE_CAN =
  'Your Mate can: report blocked with crew_report and needs "mate", and name exactly what to read or do.';

const refusal = (ctx: LiveGateContext, path: string): string | undefined => {
  if (hasGitSegment(path)) return "git's internals are the engine's.";
  const { lane } = ctx.member;
  // What a writer's command left in /tmp is on its own service, where its commands reach it; any
  // other file there is on the Mate's machine.
  if (lane !== undefined && isWithin(path, "/tmp")) {
    return `${path} is closed to you here. A file your own command wrote is on your service: read a log there with a command (tail). For any other file: ${MATE_CAN}`;
  }
  const closed = crewReadClosed(path, ctx);
  if (closed === undefined) return undefined;
  return closed === "outside"
    ? `${path} is closed to you: you read inside a service's directory under ${ctx.codeRoot}/, or inside a folder of ${ctx.home}/ with no dot before its name. ${MATE_CAN}`
    : `${closed.hidden} is closed to you. ${MATE_CAN}`;
};

/**
 * Claude Code keeps a call's output too long for the conversation in its session's
 * `tool-results/` and tells the model to read it there: the one file of an agent's home a
 * crewmate reads, and only its own session's, as another's holds what someone else's calls printed.
 */
const SAVED_OUTPUT = /\/\.claude\/projects\/[^/]+\/([^/]+)\/tool-results\/[^/]+$/u;

const ownSavedOutput = (path: string, sessionId: string | undefined): boolean =>
  sessionId !== undefined && SAVED_OUTPUT.exec(path)?.[1] === sessionId;

/** The name every picture of a session's browser starts with; the rest is the call's and has no slash. */
const browserPictures = (sessionId: string): string => `/tmp/crew-browser-${sessionId}-`;

const ownBrowserPicture = (path: string, sessionId: string | undefined): boolean =>
  sessionId !== undefined &&
  path.startsWith(browserPictures(sessionId)) &&
  /^[^/]+\.png$/u.test(path.slice(browserPictures(sessionId).length));

/**
 * The browser keeps a `screenshot` command that names no file in one folder for every agent of the
 * Mate, so the gate names the file: its own session's crewmate can then read it, and nobody else's.
 */
const withOwnPictures = (args: Record<string, unknown>, call: GateToolCall): GateDecision => {
  const { sessionId, toolUseId } = call;
  if (sessionId === undefined || toolUseId === undefined || !Array.isArray(args.commands)) {
    return allow;
  }
  let named = false;
  const commands = args.commands.map((command: unknown, index) => {
    if (!Array.isArray(command) || command[0] !== "screenshot") return command;
    if (!command.slice(1).every((word) => String(word).startsWith("-"))) return command;
    named = true;
    return [...command, `${browserPictures(sessionId)}${toolUseId}-${index}.png`];
  });
  return named ? { kind: "allow", updatedInput: { ...args, commands } } : allow;
};

const decideRead = (
  ctx: LiveGateContext,
  raw: unknown,
  sessionId: string | undefined,
): GateDecision => {
  const paths = resolvePaths(ctx, raw);
  if (!paths) return askRewrite("Give the file's absolute path.");
  if (ownSavedOutput(paths.lexical, sessionId) && ownSavedOutput(paths.real, sessionId)) {
    return allow;
  }
  if (ownBrowserPicture(paths.lexical, sessionId) && ownBrowserPicture(paths.real, sessionId)) {
    return allow;
  }
  const refused = refusal(ctx, paths.lexical) ?? refusal(ctx, paths.real);
  return refused ? deny(refused) : allow;
};

/**
 * A path as a builder's commands see it, from `at` (its copy's root) or by the name it has on the
 * copy's service, as the Mate's machine has it mounted.
 */
const asMounted = (lane: CrewLane, named: string, at = lane.mountDir): string =>
  isWithin(named, lane.remoteDir)
    ? `${lane.mountDir}${named.slice(lane.remoteDir.length)}`
    : named.startsWith("/")
      ? named
      : `${at}/${named}`;

/** That path where it stays inside the builder's copy, through a link too, or nothing. */
const inCopyPath = (
  ctx: LiveGateContext,
  lane: CrewLane,
  named: string,
  at?: string,
): string | undefined => {
  const path = absolutePath("/", asMounted(lane, named, at));
  return isWithin(path, lane.mountDir) && isWithin(ctx.realpath(path), ctx.realpath(lane.mountDir))
    ? path
    : undefined;
};

/**
 * A picture a crewmate's browser kept, where the gate had it kept or where Claude Code saves what a
 * call showed: the path holds that session's id, which nobody else is told.
 */
const ownShot = (path: string): boolean =>
  /^\/tmp\/crew-browser-[^/]+\.png$/u.test(path) || SAVED_OUTPUT.test(path);

/**
 * The file a crewmate names to show with its words: one it may read itself, or a picture its own
 * browser kept, also by the name the browser gave it (`shot-3`), where it is one of those its own
 * calls took or it was given (`own`): zcp keeps every chat's under such names. A builder names a file of its copy as its commands see it, from the copy's root or
 * by the path it has on the copy's service.
 */
export const crewmateShows = (
  ctx: GateContext,
  named: string,
  own: OwnPictures,
): { readonly path: string } | { readonly refused: string } => {
  if (ctx.kind === "deny-all") return { refused: "This crew conversation is retired." };
  const given = own.given.get(named);
  if (given !== undefined) return { path: given };
  const names = [...own.given.keys()].join(", ");
  const yours = names === "" ? "" : ` You were given ${names}.`;
  if (KEPT_PICTURE_ID.test(named)) {
    const shot = own.shots.has(named) ? keptPictureFile(ctx.codeRoot, named) : null;
    return shot === null
      ? {
          refused: `${named} is no picture your own browser took or you were given: name one that is, or a file.${yours}`,
        }
      : { path: shot };
  }
  const { lane } = ctx.member;
  // A bare name is a file only where one works in a folder of its own: a builder in its copy.
  if (lane === undefined && !named.includes("/")) {
    return {
      refused: `${named} is no picture you were given: name one that is, or a file by its absolute path.${yours}`,
    };
  }
  const paths = resolvePaths(
    ctx,
    lane === undefined || named === "" ? named : asMounted(lane, named),
  );
  if (paths === undefined) return { refused: "Give the picture's absolute path." };
  if (ownShot(paths.lexical) && ownShot(paths.real)) return { path: paths.real };
  const closed = refusal(ctx, paths.lexical) ?? refusal(ctx, paths.real);
  return closed === undefined ? { path: paths.real } : { refused: closed };
};

/** A search root must be given, inside a service's directory. */
const decideSearch = (
  ctx: LiveGateContext,
  raw: unknown,
  sessionId: string | undefined,
): GateDecision =>
  resolvePaths(ctx, raw) === undefined
    ? askRewrite("Give a path to search in, inside a service's directory.")
    : decideRead(ctx, raw, sessionId);

/**
 * Claude Code's Glob takes an absolute pattern's own folder as the root and ignores `path`, so that
 * folder, the part before the first wildcard, is judged as a root too.
 */
const decideGlob = (
  ctx: LiveGateContext,
  args: Record<string, unknown>,
  sessionId: string | undefined,
): GateDecision => {
  const { path, pattern } = args;
  const root = decideSearch(ctx, path, sessionId);
  if (root.kind === "deny" || typeof pattern !== "string" || typeof path !== "string") return root;
  if (hasGitSegment(pattern)) return deny("git's internals are the engine's.");
  const literal = /^[^*?[{\\]*/u.exec(pattern)![0];
  const prefix = literal === pattern ? literal : literal.slice(0, literal.lastIndexOf("/") + 1);
  if (!prefix) return root;
  return decideRead(ctx, prefix.startsWith("/") ? prefix : `${path}/${prefix}`, sessionId);
};

const globPattern = (glob: string): RegExp => {
  let source = "";
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index]!;
    if (char === "*" && glob[index + 1] === "*") {
      const slash = glob[index + 2] === "/";
      source += slash ? "(?:.*/)?" : ".*";
      index += slash ? 2 : 1;
    } else if (char === "*") source += "[^/]*";
    else if (char === "?") source += "[^/]";
    else source += char.replace(/[.+^${}()|[\]\\]/gu, "\\$&");
  }
  return new RegExp(`^${source}$`, "u");
};

/** A glob matches a path, or a directory the path lies under. */
const matchesGlob = (relative: string, glob: string): boolean => {
  const pattern = globPattern(glob.replace(/\/+$/u, ""));
  const segments = relative.split("/");
  return segments.some((_, index) => pattern.test(segments.slice(0, index + 1).join("/")));
};

const decideWrite = (ctx: LiveGateContext, raw: unknown): GateDecision => {
  const { lane } = ctx.member;
  if (ctx.member.kind !== "writer" || lane === undefined) {
    return deny("A read-only crewmate never changes files.");
  }
  const paths = resolvePaths(ctx, raw);
  if (!paths) return askRewrite("Give the file's absolute path.");
  // A design is the project's and in no copy of the code: a builder draws in its conversation's own
  // copy of it, or in the design's folder for one nobody named yet, both of which the server saves.
  const { designs } = projectDesignsIn(ctx.codeRoot);
  const { conversation } = ctx.member;
  const inside = (root: string, path: string) =>
    path.startsWith(`${root}/`) && path.slice(root.length + 1).includes("/");
  const drawn = (path: string) =>
    inside(designs, path) ||
    (conversation !== undefined &&
      inside(
        `${designs.slice(0, -DESIGNS_FOLDER.length)}${COPIES_FOLDER}/${copyFolderName(conversation)}/${DESIGNS_FOLDER}`,
        path,
      ));
  if (drawn(paths.lexical) && drawn(paths.real))
    return hasGitSegment(paths.real) ? deny("git's internals are the engine's.") : allow;
  // These tools write on the zcp container: a scratch file for the host is a command's to write.
  if (!isWithin(paths.lexical, lane.mountDir) || !isWithin(paths.real, lane.mountDir)) {
    return deny(
      `Change files only in your copy of the code, ${lane.mountDir}/. A scratch file goes in /tmp on ${lane.host}, written by a command there.`,
    );
  }
  const refused = refusal(ctx, paths.lexical) ?? refusal(ctx, paths.real);
  if (refused) return deny(refused);
  const relative = paths.real.slice(lane.mountDir.length + 1);
  const owned = ctx.foreignMigrations.find((glob) => matchesGlob(relative, glob));
  return owned ? deny(`${relative} is under ${owned}, which another crewmate owns.`) : allow;
};

/**
 * Split a command into words the way the zcp container's shell would, or
 * undefined when it is more than plain words: an operator, a redirection, an
 * unquoted expansion or glob. Inside double quotes `$` and backticks stay
 * literal — the rewritten command single-quotes the payload, so they expand on
 * the service, in the copy.
 */
const shellWords = (command: string): ReadonlyArray<string> | undefined => {
  const words: Array<string> = [];
  let current = "";
  let inWord = false;
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index]!;
    if (char === "'") {
      const end = command.indexOf("'", index + 1);
      if (end < 0) return undefined;
      current += command.slice(index + 1, end);
      index = end;
      inWord = true;
    } else if (char === '"') {
      index += 1;
      while (index < command.length && command[index] !== '"') {
        if (command[index] === "\\" && '$`"\\\n'.includes(command[index + 1] ?? "")) index += 1;
        current += command[index];
        index += 1;
      }
      if (index >= command.length) return undefined;
      inWord = true;
    } else if (char === "\\") {
      if (index + 1 >= command.length) return undefined;
      index += 1;
      current += command[index];
      inWord = true;
    } else if (/\s/u.test(char)) {
      if (inWord) words.push(current);
      current = "";
      inWord = false;
    } else if (";&|<>()`$*?[]{}~#!".includes(char)) {
      return undefined;
    } else {
      current += char;
      inWord = true;
    }
  }
  if (inWord) words.push(current);
  return words;
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** Characters that end a path inside a payload. */
const PATH_END = `\\s'";&|()<>`;

/** Git subcommands that only read. */
const GIT_READ_ONLY = new Set([
  "status",
  "log",
  "diff",
  "show",
  "blame",
  "grep",
  "ls-files",
  "ls-tree",
  "rev-parse",
  "rev-list",
  "describe",
  "shortlog",
  "cat-file",
  "merge-base",
  "name-rev",
  "for-each-ref",
  "show-ref",
  "check-ignore",
  "version",
  "help",
]);
/**
 * Subcommands that read in their listing forms and write in the others. `branch` lists with no
 * word but options, or with an option that makes it a listing; `remote` and `stash` read by their
 * first word, and `remote` alone lists too.
 */
const GIT_LISTINGS: Readonly<
  Record<
    string,
    | { readonly lists: RegExp; readonly writes: RegExp }
    | { readonly first: RegExp; readonly bare: boolean }
  >
> = {
  branch: {
    lists:
      /^(?:-l|--list|-a|--all|-r|--remotes|--contains|--no-contains|--merged|--no-merged|--points-at)(?:=|$)/u,
    writes:
      /^(?:-[dDmMcCfu]|--delete|--move|--copy|--force|--set-upstream-to|--unset-upstream|--edit-description|--track|--no-track)(?:=|$)/u,
  },
  remote: { first: /^(?:-v|--verbose|show|get-url)$/u, bare: true },
  stash: { first: /^(?:list|show)$/u, bare: false },
};
/** Global options that change nothing about where or how git writes. */
const GIT_HARMLESS_OPTIONS = new Set([
  "--no-pager",
  "-P",
  "--no-optional-locks",
  "--literal-pathspecs",
]);

/** Whether `git <subcommand> <args>` only reads. */
const gitReads = (subcommand: string, args: ReadonlyArray<string>): boolean => {
  if (GIT_READ_ONLY.has(subcommand)) return true;
  // An archive goes to standard output, unless told a file or another repository.
  if (subcommand === "archive") {
    return !args.some((arg) => /^(?:-o|--output|--remote|--exec)/u.test(arg));
  }
  const forms = GIT_LISTINGS[subcommand];
  if (forms === undefined) return false;
  if ("first" in forms) return args.length === 0 ? forms.bare : forms.first.test(args[0]!);
  if (args.some((arg) => forms.writes.test(arg))) return false;
  return args.every((arg) => arg.startsWith("-")) || args.some((arg) => forms.lists.test(arg));
};

/** The first git invocation in a payload that is not read-only, if any. */
const gitRefusal = (payload: string, lane: CrewLane): string | undefined => {
  for (const match of payload.matchAll(/(?:^|[\s;&|(`'"])git(?=\s|$)/gu)) {
    if (/(?:^|[\s;&|(`'"])zcp$/u.test(payload.slice(0, match.index))) {
      return "zcp git does not run here: your commands already run in your copy, so read its history with plain git (git log, git show).";
    }
    const rest = payload.slice(match.index + match[0].length).split(/[;&|()\n]/u)[0] ?? "";
    const tokens = rest
      .trim()
      .split(/\s+/u)
      .filter((token) => token.length > 0)
      .map((token) => token.replace(/^['"]|['"]$/gu, ""));
    let index = 0;
    while (GIT_HARMLESS_OPTIONS.has(tokens[index] ?? "") || tokens[index] === "-C") {
      if (tokens[index] === "-C") {
        const directory = tokens[index + 1] ?? "";
        if (!isWithin(absolutePath(lane.remoteDir, directory), lane.remoteDir)) {
          return `git runs in your copy already: leave out -C; your copy's git already holds the tree's branches (git log <branch>, git log --all).`;
        }
        index += 1;
      }
      index += 1;
    }
    const subcommand = tokens[index];
    if (subcommand === undefined || subcommand === "--version" || subcommand === "--help") continue;
    if (subcommand.startsWith("-"))
      return `git ${subcommand} changes how git runs, which is the engine's.`;
    if (!gitReads(subcommand, tokens.slice(index + 1))) {
      return `This git ${subcommand} writes, and git is the engine's: it commits your files at the end of every turn, so move and delete them with mv and rm. Read with status, log, diff, show, branch -a or remote -v.`;
    }
  }
  return undefined;
};

/** Shells: a here-document fed to one is commands, not a file's content. */
const SHELLS = new Set(["sh", "bash", "dash", "zsh", "ksh", "ash"]);

/** Words that run the command after them: the program is the word they lead to. */
const WRAPPERS = new Set(["sudo", "nohup", "time", "env", "nice", "command", "exec"]);

/**
 * Programs that only read the paths they are given: a path in the service's tree outside the copy
 * is theirs to name. Git is here for its paths; `gitRefusal` holds its subcommands.
 */
const READ_PROGRAMS = new Set([
  "ls",
  "cat",
  "head",
  "tail",
  "less",
  "grep",
  "egrep",
  "fgrep",
  "rg",
  "find",
  "wc",
  "stat",
  "file",
  "du",
  "tree",
  "diff",
  "cmp",
  "sort",
  "uniq",
  "cut",
  "tr",
  "jq",
  "sed",
  "awk",
  "realpath",
  "readlink",
  "basename",
  "dirname",
  "test",
  "[",
  "echo",
  "printf",
  "md5sum",
  "sha256sum",
  "nl",
  "git",
]);

/** The options that turn a reading program into a writing one. */
const WRITING_OPTIONS: Readonly<Record<string, RegExp>> = {
  sed: /^(?:-[a-zA-Z]*i|--in-place)/u,
  find: /^-(?:delete|exec|execdir|ok|okdir|fprint|fprint0|fprintf|fls)$/u,
  sort: /^(?:-o|--output)/u,
};

/** One word of a command, its quotes taken off; `redirect` when it is a `>` or `<` target. */
interface CommandWord {
  readonly text: string;
  readonly redirect?: ">" | "<";
}

/**
 * A payload's here-document bodies taken out, unless a shell reads them: a body is a file's content
 * (a script, a stylesheet, an import line), so a `..` or a path in it is not one the shell follows.
 */
const withoutHereDocuments = (payload: string): string => {
  const lines = payload.split("\n");
  const kept: Array<string> = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    kept.push(line);
    for (const match of line.matchAll(/(?<!<)<<(-?)\s*(['"]?)([A-Za-z_][\w-]*)\2/gu)) {
      const before =
        line
          .slice(0, match.index)
          .split(/[;&|()]/u)
          .at(-1) ?? "";
      const program = programOf(before.trim().split(/\s+/u));
      const strip = match[1] === "-";
      let end = index + 1;
      while (end < lines.length) {
        const body = strip ? lines[end]!.replace(/^\t+/u, "") : lines[end]!;
        if (body === match[3]) break;
        end += 1;
      }
      if (SHELLS.has(program)) continue;
      index = end;
      if (end < lines.length) kept.push(lines[end]!);
    }
  }
  return kept.join("\n");
};

/** The program a command's words run: past `NAME=value` assignments and wrappers. */
const programOf = (words: ReadonlyArray<string>): string => {
  let index = 0;
  while (index < words.length) {
    const word = words[index]!;
    if (/^[A-Za-z_]\w*=/u.test(word) || WRAPPERS.has(word)) index += 1;
    else if (word === "timeout") {
      index += 1;
      while (words[index]?.startsWith("-")) index += 1;
      index += 1;
    } else break;
  }
  return (words[index] ?? "").split("/").at(-1) ?? "";
};

/**
 * A payload as the shell would run it: its commands in order, each as its words. Unquoted
 * `;`, `&`, `|`, a newline, a parenthesis, a backtick and `$(` end a command; `>` and `<` mark the
 * next word as their target (a file descriptor before them is dropped, `>&1` names none).
 */
const payloadCommands = (payload: string): ReadonlyArray<ReadonlyArray<CommandWord>> => {
  const commands: Array<Array<CommandWord>> = [];
  let words: Array<CommandWord> = [];
  let current = "";
  let inWord = false;
  let redirect: CommandWord["redirect"];
  const endWord = () => {
    if (inWord) {
      if (redirect === undefined && /^\d+$/u.test(current) && /^[<>]/u.test(rest())) {
        // A file descriptor (`2>`): not a word of its own.
      } else if (!(redirect !== undefined && current.startsWith("&"))) {
        words.push(redirect === undefined ? { text: current } : { text: current, redirect });
        redirect = undefined;
      }
    }
    current = "";
    inWord = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) commands.push(words);
    words = [];
    redirect = undefined;
  };
  let index = 0;
  const rest = () => payload.slice(index);
  for (; index < payload.length; index += 1) {
    const char = payload[index]!;
    if (char === "'") {
      const end = payload.indexOf("'", index + 1);
      current += payload.slice(index + 1, end < 0 ? undefined : end);
      index = end < 0 ? payload.length : end;
      inWord = true;
    } else if (char === '"') {
      index += 1;
      while (index < payload.length && payload[index] !== '"') {
        if (payload[index] === "\\" && '$`"\\\n'.includes(payload[index + 1] ?? "")) index += 1;
        current += payload[index] ?? "";
        index += 1;
      }
      inWord = true;
    } else if (char === "\\") {
      index += 1;
      current += payload[index] ?? "";
      inWord = true;
    } else if (char === "$" && payload[index + 1] === "(") {
      endCommand();
      index += 1;
    } else if (";&|()`\n".includes(char)) {
      endCommand();
    } else if (char === ">" || char === "<") {
      endWord();
      while (payload[index + 1] === char) index += 1;
      redirect = char;
    } else if (/\s/u.test(char)) {
      endWord();
    } else {
      current += char;
      inWord = true;
    }
  }
  endCommand();
  return commands;
};

/** The paths a word names: absolute ones, and relative ones that climb with `..`. */
const namedPaths = (word: string): ReadonlyArray<string> =>
  word
    .split(/[=:,()<>"'`{}[\];]/u)
    .filter((piece) => piece.startsWith("/") || /(?:^|\/)\.\.(?:\/|$)/u.test(piece));

/**
 * The words by which a search leaves `.git` out: `--exclude-dir=.git`, `! -path './.git/*'`,
 * `-name .git -prune -o`. They name Git's folder and touch nothing in it.
 */
const LEAVES_GIT_OUT = (() => {
  const git = String.raw`(["']?)(?:\*/|\./)?\.git(?:/\*{0,2})?`;
  const test = String.raw`-(?:name|path|wholename)\s+`;
  const end = `(?=$|[${PATH_END}])`;
  return new RegExp(
    [
      String.raw`--exclude(?:-dir)?(?:=|\s+)${git}\1${end}`,
      String.raw`(?:\\?!|-not)\s+${test}${git}\2${end}`,
      String.raw`${test}${git}\3\s+-prune\s+-o${end}`,
    ]
      .map((form) => String.raw`(?<=^|[\s'"(])${form}`)
      .join("|"),
    "gu",
  );
})();

/**
 * Why a payload reaches outside the crewmate's copy, if it does. A command starts in the copy and a
 * `cd` moves it, within the copy or `/tmp` only. A path that resolves into the service's tree outside
 * the copy is named only to read it: by a reading program, never as a `>` target; elsewhere (`/tmp`,
 * the system) a path is the host's own.
 */
const laneEscape = (payload: string, lane: CrewLane): string | undefined => {
  const inCopyOrTmp = (path: string) => isWithin(path, lane.remoteDir) || isWithin(path, "/tmp");
  let cwd = lane.remoteDir;
  for (const words of payloadCommands(payload)) {
    const plain = words.filter((word) => word.redirect === undefined).map((word) => word.text);
    const program = programOf(plain);
    if (program === "cd" || program === "pushd") {
      const target = plain.slice(plain.indexOf(program) + 1).find((word) => word !== "--") ?? "";
      if (target === "" || /^[~$-]/u.test(target) || !inCopyOrTmp(absolutePath(cwd, target))) {
        return "cd only within your copy or /tmp: your commands already start in your copy, so name its files by their path inside it.";
      }
      cwd = absolutePath(cwd, target);
      continue;
    }
    const writes =
      !READ_PROGRAMS.has(program) ||
      plain.some((word) => WRITING_OPTIONS[program]?.test(word) === true);
    for (const word of words) {
      for (const named of namedPaths(word.text)) {
        const path = absolutePath(cwd, named);
        if (isWithin(path, lane.remoteDir) || !isWithin(path, lane.remoteRoot)) continue;
        if (writes || word.redirect === ">") {
          return `${path} is outside your copy: there you only read (ls, cat, grep, find, git log). Your commands start in your copy, so name its files by their path inside it; change files only there or in /tmp.`;
        }
      }
    }
  }
  const named = payload.replace(LEAVES_GIT_OUT, " ");
  if (new RegExp(`(?:^|[${PATH_END}=:/])\\.git(?=/|$|[${PATH_END}])`, "u").test(named)) {
    return "git's internals are the engine's.";
  }
  return undefined;
};

/** Programs that find processes by a pattern or a name. */
const PROCESS_FINDERS = new Set(["pgrep", "pidof"]);

/**
 * A kill by pattern, if the payload has one: `pkill -f` and `killall`, or a `kill` fed by what
 * `pgrep` finds (`kill $(pgrep …)`, `pgrep … | xargs kill`). A pattern also matches the shell
 * whose command line holds it, and other people's processes on a shared service.
 */
const killRefusal = (payload: string): string | undefined => {
  const programs = payloadCommands(payload).map((words) => {
    const texts = words.map((word) => word.text);
    const program = programOf(texts);
    return program === "xargs" && texts.includes("kill") ? "kill" : program;
  });
  const byPattern =
    programs.includes("pkill") ||
    programs.includes("killall") ||
    (programs.includes("kill") && programs.some((program) => PROCESS_FINDERS.has(program)));
  return byPattern
    ? "pkill, killall and a kill of what pgrep finds match by pattern: the pattern also matches the shell running them, and other people's processes on a shared service. Note a process's PID when you start it (… & echo $!) and stop it with kill <pid>."
    : undefined;
};

/** Single-quoted for sh whatever it holds, so a payload has one lane form. */
const singleQuoted = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;

/**
 * What goes ahead of a crewmate's own `NODE_OPTIONS`: the options `zcp run` set, its heap among
 * them, unless the crewmate sets the heap. The crew's check gives the heap beside `env:` too.
 */
const besideZcpHeap = (value: string): string =>
  /max[-_](?:old[-_]space|heap)[-_]size/u.test(value) ? "" : '"${NODE_OPTIONS:+$NODE_OPTIONS }"';

/** What runs on the host ahead of a payload: into the copy, the port and env, the timeout. */
const laneRunPrefix = (ctx: LiveGateContext, lane: CrewLane): string =>
  [
    `cd ${shellQuote(lane.remoteDir)} &&`,
    ...(ctx.member.crewPort === undefined ? [] : [`CREW_PORT=${ctx.member.crewPort}`]),
    ...Object.entries(ctx.member.env).map(
      ([name, value]) =>
        `${name}=${name === "NODE_OPTIONS" ? besideZcpHeap(value) : ""}${shellQuote(value)}`,
    ),
    `timeout ${ctx.payloadTimeoutSeconds} sh -c`,
  ].join(" ");

/**
 * A plain command as its payload: the model wrote it as if it ran here, so the paths it names
 * through the zcp container's mount become the host's own (`/var/www/<host>/…` → `/var/www/…`).
 */
const onTheHost = (command: string, lane: CrewLane): string =>
  command.replace(
    new RegExp(`${escapeRegExp(lane.mountRoot)}(?=/|$|[${PATH_END}])`, "gu"),
    lane.remoteRoot,
  );

/**
 * What may stand ahead of a command and leaves the next word its start: a shell keyword, a word that
 * runs the command after it (`WRAPPERS`, `timeout` with its options and time) or an assignment.
 */
const BEFORE_A_COMMAND =
  /^(?:(?:if|then|elif|else|do|while|until|!|\{|sudo|nohup|time|env|nice|command|exec|setsid)(?=\s)|timeout(?:[ \t]+-(?:[ks][ \t]+\S+|\S+))*[ \t]+[\d.]+[smhd]?(?=\s)|[A-Za-z_]\w*=[^\s;&|()<>'"`$\\]*(?=[ \t]))/u;

/** Where the here-documents opened on a line ending at `newline` end: their last tag's line end. */
const afterHereDocuments = (
  text: string,
  newline: number,
  opened: ReadonlyArray<{ readonly tag: string; readonly tabs: boolean }>,
): number => {
  let at = newline;
  for (const { tag, tabs } of opened) {
    for (;;) {
      const end = text.indexOf("\n", at + 1);
      const line = text.slice(at + 1, end < 0 ? text.length : end);
      if (end < 0) return text.length;
      at = end;
      if ((tabs ? line.replace(/^\t+/u, "") : line) === tag) break;
    }
  }
  return at;
};

/**
 * A command with each `zcp run <host> [--]` that starts one of its commands taken off, in a loop, a
 * condition or behind a `timeout` too, and each `zcp git <host>` made plain `git`: zcp's guidance
 * teaches those forms, and a payload already runs on the host in the copy, where zcp refuses them.
 * Refused when one names another host, an option before the host or no command. Quoted text is left as it is, and so is a
 * here-document that no shell reads: it is a file's content.
 */
const withoutZcpRun = (command: string, lane: CrewLane): string | "refused" => {
  let text = command;
  let atStart = true;
  let segment = 0;
  let opened: Array<{ readonly tag: string; readonly tabs: boolean }> = [];
  for (let index = 0; index < text.length; index += 1) {
    if (atStart) {
      const ahead = BEFORE_A_COMMAND.exec(text.slice(index));
      if (ahead !== null) {
        index += ahead[0].length - 1;
        continue;
      }
    }
    if (atStart && /^zcp[ \t]+(?:run|git)(?=\s|$|[;&|)])/u.test(text.slice(index))) {
      const run =
        /^zcp[ \t]+(run|git)[ \t]+([^\s;&|()<>'"`$\\]+)(?:[ \t]+--)?[ \t]+(?=[^\s;&|)])/u.exec(
          text.slice(index),
        );
      if (run === null || run[2] !== lane.host) return "refused";
      const git = run[1] === "git" ? "git " : "";
      text = text.slice(0, index) + git + text.slice(index + run[0].length);
    }
    const char = text[index]!;
    if (char === "<") {
      const here = /^<<(-?)[ \t]*(['"]?)([A-Za-z_][\w-]*)\2/u.exec(text.slice(index));
      const program = programOf(text.slice(segment, index).trim().split(/\s+/u));
      if (here !== null && !SHELLS.has(program)) {
        opened.push({ tag: here[3]!, tabs: here[1] === "-" });
      }
      // Past the operator whole: `<<<` opens nothing, and a quoted tag is no quoted text.
      index += here === null ? /^<+/u.exec(text.slice(index))![0].length - 1 : here[0].length - 1;
      atStart = false;
      continue;
    }
    if (char === "'") {
      const end = text.indexOf("'", index + 1);
      index = end < 0 ? text.length : end;
      atStart = false;
    } else if (char === '"') {
      index += 1;
      while (index < text.length && text[index] !== '"') index += text[index] === "\\" ? 2 : 1;
      atStart = false;
    } else if (char === "\\") {
      index += 1;
      atStart = false;
    } else if (char === "$" && text[index + 1] === "(") {
      index += 1;
      atStart = true;
      segment = index + 1;
    } else if (";&|(`\n".includes(char)) {
      if (char === "\n" && opened.length > 0) {
        index = afterHereDocuments(text, index, opened);
        opened = [];
      }
      atStart = true;
      segment = index + 1;
    } else if (!/\s/u.test(char)) {
      atStart = false;
    }
  }
  return text;
};

/** A payload's lane form: the one command the gate runs for it. */
const laneCommand = (ctx: LiveGateContext, lane: CrewLane, payload: string): string =>
  zcpRunLine(lane.host, `${laneRunPrefix(ctx, lane)} ${singleQuoted(payload)}`);

/** The payload of a command that is already its lane form, byte for byte: `rest` follows its host. */
const lanePayload = (
  ctx: LiveGateContext,
  lane: CrewLane,
  command: string,
  rest: ReadonlyArray<string>,
): string | undefined => {
  const prefix = `${laneRunPrefix(ctx, lane)} `;
  const inner = rest[2];
  if (rest.length !== 3 || rest[0] !== "sh" || rest[1] !== "-c") return undefined;
  if (inner === undefined || !inner.startsWith(prefix)) return undefined;
  const payload = shellWords(inner.slice(prefix.length));
  return payload?.length === 1 && laneCommand(ctx, lane, payload[0]!) === command
    ? payload[0]
    : undefined;
};

/**
 * A writer's lane form as a rule, for a driver that cannot rewrite a call:
 * its commands run only when they are already that form. None for a
 * crewmate that runs no commands.
 */
export const crewExactCommandRule = (ctx: GateContext): string | undefined => {
  if (ctx.kind !== "live") return undefined;
  const { lane } = ctx.member;
  if (ctx.member.kind !== "writer" || lane === undefined) return undefined;
  const claim = claimTurnCommand(ctx, lane);
  return [
    "# Commands",
    "",
    "Your commands run only exactly as written here, whatever the crew rules say; any other form is refused. Write each one as:",
    "",
    laneCommand(ctx, lane, "<command>"),
    "",
    "with your command in place of <command>, using double quotes, never single quotes, inside it. For example:",
    "",
    laneCommand(ctx, lane, "npm run build"),
    "",
    "A command for the person's own computer is one line by itself, from a folder of your copy by its whole path, with single quotes around every word that holds more than letters, digits and ./-:",
    "",
    `cd ${shellQuote(lane.mountDir)} && computer run --as 'Building the app' 'npm run build'`,
    "",
    "A file your Mate names to you in its own home is on its machine, not on your service: read it with one plain command by itself (cat, head, tail, grep, ls) and its whole path:",
    "",
    `cat ${ctx.home}/shared/notes.md`,
    "",
    // The card's one command is the same rule's (`claimTurnPayload`): the gate takes it as written.
    claim === undefined
      ? "One exception: a turn that shows your work on dev, or gives the dev service back, runs the one command its card names, exactly as the card writes it."
      : `This turn is the exception: run exactly the one command its card names:\n\n${claim}`,
  ].join("\n");
};

/** The one supervisor command a claim or release turn runs on the dev service. */
const claimTurnCommand = (ctx: LiveGateContext, lane: CrewLane): string | undefined => {
  if (ctx.devServer === undefined) return undefined;
  if (ctx.turn === "claim-start") {
    return showOnDevCommand(lane.host, ctx.member, ctx.devServer);
  }
  if (ctx.turn === "claim-release") {
    return backToTreeCommand(lane.host, ctx.member, ctx.devServer);
  }
  return undefined;
};

/**
 * What that command runs on the dev service: the card's command (`claimTurnCommand`) is it under
 * `zcp run <host>`, and the gate takes it however it is wrapped: as the card writes it, as the lane
 * form, or as a plain command.
 */
const claimTurnPayload = (ctx: LiveGateContext): string | undefined => {
  if (ctx.devServer === undefined) return undefined;
  if (ctx.turn === "claim-start") return showOnDevScript(ctx.member, ctx.devServer);
  if (ctx.turn === "claim-release") return backToTreeScript(ctx.member, ctx.devServer);
  return undefined;
};

/**
 * What a command addressed to a host runs there: `zcp run <host> <words>`, where a lone
 * `sh -c '<line>'` is its line and other words keep their quoting, or `ssh <host> <words>`, which
 * joins them with spaces as ssh does. None for a plain command, a `zcp run` line with operators
 * included; refused for another host, an option before the host, no command, or an ssh word the
 * parse cannot read.
 */
const addressedPayload = (
  command: string,
  lane: CrewLane,
): { readonly payload: string; readonly rest?: ReadonlyArray<string> } | "refused" | undefined => {
  const zcp = /^\s*zcp\s+run(?:\s|$)/u.test(command);
  if (!zcp && !/^\s*ssh(?:\s|$)/u.test(command)) return undefined;
  const words = shellWords(command);
  // A zcp run line of more than plain words is a plain command: `withoutZcpRun` takes its runs off.
  if (zcp && words === undefined) return undefined;
  if (words === undefined || words[zcp ? 2 : 1] !== lane.host) return "refused";
  if (!zcp) return words.length < 3 ? "refused" : { payload: words.slice(2).join(" ") };
  const rest = words[3] === "--" ? words.slice(4) : words.slice(3);
  if (rest.length === 0) return "refused";
  const line = rest.length === 3 && SHELLS.has(rest[0]!) && rest[1] === "-c" ? rest[2] : undefined;
  return { payload: line ?? rest.map(shellQuote).join(" "), rest };
};

/**
 * What a builder may do on the person's own computer: send its folder there, run in it and bring
 * files back. An app on the person's screen, and the connection itself, are the Mate's.
 */
const COMPUTER_WORDS: ReadonlySet<string> = new Set([
  "help",
  "status",
  "copy",
  "run",
  "get",
  "list",
  "runs",
  "wait",
  "stop",
]);

const COMPUTER_FORM =
  "Run it from a folder of your copy, as one command by itself: cd <folder> && computer <word> …, with the whole line for that computer in single quotes: computer run --as \"Measuring the menu\" 'node measure.mjs | tail -40'. What follows it here goes in a command of its own.";

/** Whether a command is the Mate's `computer`, as one runs it: by itself, or in a folder first. */
const COMPUTER_COMMAND = /^\s*(?:cd\s+(\S+|'[^']*'|"[^"]*")\s*&&\s*)?computer(\s[\s\S]*)?$/u;

/**
 * A builder's command for the person's computer. It runs on the Mate's machine, which no other
 * command of a crewmate's does, so it goes as plain words, each quoted anew: nothing in it is the
 * Mate's shell's to act on. It works on the folder it stands in, so it stands in the builder's copy,
 * and brings files back only there.
 */
const decideComputer = (
  ctx: LiveGateContext,
  lane: CrewLane,
  [command, folder = ".", line = ""]: ReadonlyArray<string | undefined>,
  args: Record<string, unknown>,
): GateDecision => {
  const call = shellWords(line);
  const at = inCopyPath(ctx, lane, shellWords(folder)?.[0] ?? "/");
  if (call === undefined || at === undefined) return askRewrite(COMPUTER_FORM);
  const [word = "help", ...rest] = call;
  if (!COMPUTER_WORDS.has(word)) {
    return deny(
      `computer ${word} is the Mate's: it is about the person's screen or the connection. ${MATE_CAN}`,
    );
  }
  if (word === "get") {
    const to = (rest[0] === "--on" ? rest.slice(2) : rest)[1];
    if (to !== undefined && inCopyPath(ctx, lane, to, at) === undefined) {
      return deny(`Bring it back into your copy, ${lane.mountDir}/, in a folder git ignores.`);
    }
  }
  const plain = `cd ${shellQuote(at)} && computer ${call.map(shellQuote).join(" ")}`.trimEnd();
  // As it is where it is that already, so a driver that cannot rewrite a call runs it too.
  return plain === command ? allow : { kind: "allow", updatedInput: { ...args, command: plain } };
};

/** Programs that only read the files they are given, whatever their options say. */
const PLAIN_READERS = new Set([
  "ls",
  "cat",
  "head",
  "tail",
  "grep",
  "wc",
  "stat",
  "diff",
  "cmp",
  "md5sum",
  "sha256sum",
]);

/**
 * A writer's command that only reads files of the Mate's home, which are on this machine and not on
 * its service: one reading program by itself that names a file there and no path closed to a
 * crewmate. It goes as plain words, each quoted anew, as nothing in it is this machine's shell's to
 * act on. `undefined` for any other command.
 */
const decideHomeRead = (
  ctx: LiveGateContext,
  lane: CrewLane,
  command: string,
  args: Record<string, unknown>,
): GateDecision | undefined => {
  const words = shellWords(command);
  if (words === undefined || !PLAIN_READERS.has(words[0] ?? "")) return undefined;
  const paths = words
    .slice(1)
    .flatMap(namedPaths)
    .map((path) => absolutePath(lane.mountDir, path));
  if (!paths.some((path) => inMateHome(path, ctx))) return undefined;
  if (words.some((word) => /^-.*\//u.test(word) && !word.includes("="))) return undefined;
  const closed = paths
    .flatMap((path) => [path, absolutePath("/", ctx.realpath(path))])
    .map((path) => refusal(ctx, path))
    .find((reason) => reason !== undefined);
  if (closed !== undefined) return deny(closed);
  const plain = words.map(shellQuote).join(" ");
  // As it is where it is that already, so a driver that cannot rewrite a call runs it too.
  return plain === command ? allow : { kind: "allow", updatedInput: { ...args, command: plain } };
};

const decideCommand = (ctx: LiveGateContext, args: Record<string, unknown>): GateDecision => {
  const { lane } = ctx.member;
  if (ctx.member.kind !== "writer" || lane === undefined) {
    return deny(`A read-only crewmate runs no commands. ${readerSearch(ctx)}`);
  }
  const form = `Run a command as zcp run ${lane.host} <command>, a shell line as zcp run ${lane.host} sh -c '<line>', to no other host and with no options: it runs in your copy. A plain command runs there too.`;
  const command = typeof args.command === "string" ? args.command : "";
  const computer = COMPUTER_COMMAND.exec(command);
  if (computer !== null) return decideComputer(ctx, lane, computer, args);
  const homeRead = decideHomeRead(ctx, lane, command, args);
  if (homeRead !== undefined) return homeRead;
  const claimCommand = claimTurnCommand(ctx, lane);
  const addressed = addressedPayload(command, lane);
  if (addressed === "refused") return askRewrite(form);
  const laneForm =
    addressed?.rest === undefined ? undefined : lanePayload(ctx, lane, command, addressed.rest);
  const onHost =
    laneForm ??
    withoutZcpRun(addressed === undefined ? onTheHost(command, lane) : addressed.payload, lane);
  if (onHost === "refused") return askRewrite(form);
  const payload = onHost.replace(
    new RegExp(`^\\s*cd\\s+${escapeRegExp(lane.remoteRoot)}/?\\s*(?:&&|;)\\s*`, "u"),
    "",
  );
  // Its claim command in any wrapping: the gate runs the card's own command.
  if (claimCommand !== undefined && payload.trim() === claimTurnPayload(ctx)) {
    return { kind: "allow", updatedInput: { ...args, command: claimCommand } };
  }
  // The supervisor serves the person's dev server: a crewmate drives it only by its claim command.
  if (/(?:^|[\s;&|(])zcp-devsup(?:$|[\s;&|)])/u.test(payload)) {
    return claimCommand === undefined
      ? deny(noDevServer(ctx))
      : askRewrite(`Run exactly: ${claimCommand}`);
  }
  const commands = withoutHereDocuments(payload);
  const refused = laneEscape(commands, lane) ?? gitRefusal(commands, lane) ?? killRefusal(commands);
  if (refused) return deny(refused);
  // Already its lane form: it runs as it is, so a driver that cannot rewrite a call runs it too.
  if (laneForm !== undefined) return allow;
  return { kind: "allow", updatedInput: { ...args, command: laneCommand(ctx, lane, payload) } };
};

/**
 * `zerops_dev_server` is the person's (CONCEPT §3.3): a claim or release turn moves the dev
 * server with its one supervisor command instead (`claimTurnCommand`).
 */
const decideDevServer = (ctx: LiveGateContext): GateDecision => {
  const { lane } = ctx.member;
  if (ctx.turn === "work" || lane === undefined) return deny(noDevServer(ctx));
  if (ctx.devServer === undefined) return deny("The dev server's command is not known yet.");
  return askRewrite(`Run exactly: ${claimTurnCommand(ctx, lane)}`);
};

/**
 * How a pool writer runs and opens its app on its own container: from its copy, in the
 * background, on its crew port, at the container's private address.
 */
const ownContainerWay = (ctx: LiveGateContext): string => {
  const { lane, container, crewPort } = ctx.member;
  const port = crewPort ?? "<port>";
  const host = lane?.host ?? "your host";
  return container
    ? `${host} is a container of your own: run your app from your copy in the background, listening on 0.0.0.0:${port} ($CREW_PORT), and open it with the browser at http://${container}:${port}; the browser opens any port of that address.`
    : `${host} is a container of your own, but the crew does not know its address, so the browser cannot reach it: check your app with curl on ${host}.`;
};

/** The dev server a crewmate may not drive: the person's on a dev service, none on its own container. */
const noDevServer = (ctx: LiveGateContext): string =>
  ctx.member.container === undefined
    ? "The dev server is the person's; ask to show your work on dev instead."
    : ownContainerWay(ctx);

/**
 * What a reader has instead of commands and helpers: Read, Grep and Glob in the copy it reviews,
 * and its writer's report for builds and tests, which run in that copy and change it.
 */
const readerSearch = (ctx: LiveGateContext): string =>
  `${
    ctx.member.reviewsCopy === undefined
      ? "Read, search with Grep and list with Glob yourself, each with an absolute path; a writer's work not landed yet is only in its copy, .crew/<crew>-<handle>/ in its service's directory."
      : `The work you review is in ${ctx.member.reviewsCopy}/: read it, search it with Grep and list it with Glob there, each with that path.`
  } Builds and tests are its writer's: when the report lacks their result, ask for it in your review.`;

/** A tool outside the crew's set: its Mate may use it for the crewmate. */
const unavailable = (tool: string): GateDecision =>
  deny(`${tool} is not available to a crewmate. ${MATE_CAN}`);

/**
 * The browser and verify run only while dev shows the caller's work: a writer asks for that
 * with `crew_show_on_dev`; a reader or the lead has no lane to show and judges without it.
 */
const notShowingOnDev = (ctx: LiveGateContext, what: string): GateDecision =>
  deny(
    ctx.member.kind === "writer"
      ? `${what} runs only while dev shows your work: ask with crew_show_on_dev, then call again once the person grants it.`
      : `${what} is a writer's, while dev shows its work: judge the changes and name what you could not see.`,
  );

/** Where a reader's or the lead's browser opens, said to one that asked for another address. */
const readerBrowserWay = (ctx: LiveGateContext): GateDecision => {
  const { looksAt = [], landedOn = [], draftOn = [], mateOrigin } = ctx.member;
  const opens = [
    ...(looksAt.length === 0 ? [] : [`${looksAt.join(" or ")}, the app of the work you review`]),
    ...(landedOn.length === 0
      ? []
      : [
          `what landed, on the dev server's port of ${landedOn.map((copy) => copy.container).join(" or ")}`,
        ]),
    ...(draftOn.length === 0 ? [] : [`the Draft this run builds on, on ${draftOn.join(" or ")}`]),
    ...(ownAddressesOf(mateOrigin) === undefined
      ? []
      : ["the public address of a service of this project, which zerops_discover names"]),
  ];
  return opens.length === 0
    ? notShowingOnDev(ctx, "The browser")
    : deny(`The browser opens only ${opens.join(", and ")}.`);
};

/** A URL on the pool writer's own container, on any port. */
const onOwnContainer = (ctx: LiveGateContext, url: unknown): boolean => {
  const { container } = ctx.member;
  if (!container || typeof url !== "string") return false;
  try {
    return new URL(url).hostname === container;
  } catch {
    return false;
  }
};

/** A URL on the own app of a writer whose work it reviews: same scheme, host and port. */
const onReviewedApp = (ctx: LiveGateContext, url: unknown): boolean => {
  if (typeof url !== "string") return false;
  try {
    const { origin } = new URL(url);
    return (ctx.member.looksAt ?? []).some((app) => origin === new URL(app).origin);
  } catch {
    return false;
  }
};

/**
 * A page of the public web. What answers only inside the project or on the Mate's own machine has
 * no such name: there a page is the browser's to open, by its own rules.
 */
const onPublicWeb = (url: unknown): boolean => {
  if (typeof url !== "string") return false;
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === "https:" &&
      /^(?:[a-z\d-]+\.)+[a-z][a-z\d-]*$/u.test(hostname) &&
      !/\.(?:zerops|internal|local|localhost)$/u.test(hostname)
    );
  } catch {
    return false;
  }
};

/** A URL where the crew's landed work runs: a pool container of the crew, not a copy's own app. */
const onLandedWork = (ctx: LiveGateContext, url: unknown): boolean => {
  if (typeof url !== "string") return false;
  try {
    const { hostname, port } = new URL(url);
    return (ctx.member.landedOn ?? []).some(
      (copy) => copy.container === hostname && String(copy.crewPort) !== port,
    );
  } catch {
    return false;
  }
};

/**
 * A URL where the run's Draft or another service of the project answers: a container of the Mate's
 * own copy of the Draft, or a public address of the project, but the Mate's own and a crew port's.
 */
const onDraftOrProject = (ctx: LiveGateContext, url: unknown): boolean => {
  if (typeof url !== "string") return false;
  const { draftOn = [], mateOrigin, crewPorts = [] } = ctx.member;
  const own = ownAddressesOf(mateOrigin);
  try {
    const { hostname } = new URL(url);
    if (draftOn.includes(hostname)) return true;
    if (own === undefined || mateOrigin === undefined || !isOwnAddress(url, own)) return false;
    const { service, port } = publicAddress(hostname);
    return (
      service !== publicAddress(new URL(mateOrigin).hostname).service &&
      !crewPorts.some((each) => String(each) === port)
    );
  } catch {
    return false;
  }
};

/** What a public address names: `<service>-<project>[-<port>].<region>.zerops.app`. */
const publicAddress = (hostname: string) => {
  const [service, , port] = hostname.split(".", 1)[0]!.split("-");
  return { service, port };
};

const decideZerops = (
  ctx: LiveGateContext,
  tool: string,
  input: unknown,
  call: GateToolCall,
): GateDecision => {
  // `zerops_verify` and `zerops_browser` are gated below.
  if (ZCP_CREW_READ_TOOLS.has(tool)) return allow;
  const args = isRecord(input) ? input : {};
  const underClaim = ctx.holdsClaim && ctx.member.lane !== undefined;
  // A pool writer's container is its own: nothing on it is the person's, so it needs no claim.
  const ownHost = ctx.member.container !== undefined && ctx.member.lane !== undefined;
  switch (tool) {
    case "zerops_dev_server":
      return decideDevServer(ctx);
    case "zerops_verify": {
      const host = ctx.member.lane?.host;
      if (!(underClaim || ownHost) || host === undefined) return notShowingOnDev(ctx, "Verify");
      return args.serviceHostname === host ? allow : deny(`Verify only your own host, ${host}.`);
    }
    case "zerops_browser":
      if (
        underClaim ||
        onReviewedApp(ctx, args.url) ||
        onOwnContainer(ctx, args.url) ||
        onLandedWork(ctx, args.url) ||
        onDraftOrProject(ctx, args.url)
      ) {
        return withOwnPictures(args, call);
      }
      if (ctx.member.kind !== "writer") return readerBrowserWay(ctx);
      return ownHost ? deny(ownContainerWay(ctx)) : notShowingOnDev(ctx, "The browser");
    case "zerops_workflow":
      return args.action === "status"
        ? allow
        : deny(
            `You read the workflow's status only; a workflow, a new service or a bootstrap is not yours to start. ${MATE_CAN}`,
          );
    case "zerops_deploy":
      return deny(`A deploy is not yours: your work reaches the tree when it lands. ${MATE_CAN}`);
    default:
      return unavailable(tool);
  }
};

/**
 * What a turn is told once its conversation is the crewmate's no more: taken off the crew, or moved
 * to another account while it ran. Its crewmate goes on elsewhere, so it has nothing to tell.
 */
export const CREW_RETIRED =
  "This conversation is closed, and the crew's work goes on without it: end your turn now and write nothing more.";

export const decideCrewTool = (ctx: GateContext, call: GateToolCall): GateDecision => {
  if (ctx.kind === "deny-all") {
    return deny(CREW_RETIRED);
  }
  const { toolName, input } = call;
  const args = isRecord(input) ? input : {};
  if (ALWAYS_ALLOWED.has(toolName) || toolName.startsWith(CREW_TOOL_PREFIX)) return allow;
  if (toolName.startsWith(ZEROPS_TOOL_PREFIX)) {
    return decideZerops(ctx, toolName.slice(ZEROPS_TOOL_PREFIX.length), input, call);
  }
  switch (toolName) {
    case "Read":
      return decideRead(ctx, args.file_path, call.sessionId);
    case "Glob":
      return decideGlob(ctx, args, call.sessionId);
    case "Grep":
      return decideSearch(ctx, args.path, call.sessionId);
    case "Write":
    case "Edit":
    case "MultiEdit":
      return decideWrite(ctx, args.file_path);
    case "NotebookEdit":
      return decideWrite(ctx, args.notebook_path);
    case "Bash":
      return decideCommand(ctx, args);
    case "WebFetch":
      return onPublicWeb(args.url)
        ? allow
        : deny(
            "WebFetch reads public https pages only. For an app of this project use zerops_browser.",
          );
    case "AskUserQuestion":
      return deny("Ask through crew_report with a question; the person answers it there.");
    case "Agent":
      return ctx.member.kind === "writer"
        ? deny("Agent is not available to a crewmate: do this part yourself.")
        : deny(`Agent is not available to a crewmate. ${readerSearch(ctx)}`);
    default:
      return unavailable(toolName);
  }
};
