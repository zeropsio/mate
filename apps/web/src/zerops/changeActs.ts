import {
  actState,
  operationEnd,
  operationProgress,
  shownHqNavigationAtom,
  STREAM_POLICY,
  type ActEnd,
  type ActState,
  type HqChangeMetadata,
  type OperationEnd,
  type OperationProgress,
  type ReadAfresh,
  type ReadAfreshOptions,
} from "@t3tools/client-runtime/data";
import {
  askingPeople,
  changeReviewActions,
  changeReviewReceipt,
  type ReviewAction,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import {
  CHANGE_PRESS_WORDS,
  changePressAwaited,
  changePressOutcomeStands,
  changePressResolved,
  changePressState,
  changePressUnderWay,
  mergeAttemptOutcome,
  type ChangePressesSent,
  type ChangePressOutcome,
} from "@t3tools/client-runtime/zerops/work/changePress";
import { changeOutcome } from "@t3tools/client-runtime/zerops";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";

import { useAccountDataOptional, useProjection } from "./accountData";
import {
  HQ_UNFOLLOWED,
  useAccountOperationsOptional,
  type AccountOperations,
  type ChangePressed,
} from "./accountOperations";
import { sendBackAnswer } from "./sendBack";

const UNPRESSED = Atom.make<OperationProgress>({ stage: "unknown" });
const UNENDED = Atom.make<OperationEnd>(null);
const NO_PRESS = Atom.make<ChangePressed | null>(null);
// No Merge followed here: read as nothing pressed (`merging` guards every use).
const UNMERGED = Atom.make<ActState>({ stage: "working", sinceMs: null });
type ReviewWriteAction = Extract<ReviewAction, { readonly write: unknown }>;
type WritePress = ReviewWriteAction["press"];

/**
 * A surface that draws its presses from the change's Work (its card, a Needs you row), which HQ's
 * record of the change can lag behind: the writes that record offers now, and a fresh read of it.
 */
export interface ChangePressesDrawn {
  readonly ask?: true;
  readonly offers: ReadonlyArray<ReviewAction> | undefined;
  readonly readAfresh: (options: ReadAfreshOptions) => Promise<ReadAfresh>;
}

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
 *
 * A surface that draws its presses from Work (`drawn`) presses an act (`act`): sent at once where
 * the record offers it, made on a record still read it shows on its way and goes once the record
 * is read again (`changePressAwaited`), held it says why.
 */
export function useChangeReviewPress(
  link: Parameters<AccountOperations["lastChangePressOf"]>[0]["link"],
  read: HqChangeMetadata,
  drawn?: ChangePressesDrawn,
) {
  const operations = useAccountOperationsOptional();
  // HQ's stream lost: a write now would be answered at once, unsent, so the press waits for it.
  const hqAway = useAtomValue(shownHqNavigationAtom, (read) => read.writesHeld);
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
    readonly press: WritePress | undefined;
  }>();
  const [starting, setStarting] = useState(false);
  // An act pressed on a record still read: its presses, and how the fresh read asked for it ended.
  const [awaiting, setAwaiting] = useState<{
    readonly action: ReviewWriteAction;
    readonly asked: ReadAfresh | undefined;
    /** HQ has compared the change with main for longer than the press waits. */
    readonly overdue?: true;
  } | null>(null);
  const progress = useProjection(operationProgress, request?.id ?? null, UNPRESSED);
  const merging = request?.action.press === "merge";
  // A press of this change made on another of its surfaces (its card, its sheet, Needs you) is
  // the same press: this one holds while it is on its way, as the one that pressed it does.
  const change = read.kind === "read" ? read.detail.change : undefined;
  const lastPress = useAtomValue(
    useMemo(
      () =>
        operations === null || orgId == null
          ? NO_PRESS
          : operations.lastChangePressOf({
              orgId,
              link: { appId: link.appId, number: link.number },
            }),
      [link.appId, link.number, operations, orgId],
    ),
  );
  const view = lastPress?.view;
  const recovered = lastPress?.recovered === true && lastPress.requestId === request?.id;
  // A row hears the answer only to its own press: the change's card says the rest.
  const asked = request !== null;
  useLayoutEffect(() => {
    if (!operations || !orgId || !change || (drawn?.ask && !asked)) return;
    return operations.onPressAnswer(
      { orgId, link: { appId: change.appId, number: change.number } },
      (line) => {
        setLast({ outcome: { kind: "answer", line }, press: undefined });
      },
    );
  }, [operations, orgId, change?.appId, change?.number, drawn?.ask, asked]);
  useEffect(() => {
    if (!recovered) return;
    sending.current = false;
    setRequest(null);
  }, [recovered]);
  const elsewhereId =
    request === null && !lastPress?.recovered ? (lastPress?.requestId ?? null) : null;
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
  const answer = recovered ? undefined : receipt?.kind;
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
      outcome:
        answer === "moved" || answer === "not-sent"
          ? { kind: answer }
          : { kind: answer, reason: answerReason },
      press: pressed,
    });
    setRequest(null);
  }, [answer, answerReason, pressed]);

  // A Merge's own attempt ended: merged, Merge runs in place until the change's record, read
  // again, holds it (the sheet draws that record, which lags HQ's merge by a read); otherwise what
  // it came to (`mergeAttemptOutcome`).
  const mergeStage = merging && !recovered ? merge.stage : undefined;
  const mergeSaid = merging ? mergeAttemptOutcome(merge) : undefined;
  useEffect(() => {
    if (!merging || mergeStage === undefined || mergeStage === "working") return;
    if (mergeStage === "done" && request) setAcknowledged(request.action);
    if (
      mergeStage === "done" &&
      read.kind === "read" &&
      changeOutcome(read.detail.change) === undefined
    ) {
      setReadingFrom(read.generation);
      return;
    }
    sending.current = false;
    if (mergeSaid !== undefined) setLast({ outcome: mergeSaid, press: "merge" });
    setRequest(null);
    // mergeSaid is derived from mergeStage and its words, read with it; the record is read once,
    // as the attempt ends.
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
        (read.generation > readingFrom || changeOutcome(read.detail.change) !== undefined));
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
      const answered = sendBackAnswer(request.action, orgId);
      await operations.askAgain(request.id);
      answered?.(operations.readProgress(request.id));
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
    elsewhere: pressedElsewhere || view !== undefined,
    settling: starting || readingFrom !== undefined || awaiting !== null,
  };
  const connected = operations !== null && orgId != null;

  // The write the record offers now for one of an act's presses.
  const recordOffers = useMemo(
    () =>
      change === undefined
        ? undefined
        : changeReviewActions(change, changeReviewLook(change, undefined)),
    [change],
  );
  const offers = drawn ? drawn.offers : recordOffers;
  const stillOffered = (action: ReviewWriteAction, current = recordOffers) =>
    current?.some(
      (item) =>
        "write" in item &&
        item.press === action.press &&
        item.write.basis === action.write.basis &&
        item.write.link.appId === action.write.link.appId &&
        item.write.link.number === action.write.link.number,
    ) === true;
  const offerAmong = (presses: ReadonlyArray<WritePress>) =>
    offers?.find(
      (action): action is ReviewWriteAction => "write" in action && presses.includes(action.press),
    );

  // A changed offer can hide a warning. Only the receipt frees a saved press.
  const unconfirmed =
    answer === "retry" ? pressed : last?.outcome.kind === "unanswered" ? last.press : undefined;
  const resolved =
    view === undefined &&
    unconfirmed !== undefined &&
    changePressResolved(read, offerAmong([unconfirmed]) !== undefined);
  useEffect(() => {
    if (!resolved) return;
    sending.current = false;
    setLast(undefined);
    setRequest(null);
  }, [resolved]);

  const press = async (next: ReviewWriteAction) => {
    // A press HQ may not have received is asked again under its own id, never sent twice.
    if (answer === "retry" && request?.action.press === next.press) return retry();
    // The press's own guard is the answer its button is drawn by: on its way it waits; held, it
    // says why in its outcome line.
    const state = changePressState(read, {
      connected,
      hqAway,
      underWay: changePressUnderWay(sent, next.press),
      offered: true,
    });
    if (state.kind === "on-its-way") return;
    if (state.kind === "held") {
      setLast({ outcome: state, press: next.press });
      return;
    }
    return send(next);
  };

  // Sends one write; `sending` only holds a second press in the frame before the first one draws.
  const send = async (next: ReviewWriteAction) => {
    if (operations === null || orgId == null || sending.current || view !== undefined) return;
    sending.current = true;
    if (next.press === "merge") {
      const intent = { ...next.write, orgId };
      setRequest({ id: operations.pressId(intent).requestId, action: next });
      setAcknowledged(undefined);
      setLast(undefined);
      // Its end is the attempt's (the effect above); a press that broke before it was sent frees
      // the Merge and says so, as any other press does.
      operations.press(intent).catch(() => {
        setRequest(null);
        sending.current = false;
        setLast({ outcome: { kind: "unanswered", reason: undefined }, press: next.press });
      });
      return;
    }
    // Under the change's press id (`pressId`), so every surface of the change follows it.
    const intent = { ...next.write, orgId };
    setRequest({ id: operations.pressId(intent).requestId, action: next });
    setAcknowledged(undefined);
    setLast(undefined);
    try {
      const answered = sendBackAnswer(next, orgId);
      const { progress } = await operations.press(intent);
      answered?.(progress);
    } catch {
      setRequest(null);
      sending.current = false;
      setLast({ outcome: { kind: "unanswered", reason: undefined }, press: next.press });
    }
  };

  /** Whether an act drawn from Work can be pressed now: one answer for its button and `act`. */
  const stateOfAct = (presses: ReadonlyArray<WritePress>) => {
    const offer = offerAmong(presses);
    const dim =
      offers?.find((item) => "held" in item && presses.includes(item.press)) ??
      recordOffers?.find((item) => "held" in item && presses.includes(item.press));
    if (dim && "held" in dim) return { kind: "held", cause: "not-offered", why: dim.held } as const;
    return changePressState(read, {
      connected,
      hqAway,
      underWay: changePressUnderWay(sent, offer?.press ?? presses[0]),
      offered: offer !== undefined && stillOffered(offer),
      drawnByWork: offer !== undefined,
    });
  };
  /** `people`: whom an ask to merge asks; with nobody picked it asks nobody. */
  const act = (presses: ReadonlyArray<WritePress>, people?: ReadonlyArray<string>) => {
    const state = stateOfAct(presses);
    const offer = offerAmong(presses);
    if (state.kind === "ready" && offer !== undefined) {
      const asking = askingPeople(offer, people);
      return asking === undefined ? undefined : void press(asking);
    }
    if (state.kind === "awaits-record" && offer) {
      const action = askingPeople(offer, people);
      if (!action) return;
      setLast(undefined);
      setAwaiting({ action, asked: undefined });
      return;
    }
    // Held: the press says why, in its outcome line.
    if (state.kind === "held") setLast({ outcome: state, press: presses[0] });
  };

  // An awaited press asks the record afresh, bounded by the read's own deadline.
  const asking = awaiting !== null && awaiting.asked === undefined;
  const readAfresh = drawn?.readAfresh;
  useEffect(() => {
    if (!asking || readAfresh === undefined) return;
    const stop = new AbortController();
    void readAfresh({ within: STREAM_POLICY.baselineTimeoutMs, signal: stop.signal }).then(
      (asked) => {
        if (!stop.signal.aborted)
          setAwaiting((before) => (before === null ? null : { ...before, asked }));
      },
    );
    return () => stop.abort();
  }, [asking, readAfresh]);
  // HQ still compares the change with a main that moved: the press waits for its word, as long as
  // the read itself may take.
  const judging = change?.next?.move === "wait-core";
  const waitsJudged = awaiting !== null && awaiting.asked === "answered" && judging;
  useEffect(() => {
    if (!waitsJudged) return;
    const bound = setTimeout(
      () => setAwaiting((before) => (before === null ? null : { ...before, overdue: true })),
      STREAM_POLICY.baselineTimeoutMs,
    );
    return () => clearTimeout(bound);
  }, [waitsJudged]);
  // It goes the moment the record offers it, or says why once the fresh read did not.
  const awaitedOffer =
    awaiting && stillOffered(awaiting.action) && offers && stillOffered(awaiting.action, offers)
      ? awaiting.action
      : undefined;
  const awaited =
    awaiting === null
      ? undefined
      : changePressAwaited(read, {
          offered: awaitedOffer !== undefined,
          asked: awaiting.asked,
          judging: !judging ? "judged" : awaiting.overdue === true ? "overdue" : "judging",
        });
  const awaitedWhy = awaited?.kind === "held" ? awaited.why : undefined;
  useEffect(() => {
    if (awaiting === null || awaited === undefined || awaited.kind === "wait") return;
    setAwaiting(null);
    if (awaited.kind === "held") setLast({ outcome: awaited, press: awaiting.action.press });
    else if (awaitedOffer !== undefined) {
      const state = changePressState(read, {
        connected,
        hqAway,
        underWay: sent.elsewhere,
        offered: true,
      });
      if (state.kind === "held") setLast({ outcome: state, press: awaitedOffer.press });
      else if (state.kind === "ready") void send(awaitedOffer);
    }
    // `send` is this render's; the press is decided by the awaited answer alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaiting, awaited?.kind, awaitedWhy, awaitedOffer]);

  // On its way, not merely waiting to be asked again: every act holds and the stop turns.
  const busy = sent.elsewhere || sent.settling || (sent.sent !== null && !sent.sent.askAgain);
  // The record's hold now, whatever the press: a held press's why is said only while it holds.
  const hold = changePressState(read, { connected, hqAway, underWay: false, offered: true });
  const lastOffered = last?.press !== undefined && offerAmong([last.press]) !== undefined;
  const outcome: ChangePressOutcome | undefined =
    view === "checking"
      ? { kind: "checking", line: CHANGE_PRESS_WORDS.checking }
      : view === "unavailable"
        ? { kind: "answer", line: HQ_UNFOLLOWED }
        : last !== undefined && changePressOutcomeStands(last.outcome, hold, lastOffered)
          ? last.outcome
          : answer === "retry"
            ? { kind: "unanswered", reason: answerReason }
            : undefined;
  const moved = last?.outcome.kind === "moved";
  // Every act of the change waits on HQ's answer, so the person can ask for it now.
  const askHqAgain =
    view === "unavailable" && operations && lastPress
      ? () => void operations.askAgain(lastPress.requestId)
      : undefined;

  return {
    acknowledged,
    press,
    /** The press on its way: this surface's, or a Merge another surface of the change made. */
    pressing: busy
      ? (request?.action.press ??
        awaiting?.action.press ??
        (pressedElsewhere && elsewhereMerges ? "merge" : undefined))
      : undefined,
    /** A press of the change is on its way, made here or on another of its surfaces: every act holds. */
    busy,
    /**
     * Whether a press the change's record does or does not offer can be sent now: the one answer
     * its button is drawn by and `press` acts on. A press waiting to be asked again stands free
     * only where its own `press` is named.
     */
    stateOf: (offered: boolean, press?: WritePress) =>
      changePressState(read, {
        connected,
        hqAway,
        underWay: changePressUnderWay(sent, press),
        offered,
      }),
    stateOfAct,
    act,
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
    askHqAgain,
    retry:
      askHqAgain !== undefined ? askHqAgain : answer === "retry" && !starting ? retry : undefined,
  };
}
