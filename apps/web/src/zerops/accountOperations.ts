/**
 * The account's operation coordinator. A verb submits an intent here and reads its progress
 * through the store. Each operation kind names the executor that takes it.
 */
import {
  PRESS_UNCONFIRMED,
  actState,
  shownHqNavigationAtom,
  isChangePress,
  asProjectPress,
  isProjectPress,
  projectPressId,
  projectRecordOf,
  addressWriteMade,
  isSeenRelease,
  creationSteps,
  makeOperations,
  readsOfState,
  recordedEnvironment,
  projectProcesses,
  restartsBefore,
  restartsOfRunning,
  runToEnd,
  followedStartsOf,
  serviceRestartsOf,
  serviceRestartsRead,
  serviceRestartsShown,
  type RestartedService,
  type ServiceRestartsRead,
  type RunToEnd,
  operationEnd,
  operationProgress,
  operationResult,
  waitForOperationApplied,
  repositoryPress,
  letTaskPressGo,
  taskWritesShown,
  returnTaskPress,
  type RepositoryPressRead,
  type SavedPress,
  type ActEnd,
  type ActState,
  type AccountStore,
  type CreationRead,
  type HqGitCandidateIntent,
  type OperationEnd,
  type OperationExecutor,
  type OperationProgress,
  type Operations,
  type makeHqExecutor,
  type makeZeropsExecutor,
} from "@t3tools/client-runtime/data";
import type { HqChatLink } from "@t3tools/shared/hqChatLinks";
import type { HqAssistantConnected } from "@t3tools/shared/hqAssistants";
import type { HqAccessChange, HqOperation } from "@t3tools/client-runtime/zerops/hq";
import type { HqRemoteProbe } from "@t3tools/shared/hqChanges";
import * as Effect from "effect/Effect";
import { ZeropsApiError } from "@t3tools/client-runtime/zerops/errors";
import { Atom, type AtomRegistry } from "effect/reactivity";
import { createContext, useContext } from "react";

import { randomUUID } from "~/lib/utils";

import { observePresses, pressSubject, type PressView } from "./pressWindow";
import { currentAccountEpoch } from "./accountLifetime";
import { keepTaskPresses } from "./taskPressPort";
import { pressAttemptFor, type PressAttempt } from "./pressAttempt";

/**
 * What a person presses: an intent, or one built around its request id where the intent carries
 * the id HQ keeps for it (a project's start).
 */
export type PressIntent = OperationIntent | ((requestId: string) => OperationIntent);

type OperationIntent = Parameters<Operations["submit"]>[0];

const PRODUCTION_HELD = "Another release or roll back isn't confirmed yet. Try again once it is.";

/** Whether the held press is this one: a release and a roll back also by the version they name. */
const samePress = (held: SavedPress, body: OperationIntent) =>
  held.kind === body.kind &&
  ("link" in held || ("tag" in held && "tag" in body && held.tag === body.tag));

/** How long until a project's processes that could not be read are asked for again. */
const PROCESSES_AGAIN_MS = [10_000, 60_000, 300_000];

/** One change a press acts on, in its organization. */
interface PressedChange {
  readonly orgId: string;
  readonly link: { readonly appId: string; readonly number: number };
}

/** The last press on a change (`lastChangePressOf`). */
export interface ChangePressed {
  readonly requestId: string;
  readonly kind: OperationIntent["kind"];
  readonly view?: PressView;
  readonly recovered?: boolean;
}

/** What an owner answered a press, or a submit: where it stands and what it said of its end. */
interface PressAnswer {
  readonly recovered?: true;
  readonly requestId: string;
  /** The operation HQ runs a project's press as: an earlier one's where this was the same press. */
  readonly operationId?: string;
  readonly progress: OperationProgress;
  /** What the owner said of how it ended, once it has; `null` before. */
  readonly evidence: string | null;
}

export interface AccountOperationExecutors {
  readonly hq: OperationExecutor &
    Pick<
      ReturnType<typeof makeHqExecutor>,
      "sendBaseRepair" | "reportAddressChange" | "submitGitCandidate" | "submitChatLink"
    >;
  readonly zerops: OperationExecutor &
    Pick<ReturnType<typeof makeZeropsExecutor>, "readProcessesAfresh">;
}

export interface AccountOperations {
  readonly observePresses: (orgId: string, address: string) => () => void;
  readonly onPressAnswer: (change: PressedChange, hear: (message: string) => void) => () => void;
  readonly sendBaseRepair: AccountOperationExecutors["hq"]["sendBaseRepair"];
  /** Records and sends one intent; resolves with where it stands once its owner has answered. */
  readonly submit: (
    intent: Parameters<Operations["submit"]>[0],
    requestId?: string,
  ) => Promise<PressAnswer>;
  /**
   * The request id a press of this intent goes under, keyed by the account epoch and the intent:
   * one attempt per subject (its kind, organization, project or application, and repository).
   * While the held press of the same body has no known outcome (not sent yet, on its way, unsent,
   * or its answer lost) its id is reused, so a screen may read the id before it presses, and a
   * press after a lost answer asks about that request and never starts a second one; any other
   * body, or a press HQ answered, is a new id held from here on (`pressAttemptFor`).
   */
  readonly pressId: (intent: PressIntent) => { readonly requestId: string };
  /**
   * A person's press of one intent under its `pressId`: sent, or asked about again — and sent
   * again where the owner's answer or facts show it never arrived.
   */
  readonly press: (intent: PressIntent) => Promise<PressAnswer>;
  /**
   * Where the last press on this intent's subject stands, whatever its body; `null` before any.
   * It is the owner's reading (`repositoryPress`), so no row keeps its own idea of "working".
   */
  readonly progressOf: (intent: PressIntent) => Atom.Atom<RepositoryPressRead | null>;
  /**
   * Where the last press of this very intent stands (`actState`, ending as `end` says, once the
   * account holds what HQ's answer names by default); `null` before one, or where its subject's
   * last press was of another body (another operation's Continue in the same application). Every
   * surface pressing it draws this one state: none keeps a "working" of its own.
   */
  readonly actOf: (intent: PressIntent, end?: ActEnd) => Atom.Atom<ActState | null>;
  /**
   * The last press on one change (`pressId`'s, of any kind, whatever its body and wherever it was
   * made): its request id and its kind; `null` before any. Every surface of the change follows
   * the same press by it, so a press made on one holds it on all.
   */
  readonly lastChangePressOf: (change: PressedChange) => Atom.Atom<ChangePressed | null>;
  /**
   * Asks the owner again after a lost answer — by its facts where it keeps no ids: never a send.
   * What it cannot tell yet stays uncertain.
   */
  readonly askAgain: (requestId: string) => Promise<void>;
  /** The person lets go of what an operation stopped on: no surface says it again. */
  readonly dismiss: (requestId: string) => void;
  /**
   * Waits for the deliveries HQ named in the receipt: unconfirmed once they can no longer arrive
   * (`waitForOperationApplied`), never on a clock.
   */
  readonly untilApplied: (requestId: string) => ReturnType<typeof waitForOperationApplied>;
  /** Resolves once the operation is final for now, or can no longer be followed (`operationEnd`). */
  readonly untilEnd: (requestId: string, orgId: string) => Promise<NonNullable<OperationEnd>>;
  /** Runs one intent to its end: its owner's result, or what stopped it (`runToEnd`). */
  readonly run: RunToEnd;
  /** Candidate plaintext goes directly to the executor, never the recorded intent. */
  readonly runGitCandidate?: (
    intent: HqGitCandidateIntent,
    token: string,
  ) => Promise<HqRemoteProbe>;
  /**
   * Takes a chat account link in the organization: its one-time code goes to the executor beside
   * the intent, never into the recorded intent. Resolves once HQ has answered: where it stands, and
   * the link HQ made where it did.
   */
  readonly takeChatLink: (
    orgId: string,
    code: string,
  ) => Promise<{ readonly progress: OperationProgress; readonly link: HqChatLink | undefined }>;
  /**
   * Lets an app in from its approval page. Resolves once HQ has answered: where it stands, and
   * where the page goes next where HQ took it.
   */
  readonly connectAssistant: (intent: {
    readonly orgId: string;
    readonly request: string;
    readonly mayAsk: boolean;
  }) => Promise<{
    readonly progress: OperationProgress;
    readonly connected: HqAssistantConnected | undefined;
  }>;
  readonly readProgress: (requestId: string) => OperationProgress;
  /**
   * The environment HQ's navigation records for a project attached to `appId`, once it does:
   * its name, and whether HQ holds a key that works. Rejects with what stops the wait.
   */
  readonly untilEnvironment: (
    orgId: string,
    appId: string,
    projectId: string,
  ) => Promise<{ readonly name: string; readonly keyed: boolean }>;
  /**
   * The restarts Zerops lists on the project now: what a vault change's restarts started after
   * this are read against (`untilServiceRestarts`). Pressed before the project's history is read,
   * it waits for it, or the restarts of an earlier change would pass for this one's. The caller
   * holds the project's history.
   */
  readonly restartsListed: (orgId: string, projectId: string) => Promise<ReadonlySet<string>>;
  /**
   * Watches from a save's press whether HQ runs restarts other than `mine` on the project: its
   * values may be written only once those are over. The answer ends the watch and says so.
   */
  readonly restartsWatched: (
    orgId: string,
    projectId: string,
    mine: ReadonlySet<string>,
  ) => () => boolean;
  /**
   * How HQ's restarts `id` ended on the project, service by service, once Zerops lists each
   * service's restart after `before` or HQ's navigation no longer shows them: they run on at HQ
   * whether this waits or not. `behind` another save's restarts (`restartsWatched`), or once
   * navigation shows such, only its own count. Their start is let go with it. The caller holds the
   * project's history. If the history read times out or retries run out, the result is unknown.
   */
  readonly untilServiceRestarts: <Service extends RestartedService>(
    orgId: string,
    projectId: string,
    id: string,
    services: ReadonlyArray<Service>,
    before: ReadonlySet<string>,
    behind: boolean,
  ) => Promise<ServiceRestartsRead<Service> | "unknown">;
  /** HQ's restarts as the mark `requestId` that their values are written found them. */
  readonly restartsMarked: (requestId: string) => HqOperation | undefined;
  /** Where a creation's steps stand now, read off their operations (`creationSteps`). */
  readonly readCreation: (orgId: string, creationId: string) => CreationRead;
}

/** What an HQ write says where its effect can no longer be followed in HQ's navigation. */
export const HQ_UNFOLLOWED = "No answer. It may have gone through anyway.";

/** What a wait on HQ's navigation says once HQ's link observes nothing more. */
const HQ_UNOBSERVED = "No answer.";

export function accountOperations(
  store: AccountStore,
  registry: AtomRegistry.AtomRegistry,
  executors: AccountOperationExecutors,
): AccountOperations {
  const hqExecutor = executors.hq;
  let windowPresses: ReturnType<typeof observePresses> | undefined;
  const surfaces = new Map<string, Set<(message: string) => void>>();
  const inactive = AbortSignal.abort();
  const operations = makeOperations({
    pressSignal: (orgId) => (windowPresses?.orgId === orgId ? windowPresses.signal : inactive),
    onPress: (press, event) => windowPresses?.receive(press, event),
    store,
    executors,
    makeId: randomUUID,
  });
  const runStep = runToEnd({ operations, store, registry });
  const heldProject = (intent: OperationIntent) =>
    isProjectPress(intent) && windowPresses?.orgId === intent.orgId
      ? windowPresses.heldProject(intent)
      : undefined;
  /**
   * How a project's press goes on past an earlier one on the same thing: under the earlier one's
   * ID where it is the same request, so HQ runs it once; after it, where it was another; and not
   * at all while HQ has not answered that other one.
   */
  const pastHeld = async <Intent extends OperationIntent>(
    intent: Intent,
  ): Promise<
    | { readonly intent: Intent; readonly recordId?: string }
    | { readonly intent?: undefined; readonly recordId?: undefined; readonly heldId: string }
  > => {
    for (;;) {
      const held = heldProject(intent);
      const pane = windowPresses;
      if (held === undefined || pane === undefined || !isProjectPress(intent)) return { intent };
      const { requestId } = held.press;
      if (held.same) {
        const recordId = projectRecordOf(store.state().operations, held.press);
        const same = asProjectPress(intent, requestId);
        if (recordId === undefined) return { intent: same };
        await pane.answered(requestId);
        return { intent: same, recordId };
      }
      if (!(await pane.answered(requestId))) return { heldId: requestId };
    }
  };
  const runNow: RunToEnd = (intent, options) =>
    options.requestId === undefined
      ? runStep(intent, options)
      : Effect.runPromise(operations.retry(options.requestId)).then(() => runStep(intent, options));
  const run: RunToEnd = async (intent, options) => {
    if (!isProjectPress(intent)) return runNow(intent, options);
    const past = heldProject(intent) === undefined ? { intent } : await pastHeld(intent);
    if (past.intent === undefined) throw new ZeropsApiError(PRESS_UNCONFIRMED, "uncertain");
    const requestId = past.recordId ?? options.requestId ?? randomUUID();
    const step = { ...options, requestId };
    try {
      return await (past.recordId === undefined
        ? runNow(past.intent, step)
        : runStep(past.intent, step));
    } catch (cause) {
      throw stageOf(requestId) === "uncertain"
        ? new ZeropsApiError(PRESS_UNCONFIRMED, "uncertain")
        : cause;
    }
  };
  const untilKnown = <T>(atom: Atom.Atom<T | null>) =>
    new Promise<T>((resolve) => {
      const end = registry.get(atom);
      if (end !== null) return resolve(end);
      const cancel = registry.subscribe(atom, (next) => {
        if (next === null) return;
        cancel();
        detach();
        resolve(next);
      });
      const detach = store.onClose(cancel);
    });
  const untilEnvironment: AccountOperations["untilEnvironment"] = (orgId, appId, projectId) =>
    new Promise((resolve, reject) => {
      let ended = false;
      let cancel: (() => void) | undefined;
      cancel = registry.subscribe(
        store.data.project(recordedEnvironment, { orgId, appId, projectId }),
        (recorded) => {
          if (ended || recorded.kind === "waiting") return;
          ended = true;
          if (recorded.kind === "recorded") resolve({ name: recorded.name, keyed: recorded.keyed });
          else reject(new Error(HQ_UNOBSERVED));
          cancel?.();
        },
        { immediate: true },
      );
      if (ended) cancel();
    });
  const restartsListed: AccountOperations["restartsListed"] = (orgId, projectId) =>
    new Promise((resolve) => {
      const atom = store.data.project(projectProcesses, { orgId, projectId });
      const now = restartsBefore(registry.get(atom), true);
      if (now !== null) return resolve(now);
      let cancel: () => void = () => {};
      const settle = (before: ReadonlySet<string>) => {
        clearTimeout(clock);
        cancel();
        resolve(before);
      };
      // A history not read in a minute is waited for no more: only what is held is known.
      const clock = setTimeout(
        () =>
          settle(
            restartsBefore({ ...registry.get(atom), history: "failed" }, false) ??
              new Set<string>(),
          ),
        60_000,
      );
      cancel = registry.subscribe(atom, (read) => {
        const before = restartsBefore(read, false);
        if (before !== null) settle(before);
      });
    });
  const restartsWatched: AccountOperations["restartsWatched"] = (orgId, projectId, mine) => {
    let another = false;
    const cancel = registry.subscribe(
      store.data.project(serviceRestartsOf, { orgId, projectId }),
      (open) => {
        if (open !== undefined && !mine.has(open.id)) another = true;
      },
      { immediate: true },
    );
    return () => {
      cancel();
      return another;
    };
  };
  const untilServiceRestarts: AccountOperations["untilServiceRestarts"] = (
    orgId,
    projectId,
    id,
    services,
    before,
    startsBehind,
  ) =>
    new Promise((resolve) => {
      const shownAtom = store.data.project(serviceRestartsShown, { orgId, projectId, id });
      const openAtom = store.data.project(serviceRestartsOf, { orgId, projectId });
      const processesAtom = store.data.project(projectProcesses, { orgId, projectId });
      const restartsOver = () =>
        restartsBefore(
          { history: "failed", processes: registry.get(processesAtom).processes },
          false,
        ) ?? new Set<string>();
      // HQ runs another save's restarts first. Navigation may show this save's only after some of
      // them ended, so the other save's are collected while they run.
      let behind = startsBehind;
      let notMine = behind ? new Set([...before, ...restartsOver()]) : before;
      let another: { readonly id: string; readonly over: ReadonlySet<string> } | undefined;
      // Navigation may never show restarts that end at once: a minute after the start they are over.
      let late = false;
      let seen = false;
      // Zerops may push a restart a minute after it ran, so a restart it has not shown counts as not
      // done only once its processes were read again after HQ's restarts ended.
      let asked: symbol | undefined;
      let retries = 0;
      let read = false;
      let again: ReturnType<typeof setTimeout> | undefined;
      let ended = false;
      const cancels: Array<() => void> = [];
      const finish: typeof resolve = (said) => {
        ended = true;
        for (const cancel of cancels) cancel();
        clearTimeout(clock);
        clearTimeout(again);
        for (const requestId of followedStartsOf(readsOfState(store.state()), {
          orgId,
          projectId,
          id,
        }))
          store.dispatch({ kind: "operation-dismissed", requestId });
        resolve(said);
      };
      const check = () => {
        if (ended) return;
        const shown = registry.get(shownAtom);
        const open = registry.get(openAtom);
        if (shown === "shown" || (!seen && open !== undefined)) {
          clearTimeout(again);
          retries = 0;
          asked = undefined;
          read = false;
        }
        if (shown === "shown") {
          seen = true;
        } else if (!seen && open !== undefined) {
          behind = true;
          if (another?.id !== open.id) another = { id: open.id, over: restartsOver() };
          const { processes } = registry.get(processesAtom);
          notMine = new Set([
            ...notMine,
            ...another.over,
            ...restartsOfRunning(processes ?? [], another.over),
          ]);
          late = false;
          clearTimeout(clock);
          clock = undefined;
        } else if ((seen || late) && !asked) {
          const request = Symbol();
          asked = request;
          again = setTimeout(() => finish("unknown"), 60_000);
          void executors.zerops.readProcessesAfresh(orgId, projectId).then((release) => {
            if (ended || asked !== request) {
              release?.();
              return;
            }
            clearTimeout(again);
            if (release === null) {
              const delay = PROCESSES_AGAIN_MS[retries++];
              if (delay === undefined) return finish("unknown");
              again = setTimeout(() => {
                asked = undefined;
                check();
              }, delay);
              return;
            }
            read = true;
            check();
            release();
          });
        } else if (clock === undefined && !seen) clock = arm();
        const said = serviceRestartsRead(
          registry.get(processesAtom).processes ?? [],
          notMine,
          readsOfState(store.state()).fact("organizationUser", orgId),
          services,
          read,
        );
        if (said.running || (behind && !read)) return;
        finish(said);
      };
      const arm = () =>
        setTimeout(() => {
          late = true;
          check();
        }, 60_000);
      let clock: ReturnType<typeof setTimeout> | undefined = arm();
      cancels.push(registry.subscribe(shownAtom, check, { immediate: true }));
      cancels.push(registry.subscribe(openAtom, check));
      cancels.push(registry.subscribe(processesAtom, check, { immediate: true }));
      if (ended) for (const cancel of cancels) cancel();
    });
  const answerOf = (requestId: string): PressAnswer => {
    // Read from the store's state, never the registry: the account may have closed meanwhile.
    const state = store.state();
    const record = state.operations.get(requestId);
    const outcome = record?.receipt?.outcome;
    const progress = operationProgress.derive(readsOfState(state), requestId);
    return {
      requestId,
      progress,
      ...(record && isProjectPress(record.intent)
        ? { operationId: projectPressId(record.intent) }
        : {}),
      evidence:
        progress.stage === "uncertain" && record && isProjectPress(record.intent)
          ? PRESS_UNCONFIRMED
          : outcome === undefined || outcome.kind === "pending"
            ? null
            : outcome.evidence,
    };
  };
  const unconfirmed = (requestId: string): PressAnswer => ({
    requestId,
    progress: { stage: "uncertain", next: "asking-owner" },
    evidence: PRESS_UNCONFIRMED,
  });
  const bodyOf = (intent: PressIntent) => (typeof intent === "function" ? intent("") : intent);
  /**
   * What a press acts on: its kind, in its organization, on its project or application, on the
   * application's repository where it names one, and on the Stage or environment of the
   * application it names, so one Stage's Update never stands in for another's. An access change
   * acts on its people, and a Continue or End on its operation, so what is chosen for one never
   * replaces a press for another.
   */
  const subjectOf = (intent: PressIntent) => {
    const body = bodyOf(intent) as OperationIntent & {
      readonly orgId?: string;
      readonly projectId?: string;
      readonly appId?: string;
      readonly repo?: string;
      readonly name?: unknown;
      readonly id?: string;
      readonly link?: { readonly appId: string; readonly number: number };
      readonly changes?: ReadonlyArray<{ readonly change: HqAccessChange }>;
    };
    return JSON.stringify([
      currentAccountEpoch(),
      body.kind,
      body.orgId ?? null,
      body.projectId ?? body.appId ?? body.link?.appId ?? null,
      ...(body.repo === undefined ? [] : [body.repo]),
      ...(body.appId !== undefined && typeof body.name === "string" ? [body.name] : []),
      // A change's press acts on that change, not on its whole application.
      ...(body.link === undefined ? [] : [body.link.number]),
      ...(body.kind === "continue-operation" || body.kind === "end-operation" ? [body.id] : []),
      ...(body.kind === "start-access-changes"
        ? [
            (body.changes ?? []).map(({ change }) =>
              change.kind === "readAccess"
                ? change.requestId
                : change.kind === "invite"
                  ? change.email
                  : change.userId,
            ),
          ]
        : []),
    ]);
  };
  const attempts = Atom.family((subject: string) =>
    Atom.make<PressAttempt | null>(null).pipe(Atom.keepAlive, Atom.withLabel(`press:${subject}`)),
  );
  const stageOf = (requestId: string) =>
    operationProgress.derive(readsOfState(store.state()), requestId).stage;
  // Open: not sent yet (its id read first), on its way or its answer lost, so a press again goes
  // under it instead of starting another. Once HQ answered (accepted, refused or done) the outcome
  // is known: a press is new.
  const open = (requestId: string) => {
    const stage = stageOf(requestId);
    return (
      stage === "unknown" ||
      stage === "submitting" ||
      stage === "unsent" ||
      stage === "uncertain" ||
      stage === "unresolved"
    );
  };
  const changeKey = (press: PressedChange | { readonly orgId: string; readonly appId: string }) =>
    JSON.stringify([currentAccountEpoch(), press.orgId, pressSubject(press)]);
  /** Releases whose press the surface it was made on answers itself, by their request ids. */
  const toldBySurface = new Set<string>();
  const changePresses = Atom.family((change: string) =>
    Atom.make<ChangePressed | null>(null).pipe(
      Atom.keepAlive,
      Atom.withLabel(`change-press:${change}`),
    ),
  );
  const heldChange = (intent: PressIntent) => {
    const body = bodyOf(intent);
    return (isChangePress(body) || body.kind === "release" || body.kind === "roll-back") &&
      body.orgId === windowPresses?.orgId
      ? windowPresses.held(pressSubject(body))
      : undefined;
  };
  const pressId: AccountOperations["pressId"] = (intent) => {
    const pending = heldChange(intent);
    if (pending) return { requestId: pending.requestId };
    const slot = attempts(subjectOf(intent));
    const held = registry.get(slot);
    const body = bodyOf(intent) as OperationIntent & Partial<PressedChange>;
    const attempt = pressAttemptFor(held, JSON.stringify(body), randomUUID, open);
    if (attempt !== held) registry.set(slot, attempt);
    // A change's press, of any kind, is the one every surface of that change follows.
    if (body.orgId !== undefined && body.link !== undefined)
      registry.set(changePresses(changeKey({ orgId: body.orgId, link: body.link })), {
        requestId: attempt.id,
        kind: body.kind,
      });
    return { requestId: attempt.id };
  };
  const progressOf = Atom.family((subject: string) =>
    Atom.make((get): RepositoryPressRead | null => {
      const attempt = get(attempts(subject));
      if (attempt === null) return null;
      const { orgId } = JSON.parse(attempt.body) as { readonly orgId?: string };
      if (orgId === undefined) return null;
      return get(store.data.project(repositoryPress, { requestId: attempt.id, orgId }));
    }),
  );
  const actOf = Atom.family((key: string) =>
    Atom.make((get): ActState | null => {
      const [subject, body, end] = JSON.parse(key) as [string, string, ActEnd];
      const attempt = get(attempts(subject));
      if (attempt === null || attempt.body !== body) return null;
      const { orgId } = JSON.parse(body) as { readonly orgId?: string };
      if (orgId === undefined) return null;
      return get(store.data.project(actState, { requestId: attempt.id, orgId, end }));
    }),
  );
  return {
    observePresses: (orgId, address) => {
      windowPresses?.close();
      const pane: ReturnType<typeof observePresses> = observePresses(
        orgId,
        address,
        store,
        async (press) => {
          await Promise.resolve();
          if (windowPresses === pane && !pane.signal.aborted)
            await Effect.runPromise(operations.resumePress(press));
        },
        (press, view, recovered) => {
          if (press.kind === "task-source") {
            // Its row reads the task's own write; the send itself recorded that already.
            if (view === null) letTaskPressGo(store, press);
            else if (view !== "sending") returnTaskPress(store, press);
            return;
          }
          registry.set(changePresses(changeKey(press)), {
            requestId: press.requestId,
            kind: press.kind,
            ...(view === null ? {} : { view }),
            ...(recovered ? { recovered: true } : {}),
          });
        },
        (press, answer) => {
          if (press.kind === "task-source") return taskWritesShown(store, press);
          if (!("link" in press)) return toldBySurface.has(press.requestId);
          const listeners = surfaces.get(changeKey(press));
          const hear = listeners && Array.from(listeners).at(-1);
          if (!hear) return false;
          hear(answer.message);
          return true;
        },
      );
      windowPresses = pane;
      keepTaskPresses(store, { orgId, onPress: pane.receive, pressSignal: () => pane.signal });
      let live = false;
      const stop = registry.subscribe(
        shownHqNavigationAtom,
        (read) => {
          const connected = read.orgId === orgId && read.link.kind === "live";
          if (connected && !live) pane.wake(true);
          live = connected;
        },
        { immediate: true },
      );
      return () => {
        stop();
        pane.close();
      };
    },
    onPressAnswer: (change, hear) => {
      const key = changeKey(change);
      const listeners = surfaces.get(key) ?? new Set();
      listeners.add(hear);
      surfaces.set(key, listeners);
      return () => {
        listeners.delete(hear);
        if (!listeners.size) surfaces.delete(key);
      };
    },
    pressId,
    lastChangePressOf: (change) => changePresses(changeKey(change)),
    press: async (intent) => {
      const before = heldChange(intent);
      // The same release another window is sending: its answer comes first, and HQ decides on this one.
      if (
        before !== undefined &&
        !("link" in before) &&
        samePress(before, bodyOf(intent)) &&
        windowPresses?.sentElsewhere(before.requestId) === true
      )
        await windowPresses.answered(before.requestId);
      const held = heldChange(intent);
      if (held) {
        // Nothing of the change can go before HQ answers for it, so the press asks.
        windowPresses?.ask(held.requestId);
        const body = bodyOf(intent);
        const attempt = registry.get(attempts(subjectOf(intent)));
        return {
          requestId: held.requestId,
          // Another press holds the change or Production: this one was not sent and can go after it. A
          // press of a change this page did not send says nothing of the version it was for, and a
          // Send back is for one.
          progress:
            samePress(held, body) &&
            (!("link" in held) ||
              (attempt?.id === held.requestId
                ? attempt.body === JSON.stringify(body)
                : body.kind !== "send-back-draft"))
              ? { stage: "uncertain", next: "asking-owner" }
              : {
                  stage: "unsent",
                  next: "send-again",
                  ...("link" in held ? {} : { reason: PRODUCTION_HELD }),
                },
          evidence: null,
        };
      }
      const { requestId } = pressId(intent);
      const released = isSeenRelease(bodyOf(intent));
      if (released) toldBySurface.add(requestId);
      if (stageOf(requestId) === "unknown") {
        const asked = typeof intent === "function" ? intent(requestId) : intent;
        const past = heldProject(asked) === undefined ? { intent: asked } : await pastHeld(asked);
        if (past.intent === undefined) return unconfirmed(past.heldId);
        if (past.recordId !== undefined) {
          // The surface follows the press that stands.
          const slot = attempts(subjectOf(intent));
          const attempt = registry.get(slot);
          if (attempt?.id === requestId) registry.set(slot, { ...attempt, id: past.recordId });
          return answerOf(past.recordId);
        }
        await Effect.runPromise(operations.submit(past.intent, requestId));
      } else {
        const asked = stageOf(requestId) === "uncertain";
        await Effect.runPromise(operations.retry(requestId));
        // Asked, the owner's facts showed it never arrived: this press sends it, once.
        if (asked && stageOf(requestId) === "unsent")
          await Effect.runPromise(operations.retry(requestId));
      }
      const body = bodyOf(intent);
      if (isChangePress(body)) {
        const shown = registry.get(changePresses(changeKey(body)));
        if (shown?.requestId === requestId && shown.recovered)
          return { ...answerOf(requestId), recovered: true };
      }
      const answer = answerOf(requestId);
      // An answer still to come finds nobody waiting for it.
      if (released && answer.progress.stage !== "refused") toldBySurface.delete(requestId);
      return answer;
    },
    progressOf: (intent) => progressOf(subjectOf(intent)),
    actOf: (intent, end = "applied") => {
      const body = bodyOf(intent);
      const act = actOf(JSON.stringify([subjectOf(intent), JSON.stringify(body), end]));
      if (!isChangePress(body)) return act;
      return Atom.make((get) => {
        const press = get(changePresses(changeKey(body)));
        if (press?.view === "unavailable")
          return { stage: "unconfirmed" as const, taken: false, next: null };
        const own = press?.recovered ? null : get(act);
        if (press?.view)
          return own?.stage === "working" ? own : { stage: "working" as const, sinceMs: null };
        return own;
      });
    },
    sendBaseRepair: hqExecutor.sendBaseRepair,
    readProgress: (requestId) => registry.get(store.data.project(operationProgress, requestId)),
    untilApplied: (requestId) => waitForOperationApplied(store, requestId),
    untilEnd: (requestId, orgId) =>
      untilKnown(store.data.project(operationEnd, { requestId, orgId })),
    untilEnvironment,
    restartsListed,
    restartsWatched,
    untilServiceRestarts,
    restartsMarked: (requestId) =>
      operationResult(store.state().operations.get(requestId), "mark-restarts-written")?.operation,
    readCreation: (orgId, creationId) =>
      registry.get(store.data.project(creationSteps, { orgId, creationId })),
    run,
    runGitCandidate: async (intent, token) => {
      const requestId = randomUUID();
      const submitted = Effect.runPromise(
        hqExecutor.submitGitCandidate(operations, requestId, intent, token),
      );
      token = "";
      await submitted;
      // The same request is already recorded: runToEnd follows it without resending.
      if (intent.kind === "probe-git-remote")
        return runStep(intent, { orgId: intent.orgId, requestId, unobserved: HQ_UNFOLLOWED });
      const result = await runStep(intent, {
        orgId: intent.orgId,
        requestId,
        unobserved: HQ_UNFOLLOWED,
      });
      return result.probe;
    },
    takeChatLink: async (orgId, code) => {
      const requestId = randomUUID();
      await Effect.runPromise(
        hqExecutor.submitChatLink(operations, requestId, { kind: "take-chat-link", orgId }, code),
      );
      const state = store.state();
      return {
        progress: operationProgress.derive(readsOfState(state), requestId),
        link: operationResult(state.operations.get(requestId), "take-chat-link"),
      };
    },
    connectAssistant: async (intent) => {
      const requestId = randomUUID();
      await Effect.runPromise(
        operations.submit({ kind: "connect-assistant", ...intent }, requestId),
      );
      const state = store.state();
      return {
        progress: operationProgress.derive(readsOfState(state), requestId),
        connected: operationResult(state.operations.get(requestId), "connect-assistant"),
      };
    },
    askAgain: (requestId) =>
      windowPresses?.ask(requestId)
        ? Promise.resolve()
        : Effect.runPromise(operations.retry(requestId)),
    dismiss: (requestId) => store.dispatch({ kind: "operation-dismissed", requestId }),
    submit: async (intent, named) => {
      const past = heldProject(intent) === undefined ? { intent } : await pastHeld(intent);
      if (past.intent === undefined) return unconfirmed(past.heldId);
      const requestId =
        past.recordId ?? (await Effect.runPromise(operations.submit(past.intent, named)));
      const answer = answerOf(requestId);
      if (
        intent.kind === "enable-subdomain-access" ||
        intent.kind === "disable-subdomain-access" ||
        intent.kind === "add-domain" ||
        intent.kind === "remove-domain"
      ) {
        const atom = store.data.project(addressWriteMade, { requestId, orgId: intent.orgId });
        void untilKnown(atom).then((made) => {
          if (made) return hqExecutor.reportAddressChange(requestId, intent);
        });
      }
      return answer;
    },
  };
}

/** The mounted account's operations, which its data mount builds over the store it owns. */
export const AccountOperationsContext = createContext<AccountOperations | null>(null);

/** The operations, where the account's data is held; `null` outside it (a harness, a test). */
export function useAccountOperationsOptional(): AccountOperations | null {
  return useContext(AccountOperationsContext);
}

export function useAccountOperations(): AccountOperations {
  const operations = useContext(AccountOperationsContext);
  if (operations === null)
    throw new Error("useAccountOperations must be used inside ZeropsAccountData.");
  return operations;
}
