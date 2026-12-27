// @effect-diagnostics nodeBuiltinImport:off globalFetch:off
/**
 * The program's next version, from the address its first setup came from and never from a Mate: so
 * what runs here is ours also where the Mate may only exchange files. That address serves one
 * program, the one that is live, and beside it its digest; anything else it answers changes nothing.
 *
 * @module computer/host/update
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeTls from "node:tls";

import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";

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

const DIGEST_PATH = "/computer/program.sha256";
const PROGRAM_PATH = "/computer/program.mjs";
const WAIT_MS = 60_000;
const MOST_BYTES = 32 * 1024 * 1024;

export const digestOf = (bytes: Uint8Array): string =>
  NodeCrypto.createHash("sha256").update(bytes).digest("hex");

/** The address to ask, whole; only a try on this very computer goes without TLS. */
export const addressOf = (from: string | undefined): string | undefined => {
  try {
    const url = new URL(from ?? DEFAULT_HOSTED_APP_URL);
    const here = url.protocol === "http:" && url.hostname === "127.0.0.1";
    return url.protocol === "https:" || here ? url.origin : undefined;
  } catch {
    return undefined;
  }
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

/** What stands at the address, whole; nothing where it is not there. */
export const getWhole = async (url: string): Promise<Buffer | undefined> => {
  const answer = await fetch(url, {
    // Another address is not the one the person trusted.
    redirect: "error",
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

/** The live program where it is another than the one that `runs`; nothing when it is not whole or not there. */
export const nextProgram = async (
  from: string | undefined,
  runs: string,
): Promise<Buffer | undefined> => {
  const address = addressOf(from);
  if (address === undefined) return undefined;
  try {
    const digest = (await getWhole(`${address}${DIGEST_PATH}`))?.toString("utf8").trim() ?? "";
    if (!/^[0-9a-f]{64}$/.test(digest) || digest === runs) return undefined;
    const program = await getWhole(`${address}${PROGRAM_PATH}`);
    return program !== undefined && digestOf(program) === digest ? program : undefined;
  } catch {
    return undefined;
  }
};
