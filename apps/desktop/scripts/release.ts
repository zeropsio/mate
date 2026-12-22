#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- a release script over gh.
/**
 * Publishes the Mac app from a clean checkout of a commit on main: `node scripts/release.ts 1.0.1`
 * builds it and puts it out as the pre-release `desktop-v1.0.1` of this repository, which
 * get.zerops.io follows as mate-desktop. It is always a pre-release: GitHub names none of those
 * latest, and Mates and HQ read the latest release here for the server package.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import { MAC_BUILDS } from "@t3tools/shared/desktopReleases";

const REPOSITORY = "zeropsio/mate";
const root = NodePath.resolve(import.meta.dirname, "..");
// A maintainer may point MATE_GH at a wrapper holding the release token.
const GH = process.env.MATE_GH || "gh";
const ask = (command: string, ...args: string[]) =>
  NodeChildProcess.execFileSync(command, args, { cwd: root, encoding: "utf8" }).trim();

const version = process.argv[2] ?? "";
const tag = `desktop-v${version}`;
const commit = ask("git", "rev-parse", "HEAD");
if (ask("git", "status", "--porcelain") !== "") throw new Error("The checkout has changes");
ask("git", "fetch", "--quiet", "origin", "main");
ask("git", "merge-base", "--is-ancestor", commit, "origin/main");

NodeChildProcess.execFileSync("node", ["scripts/build.ts", version], {
  cwd: root,
  stdio: "inherit",
});
const latest = () => ask(GH, "api", `repos/${REPOSITORY}/releases/latest`, "--jq", ".tag_name");
console.log(
  ask(
    GH,
    ...["release", "create", tag, "--repo", REPOSITORY, "--target", commit],
    ...["--prerelease", "--latest=false", "--title", `Zerops Mate for Mac ${version}`],
    ...["--notes", "Install it from https://mate.zerops.io/mac"],
    ...[...Object.values(MAC_BUILDS), "latest.json"].map((name) => `release/${name}`),
  ),
);
if (latest() === tag)
  throw new Error(
    `${tag} is this repository's latest release: flag it a pre-release now, Mates read it`,
  );
