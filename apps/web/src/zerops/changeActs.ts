import {
  operationProgress,
  type HqChangeMetadata,
  type OperationProgress,
} from "@t3tools/client-runtime/data";
import { changeReviewReceipt, type ReviewAction } from "@t3tools/client-runtime/zerops";
import { Atom } from "effect/reactivity";
import { useEffect, useRef, useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useAccountDataOptional, useProjection } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";

const UNPRESSED = Atom.make<OperationProgress>({ stage: "unknown" });
type ReviewWriteAction = Extract<ReviewAction, { readonly write: unknown }>;

/**
 * A sheet follows the one request it submitted until the account has applied HQ's receipt and its
 * own read of the change holds what the request moved.
 */
export function useChangeReviewPress(read: HqChangeMetadata) {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId;
  const sending = useRef(false);
  const [request, setRequest] = useState<{
    readonly id: string;
    readonly action: ReviewWriteAction;
  } | null>(null);
  const [acknowledged, setAcknowledged] = useState<ReviewWriteAction>();
  const [readingFrom, setReadingFrom] = useState<number>();
  const [reason, setReason] = useState<string | undefined>();
  const [starting, setStarting] = useState(false);
  // HQ applied the write; the press stays under way until this read holds what it moved.
  const [settling, setSettling] = useState(false);
  const progress = useProjection(operationProgress, request?.id ?? null, UNPRESSED);
  const receipt = request === null ? null : changeReviewReceipt(progress);
  const outcome = receipt?.kind;
  const action = request?.action;
  const refusal = receipt?.kind === "refused" ? receipt.reason : undefined;
  useEffect(() => {
    if (outcome !== "refused") return;
    sending.current = false;
    setReason(refusal);
    setRequest(null);
  }, [outcome, refusal]);

  const acceptedId = outcome === "read" ? request?.id : undefined;
  useEffect(() => {
    if (acceptedId === undefined || operations === null || action === undefined) return;
    let following = true;
    void operations.untilApplied(acceptedId).then((application) => {
      if (!following) return;
      // Accepted either way: the press is free again. Where the updated Work has not arrived the
      // sheet says so, and a press on what it still shows is HQ's to refuse as out of date.
      if (application === "unconfirmed") {
        setReason("HQ accepted the request. The updated Work has not arrived.");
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
    setRequest(null);
  }, [read, readingFrom]);

  const press = async (action: ReviewWriteAction) => {
    if (operations === null || orgId == null || sending.current || request !== null) return;
    sending.current = true;
    const id = randomUUID();
    setRequest({ id, action });
    setAcknowledged(undefined);
    setReason(undefined);
    try {
      await operations.submit({ ...action.write, orgId }, id);
    } catch {
      setRequest(null);
      sending.current = false;
      setReason("HQ did not confirm the request.");
    }
  };

  const retrying = useRef(false);
  const retry = async () => {
    if (operations === null || request === null || outcome !== "retry" || retrying.current) return;
    retrying.current = true;
    setStarting(true);
    try {
      await operations.askAgain(request.id);
    } catch {
      setReason("HQ did not confirm the request.");
    } finally {
      setStarting(false);
      retrying.current = false;
    }
  };

  return {
    acknowledged,
    press,
    request: request === null ? undefined : { ...request, progress },
    blocked:
      starting ||
      request !== null ||
      readingFrom !== undefined ||
      read.kind !== "read" ||
      read.refreshing ||
      read.unavailable,
    changing: starting || request !== null,
    moved: outcome === "moved",
    movedPress: outcome === "moved" ? request?.action.press : undefined,
    reread:
      read.kind === "read" &&
      !read.refreshing &&
      outcome !== "read" &&
      (outcome === "moved" || outcome === "unanswered" || read.unavailable)
        ? () => setReadingFrom(read.generation)
        : undefined,
    retry: outcome === "retry" && !starting ? retry : undefined,
    reason:
      reason ??
      (read.kind === "read" && read.unavailable
        ? "HQ is not answering right now."
        : receipt?.kind === "retry" || receipt?.kind === "unanswered"
          ? (receipt.reason ?? "HQ did not confirm the request.")
          : undefined),
  };
}
