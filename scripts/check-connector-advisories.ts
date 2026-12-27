#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Repository check CLI over Go's advisories.
/**
 * Fails on a known vulnerability the connector's tunnel (`apps/computer-tunnel`) really calls: in Go itself,
 * WireGuard or the network it carries, on any of the systems it is built for. It runs on people's own
 * computers, so nobody but us brings them a fix: raise the version in its go.mod, or `GO_VERSION` in
 * `scripts/lib/computer-tunnel.ts`, and landing that publishes it (`scripts/release-connector.ts`).
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { GO_VERSION, TUNNEL_SOURCE } from "./lib/computer-tunnel.ts";

const GOVULNCHECK = "golang.org/x/vuln/cmd/govulncheck@v1.11.0";
/** How govulncheck ends when it found something; any other end but 0 is no answer, which is not clean. */
const FOUND = 3;

const root = NodePath.resolve(import.meta.dirname, "..");
const bin = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-govulncheck-"));
try {
  NodeChildProcess.execFileSync("go", ["install", GOVULNCHECK], {
    env: { ...process.env, GOBIN: bin, GOTOOLCHAIN: GO_VERSION },
    stdio: "inherit",
  });
  const ended = ["darwin", "linux", "windows"].map((GOOS) => {
    console.log(`connector's tunnel on ${GOOS}`);
    return NodeChildProcess.spawnSync(NodePath.join(bin, "govulncheck"), ["./..."], {
      cwd: NodePath.join(root, TUNNEL_SOURCE),
      env: { ...process.env, GOOS, GOTOOLCHAIN: GO_VERSION },
      stdio: "inherit",
    }).status;
  });
  const failed = ended.filter((status) => status !== 0);
  console.log(
    failed.length === 0
      ? "connector advisories: none reach it"
      : failed.every((status) => status === FOUND)
        ? "connector advisories: the ones above reach it; raise what they name and land it"
        : "connector advisories: govulncheck gave no answer; run it again",
  );
  process.exitCode = failed.length === 0 ? 0 : 1;
} finally {
  NodeFS.rmSync(bin, { recursive: true, force: true });
}
