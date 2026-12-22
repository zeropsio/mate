/**
 * The repositories a conversation's Diff reads (`diffRepositories`), each with its git status —
 * the record the Git page reads. The Mate's checkouts are waited for however long their status
 * takes (`useMateCheckouts`): Diff says it reads git until then, never that there is no code.
 * `null` while which repositories there are is still read.
 */
import { useAtomValue } from "@effect/atom-react";
import { crewFeedRead } from "@t3tools/client-runtime/zerops/projections/crew";
import type { CheckoutLease } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId, ThreadCrewOrigin } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useMemo } from "react";

import { vcsStatus } from "../state/workspace";
import { zeropsFeeds } from "../state/zerops";
import { useMateCheckouts } from "../zerops/useMateRepositories";
import { diffRepositories, type DiffRepository, type DiffRepositoryRead } from "./DiffPanel.logic";

const READING = Atom.make<ReadonlyArray<DiffRepositoryRead> | null>(null);
const NO_CREW = Atom.make(undefined);

export function useDiffRepositories(
  environmentId: EnvironmentId | null,
  cwd: string | null,
  crew: ThreadCrewOrigin | null,
  /** The thread's leases (`useThreadLeases`); none for a thread bound to none. */
  leases: ReadonlyArray<CheckoutLease>,
): ReadonlyArray<DiffRepositoryRead> | null {
  const checkouts = useMateCheckouts(environmentId, leases);
  const crewRead = useAtomValue(
    environmentId === null || crew === null
      ? NO_CREW
      : zeropsFeeds.crew({ environmentId, input: {} }),
  );
  const { status: crewStatus, snapshot } = crewFeedRead(crewRead);
  // A crew not read yet places nothing; with no crew to place it, it works in the Mate's tree.
  const crewmate =
    crew === null || crewStatus === "off"
      ? null
      : snapshot === null
        ? undefined
        : (snapshot.crewmates.find((member) => member.handle === crew.crewmate) ?? null);
  const repositories = diffRepositories({ checkouts, cwd, crewmate, leases });
  const key = environmentId === null || repositories === null ? null : JSON.stringify(repositories);
  const atom = useMemo(() => {
    if (environmentId === null || key === null) return READING;
    const list = JSON.parse(key) as ReadonlyArray<DiffRepository>;
    return Atom.make((get) =>
      list.map((repository): DiffRepositoryRead => {
        const status = get(vcsStatus({ environmentId, input: { cwd: repository.cwd } }));
        return {
          repository,
          status: Option.getOrElse(AsyncResult.value(status), () =>
            AsyncResult.isFailure(status) ? ("failed" as const) : ("reading" as const),
          ),
        };
      }),
    );
  }, [environmentId, key]);
  return useAtomValue(atom);
}

/** The paths not committed in a checkout, live from its git status; `undefined` while unread. */
export function useUncommittedPaths(
  environmentId: EnvironmentId,
  cwd: string,
): ReadonlyArray<string> | undefined {
  const status = Option.getOrNull(
    AsyncResult.value(useAtomValue(vcsStatus({ environmentId, input: { cwd } }))),
  );
  const files = status?.workingTree.files;
  return useMemo(() => files?.map(({ path }) => path), [files]);
}
