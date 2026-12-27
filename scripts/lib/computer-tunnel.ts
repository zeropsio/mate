// @effect-diagnostics nodeBuiltinImport:off
/**
 * The tunnel of the connector's program (`apps/computer-tunnel`), built for each kind of computer. Apart
 * from the program's own build, so a deploy runs it with Node and Go alone.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import * as NodeZlib from "node:zlib";

const TUNNEL_SOURCE = "apps/computer-tunnel";
/** The digests the program goes by. Any host's Go of this version makes the same bytes of the same source. */
export const TUNNEL_DIGESTS = "apps/server/src/zerops/computer/host/tunnels.json";
const GO_VERSION = "go1.25.6";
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

/** What the tunnels are built from, as one digest: a change of it without new digests is found with no Go. */
export function tunnelSource(repositoryRoot: string): string {
  const folder = NodePath.join(repositoryRoot, TUNNEL_SOURCE);
  const hash = NodeCrypto.createHash("sha256").update(GO_VERSION);
  for (const name of NodeFS.readdirSync(folder).toSorted()) {
    if (!/^(?:go\.(?:mod|sum)|.*\.go)$/.test(name) || name.endsWith("_test.go")) continue;
    hash.update(`${name}\0`).update(NodeFS.readFileSync(NodePath.join(folder, name)));
  }
  return hash.digest("hex");
}

export const tunnelDigests = (
  tunnels: Readonly<Record<string, Buffer>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(tunnels).map(([target, bytes]) => [
      target,
      NodeCrypto.createHash("sha256").update(bytes).digest("hex"),
    ]),
  );

/** Where the web serves a tunnel: `tunnelPath` of the program's `way.ts` asks for the same. */
export const tunnelFile = (target: string, digest: string): string =>
  `computer/mate-tunnel-${target}-${digest.slice(0, 16)}.gz`;

/**
 * The tunnels as the web serves them, by path. They must be the very ones the program names, or no
 * computer would take them.
 */
export async function packedComputerTunnels(
  repositoryRoot: string,
): Promise<Readonly<Record<string, Buffer>>> {
  const tunnels = await buildComputerTunnels(repositoryRoot);
  const digests = tunnelDigests(tunnels);
  const { source: _source, ...named } = JSON.parse(
    NodeFS.readFileSync(NodePath.join(repositoryRoot, TUNNEL_DIGESTS), "utf8"),
  ) as Readonly<Record<string, string>>;
  if (!NodeUtil.isDeepStrictEqual(digests, named)) {
    throw new Error(
      `The connector's tunnel is not the one its program names: run node scripts/computer-tunnels.ts and commit ${TUNNEL_DIGESTS}`,
    );
  }
  return Object.fromEntries(
    Object.entries(tunnels).map(([target, bytes]) => [
      tunnelFile(target, digests[target]!),
      NodeZlib.gzipSync(bytes, { level: 9 }),
    ]),
  );
}
