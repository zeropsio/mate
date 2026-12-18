import { operationProgress, type OperationProgress } from "@t3tools/client-runtime/data";
import type { AppAddress, PreviewSleep } from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";
import { useEffect, useRef, useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useAccountDataOptional, useProjection } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { previewWakeView, WAKE_WAIT_MS, type WakePress } from "./mateBrowser.logic";

const UNPRESSED = Atom.make<OperationProgress>({ stage: "unknown" });
const NOT_TAKEN = "HQ did not take the wake.";

/** HQ's refusal of a wake in its words, or none while it took it or has not answered. */
function refusalOf(progress: OperationProgress): string | undefined {
  switch (progress.stage) {
    case "refused":
      return progress.reason;
    case "unsent":
    case "unresolved":
      return progress.reason ?? NOT_TAKEN;
    case "done":
      return progress.outcome === "succeeded" ? undefined : (progress.reason ?? NOT_TAKEN);
    default:
      return undefined;
  }
}

/**
 * A person's wake of an asleep preview or Draft its Mate wakes (`AppAddress.sleep`): sent once
 * while it is shown asleep, through the account's operations to HQ, for the change it serves. Whether it woke is the Mate's runs value's
 * to say, arriving as the address's `sleep`, never HQ's answer; one timer from HQ's take says it
 * late after `WAKE_WAIT_MS`. Waking… counts from when it first showed (the send, or a wake someone
 * else began), on the shared second clock. `again` sends a refused or late wake anew.
 */
export function usePreviewWake(
  appId: string | undefined,
  address: AppAddress & { readonly sleep: PreviewSleep },
) {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId;
  // Each attempt's request id: a Try again is a new request.
  const [attempt, setAttempt] = useState(randomUUID);
  const [sent, setSent] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const sending = useRef<string | null>(null);
  const progress = useProjection(operationProgress, attempt, UNPRESSED);
  const refusal = unconfirmed === attempt ? NOT_TAKEN : refusalOf(progress);
  const press: WakePress =
    refusal !== undefined
      ? { kind: "refused", reason: refusal }
      : sent === attempt
        ? { kind: "sent", late }
        : { kind: "none" };
  const shown = previewWakeView(address.sleep, press).kind;
  const counting = shown === "wake" || shown === "waking";
  // The clock Waking…'s count reads, ticking while it wakes, and when the wake began: when the
  // address showed asleep or waking, or Try again was pressed.
  const now = useSecondsNowMs(counting);
  const [wakeAt, setWakeAt] = useState(now);
  const view = previewWakeView(address.sleep, press, now - wakeAt);
  const { change } = address;

  useEffect(() => {
    if (view.kind !== "wake" || sending.current === attempt) return;
    if (operations === null || orgId == null || appId === undefined || change === undefined) return;
    sending.current = attempt;
    operations
      .submit(
        {
          kind: "wake-previews",
          orgId,
          link: { appId, number: change.number },
          // A Draft's dev copy is woken by name, also beside its change's running Preview.
          ...(address.place === "draft" ? { copy: "draft" as const } : {}),
        },
        attempt,
      )
      .then(
        () => setSent(attempt),
        () => setUnconfirmed(attempt),
      );
  }, [address.place, appId, attempt, change, operations, orgId, view.kind]);

  const taken =
    progress.stage === "accepted" ||
    progress.stage === "reflected" ||
    (progress.stage === "done" && progress.outcome === "succeeded");
  const asleep = address.sleep === "asleep";
  useEffect(() => {
    if (!taken || !asleep) return;
    const timer = setTimeout(() => setLate(true), WAKE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [asleep, taken]);

  return {
    view,
    again: () => {
      setLate(false);
      setWakeAt(now);
      setAttempt(randomUUID());
    },
  };
}
