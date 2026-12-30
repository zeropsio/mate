// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
import * as NodeNet from "node:net";
import type { DoorClosing } from "./wire.ts";

interface Hello {
  readonly container: string;
  readonly number: number;
}
interface Message {
  readonly hello?: Hello;
  readonly closing?: Omit<DoorClosing, "visit"> & { readonly visit?: number };
  readonly read?: string;
  readonly told?: string;
  readonly number?: number;
  readonly unknown?: string;
}

/** A number: all up to it was handed on. `unknown`: it runs and cannot see who comes in. */
export type WatcherRead = number | "unknown" | undefined;

export const watchDoor = (
  path = "/var/lib/mate-loader/watch/door",
  closing?: (event: DoorClosing) => void,
  changed?: (hello: Hello | undefined) => void,
) => {
  let socket: NodeNet.Socket;
  let hello: Hello | undefined;
  let stopped = false;
  let retry: NodeJS.Timeout | undefined;
  let sent = 0;
  const first = Promise.withResolvers<void>();
  const pending = new Map<string, (read?: WatcherRead) => void>();
  const send = (message: object) => socket.write(JSON.stringify(message) + "\n");
  const connect = () => {
    socket = NodeNet.connect(path);
    let rest = "";
    socket.on("error", () => {});
    socket.on("close", () => {
      if (!stopped) {
        if (hello || !retry) changed?.(undefined);
        retry = setTimeout(connect, 1000);
      }
      hello = undefined;
      first.resolve();
      for (const answer of pending.values()) answer();
    });
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        try {
          const message = JSON.parse(line) as Message;
          if (message.hello) {
            hello = message.hello;
            first.resolve();
            changed?.(hello);
          } else if (message.closing && hello) {
            const { visit, ...event } = message.closing;
            closing?.(
              visit === undefined ? event : { ...event, visit: `${hello.container}:${visit}` },
            );
          } else {
            pending.get(message.read ?? message.told ?? "")?.(
              message.unknown === undefined ? message.number : "unknown",
            );
          }
        } catch {
          socket.destroy();
          return;
        }
      }
    });
  };
  connect();
  const ask = (timeout: number, number?: number) =>
    new Promise<WatcherRead>((resolve) => {
      if (!hello || socket.destroyed) return resolve(undefined);
      const id = String(++sent);
      const timer = setTimeout(() => answer(), timeout);
      const answer = (value?: WatcherRead) => {
        clearTimeout(timer);
        pending.delete(id);
        resolve(value === "unknown" || Number.isSafeInteger(value) ? value : undefined);
      };
      pending.set(id, answer);
      send(number === undefined ? { read: id } : { told: id, number });
    });
  return {
    ready: first.promise,
    get hello() {
      return hello;
    },
    read: (timeout = 500) => ask(timeout),
    told: (number: number) => ask(10000, number),
    mine: (address: string) => {
      if (hello) send({ mine: address });
    },
    stop: () => {
      stopped = true;
      clearTimeout(retry);
      socket.destroy();
    },
  };
};
