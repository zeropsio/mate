import {
  appWork,
  changeWorkKey,
  EMPTY_APP_WORK,
  namedWork,
  releaseFailures,
  releaseOffers,
  taskReleaseStanding,
  taskStageStanding,
  type DetailDemand,
  type NamedWorkRead,
  type ReleaseStandingOf,
  type WorkOf,
} from "@t3tools/client-runtime/data";
import type { ReleaseCarried } from "@t3tools/client-runtime/zerops/carriedWords";
import { useCallback, useMemo } from "react";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useDetailDemand, useProjection } from "./accountData";
import { useDetailHolds } from "./useDetailHolds";
import { useHqAppDetail, useHqAppDetailHold } from "./useHqAppDetail";

const EMPTY = Atom.make(EMPTY_APP_WORK);
const NO_OFFERS = Atom.make<ReadonlyArray<readonly [string, ReleaseCarried]>>([]);
const NO_FAILURES = Atom.make<ReadonlyArray<readonly [string, string]>>([]);
const NO_NAMED_WORK = Atom.make<NamedWorkRead>({ works: new Map(), unlisted: [] });

/** One application's Work, held while the caller is drawn. */
export function useAppWork(appId: string | null) {
  useDetailDemand("hqAppWork", undefined, appId);
  return useHeldAppWork(appId);
}

/** One application's Work, as far as the open application's surfaces hold it; holds none. */
export function useHeldAppWork(appId: string | null) {
  const orgId = useAccountOrgId();
  return useProjection(appWork, orgId === null || appId === null ? null : { orgId, appId }, EMPTY);
}

/**
 * The applications whose next release the viewer may make now, each with what it carries
 * (`releaseOffers`).
 */
export function useReleaseOffers(): ReadonlyMap<string, ReleaseCarried> {
  const offers = useProjection(releaseOffers, useAccountOrgId(), NO_OFFERS);
  return useMemo(() => new Map(offers), [offers]);
}

/**
 * The applications whose last release to Production ended without landing, each with its tag
 * (`releaseFailures`, `project.release` `failed`).
 */
export function useReleaseFailures(): ReadonlyMap<string, string> {
  const failures = useProjection(releaseFailures, useAccountOrgId(), NO_FAILURES);
  return useMemo(() => new Map(failures), [failures]);
}

const metadataDemand = (ownerId: string): DetailDemand => ({
  family: "hqChangeMetadata",
  ownerId,
});

/**
 * Named changes' Work from their own records (`namedWork`), held while the caller is drawn: the
 * application's detail, and the metadata read of each change it does not list.
 */
function useNamedWork(appId: string | null, keys: ReadonlyArray<string>) {
  useHqAppDetailHold(appId === null ? [] : [appId]);
  const orgId = useAccountOrgId();
  const shape = keys.join("\n");
  const asked = useMemo(
    () =>
      orgId === null || appId === null || shape === ""
        ? null
        : { orgId, appId, keys: shape.split("\n") },
    [appId, orgId, shape],
  );
  const read = useProjection(namedWork, asked, NO_NAMED_WORK);
  useDetailHolds(read.unlisted, metadataDemand);
  return read.works;
}

/** A named change's Work from its own record (`useNamedWork`); none until that record is read. */
export function useWorkChange(appId: string | null, change: { readonly number: number }) {
  const key = changeWorkKey(change.number);
  return useNamedWork(
    appId,
    useMemo(() => [key], [key]),
  ).get(key);
}

/** A change's Work by its key: its own record where the application's detail lists it, else its listed row. */
function useWorkOf(appId: string | null): WorkOf {
  const { rows } = useAppWork(appId);
  const { changes } = useHqAppDetail(appId);
  return useMemo(() => {
    const own = new Map(
      (changes ?? []).flatMap((change) =>
        change.work === undefined ? [] : [[changeWorkKey(change.number), change.work] as const],
      ),
    );
    return (key) => own.get(key) ?? rows.get(key);
  }, [changes, rows]);
}

export function useReleaseStanding(appId: string | null): ReleaseStandingOf {
  const workOf = useWorkOf(appId);
  return useCallback((task) => taskReleaseStanding(workOf, task), [workOf]);
}

export function useStageStanding(appId: string | null) {
  const workOf = useWorkOf(appId);
  return useCallback(
    (task: Parameters<typeof taskStageStanding>[1]) => taskStageStanding(workOf, task),
    [workOf],
  );
}
