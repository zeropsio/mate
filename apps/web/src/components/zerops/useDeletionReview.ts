import { HqError } from "@t3tools/client-runtime/zerops/hq";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { useEffect, useState } from "react";

import { useOfficialHq } from "~/zerops/accountHq";
import {
  deletionAnswered,
  deletionAskedAgain,
  deletionHoldPasses,
  deletionReviewFor,
  deletionUnanswered,
  type DeletionProject,
  type DeletionReview,
} from "./deletion.logic";

/** How soon HQ is asked again about a hold that passes. */
const HOLD_ASKED_AGAIN_MS = 4_000;

/**
 * The person's review of the deletion, answered by HQ: its plan of exactly their choices, asked
 * again whenever they change one or the project's `facts` do. `form` names the form on the page,
 * `recorded` the steps of the deletion that stopped and is asked for again there.
 */
export function useDeletionReview(
  appId: string,
  form: string | undefined,
  facts: string,
  recorded: DeletionProject["steps"],
) {
  const api = useOfficialHq()?.api;
  const [held, setHeld] = useState<DeletionReview>();
  const review =
    form === undefined ? undefined : deletionReviewFor(held, `${appId}:${form}`, facts, recorded);
  if (review !== undefined && review !== held) setHeld(review);
  const onReview = (change: (held: DeletionReview) => DeletionReview) =>
    setHeld((now) => (now === undefined ? now : change(now)));
  const ask = review?.ask;
  const choices = review?.choices;
  useEffect(() => {
    if (api === undefined || ask === undefined || choices === undefined) return;
    const reading = new AbortController();
    const said = (change: (held: DeletionReview) => DeletionReview) => {
      if (!reading.signal.aborted) setHeld((now) => (now === undefined ? now : change(now)));
    };
    api.deletionPlan(appId, choices, reading.signal).then(
      (plan) => said((now) => deletionAnswered(now, ask, plan)),
      (cause: unknown) =>
        said((now) =>
          deletionUnanswered(now, ask, {
            invalid: cause instanceof HqError && cause.code === "invalid",
            words: zeropsErrorMessage(cause),
          }),
        ),
    );
    return () => reading.abort();
    // One question a number: the choices are those it was asked with.
  }, [api, appId, ask]);
  const passes = deletionHoldPasses(review);
  useEffect(() => {
    if (!passes) return;
    const timer = setTimeout(
      () => setHeld((now) => (now === undefined ? now : deletionAskedAgain(now))),
      HOLD_ASKED_AGAIN_MS,
    );
    return () => clearTimeout(timer);
  }, [passes, ask]);
  return { review, onReview };
}
