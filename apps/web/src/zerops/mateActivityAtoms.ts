/** Keyed row activity; list consumers compose the same readers without owning list-key caches. */
import {
  accountReadsAtom,
  mateLimitAtom,
  hqMateOverviewAtom,
  mateAttentionAtom,
  shownAttentionProjectsAtom,
} from "@t3tools/client-runtime/data";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";
import { ThreadId, type EnvironmentId, type ScopedThreadRef } from "@t3tools/contracts";
import type { MateMarkState } from "@t3tools/shared/brand";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import { environmentShell } from "../state/shell";
import { environmentThreadShells } from "../state/threads";
import { zeropsEnvironmentsAtom } from "../state/zerops";
import { useUiStateStore } from "../uiStateStore";
import { MATE_AWAY_GRACE_MS } from "./lastKnownMate.logic";
import { matesActivityOf, socketStands } from "./mateActivity";
import { threadOnScreenAtom } from "./threadOnScreen";
import type { ZeropsAgentActivity } from "./agentActivity";
import { rowAgentActivity, threadAgentActivity } from "./agentActivity";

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
const environmentOfProjectAtom = Atom.family((projectId: string) =>
  Atom.make((get): { readonly id: EnvironmentId; readonly standing: boolean } | null => {
    const environment = get(zeropsEnvironmentsAtom).find(
      (entry) => entry.zeropsProjectId === projectId,
    );
    if (environment === undefined) return null;
    const before = Option.getOrUndefined(
      get.self<{ readonly id: EnvironmentId; readonly standing: boolean } | null>(),
    );
    return {
      id: environment.environmentId,
      standing: socketStands(
        environment.connection.phase,
        before?.id === environment.environmentId && before.standing,
      ),
    };
  }).pipe(
    Atom.withEquality(
      (a: { readonly id: EnvironmentId; readonly standing: boolean } | null, b) =>
        a?.id === b?.id && a?.standing === b?.standing,
    ),
  ),
);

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
    const activity = threadAgentActivity(
      shell,
      get(visitOfThreadAtom(key)),
      undefined,
      get(mateLimitAtom(key)),
    );
    return activity;
  }).pipe(Atom.withEquality(sameActivity)),
);

/**
 * How long a Mate's row keeps its live reading once its word stops being of now: a Mate relinking
 * to HQ — every Mate at once, one by one, when HQ is deployed — is back within it, and its row
 * never flashes what was last known meanwhile. A restart's grace (`MATE_AWAY_GRACE_MS`).
 */
export const MATE_RELINK_GRACE_MS = MATE_AWAY_GRACE_MS;

/**
 * A row's reading through a relink: one no longer of now (`remembered`) that follows a live one
 * keeps the live one until `MATE_RELINK_GRACE_MS` after it was lost (`lostAt`), then gives way;
 * a live one, or one never live here, is itself. `wakeAt` is when the held one gives way.
 */
function throughRelink(input: {
  readonly previous: ZeropsAgentActivity | undefined;
  readonly next: ZeropsAgentActivity | undefined;
  readonly lostAt: number | undefined;
  readonly nowMs: number;
}): {
  readonly activity: ZeropsAgentActivity | undefined;
  readonly lostAt: number | undefined;
  readonly wakeAt: number | undefined;
} {
  const { previous, next, nowMs } = input;
  if (next?.remembered !== true || previous === undefined || previous.remembered === true)
    return { activity: next, lostAt: undefined, wakeAt: undefined };
  const lostAt = input.lostAt ?? nowMs;
  const wakeAt = lostAt + MATE_RELINK_GRACE_MS;
  return nowMs < wakeAt
    ? { activity: previous, lostAt, wakeAt }
    : { activity: next, lostAt: undefined, wakeAt: undefined };
}

export const mateActivityAtom = Atom.family((projectId: string) => {
  // Since when its reading has not been of now, while its row holds the live one.
  let lostAt: number | undefined;
  return Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account?.orgId == null) return undefined;
    const overview = get(hqMateOverviewAtom(projectId));
    const attention = get(mateAttentionAtom(projectId));
    const socket = get(environmentOfProjectAtom(projectId));
    const environmentId =
      attention.attention?.source.environmentId ?? overview?.identity?.environmentId ?? socket?.id;
    const threadId = attention.attention?.mainThreadId ?? attention.attention?.lastThreadId;
    const refs =
      environmentId === undefined
        ? []
        : threadId == null
          ? get(environmentThreadShells.environmentThreadRefsAtom(environmentId))
          : [{ environmentId, threadId }];
    const threads = refs.flatMap((ref) => {
      const shell = get(environmentThreadShells.threadShellAtom(ref));
      return shell === null ? [] : [shell];
    });
    const keys = new Set(
      threads.map((thread) =>
        scopedThreadKey({ environmentId: thread.environmentId, threadId: thread.id }),
      ),
    );
    // The chat the attention names: read off an engine Mate's row where this page holds no shell.
    if (environmentId !== undefined && threadId != null)
      keys.add(scopedThreadKey({ environmentId, threadId }));
    if (overview?.identity !== undefined && overview.main)
      keys.add(
        scopedThreadKey({
          environmentId: overview.identity.environmentId,
          threadId: overview.main.id,
        }),
      );
    const visits = Object.fromEntries(
      [...keys].flatMap((key) => {
        const at = get(visitOfThreadAtom(key));
        return at === undefined ? [] : [[key, at]];
      }),
    );
    // The conversation open and visible, when it is one of this Mate's: seen as it lands.
    const onScreen = get(threadOnScreenAtom);
    // Its last reading: what its run's clock holds on to (`runClockOf`).
    const before = Option.getOrUndefined(get.self<ZeropsAgentActivity | undefined>());
    const activity = matesActivityOf(
      {
        projectIds: [projectId],
        attention: { [projectId]: attention },
        overviews: overview === null ? null : new Map([[projectId, overview]]),
        threads,
        sockets: socket === null ? new Map() : new Map([[projectId, socket.id]]),
        standing: socket?.standing ? new Set([socket.id]) : new Set<EnvironmentId>(),
        lastVisitedAtById: visits,
        onScreen: onScreen !== null && keys.has(onScreen) ? onScreen : null,
        limits: new Map([...keys].map((key) => [key, get(mateLimitAtom(key))])),
      },
      before === undefined ? undefined : new Map([[projectId, before]]),
    ).get(projectId);
    const held = throughRelink({ previous: before, next: activity, lostAt, nowMs: Date.now() });
    lostAt = held.lostAt;
    if (held.wakeAt !== undefined) {
      const timer = setTimeout(() => get.refreshSelf(), held.wakeAt - Date.now());
      get.addFinalizer(() => clearTimeout(timer));
    }
    return held.activity;
  }).pipe(Atom.withEquality(sameActivity));
});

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

/** A Mate's face as the reader's menu draws it from its activity: a remembered reading is at rest. */
export const menuFaceOf = (activity: ZeropsAgentActivity | undefined): MateMarkState =>
  activity === undefined || activity.remembered === true ? "idle" : activity.face;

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

export const matesActivityAtom = Atom.make(
  (get) =>
    new Map(
      get(shownAttentionProjectsAtom).flatMap((id) => {
        const activity = get(mateActivityAtom(id));
        return activity === undefined ? [] : [[id, activity] as const];
      }),
    ),
).pipe(
  Atom.withEquality(
    (a: ReadonlyMap<string, ZeropsAgentActivity>, b) =>
      a.size === b.size && [...a].every(([id, value]) => b.get(id) === value),
  ),
);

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
          threadAgentActivity({ ...main, environmentId: relayed }, undefined, undefined, limit),
          main.title,
        );
      }
      for (const row of overview?.conversations ?? []) {
        const id = ThreadId.make(row.conversationId);
        read(
          relayed,
          rowAgentActivity(row, relayed, undefined),
          (id === main?.id ? main.title : titles.get(id)) ?? row.subject ?? undefined,
        );
      }
    }
    const socket = get(environmentOfProjectAtom(projectId));
    if (
      socket?.standing === true &&
      get(environmentShell.stateValueAtom(socket.id)).status === "live"
    )
      for (const [id, activity] of get(environmentActivitiesAtom(socket.id))) {
        const shell = get(
          environmentThreadShells.threadShellAtom({ environmentId: socket.id, threadId: id }),
        );
        read(socket.id, activity, shell?.title);
      }
    return [...readings.values()];
  }).pipe(Atom.withEquality((a, b) => shareEqual(a, b) === a)),
);

/** Whether the conversation named by a draft's copy is working, by the same live read. */
export const mateChatsWorkingAtom = Atom.family((projectId: string) =>
  Atom.make((get): ReadonlySet<string> => {
    return new Set(get(mateRunningChatsAtom(projectId)).map(({ ref }) => ref.threadId));
  }).pipe(
    Atom.withEquality(
      (a: ReadonlySet<string>, b) => a.size === b.size && [...a].every((id) => b.has(id)),
    ),
  ),
);
