/** Keyed row activity; list consumers compose the same readers without owning list-key caches. */
import {
  accountReadsAtom,
  createMateActivityReaders,
  mateLimitAtom,
  menuFaceOf,
  rowAgentActivity,
  threadAgentActivity,
  type ZeropsAgentActivity,
  hqMateOverviewAtom,
  hqMatePresenceAtom,
  mateAttentionAtom,
  shownAttentionProjectsAtom,
} from "@t3tools/client-runtime/data";
import { mateStandingOf } from "@t3tools/client-runtime/data";
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import type { EnvironmentConnectionPhase } from "@t3tools/client-runtime/connection";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";
import { ThreadId, type EnvironmentId, type ScopedThreadRef } from "@t3tools/contracts";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import { environmentShell } from "../state/shell";
import { environmentThreadShells } from "../state/threads";
import { zeropsEnvironmentsAtom } from "../state/zerops";
import { useUiStateStore } from "../uiStateStore";
import { elapsedWords } from "@t3tools/shared/timeWords";
import { formatDayAwareTimestamp, formatUpcomingTimestamp } from "../timestampFormat";
import { minuteMsAtom } from "../hooks/useNowMinute";
import { timestampFormatAtom } from "../hooks/useSettings";
import { liveStepWords } from "./liveStep";
import { threadOnScreenAtom } from "./threadOnScreen";

const visitsAtom = Atom.make((get) => {
  get.addFinalizer(
    useUiStateStore.subscribe((state, previous) => {
      if (state.threadLastVisitedAtById !== previous.threadLastVisitedAtById)
        get.setSelf(state.threadLastVisitedAtById);
    }),
  );
  return useUiStateStore.getState().threadLastVisitedAtById;
});
const visitOfThreadAtom = Atom.family((key: string) => Atom.make((get) => get(visitsAtom)[key]));
/** A replacement socket keeps following its shells until it answers or fails. */
const followsShell = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get): boolean => {
    const phase: EnvironmentConnectionPhase | undefined = get(zeropsEnvironmentsAtom).find(
      (entry) => entry.environmentId === environmentId,
    )?.connection.phase;
    return (
      phase === "connected" ||
      phase === "reconnecting" ||
      (phase === "connecting" && Option.getOrElse(get.self<boolean>(), () => false))
    );
  }),
);

const environmentOfProjectAtom = Atom.family((projectId: string) =>
  Atom.make(
    (get) =>
      get(zeropsEnvironmentsAtom).find((entry) => entry.zeropsProjectId === projectId)
        ?.environmentId,
  ),
);

const { mateActivity, mateActivityOfProject } = createMateActivityReaders({
  threadShell: environmentThreadShells.threadShellAtom,
  followsShell,
  visitedAt: visitOfThreadAtom,
  onScreen: threadOnScreenAtom,
  liveStepWords,
});

export const mateActivityAtom = Atom.family((projectId: string) =>
  Atom.make((get) => {
    const account = get(accountReadsAtom);
    return account?.orgId == null
      ? undefined
      : get(mateActivityOfProject(account.orgId, projectId));
  }),
);

/** The menu reads the main conversation even when the preview follows an interrupted thread. */
export const sharedMateStandingAtom = Atom.family((projectId: string) =>
  Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account?.orgId == null) return undefined;
    const { attention } = get(mateAttentionAtom(projectId));
    const ref =
      attention?.mainThreadId == null
        ? null
        : {
            environmentId: attention.source.environmentId,
            threadId: attention.mainThreadId,
          };
    const shell = ref && get(environmentThreadShells.threadShellAtom(ref));
    const followed = ref !== null && shell !== null && get(followsShell(ref.environmentId));
    const limit = ref && get(mateLimitAtom(scopedThreadKey(ref)));
    const format = get(timestampFormatAtom);
    const offline = get(hqMatePresenceAtom(projectId))?.online === false;
    const nowMs = offline || limit?.kind === "limited" ? get(minuteMsAtom) : Date.now();
    return get(
      account.data.project(
        {
          name: "mateStanding",
          keyOf: (id: string) => id,
          derive: (read, orgId) => {
            return mateStandingOf(
              read,
              { orgId, projectId },
              {
                shell,
                followed,
                limit: limit ?? undefined,
                nowMs,
                liveStepWords,
                allowed: [],
                upcoming: (iso) => formatUpcomingTimestamp(iso, format, nowMs),
                past: (iso) => formatDayAwareTimestamp(iso, format, nowMs),
                elapsed: (iso) =>
                  elapsedWords(nowMs - Date.parse(iso), { style: "compact", precision: "minute" }),
              },
            );
          },
          equals: sameValue,
        },
        account.orgId,
      ),
    );
  }).pipe(Atom.withEquality(sameValue)),
);

export const mateStandingAtom = Atom.family((projectId: string) =>
  Atom.make((get) => {
    const standing = get(sharedMateStandingAtom(projectId));
    if (!standing) return undefined;
    const { word, label, line } = standing;
    return {
      word,
      label,
      line:
        word === "no_computer" ||
        word === "being_made" ||
        word === "making_stopped" ||
        word === "work_stopped"
          ? line
          : null,
    };
  }).pipe(Atom.withEquality(sameValue)),
);

export const menuStandingsAtom = Atom.make((get) => {
  const account = get(accountReadsAtom);
  const rows = account?.orgId == null ? {} : get(account.data.project(orgMateRows, account.orgId));
  return Object.fromEntries(Object.keys(rows).map((id) => [id, get(mateStandingAtom(id))]));
}).pipe(Atom.withEquality(sameValue));

/** How far a row's time may run behind its source's: under the minute its label counts in. */
const TIME_SLACK_MS = 60_000;

/** A time that moved by what a row's label would show; a time that came or went counts too. */
const timeMoved = (a: string, b: string) =>
  a !== b && !(Math.abs(Date.parse(a) - Date.parse(b)) < TIME_SLACK_MS);

function sameActivity(
  a: ZeropsAgentActivity | undefined,
  b: ZeropsAgentActivity | undefined,
): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  // A delivery that only nudges the time is no new menu fact; one that moves it by what the row's
  // label shows is, or the row would say "19h" of a Mate last seen six hours ago.
  if (timeMoved(a.at, b.at)) return false;
  const before = { ...a, at: "" };
  return shareEqual(before, { ...b, at: "" }) === before;
}

export const threadActivityAtom = Atom.family((key: string | null) =>
  Atom.make((get) => {
    const ref = key === null ? null : parseScopedThreadKey(key);
    if (ref === null || key === null) return undefined;
    const shell = get(environmentThreadShells.threadShellAtom(ref));
    if (shell === null) return undefined;
    const activity = threadAgentActivity(shell, get(visitOfThreadAtom(key)), {
      nowMs: Date.now(),
      limit: get(mateLimitAtom(key)),
      liveStepWords,
    });
    return activity;
  }).pipe(Atom.withEquality(sameActivity)),
);

/** The tree reads only state, order, quiet membership and counts; row text has its own demand. */
const mateMenuActivityAtom = Atom.family((projectId: string) =>
  Atom.make((get) => {
    const activity = get(mateActivityAtom(projectId));
    if (activity === undefined) return undefined;
    const {
      subject: _subject,
      snippet: _snippet,
      liveStep: _step,
      question: _question,
      errorLine: _error,
      ...facts
    } = activity;
    return { ...facts, subject: undefined, snippet: undefined };
  }).pipe(Atom.withEquality((a, b) => a === b || shareEqual(a, b) === a)),
);

/**
 * Which of the Mates named (project ids joined by ",") work now, as the menu draws their faces
 * (`menuFaceOf`), joined the same way: whether a person's Mate works, for the Board's rows of the
 * tasks it holds (`BoardContext.working`). A string, so it changes only as one starts or stops.
 */
export const matesWorkingAtom = Atom.family((ids: string) =>
  Atom.make((get): string =>
    ids
      .split(",")
      .filter((id) => id !== "" && menuFaceOf(get(mateActivityAtom(id))) === "working")
      .join(","),
  ),
);

export const matesMenuActivityAtom = Atom.make(
  (get) =>
    new Map(
      get(shownAttentionProjectsAtom).flatMap((id) => {
        const activity = get(mateMenuActivityAtom(id));
        return activity === undefined ? [] : [[id, activity] as const];
      }),
    ),
).pipe(
  Atom.withEquality(
    (a: ReadonlyMap<string, ZeropsAgentActivity>, b) =>
      a.size === b.size && [...a].every(([id, value]) => b.get(id) === value),
  ),
);

const emptyMateActivity: ReadonlyMap<string, ZeropsAgentActivity> = new Map();
export const matesActivityAtom = Atom.make((get) => {
  const account = get(accountReadsAtom);
  return account?.orgId == null ? emptyMateActivity : get(mateActivity(account.orgId));
});

/** Header and crew enumeration composes the same demanded conversation readers as the menu. */
export const environmentActivitiesAtom = Atom.family((environmentId: EnvironmentId | null) =>
  Atom.make(
    (get) =>
      new Map(
        environmentId === null
          ? []
          : get(environmentThreadShells.environmentThreadRefsAtom(environmentId)).flatMap((ref) => {
              const activity = get(threadActivityAtom(scopedThreadKey(ref)));
              return activity === undefined ? [] : [[ref.threadId, activity] as const];
            }),
      ),
  ),
);

/** Whether a chat's own reading says a run of its works now: its helpers alone are no run. */
const runs = (activity: ZeropsAgentActivity) =>
  activity.kind === "working" && activity.waitsOnHelpers !== true;

export interface RunningMateChat {
  readonly ref: ScopedThreadRef;
  readonly title: string | undefined;
  readonly at: string;
}

/**
 * A Mate's chats that work now, by conversation id, each by its own reading, and none while nothing
 * says the Mate's word is of now (its row rests then too). Each source speaks only while it is of
 * now itself: HQ's relayed rows while HQ hears the Mate's overview, and over them the shells while
 * this page's shell of the Mate is live. One kept through a lost socket is where the run was then.
 */
export const mateRunningChatsAtom = Atom.family((projectId: string) =>
  Atom.make((get): ReadonlyArray<RunningMateChat> => {
    if (!get(mateAttentionAtom(projectId)).live) return [];
    const readings = new Map<string, RunningMateChat>();
    const read = (
      environmentId: EnvironmentId,
      activity: ZeropsAgentActivity,
      title: string | undefined,
    ) => {
      if (runs(activity))
        readings.set(activity.threadId, {
          ref: { environmentId, threadId: activity.threadId },
          title: activity.standUp === true ? undefined : title?.trim() || activity.task,
          at: activity.at,
        });
      else readings.delete(activity.threadId);
    };
    const overview = get(hqMateOverviewAtom(projectId));
    const relayed =
      overview?.presence.overview === "live" ? overview.identity?.environmentId : undefined;
    if (relayed !== undefined) {
      const main = overview?.main;
      const titles = new Map(overview?.threads?.list.map(({ id, title }) => [id, title]));
      if (main != null) {
        const limit = get(
          mateLimitAtom(scopedThreadKey({ environmentId: relayed, threadId: main.id })),
        );
        read(
          relayed,
          threadAgentActivity({ ...main, environmentId: relayed }, undefined, {
            nowMs: Date.now(),
            limit,
            liveStepWords,
          }),
          main.title,
        );
      }
      for (const row of overview?.conversations ?? []) {
        const id = ThreadId.make(row.conversationId);
        read(
          relayed,
          rowAgentActivity(row, relayed, undefined, { nowMs: Date.now(), liveStepWords }),
          (id === main?.id ? main.title : titles.get(id)) ?? row.subject ?? undefined,
        );
      }
    }
    const environmentId = get(environmentOfProjectAtom(projectId));
    if (
      environmentId !== undefined &&
      get(followsShell(environmentId)) &&
      get(environmentShell.stateValueAtom(environmentId)).status === "live"
    )
      for (const [id, activity] of get(environmentActivitiesAtom(environmentId))) {
        const shell = get(environmentThreadShells.threadShellAtom({ environmentId, threadId: id }));
        read(environmentId, activity, shell?.title);
      }
    return [...readings.values()];
  }).pipe(Atom.withEquality((a, b) => shareEqual(a, b) === a)),
);
