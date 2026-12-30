/**
 * What the person decided of each proposal, as HQ keeps it (`GET` and `PUT /api/proposals`): a
 * reload draws each card as it was left, and no card offers Approve twice, in any browser. HQ is
 * reached through the data layer: its read (`readProposalDecisions`), each decision written as the
 * account's `decide-proposal` operation, and an approval whose effect HQ carries out started as its
 * `approve-proposal` operation (`approve`): HQ writes the decision, runs the effect and records how
 * it ended, and every tab draws that record; the card reads it again when the effect's operation
 * navigation shows changes (`reread`).
 *
 * This tab holds HQ's answers and its own writes in memory. Its own decision is drawn at once and
 * carried out only once HQ took it; one HQ did not take is taken back, with why — and where HQ
 * holds another decision already, that one is drawn. A read that answers after this tab's own
 * write takes nothing back (`furtherDecision`). Until HQ answered for a card, it offers no Approve.
 * A read HQ did not answer is said on its cards, each of which can ask again, and is asked again
 * when the tab wakes (shown again after a while away, back online).
 *
 * Which approvals this tab carries out itself (a tool added to the Mate) is memory only: one a
 * reload interrupted is not running here, and its card says its end was not seen. An approval HQ
 * took back (a value never written) is read as undecided, and its card opens again.
 */
import {
  mateProposalsDecidedAt,
  PROPOSAL_DECIDED_ELSEWHERE,
  readProposalDecisions,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import type { PlatformSignals } from "@t3tools/client-runtime/zerops/knowledge";
import type {
  HqProposalApproval,
  HqProposalDecision,
  HqProposalDecisionWrite,
} from "@t3tools/client-runtime/zerops/hq";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import { onAccountLifetimeClose } from "./accountLifetime";
import { browserPlatformSignals } from "./browserSignals";
import { useOfficialHq } from "./accountHq";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "./accountOperations";
import { useZeropsSessionOptional } from "./ZeropsSessionProvider";
import { useProjection } from "./ZeropsAccountData";

/** No decision heard yet: the Mate's detail unread, or from an HQ that says none. */
const NOT_DECIDED_YET = Atom.make<string | undefined>(undefined);

/**
 * What the person decided of one proposal, and how what they approved ended; `by` is who decided
 * (their Zerops user id), where it is known.
 */
export type ProposalDecision = (
  | {
      readonly state: "running";
      readonly at: string;
      /** The operation carrying it out, where this tab knows it. */
      readonly operationId?: string;
    }
  | {
      readonly state: "done";
      readonly at: string;
      /** What else it did, said after its own line: "app restarted". */
      readonly words?: string;
    }
  | { readonly state: "failed"; readonly at: string; readonly message: string }
  | { readonly state: "declined"; readonly at: string }
) & { readonly by?: string };

/** Each proposal's decision, by its id. */
export type ProposalDecisions = Readonly<Record<string, ProposalDecision>>;

/** How many decisions this tab holds: the newest, so the record never grows without end. */
const PROPOSAL_DECISIONS_KEPT = 200;

/** Whether `next` may follow `before`: one decision per proposal, then how an approval ended. */
function follows(before: ProposalDecision | undefined, next: ProposalDecision): boolean {
  if (before === undefined) return next.state === "running" || next.state === "declined";
  return before.state === "running" && (next.state === "done" || next.state === "failed");
}

/**
 * The decisions with `next` recorded for `id`, where it may follow what is recorded: a proposal is
 * approved or declined once, and an approval ends once. Only the newest
 * {@link PROPOSAL_DECISIONS_KEPT} are kept.
 */
function recordDecision(
  decisions: ProposalDecisions,
  id: string,
  next: ProposalDecision,
): ProposalDecisions {
  if (!follows(decisions[id], next)) return decisions;
  const entries = Object.entries({ ...decisions, [id]: next });
  if (entries.length <= PROPOSAL_DECISIONS_KEPT) return Object.fromEntries(entries);
  return Object.fromEntries(
    entries
      .toSorted(([, left], [, right]) => Date.parse(right.at) - Date.parse(left.at))
      .slice(0, PROPOSAL_DECISIONS_KEPT),
  );
}

/** What a failed approval says where HQ holds no words of it. */
export const FAILED_WORDS = "Zerops did not do it.";

/** A decision as HQ holds it, in the card's terms: an approval with no end yet is running. */
function decisionFromHq(record: HqProposalDecision): ProposalDecision {
  const { at, by } = record;
  if (record.decision === "declined") return { state: "declined", at, by };
  switch (record.outcome) {
    case null:
      return record.operation
        ? { state: "running", at, by, operationId: record.operation.id }
        : { state: "running", at, by };
    case "done":
      return record.words === null || record.words.trim() === ""
        ? { state: "done", at, by }
        : { state: "done", at, by, words: record.words };
    case "failed":
      return { state: "failed", at, by, message: record.words ?? FAILED_WORDS };
  }
}

/** The write HQ is sent for a decision, under the project of the conversation its card is in. */
function hqWriteOf(decision: ProposalDecision, projectId: string): HqProposalDecisionWrite {
  switch (decision.state) {
    case "running":
      return { projectId, decision: "approved" };
    case "done":
      return decision.words === undefined
        ? { projectId, decision: "approved", outcome: "done" }
        : { projectId, decision: "approved", outcome: "done", words: decision.words };
    case "failed":
      return { projectId, decision: "approved", outcome: "failed", words: decision.message };
    case "declined":
      return { projectId, decision: "declined" };
  }
}

const REACH: Readonly<Record<ProposalDecision["state"], number>> = {
  running: 1,
  done: 3,
  failed: 2,
  declined: 2,
};

/**
 * What a card holds once HQ answered `answered`: whichever has got further — an answer read
 * before this tab's own write landed takes nothing back, and an end another tab saw is shown.
 */
function furtherDecision(
  before: ProposalDecision | undefined,
  answered: ProposalDecision,
): ProposalDecision {
  if (before === undefined) return answered;
  // Still running, HQ's answer is what names the operation carrying it out.
  if (before.state === "running" && answered.state === "running")
    return answered.operationId === undefined ? before : answered;
  return REACH[answered.state] > REACH[before.state] ? answered : before;
}

/** HQ's decisions as the data layer reaches them. */
interface ProposalDecisionsAt {
  /** What HQ holds of `ids`; rejects where HQ did not answer. */
  readonly read: (ids: ReadonlyArray<string>) => Promise<ReadonlyArray<HqProposalDecision>>;
  /**
   * HQ's record of one decision written; rejects where HQ did not keep it — with the code
   * {@link PROPOSAL_DECIDED_ELSEWHERE} where HQ holds another decision of it.
   */
  readonly decide: (id: string, write: HqProposalDecisionWrite) => Promise<HqProposalDecision>;
  /**
   * An approval HQ carries out, started; rejects where HQ did not take it — with the code
   * {@link PROPOSAL_DECIDED_ELSEWHERE} where HQ holds another decision of it.
   */
  readonly approve: (id: string, approval: HqProposalApproval) => Promise<void>;
}

/** One card's record: its decision, whether HQ answered for it, and whether it runs here. */
interface ProposalRecordEntry {
  readonly decision: ProposalDecision | undefined;
  /** HQ answered what was decided of it: until then it offers no Approve. */
  readonly known: boolean;
  /** Its last read was not answered: it is asked again on its card's press or the tab's wake. */
  readonly unread: boolean;
  readonly runningHere: boolean;
  /** Its approval is sent to HQ, not answered yet: it runs nowhere so far, and is pressed once. */
  readonly sending: boolean;
}

/**
 * The record as the cards draw it: a new drawing on every change and the same one between them, so
 * a card — memoized on what it drew — draws again once HQ answered.
 */
interface ProposalRecordDrawing {
  /** Counts the account changes that took back what was read: the cards key their reads on it. */
  readonly generation: number;
  readonly entry: (id: string) => ProposalRecordEntry;
}

const HQ_DID_NOT_KEEP = "Your decision couldn't be saved, so nothing ran. Try again.";

/** HQ's words when it did not take an approval. */
interface ApprovalRefusal {
  readonly words: string;
}
const DECIDED_ELSEWHERE = "It was decided elsewhere.";

/** A card's blocked line once HQ did not answer what was decided of it: it offers Try again. */
export const DECISION_UNREAD = "Couldn't read what was decided.";

/** A card's blocked line while HQ has not answered what was decided of it. */
export function decisionUnknownWords(entry: ProposalRecordEntry): string | undefined {
  if (entry.known) return undefined;
  return entry.unread ? DECISION_UNREAD : "Reading what was decided…";
}

/** `wakes`: the tab's signals, heard only while a read is left unanswered. */
export function makeProposalRecord(wakes: PlatformSignals["listen"]) {
  let decisions: ProposalDecisions = {};
  const answered = new Set<string>();
  const asking = new Set<string>();
  /** Each id whose last read HQ did not answer, with the HQ it was asked of. */
  const unread = new Map<string, ProposalDecisionsAt>();
  let unlisten: (() => void) | null = null;
  /** Asked for in this task: read together, in one call, once it ends. */
  let pending: { at: ProposalDecisionsAt; ids: Set<string> } | null = null;
  /** Asked for again in this task: read together, in one call, once it ends. */
  let again: { at: ProposalDecisionsAt; ids: Set<string>; done: Promise<void> } | null = null;
  /** The Mate's `decidedAt` each card last heard, kept while the card is not on the screen. */
  const heardAt = new Map<string, string | undefined>();
  const runningHere = new Set<string>();
  const sending = new Set<string>();
  const listeners = new Set<() => void>();
  let generation = 0;
  const draw = (): ProposalRecordDrawing => {
    const held = decisions;
    const known = new Set(answered);
    const missed = new Set(unread.keys());
    const running = new Set(runningHere);
    const sent = new Set(sending);
    return {
      generation,
      entry: (id) => ({
        decision: held[id],
        known: known.has(id),
        unread: missed.has(id),
        runningHere: running.has(id),
        sending: sent.has(id),
      }),
    };
  };
  let drawing = draw();
  const changed = () => {
    drawing = draw();
    for (const listener of listeners) listener();
  };
  /** Hears the tab's wakes while some read is unanswered, and only then. */
  const hearWakes = () => {
    if (unread.size === 0) {
      unlisten?.();
      unlisten = null;
    } else if (unlisten === null) {
      unlisten = wakes((signal) => {
        if (signal.type !== "wake" || !signal.visible) return;
        const byAt = new Map<ProposalDecisionsAt, string[]>();
        for (const [id, at] of unread) byAt.set(at, [...(byAt.get(at) ?? []), id]);
        for (const [at, ids] of byAt) {
          void read(at, ids);
          for (const id of ids) if (answered.has(id)) void reread(at, id);
        }
      });
    }
  };

  const adopt = (records: ReadonlyArray<HqProposalDecision>) => {
    const next: Record<string, ProposalDecision> = { ...decisions };
    for (const record of records) {
      next[record.id] = furtherDecision(next[record.id], decisionFromHq(record));
    }
    decisions = next;
  };

  /**
   * Asks HQ what it holds of `ids`: every id asked for in one task — a conversation's cards as
   * they mount — read in one call once it ends, none read or being read already. A card asks with
   * the `seen` generation it drew; one drawn before an account change asks nothing, since it is
   * drawn again and asks then. Ids HQ did not answer stay unread until a later read answers them.
   */
  const read = (at: ProposalDecisionsAt, ids: ReadonlyArray<string>, seen = generation) => {
    if (seen !== generation) return Promise.resolve();
    const unasked = ids.filter((id) => !answered.has(id) && !asking.has(id));
    if (unasked.length === 0) return Promise.resolve();
    if (pending === null || pending.at !== at) pending = { at, ids: new Set() };
    for (const id of unasked) pending.ids.add(id);
    const batch = pending;
    return Promise.resolve().then(async () => {
      if (pending === batch) pending = null;
      const asked = [...batch.ids].filter((id) => !answered.has(id) && !asking.has(id));
      if (asked.length === 0) return;
      const asOf = generation;
      for (const id of asked) asking.add(id);
      let missed = false;
      try {
        const records = await batch.at.read(asked);
        // An account change since took back what this read was for: it puts nothing in.
        if (generation !== asOf) return;
        adopt(records);
        for (const id of asked) answered.add(id);
      } catch {
        missed = true;
      } finally {
        if (generation === asOf) {
          for (const id of asked) {
            asking.delete(id);
            if (missed) unread.set(id, batch.at);
            else unread.delete(id);
          }
          hearWakes();
          changed();
        }
      }
    });
  };

  /**
   * Reads what HQ holds of `id` again: the operation carrying out its approval moved, or a
   * decision was heard. Every card asking in one task is read in one call.
   */
  const reread = (at: ProposalDecisionsAt, id: string): Promise<void> => {
    if (again !== null && again.at === at) {
      again.ids.add(id);
      return again.done;
    }
    const ids = new Set([id]);
    const asOf = generation;
    const held = decisions;
    const done = Promise.resolve().then(async () => {
      if (again?.ids === ids) again = null;
      if (generation !== asOf) return;
      try {
        const records = await at.read([...ids]);
        if (generation !== asOf) return;
        adopt(records);
        const kept = new Set(records.map((each) => each.id));
        // An approval HQ held before this read and holds no more was taken back.
        decisions = Object.fromEntries(
          Object.entries(decisions).filter(
            ([each, now]) =>
              !ids.has(each) ||
              kept.has(each) ||
              now.state !== "running" ||
              now.operationId === undefined ||
              held[each] !== now,
          ),
        );
        for (const each of ids) {
          answered.add(each);
          unread.delete(each);
        }
        hearWakes();
        changed();
      } catch {
        // HQ did not answer: the cards stay as they are drawn, and the next move or wake reads again.
        if (generation !== asOf) return;
        for (const each of ids) unread.set(each, at);
        hearWakes();
        changed();
      }
    });
    again = { at, ids, done };
    return done;
  };

  /**
   * When `decided` changes, undecided, running and failed cards read HQ again, even after time off screen.
   * A late answer can cause HQ to correct a failed approval to done.
   */
  const heard = async (
    at: ProposalDecisionsAt,
    id: string,
    decided: string | undefined,
  ): Promise<void> => {
    const first = !heardAt.has(id);
    if (!first && heardAt.get(id) === decided) return;
    heardAt.set(id, decided);
    const state = decisions[id]?.state;
    if (first || state === "done" || state === "declined") return;
    if (state === undefined && decided === undefined) return;
    await reread(at, id);
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    drawing: () => drawing,
    entry: (id: string): ProposalRecordEntry => drawing.entry(id),
    read,
    /**
     * Records `next` for `id`, drawn at once, and writes it to HQ under `projectId`. Answers null
     * once HQ took a decision, or why not — then the card is as it was, or as HQ holds it. An
     * approval's end HQ did not take stays drawn here: its card says on a reload that its end was
     * not seen.
     */
    async record(
      at: ProposalDecisionsAt,
      id: string,
      projectId: string,
      next: ProposalDecision,
      kind?: string,
    ): Promise<string | null> {
      const before = decisions[id];
      const after = recordDecision(decisions, id, next);
      if (after === decisions) return DECIDED_ELSEWHERE;
      decisions = after;
      if (next.state === "running") runningHere.add(id);
      else runningHere.delete(id);
      changed();
      const deciding = before === undefined;
      try {
        adopt([
          await at.decide(id, {
            ...hqWriteOf(next, projectId),
            ...(kind === undefined ? {} : { kind }),
          }),
        ]);
        changed();
        return null;
      } catch (cause) {
        if (!deciding) return null;
        const { [id]: _taken, ...rest } = decisions;
        decisions = rest;
        runningHere.delete(id);
        // HQ holds another decision of it already: that one is drawn.
        const conflict =
          (cause as { readonly code?: unknown } | null)?.code === PROPOSAL_DECIDED_ELSEWHERE;
        if (conflict) {
          try {
            adopt(await at.read([id]));
          } catch {
            // Unread: the card offers its decision again, and HQ refuses a second one.
          }
        }
        changed();
        return conflict ? DECIDED_ELSEWHERE : HQ_DID_NOT_KEEP;
      }
    },
    /**
     * Starts the approval HQ carries out. Answers null once HQ took it — its decision `approved` is
     * then HQ's, running until HQ records the end — or HQ's words when it refuses. Where HQ
     * holds another decision of it, that one is drawn.
     */
    async approve(
      at: ProposalDecisionsAt,
      id: string,
      approval: HqProposalApproval,
    ): Promise<ApprovalRefusal | null> {
      if (decisions[id] !== undefined || sending.has(id)) return { words: DECIDED_ELSEWHERE };
      const asOf = generation;
      sending.add(id);
      changed();
      try {
        await at.approve(id, approval);
        if (generation !== asOf) return null;
        decisions = recordDecision(decisions, id, {
          state: "running",
          at: new Date().toISOString(),
          operationId: approval.id,
        });
        return null;
      } catch (cause) {
        if (generation !== asOf) return null;
        const conflict =
          (cause as { readonly code?: unknown } | null)?.code === PROPOSAL_DECIDED_ELSEWHERE;
        if (conflict) {
          try {
            adopt(await at.read([id]));
          } catch {
            // Unread: the card offers its approval again, and HQ refuses a second one.
          }
          return { words: DECIDED_ELSEWHERE };
        }
        return {
          words: cause instanceof Error && cause.message !== "" ? cause.message : HQ_DID_NOT_KEEP,
        };
      } finally {
        if (generation === asOf) {
          sending.delete(id);
          changed();
        }
      }
    },
    /**
     * The decisions a view shows, whether their cards are drawn yet or not: read once, and again as
     * the Mate's `decidedAt` moves, so a card drawn later never shows what stood before it.
     */
    follow(at: ProposalDecisionsAt, ids: ReadonlyArray<string>, decided: string | undefined) {
      return Promise.all([read(at, ids), ...ids.map((id) => heard(at, id, decided))]);
    },
    heard,
    reread,
    forget() {
      generation += 1;
      decisions = {};
      pending = null;
      again = null;
      answered.clear();
      asking.clear();
      unread.clear();
      heardAt.clear();
      hearWakes();
      runningHere.clear();
      sending.clear();
      changed();
    },
  };
}

const record = makeProposalRecord(browserPlatformSignals.listen);
onAccountLifetimeClose(() => record.forget());

/**
 * HQ's decisions where the organization's official HQ is open and the account's operations are
 * held; `null` otherwise.
 */
function useDecisionsAt(): ProposalDecisionsAt | null {
  const api = useOfficialHq()?.api ?? null;
  const operations = useAccountOperationsOptional();
  const orgId = useZeropsSessionOptional()?.activeOrganization?.id ?? null;
  return useMemo(
    () =>
      api === null || operations === null || orgId === null
        ? null
        : {
            read: readProposalDecisions(api),
            decide: async (proposalId, write) =>
              (
                await operations.run(
                  { kind: "decide-proposal", orgId, proposalId, write },
                  { orgId, unobserved: HQ_UNFOLLOWED },
                )
              ).decision,
            approve: async (proposalId, approval) => {
              await operations.run(
                { kind: "approve-proposal", orgId, proposalId, approval },
                { orgId, unobserved: HQ_UNFOLLOWED },
              );
            },
          },
    [api, operations, orgId],
  );
}

/** Follows what HQ holds of every card of a Mate's conversation, in one call, drawn yet or not. */
export function useProposalDecisionsRead(
  ids: ReadonlyArray<string>,
  projectId: string | undefined,
): void {
  const at = useDecisionsAt();
  const decided = useProjection(mateProposalsDecidedAt, projectId ?? null, NOT_DECIDED_YET);
  const key = ids.join(",");
  useEffect(() => {
    if (at === null || key === "") return;
    void record.follow(at, key.split(","), decided);
  }, [at, decided, key]);
}

/**
 * What HQ holds of several proposals, read in one call, so Tools reflects each known decision.
 */
export function useProposalDecisions(
  ids: ReadonlyArray<string>,
  projectId: string | undefined,
): (id: string) => ProposalRecordEntry {
  useProposalDecisionsRead(ids, projectId);
  const drawn = useSyncExternalStore(record.subscribe, record.drawing, record.drawing);
  return drawn.entry;
}

interface ProposalDecisionHandle extends ProposalRecordEntry {
  /** HQ is not open here yet: nothing can be decided. */
  readonly unreachable: boolean;
  /** Reads the decision again, including after a write whose answer was lost. */
  readonly readAgain: () => void;
  /** Records `next`; null once HQ took it, else why not (`makeProposalRecord`'s `record`). */
  readonly record: (next: ProposalDecision) => Promise<string | null>;
  /**
   * Starts the approval HQ carries out, under the conversation's project; null once HQ took it,
   * else why not (`makeProposalRecord`'s `approve`).
   */
  readonly approve: (
    id: string,
    effect: HqProposalApproval["effect"],
  ) => Promise<ApprovalRefusal | null>;
}

/** The operation carrying out the approval of `id`, while it runs and this tab knows it. */
export function useProposalOperationId(id: string): string | undefined {
  const drawn = useSyncExternalStore(record.subscribe, record.drawing, record.drawing);
  const decision = drawn.entry(id).decision;
  return decision?.state === "running" ? decision.operationId : undefined;
}

/**
 * One card's decision, under the project of the conversation it is in. `moved` names how the
 * operation carrying out its approval stands in navigation: while it runs, each change of it reads
 * HQ's decision again, so every tab draws the end HQ recorded. When a proposal of the
 * conversation's Mate was last decided (`mateProposalsDecidedAt`, HQ's mate-detail) moves, an
 * undecided, running or failed card reads again. Every open tab sees another person's Send or Not now
 * and any approval that HQ takes back or corrects.
 * Never on a timer: a repeated read hides a missing event and loads HQ.
 */
export function useProposalDecision(
  id: string,
  projectId: string | undefined,
  kind?: string,
  moved?: string,
): ProposalDecisionHandle {
  const at = useDecisionsAt();
  const decided = useProjection(mateProposalsDecidedAt, projectId ?? null, NOT_DECIDED_YET);
  const drawn = useSyncExternalStore(record.subscribe, record.drawing, record.drawing);
  // Asked again once an account change took back what was read.
  useEffect(() => {
    if (at !== null) void record.read(at, [id], drawn.generation);
  }, [at, id, drawn.generation]);
  const running = drawn.entry(id).decision?.state === "running";
  useEffect(() => {
    if (at !== null && running && moved !== undefined) void record.reread(at, id);
  }, [at, id, running, moved]);
  // Another person's decision, heard.
  useEffect(() => {
    if (at !== null) void record.heard(at, id, decided);
  }, [at, id, decided]);
  const approve = useCallback(
    async (
      operationId: string,
      effect: HqProposalApproval["effect"],
    ): Promise<ApprovalRefusal | null> =>
      at === null || projectId === undefined
        ? { words: HQ_DID_NOT_KEEP }
        : record.approve(at, id, { id: operationId, projectId, effect }),
    [at, id, projectId],
  );
  const readAgain = useCallback(() => {
    if (at !== null && drawn.generation === record.drawing().generation) void record.reread(at, id);
  }, [at, id, drawn.generation]);
  const write = useCallback(
    async (next: ProposalDecision) =>
      at === null || projectId === undefined
        ? HQ_DID_NOT_KEEP
        : record.record(at, id, projectId, next, kind),
    [at, id, projectId, kind],
  );
  return {
    ...drawn.entry(id),
    unreachable: at === null || projectId === undefined,
    readAgain,
    record: write,
    approve,
  };
}
