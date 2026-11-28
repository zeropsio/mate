/** An engine conversation's records held in an account, drawn as the thread the view reads. */
import type {
  ConversationHeader,
  ConversationRow,
  Item,
  OrchestrationThread,
  OrchestrationThreadShell,
  Request,
  RunRecord,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { ENGINE_LIVE_POLICY, makeEngineLiveText } from "../engineLive.ts";
import type { MateEngineHost } from "../engineHost.ts";

import {
  engineConversationId,
  engineConversationScopes,
  engineFactId,
  engineRowsScope,
  type EngineConversationKey,
  type EngineSpanValue,
} from "../families/mateEngine.ts";
import type { EnvironmentShellState } from "../adapters/mateShellReplay.ts";
import { emptyAccount } from "../model.ts";
import {
  engineCardPagingOf,
  engineHeldTurns,
  engineRows,
  engineRunCards,
  engineThread,
  overlayEngineShell,
  type EngineCardPaging,
} from "../projections/mateEngine.ts";
import { reduceAccount, type Row } from "../reducer.ts";
import { readsOfState, type Projection, type ProjectionReads } from "../store.ts";
import { engineHeader } from "./mateEngine.ts";

const revision = (environmentId: string, seq: number) => ({
  kind: "mate-conversation" as const,
  environmentId,
  epoch: 1,
  seq,
});

/** A conversation's records as an account holds them. */
export interface EngineRecords {
  readonly runs: ReadonlyArray<RunRecord>;
  readonly row?: ConversationRow;
  readonly items: ReadonlyArray<Item>;
  readonly requests?: ReadonlyArray<Request>;
  /** What the conversation's header says beyond its runs, such as the access a person set. */
  readonly header?: Partial<ConversationHeader>;
  /** The stretches held of runs not read whole. */
  readonly spans?: ReadonlyArray<Omit<EngineSpanValue, "environmentId" | "conversationId">>;
}

/** The thread a conversation's runs and items draw as, once an account holds them. */
export function engineThreadOfRecords(
  key: EngineConversationKey,
  records: EngineRecords,
): OrchestrationThread | null {
  return Option.getOrNull(engineThread.derive(engineReadsOfRecords(key, records), key).data);
}

/**
 * The thread shell a Mate's V1 shell thread reads as once the account holds the conversation's
 * records and its row (`records.row`): the engine's word laid over V1's.
 */
export function engineShellThreadOfRecords(
  key: EngineConversationKey,
  records: EngineRecords & { readonly row: ConversationRow },
  v1: OrchestrationThreadShell,
): OrchestrationThreadShell | null {
  const shell = engineShellOfRecords(key, records, {
    status: "live",
    error: Option.none(),
    snapshot: Option.some({
      snapshotSequence: 1,
      projects: [],
      threads: [v1],
      updatedAt: v1.updatedAt,
    }),
  } as unknown as EnvironmentShellState);
  return Option.getOrNull(shell.snapshot)?.threads.find((thread) => thread.id === v1.id) ?? null;
}

/** A Mate's shell, including engine-only conversations, over the account's records. */
export function engineShellOfRecords(
  key: EngineConversationKey,
  records: EngineRecords & { readonly row: ConversationRow },
  shell: EnvironmentShellState,
): EnvironmentShellState {
  const read = engineReadsOfRecords(key, records);
  return overlayEngineShell(
    shell,
    engineRows.derive(read, key.environmentId),
    engineHeldTurns.derive(read, key.environmentId),
  );
}

/** What the cards of a conversation's records not held whole count and hold. */
export function engineCardPagingOfRecords(
  key: EngineConversationKey,
  records: EngineRecords,
): Readonly<Record<string, EngineCardPaging>> {
  return engineCardPagingOf(engineReadsOfRecords(key, records), key);
}

export function engineRunCardsOfRecords(key: EngineConversationKey, records: EngineRecords) {
  return engineRunCards.derive(engineReadsOfRecords(key, records), key);
}

/**
 * The account's engine host as a view reads it, over one conversation's records: each projection
 * derived from them once, nothing live, nothing read further. For the design harness's flows.
 */
export function engineHostOfRecords(
  key: EngineConversationKey,
  records: EngineRecords,
): MateEngineHost {
  const read = engineReadsOfRecords(key, records);
  const projected = new Map<string, Atom.Atom<unknown>>();
  const project = <Key, Value>(projection: Projection<Key, Value>, at: Key): Atom.Atom<Value> => {
    const id = `${projection.name}:${projection.keyOf(at)}`;
    const known = projected.get(id);
    if (known !== undefined) return known as Atom.Atom<Value>;
    const atom = Atom.make(projection.derive(read, at));
    projected.set(id, atom);
    return atom;
  };
  return {
    store: { data: { project } },
    live: makeEngineLiveText({
      policy: ENGINE_LIVE_POLICY,
      setTimer: () => null,
      clearTimer: () => {},
    }),
    conversations: { readRunPage: () => {} },
    pages: { recordHeight: () => {} },
    close: () => {},
  } as unknown as MateEngineHost;
}

function engineReadsOfRecords(key: EngineConversationKey, records: EngineRecords): ProjectionReads {
  const environmentId = key.environmentId;
  const active = records.runs.findLast((run) => run.turnState === "running");
  const latest = active ?? records.runs.findLast((run) => run.state === "ended");
  const rows: Row[] = [
    {
      family: "mateEngineConversation",
      id: engineConversationId(key),
      value: {
        environmentId,
        header: engineHeader(key.conversationId, {
          activeRunId: active?.id ?? null,
          latestRunId: latest?.id ?? null,
          runStatus:
            active !== undefined ? "running" : latest?.turnState === "error" ? "error" : "ready",
          ...records.header,
        }),
        window: { oldestOrdinal: 1, earlier: false },
      },
      revision: revision(environmentId, 1_000_000),
    },
    ...(records.row === undefined
      ? []
      : [
          {
            family: "mateEngineRow" as const,
            id: engineFactId(environmentId, key.conversationId),
            value: { ...records.row, environmentId },
            revision: revision(environmentId, records.row.revision.seq),
          },
        ]),
    ...records.runs.map((run): Row => ({
      family: "mateEngineRun",
      id: engineFactId(environmentId, run.id),
      value: { ...run, environmentId },
      revision: revision(environmentId, run.rev),
    })),
    ...records.items.map((item): Row => ({
      family: "mateEngineItem",
      id: engineFactId(environmentId, item.id),
      value: { ...item, environmentId },
      revision: revision(environmentId, item.rev),
    })),
    ...(records.requests ?? []).map((request): Row => ({
      family: "mateEngineRequest",
      id: engineFactId(environmentId, request.id),
      value: { ...request, environmentId },
      revision: revision(environmentId, request.rev),
    })),
    ...(records.spans ?? []).map((span, n): Row => ({
      family: "mateEngineSpan",
      id: engineFactId(environmentId, span.runId),
      value: { ...span, environmentId, conversationId: key.conversationId },
      revision: { kind: "mate-link", sequence: n + 1 },
    })),
  ];
  // A view holds the conversation: its scopes are demanded, so its records are observed.
  const held = Object.values(engineConversationScopes(key)).reduce(
    (account, scope) =>
      reduceAccount(account, {
        kind: "stream",
        key: scope,
        now: 0,
        event: { kind: "demand", demanded: true },
      }).state,
    emptyAccount,
  );
  const { state } = reduceAccount(held, {
    kind: "delivery",
    via: "mate-direct",
    scopes: [
      ...Object.values(engineConversationScopes(key)),
      ...(records.row === undefined ? [] : [engineRowsScope(environmentId)]),
    ].map((scope) => ({
      scope,
      generation: 0,
    })),
    reset: true,
    partial: true,
    rows,
    removals: [],
  });
  return readsOfState(state);
}
