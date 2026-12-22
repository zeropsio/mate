#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- a build script over electron-builder.
/**
 * Builds the Mac app for both chips and what its source needs beside it, in `release/`:
 * `node scripts/build.ts 1.0.1`. The files keep one name in every version, so the page that offers them
 * links to the newest without asking which it is. The version is the release's own, not package.json's, which moves with the Mate's.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { MAC_BUILDS } from "@t3tools/shared/desktopReleases";

import { readLatest } from "../src/latest.ts";

const root = NodePath.resolve(import.meta.dirname, "..");
const out = NodePath.join(root, "release");
const version = process.argv[2] ?? "";
const run = (command: string, ...args: string[]) =>
  NodeChildProcess.execFileSync(command, args, { cwd: root, stdio: "inherit" });

if (!/^\d+\.\d+\.\d+$/u.test(version))
  throw new Error("Name the version: node scripts/build.ts 1.0.1");
NodeFS.rmSync(out, { recursive: true, force: true });
run("vp", "pack");
const files: Record<string, { name: string; sha256: string }> = {};
for (const arch of ["arm64", "x64"] as const) {
  run(
    "vp",
    "exec",
    "electron-builder",
    "--mac",
    `--${arch}`,
    `-c.extraMetadata.version=${version}`,
  );
  const app = NodePath.join(out, arch === "arm64" ? "mac-arm64" : "mac", "Zerops Mate.app");
  run("codesign", "--verify", "--deep", "--strict", app);
  const name = MAC_BUILDS[arch];
  const archive = NodePath.join(out, name);
  run("ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", app, archive);
  files[`mac-${arch}`] = {
    name,
    sha256: NodeCrypto.createHash("sha256").update(NodeFS.readFileSync(archive)).digest("hex"),
  };
}
const latest = readLatest({ version, files });
if (latest === null) throw new Error("The app would refuse this latest.json");
NodeFS.writeFileSync(NodePath.join(out, "latest.json"), `${JSON.stringify(latest, null, 2)}\n`);
