// @effect-diagnostics nodeBuiltinImport:off globalTimers:off -- a plain Electron shell, no Effect runtime.
/**
 * The app's own new versions. macOS lets Electron's updater replace only an app signed by a paid
 * Apple account, so this one does it itself: the download is checked against the checksum its
 * source names, unpacked beside the old bundle, and put in the old bundle's place as the app quits.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeStream from "node:stream";
import * as NodeStreamPromises from "node:stream/promises";
import type * as NodeStreamWeb from "node:stream/web";
import * as NodeUtil from "node:util";
import { app, net } from "electron";

import { fileFor, isNewer, readLatest } from "./latest.ts";

const run = NodeUtil.promisify(NodeChildProcess.execFile);

const CHECK_EVERY_MS = 4 * 60 * 60_000;

interface Ready {
  readonly version: string;
  /** The new bundle, unpacked and whole. */
  readonly bundle: string;
}

/** `/Applications/Zerops Mate.app`, from the executable inside it. */
const ownBundle = () => NodePath.resolve(app.getPath("exe"), "../../..");

/** This Mac's build: an app made for the other chip moves to its own at the next version. */
const build = () =>
  // oxlint-disable-next-line t3code/no-global-process-runtime -- no Effect runtime to inject it.
  app.runningUnderARM64Translation ? "mac-arm64" : `mac-${process.arch}`;

/** macOS runs an app opened from its download from a read-only copy: nothing there to replace. */
function mayReplace(bundle: string): boolean {
  if (!bundle.endsWith(".app") || bundle.includes("/AppTranslocation/")) return false;
  try {
    NodeFS.accessSync(NodePath.dirname(bundle), NodeFS.constants.W_OK);
    NodeFS.accessSync(bundle, NodeFS.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

async function download(address: string, sha256: string, path: string): Promise<void> {
  const answer = await net.fetch(address);
  if (!answer.ok || answer.body === null) throw new Error(`${address} answered ${answer.status}`);
  const hash = NodeCrypto.createHash("sha256");
  await NodeStreamPromises.pipeline(
    NodeStream.Readable.fromWeb(answer.body as NodeStreamWeb.ReadableStream),
    new NodeStream.Transform({
      transform(chunk: Buffer, _encoding, done) {
        hash.update(chunk);
        done(null, chunk);
      },
    }),
    NodeFS.createWriteStream(path),
  );
  if (hash.digest("hex") !== sha256) throw new Error(`${address} is not the file its source names`);
}

export function followUpdates(source: string, tell: (version: string) => void) {
  const own = ownBundle();
  // Beside the app, not in the profile: a rename puts it in place only on the same disk.
  const folder = NodePath.join(NodePath.dirname(own), `.${NodePath.basename(own)}.new`);
  let ready: Ready | null = null;
  let checking = false;
  let asked = false;
  let restart = false;

  const check = async () => {
    const answer = await net.fetch(`${source}/latest/download/latest.json`, { cache: "no-store" });
    if (!answer.ok) return;
    const latest = readLatest(await answer.json());
    if (latest === null || !isNewer(latest.version, app.getVersion())) return;
    const file = fileFor(latest, build());
    if (file === null) return;
    NodeFS.rmSync(folder, { recursive: true, force: true });
    NodeFS.mkdirSync(folder, { recursive: true });
    const archive = NodePath.join(folder, "app.zip");
    await download(`${source}/download/v${latest.version}/${file.name}`, file.sha256, archive);
    await run("/usr/bin/ditto", ["-x", "-k", archive, folder]);
    NodeFS.rmSync(archive);
    const name = NodeFS.readdirSync(folder).find((entry) => entry.endsWith(".app"));
    if (name === undefined) return;
    ready = { version: latest.version, bundle: NodePath.join(folder, name) };
    tell(ready.version);
  };
  const look = () => {
    // A version that waits for the quit stays whole; a newer one comes after it.
    if (checking || ready !== null) return;
    checking = true;
    void check()
      // No network or no source: the next look asks again.
      .catch(() => undefined)
      .finally(() => {
        checking = false;
      });
  };

  if (mayReplace(own)) {
    look();
    setInterval(look, CHECK_EVERY_MS);
  }

  // A page may stop a restart to keep its unsaved work: the quit after it is a plain one.
  app.on("before-quit", () => {
    restart = asked;
    asked = false;
  });
  app.on("will-quit", () => {
    if (ready === null) return;
    const old = NodePath.join(NodePath.dirname(own), `.${NodePath.basename(own)}.old`);
    try {
      NodeFS.rmSync(old, { recursive: true, force: true });
      NodeFS.renameSync(own, old);
      try {
        NodeFS.renameSync(ready.bundle, own);
      } catch (cause) {
        NodeFS.renameSync(old, own);
        throw cause;
      }
      NodeFS.rmSync(old, { recursive: true, force: true });
      NodeFS.rmSync(folder, { recursive: true, force: true });
    } catch {
      // The old app stands as it was; the next start downloads again.
    }
    if (restart) app.relaunch();
  });

  return {
    ready: () => ready?.version ?? null,
    restart: () => {
      if (ready === null) return;
      asked = true;
      app.quit();
    },
  };
}
