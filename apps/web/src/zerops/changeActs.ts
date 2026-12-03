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

/** A sheet follows the one request it submitted, then waits for HQ's next metadata answer. */
export function useChangeReviewPress(read: HqChangeMetadata, readAgain: () => void) {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId;
  const sending = useRef(false);
  const [request, setRequest] = useState<{
    readonly id: string;
    readonly action: ReviewWriteAction;
  } | null>(null);
  const [acknowledged, setAcknowledged] = useState<ReviewWriteAction>();
  const [refreshFrom, setRefreshFrom] = useState<number | null>(null);
  const [reason, setReason] = useState<string | undefined>();
  const [starting, setStarting] = useState(false);
  const progress = useProjection(operationProgress, request?.id ?? null, UNPRESSED);
  const receipt = request === null ? null : changeReviewReceipt(progress);
  const outcome = receipt?.kind;
  const refusal = receipt?.kind === "refused" ? receipt.reason : undefined;
  const generation = read.kind === "read" ? read.generation : null;
  const refreshed =
    refreshFrom !== null &&
    (read.kind === "gone" ||
      read.kind === "refused" ||
      (read.kind === "read" &&
        !read.refreshing &&
        !read.unavailable &&
        read.generation > refreshFrom));

  useEffect(() => {
    if (outcome === "read" && request !== null) setAcknowledged(request.action);
    if (
      (outcome === "read" || outcome === "refused") &&
      refreshFrom === null &&
      generation !== null
    ) {
      setRefreshFrom(generation);
      setReason(refusal);
      readAgain();
    }
  }, [generation, outcome, readAgain, refusal, refreshFrom, request]);

  useEffect(() => {
    if (!refreshed) return;
    sending.current = false;
    setRefreshFrom(null);
    setRequest(null);
  }, [refreshed]);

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
      setReason("HQ did not confirm the request. Read the change again.");
      if (generation !== null) {
        setRefreshFrom(generation);
        readAgain();
      } else {
        sending.current = false;
      }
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

  const reread = () => {
    if (read.kind !== "read" || read.refreshing) return;
    setRefreshFrom(read.generation);
    readAgain();
  };

  return {
    acknowledged,
    press,
    request: request === null ? undefined : { ...request, progress },
    blocked:
      starting ||
      request !== null ||
      refreshFrom !== null ||
      read.kind !== "read" ||
      read.unavailable,
    changing: starting || request !== null,
    moved: outcome === "moved",
    movedPress: outcome === "moved" ? request?.action.press : undefined,
    reread:
      outcome === "moved" || outcome === "unanswered" || (read.kind === "read" && read.unavailable)
        ? reread
        : undefined,
    retry: outcome === "retry" && !starting ? retry : undefined,
    reason:
      read.kind === "read" && read.unavailable
        ? "HQ is not answering right now."
        : receipt?.kind === "retry" || receipt?.kind === "unanswered"
          ? (receipt.reason ?? "HQ did not confirm the request.")
          : reason,
  };
}
