import { wakeHandsOverVerdict, type RunRecord, type StandUpVerdict } from "@t3tools/contracts";

import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { engineConversationId, type EngineConversationKey } from "../families/mateEngine.ts";
import { engineRunCards } from "./mateEngine.ts";

/** Where a failed setup's verdict handed to an agent stands, as its run on the Mate says. */
export type StandUpHandedOver =
  /** The agent works on it, or did. */
  | { readonly kind: "went" }
  /** The run ended before its first step: nothing was handed over, and why. */
  | { readonly kind: "failed"; readonly words: string };

/** Of a conversation's runs, the latest that handed this verdict over; null where none did. */
export function standUpHandedOver(
  runs: ReadonlyArray<Pick<RunRecord, "principal" | "trigger" | "ordinal" | "end" | "summary">>,
  verdict: StandUpVerdict,
): StandUpHandedOver | null {
  const latest = runs
    .filter(
      ({ principal, trigger }) =>
        principal.kind === "standup" &&
        trigger.kind === "wake" &&
        trigger.wakeId !== null &&
        wakeHandsOverVerdict(trigger.wakeId, verdict),
    )
    .reduce<(typeof runs)[number] | null>(
      (last, run) => (last === null || run.ordinal > last.ordinal ? run : last),
      null,
    );
  if (latest === null) return null;
  return latest.end?.kind === "failed" && latest.summary.items === 0
    ? { kind: "failed", words: `The agent's turn ended before it started: ${latest.end.reason}` }
    : { kind: "went" };
}

/** The same on every screen that shows the conversation, whoever pressed, after a reload too. */
export const standUpVerdictHandOver: Projection<
  EngineConversationKey & { readonly verdict: StandUpVerdict },
  StandUpHandedOver | null
> = {
  name: "standUpVerdictHandOver",
  keyOf: (key) => `${engineConversationId(key)}\n${JSON.stringify(key.verdict)}`,
  equals: sameValue,
  derive: (read, key) =>
    standUpHandedOver(
      Object.values(engineRunCards.derive(read, key) ?? {}).flatMap(({ runs }) => runs),
      key.verdict,
    ),
};
