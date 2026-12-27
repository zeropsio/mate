// @effect-diagnostics nodeBuiltinImport:off
/** The tunnel of the connector's program (`apps/computer-tunnel`), built for each kind of computer. */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

export const TUNNEL_SOURCE = "apps/computer-tunnel";
/** The Go they are built with; whatever Go is there fetches this one itself. */
export const GO_VERSION = "go1.26.12";
const TUNNEL_TARGETS = [
  "darwin-arm64",
  "darwin-amd64",
  "linux-arm64",
  "linux-amd64",
  "windows-amd64",
  "windows-arm64",
] as const;

/** The program's tunnel for each kind of computer (`apps/computer-tunnel`), by target. */
export async function buildComputerTunnels(
  repositoryRoot: string,
): Promise<Readonly<Record<string, Buffer>>> {
  const out = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-tunnel-"));
  const run = NodeUtil.promisify(NodeChildProcess.execFile);
  try {
    const built: Record<string, Buffer> = {};
    // One after another: Go fills the machine's cores with each, and they share its cache.
    for (const target of TUNNEL_TARGETS) {
      const [os, arch] = target.split("-");
      const file = NodePath.join(out, target);
      await run(
        "go",
        ["build", "-trimpath", "-buildvcs=false", "-ldflags", "-s -w -buildid=", "-o", file, "."],
        {
          cwd: NodePath.join(repositoryRoot, TUNNEL_SOURCE),
          env: {
            ...process.env,
            CGO_ENABLED: "0",
            GOOS: os,
            GOARCH: arch,
            // Whatever a host sets of its own would make other bytes.
            GOAMD64: "v1",
            GOARM64: "v8.0",
            GOFLAGS: "",
            GOWORK: "off",
            GOEXPERIMENT: "",
            GOTOOLCHAIN: GO_VERSION,
          },
        },
      );
      built[target] = NodeFS.readFileSync(file);
    }
    return built;
  } finally {
    NodeFS.rmSync(out, { recursive: true, force: true });
  }
}
