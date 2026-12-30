// @effect-diagnostics nodeBuiltinImport:off globalDate:off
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
import type * as NodeStream from "node:stream";

import { conversationIn } from "../../providerThread.ts";
import { askedNow, covers, decodeTurns, turnsPath } from "./turnsAsked.ts";
import type { Why } from "./wire.ts";

/** Both names of the Mate's service: with a loader, and before it. */
const OWN_UNIT =
  /^0::\/system\.slice\/(?:[^/]+\.slice\/)?(?:mate-server@[^/]+|zerops@mate)\.service(?:\/|\n?$)/u;

export const isOwnWork = (cgroup: string | undefined): boolean =>
  cgroup !== undefined && OWN_UNIT.test(cgroup);

interface ProcessInfo {
  stat: string;
  cgroup: string;
  thread?: string;
  openedBy?: string;
}

export interface Work {
  cgroup: string;
  server?: true;
  openedBy?: string;
  conversation?: string;
  starts?: readonly number[];
  now?: number;
}

// A command name may contain spaces and closing brackets.
const statOf = (pid: number, stat: string) => {
  const end = stat.lastIndexOf(")");
  if (end < 0 || !stat.startsWith(`${pid} (`)) return undefined;
  const fields = stat.slice(end + 2).split(" ");
  const parent = Number(fields[1]);
  const ticks = Number(fields[19]);
  if (!Number.isSafeInteger(parent) || parent < 0 || !Number.isSafeInteger(ticks) || ticks < 0)
    return undefined;
  return { parent, ticks };
};

export function processWork(
  pid: number,
  server: number | undefined,
  ownTicks: number,
  now: number,
  read: (pid: number) => ProcessInfo | undefined,
): Work | undefined {
  const starts: number[] = [];
  let child = ownTicks;
  let conversation: string | undefined;
  let caller: Work | undefined;
  let opener: string | undefined;
  let helper = false;
  for (let depth = 0; depth < 64; depth++) {
    const info = read(pid);
    if (!info) return caller;
    const { stat, cgroup, thread, openedBy } = info;
    caller ??= { cgroup };
    const position = statOf(pid, stat);
    if (!position || position.ticks > child) return caller;
    const { parent, ticks } = position;
    if (!isOwnWork(cgroup)) return caller;
    if (pid === server) return depth === 0 ? { cgroup, server: true } : caller;
    opener ??= openedBy;
    if (thread !== undefined) conversation ??= conversationIn({ MATE_THREAD: thread });
    const agent = thread !== undefined && parent === server;
    // A session helper can predate the turn that requested the command.
    if (agent && helper) starts.pop();
    helper = depth > 0 && /^\d+ \((?:opencode-pty|zcp)\) /u.test(stat);
    if (!agent || depth === 0) starts.push(now - (ownTicks - ticks) * 10);
    if (parent === server && conversation === undefined && opener !== undefined)
      return { ...caller, openedBy: opener };
    if (parent === server || parent === 1) {
      return conversation ? { ...caller, conversation, starts, now } : caller;
    }
    if (parent === 0) return caller;
    pid = parent;
    child = ticks;
  }
  return caller;
}

const processInfo = (pid: number, server: number | undefined): ProcessInfo | undefined => {
  try {
    const path = `/proc/${pid}`;
    const stat = NodeFS.readFileSync(path + "/stat", "utf8");
    const cgroup = NodeFS.readFileSync(path + "/cgroup", "utf8");
    const info: ProcessInfo = { stat, cgroup };
    if (pid === server || !isOwnWork(cgroup)) return info;
    const env = NodeFS.readFileSync(path + "/environ");
    for (let start = 0; start < env.length;) {
      const end = env.indexOf(0, start);
      if (end < 0) return undefined;
      const entry = env.subarray(start, end);
      if (entry.indexOf("MATE_THREAD=") === 0)
        info.thread = entry.toString("utf8", "MATE_THREAD=".length);
      if (entry.indexOf("MATE_OPENED_BY=") === 0)
        info.openedBy = entry.toString("utf8", "MATE_OPENED_BY=".length);
      start = end + 1;
    }
    const after = statOf(pid, NodeFS.readFileSync(path + "/stat", "utf8"));
    if (!after || after.ticks !== statOf(pid, stat)?.ticks) return undefined;
    return info;
  } catch {
    return undefined;
  }
};

// SO_PEERCRED gives the peer pid. The new reader's start and the peer's use the same clock.
const READ_PEER = `my $pid = getppid();
if (@ARGV) {
  open(my $peer, "+<&=", 3) or exit 1;
  $pid = unpack("i", getsockopt($peer, 1, 17) // "");
}
exit 1 unless $pid;
open(my $self, "<", "/proc/self/stat") or exit 1;
my $stat = <$self>;
$stat =~ s/^.*\\) //;
print "$pid ", (split " ", $stat)[19];`;

const serverPid = (stateDir: string): number | undefined => {
  try {
    return (
      JSON.parse(NodeFS.readFileSync(stateDir + "/server-runtime.json", "utf8")) as { pid: number }
    ).pid;
  } catch {
    return undefined;
  }
};

/** Who holds the other end of `connection`, or who asks without one, and the kernel's ticks now. */
const readPeer = (
  connection?: NodeStream.Duplex,
): Promise<{ pid: number; ticks: number } | undefined> =>
  new Promise((resolve) => {
    const fd = (connection as unknown as { _handle?: { fd?: number } } | undefined)?._handle?.fd;
    if (connection && (fd === undefined || fd < 0)) return resolve(undefined);
    let said = "";
    const reader = NodeChildProcess.spawn(
      "perl",
      ["-e", READ_PEER, ...(connection ? ["peer"] : [])],
      {
        env: {},
        stdio: ["ignore", "pipe", "ignore", fd ?? "ignore"],
        timeout: 20_000,
      },
    );
    reader.stdout?.on("data", (chunk: Buffer) => (said += chunk.toString("utf8")));
    reader.once("error", () => resolve(undefined));
    reader.once("close", (code) => {
      const [pid, ticks] = said.split(" ").map(Number);
      if (code !== 0 || !pid || !ticks) return resolve(undefined);
      resolve({ pid, ticks });
    });
  });

export const readWork = async (
  stateDir: string,
  connection?: NodeStream.Duplex,
): Promise<Work | undefined> => {
  const peer = await readPeer(connection);
  if (!peer) return undefined;
  const server = serverPid(stateDir);
  return processWork(peer.pid, server, peer.ticks, Date.now(), (id) => processInfo(id, server));
};

export const isAttach = (args: ReadonlyArray<string>): boolean => {
  const words = args.slice(args.indexOf("computer") + 1);
  return words[0] === "--" ? words[1] === "attach" : words[0] === "attach";
};

/** Ends the `computer attach` that listens at the other end of `connection`; false where none does. */
export const endAttach = async (connection: NodeStream.Duplex): Promise<boolean> => {
  const peer = await readPeer(connection);
  if (!peer) return false;
  try {
    const args = NodeFS.readFileSync(`/proc/${peer.pid}/cmdline`, "utf8").split("\0");
    if (!isAttach(args)) return false;
    process.kill(peer.pid);
    return true;
  } catch {
    return false;
  }
};

export function refusedWork(
  stateDir: string,
  work: Work,
  person: string | null | undefined,
): { why: Why; active: boolean } | undefined {
  if (work.server) return;
  if (!person?.trim()) return { why: "unnamed", active: false };
  if (work.openedBy !== undefined) {
    if (work.openedBy === person) return;
    return { why: work.openedBy ? "person" : "unknown", active: false };
  }
  if (work.conversation && work.starts && work.now !== undefined) {
    try {
      const turns = decodeTurns(
        NodeFS.readFileSync(turnsPath(stateDir, work.conversation), "utf8"),
      );
      const now = work.now;
      const result = askedNow(turns, work.starts, person, now);
      if (result.theirs) return;
      return {
        why: result.why,
        active: turns.some((turn) => covers(turn, now)),
      };
    } catch {
      return { why: "other", active: false };
    }
  }
  return { why: "other", active: false };
}
