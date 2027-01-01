/**
 * The creations this tab holds: what the person asked at Create or Add (`CreationAsk`), by the
 * creation's id, and where each stands — read off the operations its steps were recorded under
 * (`creationSteps`), never kept here. The ask is the person's input: held in this tab's memory
 * alone, forgotten with its account or a reload.
 */
import {
  creationsSteps,
  type CreationRead,
  type CreationStepRead,
  type SharedBirthState,
} from "@t3tools/client-runtime/data";
import type { HqEndpoint } from "@t3tools/client-runtime/zerops/hq";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { noticeDoor } from "~/lib/notices";
import { randomUUID } from "~/lib/utils";

import { onAccountLifetimeClose } from "./accountLifetime";
import { useAccountOperationsOptional } from "./accountOperations";
import { useNewMateDialog } from "./newMate";
import { letGoOfCreation } from "./letGoOfCreation";
import { menuCreations } from "./menuCreations";
import {
  creationEnds,
  creationOf,
  creationRefusalKept,
  creationRunId,
  creationsHqAnswers,
  refusedAddBirth,
  type CreationAsk,
  type NewProjectAsk,
  type NewProjectBirth,
} from "./newProjectBirth";
import { useSharedBirthState } from "./sharedBirths";
import { useProjection } from "./ZeropsAccountData";

interface CreationAsksState {
  readonly asks: Readonly<Record<string, CreationAsk>>;
}

const useCreationAsks = create<CreationAsksState>(() => ({ asks: {} }));

/** How each creation is run, by its id: from the press, and again on the person's *Try again*. */
const runners = new Map<string, (held: CreationAsk) => void>();

// What this tab was asked lives in its memory alone: a reload, or another account, starts with none.
onAccountLifetimeClose(() => {
  runners.clear();
  useCreationAsks.setState({ asks: {} });
});

/**
 * Create or Add was pressed: the ask is held from now, by the creation's id — where its view is
 * (`newProjectView`) — and run.
 */
export function beginCreation(input: {
  readonly ask: NewProjectAsk;
  /** The official HQ held by the account. */
  readonly hq: HqEndpoint;
  /** Wall ms. */
  readonly now: number;
  readonly run: (held: CreationAsk) => void;
}): void {
  const held: CreationAsk = {
    ask: input.ask,
    startedAt: input.now,
    hq: input.hq,
    presses: 1,
    refusedHere: null,
  };
  useCreationAsks.setState((state) => ({ asks: { ...state.asks, [input.ask.birthId]: held } }));
  runners.set(input.ask.birthId, input.run);
  input.run(held);
}

/**
 * *Try again* on a creation a step stopped for certain: a New project resumes from that step, with
 * the same project; an Add sends its same Create, under its birth id, as its next press. One the
 * platform may have taken is never tried again: it could be made twice. One HQ refused for good
 * under its birth id is asked for under a new one, which it answers with; its view is there.
 */
export function tryCreationAgain(creation: NewProjectBirth): string | undefined {
  if (creation.failed === null || creation.failed.uncertain) return undefined;
  const run = runners.get(creation.birthId);
  if (creationRefusalKept(creation.failed)) {
    const refused = readCreationAsk(creation.birthId);
    if (run === undefined || refused === undefined) return undefined;
    const birthId = randomUUID();
    const held: CreationAsk = {
      ...refused,
      ask: { ...refused.ask, birthId },
      presses: 1,
      refusedHere: null,
    };
    dismissCreation(creation.birthId);
    useCreationAsks.setState((state) => ({ asks: { ...state.asks, [birthId]: held } }));
    runners.set(birthId, run);
    run(held);
    return birthId;
  }
  const held =
    creation.adds === undefined
      ? readCreationAsk(creation.birthId)
      : pressAddAgain(creation.birthId);
  if (run !== undefined && held !== undefined) run(held);
  return undefined;
}

/** The ask this tab holds by the creation's id. */
function readCreationAsk(birthId: string): CreationAsk | undefined {
  return useCreationAsks.getState().asks[birthId];
}

function patchAsk(
  birthId: string,
  patch: (held: CreationAsk) => CreationAsk,
): CreationAsk | undefined {
  const held = readCreationAsk(birthId);
  if (held === undefined) return undefined;
  const next = patch(held);
  useCreationAsks.setState((state) => ({ asks: { ...state.asks, [birthId]: next } }));
  return next;
}

/** *Dismiss*: the creation is let go of, and its row leaves the menu. */
export function dismissCreation(birthId: string): void {
  runners.delete(birthId);
  useCreationAsks.setState((state) => {
    if (state.asks[birthId] === undefined) return state;
    const { [birthId]: _gone, ...rest } = state.asks;
    return { asks: rest };
  });
}

/**
 * Release this tab's Create, Add or Chief setup once HQ's birth, which runs its project step, has
 * answered (`creationsHqAnswers`): HQ's birth, or the Mate it ended in, alone then states it.
 */
function releaseHqAnsweredCreations(births: SharedBirthState): void {
  for (const birthId of creationsHqAnswers(births))
    if (readCreationAsk(birthId) !== undefined) dismissCreation(birthId);
}

/** Lets go of this tab's creations once HQ's births answer for them, run once at the root. */
export function useReleaseHqAnsweredCreations(): void {
  const births = useSharedBirthState();
  useEffect(() => {
    releaseHqAnsweredCreations(births);
  }, [births]);
}

/** *Start over*: an Add refused for certain (`creationEnds`) is let go of, and asked for again, prefilled. */
function startAddOver(creation: NewProjectBirth): void {
  const startOver = creationEnds(creation)?.startOver;
  if (startOver == null) return;
  dismissCreation(creation.birthId);
  useNewMateDialog.getState().ask(startOver.groupId, startOver.again);
}

/**
 * *Dismiss* and *Start over* as a stopped creation's surfaces offer them: each lets go of the HQ
 * birth an Add refused for certain recorded (`refusedAddBirth`), so Add pressed again leaves no
 * second row (`letGoOfCreation`). What HQ did not do is said in a notice.
 */
export function useCreationEnds(): {
  readonly dismiss: (creation: NewProjectBirth) => void;
  readonly startOver: (creation: NewProjectBirth) => void;
} {
  const operations = useAccountOperationsOptional();
  return useMemo(() => {
    const asked = new Set<string>();
    const release = (creation: NewProjectBirth, go: () => void) => {
      const birth = refusedAddBirth(creation);
      if (birth === null || operations === null) return go();
      const { birthId, organizationId: orgId } = creation;
      if (asked.has(birthId)) return;
      asked.add(birthId);
      void letGoOfCreation({
        send: () => operations.submit({ kind: "delete-birth", orgId, ...birth, id: randomUUID() }),
        say: (description) =>
          noticeDoor.add({ type: "error", title: "The setup is still there", description }),
        go,
      }).then(() => asked.delete(birthId));
    };
    return {
      dismiss: (creation) => release(creation, () => dismissCreation(creation.birthId)),
      startOver: (creation) => release(creation, () => startAddOver(creation)),
    };
  }, [operations]);
}

/** An Add pressed whole again, under its next press's id (`creationRunId`). */
function pressAddAgain(birthId: string): CreationAsk | undefined {
  return patchAsk(birthId, (held) => ({ ...held, presses: held.presses + 1, refusedHere: null }));
}

/** This tab refused an Add's press before it sent anything: why. */
export function refuseAddHere(birthId: string, reason: string): void {
  patchAsk(birthId, (held) => ({ ...held, refusedHere: reason }));
}

const NOT_SENT: CreationStepRead = { state: "not-sent", attempt: 0 };
/** A creation no operation of has been recorded yet, as outside an account. */
const UNSENT_READ: CreationRead = {
  steps: { app: NOT_SENT, birth: NOT_SENT },
  appId: null,
  birthId: null,
};
const NO_READS = Atom.make<ReadonlyArray<CreationRead>>([]);

/** Every creation this tab holds, as its surfaces draw it, in the order it was asked. */
function useHeldCreations(): ReadonlyArray<NewProjectBirth> {
  const asks = useCreationAsks((state) => state.asks);
  const held = useMemo(() => Object.values(asks), [asks]);
  const keys = useMemo(
    () => held.map((each) => ({ orgId: each.ask.organizationId, creationId: creationRunId(each) })),
    [held],
  );
  const reads = useProjection(creationsSteps, keys, NO_READS);
  return useMemo(
    () => held.map((each, index) => creationOf(each, reads[index] ?? UNSENT_READ)),
    [held, reads],
  );
}

/** Whether this tab holds any creation it was asked for: a door leaves such a Mate to its page. */
export function creationsHeld(): boolean {
  return Object.keys(useCreationAsks.getState().asks).length > 0;
}

export function useCreations(): ReadonlyArray<NewProjectBirth> {
  const held = useHeldCreations();
  return useMemo(() => menuCreations(held), [held]);
}

/** The creation this tab holds by its id, as its surfaces draw it. */
export function useCreation(birthId: string): NewProjectBirth | undefined {
  const creations = useHeldCreations();
  return useMemo(
    () => creations.find((creation) => creation.birthId === birthId),
    [birthId, creations],
  );
}
