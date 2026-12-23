/**
 * An accepted operation is a standing demand at its owner: the detail that holds its
 * handle — declared by its kind's `observedIn` — and the one that shows the write (`reflectedIn`)
 * are held through the same `demandDetail` screens use, from acceptance until the operation is done
 * or refused. An end that came while the account was away is then read in that detail's next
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
import type { DetailDemand } from "../demand.ts";
import type { OperationReceipt } from "../model.ts";
import { familySpec } from "../families/index.ts";
import { followingProcess } from "../families/process.ts";
import { operationProgressOf } from "../projections/operation.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import type { RegisteredOperationKind } from "./kind.ts";
import { OPERATION_KINDS, operationKind } from "./kinds.ts";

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
      if (stage === "done" || stage === "refused") continue;
      const observed = kind.observedIn?.(record.intent, receipt) ?? null;
      const reflection = kind.reflectedIn?.(record.intent, receipt) ?? null;
      if (
        stage === "reflected" &&
        reflection !== null &&
        observed !== null &&
        !readAtReflection.has(requestId)
      ) {
        readAtReflection.add(requestId);
        afresh.push(observed);
      }
      const started = receipt.affected.flatMap(({ family, id }) =>
        kind.followsProcess === true && family === "process" ? [id] : [],
      );
      if (
        reflection !== null &&
        held.has(requestId) &&
        !readAtEnd.has(requestId) &&
        started.length > 0 &&
        started.every((id) => {
          const process = read.fact("process", id);
          return process.kind === "known" && processEnded(process.value.status);
        })
      ) {
        readAtEnd.add(requestId);
        afresh.push(reflection);
      }
      const demands = [observed, reflection, ...started.map(followingProcess)].filter(
        (demand) => demand !== null,
      );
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
