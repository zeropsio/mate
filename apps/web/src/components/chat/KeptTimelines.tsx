/**
 * The conversation pane's lists (`keptTimelines.logic.ts`). The open
 * conversation's list shows; the last few left stay mounted out of sight, as
 * they stood when the person left them, so a return shows its rows in place
 * in the frame the header changes — nothing placed again, nothing faded in.
 * A kept list reads its conversation's rows while it is out of sight, so
 * rows that come meanwhile are placed at its end before it shows again; it
 * starts reading only once something of its conversation has changed since it
 * was left, at an idle moment.
 *
 * Reading, and nobody about to open it, a kept list reads its
 * conversation at once as a turn starts or ends, and what streams there about
 * once a second (`useWarmTimeline`'s hold), not on every word: whichever way
 * the person comes back — the menu, ⌘K, a shortcut, back — its rows were
 * placed out of sight at most a second behind. Resting on its menu row lays
 * it out again before the press, and reads it no sooner: read live there, it
 * derived its whole conversation in the press's pointerdown, and the view's
 * own reading takes it over as it opens. Gone quiet — nothing read for a
 * while, no run going on — it is not laid out until it shows
 * (`content-visibility`, `keptRests`): its rows keep where they stand, and
 * what moves in it is not restyled unseen.
 *
 * Not `<Activity mode="hidden">`: under it a list is `display: none` with
 * its effects gone, so a list warming (a conversation about to open) could
 * never measure and place its rows; out of sight here a list keeps its
 * layout and its effects, and shows with nothing measured again.
 */
import {
  createRef,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type RefObject,
} from "react";
import type { LegendListRef } from "@legendapp/list/react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";

import { useThreadShells } from "../../state/entities";

import { CrewTimelineContext, type CrewTimeline } from "../zerops/crew/CrewTaskCard";
import {
  KEPT_OUT_OF_SIGHT,
  KeptTimelineContext,
  type KeptTimelineState,
} from "./keptTimelineContext";
import {
  KEPT_RESTS_AFTER_MS,
  keepTimelines,
  keptRests,
  keptSlotTimeline,
  warmingTimeline,
  type KeptTimeline,
} from "./keptTimelines.logic";
import {
  useKeptConversationChanged,
  useKeptConversationHold,
} from "~/zerops/keptConversationWatch";
import { useWarmTimeline, type WarmTimelineProps } from "./useWarmTimeline";
import { HELD_READ_EVERY_MS } from "./heldRead";
import { rememberedTimelineInset } from "./timelineInsets";
import { ConversationOpeningLayer } from "./ConversationOpeningStage";
import { MessagesTimeline } from "./MessagesTimeline";
import { forgetRunFolds } from "./runCard.logic";
import { ConversationWatchContext } from "./conversationWatch";
import { useRevealPane } from "../ask/askReveal";
import { afterPaint } from "~/lib/afterPaint";
import { useWarmTimelineAsk } from "../../zerops/warmTimeline";

type TimelineProps = ComponentProps<typeof MessagesTimeline>;

interface Shown {
  readonly timeline: TimelineProps;
  readonly crewTimeline: CrewTimeline | null;
}

/**
 * A kept conversation stays while its Mate lists it: a Mate removed, or the
 * conversation deleted, takes its list with it.
 */
function useKeptTimelineAlive(): (key: string) => boolean {
  const threads = useThreadShells();
  return useMemo(() => {
    const present = new Set(
      threads.map((thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))),
    );
    return (key: string) => present.has(key);
  }, [threads]);
}

export function KeptTimelines({
  open,
  timeline,
  crewTimeline,
  alive: aliveAsSaid,
  insetMeasured = true,
  insetRemembered = true,
  Reader = WarmTimelineReader,
}: {
  /** The open conversation's key. */
  readonly open: string;
  /** The open conversation's list, its `listRef` the pane's own. */
  readonly timeline: TimelineProps;
  readonly crewTimeline: CrewTimeline | null;
  /** Whether a kept conversation may stay; its Mate listing it, when not said. */
  readonly alive?: (key: string) => boolean;
  /**
   * The open conversation's inset is measured since it opened, or at least
   * remembered from before. A list placed out of sight with another inset
   * waits out of sight for its own, a frame, rather than move once shown:
   * one never measured, and one whose conversation changed while it was
   * away — its banners may have too.
   */
  readonly insetMeasured?: boolean;
  readonly insetRemembered?: boolean;
  /** What reads an out-of-sight list's own props (`useWarmTimeline`). */
  readonly Reader?: TimelineReader;
}) {
  // A press aimed at another conversation ends as this one opens.
  useRevealPane(open);
  // The conversation the person is about to open, heard here, never by the view around: asked
  // at a press's pointerdown, it drew the whole view again before the press opened anything.
  const warm = useWarmTimelineAsk();
  // Subscribed here, not by the view around: only the keeper hears the shells change.
  const listed = useKeptTimelineAlive();
  const alive = aliveAsSaid ?? listed;
  const [kept, setKept] = useState<ReadonlyArray<KeptTimeline>>(() =>
    keepTimelines([], { open, alive }),
  );
  const next = keepTimelines(kept, { open, alive });
  // A list pushed out of the kept ones lets its holds go once the press's page is painted, not in
  // that press: its Mate's detail forgotten there took 17 ms of publishing in the press's task.
  const [leaving, setLeaving] = useState<ReadonlyArray<string>>([]);
  if (next !== kept) {
    setKept(next);
    const out = kept.filter(
      (slot) => slot.key !== open && !next.some((stays) => stays.key === slot.key),
    );
    if (out.length > 0) setLeaving((was) => [...was, ...out.map((slot) => slot.key)]);
  }
  useEffect(() => {
    if (leaving.length === 0) return;
    let gone = false;
    afterPaint(() => {
      if (!gone) setLeaving([]);
    });
    return () => {
      gone = true;
    };
  }, [leaving]);
  // Whether the open list stands where it stays: nothing warms while it is placed.
  const [standing, setStanding] = useState<{ readonly key: string; readonly standing: boolean }>({
    key: open,
    standing: false,
  });
  const openShown = useMemo(
    () => ({
      shown: true,
      onStanding: (key: string, now: boolean) => {
        setStanding((held) =>
          held.key === key && held.standing === now ? held : { key, standing: now },
        );
      },
    }),
    [],
  );
  const warming = warmingTimeline({
    asked: warm !== null && alive(warm) ? warm : null,
    open,
    kept: next,
    placing: !(standing.key === open && standing.standing),
  });
  // The pane's own props a warming list is drawn with, as they were when it began.
  const [warmBase, setWarmBase] = useState<{
    readonly key: string;
    readonly timeline: TimelineProps;
  } | null>(null);
  // A list warmed for a conversation no longer asked for goes once the next frame is painted, not
  // in the press that asked for another: a press on a kept conversation took the list a rest on
  // another row had warmed down in its pointerdown, and with it that Mate's holds at HQ (10 ms).
  const lingering =
    warming === null && warmBase !== null && !next.some((slot) => slot.key === warmBase.key);
  if (warming === null && warmBase !== null && !lingering) setWarmBase(null);
  useEffect(() => {
    if (!lingering) return;
    let gone = false;
    afterPaint(() => {
      if (!gone) setWarmBase(null);
    });
    return () => {
      gone = true;
    };
  }, [lingering]);
  if (warming !== null && warmBase?.key !== warming) {
    const inset = rememberedTimelineInset(warming);
    setWarmBase({
      key: warming,
      timeline:
        inset === undefined
          ? { ...timeline, askRoomEnd: 0 }
          : { ...timeline, contentInsetEndAdjustment: inset, askRoomEnd: 0 },
    });
  }
  const widths = useKeptWidths(open);
  // What each list showed last, drawn as it is while it is hidden.
  const shown = useRef(new Map<string, Shown>());
  const listRefs = useRef(new Map<string, RefObject<LegendListRef | null>>());
  const listRefOf = (key: string) => {
    let ref = listRefs.current.get(key);
    if (ref === undefined) {
      ref = createRef<LegendListRef | null>();
      listRefs.current.set(key, ref);
    }
    return ref;
  };

  useLayoutEffect(() => {
    shown.current.set(open, { timeline, crewTimeline });
    for (const key of [...shown.current.keys()]) {
      if (next.some((slot) => slot.key === key)) continue;
      // Let go: its runs fold as it goes, as a list unmounting folds them.
      shown.current.delete(key);
      listRefs.current.delete(key);
      forgetRunFolds(key);
    }
  });
  useEffect(() => {
    const kept = shown.current;
    return () => {
      for (const key of kept.keys()) forgetRunFolds(key);
    };
  }, []);

  // One list of slots, so a list warming keeps its instance as it opens.
  const slots = next.map((slot) => {
    if (slot.key === open) {
      return (
        <TimelineSlot
          key={slot.key}
          threadKey={slot.key}
          Reader={Reader}
          crewTimeline={crewTimeline}
          boxRef={widths.box}
          kept={openShown}
          listRef={timeline.listRef}
          mode={insetMeasured ? "open" : insetRemembered ? "remembered" : "settling"}
          timeline={timeline}
        />
      );
    }
    const last = shown.current.get(slot.key);
    return last === undefined ? null : (
      <TimelineSlot
        key={slot.key}
        threadKey={slot.key}
        Reader={Reader}
        crewTimeline={last.crewTimeline}
        kept={KEPT_OUT_OF_SIGHT}
        listRef={listRefOf(slot.key)}
        mode="hidden"
        readsLive={warm === slot.key}
        timeline={last.timeline}
        width={widths.of(slot.key)}
      />
    );
  });
  if (warmBase !== null && (warmBase.key === warming || lingering)) {
    slots.push(
      <TimelineSlot
        key={warmBase.key}
        threadKey={warmBase.key}
        Reader={Reader}
        crewTimeline={null}
        kept={KEPT_OUT_OF_SIGHT}
        listRef={listRefOf(warmBase.key)}
        mode="warm"
        timeline={warmBase.timeline}
      />,
    );
  }
  for (const key of leaving) slots.push(<Hold key={`leaving:${key}`} threadKey={key} />);
  return slots;
}

/**
 * The width each conversation's list was last shown at, and the chat row's then (the column with
 * its side panel): a list kept out of sight is laid out at the width it will show at — its own, as
 * the row has grown or shrunk since. Laid out at the open one's, a conversation whose side panel
 * stood otherwise came back at another width, its rows wrapped again in sight (719 against
 * 1005 px). Read as the browser lays them out, never in a commit.
 */
function useKeptWidths(open: string): {
  readonly box: RefObject<HTMLDivElement | null>;
  readonly of: (key: string) => number | undefined;
} {
  const box = useRef<HTMLDivElement | null>(null);
  const seen = useRef(new Map<string, { readonly width: number; readonly row: number }>());
  const [row, setRow] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = box.current;
    // The row the chat column shares with its side panel: its width is the panel's and the list's.
    const around = element?.closest("[data-chat-column-maximized-away]")?.parentElement ?? null;
    if (element === null || around === null || typeof ResizeObserver === "undefined") return;
    let width: number | null = null;
    let rowNow: number | null = null;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const size = entry.borderBoxSize[0]?.inlineSize ?? entry.contentRect.width;
        if (entry.target === element) width = size;
        else rowNow = size;
      }
      if (width === null || rowNow === null) return;
      // A panel taking the whole row leaves the list no width of its own to keep.
      if (width > 0) seen.current.set(open, { width, row: rowNow });
      setRow(rowNow);
    });
    observer.observe(element);
    observer.observe(around);
    return () => observer.disconnect();
  }, [open]);
  const of = (key: string) => {
    const was = seen.current.get(key);
    return was === undefined || row === null ? undefined : Math.max(0, was.width + row - was.row);
  };
  return { box, of };
}

/** A kept list at rest out of sight: skipped by layout and style until it shows. */
const SKIPPED = { contentVisibility: "hidden" } as const;

/**
 * One list. Out of sight it keeps its layout — invisible, over the open one's
 * place, at the width it will show at — so it is never measured again as it
 * shows: its rows stand where they stood, and a list warming places its rows
 * there too.
 */
const TimelineSlot = memo(function TimelineSlot({
  threadKey,
  Reader,
  mode,
  timeline,
  crewTimeline,
  listRef,
  kept,
  readsLive = true,
  width,
  boxRef,
}: {
  readonly threadKey: string;
  readonly Reader: TimelineReader;
  /**
   * Open; open but out of sight a frame more, its inset on its way; kept out
   * of sight; or warming for a conversation about to open.
   */
  readonly mode: "open" | "remembered" | "settling" | "hidden" | "warm";
  readonly timeline: TimelineProps;
  readonly crewTimeline: CrewTimeline | null;
  readonly listRef: RefObject<LegendListRef | null>;
  readonly kept: KeptTimelineState;
  /** Kept out of sight, whether someone is about to open it: it is laid out again. */
  readonly readsLive?: boolean;
  /** Kept out of sight, the width it will show at (`useKeptWidths`); the pane's when not known. */
  readonly width?: number | undefined;
  /** The open one's box, measured as it shows (`useKeptWidths`). */
  readonly boxRef?: RefObject<HTMLDivElement | null>;
}) {
  // An out-of-sight list's own props, read beside it, so it takes the
  // conversation's rows as they come — an answer arriving while the person
  // is elsewhere is measured and placed out of sight, never on the return.
  // As it opens the reader goes and the list stays, the pane's props taking
  // over; kept again, it reads anew.
  const [warmed, setWarmed] = useState<WarmTimelineProps | null>(null);
  // Whether its conversation changed while it was out of sight.
  const [changedAway, setChangedAway] = useState(false);
  const changedNow =
    mode === "hidden" &&
    warmed !== null &&
    (warmed.latestTurn?.turnId !== timeline.latestTurn?.turnId ||
      warmed.latestTurn?.state !== timeline.latestTurn?.state ||
      warmed.latestTurn?.completedAt !== timeline.latestTurn?.completedAt);
  if (changedNow && !changedAway) setChangedAway(true);
  if (mode === "open" && changedAway) setChangedAway(false);
  const opened = mode === "open" || mode === "remembered" || mode === "settling";
  if (opened && warmed !== null) setWarmed(null);
  // Out of sight since a frame was painted. A list just left turns inert only then: made inert in
  // the press, each of its elements was restyled in it. Its clip keeps the pointer out meanwhile.
  const [away, setAway] = useState(!opened);
  if (opened && away) setAway(false);
  useEffect(() => {
    if (opened || away) return;
    let gone = false;
    afterPaint(() => {
      if (!gone) setAway(true);
    });
    return () => {
      gone = true;
    };
  }, [opened, away]);
  // A list left reads nothing while nothing of its conversation changes: it stands as it was
  // shown, which is its conversation as it is. Read at once, it derived the whole conversation
  // again out of sight after every switch, and the press after it collected what that left.
  // Something changed since it was left, it reads from the next idle moment on, never in a press.
  const [stirred, setStirred] = useState(false);
  if (opened && stirred) setStirred(false);
  const stir = useCallback(() => setStirred(true), []);
  const reads = away && (mode === "warm" || stirred);
  const shown = mode === "open" || (mode === "remembered" && !changedAway);
  // Kept out of sight, gone quiet: not laid out until it shows.
  const read = warmed ?? timeline;
  const [quietSince, setQuietSince] = useState<TimelineProps | WarmTimelineProps | null>(null);
  useEffect(() => {
    if (mode !== "hidden") return;
    const quiet = setTimeout(() => setQuietSince(read), KEPT_RESTS_AFTER_MS);
    return () => clearTimeout(quiet);
  }, [mode, read]);
  const skipped = keptRests({
    hidden: mode === "hidden",
    readsLive,
    working: read.isWorking === true || read.runningTurnId != null,
    quiet: quietSince === read,
  });
  const props: TimelineProps | null = opened
    ? timeline
    : mode === "hidden"
      ? keptSlotTimeline(timeline, warmed)
      : warmed === null
        ? null
        : keptSlotTimeline(timeline, warmed);
  return (
    <ConversationOpeningLayer>
      <div
        aria-hidden={shown ? undefined : true}
        // Out of sight by its opacity and its clip, never by `visibility` or `pointer-events`:
        // both are inherited, and each restyled every element of both lists a switch hides and
        // shows (5 ms a property for 480 elements). The clip keeps the pointer out, `inert` the
        // focus and find-in-page.
        className={shown ? "absolute inset-0" : "absolute inset-0 [clip-path:inset(50%)] opacity-0"}
        data-kept-timeline={shown ? undefined : ""}
        inert={!shown && (opened || away)}
        ref={boxRef}
        style={
          width === undefined || shown
            ? skipped
              ? SKIPPED
              : undefined
            : { width, right: "auto", ...(skipped ? SKIPPED : null) }
        }
      >
        {props === null ? null : (
          <KeptTimelineContext key="list" value={kept}>
            <CrewTimelineContext value={crewTimeline}>
              <ConversationWatchContext value={props.watching === true}>
                <MessagesTimeline {...props} listRef={listRef} />
              </ConversationWatchContext>
            </CrewTimelineContext>
          </KeptTimelineContext>
        )}
        {mode === "hidden" ? <Hold key="hold" threadKey={threadKey} /> : null}
        {!opened && !reads ? <Stir key="stir" onStir={stir} threadKey={threadKey} /> : null}
        {reads ? (
          <Reader
            key="reader"
            hold={mode === "hidden"}
            onRead={setWarmed}
            openEnvironmentId={timeline.activeThreadEnvironmentId}
            threadKey={threadKey}
          />
        ) : null}
      </div>
    </ConversationOpeningLayer>
  );
});

/** Reads a conversation's own list props for a list out of sight, and tells them. */
type TimelineReader = (props: {
  readonly threadKey: string;
  /** Out of sight and nobody about to open it: it reads only as a turn starts or ends. */
  readonly hold: boolean;
  readonly openEnvironmentId: TimelineProps["activeThreadEnvironmentId"];
  readonly onRead: (props: WarmTimelineProps | null) => void;
}) => null;

function WarmTimelineReader({
  threadKey,
  hold,
  openEnvironmentId,
  onRead,
}: {
  readonly threadKey: string;
  readonly hold: boolean;
  readonly openEnvironmentId: TimelineProps["activeThreadEnvironmentId"];
  readonly onRead: (props: WarmTimelineProps | null) => void;
}) {
  const props = useWarmTimeline(threadKey, openEnvironmentId, hold);
  useLayoutEffect(() => {
    onRead(props);
  }, [onRead, props]);
  return null;
}

/** What a list kept out of sight holds of its Mate at HQ for as long as it is kept. */
function Hold({ threadKey }: { readonly threadKey: string }) {
  useKeptConversationHold(threadKey);
  return null;
}

/** Tells, at the next idle moment, that something of a conversation kept out of sight changed. */
function Stir({ threadKey, onStir }: { readonly threadKey: string; readonly onStir: () => void }) {
  const changed = useKeptConversationChanged(threadKey);
  useEffect(() => {
    if (!changed) return;
    if (typeof requestIdleCallback !== "function") {
      const later = setTimeout(onStir, 0);
      return () => clearTimeout(later);
    }
    const idle = requestIdleCallback(onStir, { timeout: HELD_READ_EVERY_MS });
    return () => cancelIdleCallback(idle);
  }, [changed, onStir]);
  return null;
}
