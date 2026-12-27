// @effect-diagnostics nodeBuiltinImport:off globalFetch:off
/**
 * The program's next version, from where Zerops' downloads are (`CONNECTOR_RELEASES`) and never from a
 * Mate: so what runs here is ours also where the Mate may only exchange files. `latest.json` there names the
 * live version and its digest; anything else it answers, or no answer, changes nothing.
 *
 * @module computer/host/update
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeTls from "node:tls";

import {
  CONNECTOR_RELEASES,
  CONNECTOR_RELEASES_HERE,
  olderVersion,
  readConnectorLatest,
} from "@t3tools/shared/connectorReleases";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";

import { RELEASE } from "./release.ts";

/** What the program answers to `check`: a page served in its place, or half of it, does not say this. */
export const CHECK_WORDS = "zerops-mate-connector";
const CHECK_MS = 20_000;
const READY_MS = 180_000;

/** Whether a program saved at `file` starts on this computer, before it takes the place of one that does. */
export const startsWell = (node: string, file: string): boolean => {
  const said = NodeChildProcess.spawnSync(node, [file, "check"], {
    encoding: "utf8",
    timeout: CHECK_MS,
    windowsHide: true,
  });
  return said.status === 0 && said.stdout.trim() === CHECK_WORDS;
};

/** Whether a next program has all it needs here, its tunnel too, while this one still runs. */
export const readyWell = (node: string, file: string, root: string): Promise<boolean> =>
  new Promise((resolve) => {
    NodeChildProcess.execFile(
      node,
      [file, "ready", root],
      { timeout: READY_MS, windowsHide: true },
      (error) => resolve(error === null),
    );
  });

const WAIT_MS = 60_000;
const MOST_BYTES = 32 * 1024 * 1024;

export const digestOf = (bytes: Uint8Array): string =>
  NodeCrypto.createHash("sha256").update(bytes).digest("hex");

/** The web's or a Mate's address, whole; only a try on this very computer goes without TLS. */
export const addressOf = (from: string | undefined): string | undefined => {
  try {
    const url = new URL(from ?? DEFAULT_HOSTED_APP_URL);
    const here = url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
    return url.protocol === "https:" || here ? url.origin : undefined;
  } catch {
    return undefined;
  }
};

/** Where the program and its tunnel come from: `from` counts only where it is this very computer. */
export const releasesOf = (from: string | undefined): string => {
  const address = addressOf(from);
  return address?.startsWith("http:") ? `${address}${CONNECTOR_RELEASES_HERE}` : CONNECTOR_RELEASES;
};

/** A computer whose administrator put a certificate of theirs into the system trusts it here too. */
export const trustSystem = (): void => {
  try {
    NodeTls.setDefaultCACertificates([
      ...NodeTls.getCACertificates("default"),
      ...NodeTls.getCACertificates("system"),
    ]);
  } catch {
    // Node.js's own list stays.
  }
};

/** What stands at the address, whole; nothing where it is not there. Its caller knows its digest or its shape. */
export const getWhole = async (url: string): Promise<Buffer | undefined> => {
  const answer = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (!answer.ok || answer.body === null) return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of answer.body) {
    size += chunk.length;
    if (size > MOST_BYTES) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

/**
 * The live program where it is another than the one that `runs`, and not an older one; nothing when it is
 * not whole or not there.
 */
export const nextProgram = async (
  from: string | undefined,
  runs: string,
  version: string | undefined = RELEASE?.version,
): Promise<Buffer | undefined> => {
  const releases = releasesOf(from);
  try {
    const said = await getWhole(`${releases}/latest/download/latest.json`);
    const latest = said && readConnectorLatest(JSON.parse(said.toString("utf8")));
    if (latest === undefined || latest.program === runs) return undefined;
    if (version !== undefined && olderVersion(latest.version, version)) return undefined;
    const program = await getWhole(`${releases}/download/v${latest.version}/program.mjs`);
    return program !== undefined && digestOf(program) === latest.program ? program : undefined;
  } catch {
    return undefined;
  }
};
