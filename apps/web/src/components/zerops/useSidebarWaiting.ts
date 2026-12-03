/**
 * What needs the viewer — the one list every surface counts and says (`useViewerWaits`): the
 * menu's badge, its rail and its Needs you list, the overview's tab, a project's card and page —
 * and the way to the next one, ⌥↓ (`useWaitingNext`).
 *
 * The decision is `needsYou` (`waiting.logic.ts`), over what the data layer answers for each Mate:
 * its row's activity (the one resolver's word, R5), HQ's word of whom it waits on, its changes for
 * the viewer's review, its agent's sign-in, its crew's digest, its task and its attention; the
 * Board tasks HQ says wait on the viewer (`boardWaits`), whichever Mate holds them; and
 * every project whose release is offered (`releaseOffered`) and theirs to make
 * (`useReleaseOnViewer`: being allowed to release a colleague's project is not being asked to).
 * It is always the viewer's: Mine / Everyone chooses which Mates the menu lists, never what waits
 * on them. The order is the menu's own (`sidebarReveal.ts`'s `mateOrder`), so "the next one" is
 * the next one down the list the viewer is looking at.
 */
import {
  assignCandidateMateTints,
  changePressWords,
  hasMate,
  mateShapeOf,
  projectNameInApp,
  readZeropsMembership,
} from "@t3tools/client-runtime/zerops";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useCallback, useEffect, useMemo } from "react";

import { reviewQueueOrder } from "~/zerops/reviewQueue.logic";
import { useBoardWaits, useOrgTaskSource } from "~/zerops/useTaskSourceSettings";
import { useMenuProjects } from "~/components/zerops/SidebarOverview";
import {
  needsYou,
  releaseOffered,
  waitingProjectId,
  type NeedsYouCounts,
  type NeedsYouMate,
  type WaitingChange,
  type WaitingItem,
  type WaitingRelease,
} from "~/zerops/waiting.logic";

import {
  matesAttention,
  shownHqAppChangesAtom,
  type MateAttentionRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import type { ZeropsAgentActivity } from "~/zerops/agentActivity";
import { crewTaskReviewable } from "~/zerops/crew/crewDigest";
import { useMateCrews } from "~/zerops/crew/useCrew";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { useProjectFlows } from "~/zerops/projectFlows";
import { useAtomValue } from "@effect/atom-react";
import { applicationOperationsAtom } from "~/zerops/useEnvironmentOperation";
import { nextWaitingMate, useSidebarReveal } from "~/zerops/sidebarReveal";
import { useMenuRows } from "~/zerops/useMenuRows";
import { useMateRowActivity } from "~/zerops/useMenuMateReadings";
import { useMatesActivity } from "~/zerops/useZeropsAgentActivity";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { changeWaitsOnViewer } from "@t3tools/client-runtime/zerops";
import { standingRow } from "@t3tools/client-runtime/zerops/standingTable";
import { useReleaseOnViewer } from "~/zerops/useReleaseOnViewer";
import { useSignInWaits } from "~/zerops/useSignInWaits";
import { useWaitsOnViewer } from "~/zerops/useZeropsMateOwners";

const NO_ATTENTION_READ: Readonly<Record<string, MateAttentionRead>> = {};
const NO_ATTENTION = Atom.make(NO_ATTENTION_READ);

/** The start of the viewer's day, in epoch milliseconds: what "done today" counts from. */
function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

/**
 * What needs the viewer among the candidates given, with every release offered: the one decision
 * (`needsYou`) over what the data layer answers for each Mate. The app reads it through
 * `useViewerWaits`; a design harness hands its own fixtures in.
 */
export function useWaitsOf<T extends ZeropsCandidate>(input: {
  readonly candidates: ReadonlyArray<T>;
  readonly activityOf: (candidate: T) => ZeropsAgentActivity | undefined;
  /** Every project whose next release is offered (`releaseOffered`). */
  readonly releases: ReadonlyArray<WaitingRelease>;
}): { readonly items: ReadonlyArray<WaitingItem>; readonly counts: NeedsYouCounts } {
  const { activityOf, candidates, releases } = input;
  const order = useSidebarReveal((state) => state.mateOrder);
  const tints = useMemo(() => assignCandidateMateTints(candidates), [candidates]);
  // Its changes waiting for your review, read off the project flow the row reads.
  const changes = useAtomValue(shownHqAppChangesAtom);
  const waitsOnViewer = useWaitsOnViewer();
  const signInOf = useSignInWaits(candidates);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const crews = useMateCrews(
    useMemo(
      () => candidates.flatMap((candidate) => (hasMate(candidate) ? [candidate.project.id] : [])),
      [candidates],
    ),
  );
  const orgId = useAccountOrgId();
  const attention = useProjection(matesAttention, orgId, NO_ATTENTION);
  // The Board tasks HQ says wait on the viewer, whether or not their Mate is listed here.
  const boards = useBoardWaits();
  const changesWaiting = useCallback(
    (candidate: T) => {
      const groupId = readZeropsMembership(candidate.project).groupId;
      return groupId === undefined
        ? undefined
        : changes[groupId]?.filter(
            (change) =>
              change.mateProjectId === candidate.project.id && changeWaitsOnViewer(change),
          );
    },
    [changes],
  );
  const mates = useMemo(
    () =>
      candidates.flatMap((candidate): ReadonlyArray<NeedsYouMate> => {
        if (!hasMate(candidate)) return [];
        const projectId = candidate.project.id;
        const tint = tints.get(projectId) ?? "slate";
        const waiting =
          changesWaiting(candidate)?.map((change) => ({ change, row: standingRow(change) })) ?? [];
        const drafts = waiting.filter(({ row }) => row?.draft === true).length;
        const crew = crews.get(projectId);
        const read = attention[projectId];
        const signIn = signInOf(candidate);
        const groupId = readZeropsMembership(candidate.project).groupId;
        const targets =
          groupId === undefined
            ? []
            : reviewQueueOrder(
                waiting
                  .filter(({ row }) => (row?.presses.length ?? 0) > 0)
                  .map(({ change }) => ({
                    target: {
                      kind: "change" as const,
                      groupId,
                      repository: change.repo,
                      number: change.number,
                    },
                    baseNumber: change.base?.number,
                  })),
              );
        const first = targets[0];
        const primary = waiting.find(
          ({ change }) => change.repo === first?.repository && change.number === first.number,
        )?.change;
        const change: WaitingChange | undefined =
          first === undefined || primary === undefined
            ? undefined
            : {
                groupId: first.groupId,
                repository: first.repository,
                number: first.number,
                title: primary.title,
                press: standingRow(primary)?.presses.map(
                  (press) => changePressWords(press).label,
                )[0],
                ...(targets.length > 1 ? { queue: targets } : {}),
              };
        const task = candidate.project.hq?.mate?.task;
        return [
          {
            projectId,
            name: projectNameInApp(candidate.project),
            tint,
            shape: mateShapeOf(candidate.project, tint),
            ...(candidate.environmentId === undefined
              ? {}
              : { environmentId: candidate.environmentId }),
            connected: candidate.group === "connected",
            mine: waitsOnViewer(projectId),
            activity: activityOf(candidate),
            ...(signIn === undefined ? {} : { signIn }),
            ...(waiting.length === 0
              ? {}
              : { reviewCounts: { drafts, changes: waiting.length - drafts } }),
            ...(change === undefined ? {} : { change }),
            ...(crew?.crew == null
              ? {}
              : {
                  crew: {
                    digest: crew.crew,
                    current: crew.current,
                    reviewable: crewTaskReviewable(crew.crew, crew.logins, viewerSubject),
                  },
                }),
            ...(task == null ? {} : { task }),
            ...(read?.attention == null
              ? {}
              : {
                  attention: {
                    live: read.live,
                    working: read.attention.working,
                    results: read.attention.results,
                  },
                }),
          },
        ];
      }),
    [
      activityOf,
      attention,
      candidates,
      changesWaiting,
      crews,
      signInOf,
      tints,
      viewerSubject,
      waitsOnViewer,
    ],
  );
  // What the person set aside until it changes, theirs on every device (HQ's snoozes).
  const snoozeRead = useOrgTaskSource("hqSnoozes").read.setting;
  const snoozes = snoozeRead.state === "known" ? snoozeRead.held : undefined;
  return useMemo(
    () =>
      needsYou({
        mates,
        order,
        releases,
        dayStart: startOfToday(),
        asked: boards.asksYou,
        broken: boards.heldBroken,
        snoozes,
      }),
    [boards, mates, order, releases, snoozes],
  );
}

/**
 * Every project of the organization whose next release is offered to the person, by the one gate:
 * what its card says is ready for production, whoever's move the release is.
 */
export function useOfferedReleases(): ReadonlyArray<WaitingRelease> {
  const projects = useMenuProjects();
  const flows = useProjectFlows("every").flows;
  const applicationOperations = useAtomValue(applicationOperationsAtom);
  return useMemo(
    () =>
      projects.flatMap((project) => {
        const release = flows.get(project.id)?.release;
        return release !== undefined &&
          releaseOffered({
            allowed: release.gate.allowed,
            recheck: release.git?.delivery?.recheck,
            mayRelease: release.permission?.allowed,
            putLive: applicationOperations.get(project.id),
          })
          ? [
              {
                groupId: project.id,
                name: project.name,
                ahead: release.summary?.total,
                changeCount: release.summary?.changeCount,
              },
            ]
          : [];
      }),
    [flows, projects, applicationOperations],
  );
}

/**
 * The offered releases that wait on the person (`useReleaseOnViewer`): in a project that is
 * theirs, or that names them, or that nobody else can release. An Owner is offered every
 * project's release; the others are their people's to make, and count for nothing here.
 */
function useWaitingReleases(): ReadonlyArray<WaitingRelease> {
  const offered = useOfferedReleases();
  const onViewer = useReleaseOnViewer();
  return useMemo(() => offered.filter((release) => onViewer(release.groupId)), [offered, onViewer]);
}

/**
 * What waits on the viewer, for every surface that counts or says it: the Mates the menu holds,
 * read as their rows read them, and every release offered. `text`: each Mate's own words too —
 * its question, its error — which the menu's count never reads, so it never redraws on them.
 */
export function useViewerWaits(options?: { readonly text?: boolean }): {
  readonly items: ReadonlyArray<WaitingItem>;
  readonly counts: NeedsYouCounts;
} {
  const { listing } = useZeropsCandidates();
  const held = useMemo(() => heldCandidates(listing).rows, [listing]);
  const { rows } = useMenuRows(held);
  const activityOf = useMateRowActivity(useMatesActivity(options?.text !== true));
  return useWaitsOf({ candidates: rows, activityOf, releases: useWaitingReleases() });
}

/** A key typed into a field is the field's: ⌥↓ moves a caret there. */
function typedIntoField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** The next Mate that needs the viewer, shown in the menu — ⌥↓, or `next()`. */
export function useWaitingNext(input: {
  /** What needs the viewer (`needsYou`): each Mate it is about, in its order. */
  readonly items: ReadonlyArray<WaitingItem>;
  /** The Mate whose conversation is open: where "next" starts when nothing else is in view. */
  readonly activeProjectId: string | null;
  /** Called before a Mate is shown — a phone's menu opens first. */
  readonly beforeReveal?: (() => void) | undefined;
  readonly enabled: boolean;
}): () => void {
  const { items, activeProjectId, beforeReveal, enabled } = input;
  const next = useCallback(() => {
    const { cursor, reveal, mateOrder } = useSidebarReveal.getState();
    const waiting = [...new Set(items.flatMap((item) => waitingProjectId(item) ?? []))];
    // The whole menu's order, so a cursor on a Mate that waits on nobody
    // still says where "next" starts.
    const target = nextWaitingMate(
      mateOrder.length > 0 ? mateOrder : waiting,
      new Set(waiting),
      cursor ?? activeProjectId,
    );
    if (target === undefined) return;
    beforeReveal?.();
    reveal({ kind: "mate", projectId: target });
  }, [activeProjectId, beforeReveal, items]);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key !== "ArrowDown" || typedIntoField(event.target)) return;
      event.preventDefault();
      next();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [enabled, next]);

  return next;
}
