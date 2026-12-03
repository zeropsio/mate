import {
  operationProgress,
  type HqChangeMetadata,
  type OperationProgress,
} from "@t3tools/client-runtime/data";
import { changeReviewReceipt, type ReviewAction } from "@t3tools/client-runtime/zerops";
import { Atom } from "effect/reactivity";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useAccountDataOptional, useProjection } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";

const UNPRESSED = Atom.make<OperationProgress>({ stage: "unknown" });
type ReviewWriteAction = Extract<ReviewAction, { readonly write: unknown }>;

/** A sheet follows the one request it submitted, then waits for HQ's next metadata answer. */
export function useChangeReviewPress(
  read: HqChangeMetadata,
  readAgain: () => void,
  appId: string | null,
  onAcknowledged?: (action: ReviewWriteAction) => void,
) {
  const operations = useAccountOperationsOptional();
  const account = useAccountDataOptional();
  const orgId = account?.orgId;
  const readAppWork = account?.readAppWork;
  const sending = useRef(false);
  const [request, setRequest] = useState<{
    readonly id: string;
    readonly action: ReviewWriteAction;
  } | null>(null);
  const [acknowledged, setAcknowledged] = useState<ReviewWriteAction>();
  const [refreshFrom, setRefreshFrom] = useState<number | null>(null);
  const [reason, setReason] = useState<string | undefined>();
  const [starting, setStarting] = useState(false);
  const [answered, setAnswered] = useState<string>();
  const [workReadAttempt, setWorkReadAttempt] = useState(0);
  const [workReadFailed, setWorkReadFailed] = useState(false);
  const acknowledge = useEffectEvent((action: ReviewWriteAction) => {
    setAcknowledged(action);
    onAcknowledged?.(action);
  });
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

  const acceptedId = outcome === "read" ? request?.id : undefined;
  useEffect(() => {
    if (acceptedId === undefined || orgId == null || appId === null) return;
    if (readAppWork === undefined) {
      setWorkReadFailed(true);
      return;
    }
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    void readAppWork(orgId, appId, signal).then(
      () => {
        if (!controller.signal.aborted) setAnswered(acceptedId);
      },
      () => {
        if (!controller.signal.aborted) setWorkReadFailed(true);
      },
    );
    return () => controller.abort();
  }, [acceptedId, appId, orgId, readAppWork, workReadAttempt]);

  useEffect(() => {
    if (!refreshed || (acceptedId !== undefined && answered !== acceptedId)) return;
    if (acceptedId !== undefined && request !== null) acknowledge(request.action);
    sending.current = false;
    setRefreshFrom(null);
    setRequest(null);
  }, [acceptedId, answered, refreshed, request]);

  const press = async (action: ReviewWriteAction) => {
    if (operations === null || orgId == null || sending.current || request !== null) return;
    sending.current = true;
    const id = randomUUID();
    setRequest({ id, action });
    setAcknowledged(undefined);
    setWorkReadFailed(false);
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
    if (workReadFailed) {
      if (appId !== null) account?.retryDetail({ family: "hqAppWork", ownerId: appId });
      setWorkReadFailed(false);
      setWorkReadAttempt((attempt) => attempt + 1);
    }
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
      workReadFailed ||
      outcome === "moved" ||
      outcome === "unanswered" ||
      (read.kind === "read" && read.unavailable)
        ? reread
        : undefined,
    retry: outcome === "retry" && !starting ? retry : undefined,
    reason: workReadFailed
      ? "HQ did not confirm the updated work. Read again."
      : read.kind === "read" && read.unavailable
        ? "HQ is not answering right now."
        : receipt?.kind === "retry" || receipt?.kind === "unanswered"
          ? (receipt.reason ?? "HQ did not confirm the request.")
          : reason,
  };
}
