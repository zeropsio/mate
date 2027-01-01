/**
 * An accepted operation is a standing demand at its owner: the detail that holds its
 * handle — declared by its kind's `observedIn` — and the one that shows the write (`reflectedIn`)
 * are held through the same `demandDetail` screens use, from acceptance until the operation is
 * done, refused, or shown never to name its own end. An end that came while the account was away is then read in that detail's next
 * baseline, and settles the operation. Where its kind says so (`followsProcess`), the processes
 * Zerops answered with are followed to their end by id (`DetailListing.follow`). A write shown
 * before its end has `observedIn` read afresh, once; one whose processes ended before it shows has
 * `reflectedIn` read afresh, once.
 *
 * Our own write is read back where a screen shows it: once its owner accepted it, each member it
 * affected whose own row a screen holds (a family's `member` listing) is read again, once — no push
 * is promised to bring what it changed (a project's grants).
 *
 * @module data/operations/standing
 */
import { processEnded } from "../../zerops/platformStatus.ts";
import { detailScopeOf, type DetailDemand } from "../demand.ts";
import {
  linkKeys,
  type Authority,
  type LinkKey,
  type OperationIntent,
  type OperationReceipt,
  type OperationRecord,
} from "../model.ts";
import { familySpec } from "../families/index.ts";
import { followingProcess, processScope } from "../families/process.ts";
import { operationProgressOf } from "../projections/operation.ts";
import { readsOfState, type AccountStore, type ProjectionReads } from "../store.ts";
import { UNOBSERVED_PHASES } from "../streamMachine.ts";
import type { RegisteredOperationKind } from "./kind.ts";
import { OPERATION_KINDS, operationKind } from "./kinds.ts";

/** A Mate answers over its project's link. */
export function organizationLink(executor: Authority, orgId: string): LinkKey | null {
  switch (executor) {
    case "zerops":
      return linkKeys.zerops(orgId);
    case "hq":
      return linkKeys.hq(orgId);
    case "mate":
      return null;
  }
}

function observationOf(
  read: ProjectionReads,
  kind: RegisteredOperationKind,
  intent: OperationIntent,
  receipt: OperationReceipt,
) {
  const observed = kind.observedIn?.(intent, receipt) ?? null;
  const reflection = kind.reflectedIn?.(intent, receipt) ?? null;
  const followed = receipt.affected.flatMap(({ family, id }) =>
    kind.followsProcess === true && family === "process" ? [followingProcess(id)] : [],
  );
  const pending = followed.filter(({ ownerId }) => {
    const process = read.fact("process", ownerId);
    return process.kind !== "known" || !processEnded(process.value.status);
  });
  return {
    observed,
    reflection,
    pending,
    processesEnded: followed.length > 0 && pending.length === 0,
    demands: [observed, reflection, ...followed].filter((demand) => demand !== null),
  };
}

export function unobservedFollow(read: ProjectionReads, orgId: string, processId: string) {
  return UNOBSERVED_PHASES.has(read.phase(processScope(orgId, processId)));
}

/** A detail can stop observing while the organization's link stays live. */
export function outOfSight(
  read: ProjectionReads,
  record: OperationRecord,
  receipt: OperationReceipt,
  orgId: string,
): boolean {
  const kind = operationKind(OPERATION_KINDS, record.intent);
  const link = organizationLink(kind.executor, orgId);
  if (link !== null && UNOBSERVED_PHASES.has(read.phase(link))) return true;
  const { pending, processesEnded, observed, reflection } = observationOf(
    read,
    kind,
    record.intent,
    receipt,
  );
  // History covers only the newest hundred processes. The read by id follows each to its end.
  if (pending.length > 0)
    return pending.some(({ ownerId }) => unobservedFollow(read, orgId, ownerId));
  const awaited = processesEnded ? reflection : observed;
  return awaited !== null && UNOBSERVED_PHASES.has(read.phase(detailScopeOf(orgId, awaited)));
}

/** Holds every open operation's detail for as long as it stays open; the result stops holding. */
export function holdStandingDemands(options: {
  readonly store: AccountStore;
  readonly demandDetail: (demand: DetailDemand) => () => void;
  /** Reads a held detail again: after our own write to it, or where that write's end is due. */
  readonly revalidate: (demand: DetailDemand) => void;
  /** The operation kinds; the account's registry unless a test brings its own. */
  readonly kinds?: ReadonlyArray<RegisteredOperationKind>;
}): () => void {
  const { store } = options;
  const kinds = options.kinds ?? OPERATION_KINDS;
  const progress = operationProgressOf(kinds);
  const held = new Map<string, () => void>();
  /** The operations whose accepted writes were read back already. */
  const readBack = new Set<string>();
  /** The operations whose end was read afresh once their write showed. */
  const readAtReflection = new Set<string>();
  /** The operations whose write was read afresh once their processes ended. */
  const readAtEnd = new Set<string>();
  /** The operations their owner's facts showed will never name their own end. */
  const endless = new Set<string>();

  // Holding or releasing dispatches to the store, which calls back here: such a call only asks for
  // one more pass once this one ends, so a hold is never taken twice.
  let running = false;
  let again = false;
  const reconcile = () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        pass();
      } while (again);
    } finally {
      running = false;
    }
  };

  const pass = () => {
    const state = store.state();
    const read = readsOfState(state);
    const open = new Map<string, ReadonlyArray<DetailDemand>>();
    const afresh: Array<DetailDemand> = [];
    const succeeded: Array<OperationReceipt> = [];
    const shown: Array<string> = [];
    for (const [requestId, record] of state.operations) {
      const { receipt } = record;
      if (receipt === null || receipt.acceptance.kind !== "accepted") continue;
      if (!readBack.has(requestId)) {
        readBack.add(requestId);
        for (const { family, id } of receipt.affected)
          for (const listing of familySpec(family).details ?? [])
            if (listing.member === true)
              options.revalidate({ family, listing: listing.suffix, ownerId: id });
      }
      const end = read.derived(progress, requestId);
      const stage = end.stage;
      const kind = operationKind(kinds, record.intent);
      // A success the owner's facts showed is kept in its receipt: facts that change later (the
      // routing an add put in place removed again) never make the operation open again.
      if (
        end.stage === "done" &&
        end.outcome === "succeeded" &&
        receipt.outcome.kind === "pending" &&
        kind.endsReflected !== true
      )
        succeeded.push(receipt);
      // The same for a write its scope showed: an ask taken back or answered later stays asked.
      if (
        end.stage === "done" &&
        end.outcome === "succeeded" &&
        kind.endsReflected === true &&
        record.shown !== true
      )
        shown.push(requestId);
      if (
        stage === "unresolved" &&
        kind.settledBy?.(read, record.intent, receipt)?.kind === "unresolved"
      )
        endless.add(requestId);
      if (stage === "refused" || endless.has(requestId)) continue;
      if (stage === "done") {
        if (
          (record.intent.kind === "enable-subdomain-access" ||
            record.intent.kind === "disable-subdomain-access") &&
          (receipt.outcome.kind === "pending" || held.has(requestId))
        ) {
          const { pending } = observationOf(read, kind, record.intent, receipt);
          if (pending.length > 0) open.set(requestId, pending);
        }
        continue;
      }
      const { observed, reflection, processesEnded, demands } = observationOf(
        read,
        kind,
        record.intent,
        receipt,
      );
      if (
        stage === "reflected" &&
        reflection !== null &&
        observed !== null &&
        !readAtReflection.has(requestId)
      ) {
        readAtReflection.add(requestId);
        afresh.push(observed);
      }
      if (
        reflection !== null &&
        held.has(requestId) &&
        !readAtEnd.has(requestId) &&
        processesEnded
      ) {
        readAtEnd.add(requestId);
        afresh.push(reflection);
      }
      if (demands.length > 0) open.set(requestId, demands);
    }
    for (const [requestId, release] of held)
      if (!open.has(requestId)) {
        held.delete(requestId);
        release();
      }
    for (const [requestId, demands] of open)
      if (!held.has(requestId)) {
        const releases = demands.map((demand) => options.demandDetail(demand));
        held.set(requestId, () => releases.forEach((release) => release()));
      }
    for (const demand of afresh) options.revalidate(demand);
    for (const requestId of shown) store.dispatch({ kind: "operation-shown", requestId });
    for (const receipt of succeeded)
      store.dispatch({
        kind: "operation-receipt",
        receipt: {
          ...receipt,
          outcome: { kind: "succeeded", evidence: "Its owner's facts showed it done." },
        },
      });
  };

  const stopListening = store.subscribe(reconcile);
  reconcile();
  return () => {
    stopListening();
    for (const release of held.values()) release();
    held.clear();
  };
}
