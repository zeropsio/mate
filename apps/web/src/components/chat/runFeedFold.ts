import { flushSync } from "react-dom";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { travelProgress, travelTiming } from "./runMotion.logic";
import type { TimelineRowSharedState } from "./timelineContext";

/**
 * How "Show work" and "Hide work" move the work's room (K12): as every change of a run's card
 * travels (`travelTiming`), so a whole run's work opening never leaps most of its way in its first
 * frame, as a strong ease-out over 220 ms did (450 of 600 px).
 */
function foldTiming(way: number): KeyframeAnimationOptions {
  const { durationMs, steepness } = travelTiming(way);
  const points = Array.from({ length: 17 }, (_, at) => travelProgress(at / 16, steepness));
  return { duration: durationMs, easing: `linear(${points.join(", ")})` };
}

/** The room a run's work stands in under its line: its height and the gap over it. */
export interface FeedRoom {
  readonly height: number;
  readonly gap: number;
}

export function roomOf(feed: HTMLElement): FeedRoom {
  return {
    height: feed.getBoundingClientRect().height,
    gap: parseFloat(getComputedStyle(feed).marginTop) || 0,
  };
}

function feedFrame({ height, gap }: FeedRoom): Keyframe {
  return { height: `${height}px`, marginTop: `${gap}px`, overflow: "hidden" };
}

/**
 * Eases a run's work from the room it stood in before the person asked, to
 * its own: only what is under the line they clicked moves. Reduced motion
 * shows it at once.
 */
export function easeFeedHeight(feed: HTMLElement, from: FeedRoom): void {
  const to = roomOf(feed);
  if (Math.abs(to.height + to.gap - from.height - from.gap) < 1 || prefersReducedMotion()) {
    return;
  }
  feed.animate(
    [feedFrame(from), feedFrame(to)],
    foldTiming(to.height + to.gap - from.height - from.gap),
  );
}

/**
 * Eases a run's work shut from `from`, drawn as it goes, and folds it (`done`, drawn at once, so
 * no frame shows it open again) once it is shut.
 */
export function shutFeed(feed: HTMLElement, from: FeedRoom, done: () => void): Animation {
  const shut = feed.animate([feedFrame(from), feedFrame({ height: 0, gap: 0 })], {
    ...foldTiming(from.height + from.gap),
    fill: "forwards",
  });
  shut.onfinish = () => {
    flushSync(done);
    shut.cancel();
  };
  return shut;
}

/**
 * Folds the work over a run's line shut (`foldWork`): from its height, less
 * `shift` — how much higher the line stands without its hairline and room,
 * which the fold starts by keeping — to nothing, clipping as it closes; `done`
 * once it is shut.
 */
export function foldAway(
  above: HTMLElement,
  shift: number,
  done: () => void,
  onFoldWork: NonNullable<TimelineRowSharedState["onFoldWork"]>,
): () => void {
  const from = above.getBoundingClientRect().height + shift;
  if (from < 1) {
    done();
    return () => undefined;
  }
  return onFoldWork({ above, from, done });
}
