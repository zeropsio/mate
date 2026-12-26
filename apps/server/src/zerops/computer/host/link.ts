// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * The way from this computer to its Mate: `ssh zerops@zcp.zerops computer attach` over the project
 * VPN, kept up for as long as the program runs. The computer always dials, so nothing listens on it.
 *
 * While the Mate cannot be reached (asleep, the VPN off or on another project) it tries once a minute
 * at most, and at once when the computer's network changes, which is what a VPN coming up is.
 *
 * @module computer/host/link
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import type * as NodeHttp2 from "node:http2";
import type * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodeProcess from "node:process";

import {
  ATTACH_ELSEWHERE,
  ATTACH_FORGOTTEN,
  encodeHello,
  type Hello,
  SESSION_WINDOW,
  socketOf,
  watchLink,
  WAY_UNKNOWN,
} from "../wire.ts";

const NOWHERE = NodeProcess.platform === "win32" ? "NUL" : "/dev/null";
const FIRST_RETRY_MS = 1_000;
const LAST_RETRY_MS = 60_000;
const NETWORK_LOOK_MS = 3_000;
/** Over the public address no VPN has to come up first, so nobody waits a minute for a deploy. */
const LAST_RETRY_WAY_MS = 10_000;

export type LinkState = "connected" | "unreachable" | "elsewhere" | "forgotten";

export interface LinkOptions {
  /** How the Mate is reached inside the project's network. */
  readonly host: string;
  readonly hello: () => Hello;
  readonly server: NodeHttp2.Http2Server;
  readonly cwd: string;
  readonly said: (state: LinkState, words: string) => void;
  /** What to run in place of ssh; a try of the program on one machine. */
  readonly through?: ReadonlyArray<string> | undefined;
}

/**
 * The project's network is the trust here: the VPN admits only its members, and a Mate's container
 * gets a new host key whenever it is rebuilt, so ssh's own memory of the key would only lock the
 * computer out. It is written nowhere: ssh refuses every host when told of no file at all (`none`).
 * The person's ssh settings and keys take no part.
 */
export const sshArguments = (host: string, hello: string): ReadonlyArray<string> => [
  "-F",
  "none",
  "-T",
  ...[
    "BatchMode=yes",
    "StrictHostKeyChecking=no",
    `UserKnownHostsFile=${NOWHERE}`,
    `GlobalKnownHostsFile=${NOWHERE}`,
    "IdentityFile=none",
    "ConnectTimeout=10",
    "ServerAliveInterval=15",
    "ServerAliveCountMax=2",
    "ControlPath=none",
    "LogLevel=ERROR",
  ].flatMap((option) => ["-o", option]),
  `zerops@${host}`,
  "computer",
  "attach",
  hello,
];

/** How the end of a link reads, from how ssh or `attach` ended. */
export const endedAs = (code: number | null): LinkState =>
  code === ATTACH_FORGOTTEN
    ? "forgotten"
    : code === ATTACH_ELSEWHERE || code === WAY_UNKNOWN
      ? "elsewhere"
      : "unreachable";

/** What tells one network from another: the addresses this computer has. */
const network = (): string =>
  Object.values(NodeOS.networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .map(({ address }) => address)
    .sort()
    .join();

/** Resolves after `ms`, or as soon as the network is not what it was. */
const waitForNetwork = (ms: number) =>
  new Promise<void>((resolve) => {
    const was = network();
    const since = Date.now();
    const look = setInterval(
      () => {
        if (Date.now() - since < ms && network() === was) return;
        clearInterval(look);
        resolve();
      },
      Math.min(NETWORK_LOOK_MS, ms),
    );
  });

/** One link, from dialing to its end. */
const linkOnce = (options: LinkOptions) =>
  new Promise<{ readonly state: LinkState; readonly held: boolean; readonly words: string }>(
    (resolve) => {
      const hello = encodeHello(options.hello());
      const [file = "ssh", ...before] = options.through ?? ["ssh"];
      const args =
        options.through === undefined ? sshArguments(options.host, hello) : [...before, hello];
      const child = NodeChildProcess.spawn(file, [...args], {
        cwd: options.cwd,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      let words = "";
      let held = false;
      let pipes: NodeNet.Socket | undefined;
      let unwatch = () => {};
      child.stderr.on("data", (bytes: Buffer) => {
        words = (words + bytes.toString("utf8")).slice(-1_000);
      });
      const onSession = (session: NodeHttp2.ServerHttp2Session) => {
        session.on("error", () => {});
        // Without it a copy arrives 64 KB a round trip, however fast the network is.
        session.setLocalWindowSize(SESSION_WINDOW);
        // The Mate's first word: until it, ssh may still be refused.
        session.once("remoteSettings", () => {
          held = true;
          options.said("connected", "");
        });
        if (pipes !== undefined) unwatch = watchLink(session, pipes, () => child.kill());
      };
      options.server.once("session", onSession);
      void socketOf(child.stdout, child.stdin).then(
        (link) => {
          pipes = link;
          options.server.emit("connection", link);
        },
        () => child.kill(),
      );
      const end = (code: number | null) => {
        unwatch();
        options.server.off("session", onSession);
        resolve({ state: endedAs(code), held, words: words.trim() });
      };
      child.on("error", (error) => {
        words = error.message;
        end(null);
      });
      child.on("close", end);
    },
  );

/** Keeps the link up until the Mate says it no longer has this computer. */
export const keepLink = async (options: LinkOptions): Promise<void> => {
  let retry = FIRST_RETRY_MS;
  while (true) {
    const { state, held, words } = await linkOnce(options);
    options.said(state, words);
    if (state === "forgotten") return;
    if (held) retry = FIRST_RETRY_MS;
    // Many computers lose their Mates in one deploy: they do not all come back in one moment.
    await waitForNetwork(retry * (0.75 + NodeCrypto.randomInt(500) / 1_000));
    const last =
      options.through !== undefined && state === "unreachable" ? LAST_RETRY_WAY_MS : LAST_RETRY_MS;
    retry = Math.min(last, retry * 2);
  }
};
