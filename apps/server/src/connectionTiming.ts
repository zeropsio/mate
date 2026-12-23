// @effect-diagnostics nodeBuiltinImport:off -- procfs boundary.
/**
 * One log line for each socket HQ's ticket admitted, saying how long its opening waited on the
 * Mate: the ticket in, HQ's yes and the first conversation sent, each in ms since the socket opened,
 * and how long the server's thread worked and waited for a processor meanwhile. It names nobody.
 */
import * as NodeFSP from "node:fs/promises";
import * as Effect from "effect/Effect";
import type * as RpcServer from "effect/rpc/RpcServer";

/** The main thread's ms on a processor and ms ready but without one; null where Linux says neither. */
export function threadTimesOf(schedstat: string): { workedMs: number; waitedMs: number } | null {
  const [worked, waited] = schedstat.trim().split(/\s+/u).map(Number);
  return worked === undefined || waited === undefined || !Number.isFinite(worked + waited)
    ? null
    : { workedMs: worked / 1e6, waitedMs: waited / 1e6 };
}

/** A conversation's `synchronized` names its `head`; the menu's rows end theirs without one. */
const isConversationSent = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  "type" in value &&
  value.type === "synchronized" &&
  "head" in value;

const readThreadTimes = Effect.promise(() =>
  NodeFSP.readFile("/proc/self/schedstat", "utf8").then(threadTimesOf, () => null),
);

export const makeConnectionTiming = Effect.fnUntraced(function* (
  now: () => number = () => performance.now(),
  threadTimes: Effect.Effect<ReturnType<typeof threadTimesOf>> = readThreadTimes,
) {
  const start = now();
  const before = yield* threadTimes;
  const at: { ticketMs?: number; yesMs?: number } = {};
  let told = false;
  const tell = (words: { wordsMs?: number }) =>
    Effect.suspend(() => {
      if (told || at.yesMs === undefined) return Effect.void;
      told = true;
      return Effect.flatMap(threadTimes, (after) =>
        Effect.logInfo("mate connection", {
          ...at,
          ...words,
          ...(before === null || after === null
            ? {}
            : {
                workedMs: Math.round(after.workedMs - before.workedMs),
                waitedMs: Math.round(after.waitedMs - before.waitedMs),
              }),
        }),
      );
    });
  const since = () => Math.round(now() - start);
  return {
    ticket: () => void (at.ticketMs = since()),
    yes: () => void (at.yesMs = since()),
    /** The socket ended: a connection no conversation was read over has its line too. */
    ended: tell({}),
    /** The protocol, which tells the line once a conversation's opening left for the socket. */
    over: (protocol: RpcServer.Protocol["Service"]): RpcServer.Protocol["Service"] => ({
      ...protocol,
      send: (clientId, response, transferables) => {
        const sent = protocol.send(clientId, response, transferables);
        return !told && response._tag === "Chunk" && response.values.some(isConversationSent)
          ? Effect.andThen(
              sent,
              Effect.suspend(() => tell({ wordsMs: since() })),
            )
          : sent;
      },
    }),
  };
});
