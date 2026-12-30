import { environmentActivitiesAtom } from "../mateActivityAtoms";
/**
 * The crew of one environment, as every crew surface of an open Mate reads it: the feed's
 * status and snapshot (`crewFeedRead`) and the view joined to this
 * environment's thread shells (`deriveCrewView`), each crewmate's thread read
 * by the one status resolver and its phrase producer (R5, `readCrewThread`).
 * The left menu reads a Mate's crew from HQ instead (`useMateCrew`), open or not.
 *
 * `status` drives whether a crew surface exists at all (seam 21): only `none`
 * and `applied` have one; `off` — crew mode off, or a Mate without the feed —
 * and `null` — not read yet, or the read failed — show nothing.
 */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  crewFeedRead,
  deriveCrewView,
  type CrewThreadRead,
  type CrewView,
} from "@t3tools/client-runtime/zerops/projections/crew";
import { statusLabel } from "@t3tools/client-runtime/zerops/statusPresentation";
import {
  FIRST_CREW_ID,
  type CrewRunEndReceipt,
  type CrewSnapshot,
  type CrewStatus,
  type CrewTask,
  type Crewmate,
  EnvironmentId,
} from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import {
  mateMarkStateForThreadStatus,
  resolveThreadStatus,
  type ThreadStatusInput,
} from "@t3tools/shared/threadStatus";
import { hqMateOverviewAtom } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";
import { shareEqual } from "@t3tools/shared/structuralSharing";

import { useThreadShells } from "../../state/entities";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import {
  crewGone,
  crewAskCrewOf,
  crewRunCrewOf,
  crewRunsIn,
  crewTaskCardHeld,
  crewTaskCardHold,
  type CrewAskCrew,
  type CrewRunCrew,
  type CrewRunHere,
  type CrewTaskCardHold,
} from "@t3tools/client-runtime/zerops/crew/crews";
import { crewRunActive } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewAcceptWaits } from "@t3tools/client-runtime/zerops/crew/builderWork";
import { crewDefaultName } from "@t3tools/client-runtime/zerops/crew/phrases";
import { crewRelayedWho } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { hqProjectAtom, zeropsFeeds } from "../../state/zerops";
import { useAccountEnvironments, useMateHeld } from "../accountEnvironments";

export interface CrewRead {
  readonly status: CrewStatus | null;
  readonly snapshot: CrewSnapshot | null;
  /** `null` exactly when `snapshot` is. */
  readonly view: CrewView<EnvironmentThreadShell> | null;
  /** The snapshot is current: a press acts on what is shown. */
  readonly current: boolean;
  /** Who works as HQ says now, while the snapshot is not current (`crewRelayedWho`). */
  readonly relayed?: ReadonlyArray<string> | null;
}

/** A crew thread's live state: the one resolver, its phrase producer and its face. */
export function readCrewThread(
  shell: ThreadStatusInput,
  limit: "limited" | "expired" | "none" = "none",
): CrewThreadRead {
  const status = resolveThreadStatus(shell, limit);
  return {
    status,
    word: statusLabel(status.kind),
    working: mateMarkStateForThreadStatus(status.kind) === "working",
  };
}

const NO_CREW_VALUE_ATOM = Atom.make<Pick<CrewRead, "status" | "snapshot">>({
  status: null,
  snapshot: null,
}).pipe(Atom.withLabel("zerops:crew-value-empty"));
const NOT_CURRENT_ATOM = Atom.make(false).pipe(Atom.withLabel("zerops:crew-current-empty"));
const NOT_RELAYED_ATOM = Atom.make((): ReadonlyArray<string> | null => null);

/**
 * The crew feed's status and snapshot, the same object while they say the same. The feed is read
 * again on every return to its Mate and answers the crew it held with a new freshness, twice:
 * whoever reads the crew and not how fresh it is was drawn again both times.
 */
/**
 * A crew's feed input: the crew it names; `""` is the Mate's crew at work, else its first that stands, which a
 * reader of one crew (the chat, the pill) follows.
 */
const crewFeedOf = (environmentId: EnvironmentId, crewId: string) =>
  zeropsFeeds.crew({ environmentId, input: crewId === "" ? {} : { crewId } });

const crewValueAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((crewId: string) =>
    Atom.make((get): Pick<CrewRead, "status" | "snapshot"> => {
      const { status, snapshot } = crewFeedRead(get(crewFeedOf(environmentId, crewId)));
      return { status, snapshot };
    }).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:crew-value")),
  ),
);

/** Whether the crew feed's answer is current (`crewFeedRead`): what it says of freshness. */
const crewCurrentAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((crewId: string) =>
    Atom.make((get) => crewFeedRead(get(crewFeedOf(environmentId, crewId))).current).pipe(
      Atom.withLabel("zerops:crew-current"),
    ),
  ),
);

/**
 * Who of the crew HQ says works now (`crewRelayedWho`), read only while the crew's own feed is not
 * current: HQ is reached on its own link, so its word holds while the Mate's is lost.
 */
const crewRelayedAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((crewId: string) =>
    Atom.make((get): ReadonlyArray<string> | null => {
      if (get(crewCurrentAtom(environmentId)(crewId))) return null;
      const { snapshot } = get(crewValueAtom(environmentId)(crewId));
      const projectId = get(hqProjectAtom(environmentId));
      return snapshot === null || projectId === null
        ? null
        : crewRelayedWho(get(mateCrewAtom(projectId)), snapshot.crewId);
    }).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:crew-relayed")),
  ),
);

/** Who is in the Mate's crew at work, for a line that names one of them; `null` while unread. */
export function useCrewmates(environmentId: EnvironmentId | null): ReadonlyArray<Crewmate> | null {
  const { snapshot } = useAtomValue(
    environmentId === null ? NO_CREW_VALUE_ATOM : crewValueAtom(environmentId)(""),
  );
  return snapshot === null ? null : snapshot.crewmates;
}

/**
 * The crew without its freshness, for a reader that shows the crew and never how fresh it is:
 * `crewId`'s, else the Mate's crew at work, else its first that stands.
 */
export function useCrewValue(
  environmentId: EnvironmentId | null,
  crewId = "",
): Omit<CrewRead, "current" | "relayed"> {
  const { status, snapshot } = useAtomValue(
    environmentId === null ? NO_CREW_VALUE_ATOM : crewValueAtom(environmentId)(crewId),
  );
  const shells = useThreadShells();
  const activities = useAtomValue(environmentActivitiesAtom(environmentId));
  const view = useMemo(
    () =>
      snapshot === null
        ? null
        : deriveCrewView(
            snapshot,
            shells.filter((shell) => shell.environmentId === environmentId),
            (shell) => readCrewThread(shell, activities.get(shell.id)?.limit?.kind),
          ),
    [environmentId, shells, snapshot, activities],
  );
  return { status, snapshot, view };
}

/**
 * The crews whose feeds a conversation's crew cards are read from, beside the Mate's first (`""`):
 * every crew its frame names. Before that frame, each crew HQ's digest gives a pulse, on a Mate of
 * several crews, is asked at once by its id rather than after the first answers (a second crew's
 * card came 1.8 s after the first's). A Mate of one crew has its one feed.
 */
const crewFeedsAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((projectId: string) =>
    Atom.make((get): ReadonlyArray<string> => {
      const shown = get(crewValueAtom(environmentId)(""));
      if (shown.snapshot !== null) return shown.snapshot.crews;
      const digest = projectId === "" ? null : get(mateCrewAtom(projectId)).crew;
      const pulses = digest?.crews ?? [];
      return pulses.length > 1 || (digest?.others?.length ?? 0) > 0
        ? pulses.map(({ crew }) => crew)
        : [];
    }).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:crew-feeds")),
  ),
);

/**
 * The runs of the Mate's crews that a conversation draws as cards of their own (`crewRunsIn`), the
 * same list while they say the same: every crew's feed, as the Crew tab reads them.
 */
const crewRunsInAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((projectId: string) =>
    Atom.family((conversationId: string) =>
      Atom.make((get): ReadonlyArray<CrewRunHere> => {
        const shown = get(crewValueAtom(environmentId)(""));
        const ids = get(crewFeedsAtom(environmentId)(projectId));
        const crews =
          ids.length === 0
            ? [{ crewId: "", snapshot: shown.snapshot }]
            : ids.map((crewId) => ({
                crewId,
                snapshot: get(crewValueAtom(environmentId)(crewId)).snapshot,
              }));
        return crewRunsIn(crews, conversationId);
      }).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:crew-runs-in")),
    ),
  ),
);
const NO_CREW_RUNS = Atom.make((): ReadonlyArray<CrewRunHere> => []);

/**
 * The crews' runs a conversation draws as cards of their own; none for no conversation.
 * `projectId`: the Mate's, whose HQ digest names its crews before its feeds answer.
 */
export function useCrewRunsIn(
  environmentId: EnvironmentId | null,
  projectId: string | undefined,
  conversationId: string | null,
): ReadonlyArray<CrewRunHere> {
  return useAtomValue(
    environmentId === null || conversationId === null
      ? NO_CREW_RUNS
      : crewRunsInAtom(environmentId)(projectId ?? "")(conversationId),
  );
}

/** A crew whose card may still come to the Mate's conversations: its feed's key and its name. */
export interface CrewCardComing {
  /** The crew as its feed and its card name it (`""`: the Mate's one feed). */
  readonly crewId: string;
  readonly name: string;
}

/**
 * The crews whose cards may still come to the Mate's conversations: HQ's digest gives the crew a
 * pulse, and the feed that carries it has not answered yet. A conversation opened then holds the
 * card's room (`CrewCardRoom`), or waits for it (`useTimelineRowReading`), so the card never
 * pushes the words it came with.
 */
const crewCardsComingAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((projectId: string) =>
    Atom.make((get): ReadonlyArray<CrewCardComing> => {
      const digest = get(mateCrewAtom(projectId)).crew;
      // A crew with a pulse (its run on, starting or up next), or one whose Draft HQ names.
      const on = new Map<string, string>([
        ...(digest?.runs ?? []).map(({ crew, name }) => [crew, name] as const),
        ...(digest?.crews ?? []).map(({ crew, name }) => [crew, name] as const),
      ]);
      if (on.size === 0) return [];
      const ids = get(crewFeedsAtom(environmentId)(projectId));
      const shown = get(crewValueAtom(environmentId)(""));
      if (ids.length === 0) {
        // One feed carries the Mate's crew: the one at work, first of the digest's.
        const [name] = on.values();
        return shown.status === null && name !== undefined ? [{ crewId: "", name }] : [];
      }
      return [...on]
        .filter(
          ([crew]) => ids.includes(crew) && get(crewValueAtom(environmentId)(crew)).status === null,
        )
        .map(([crewId, name]) => ({ crewId, name }));
    }).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:crew-cards-coming")),
  ),
);
const NO_CARDS_COMING = Atom.make((): ReadonlyArray<CrewCardComing> => []);

export function useCrewCardsComing(
  environmentId: EnvironmentId | null,
  projectId: string | undefined,
): ReadonlyArray<CrewCardComing> {
  return useAtomValue(
    environmentId === null || projectId === undefined
      ? NO_CARDS_COMING
      : crewCardsComingAtom(environmentId)(projectId),
  );
}

/**
 * The feed a crew named by its id is read at: a Mate of one crew lists no crews, and its one feed
 * names none (`""`), so a reader naming that crew joins the feed every surface reads rather than
 * open a second. `null` (no crew named) reads `""` too.
 */
const crewFeedKeyAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((crewId: string) =>
    Atom.make((get) =>
      (get(crewValueAtom(environmentId)("")).snapshot?.crews.length ?? 0) === 0 ? "" : crewId,
    ).pipe(Atom.withLabel("zerops:crew-feed-key")),
  ),
);

export function useCrewFeedKey(environmentId: EnvironmentId, crewId: string | null): string {
  return useAtomValue(crewFeedKeyAtom(environmentId)(crewId ?? ""));
}

/**
 * Whether a crew named by its id is gone from the Mate (`crewGone`), from the frame of the feed
 * every surface reads first (`""`) and the Mate's list of its crews on it, not the named crew's
 * own, read only once that list names it.
 */
const crewGoneAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((crewId: string) =>
    Atom.make((get) => crewGone(get(crewValueAtom(environmentId)("")).snapshot, crewId)).pipe(
      Atom.withLabel("zerops:crew-gone"),
    ),
  ),
);
const NOT_NAMED_ATOM = Atom.make((): boolean | null => false);

/** Whether the crew a report names is gone from the Mate; `false` for none named (`crewGoneAtom`). */
export function useCrewGone(environmentId: EnvironmentId, crewId: string | null): boolean | null {
  return useAtomValue(crewId === null ? NOT_NAMED_ATOM : crewGoneAtom(environmentId)(crewId));
}

export function useCrew(environmentId: EnvironmentId | null, crewId = ""): CrewRead {
  const value = useCrewValue(environmentId, crewId);
  const current = useAtomValue(
    environmentId === null ? NOT_CURRENT_ATOM : crewCurrentAtom(environmentId)(crewId),
  );
  const relayed = useAtomValue(
    environmentId === null ? NOT_RELAYED_ATOM : crewRelayedAtom(environmentId)(crewId),
  );
  return { ...value, current, relayed };
}

/**
 * Why a built piece's Accept waits (`crewAcceptWaits`), for a card that holds the crew by
 * `useCrewValue`: a crew whose frame is not current holds the press too.
 */
export function useCrewAcceptWaits(
  environmentId: EnvironmentId | null,
  crewId: string,
  { snapshot, view }: Pick<CrewRead, "snapshot" | "view">,
  task: CrewTask | undefined,
  mateName: string,
): ReturnType<typeof crewAcceptWaits> {
  const current = useAtomValue(
    environmentId === null ? NOT_CURRENT_ATOM : crewCurrentAtom(environmentId)(crewId),
  );
  if (task === undefined || snapshot === null || view === null) return null;
  const working = new Set(
    view.crewmates.flatMap((row) => (row.working ? [row.crewmate.handle] : [])),
  );
  return crewAcceptWaits(task, snapshot, working, mateName, current);
}

/** One of the Mate's crews as the Crew tab stacks them. */
export interface CrewOfMate {
  readonly crewId: string;
  readonly crew: CrewRead;
}

const NO_CREWS_OF_MATE = Atom.make(
  (): ReadonlyArray<
    Omit<CrewOfMate, "crew"> & {
      readonly crew: Omit<CrewRead, "view">;
    }
  > => [],
);

const crewsOfMateAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) => {
    const shown = get(crewValueAtom(environmentId)(""));
    const ids = shown.snapshot?.crews ?? [];
    const listed = ids.length === 0 ? [shown.snapshot?.crewId ?? FIRST_CREW_ID] : ids;
    return listed.map((crewId) => ({
      crewId,
      crew: {
        ...get(crewValueAtom(environmentId)(ids.length === 0 ? "" : crewId)),
        current: get(crewCurrentAtom(environmentId)(ids.length === 0 ? "" : crewId)),
        relayed: get(crewRelayedAtom(environmentId)(ids.length === 0 ? "" : crewId)),
      },
    }));
  }).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:crews-of-mate")),
);

/**
 * The Mate's crews in their order, each read from its own feed and joined to the environment's
 * thread shells; a Mate with none yet has its first, to set up. The feed is the Mate's own, so
 * reading it holds the Mate connected: a surface off its conversation (the pill) would otherwise
 * wait on crews nobody reads.
 */
export function useCrewsOfMate(environmentId: EnvironmentId | null): ReadonlyArray<CrewOfMate> {
  useMateHeld(environmentId);
  const reads = useAtomValue(
    environmentId === null ? NO_CREWS_OF_MATE : crewsOfMateAtom(environmentId),
  );
  const shells = useThreadShells();
  const activities = useAtomValue(environmentActivitiesAtom(environmentId));
  return useMemo(() => {
    const own = shells.filter((shell) => shell.environmentId === environmentId);
    return reads.map(({ crewId, crew }) => ({
      crewId,
      crew: {
        ...crew,
        view:
          crew.snapshot === null
            ? null
            : deriveCrewView(crew.snapshot, own, (shell) =>
                readCrewThread(shell, activities.get(shell.id)?.limit?.kind),
              ),
      },
    }));
  }, [activities, environmentId, reads, shells]);
}

/**
 * The Mate's crews as their own feeds say them, with no thread joined: a reader of their frames
 * alone (a task's card) draws again only when one changes.
 */
export function useCrewFramesOfMate(environmentId: EnvironmentId | null) {
  return useAtomValue(environmentId === null ? NO_CREWS_OF_MATE : crewsOfMateAtom(environmentId));
}

/**
 * What holds a task's card among the Mate's crews (`crewTaskCardHold`), each from its own feed, by
 * the card's key and the end report in its conversation that names it, and the feed the crew that
 * holds it is read at (`useCrewFeedKey`); `""` while nothing does. A report's crew that is gone
 * (`crewGone`) is `removed`, once the Mate's list of its crews says so.
 */
export function useCrewTaskHold(
  environmentId: EnvironmentId,
  key: string,
  report: Pick<CrewRunEndReceipt, "run" | "crew"> | null,
  proposedAgain: boolean,
): { readonly hold: CrewTaskCardHold; readonly feed: string; readonly removed: boolean } {
  const reads = useAtomValue(crewsOfMateAtom(environmentId));
  const read = useMemo(
    () =>
      crewTaskCardHold(
        reads.map(({ crewId, crew }) => ({
          crewId,
          snapshot: crew.snapshot,
          ...(crew.status === null ? { unread: true as const } : {}),
        })),
        key,
        report,
        proposedAgain,
      ),
    [key, reads, report, proposedAgain],
  );
  // What held the card at its last answer stands while a crew only just made is still to be read.
  const [stood, setStood] = useState({ key, hold: read });
  if (read.kind !== "unread" && (stood.key !== key || stood.hold !== read))
    setStood({ key, hold: read });
  const hold = crewTaskCardHeld(stood.key === key ? stood.hold : null, read);
  const holder = "crewId" in hold ? hold.crewId : null;
  const feed = useCrewFeedKey(environmentId, holder);
  const gone = useCrewGone(environmentId, hold.kind === "ended" ? hold.crewId : null);
  return { hold, feed, removed: hold.kind === "ended" && (hold.crewId === null || gone === true) };
}

/**
 * The crew a crew-run card nobody holds yet offers (`crewRunCrewOf`) among the Mate's crews, each
 * from its own feed, and the feed the card reads it at (`useCrewFeedKey`): `""`, the crew the Mate
 * shows, while it is for none or the person picks.
 */
export function useCrewOfRunAsk(
  environmentId: EnvironmentId,
  ask: { readonly crew: string | undefined },
  picked: string | null,
): { readonly crew: CrewRunCrew; readonly feed: string } {
  const reads = useAtomValue(crewsOfMateAtom(environmentId));
  const crew = useMemo(
    () =>
      crewRunCrewOf(
        reads.map(({ crewId, crew: read }) => ({ crewId, snapshot: read.snapshot })),
        ask,
        picked,
      ),
    [ask, picked, reads],
  );
  const feed = useCrewFeedKey(environmentId, crew.kind === "crew" ? crew.crewId : null);
  return { crew, feed };
}

/**
 * The crew a crew ask's card nobody holds yet is for (`crewAskCrewOf`) among the Mate's crews, each
 * from its own feed, and the feed the card reads: that crew's; for a crew still to be made, the
 * newest home never made. `fresh`: every crew of the Mate stands and none is the card's, so the
 * feed is another crew's, read for the Mate's dev services alone.
 */
export function useCrewOfAsk(
  environmentId: EnvironmentId,
  ask: Parameters<typeof crewAskCrewOf>[1],
): { readonly crew: CrewAskCrew; readonly feed: string; readonly fresh: boolean } {
  const reads = useAtomValue(crewsOfMateAtom(environmentId));
  const crew = crewAskCrewOf(
    reads.map(({ crewId, crew: read }) => ({
      crewId,
      standing:
        read.status === "applied" && read.snapshot?.crew != null
          ? {
              name: read.snapshot.crew.name,
              ask: read.snapshot.crew.ask,
              seats: read.snapshot.crewmates.map((crewmate) => ({
                kind: crewmate.kind,
                login: crewmate.login.id,
              })),
            }
          : null,
      ...(read.status === null ? { unread: true as const } : {}),
    })),
    ask,
  );
  const fresh = crew.kind === "new" && crew.home === null;
  return {
    crew,
    feed: crew.kind === "new" ? (crew.home ?? reads[0]?.crewId ?? "") : crew.crewId,
    fresh,
  };
}

/**
 * The name of another of the Mate's crews that works now, whose turn a task given to `crewId`
 * (`null`: a crew still to be made) would wait out; `null` while the others are at rest.
 */
export function useCrewAheadOf(environmentId: EnvironmentId, crewId: string | null): string | null {
  const ahead = useAtomValue(crewsOfMateAtom(environmentId)).find(
    ({ crewId: id, crew: { snapshot } }) =>
      id !== crewId &&
      snapshot !== null &&
      (crewRunActive(snapshot.run) || snapshot.starting !== undefined),
  )?.crew.snapshot;
  return ahead == null ? null : (ahead.crew?.name ?? crewDefaultName(1));
}

/** Whether the environment has a crew surface: a crew applied, or none yet to set up. */
export function hasCrewSurface(status: CrewStatus | null): status is "none" | "applied" {
  return status === "none" || status === "applied";
}

/** A Mate's crew as HQ holds it in the Mate's overview (`@t3tools/shared/mateLink`). */
export interface MateCrewRead {
  /**
   * Its crew's status — crew mode off, on with no crew yet, or a crew applied — for its menu's door
   * to it; `null` where HQ holds no overview of the Mate.
   */
  readonly status: CrewStatus | null;
  /** Its applied crew; `null` where none is applied, or HQ holds no overview of it. */
  readonly crew: (CrewDigest & { readonly status: "applied" }) | null;
  /**
   * HQ's last answer, of a Mate whose overview is live: what its crew does is true now. Otherwise
   * the crew is as last known, at rest — the Mate asleep. HQ away changes neither (`hqLink`).
   */
  readonly current: boolean;
  /** The Mate's environment, as its overview names it: where a crewmate's chat opens. */
  readonly environmentId: EnvironmentId | undefined;
}

/** A Mate's crew in HQ's last view of it. */
function mateCrewOf(mate: MateLiveView | undefined): MateCrewRead {
  const crew = mate?.crew;
  return {
    status: crew?.status ?? null,
    crew: crew?.status === "applied" ? crew : null,
    current: mate?.presence.overview === "live",
    environmentId: mate?.identity?.environmentId,
  };
}

/**
 * The crew of the Mate in `projectId`, as the organization in view's HQ last told this tab of it;
 * none for no project.
 */
const NO_MATE_CREW = Atom.make(mateCrewOf(undefined));
const mateCrewAtom = Atom.family((projectId: string) =>
  Atom.make((get) => mateCrewOf(get(hqMateOverviewAtom(projectId)) ?? undefined)).pipe(
    Atom.withEquality((a, b) => shareEqual(a, b) === a),
  ),
);
export function useMateCrew(projectId: string | null): MateCrewRead {
  return useAtomValue(projectId === null ? NO_MATE_CREW : mateCrewAtom(projectId));
}

const NO_CREWS = Atom.make((): ReadonlyArray<MateCrewRead> => []);

/**
 * Many Mates' crews at once, by project (the menu's rows, what needs the viewer): one subscription
 * per Mate, through one derived atom made anew only when which Mates are asked for changes.
 */
export function useMateCrews(projectIds: ReadonlyArray<string>): ReadonlyMap<string, MateCrewRead> {
  const held = [...new Set(projectIds)].join("\n");
  const readsAtom = useMemo(() => {
    const ids = held === "" ? [] : held.split("\n");
    return ids.length === 0 ? NO_CREWS : Atom.make((get) => ids.map((id) => get(mateCrewAtom(id))));
  }, [held]);
  const reads = useAtomValue(readsAtom);
  return useMemo(() => {
    const ids = held === "" ? [] : held.split("\n");
    return new Map(
      ids.flatMap((id, index) => (reads[index] === undefined ? [] : [[id, reads[index]]])),
    );
  }, [held, reads]);
}

/** Versions needs the running copy from each applied crew, including outside a conversation. */
export function useMateCrewSnapshots(projectIds: ReadonlyArray<string>) {
  const crews = useMateCrews(projectIds);
  const scope = JSON.stringify(
    [...crews].flatMap(([projectId, { crew, environmentId }]) =>
      crew === null || environmentId === undefined ? [] : [[projectId, environmentId]],
    ),
  );
  const environments = useAccountEnvironments();
  const { sources, snapshots } = useMemo(() => {
    const sources = JSON.parse(scope) as ReadonlyArray<readonly [string, EnvironmentId]>;
    const snapshots = Atom.make(
      (get) =>
        new Map(
          sources.map(([projectId, environmentId]) => [
            projectId,
            crewFeedRead(get(zeropsFeeds.crew({ environmentId, input: {} }))),
          ]),
        ),
    );
    return { sources, snapshots };
  }, [scope]);
  useEffect(() => {
    if (environments === null) return;
    const releases = sources.map(([, environmentId]) => environments.hold(environmentId));
    return () => {
      for (const release of releases) release();
    };
  }, [environments, sources]);
  return useAtomValue(snapshots);
}

/** A Mate's crews read from its own feeds, where a surface outside the Mate lists them. */
export interface MateCrewsHeld {
  readonly environmentId: EnvironmentId;
  readonly crews: ReadonlyArray<{
    readonly crewId: string;
    readonly crew: Pick<CrewRead, "status" | "snapshot" | "current">;
  }>;
}

const NO_CREWS_HELD = Atom.make((): ReadonlyMap<string, MateCrewsHeld> => new Map());

/**
 * The crews of each Mate in `projectIds` whose HQ overview says it has one, each from its own feed
 * (`useCrewsOfMate`), by project. Only those Mates' environments are held, while this is shown.
 */
export function useMateCrewsHeld(projectIds: ReadonlyArray<string>) {
  const overviews = useMateCrews(projectIds);
  const scope = JSON.stringify(
    [...overviews].flatMap(([projectId, { crew, environmentId }]) =>
      crew === null || environmentId === undefined ? [] : [[projectId, environmentId]],
    ),
  );
  const environments = useAccountEnvironments();
  const { sources, crews } = useMemo(() => {
    const sources = JSON.parse(scope) as ReadonlyArray<readonly [string, EnvironmentId]>;
    const crews =
      sources.length === 0
        ? NO_CREWS_HELD
        : Atom.make(
            (get): ReadonlyMap<string, MateCrewsHeld> =>
              new Map(
                sources.map(([projectId, environmentId]) => [
                  projectId,
                  { environmentId, crews: get(crewsOfMateAtom(environmentId)) },
                ]),
              ),
          );
    return { sources, crews };
  }, [scope]);
  useEffect(() => {
    if (environments === null) return;
    const releases = sources.map(([, environmentId]) => environments.hold(environmentId));
    return () => {
      for (const release of releases) release();
    };
  }, [environments, sources]);
  return { overviews, held: useAtomValue(crews) };
}
