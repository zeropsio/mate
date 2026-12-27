// @effect-diagnostics nodeBuiltinImport:off
/**
 * Builds the connector's tunnel (`apps/computer-tunnel`) for every computer.
 *
 *   node scripts/computer-tunnels.ts                 writes the digests the program goes by
 *   node scripts/computer-tunnels.ts --web <dist>    packs them into a built web, for its deploy
 *   node scripts/computer-tunnels.ts --out <folder>  the programs themselves, to try on a computer
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import {
  buildComputerTunnels,
  packedComputerTunnels,
  TUNNEL_DIGESTS,
  tunnelDigests,
  tunnelSource,
} from "./lib/computer-tunnel.ts";

const repository = NodePath.resolve(import.meta.dirname, "..");
const [, , way, folder] = process.argv;

if (way === undefined) {
  const digests = tunnelDigests(await buildComputerTunnels(repository));
  NodeFS.writeFileSync(
    NodePath.join(repository, TUNNEL_DIGESTS),
    `${JSON.stringify({ source: tunnelSource(repository), ...digests }, null, 2)}\n`,
  );
} else if (way === "--web" && folder !== undefined) {
  for (const [path, bytes] of Object.entries(await packedComputerTunnels(repository))) {
    const file = NodePath.join(folder, path);
    NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
    NodeFS.writeFileSync(file, bytes);
  }
} else if (way === "--out" && folder !== undefined) {
  NodeFS.mkdirSync(folder, { recursive: true });
  for (const [target, bytes] of Object.entries(await buildComputerTunnels(repository))) {
    const end = target.startsWith("windows") ? ".exe" : "";
    NodeFS.writeFileSync(NodePath.join(folder, `mate-tunnel-${target}${end}`), bytes, {
      mode: 0o755,
    });
  }
} else {
  throw new Error("node scripts/computer-tunnels.ts [--web <dist> | --out <folder>]");
}
