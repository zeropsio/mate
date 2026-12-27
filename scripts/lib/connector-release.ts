// @effect-diagnostics nodeBuiltinImport:off -- A build's own step, before any Effect runtime.
/**
 * One version of the connector as it is published: `latest.json` with its version and the digest of its
 * program, the program, and the tunnel for each kind of computer, packed. The program names the
 * version and the digests of its own tunnels, so what fits together stays together.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeZlib from "node:zlib";

import type { build as viteBuild } from "vite-plus";

import type { ConnectorLatest } from "@t3tools/shared/connectorReleases";

import { buildComputerProgram } from "./computer-program.ts";
import { buildComputerTunnels } from "./computer-tunnel.ts";

export const digestOf = (bytes: string | Uint8Array): string =>
  NodeCrypto.createHash("sha256").update(bytes).digest("hex");

export async function buildConnectorRelease(
  build: typeof viteBuild,
  repositoryRoot: string,
  version: string,
  built?: Readonly<Record<string, Buffer>>,
): Promise<{
  readonly latest: ConnectorLatest;
  readonly files: Readonly<Record<string, string | Buffer>>;
}> {
  const tunnels = Object.entries(built ?? (await buildComputerTunnels(repositoryRoot)));
  const program = await buildComputerProgram(build, repositoryRoot, {
    version,
    tunnels: Object.fromEntries(tunnels.map(([target, bytes]) => [target, digestOf(bytes)])),
  });
  const latest = { version, program: digestOf(program) };
  return {
    latest,
    files: {
      "latest.json": `${JSON.stringify(latest)}\n`,
      "program.mjs": program,
      ...Object.fromEntries(
        tunnels.map(([target, bytes]) => [
          `mate-tunnel-${target}.gz`,
          NodeZlib.gzipSync(bytes, { level: 9 }),
        ]),
      ),
    },
  };
}
