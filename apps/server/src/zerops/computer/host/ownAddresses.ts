// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
import * as NodeHttp from "node:http";
import * as NodeHttps from "node:https";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";

import { canonical, type Door } from "./door.ts";

export const clockBounds = (date: number, t0: number, t1: number) => ({
  lower: date - t1,
  upper: date + 999 - t0,
});

type Address = { from: number; up: boolean; next: number; tries: number };
type Tunnel = { address: string; from: number; mate: string | undefined };
const tries = [1000, 5000, 20000] as const;

export const ownAddresses = (host: string, held: Door["held"]) => {
  const local = new Map<string, Address>();
  let last = 0;
  let port = 0;
  let way: Tunnel | undefined;
  let nextWay = 0;
  const time = (localAddress?: string) =>
    new Promise<{ upper: number; at: number } | undefined>((resolve) => {
      if (!port) return resolve(undefined);
      const path = "/.well-known/t3/environment";
      // The tunnel belongs to ssh. The computer itself reaches that Mate at its public address.
      const outside = !localAddress && way?.mate ? new URL(way.mate + path) : undefined;
      if (outside?.port === "22" || outside?.port === "65436") return resolve(undefined);
      const t0 = Date.now();
      const options = { agent: false as const, signal: AbortSignal.timeout(1500) };
      const answer = (response: NodeHttp.IncomingMessage) => {
        const t1 = Date.now();
        const date = Date.parse(response.headers.date ?? "");
        response.destroy();
        if (
          !Number.isFinite(date) ||
          t1 < t0 ||
          t1 - t0 > 1500 ||
          (outside && response.statusCode !== 200)
        )
          return resolve(undefined);
        const { upper, lower } = clockBounds(date, t0, t1);
        resolve({ upper, at: t1 + lower });
      };
      const request = outside
        ? (outside.protocol === "https:" ? NodeHttps : NodeHttp).get(outside, options, answer)
        : NodeHttp.get(
            {
              ...options,
              host,
              port,
              path,
              localAddress,
              family: localAddress ? NodeNet.isIP(localAddress) : undefined,
            },
            answer,
          );
      request.on("error", () => resolve(undefined));
    });
  const prove = async (address: string) => {
    const found = local.get(address);
    if (!found) return;
    const clock = await time(address);
    if (!clock || local.get(address) !== found) return;
    if (!found.up) {
      held.up(address, found.from + clock.upper);
      found.up = true;
    }
    found.next = Date.now() + 60000;
    return clock.at;
  };
  const seeWay = async (own: Tunnel) => {
    const clock = await time();
    if (!clock || way !== own) return;
    held.up(own.address, own.from + clock.upper);
    held.seen(own.address, clock.at);
  };
  const look = () => {
    const now = Date.now();
    const from = last && now >= last && now - last <= 3000 ? last : now;
    const addresses = new Set<string>();
    try {
      for (const list of Object.values(NodeOS.networkInterfaces()))
        for (const { internal, address } of list ?? [])
          if (!internal) addresses.add(canonical(address));
    } catch {
      addresses.clear();
    }
    for (const address of local.keys()) {
      if (addresses.has(address) && address !== way?.address && from === last) continue;
      local.delete(address);
      held.gone(address, now);
    }
    last = now;
    for (const address of addresses) {
      if (!address || address === way?.address) continue;
      if (!local.has(address))
        local.set(address, { from, up: false, next: now + tries[0], tries: 0 });
      const found = local.get(address)!;
      if (!port || now < found.next) continue;
      const delay = tries[++found.tries];
      found.next = delay === undefined ? now + 60000 : found.next + delay - tries[found.tries - 1]!;
      void prove(address).then((at) => {
        if (at !== undefined && local.get(address) === found) held.seen(address, at);
      });
    }
    if (way && port && now >= nextWay) {
      nextWay = now + 60000;
      void seeWay(way);
    }
  };
  look();
  return {
    look,
    prove,
    has: (address: string) => local.has(canonical(address)),
    ownWay: () => way?.address,
    link: (next?: Tunnel) => {
      if (way) held.gone(way.address, Date.now());
      way = next;
      nextWay = port = 0;
    },
    follow: (n: number) => {
      if (!Number.isInteger(n) || n <= 0 || n > 65535 || n === 22 || n === 65436) return;
      port = n;
      look();
    },
  };
};
