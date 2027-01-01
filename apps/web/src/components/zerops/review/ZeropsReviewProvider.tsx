/**
 * Review's provider: the one door every Review word opens (R1, `review.ts`).
 *
 * Mounted once, above the menu, the conversation, the composer and the pages, so every door
 * reaches the same review: a change, the next release, a roll back, a crew task, work no Draft
 * holds yet. Two doors to
 * the same thing open the same review. It holds the sheet's width. A review belongs to the page
 * it was opened over: leaving that page (another Mate, another project) closes it.
 */
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";

import { useLocation } from "@tanstack/react-router";
import { XIcon } from "lucide-react";

import { closedByPress, pressClosed } from "./closedByPress";
import { useReviewSheet, ZeropsReviewDialog } from "./ZeropsReviewDialog";
import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import {
  CloseReviewContext,
  ReviewContext,
  ReviewQueueContext,
  reviewTargetKey,
  ShownReviewContext,
  type OpenReview,
  type OpenReviewOptions,
  type ReviewQueueControl,
  type ReviewTarget,
} from "~/zerops/review";
import {
  reviewQueueHolds,
  reviewQueueSide,
  reviewQueueStart,
  reviewQueueWith,
  type ReviewQueue,
} from "~/zerops/reviewQueue.logic";
import { appChunk } from "~/lib/appChunks";

/**
 * A review's code, fetched by the app's warmer once the page has settled (`appChunks.ts`), so the
 * first Review draws the review at once: fetched on the press, the dialog stood blank with only
 * its × for 0.3 s (a run 2 follow-up). A fetch that failed is fetched again on the next try; one
 * that never ran is the lazy fallback's.
 */
function preloadable<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | undefined;
  let loading: Promise<ComponentType<P>> | undefined;
  const start = appChunk(
    () =>
      (loading ??= load().then(
        (component) => (loaded = component),
        (error: unknown) => {
          loading = undefined;
          throw error;
        },
      )),
  );
  const Lazy = lazy(() => start().then((component) => ({ default: component })));
  return function Preloaded(props: P) {
    // Chosen once: the lazy one that drew it keeps drawing it, so a review never mounts again.
    const [Shown] = useState(() => loaded ?? Lazy);
    return <Shown {...props} />;
  };
}

const ZeropsChangeReview = preloadable(() =>
  import("./ZeropsChangeReview").then((module) => module.ZeropsChangeReview),
);
const ZeropsCrewTaskReview = preloadable(() =>
  import("./ZeropsCrewTaskReview").then((module) => module.ZeropsCrewTaskReview),
);
const CrewTaskReview = preloadable(() =>
  import("../../ask/CrewTaskReview").then((module) => module.CrewTaskReview),
);
const CrewRunReview = preloadable(() =>
  import("../../ask/CrewTaskReview").then((module) => module.CrewRunReview),
);
const DraftlessWorkReview = preloadable(() =>
  import("../../chat/DraftlessWorkSheet").then((module) => module.DraftlessWorkReview),
);
const TaskReview = preloadable(() =>
  import("../projectAutomation/TaskSheet").then((module) => module.TaskReview),
);
const ReleaseCardReview = preloadable(() =>
  import("../../chat/appBar/AppReleaseCard").then((module) => module.ReleaseCardReview),
);

interface ShownReview {
  readonly target: ReviewTarget;
  /** What opened it: the review grows from it and gives the focus back to it. */
  readonly from: HTMLElement | null;
  /** The changes reviewed together, where it was opened on several (`OpenReviewOptions.queue`). */
  readonly queue?: ReviewQueue | undefined;
  readonly version?: number | undefined;
  readonly openFold?: OpenReviewOptions["openFold"];
  readonly confirmDrop?: OpenReviewOptions["confirmDrop"] | undefined;
  readonly asksMerge?: true | undefined;
}

/** One key per look a door asks for: another version or fold of the same change is another look. */
function lookKey(
  target: ReviewTarget,
  look: Pick<OpenReviewOptions, "version" | "openFold" | "confirmDrop" | "asksMerge">,
): string {
  return JSON.stringify([
    reviewTargetKey(target),
    look.version,
    look.openFold,
    look.confirmDrop !== undefined,
    look.asksMerge,
  ]);
}

export function ZeropsReviewProvider({ children }: { readonly children: ReactNode }) {
  const [shown, setShown] = useState<ShownReview | null>(null);
  const [open, setOpen] = useState(false);
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = open;
  }, [open]);

  const openReview = useCallback<OpenReview>((target, options) => {
    if (pressClosed(lookKey(target, options ?? {}))) return;
    setShown((current) => {
      const from = options?.from ?? null;
      const queue = options?.queue;
      if (
        target.kind === "change" &&
        (options?.version !== undefined ||
          options?.openFold !== undefined ||
          options?.confirmDrop !== undefined ||
          options?.asksMerge === true)
      )
        return {
          target,
          from,
          version: options.version,
          openFold: options.openFold,
          confirmDrop: options.confirmDrop,
          asksMerge: options.asksMerge,
        };
      if (queue !== undefined && queue.length > 0 && target.kind === "change") {
        return { target, from, queue: reviewQueueWith(reviewQueueStart(queue), { at: target }) };
      }
      if (current === null || !isOpen.current) return { target, from };
      if (reviewTargetKey(current.target) === reviewTargetKey(target)) return current;
      // A door inside a queued review to another queued change ("Builds on #11") steps within it.
      if (current.queue !== undefined && target.kind === "change") {
        if (reviewQueueHolds(current.queue, target)) {
          const arrived = reviewQueueSide(current.queue, target);
          return {
            ...current,
            target,
            queue: reviewQueueWith(current.queue, { at: target, arrived }),
          };
        }
      }
      return { target, from };
    });
    setOpen(true);
  }, []);

  const go = useCallback<ReviewQueueControl["go"]>((target) => {
    // Never under a sheet already closing: what it shows stays until it is gone.
    if (!isOpen.current) return;
    setShown((current) =>
      current?.queue === undefined || !reviewQueueHolds(current.queue, target)
        ? current
        : {
            ...current,
            target,
            queue: reviewQueueWith(current.queue, {
              at: target,
              arrived: reviewQueueSide(current.queue, target),
            }),
          },
    );
  }, []);
  const pressed = useCallback<ReviewQueueControl["pressed"]>((target, done) => {
    setShown((current) =>
      current?.queue === undefined || !reviewQueueHolds(current.queue, target)
        ? current
        : { ...current, queue: reviewQueueWith(current.queue, { done: { target, kind: done } }) },
    );
  }, []);
  const queue = shown?.queue;
  const queueControl = useMemo<ReviewQueueControl | null>(
    () => (queue === undefined ? null : { queue, go, pressed }),
    [go, pressed, queue],
  );

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  // The page it was opened over is left (another Mate's conversation, another project): it goes
  // with it. A page's own search (a fold, a picked row) keeps it.
  const pathname = useLocation({ select: (location) => location.pathname });
  const [openedOver, setOpenedOver] = useState(pathname);
  if (pathname !== openedOver) {
    setOpenedOver(pathname);
    if (open) setOpen(false);
  }

  // A Draft that comes while the sheet closes never opens it again.
  const drafted = useCallback<OpenReview>(
    (target) => {
      if (isOpen.current) openReview(target);
    },
    [openReview],
  );

  const showing = open && shown !== null;
  const sheet = useReviewSheet(showing);
  const titleId = useId();
  // The dialog stays mounted and only opens and closes: one that mounts already open is shown
  // without its entrance.
  return (
    <ReviewContext.Provider value={openReview}>
      <CloseReviewContext value={close}>
        <ShownReviewContext value={showing ? reviewTargetKey(shown.target) : null}>
          {children}
        </ShownReviewContext>
      </CloseReviewContext>
      <ZeropsReviewDialog
        from={shown?.from ?? null}
        labelledBy={titleId}
        place={
          shown?.target.kind === "release" || shown?.target.kind === "rollback" ? "card" : "beside"
        }
        onClosed={() => {
          setShown(null);
        }}
        onOpenChange={(next, beside) => {
          if (beside === true && shown !== null) closedByPress(lookKey(shown.target, shown));
          setOpen(next);
        }}
        open={showing}
        sheet={sheet}
      >
        <ReviewQueueContext.Provider value={queueControl}>
          {shown === null ? null : (
            <ReviewBody close={close} drafted={drafted} shown={shown} titleId={titleId} />
          )}
        </ReviewQueueContext.Provider>
      </ZeropsReviewDialog>
    </ReviewContext.Provider>
  );
}

function ReviewBody({
  shown,
  titleId,
  close,
  drafted,
}: {
  readonly shown: ShownReview;
  /** The work it shows got its Draft: the review goes on as that Draft's. */
  readonly drafted: OpenReview;
  readonly titleId: string;
  readonly close: () => void;
}) {
  const { target } = shown;
  const body = (() => {
    switch (target.kind) {
      case "change":
        return (
          <ZeropsChangeReview
            initialVersion={shown.version}
            openFold={shown.openFold}
            confirmsDrop={shown.confirmDrop}
            asksMerge={shown.asksMerge}
            onClose={close}
            target={target}
            titleId={titleId}
          />
        );
      case "release":
      case "rollback":
        return <ReleaseCardReview onClose={close} target={target} titleId={titleId} />;
      case "task":
        return <TaskReview onClose={close} target={target} />;
      case "crew-task":
        return <ZeropsCrewTaskReview onClose={close} target={target} titleId={titleId} />;
      case "crew-card":
        return <CrewTaskReview onClose={close} target={target} />;
      case "crew-run":
        return <CrewRunReview onClose={close} target={target} />;
      case "making":
        return <DraftlessWorkReview onClose={close} onDraft={drafted} target={target} />;
    }
  })();
  return (
    // Keyed by what it shows, so another review starts from its own state.
    <div className="contents" key={lookKey(target, shown)}>
      <Suspense
        fallback={
          <div className="relative h-96">
            <h2 id={titleId} className="sr-only">
              Review
            </h2>
            <div className="absolute end-2 top-2">
              <Button aria-label="Close" onClick={close} size="icon-sm" variant="ghost-muted">
                <XIcon aria-hidden="true" />
              </Button>
            </div>
            <Loading label="The review" shape="room" />
          </div>
        }
      >
        {body}
      </Suspense>
    </div>
  );
}
