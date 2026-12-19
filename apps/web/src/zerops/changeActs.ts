import {
  actState,
  hqAwaySaidAt,
  operationEnd,
  operationProgress,
  shownHqNavigationAtom,
  type ActEnd,
  type ActState,
  type HqChangeMetadata,
  type OperationEnd,
  type OperationProgress,
} from "@t3tools/client-runtime/data";
import { changeReviewReceipt, type ReviewAction } from "@t3tools/client-runtime/zerops";
import {
  changePressState,
  changePressUnderWay,
  type ChangePressesSent,
  type ChangePressOutcome,
} from "@t3tools/client-runtime/zerops/work/changePress";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useRef, useState } from "react";

import { useAccountDataOptional, useProjection } from "./accountData";
import { useAccountOperationsOptional, type ChangePressed } from "./accountOperations";

const UNPRESSED = Atom.make<OperationProgress>({ stage: "unknown" });
const UNENDED = Atom.make<OperationEnd>(null);
const NO_PRESS = Atom.make<ChangePressed | null>(null);
// No Merge followed here: read as nothing pressed (`merging` guards every use).
const UNMERGED = Atom.make<ActState>({ stage: "working", sinceMs: null });
type ReviewWriteAction = Extract<ReviewAction, { readonly write: unknown }>;

/**
 * A change's presses through HQ, for its card and its sheet alike: whether a press of an act can be
 * sent now (`stateOf`, `changePressState`), the one request it submitted, followed until the
 * change's Work holds HQ's write (its offers are then the write's), and what came of the last
 * press (`outcome`).
 *
 * A Merge is an act that ends on its own attempt (design-system §9, Followed): the account's
 * operations keep its request id (`pressId`, so a press after a lost answer asks again under it),
 * and `actState` follows HQ's merge attempt that request claimed until it merged or was refused;
 * an attempt a newer one displaced is unconfirmed, never credited with the newer one's end.
 */
export function useChangeReviewPress(read: HqChangeMetadata) {
  const operations = useAccountOperationsOptional();
  // HQ's link lost: a write now would be answered at once, unsent, so the press waits for it.
  const hqAway = useAtomValue(shownHqNavigationAtom, (read) => hqAwaySaidAt(read.link) !== null);
  const orgId = useAccountDataOptional()?.orgId;
  const sending = useRef(false);
  const [request, setRequest] = useState<{
    readonly id: string;
    readonly action: ReviewWriteAction;
  } | null>(null);
  const [acknowledged, setAcknowledged] = useState<ReviewWriteAction>();
  const [readingFrom, setReadingFrom] = useState<number>();
  // What came of the last press, and which press it was, until the next one or a fresh read.
  const [last, setLast] = useState<{
    readonly outcome: ChangePressOutcome;
    readonly press: ReviewWriteAction["press"];
  }>();
  const [starting, setStarting] = useState(false);
  const progress = useProjection(operationProgress, request?.id ?? null, UNPRESSED);
  const merging = request?.action.press === "merge";
  // A press of this change made on another of its surfaces (its card, its sheet, Needs you) is
  // the same press: this one holds while it is on its way, as the one that pressed it does.
  const change = read.kind === "read" ? read.detail.change : undefined;
  const lastPress = useAtomValue(
    useMemo(
      () =>
        operations === null || orgId == null || change === undefined
          ? NO_PRESS
          : operations.lastChangePressOf({
              orgId,
              link: { appId: change.appId, number: change.number },
            }),
      [change?.appId, change?.number, operations, orgId],
    ),
  );
  const elsewhereId = request === null ? (lastPress?.requestId ?? null) : null;
  const elsewhereMerges = lastPress?.kind === "merge-reviewed-change";
  const elsewhereProgress = useProjection(operationProgress, elsewhereId, UNPRESSED);
  const elsewhereMerge = useProjection(
    actState,
    elsewhereId !== null && elsewhereMerges && orgId != null
      ? { requestId: elsewhereId, orgId, end: "settled" as ActEnd }
      : null,
    UNMERGED,
  );
  const elsewhereEnd = useProjection(
    operationEnd,
    elsewhereId === null || elsewhereMerges || orgId == null
      ? null
      : { requestId: elsewhereId, orgId },
    UNENDED,
  );
  const pressedElsewhere =
    elsewhereId !== null &&
    elsewhereProgress.stage !== "unknown" &&
    (elsewhereMerges
      ? elsewhereMerge.stage === "working"
      : changeReviewReceipt(elsewhereProgress, elsewhereEnd?.stage === "unobserved").kind ===
        "pending");
  const merge = useProjection(
    actState,
    merging && orgId != null && request !== null
      ? { requestId: request.id, orgId, end: "settled" as ActEnd }
      : null,
    UNMERGED,
  );
  // The data layer's bound on following it: HQ's link or the detail stops observing.
  const end = useProjection(
    operationEnd,
    request === null || merging || orgId == null ? null : { requestId: request.id, orgId },
    UNENDED,
  );
  const receipt =
    request === null || merging ? null : changeReviewReceipt(progress, end?.stage === "unobserved");
  const answer = receipt?.kind;
  const answerReason = receipt !== null && "reason" in receipt ? receipt.reason : undefined;
  const pressed = request?.action.press;
  // HQ's last word on a press ends it: refused, moved under it, or never answered. The press is
  // free again and the outcome says which.
  useEffect(() => {
    if (pressed === undefined) return;
    if (
      answer !== "refused" &&
      answer !== "not-sent" &&
      answer !== "moved" &&
      answer !== "unanswered"
    )
      return;
    sending.current = false;
    setLast({
      outcome: answer === "moved" ? { kind: "moved" } : { kind: answer, reason: answerReason },
      press: pressed,
    });
    setRequest(null);
  }, [answer, answerReason, pressed]);

  // A Merge's own attempt ended: merged, the change's record says so; otherwise what it came to.
  const mergeStage = merging ? merge.stage : undefined;
  const mergeSaid =
    merging && merge.stage === "failed"
      ? merge.code === "revision_moved"
        ? ({ kind: "moved" } as const)
        : ({ kind: "refused", reason: merge.reason ?? undefined } as const)
      : merging && merge.stage === "unconfirmed"
        ? ({ kind: "unanswered", reason: merge.next ?? undefined } as const)
        : undefined;
  useEffect(() => {
    if (!merging || mergeStage === undefined || mergeStage === "working") return;
    sending.current = false;
    if (mergeSaid !== undefined) setLast({ outcome: mergeSaid, press: "merge" });
    setRequest(null);
    // mergeSaid is derived from mergeStage and its words, read with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merging, mergeStage]);

  // The change's Work holds HQ's write, or the data layer can no longer follow it (`unseen`, HQ's
  // link away, which holds every press): the press is done, and every press is free again on the
  // offers it left. What it set going (the Preview build an Accept starts) is the change's own
  // state, never this press's.
  const acceptedId = answer === "read" || answer === "unseen" ? request?.id : undefined;
  const action = request?.action;
  useEffect(() => {
    if (acceptedId === undefined || action === undefined) return;
    sending.current = false;
    setAcknowledged(action);
    setRequest(null);
  }, [acceptedId, action]);

  useEffect(() => {
    if (readingFrom === undefined) return;
    const refreshed =
      read.kind === "gone" ||
      read.kind === "refused" ||
      (read.kind === "read" &&
        !read.refreshing &&
        !read.unavailable &&
        read.generation > readingFrom);
    if (!refreshed) return;
    sending.current = false;
    setReadingFrom(undefined);
    setLast(undefined);
    setRequest(null);
  }, [read, readingFrom]);

  const retrying = useRef(false);
  const retry = async () => {
    if (operations === null || request === null || answer !== "retry" || retrying.current) return;
    retrying.current = true;
    setStarting(true);
    try {
      await operations.askAgain(request.id);
    } catch {
      setLast({ outcome: { kind: "unanswered", reason: undefined }, press: request.action.press });
    } finally {
      setStarting(false);
      retrying.current = false;
    }
  };

  // What is on its way, read by every press and every surface of it alike (`changePressUnderWay`):
  // a press HQ may not have received stands free for its own act, so pressing it again asks again.
  const sent: ChangePressesSent = {
    sent: request === null ? null : { press: request.action.press, askAgain: answer === "retry" },
    elsewhere: pressedElsewhere,
    settling: starting || readingFrom !== undefined,
  };

  const press = async (next: ReviewWriteAction) => {
    // A press HQ may not have received is asked again under its own id, never sent twice.
    if (answer === "retry" && request?.action.press === next.press) return retry();
    // The press's own guard is the answer its button is drawn by; `sending` only holds a second
    // press in the frame before the first one draws.
    if (
      operations === null ||
      orgId == null ||
      sending.current ||
      changePressUnderWay(sent, next.press)
    )
      return;
    sending.current = true;
    if (next.press === "merge") {
      const intent = { ...next.write, orgId };
      setRequest({ id: operations.pressId(intent).requestId, action: next });
      setAcknowledged(undefined);
      setLast(undefined);
      operations.press(intent).catch(() => undefined);
      return;
    }
    // Under the change's press id (`pressId`), so every surface of the change follows it.
    const intent = { ...next.write, orgId };
    setRequest({ id: operations.pressId(intent).requestId, action: next });
    setAcknowledged(undefined);
    setLast(undefined);
    try {
      await operations.press(intent);
    } catch {
      setRequest(null);
      sending.current = false;
      setLast({ outcome: { kind: "unanswered", reason: undefined }, press: next.press });
    }
  };

  // On its way, not merely waiting to be asked again: every act holds and the stop breathes.
  const busy = sent.elsewhere || sent.settling || (sent.sent !== null && !sent.sent.askAgain);
  const outcome: ChangePressOutcome | undefined =
    last?.outcome ??
    (answer === "retry" ? { kind: "unanswered", reason: answerReason } : undefined);
  const moved = last?.outcome.kind === "moved";

  return {
    acknowledged,
    press,
    /** The press on its way: this surface's, or a Merge another surface of the change made. */
    pressing: busy
      ? (request?.action.press ?? (pressedElsewhere && elsewhereMerges ? "merge" : undefined))
      : undefined,
    /** A press of the change is on its way, made here or on another of its surfaces: every act holds. */
    busy,
    /**
     * Whether a press the change's record does or does not offer can be sent now: the one answer
     * its button is drawn by and `press` acts on. A press waiting to be asked again stands free
     * only where its own `press` is named.
     */
    stateOf: (offered: boolean, press?: ReviewWriteAction["press"]) =>
      changePressState(read, {
        connected: operations !== null && orgId != null,
        hqAway,
        underWay: changePressUnderWay(sent, press),
        offered,
      }),
    outcome,
    changing: starting || request !== null,
    moved,
    movedPress: moved ? last?.press : undefined,
    reread:
      read.kind === "read" &&
      !read.refreshing &&
      (last?.outcome.kind === "moved" || last?.outcome.kind === "unanswered" || read.unavailable)
        ? () => setReadingFrom(read.generation)
        : undefined,
    retry: answer === "retry" && !starting ? retry : undefined,
  };
}
