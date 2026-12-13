import {
  actState,
  hqAwaySaidAt,
  operationProgress,
  shownHqNavigationAtom,
  type ActEnd,
  type ActState,
  type HqChangeMetadata,
  type OperationProgress,
} from "@t3tools/client-runtime/data";
import { changeReviewReceipt, type ReviewAction } from "@t3tools/client-runtime/zerops";
import {
  changePressState,
  type ChangePressOutcome,
} from "@t3tools/client-runtime/zerops/work/changePress";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useRef, useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useAccountDataOptional, useProjection } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";

const UNPRESSED = Atom.make<OperationProgress>({ stage: "unknown" });
// No Merge followed here: read as nothing pressed (`merging` guards every use).
const UNMERGED = Atom.make<ActState>({ stage: "working", sinceMs: null });
type ReviewWriteAction = Extract<ReviewAction, { readonly write: unknown }>;

/**
 * A change's presses through HQ, for its card and its sheet alike: whether a press of an act can be
 * sent now (`stateOf`, `changePressState`), the one request it submitted, followed until the
 * account has applied HQ's receipt and its own read of the change holds what the request moved, and
 * what came of the last press (`outcome`).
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
  // HQ applied the write; the press stays under way until this read holds what it moved.
  const [settling, setSettling] = useState(false);
  const progress = useProjection(operationProgress, request?.id ?? null, UNPRESSED);
  const merging = request?.action.press === "merge";
  const merge = useProjection(
    actState,
    merging && orgId != null && request !== null
      ? { requestId: request.id, orgId, end: "settled" as ActEnd }
      : null,
    UNMERGED,
  );
  const receipt = request === null || merging ? null : changeReviewReceipt(progress);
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

  const acceptedId = answer === "read" ? request?.id : undefined;
  const action = request?.action;
  useEffect(() => {
    if (acceptedId === undefined || operations === null || action === undefined) return;
    let following = true;
    void operations.untilApplied(acceptedId).then((application) => {
      if (!following) return;
      // Accepted either way: the press is free again. Where the updated Work has not arrived the
      // card and the sheet say HQ accepted it, and a press on what they still show is HQ's to
      // refuse as out of date.
      if (application === "unconfirmed") {
        setLast({ outcome: { kind: "accepted" }, press: action.press });
        sending.current = false;
        setRequest(null);
        return;
      }
      setAcknowledged(action);
      // The change's own record is read again once the application's detail moved it: the press
      // stays under way until that read lands, so the sheet never shows the press it just made.
      setSettling(true);
    });
    return () => {
      following = false;
    };
  }, [acceptedId, action, operations]);

  useEffect(() => {
    if (!settling || (read.kind === "read" && read.refreshing)) return;
    sending.current = false;
    setSettling(false);
    setRequest(null);
  }, [read, settling]);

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

  const press = async (next: ReviewWriteAction) => {
    // A press HQ may not have received is asked again under its own id, never sent twice.
    if (answer === "retry" && request?.action.press === next.press) return retry();
    if (operations === null || orgId == null || sending.current || request !== null) return;
    sending.current = true;
    if (next.press === "merge") {
      const intent = { ...next.write, orgId };
      setRequest({ id: operations.pressId(intent).requestId, action: next });
      setAcknowledged(undefined);
      setLast(undefined);
      operations.press(intent).catch(() => undefined);
      return;
    }
    const id = randomUUID();
    setRequest({ id, action: next });
    setAcknowledged(undefined);
    setLast(undefined);
    try {
      await operations.submit({ ...next.write, orgId }, id);
    } catch {
      setRequest(null);
      sending.current = false;
      setLast({ outcome: { kind: "unanswered", reason: undefined }, press: next.press });
    }
  };

  // A press waiting to be asked again stands free: pressing it again asks again.
  const underWay =
    starting || readingFrom !== undefined || (request !== null && answer !== "retry");
  const outcome: ChangePressOutcome | undefined =
    last?.outcome ??
    (answer === "retry" ? { kind: "unanswered", reason: answerReason } : undefined);
  const moved = last?.outcome.kind === "moved";

  return {
    acknowledged,
    press,
    request: request === null ? undefined : { ...request, progress },
    /** Whether a press of an act the change's record does or does not offer can be sent now. */
    stateOf: (offered: boolean) =>
      changePressState(read, {
        connected: operations !== null && orgId != null,
        hqAway,
        underWay,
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
