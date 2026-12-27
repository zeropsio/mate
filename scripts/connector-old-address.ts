// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalFetch:off -- a step of the web's deploy, whose install leaves out the scripts' own packages.
/**
 * Puts the live connector where one from before get.zerops.io looks for its next version, on the web:
 *
 *   node scripts/connector-old-address.ts <dist>
 *
 * It takes any published version, and looks there no more once it runs that. So an old copy is as good as
 * the newest, and a web is deployed without one when get.zerops.io does not answer.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import {
  CONNECTOR_RELEASES,
  readConnectorLatest,
} from "../packages/shared/src/connectorReleases.ts";

const folder = NodePath.join(process.argv[2] ?? "", "computer");
const get = async (path: string) => {
  const answer = await fetch(`${CONNECTOR_RELEASES}/${path}`, {
    signal: AbortSignal.timeout(60_000),
  });
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
};
try {
  const latest = readConnectorLatest(
    JSON.parse((await get("latest/download/latest.json")).toString("utf8")),
  );
  if (latest === undefined) throw new Error("latest.json names no version");
  const program = await get(`download/v${latest.version}/program.mjs`);
  if (NodeCrypto.createHash("sha256").update(program).digest("hex") !== latest.program) {
    throw new Error("program.mjs is not the one latest.json names");
  }
  NodeFS.mkdirSync(folder, { recursive: true });
  NodeFS.writeFileSync(NodePath.join(folder, "program.mjs"), program);
  NodeFS.writeFileSync(NodePath.join(folder, "program.sha256"), `${latest.program}\n`);
  console.log(`connector ${latest.version} at its old address`);
} catch (error) {
  console.log(`no connector at its old address: ${String(error)}`);
}
