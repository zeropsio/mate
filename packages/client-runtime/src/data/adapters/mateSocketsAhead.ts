// @effect-diagnostics globalDate:off globalTimers:off -- The browser's own sockets, clock and timer.
/**
 * A Mate's socket opened beside the question for its ticket, when the person opens the Mate: its
 * dialling takes as long as the ticket does, and neither waits for the other. The connection's
 * attempt takes it once in place of its own when it dials the same address
 * (`browserWebSocketLayer`), and sends its ticket on it as on any socket. The page's load has its
 * own (`mateTicketAhead.ts`).
 *
 * @module data/adapters/mateSocketsAhead
 */

/** The Mate refuses a socket that sent no ticket in 5 s (`apps/server/src/ws.ts`). */
const HELD_MS = 4_000;
/** One address is dialled ahead once in this long: an exchange tried again asks for nothing ahead. */
const AGAIN_MS = 60_000;
const CONNECTING = 0;
const OPEN = 1;

export interface MateSocketsAhead {
  readonly open: (url: string) => void;
  /** The socket opened at `url`, once, while the Mate still waits for its ticket. */
  readonly take: (url: string) => WebSocket | null;
}

export function makeMateSocketsAhead(host: {
  readonly openSocket: (url: string) => WebSocket;
  readonly nowMs: () => number;
  readonly setTimeout: (run: () => void, ms: number) => unknown;
}): MateSocketsAhead {
  const held = new Map<string, WebSocket>();
  const openedAt = new Map<string, number>();
  return {
    open: (url) => {
      const last = openedAt.get(url);
      if (last !== undefined && host.nowMs() - last < AGAIN_MS) return;
      openedAt.set(url, host.nowMs());
      const socket = host.openSocket(url);
      held.set(url, socket);
      host.setTimeout(() => {
        if (held.get(url) !== socket) return;
        held.delete(url);
        socket.close();
      }, HELD_MS);
    },
    take: (url) => {
      const socket = held.get(url);
      if (socket === undefined) return null;
      held.delete(url);
      if (socket.readyState !== CONNECTING && socket.readyState !== OPEN) return null;
      if (host.nowMs() - openedAt.get(url)! < HELD_MS) return socket;
      socket.close();
      return null;
    },
  };
}

/** The page's one holder. */
export const mateSocketsAhead = makeMateSocketsAhead({
  openSocket: (url) => new WebSocket(url),
  nowMs: () => Date.now(),
  setTimeout: (run, ms) => setTimeout(run, ms),
});
