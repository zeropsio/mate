#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalTimers:off globalDate:off - a release driver over git and the published manifest.
/**
 * Cuts a mate release from a pinned green main SHA. In a throwaway worktree it bumps the three
 * package versions, commits `chore(release): mate X.Y.Z` naming what was merged since the last
 * release, pushes only that tag, then waits for CI and bundle verification before
 * `releases/latest/download/release.json` serves the new version with the checksum the release's
 * `SHA256SUMS` lists. A source that changed no input of the server artifact since the last release
 * prints `nothing to release` and cuts nothing. A `v*` tag on origin at the source or its version
 * bump prevents a second tag. A release run waits for that tag's publication, even when another
 * clone pushed it. A run that may cut a release holds the clone's release lock until it ends.
 *
 *   node scripts/release-mate.ts --from-sha S  release a green source commit
 *   node scripts/release-mate.ts --minor    the client's compatibility floor rises
 *   node scripts/release-mate.ts --dry-run  print the plan, change nothing
 *   node scripts/release-mate.ts --from-sha S --would-release  last stdout line `release` or
 *     `no-release`: whether the driver needs to run, including for an existing tag
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";
import * as Effect from "effect/Effect";
import { readReleaseSource, VERSIONED_RELEASE_PACKAGES } from "@t3tools/shared/releaseSource";
import { githubApi, releaseVerdict, type WorkflowRun } from "./ci-blame.ts";
import { serverArtifactInputs } from "./lib/server-artifact-inputs.ts";
import { isAncestor, orderRefusal, previousTag } from "./release-tag-order.ts";

/** The release workflow checks server == desktop and tag == server; web moves with them. */
export const VERSIONED_PACKAGES = VERSIONED_RELEASE_PACKAGES;

const REPOSITORY = "zeropsio/mate";
// GitHub CLI for API calls and release downloads; a maintainer may point MATE_GH at a wrapper holding the release token.
const GH = process.env.MATE_GH || "gh";

type Version = readonly [number, number, number];

export function parseVersion(text: string): Version | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

const compare = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const formatVersion = (version: Version) => version.join(".");

/** The highest `vX.Y.Z` of the published releases; drafts, prereleases and other names don't count. */
export function lastPublishedTag(
  releases: ReadonlyArray<{ tag_name: string; draft: boolean; prerelease: boolean }>,
): string | undefined {
  return previousTag(
    releases
      .filter((release) => !release.draft && !release.prerelease)
      .map((release) => release.tag_name),
  );
}

/** The highest `vX.Y.Z` in `git ls-remote --tags` output; peeled `^{}` refs and other names don't count. */
export function highestTag(lsRemote: string): string | undefined {
  const versions = lsRemote.split("\n").flatMap((line) => {
    const tag = /\trefs\/tags\/(v\d+\.\d+\.\d+)$/.exec(line)?.[1];
    const version = tag === undefined ? undefined : parseVersion(tag);
    return version ? [version] : [];
  });
  const highest = versions.toSorted(compare).at(-1);
  return highest ? formatVersion(highest) : undefined;
}

/** The version after both the packages' own and the highest published tag. */
export function nextVersion(
  packages: string,
  published: string | undefined,
  bump: "patch" | "minor",
): string {
  const own = parseVersion(packages);
  if (!own) throw new Error(`not a release version: ${packages}`);
  const tag = published === undefined ? undefined : parseVersion(published);
  const base = tag && compare(tag, own) > 0 ? tag : own;
  return formatVersion(
    bump === "minor" ? [base[0], base[1] + 1, 0] : [base[0], base[1], base[2] + 1],
  );
}

/** The manifest with its one `"version": "<from>"` set to `to`; any other count is an error. */
export function bumpVersion(json: string, from: string, to: string): string {
  const line = `"version": "${from}"`;
  const count = json.split(line).length - 1;
  if (count !== 1) throw new Error(`expected one ${line}, found ${count}`);
  return json.replace(line, `"version": "${to}"`);
}

/** The first-parent log format `releaseNotes` reads: a record per commit, subject then body. */
export const NOTES_LOG_FORMAT = "%x1e%s%x1f%b";

/** One line per first-parent commit: a merged PR as its number and title, a pushed commit as its subject. */
export function releaseNotes(log: string): string {
  return log
    .split("\x1e")
    .filter((record) => record.trim() !== "")
    .map((record) => {
      const [subject = "", body = ""] = record.split("\x1f");
      const merge = /^Merge pull request #(\d+) from (\S+)/.exec(subject);
      const title = body.trim().split("\n")[0]?.trim();
      return merge ? `- #${merge[1]} ${title || merge[2]}` : `- ${subject.trim()}`;
    })
    .join("\n");
}

export function releaseMessage(version: string, notes: string): string {
  return `chore(release): mate ${version}\n\n${notes}`;
}

const git = (cwd: string, ...args: ReadonlyArray<string>) =>
  NodeChildProcess.execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();

interface PublishedRelease {
  readonly tag_name: string;
  readonly draft: boolean;
  readonly prerelease: boolean;
}

// Signed in through the same CLI: anonymous github.com downloads can connect and never answer.
// Without a tag `gh release download` reads the latest release, as `releases/latest/download` does.
const releaseAsset = (repo: string, tag: string | undefined, name: string): string =>
  NodeChildProcess.execFileSync(
    GH,
    ["release", "download", ...(tag ? [tag] : []), "-R", REPOSITORY, "-p", name, "-O", "-"],
    { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );

const sourceOf = (repo: string, ref: string) => {
  const source = Effect.runSync(
    readReleaseSource(git(repo, "rev-parse", `${ref}^{commit}`), (args) =>
      Effect.sync(() => ({ output: git(repo, ...args), code: 0 })),
    ),
  );
  if (source === undefined) throw new Error(`release ${ref} is not a version-only commit`);
  return source;
};

interface ReleaseTag {
  readonly tag: string;
  readonly commit: string;
  readonly newest: boolean;
}

/** The highest tag on origin whose commit or first parent is `source`. */
const releaseTagOf = (repo: string, source: string): ReleaseTag | undefined => {
  const commits = new Map<string, string>();
  for (const line of git(repo, "ls-remote", "--tags", "origin", "refs/tags/v*").split("\n")) {
    const [sha, ref] = line.split("\t");
    const match = /^refs\/tags\/(v\d+\.\d+\.\d+)(\^\{\})?$/.exec(ref ?? "");
    // An annotated tag's peeled `^{}` line names its commit and follows the tag's own line.
    if (sha && match && (match[2] || !commits.has(match[1]!))) commits.set(match[1]!, sha);
  }
  if (commits.size === 0) return undefined;
  // Tags are never moved, so this fetch brings every commit just listed.
  git(repo, "fetch", "--quiet", "origin", "--tags");
  const parents = new Map(
    git(repo, "rev-list", "--no-walk", "--parents", ...new Set(commits.values()))
      .split("\n")
      .map((line) => line.split(" ") as [string, string | undefined]),
  );
  const byVersion = (a: string, b: string) => compare(parseVersion(a)!, parseVersion(b)!);
  const tag = [...commits]
    .filter(([, commit]) => commit === source || parents.get(commit) === source)
    .map(([name]) => name)
    .toSorted(byVersion)
    .at(-1);
  return tag === undefined
    ? undefined
    : {
        tag,
        commit: commits.get(tag)!,
        newest: tag === [...commits.keys()].toSorted(byVersion).at(-1),
      };
};

export async function pushOrWaitForRelease(
  findTag: () => ReleaseTag | undefined,
  pushTag: () => ReleaseTag,
  waitForPublication: (release: ReleaseTag) => Promise<void>,
): Promise<ReleaseTag> {
  let release = findTag();
  if (release === undefined) {
    try {
      release = pushTag();
    } catch (error) {
      release = findTag();
      if (release === undefined) throw error;
    }
  }
  await waitForPublication(release);
  return release;
}

// A versioned package compares without its version, which alone never makes a release.
const withoutVersion = (repo: string, ref: string, path: string) =>
  git(repo, "show", `${ref}:${path}`).replace(/"version": "[^"]*"/, "");

/** The asset listing the repository paths a release's server artifact was built from (scripts/write-server-inputs.ts). */
const SERVER_INPUTS = "server-inputs.json";

/**
 * The repository paths the published release `tag`'s server artifact was built from: its
 * server-inputs.json, or for a release published before that asset (with the npm tarball) the
 * tarball's own sourcemaps. The loader artifact keeps no sourcemaps.
 */
const publishedInputs = (repo: string, tag: string, dir: string): ReadonlyArray<string> => {
  let listed: string | undefined;
  try {
    listed = releaseAsset(repo, tag, SERVER_INPUTS);
  } catch (error) {
    // Only a release published before the asset existed falls back; a failed read stays an error.
    const stderr = String((error as { readonly stderr?: unknown }).stderr ?? "");
    if (!stderr.includes("no assets match")) throw error;
    listed = undefined;
  }
  if (listed !== undefined) return JSON.parse(listed) as ReadonlyArray<string>;
  NodeChildProcess.execFileSync(
    GH,
    ["release", "download", tag, "-R", REPOSITORY, "-p", "zerops-mate-*.tgz", "-D", dir],
    { cwd: repo, stdio: ["ignore", "pipe", "pipe"] },
  );
  const tarball = NodeFS.readdirSync(dir).find((name) => name.endsWith(".tgz"));
  if (tarball === undefined)
    throw new Error(`${tag} carries neither ${SERVER_INPUTS} nor the npm tarball`);
  NodeChildProcess.execFileSync("tar", ["-xzf", NodePath.join(dir, tarball), "-C", dir]);
  return serverArtifactInputs(NodePath.join(dir, "package", "dist"));
};

/**
 * The server artifact inputs that changed from `from` to `to`, where `from` is the source of the
 * published release `tag`: what that artifact was built from is what the release lists.
 */
const serverChangesSince = (repo: string, tag: string, from: string, to: string) => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-release-inputs-"));
  try {
    const inputs = publishedInputs(repo, tag, dir);
    // git matches the inputs: a literal pathspec naming a directory matches everything below it,
    // so the read is bounded by the inputs, not by everything the range touched.
    const changed = git(
      repo,
      "--literal-pathspecs",
      "diff",
      "--name-only",
      "--no-renames",
      "-z",
      from,
      to,
      "--",
      ...inputs,
    )
      .split("\0")
      .filter((path) => path !== "");
    return changed.filter(
      (path) =>
        !VERSIONED_PACKAGES.includes(path) ||
        withoutVersion(repo, from, path) !== withoutVersion(repo, to, path),
    );
  } finally {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
};

interface Manifest {
  readonly version?: string | undefined;
  readonly asset?: string | undefined;
  readonly sha256?: string | undefined;
}

/** release.json's version and its unpacked asset (the loader's release metadata, C8). */
export const manifestOf = (raw: string): Manifest => {
  const release = JSON.parse(raw) as {
    readonly version?: string;
    readonly assets?: ReadonlyArray<{
      readonly name?: string;
      readonly sha256?: string;
      readonly of?: string;
    }>;
  };
  const asset = release.assets?.find((entry) => entry.of === undefined);
  return { version: release.version, asset: asset?.name, sha256: asset?.sha256 };
};

interface ReleaseWorkflowRun extends WorkflowRun {
  readonly conclusion: string | null;
  readonly run_attempt: number;
  readonly html_url: string;
}

async function waitForManifest(
  repo: string,
  { tag, commit: releaseSHA, newest }: ReleaseTag,
): Promise<void> {
  const api = githubApi(repo);
  const version = tag.slice(1);
  const deadline = Date.now() + 45 * 60_000;
  let retried: ReleaseWorkflowRun | undefined;
  while (Date.now() < deadline) {
    const runs = api<{ workflow_runs: ReleaseWorkflowRun[] }>(
      `repos/${REPOSITORY}/actions/workflows/release.yml/runs?event=push&branch=${tag}&per_page=10`,
    ).workflow_runs;
    const run = runs.find((run) => run.head_sha === releaseSHA && run.head_branch === tag);
    // GitHub can return the completed old attempt after accepting the rerun.
    if (retried && run?.id === retried.id && run.run_attempt <= retried.run_attempt) {
      await new Promise((resolve) => setTimeout(resolve, 15_000));
      continue;
    }
    if (run?.status === "completed" && run.conclusion !== "success") {
      const failure = `release CI failed for ${releaseSHA}: ${run.conclusion}; ${run.html_url ?? `https://github.com/${REPOSITORY}/actions`}, attempt ${run.run_attempt ?? "unknown"}`;
      // Rerunning a superseded tag could make it latest again.
      if (!newest || retried || !Number.isInteger(run.id) || !Number.isInteger(run.run_attempt))
        throw new Error(`${failure}; nothing published`);
      console.log(`${failure}; retrying the same release workflow once`);
      try {
        NodeChildProcess.execFileSync(
          GH,
          ["api", "--method", "POST", `repos/${REPOSITORY}/actions/runs/${run.id}/rerun`],
          { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        );
      } catch (error) {
        throw new Error(`${failure}; could not retry: ${String(error)}`);
      }
      retried = run;
      continue;
    }

    // The newest tag must serve the latest manifest. A superseded tag has its own manifest.
    let manifest: Manifest | undefined;
    if (run?.status === "completed" && run.conclusion === "success") {
      try {
        const published = api<PublishedRelease>(
          `repos/${REPOSITORY}/releases/tags/${tag}`,
          "{tag_name, draft, prerelease}",
        );
        if (published.tag_name === tag && !published.draft && !published.prerelease) {
          manifest = manifestOf(releaseAsset(repo, newest ? undefined : tag, "release.json"));
        }
      } catch {
        manifest = undefined;
      }
    }
    if (
      run?.status === "completed" &&
      run.conclusion === "success" &&
      manifest?.version === version
    ) {
      const sums = releaseAsset(repo, tag, "SHA256SUMS");
      const listed = sums
        .split("\n")
        .find((line) => manifest.asset !== undefined && line.trim().endsWith(manifest.asset))
        ?.split(/\s+/)[0];
      if (listed === undefined || listed !== manifest.sha256) {
        throw new Error(
          `release.json's sha256 ${manifest.sha256} is not the ${listed} SHA256SUMS lists`,
        );
      }
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  throw new Error(
    `release.json did not serve ${version} in 45 minutes: ${retried?.html_url ?? `https://github.com/${REPOSITORY}/actions`}${retried ? `; retry requested after attempt ${retried.run_attempt}: ${retried.conclusion}` : ""}`,
  );
}

// SQLite's busy result code: another connection holds the write lock.
const SQLITE_BUSY = 5;

/**
 * The clone's release lock: a SQLite write transaction on a file in the git common dir, which the
 * main checkout and its linked worktrees share. The kernel drops it when the process dies, so no
 * stale lock outlives a run; another clone or machine is not covered. The caller keeps the handle
 * referenced until it closes it: a collected handle closes the file and drops the lock.
 */
const takeReleaseLock = (repo: string): NodeSqlite.DatabaseSync => {
  const path = NodePath.join(
    git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir"),
    "mate-release.lock",
  );
  const lock = new NodeSqlite.DatabaseSync(path);
  try {
    lock.exec("BEGIN IMMEDIATE");
  } catch (error) {
    lock.close();
    if ((error as { errcode?: unknown }).errcode === SQLITE_BUSY)
      throw new Error(`another release holds ${path}; nothing cut`);
    throw error;
  }
  return lock;
};

async function main(args: ReadonlySet<string>): Promise<void> {
  const repo = git(process.cwd(), "rev-parse", "--show-toplevel");
  git(repo, "fetch", "--quiet", "origin", "main", "--tags");
  const mainHead = git(repo, "rev-parse", "origin/main");
  const expected = [...args]
    .find((arg) => arg.startsWith("--expected-sha="))
    ?.slice("--expected-sha=".length);
  if (expected !== undefined && expected !== mainHead) {
    throw new Error(
      `origin/main moved after CI approval: expected ${expected}, fetched ${mainHead}`,
    );
  }
  const argv = [...args];
  const fromIndex = argv.indexOf("--from-sha");
  const source =
    argv.find((arg) => arg.startsWith("--from-sha="))?.slice("--from-sha=".length) ??
    (fromIndex >= 0 ? argv[fromIndex + 1] : mainHead);
  if (source === undefined || !/^[0-9a-f]{40}$/.test(source))
    throw new Error("--from-sha requires a full commit SHA");
  git(repo, "merge-base", "--is-ancestor", source, mainHead);
  const query = args.has("--would-release");
  const api = githubApi(repo);
  // One release at a time per clone: the lock is held until the run ends, the manifest wait included.
  const lock = query || args.has("--dry-run") ? undefined : takeReleaseLock(repo);
  try {
    const tagged = releaseTagOf(repo, source);
    if (tagged !== undefined) {
      if (query || args.has("--dry-run")) {
        console.log(`already tagged: ${tagged.tag} includes source ${source}`);
        if (query) console.log("release");
        return;
      }
      await waitForManifest(repo, tagged);
      console.log(`released: ${tagged.tag} includes source ${source}`);
      return;
    }
    if (!query) {
      const verdict = releaseVerdict(api, REPOSITORY, source);
      if ("refusal" in verdict) throw new Error(verdict.refusal);
    }
    // GitHub lists releases newest first, so the last published one is on the first page: one
    // call. Paging every release (11 pages, 12-11) spent the shared token's hourly limit.
    const lastTag = lastPublishedTag(
      api<PublishedRelease[]>(
        `repos/${REPOSITORY}/releases?per_page=100`,
        "[.[] | {tag_name, draft, prerelease}]",
      ),
    );
    const lastSource = lastTag === undefined ? undefined : sourceOf(repo, lastTag);
    if (lastSource !== undefined) git(repo, "merge-base", "--is-ancestor", lastSource, source);
    // Every release restarts every Mate; one whose artifact carries nothing new is not cut. A
    // minor release changes what the artifact declares, so it is cut whatever else changed.
    if (lastTag !== undefined && lastSource !== undefined && !args.has("--minor")) {
      const changes = serverChangesSince(repo, lastTag, lastSource, source);
      if (changes.length === 0) {
        console.log(
          `nothing to release: no server artifact input changed since ${lastTag} (source ${lastSource})`,
        );
        if (query) console.log("no-release");
        return;
      }
      console.log(
        `server artifact inputs changed since ${lastTag}: ${changes.length} (${changes.slice(0, 5).join(", ")}${changes.length > 5 ? ", …" : ""})`,
      );
    }
    if (query) {
      console.log("release");
      return;
    }
    // A throwaway tree: the release never touches a checkout someone is working in.
    const tree = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-release-"));
    git(repo, "worktree", "add", "--quiet", "--detach", tree, source);
    try {
      const versions = VERSIONED_PACKAGES.map(
        (file) =>
          (
            JSON.parse(NodeFS.readFileSync(NodePath.join(tree, file), "utf8")) as {
              version: string;
            }
          ).version,
      );
      const current = versions[0]!;
      if (versions.some((version) => version !== current)) {
        throw new Error(`the three versions differ: ${versions.join(", ")}`);
      }
      const published = highestTag(git(tree, "ls-remote", "--tags", "origin", "refs/tags/v*"));
      // The newest tag on origin, whoever cut it, must be in this source: a clone cutting from an
      // older main would take every Mate back (12-11: 565 cut 7 s after 564 lacked its commits).
      if (published !== undefined) {
        git(repo, "fetch", "--quiet", "origin", "--tags");
        const newest = `v${published}`;
        const refusal = orderRefusal(
          { tag: newest, source: sourceOf(repo, newest) },
          source,
          isAncestor,
        );
        if (refusal !== undefined) throw new Error(`refused: ${refusal}; nothing cut`);
      }
      const next = nextVersion(current, published, args.has("--minor") ? "minor" : "patch");
      const range = lastSource === undefined ? "HEAD" : `${lastSource}..HEAD`;
      const notes = releaseNotes(
        git(tree, "log", "--first-parent", "--reverse", `--format=${NOTES_LOG_FORMAT}`, range),
      );
      if (notes === "")
        throw new Error(`nothing reached main since the last release ${lastSource?.slice(0, 9)}`);
      const message = releaseMessage(next, notes);
      console.log(
        `source: ${source} (main: ${mainHead}); previous published: ${lastTag ?? "none"}; tag-only release\n${current} → ${next} (published: ${published ?? "none"})\n\n${message}\n`,
      );
      // Historical green commits predate this gate and cannot safely publish detached releases.
      const workflow = NodeFS.readFileSync(
        NodePath.join(tree, ".github/workflows/release.yml"),
        "utf8",
      );
      if (!workflow.includes("  verify:") || !workflow.includes("needs: [build, verify]")) {
        throw new Error(
          `source ${source} predates the release CI publication gate; choose a later green SHA`,
        );
      }
      if (args.has("--dry-run")) return;

      for (const file of VERSIONED_PACKAGES) {
        const path = NodePath.join(tree, file);
        NodeFS.writeFileSync(path, bumpVersion(NodeFS.readFileSync(path, "utf8"), current, next));
      }
      git(tree, "add", ...VERSIONED_PACKAGES);
      // The release worktree shares installed tooling so the normal commit hooks can run.
      NodeFS.symlinkSync(
        NodePath.join(repo, "node_modules"),
        NodePath.join(tree, "node_modules"),
        "dir",
      );
      git(tree, "commit", "--quiet", "-m", message);
      const release = await pushOrWaitForRelease(
        () => releaseTagOf(repo, source),
        () => {
          const tag = `v${next}`;
          const commit = git(tree, "rev-parse", "HEAD");
          git(tree, "tag", "-a", tag, "-m", `mate ${next}`);
          try {
            // Exactly this tag: the fork holds upstream's tags, which origin must never receive.
            git(tree, "push", "--quiet", "origin", `refs/tags/${tag}`);
          } catch (error) {
            // The unpushed tag would clash with origin's on the next `fetch --tags`.
            git(repo, "tag", "-d", tag);
            throw error;
          }
          console.log(`pushed only ${tag}`);
          return { tag, commit, newest: true };
        },
        (tag) => waitForManifest(repo, tag),
      );
      console.log(`released: ${release.tag} serves release.json with its SHA256SUMS checksum`);
    } finally {
      const modules = NodePath.join(tree, "node_modules");
      if (NodeFS.existsSync(modules)) NodeFS.unlinkSync(modules);
      git(tree, "restore", "--staged", "--worktree", ...VERSIONED_PACKAGES);
      git(repo, "worktree", "remove", tree);
    }
  } finally {
    lock?.close();
  }
}

if (import.meta.main) {
  main(new Set(process.argv.slice(2))).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
