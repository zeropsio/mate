// @effect-diagnostics nodeBuiltinImport:off globalFetch:off globalDate:off globalTimers:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { PRODUCTION_HQ_ORIGIN } from "@t3tools/shared/connectorReleases";
import type { TicketKeys } from "../../ticketSignature.ts";
import { addressOf } from "./update.ts";

const read = (value: unknown) => {
  const answer = value as TicketKeys;
  if (typeof answer?.refuseUnsigned !== "boolean" || !Array.isArray(answer.keys)) return;
  if (
    answer.keys.every(
      ({ kid, publicKey }) =>
        Number.isInteger(kid) &&
        kid >= 0 &&
        kid <= 255 &&
        typeof publicKey === "string" &&
        Buffer.from(publicKey, "base64url").length === 32,
    )
  )
    return answer;
};

export const hqKeys = (root: string, from: string | undefined) => {
  const file = NodePath.join(root, "hq-keys.json");
  let held: Pick<TicketKeys, "keys"> = { keys: [] };
  try {
    const saved = JSON.parse(NodeFS.readFileSync(file, "utf8"));
    if (saved.from === from) held = read(saved) ?? held;
  } catch {
    // Only keys from this line's HQ can answer.
  }
  const refresh = async () => {
    const signal = AbortSignal.timeout(5000);
    const get = async (url: string) => {
      const response = await fetch(url, { signal, redirect: "error", cache: "no-store" });
      if (response.ok) return response.json();
    };
    try {
      let hq = PRODUCTION_HQ_ORIGIN;
      if (from !== undefined) {
        const origin = addressOf(from);
        if (!origin) return;
        const answer = (await get(origin + "/computer/hq.json")) as { hq?: unknown } | undefined;
        if (typeof answer?.hq !== "string" || addressOf(answer.hq) !== answer.hq) return;
        hq = answer.hq;
      }
      const keys = read(await get(hq + "/api/mate/ticket-keys"));
      if (!keys) return;
      held = keys;
      NodeFS.writeFileSync(file + ".new", JSON.stringify({ ...keys, from }), {
        mode: 0o600,
        flush: true,
      });
      NodeFS.renameSync(file + ".new", file);
    } catch {
      // The next unknown key or hourly read asks again.
    }
  };
  let reading: Promise<void> | undefined;
  const look = () =>
    (reading ??= refresh().finally(() => {
      reading = undefined;
    }));
  void look();
  setInterval(look, 3600000).unref();
  let next = 0;
  return {
    keys: () => held,
    before: async (word: string) => {
      if (!word.startsWith("w1.")) return;
      const kid = Buffer.from(word.slice(3, 5), "base64url")[0];
      if (kid === undefined || held.keys.some((key) => key.kid === kid)) return;
      if (reading || Date.now() < next) return reading;
      next = Date.now() + 5000;
      await look();
    },
  };
};
