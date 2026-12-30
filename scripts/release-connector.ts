#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- a release script over git and gh.
/**
 * Publishes the connector of the commit it stands on, where that is another than the live one:
 *
 *   node scripts/release-connector.ts                 the next version, as the pre-release connector-vX.Y.Z
 *   node scripts/release-connector.ts --out <folder>  only its files, to look at or try
 *
 * get.zerops.io follows these releases as mate-connector (`packages/shared/src/connectorReleases.ts`), and
 * every connected computer takes the newest within an hour, once nothing runs there. It is always a
 * pre-release: GitHub names none of those latest, and Mates and HQ read the latest release here for
 * the server package.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import * as NodeUtil from "node:util";

import { build } from "vite-plus";

import {
  CONNECTOR_RELEASES,
  olderVersion,
  readConnectorLatest,
} from "@t3tools/shared/connectorReleases";

import { buildComputerTunnels } from "./lib/computer-tunnel.ts";
import { buildConnectorRelease } from "./lib/connector-release.ts";

const REPOSITORY = "zeropsio/mate";
const PREFIX = "connector-v";
const FIRST = "1.0.0";

/** The live version and its commit among `git ls-remote --tags`' lines. */
export function liveConnector(
  lsRemote: string,
): { readonly version: string; readonly commit: string } | undefined {
  return lsRemote
    .split("\n")
    .flatMap((line) => {
      const [, commit, version] =
        /^([0-9a-f]{40,64})\trefs\/tags\/connector-v(\d+\.\d+\.\d+)$/u.exec(line) ?? [];
      return commit === undefined || version === undefined ? [] : [{ commit, version }];
    })
    .reduce<{ readonly version: string; readonly commit: string } | undefined>(
      (live, one) => (live === undefined || olderVersion(live.version, one.version) ? one : live),
      undefined,
    );
}

/** The version after the live one. */
export const nextConnector = (live: string | undefined): string => {
  if (live === undefined) return FIRST;
  const [major, minor, patch] = live.split(".").map(Number);
  return `${major}.${minor}.${(patch ?? 0) + 1}`;
};

export async function waitForConnector(
  version: string,
  request: typeof fetch = fetch,
  pause: (ms: number) => Promise<void> = NodeTimersPromises.setTimeout,
  now = () => performance.now(),
): Promise<void> {
  const url = `${CONNECTOR_RELEASES}/latest/download/latest.json`;
  const deadline = now() + 600_000;
  for (let attempt = 0; attempt < 60; attempt++) {
    const start = now();
    if (start >= deadline) break;
    const next = Math.min(start + 10_000, deadline);
    try {
      const signal = AbortSignal.timeout(Math.ceil(next - start));
      const answer = await request(url, { signal });
      const latest = answer.ok ? readConnectorLatest(await answer.json()) : undefined;
      if (latest && !olderVersion(latest.version, version)) return;
    } catch {
      // The public address may still be updating.
    }
    const left = next - now();
    if (left > 0) await pause(left);
  }
  throw new Error(`${url} did not serve connector ${version} or newer within ten minutes`);
}

async function release(out: string | undefined): Promise<void> {
  const root = NodePath.resolve(import.meta.dirname, "..");
  // A maintainer may point MATE_GH at a wrapper holding the release token.
  const gh = process.env.MATE_GH || "gh";
  const ask = (command: string, ...args: string[]) =>
    NodeChildProcess.execFileSync(command, args, { cwd: root, encoding: "utf8" }).trim();
  const tunnels = await buildComputerTunnels(root);
  const write = async (version: string, folder: string) => {
    const { files } = await buildConnectorRelease(build, root, version, tunnels);
    NodeFS.mkdirSync(folder, { recursive: true });
    const paths = Object.entries(files).map(([name, bytes]) => {
      const path = NodePath.join(folder, name);
      NodeFS.writeFileSync(path, bytes);
      return path;
    });
    const said = ask(process.execPath, NodePath.join(folder, "program.mjs"), "check");
    if (said !== "zerops-mate-connector") throw new Error(`The program does not start: ${said}`);
    return paths;
  };
  if (out !== undefined) {
    await write("0.0.0", NodePath.resolve(out));
    return;
  }

  const commit = ask("git", "rev-parse", "HEAD");
  if (ask("git", "status", "--porcelain") !== "") throw new Error("The checkout has changes");
  ask("git", "fetch", "--quiet", "origin", "main");
  ask("git", "merge-base", "--is-ancestor", commit, "origin/main");
  const live = liveConnector(ask("git", "ls-remote", "--tags", "origin", `refs/tags/${PREFIX}*`));
  if (live !== undefined) {
    if (ask("git", "merge-base", commit, live.commit) === commit) {
      console.log(`already released: ${PREFIX}${live.version} is of this commit or a newer one`);
      return waitForConnector(live.version);
    }
    const latest = readConnectorLatest(
      JSON.parse(
        ask(
          gh,
          "release",
          "download",
          `${PREFIX}${live.version}`,
          "--repo",
          REPOSITORY,
          "--pattern",
          "latest.json",
          "--output",
          "-",
        ),
      ),
    );
    if (latest === undefined) throw new Error(`${PREFIX}${live.version} has no whole latest.json`);
    const same = await buildConnectorRelease(build, root, live.version, tunnels);
    if (same.latest.program === latest.program) {
      console.log(`nothing new: ${PREFIX}${live.version} is this commit's connector`);
      return waitForConnector(live.version);
    }
  }

  const version = nextConnector(live?.version);
  const tag = `${PREFIX}${version}`;
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-connector-"));
  try {
    const files = await write(version, folder);
    console.log(
      ask(
        gh,
        "release",
        "create",
        tag,
        "--repo",
        REPOSITORY,
        "--target",
        commit,
        "--prerelease",
        "--latest=false",
        "--title",
        `Zerops Mate Connector ${version}`,
        "--notes",
        "It updates itself. Mate shows the line that connects a computer.",
        ...files,
      ),
    );
  } finally {
    NodeFS.rmSync(folder, { recursive: true, force: true });
  }
  if (ask(gh, "api", `repos/${REPOSITORY}/releases/latest`, "--jq", ".tag_name") === tag) {
    throw new Error(
      `${tag} is this repository's latest release: flag it a pre-release now, Mates read it`,
    );
  }
  await waitForConnector(version);
  console.log(`RELEASED ${tag} ${commit}`);
}

if (import.meta.main) {
  const { values } = NodeUtil.parseArgs({ options: { out: { type: "string" } } });
  await release(values.out);
}
