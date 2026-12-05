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
import type { CrewSnapshot, CrewStatus, EnvironmentId } from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { CrewDigest, OverviewLogins } from "@t3tools/shared/mateLink";
import {
  mateMarkStateForThreadStatus,
  resolveThreadStatus,
  type ThreadStatusInput,
} from "@t3tools/shared/threadStatus";
import { hqMateOverviewAtom } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";
import { shareEqual } from "@t3tools/shared/structuralSharing";

import { useThreadShells } from "../../state/entities";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { zeropsFeeds } from "../../state/zerops";
import { useAccountEnvironments } from "../accountEnvironments";

export interface CrewRead {
  readonly status: CrewStatus | null;
  readonly snapshot: CrewSnapshot | null;
  /** `null` exactly when `snapshot` is. */
  readonly view: CrewView<EnvironmentThreadShell> | null;
  /** The snapshot is current: a press acts on what is shown. */
  readonly current: boolean;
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

/**
 * The crew feed's status and snapshot, the same object while they say the same. The feed is read
 * again on every return to its Mate and answers the crew it held with a new freshness, twice:
 * whoever reads the crew and not how fresh it is was drawn again both times.
 */
const crewValueAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get): Pick<CrewRead, "status" | "snapshot"> => {
    const { status, snapshot } = crewFeedRead(get(zeropsFeeds.crew({ environmentId, input: {} })));
    return { status, snapshot };
  }).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:crew-value")),
);

/** Whether the crew feed's answer is current (`crewFeedRead`): what it says of freshness. */
const crewCurrentAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make(
    (get) => crewFeedRead(get(zeropsFeeds.crew({ environmentId, input: {} }))).current,
  ).pipe(Atom.withLabel("zerops:crew-current")),
);

/** The crew without its freshness, for a reader that shows the crew and never how fresh it is. */
export function useCrewValue(environmentId: EnvironmentId | null): Omit<CrewRead, "current"> {
  const { status, snapshot } = useAtomValue(
    environmentId === null ? NO_CREW_VALUE_ATOM : crewValueAtom(environmentId),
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

export function useCrew(environmentId: EnvironmentId | null): CrewRead {
  const value = useCrewValue(environmentId);
  const current = useAtomValue(
    environmentId === null ? NOT_CURRENT_ATOM : crewCurrentAtom(environmentId),
  );
  return { ...value, current };
}

/** Whether the environment has a crew surface: a crew applied, or none yet to set up. */
export function hasCrewSurface(status: CrewStatus | null): status is "none" | "applied" {
  return status === "none" || status === "applied";
}

/** A Mate's crew as HQ holds it in the Mate's overview (`@t3tools/shared/mateLink`). */
export interface MateCrewRead {
  /**
   * Its crew's status — crew mode off, on with no crew yet, or a crew applied — for its menu's door
   * to it (`mateCrewItem`); `null` where HQ holds no overview of the Mate.
   */
  readonly status: CrewStatus | null;
  /** Its applied crew; `null` where none is applied, or HQ holds no overview of it. */
  readonly crew: (CrewDigest & { readonly status: "applied" }) | null;
  /** Whose each of its logins is, for what a crewmate's login lets the viewer do. */
  readonly logins: OverviewLogins;
  /**
   * HQ's last answer, of a Mate whose overview is live: what its crew does is true now. Otherwise
   * the crew is as last known, at rest — the Mate asleep. HQ away changes neither (`hqLink`).
   */
  readonly current: boolean;
  /** The Mate's environment, as its overview names it: where a crewmate's chat opens. */
  readonly environmentId: EnvironmentId | undefined;
}

const NO_LOGINS: OverviewLogins = {};

/** A Mate's crew in HQ's last view of it. */
export function mateCrewOf(mate: MateLiveView | undefined): MateCrewRead {
  const crew = mate?.crew;
  return {
    status: crew?.status ?? null,
    crew: crew?.status === "applied" ? crew : null,
    logins: mate?.logins ?? NO_LOGINS,
    current: mate?.presence.overview === "live",
    environmentId: mate?.identity?.environmentId,
  };
}

/**
 * The crew of the Mate in `projectId`, as the organization in view's HQ last told this tab of it;
 * none for no project.
 */
const NO_MATE_CREW = Atom.make(mateCrewOf(undefined));
export const mateCrewAtom = Atom.family((projectId: string) =>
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
