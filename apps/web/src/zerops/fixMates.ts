/**
 * Which Mates a problem's fix is offered to (S6): the person's own Mates in
 * the project the problem is in — a Mate nobody can say is someone else's
 * counts as theirs, as the menu's *Mine* keeps it — the one they used last
 * first. Nobody writes to a colleague's Mate, so a colleague's conversation
 * with none of the person's own Mates in its project offers nothing. Only a
 * Mate the app is connected to is offered: the words go into its
 * conversation's composer, and one not connected has none to take them. A
 * Mate that waits for its person's sign-in is offered nothing.
 */
import { useMineMates } from "./mateScope";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { projectNameInApp, readZeropsMembership } from "@t3tools/client-runtime/zerops";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { mateMovedAwaySince } from "@t3tools/client-runtime/zerops/movedAway";
import type { EnvironmentId } from "@t3tools/contracts";
import { heldCandidates, listingSettled } from "@t3tools/client-runtime/zerops/projections";
import { useMemo } from "react";

import { useThreadShells } from "../state/entities";
import { zeropsMateIdentityOf, type ZeropsMateIdentity } from "./mateIdentities";
import { useUiStateStore } from "../uiStateStore";
import { fixMateChoice, type FixMate } from "./fixRequest";
import { matesWaitingForSignIn } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "./accountData";
import { useZeropsSessionOptional } from "./sessionContext";
import { useListingPatience } from "./useListingPatience";
import { useZeropsCandidates } from "./useZeropsCandidates";

const NO_SIGN_INS = Atom.make<ReturnType<typeof matesWaitingForSignIn.derive>>({});

interface FixMateOption extends FixMate {
  /** What the person calls it: "Ask Nova to fix it". */
  readonly name: string;
}

function fixMatesOf(input: {
  /** The Mate the problem was found by: its project. */
  readonly projectId: string;
  /** The project (group) the problem is in; undefined outside one. */
  readonly groupId: string | undefined;
  readonly candidates: ReadonlyArray<ZeropsCandidate>;
  /** Whether a Mate is the person's own; undefined where nobody can say. */
  readonly isMine: (candidate: ZeropsCandidate) => boolean | undefined;
  /** When the person last opened a conversation of the Mate at `environmentId`. */
  readonly visitedAt: (environmentId: string) => string | undefined;
}): ReadonlyArray<FixMateOption> {
  const seen = new Set<string>();
  const options: FixMateOption[] = [];
  for (const candidate of input.candidates) {
    const { project } = candidate;
    // A project with no Mate container of its own is an environment, not a Mate.
    if (candidate.missingContainer === true || candidate.creationFailed !== undefined) continue;
    // Not connected: there is no conversation here to write the problem into.
    if (candidate.group !== "connected" || candidate.environmentId === undefined) continue;
    const tags = readZeropsMembership(project);
    const inProject =
      project.id === input.projectId ||
      (input.groupId !== undefined && tags.groupId === input.groupId);
    if (!inProject || seen.has(project.id)) continue;
    seen.add(project.id);
    const lastVisitedAt =
      candidate.environmentId === undefined ? undefined : input.visitedAt(candidate.environmentId);
    options.push({
      mateProjectId: project.id,
      mine: input.isMine(candidate) ?? true,
      ...(lastVisitedAt === undefined ? {} : { lastVisitedAt }),
      name: projectNameInApp(project),
    });
  }
  return fixMateChoice(options).map(({ lastVisitedAt: _lastVisitedAt, ...option }) => option);
}

/**
 * The Mate a run's problem goes to: the run's own, and only while it is the
 * person's. The problem was found in its conversation, in its services, and
 * only the person who signed it in runs it (D6) — another of the person's
 * Mates would be pointed at a service that is not its own, and a colleague's
 * Mate is the colleague's to ask. `options` are `fixMatesOf`'s.
 */
export function runFixMate(
  options: ReadonlyArray<FixMateOption>,
  runProjectId: string,
): FixMateOption | undefined {
  return options.find((option) => option.mateProjectId === runProjectId);
}

/**
 * The Mates a fix found by the Mate of project `projectId` can go to, in the
 * order they are offered; empty until the listing names one.
 */
export function useFixMates(
  mate: { readonly projectId: string; readonly groupId: string | undefined } | undefined,
): ReadonlyArray<FixMateOption> {
  const { listing } = useZeropsCandidates();
  const candidates = heldCandidates(listing).rows;
  const mine = useMineMates();
  const shells = useThreadShells();
  const visits = useUiStateStore((state) => state.threadLastVisitedAtById);
  // A Mate that waits for its person's sign-in is asked nothing until then.
  const orgId = useAccountOrgId();
  const viewer = useZeropsSessionOptional()?.user?.id;
  const signIns = useProjection(
    matesWaitingForSignIn,
    orgId === null || viewer === undefined ? null : { orgId, viewer },
    NO_SIGN_INS,
  );
  const projectId = mate?.projectId;
  const groupId = mate?.groupId;
  return useMemo(() => {
    if (projectId === undefined) return [];
    const visitedAt = visitedAtOf(shells, visits);
    return fixMatesOf({
      projectId,
      groupId,
      candidates: candidates.filter((candidate) => signIns[candidate.project.id] !== true),
      isMine: (candidate) => mine?.includes(candidate.project.id),
      visitedAt,
    });
  }, [candidates, groupId, mine, projectId, shells, signIns, visits]);
}

/** When the person last opened a conversation of the Mate at an environment, ISO; undefined: never. */
const visitedAtOf =
  (
    shells: ReadonlyArray<
      Parameters<typeof scopeThreadRef>[0] extends infer E
        ? { readonly environmentId: E; readonly id: Parameters<typeof scopeThreadRef>[1] }
        : never
    >,
    visits: Readonly<Record<string, string>>,
  ) =>
  (environmentId: string): string | undefined =>
    shells
      .filter((shell) => String(shell.environmentId) === environmentId)
      .map((shell) => visits[scopedThreadKey(scopeThreadRef(shell.environmentId, shell.id))])
      .filter((at): at is string => at !== undefined)
      .toSorted()
      .at(-1);

/** `useGroupMates`' answer; one another organization has opens to nobody here. */
export const groupMatesOf = (input: {
  readonly groupId: string;
  readonly candidates: ReadonlyArray<ZeropsCandidate>;
  readonly mine: ReadonlyArray<string> | undefined;
  readonly visitedAt: (environmentId: string) => string | undefined;
}): ReadonlyArray<FixMate> =>
  input.candidates.flatMap((candidate): ReadonlyArray<FixMate> => {
    if (candidate.missingContainer === true || candidate.creationFailed !== undefined) return [];
    if (mateMovedAwaySince(candidate) !== undefined) return [];
    if (readZeropsMembership(candidate.project).groupId !== input.groupId) return [];
    const at =
      candidate.environmentId === undefined ? undefined : input.visitedAt(candidate.environmentId);
    return [
      {
        mateProjectId: candidate.project.id,
        mine: input.mine?.includes(candidate.project.id) ?? true,
        ...(at === undefined ? {} : { lastVisitedAt: at }),
      },
    ];
  });

/**
 * The Mates of project `groupId` the person may open as theirs (`fixMateChoice` takes them): each
 * with whether it is theirs (a Mate nobody can say is someone else's counts as theirs, as the
 * menu's *Mine* keeps it) and when they last opened it. Asleep or not: opening wakes it. Null until
 * the listing has told what it will and which Mates are theirs is read (`useFixMatesSettled`).
 */
export function useGroupMates(groupId: string): ReadonlyArray<FixMate> | null {
  const { listing } = useZeropsCandidates();
  const candidates = heldCandidates(listing).rows;
  const mine = useMineMates();
  const shells = useThreadShells();
  const visits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const settled = useFixMatesSettled();
  return useMemo(() => {
    if (!settled) return null;
    return groupMatesOf({ groupId, candidates, mine, visitedAt: visitedAtOf(shells, visits) });
  }, [candidates, groupId, mine, settled, shells, visits]);
}

/** A project the person has a Mate of their own in, and that Mate: the one they used last there. */
export interface ProjectWithMate {
  readonly groupId: string;
  readonly name: string;
  readonly mateProjectId: string;
  readonly mate: Pick<ZeropsMateIdentity, "name" | "tint" | "shape">;
}

/**
 * The projects of the organization in view where the person may open a Mate as theirs, by name;
 * each with the one `useGroupMates` would open there. Null until that is known.
 */
export function useProjectsWithMate(): ReadonlyArray<ProjectWithMate> | null {
  const { listing } = useZeropsCandidates();
  const candidates = heldCandidates(listing).rows;
  const mine = useMineMates();
  const shells = useThreadShells();
  const visits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const settled = useFixMatesSettled();
  return useMemo(() => {
    if (!settled) return null;
    const names = new Map<string, string>();
    for (const { project } of candidates) {
      const { groupId, label } = readZeropsMembership(project);
      if (groupId !== undefined) names.set(groupId, label ?? names.get(groupId) ?? groupId);
    }
    const visitedAt = visitedAtOf(shells, visits);
    return [...names]
      .flatMap(([groupId, name]): ReadonlyArray<ProjectWithMate> => {
        const [first] = fixMateChoice(groupMatesOf({ groupId, candidates, mine, visitedAt }));
        const own = candidates.find(({ project }) => project.id === first?.mateProjectId);
        return own === undefined
          ? []
          : [
              {
                groupId,
                name,
                mateProjectId: own.project.id,
                mate: zeropsMateIdentityOf(own),
              },
            ];
      })
      .toSorted((a, b) => a.name.localeCompare(b.name));
  }, [candidates, mine, settled, shells, visits]);
}

/** The environment of a Mate the app is connected to now; null while it is not. */
export function useConnectedMate(projectId: string | undefined): EnvironmentId | null {
  const { listing } = useZeropsCandidates();
  const row = heldCandidates(listing).rows.find(({ project }) => project.id === projectId);
  return row?.group === "connected" ? (row.environmentId ?? null) : null;
}

/**
 * Whether `useFixMates` answers for good: the listing of the person's Mates has told what it will
 * for now (`listingSettled`, which stops waiting once its patience runs out) and which of them are
 * theirs is read, so none offered means they have none and the first offered stays the first.
 */
export function useFixMatesSettled(): boolean {
  const settled = useMatesListingSettled();
  const mine = useMineMates();
  return settled && mine !== undefined;
}

/** Whether the listing of the person's projects has told what it will for now (`listingSettled`). */
export function useMatesListingSettled(): boolean {
  const { listing, isLoading } = useZeropsCandidates();
  const patient = useListingPatience(listing);
  return listingSettled(listing, { loading: isLoading, patient });
}
