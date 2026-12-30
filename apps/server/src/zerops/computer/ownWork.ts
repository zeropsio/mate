// @effect-diagnostics nodeBuiltinImport:off
/**
 * Whether the Mate's own service asks at a computer's socket: its agents, their crew, the terminal in
 * the Mate and the server itself. The system says it, never the caller. A command of an operator runs in
 * a unit of its own (`zerops/setApart.ts`), and a shell over ssh in another's.
 *
 * This keeps an honest server from using a person's computer by mistake; it does not stop somebody who
 * is root here.
 *
 * @module computer/ownWork
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import type * as NodeNet from "node:net";

/** Both names of the Mate's service: with a loader, and before it. */
const OWN_UNIT =
  /^0::\/system\.slice\/(?:[^/]+\.slice\/)?(?:mate-server@[^/]+|zerops@mate)\.service(?:\/|\n?$)/u;

export const isOwnWork = (cgroup: string | undefined): boolean =>
  cgroup !== undefined && OWN_UNIT.test(cgroup);

/** The cgroup of this process. */
export const cgroupHere = (): string | undefined => {
  try {
    return NodeFS.readFileSync("/proc/self/cgroup", "utf8");
  } catch {
    return undefined;
  }
};

/**
 * SOL_SOCKET and SO_PEERCRED: who connected, as the kernel kept it. Node has no call for it. The
 * connection is handed over above stderr: a stdio one is made blocking, here too.
 */
const READ_PEER = `open(my $peer, "+<&=", 3) or exit 1;
my $pid = unpack("i", getsockopt($peer, 1, 17) // "");
exit 1 unless $pid;
open(my $of, "<", "/proc/$pid/cgroup") or exit 1;
print <$of>;`;
const READ_WAIT_MS = 20_000;

/** The cgroup of the process that opened `connection`; nothing where the system does not say. */
export const cgroupOfPeer = (connection: NodeNet.Socket): Promise<string | undefined> =>
  new Promise((resolve) => {
    const { fd } = (connection as unknown as { _handle?: { fd?: number } })._handle ?? {};
    if (fd === undefined || fd < 0) {
      resolve(undefined);
      return;
    }
    let said = "";
    const reader = NodeChildProcess.spawn("perl", ["-e", READ_PEER], {
      stdio: ["ignore", "pipe", "ignore", fd],
      timeout: READ_WAIT_MS,
    });
    reader.stdout?.on("data", (chunk: Buffer) => (said += chunk.toString("utf8")));
    reader.once("error", () => resolve(undefined));
    reader.once("close", (code) => resolve(code === 0 ? said : undefined));
  });
