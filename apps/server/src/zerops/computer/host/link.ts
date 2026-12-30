// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * The link from this computer to its Mate: `ssh zerops@zcp.zerops computer attach` inside the project's
 * private network, by the connector's own way into it (`way.ts`), or by the computer's VPN on one that
 * has none yet. It is kept up for as long as the program runs. The computer always dials, so nothing
 * listens on it.
 *
 * While the Mate cannot be reached (asleep, no network) it tries once a minute at most, and at once when
 * the computer's network changes.
 *
 * @module computer/host/link
 */
import * as NodeChildProcess from "node:child_process";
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
} from "../wire.ts";

const NOWHERE = NodeProcess.platform === "win32" ? "NUL" : "/dev/null";
const FIRST_RETRY_MS = 1_000;
const LAST_RETRY_MS = 60_000;
const NETWORK_LOOK_MS = 3_000;
/** A Mate from before it asked whether a computer is there never says that it kept one. */
const KEPT_BY_MS = 60_000;

export type LinkState = "connected" | "unreachable" | "elsewhere" | "forgotten";

export interface LinkOptions {
  /** How the Mate is reached inside the project's network. */
  readonly host: string;
  readonly hello: () => Hello;
  readonly server: NodeHttp2.Http2Server;
  readonly cwd: string;
  readonly said: (state: LinkState, words: string) => void;
  /** The Mate has this computer among its own: from the first link that lives to it. */
  readonly kept: () => void;
  /** What ssh runs to reach the Mate; nothing where the computer's own network does. */
  readonly proxy?: () => string | undefined;
  /** Whether the Mate, asked from outside, forgot this computer. */
  readonly forgotten?: () => Promise<boolean>;
  /** Given what ends each link; the next one follows by itself. */
  readonly cuts?: (cut: () => void) => void;
  /** What to run in place of ssh; a try of the program on one machine. */
  readonly through?: ReadonlyArray<string> | undefined;
}

/**
 * The project's network is the trust here: it admits only keys its members let in, and a Mate's container
 * gets a new host key whenever it is rebuilt, so ssh's own memory of the key would only lock the
 * computer out. It is written nowhere: ssh refuses every host when told of no file at all (`none`).
 * The person's ssh settings and keys take no part.
 */
export const sshArguments = (
  host: string,
  hello: string,
  proxy?: string,
): ReadonlyArray<string> => [
  "-F",
  "none",
  "-T",
  ...[
    "BatchMode=yes",
    "StrictHostKeyChecking=no",
    `UserKnownHostsFile=${NOWHERE}`,
    `GlobalKnownHostsFile=${NOWHERE}`,
    "IdentityFile=none",
    // The tunnel's own waits end before this, so that its reason is what is read (`heldBack`).
    proxy === undefined ? "ConnectTimeout=10" : "ConnectTimeout=30",
    "ServerAliveInterval=15",
    "ServerAliveCountMax=2",
    "ControlPath=none",
    "LogLevel=ERROR",
    ...(proxy === undefined ? [] : [`ProxyCommand=${proxy}`]),
  ].flatMap((option) => ["-o", option]),
  `zerops@${host}`,
  "computer",
  "attach",
  hello,
];

/** How the end of a link reads, from how ssh or `attach` ended. */
export const endedAs = (code: number | null): LinkState =>
  code === ATTACH_FORGOTTEN ? "forgotten" : code === ATTACH_ELSEWHERE ? "elsewhere" : "unreachable";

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
        options.through === undefined
          ? sshArguments(options.host, hello, options.proxy?.())
          : [...before, hello];
      const child = NodeChildProcess.spawn(file, [...args], {
        cwd: options.cwd,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      options.cuts?.(() => child.kill());
      let words = "";
      let held = false;
      let unwatch = () => {};
      let waitsForKept: NodeJS.Timeout | undefined;
      child.stderr.on("data", (bytes: Buffer) => {
        words = (words + bytes.toString("utf8")).slice(-1_000);
      });
      const onSession = (link: NodeNet.Socket) => (session: NodeHttp2.ServerHttp2Session) => {
        session.on("error", () => {});
        // Without it a copy arrives 64 KB a round trip, however fast the network is.
        session.setLocalWindowSize(SESSION_WINDOW);
        // The Mate's first word: until it, ssh may still be refused.
        session.once("remoteSettings", () => {
          held = true;
          options.said("connected", "");
          waitsForKept = setTimeout(taken, KEPT_BY_MS);
        });
        const taken = () => {
          clearTimeout(waitsForKept);
          options.kept();
        };
        // It asks nothing before it wrote this computer down: a link can end between its first word and that.
        session.once("ping", taken);
        unwatch = watchLink(session, link, () => child.kill());
      };
      let waits = (_session: NodeHttp2.ServerHttp2Session) => {};
      void socketOf(child.stdout, child.stdin).then(
        (link) => {
          waits = onSession(link);
          options.server.once("session", waits);
          options.server.emit("connection", link);
        },
        () => child.kill(),
      );
      const end = (code: number | null) => {
        unwatch();
        clearTimeout(waitsForKept);
        options.server.off("session", waits);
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
    else if (await options.forgotten?.()) {
      options.said("forgotten", "");
      return;
    }
    await waitForNetwork(retry);
    retry = Math.min(LAST_RETRY_MS, retry * 2);
  }
};
