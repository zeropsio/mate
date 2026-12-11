#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off globalJsonInEffect:off globalFetch:off -- a deploy driver over git, pnpm and zcli.
/**
 * Deploys the hosted web of one commit to a test target's `web` service (alfa by default) without a
 * Zerops build: it builds `zerops.yml`'s `staging` setup of that commit here, then sends the built
 * files with `zcli service deploy`. A Zerops build of the same setup takes minutes; this takes
 * about one with a warm cache. It needs only this repository (installed), git, zcli and a Zerops
 * token that reaches the project; it reads no other state, so anyone can run it, and so can CI
 * (`.github/workflows/deploy-alfa-web.yml` on each `web-v*` tag).
 *
 *   ZEROPS_TOKEN=… node scripts/deploy-web.ts [--sha <commit>] [--project <id>] [--service web]
 *                                             [--cache-dir <dir>]
 *
 * The build runs the setup's prepareCommands and buildCommands, each in its own /bin/sh, in a
 * temporary worktree of the commit, with the setup's build variables and each `${RUNTIME_<key>}`
 * read from the service's own variables (`MATE_HQ_URL`, `zeropsSubdomain`). The cache directory
 * (default `$XDG_CACHE_HOME/mate-web-deploy`, else `~/.cache/mate-web-deploy`) keeps what Zerops'
 * build cache keeps: the pnpm store the install names (`build/pnpm-store`), the base layer's
 * home (pnpm itself) and the setup's `cache` paths (node_modules, and in it the React Compiler's
 * cache), moved out of one build's checkout and into the next one's, as Zerops does; the checkout
 * has one path there, as a Zerops build's has. It also keeps the built files per commit and build variables, so the same
 * commit for the same service is deployed again without a build. The last stdout line is
 * `DEPLOYED <sha> <app version id>`; any failure exits 1 naming its step.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import { parse as parseYaml } from "yaml";

const ALFA_PROJECT = "7tgJDxVoQRmfmt9gPUf2NQ";
const API = "https://api.app-prg1.zerops.io/api/rest/public";
const KEPT_BUILDS = 6;

type Json = Record<string, unknown>;
type Setup = Json & { build?: Json; run?: unknown; extends?: string | string[] };

const fail = (message: string): never => {
  console.error(`deploy-web: ${message}`);
  process.exit(1);
};

const isMap = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);
// A setup's keys over its base's, as Zerops applies `extends`: maps merge key by key, a null
// removes the key, lists and values replace.
const mergeSetup = (base: Json, own: Json): Json =>
  Object.entries(own).reduce<Json>(
    (out, [key, value]) => {
      if (value === null) delete out[key];
      else out[key] = isMap(value) && isMap(out[key]) ? mergeSetup(out[key] as Json, value) : value;
      return out;
    },
    { ...base },
  );
export function resolveSetup(doc: { zerops?: Setup[] }, name: string, chain: string[] = []): Setup {
  if (chain.includes(name)) throw new Error(`zerops.yml setup ${name} extends itself`);
  const own = (doc.zerops ?? []).find((setup) => setup?.setup === name);
  if (!own) throw new Error(`zerops.yml has no setup ${name}`);
  const { extends: bases, ...keys } = own;
  const inherited = ([] as string[])
    .concat(bases ?? [])
    .reduce<Json>((out, base) => mergeSetup(out, resolveSetup(doc, base, [...chain, name])), {});
  return mergeSetup(inherited, keys) as Setup;
}

const asList = (value: unknown) =>
  value == null ? [] : ([] as unknown[]).concat(value).map(String);
export interface StagingBuild {
  commands: string[];
  env: Record<string, string>;
  deployFiles: string[];
  cache: string[];
  run: unknown;
}
// The staging setup's commands, build variables (each ${RUNTIME_<key>} read from the service's
// variables `vars`), deployFiles and run section.
export function stagingBuild(
  doc: { zerops?: Setup[] },
  vars: Record<string, string>,
): StagingBuild {
  const { build = {}, run } = resolveSetup(doc, "staging");
  const env: Record<string, string> = {};
  for (const [key, raw] of Object.entries((build.envVariables as Json | undefined) ?? {})) {
    if (key === "VITE_HTTP_URL" || key === "VITE_WS_URL")
      throw new Error(`forbidden build variable ${key}`);
    const value = String(raw).replace(
      /\$\{RUNTIME_(\w+)\}/gu,
      (ref, name: string) => vars[name] ?? ref,
    );
    if (value.includes("${"))
      throw new Error(`unresolved build variable ${key}: the service lacks it`);
    env[key] = value;
  }
  const buildCommands = asList(build.buildCommands);
  const deployFiles = asList(build.deployFiles);
  if (buildCommands.length === 0 || deployFiles.length === 0) {
    throw new Error("the staging setup declares no buildCommands or deployFiles");
  }
  return {
    commands: [...asList(build.prepareCommands), ...buildCommands],
    env,
    deployFiles,
    cache: asList(build.cache),
    run,
  };
}

// The setup's cache paths present in the checkout `root`, relative to it; a symlink (the pnpm
// store's) is kept by its target, not moved.
export const cachedPaths = (root: string, patterns: string[]) =>
  [...new Set(patterns.flatMap((pattern) => NodeFS.globSync(pattern, { cwd: root })))].filter(
    (entry) =>
      NodeFS.lstatSync(NodePath.join(root, entry), { throwIfNoEntry: false })?.isDirectory() ??
      false,
  );

// Moves the cache paths of the checkout `root` to `kept` (after a build) or back (before one). Both
// sit in the cache directory, so each move is a rename. A deploy beside this one may have taken
// `kept` meanwhile; then this build's paths are dropped and the next build installs and compiles
// what it lacks.
export function keepCache(root: string, kept: string, patterns: string[]) {
  const next = `${kept}.${process.pid}`;
  NodeFS.rmSync(next, { recursive: true, force: true });
  for (const entry of cachedPaths(root, patterns)) {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(next, entry)), { recursive: true });
    NodeFS.renameSync(NodePath.join(root, entry), NodePath.join(next, entry));
  }
  NodeFS.rmSync(kept, { recursive: true, force: true });
  try {
    NodeFS.renameSync(next, kept);
  } catch {
    NodeFS.rmSync(next, { recursive: true, force: true });
  }
}
export function restoreCache(root: string, kept: string, patterns: string[]) {
  const taken = `${kept}.${process.pid}`;
  try {
    NodeFS.renameSync(kept, taken);
  } catch {
    return;
  }
  for (const entry of cachedPaths(taken, patterns)) {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, entry)), { recursive: true });
    NodeFS.renameSync(NodePath.join(taken, entry), NodePath.join(root, entry));
  }
  NodeFS.rmSync(taken, { recursive: true, force: true });
}

// The build's checkout: one fixed path in the cache directory, as a Zerops build has one, since the
// React Compiler's cache keys and pnpm's node_modules name files by their absolute path; there the
// cache paths also move in and out by rename. Its holder is the deploy listening on the cache's own
// local port, which the system frees when that deploy ends however it ends, so no stale holder is
// left to judge. A deploy beside it (or anything else on that port) leaves this one a checkout of its
// own, with nothing cached.
export async function takeCheckout(
  cache: string,
): Promise<{ tree: string; owned: boolean; release: () => Promise<void> }> {
  const digest = NodeCrypto.createHash("sha256").update(NodePath.resolve(cache)).digest();
  const port = 49152 + (digest.readUInt16BE(0) % 16384);
  const holder = NodeNet.createServer();
  const owned = await new Promise<boolean>((resolve) => {
    holder.once("error", () => resolve(false));
    holder.listen(port, "127.0.0.1", () => resolve(true));
  });
  if (owned) {
    holder.unref();
    const tree = NodePath.join(cache, "checkout");
    NodeFS.rmSync(tree, { recursive: true, force: true });
    return {
      tree,
      owned,
      release: () => new Promise<void>((resolve) => holder.close(() => resolve())),
    };
  }
  const own = NodeFS.mkdtempSync(NodePath.join(cache, "checkout-"));
  NodeFS.rmSync(own, { recursive: true });
  return { tree: own, owned, release: async () => {} };
}

// A deployFiles entry's source path: `apps/web/~dist` is built at apps/web/dist.
export const sourceOf = (entry: string) => entry.replace("~", "");

async function main() {
  const options = NodeUtil.parseArgs({
    options: {
      sha: { type: "string" },
      project: { type: "string", default: ALFA_PROJECT },
      service: { type: "string", default: "web" },
      "cache-dir": { type: "string" },
    },
  }).values;
  const token = process.env.ZEROPS_TOKEN ?? fail("ZEROPS_TOKEN names no Zerops token");
  const project = options.project!;
  const cache =
    options["cache-dir"] ??
    NodePath.join(
      process.env.XDG_CACHE_HOME ?? NodePath.join(NodeOS.homedir(), ".cache"),
      "mate-web-deploy",
    );
  const git = (...args: string[]) =>
    NodeChildProcess.execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const sha = (() => {
    try {
      return git("rev-parse", "--verify", `${options.sha ?? "HEAD"}^{commit}`);
    } catch {
      return fail(`no commit ${options.sha} here: fetch it first`);
    }
  })();

  const api = async (method: string, path: string): Promise<Json> => {
    // The build idles the keep-alive connection for minutes; the API may have closed it by the
    // next call (CI: fetch failed, write EPIPE). A failed connection is tried once more.
    const call = () => fetch(API + path, { method, headers: { Authorization: `Bearer ${token}` } });
    const response = await call().catch(call);
    if (!response.ok)
      fail(`${method} ${path}: ${response.status} ${(await response.text()).slice(0, 200)}`);
    return (await response.json()) as Json;
  };
  const services = await api("GET", `/project/${project}/service-stack`);
  const list = (
    Array.isArray(services) ? services : ((services.list ?? services.items ?? []) as Json[])
  ) as Json[];
  const found = list.filter((service) => service.name === options.service);
  if (found.length !== 1)
    fail(`${found.length} services named ${options.service} in project ${project}`);
  const serviceId = String(found[0]!.id);
  const activeVersion = async () =>
    ((await api("GET", `/service-stack/${serviceId}`)).activeAppVersion as Json | null)?.id as
      | string
      | undefined;
  const userData = await api("GET", `/service-stack/${serviceId}/user-data?limit=1000`);
  const vars = Object.fromEntries(
    ((userData.list ?? []) as Json[]).map((row) => [String(row.key), String(row.content)]),
  );
  let build: StagingBuild;
  try {
    build = stagingBuild(parseYaml(git("show", `${sha}:zerops.yml`)), vars);
  } catch (error) {
    return fail(`zerops.yml at ${sha.slice(0, 12)}: ${(error as Error).message}`);
  }

  // One built tree per commit and build variables: the same commit for the same service deploys
  // again without a build.
  const digest = NodeCrypto.createHash("sha256")
    .update(JSON.stringify([build.env, build.deployFiles]))
    .digest("hex");
  const built = NodePath.join(cache, "built", `${sha}-${digest.slice(0, 12)}`);
  const started = Date.now();
  const reused = NodeFS.existsSync(NodePath.join(built, ".complete"));
  if (!reused) {
    const home = NodePath.join(cache, "home");
    const store = NodePath.join(cache, "pnpm-store");
    NodeFS.mkdirSync(home, { recursive: true });
    NodeFS.mkdirSync(store, { recursive: true });
    const { tree, owned, release } = await takeCheckout(cache);
    const keptCache = NodePath.join(cache, "kept");
    git("worktree", "prune");
    git("worktree", "add", "-q", "--detach", tree, sha);
    try {
      // The install names build/pnpm-store, inside the checkout: there it is the cache's store.
      NodeFS.mkdirSync(NodePath.join(tree, "build"), { recursive: true });
      NodeFS.symlinkSync(store, NodePath.join(tree, "build", "pnpm-store"));
      if (owned) restoreCache(tree, keptCache, build.cache);
      const env = {
        ...build.env,
        PATH: process.env.PATH ?? "",
        HOME: home,
        TMPDIR: process.env.TMPDIR ?? NodeOS.tmpdir(),
        VP_GIT_HOOKS: "0",
        // The platform tarballs (tsgo, typescript, vite-plus: up to 85 MB each) outlast pnpm's 60 s
        // fetch timeout on a laptop's line; each failed optional one cost three retries on every
        // build and never reached the store.
        pnpm_config_fetch_timeout: "600000",
      };
      for (const command of build.commands) {
        const began = Date.now();
        console.log(`$ ${command}`);
        const result = NodeChildProcess.spawnSync("/bin/sh", ["-c", command], {
          cwd: tree,
          env,
          stdio: "inherit",
        });
        if (result.status !== 0)
          fail(`build command exit ${result.status ?? result.signal}: ${command}`);
        console.log(`  ${((Date.now() - began) / 1000).toFixed(1)} s`);
      }
      NodeFS.rmSync(built, { recursive: true, force: true });
      for (const entry of build.deployFiles) {
        NodeFS.cpSync(NodePath.join(tree, sourceOf(entry)), NodePath.join(built, sourceOf(entry)), {
          recursive: true,
        });
      }
      NodeFS.writeFileSync(NodePath.join(built, ".complete"), sha);
      if (owned) keepCache(tree, keptCache, build.cache);
    } finally {
      NodeChildProcess.spawnSync("git", ["worktree", "remove", "--force", tree], {
        stdio: "ignore",
      });
      NodeFS.rmSync(tree, { recursive: true, force: true });
      void release();
    }
    const kept = NodeFS.readdirSync(NodePath.dirname(built))
      .map((name) => NodePath.join(NodePath.dirname(built), name))
      .toSorted((a, b) => NodeFS.statSync(b).mtimeMs - NodeFS.statSync(a).mtimeMs);
    for (const old of kept.slice(KEPT_BUILDS)) NodeFS.rmSync(old, { recursive: true, force: true });
  }
  const builtSeconds = (Date.now() - started) / 1000;

  // The deploy carries the resolved run section only; the files are built.
  NodeFS.writeFileSync(
    NodePath.join(built, ".deploy-zerops.yml"),
    JSON.stringify({ zerops: [{ setup: "staging", run: build.run }] }),
  );
  const cli = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-web-zcli-"));
  const before = await activeVersion();
  const deployBegan = Date.now();
  try {
    const result = NodeChildProcess.spawnSync(
      process.env.ZCLI ?? "zcli",
      [
        "service",
        "deploy",
        "-P",
        project,
        "-S",
        serviceId,
        "--setup",
        "staging",
        "--zerops-yaml-path",
        ".deploy-zerops.yml",
        "--working-dir",
        built,
        "--version-name",
        `web ${sha.slice(0, 12)}`,
        ...build.deployFiles.flatMap((entry) => ["--path-to-file-or-dir", entry]),
      ],
      {
        // zcli's own data file: the caller's zcli login stays untouched.
        env: {
          ...process.env,
          ZEROPS_TOKEN: token,
          ZEROPS_CLI_DATA_FILE_PATH: NodePath.join(cli, "cli.data"),
        },
        stdio: "inherit",
      },
    );
    if (result.status !== 0) fail(`zcli service deploy exit ${result.status ?? result.signal}`);
  } finally {
    NodeFS.rmSync(cli, { recursive: true, force: true });
  }
  const after = await activeVersion();
  if (!after || after === before)
    fail(`the active app version ${after ? "did not change" : "is unknown"} after the deploy`);
  console.log(
    `built ${builtSeconds.toFixed(1)} s (${reused ? "reused" : "fresh"}), deployed ${((Date.now() - deployBegan) / 1000).toFixed(1)} s`,
  );
  console.log(`DEPLOYED ${sha} ${after}`);
}

if (import.meta.main) await main();
