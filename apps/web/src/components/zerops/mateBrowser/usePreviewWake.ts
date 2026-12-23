import { operationProgress, type OperationProgress } from "@t3tools/client-runtime/data";
import type { AppAddress, PreviewSleep } from "@t3tools/client-runtime/data/projections/place";
import type { ChangePart } from "@t3tools/client-runtime/zerops/changeSites";
import { Atom } from "effect/reactivity";
import { useEffect, useEffectEvent, useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useAccountDataOptional, useProjection } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { takePressedAddress, useAddressPressed } from "~/zerops/pressedAddress";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { copyStartView, type CopyStartView } from "../addresses/partMark.logic";
import { previewWakeView, WAKE_WAIT_MS, type WakePress } from "./mateBrowser.logic";

const UNPRESSED = Atom.make<OperationProgress>({ stage: "unknown" });
const NOT_TAKEN = "The wake didn't go through.";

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
 * A person's wake of an asleep preview or Draft its Mate wakes (`AppAddress.sleep`): sent only on
 * their press, Wake it (`wake`) or the address itself that opened it here (`takePressedAddress`),
 * never because it was shown, through the account's operations to HQ, for the change it serves. Whether it woke is the Mate's runs value's to say, arriving as the
 * address's `sleep`, never HQ's answer; one timer from HQ's take says it late after
 * `WAKE_WAIT_MS`. Waking… counts from when it began: the press, or the first sight of a wake
 * someone else began, on the shared second clock. A press after a refusal or a late wake is a new
 * request. No press where the account cannot send one.
 */
export function usePreviewWake(
  appId: string | undefined,
  address: AppAddress & { readonly sleep: PreviewSleep },
) {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId;
  // Each press's request id: Try again is a new request.
  const [attempt, setAttempt] = useState(randomUUID);
  const [sent, setSent] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const progress = useProjection(operationProgress, attempt, UNPRESSED);
  const refusal = unconfirmed === attempt ? NOT_TAKEN : refusalOf(progress);
  const press: WakePress =
    refusal !== undefined
      ? { kind: "refused", reason: refusal }
      : sent === attempt
        ? { kind: "sent", late }
        : { kind: "none" };
  const shown = previewWakeView(address.sleep, press).kind;
  const counting = shown === "waking";
  // The clock Waking…'s count reads, ticking while it wakes, and when the wake began.
  const now = useSecondsNowMs(counting);
  const [wakeAt, setWakeAt] = useState(now);
  const [wasWaking, setWasWaking] = useState(counting);
  if (wasWaking !== counting) {
    setWasWaking(counting);
    if (counting && sent !== attempt) setWakeAt(now);
  }
  const view = previewWakeView(address.sleep, press, now - wakeAt);
  const { change } = address;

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

  const wake =
    operations === null || orgId == null || appId === undefined || change === undefined
      ? undefined
      : () => {
          const id = randomUUID();
          setAttempt(id);
          setLate(false);
          setSent(id);
          setWakeAt(Date.now());
          operations
            .submit({ kind: "wake-previews", orgId, link: { appId, number: change.number } }, id)
            .catch(() => setUnconfirmed(id));
        };
  // The address's own press opened it: that press wakes it, once it can be sent.
  const wakePressed = useEffectEvent(() => {
    if (takePressedAddress(address.host)) wake?.();
  });
  const pressed = useAddressPressed(address.host);
  const wakes = pressed && asleep && wake !== undefined;
  useEffect(() => {
    if (wakes) wakePressed();
  }, [wakes]);
  return { view, wake };
}

/**
 * A person's start of a stopped part (`ChangePart.start`): the change's wake, sent through the
 * account's operations to HQ on a press, as opening an asleep address sends it
 * (`usePreviewWake`). Whether it started is the Mate's runs value's to say; one timer from the
 * press says it late after `WAKE_WAIT_MS`. A press after a refusal or a late start is a new
 * request. No press where the account cannot send one.
 */
export function useCopyStart(start: NonNullable<ChangePart["start"]>): {
  readonly view: CopyStartView;
  readonly press: (() => void) | undefined;
} {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId;
  const [attempt, setAttempt] = useState(randomUUID);
  const [sent, setSent] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const progress = useProjection(operationProgress, attempt, UNPRESSED);
  const refusal = unconfirmed === attempt ? NOT_TAKEN : refusalOf(progress);
  const pressed: WakePress =
    refusal !== undefined
      ? { kind: "refused", reason: refusal }
      : sent === attempt
        ? { kind: "sent", late }
        : { kind: "none" };
  const view = copyStartView(pressed);

  useEffect(() => {
    if (sent !== attempt) return;
    const timer = setTimeout(() => setLate(true), WAKE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [attempt, sent]);

  const press =
    operations === null || orgId == null || view.action === undefined
      ? undefined
      : () => {
          const id = randomUUID();
          setAttempt(id);
          setLate(false);
          setSent(id);
          operations
            .submit({ kind: "wake-previews", orgId, link: start }, id)
            .catch(() => setUnconfirmed(id));
        };
  return { view, press };
}
