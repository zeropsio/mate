/**
 * A value the Mate asked the person for: its card in the conversation where the Mate's
 * `zerops_env action=request` call stands, answered there. It reads the engine's record of the ask (open, saved, declined: who and when)
 * and its project's vault, held while the card is drawn so it reads with the Vault panel closed. Save to vault writes the value as the person's vault write, then answers the ask saved
 * (only the outcome reaches the engine); Not now answers it declined. A secret asked for in the
 * application's stage or production (`zerops_propose_env secret=true`) is the same ask in that
 * project, its vault read and written with the person's own access there. Either way the running
 * services that read the value are restarted: by HQ's `service_restarts`, started before the write
 * and telling the Mate how they ended, where the Mate reads that (`vaultRestartedTold`), else by
 * this card before it tells the engine saved, HQ told only what stage or production was given; a
 * value for the Mate's own vault, which no service reads, restarts none. Nothing the person
 * said is kept here: a press under way, how its write ended and its refusal are all this tab holds.
 */
import {
  NOT_READ_VAULT,
  type VaultAskActivityPayload,
  type VaultScopeRef,
  type VaultView,
  projectOperator,
  vaultAtom,
  vaultRestarts,
} from "@t3tools/client-runtime/data";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";

import { useThreadDetail } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { useAnsweredAt } from "../../ask/answeredAt";
import { useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import {
  untoldWords,
  type VaultNotSaved,
  useRestartAskAtHq,
  useRestartReadersAtHq,
  useVaultAskRestartsAtHq,
  useVaultRestartsOpen,
} from "~/zerops/vaultRestartsAtHq";
import { useVaultWriter } from "./VaultPanelContainer";
import { type NotRestarted, restartInTurn } from "./readerRestarts";
import { refusalWords } from "./vault.logic";
import { useGivenHere } from "./useGivenHere";
import { VaultAsk } from "./VaultAsk";
import {
  type VaultAsk as VaultAskModel,
  type VaultAskPress,
  engineVaultAskFor,
  vaultAskOf,
  vaultAskIsMates,
  vaultAskState,
  vaultAskView,
} from "./vaultRequest.logic";
import { failureWords } from "@t3tools/shared/failureWords";

const UNREAD = Atom.make(NOT_READ_VAULT);
const UNDECIDED = Atom.make<boolean | undefined>(undefined);

/**
 * The answer's word on readers a reload left unrestarted, within the contract: the first by its
 * hostname, the rest in the reason.
 */
function notRestartedYet(
  services: ReadonlyArray<{ readonly hostname: string }>,
): NotRestarted | undefined {
  const [first, ...rest] = services.map((service) => service.hostname);
  if (first === undefined) return undefined;
  const reason =
    rest.length === 0 ? "not restarted yet" : `not restarted yet, nor ${rest.join(", ")}`;
  return { hostname: first.slice(0, 64), reason: reason.slice(0, 280) };
}

/** Where the asked value goes in the vault it reads: Shared, or its service's own. */
function askScopeRef(view: VaultView, ask: VaultAskModel): VaultScopeRef | null {
  if (ask.scope.kind === "shared") return { kind: "shared" };
  const hostname = ask.scope.hostname;
  return view.scopes.find((scope) => scope.hostname === hostname)?.ref ?? null;
}

type Activities = Parameters<typeof engineVaultAskFor>[0];
const activitiesOf = (detail: { readonly activities?: unknown } | null): Activities =>
  detail?.activities as Activities;

/** The ask a home draws: the engine's request and record, and the ask as the card words it. */
interface RecordedAsk {
  readonly requestId: string;
  readonly ask: VaultAskModel;
  readonly record: Pick<VaultAskActivityPayload, "state" | "answer">;
}

/**
 * The card where the Mate asked, for an operation that asks for a value. Without the engine's
 * record of it (a conversation from before the engine recorded asks), the operation reads as it
 * did: `fallback`. Until the conversation is read, neither shows.
 */
export function VaultRequestCardContainer({
  operation,
  environmentId,
  threadRef,
  fallback,
}: {
  readonly operation: ZeropsOperation;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly fallback: ReactNode;
}) {
  const ask = useMemo(() => vaultAskOf(operation), [operation]);
  // `undefined` until the conversation is read: whether the engine holds a record is not known.
  const record = useThreadDetail(
    threadRef,
    useCallback(
      (detail: { readonly activities?: unknown } | null) =>
        detail === null
          ? undefined
          : ask === null
            ? null
            : engineVaultAskFor(activitiesOf(detail), ask),
      [ask],
    ),
  );
  // Neither card is drawn before it is known which one stands: the operation's holds the room unseen.
  if (record === undefined && threadRef !== null)
    return fallback === null ? null : (
      <div aria-hidden="true" className="invisible" inert>
        {fallback}
      </div>
    );
  if (
    ask === null ||
    record === null ||
    record === undefined ||
    environmentId === null ||
    threadRef === null
  )
    return fallback;
  return (
    <VaultAskHome
      asked={{ requestId: record.requestId, ask, record }}
      environmentId={environmentId}
      threadRef={threadRef}
    />
  );
}

/** One recorded ask's card: where the Mate asked, and where a list opens it (a Needs you row). */
export function VaultAskHome({
  asked,
  environmentId,
  recordNow,
  threadRef,
}: {
  readonly asked: RecordedAsk;
  /** How the ask stands once this card is drawn no more, where a list draws the next in its place. */
  readonly recordNow?: ((requestId: string) => RecordedAsk["record"] | null) | undefined;
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
}) {
  const { requestId, record } = asked;
  const home = useZeropsEnvironmentProject(environmentId);
  // The vault the value goes to: the Mate's own, or its application's stage or production.
  const elsewhere = asked.ask.environment;
  const project = useMemo(
    () =>
      home === undefined || elsewhere === undefined
        ? home
        : { orgId: home.orgId, projectId: elsewhere.projectId },
    [home, elsewhere],
  );
  const mate = useKnownMate(environmentId);
  const mateName = mate?.name ?? "This Mate";
  const projectId = project?.projectId ?? null;
  useDetailDemand("projectVariables", undefined, projectId);
  useDetailDemand("serviceVariable", undefined, projectId);
  useDetailDemand("process", "history", projectId);
  const view = useAtomValue(projectId === null ? UNREAD : vaultAtom(projectId));
  const { run, write } = useVaultWriter(project, view);
  // The running services that read the value, restarted once it is saved: those zcp named for
  // stage or production and those the vault's references say read it, once each — in the Mate's
  // own project only those whose entries reference it, since a restart stops its dev servers. A
  // value given since it was asked restarts only the readers that do not run it yet: the Vault
  // panel's save may have restarted them already.
  const askedFor = asked.ask;
  const { ask, running, deploying } = useMemo((): {
    readonly ask: VaultAskModel;
    readonly running: ReadonlyArray<string>;
    readonly deploying: ReadonlyArray<{ readonly serviceId: string; readonly hostname: string }>;
  } => {
    const { restart: _named, ...rest } = askedFor;
    const ref = askScopeRef(view, askedFor);
    if (view.status === "unread" || ref === null) return { ask: rest, running: [], deploying: [] };
    const plan = vaultRestarts(
      view,
      [{ scope: ref, write: { kind: "add", key: askedFor.key, value: "", sensitive: false } }],
      askedFor.restart ?? [],
      { byName: elsewhere !== undefined },
    );
    const state = vaultAskState(view, askedFor);
    const live = (serviceId: string) =>
      state.kind === "filled" &&
      state.held.readers.some(
        (reader) => reader.serviceId === serviceId && reader.state === "live",
      );
    const restart = plan.restart.filter((service) => !live(service.serviceId));
    return {
      ask: restart.length === 0 ? rest : { ...rest, restart },
      deploying:
        elsewhere === undefined ? [] : plan.deploying.filter((service) => !live(service.serviceId)),
      running: plan.restart
        .filter((service) => live(service.serviceId))
        .map((service) => service.hostname),
    };
  }, [askedFor, elsewhere, view]);
  // The services this card restarted, told with saved.
  const restartedHere = useRef<ReadonlyArray<string>>([]);
  // Stage or production is given only by someone who can change it.
  const operates = useProjection(
    projectOperator,
    elsewhere === undefined ? null : (project ?? null),
    UNDECIDED,
  );
  const readOnly =
    elsewhere !== undefined && operates === false
      ? `Only someone who can change ${elsewhere.name} can add it.`
      : null;
  const nameOf = usePersonNames(project?.orgId, "you");
  const answeredAt = useAnsweredAt();
  const answerVaultAsk = useMateCommand(threadEnvironment.answerVaultAsk, {
    reportFailure: false,
  });
  const [pending, setPending] = useState<VaultAskPress | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  // The value given here, for when something else closes the card.
  const { words: givenWords, typed, wrote, began, ended } = useGivenHere(asked, recordNow);
  // A stage or production service that did not restart after the save: the card can finish without it.
  const [unrestarted, setUnrestarted] = useState<NotRestarted | null>(null);

  /**
   * Tells the engine how the ask ended; `null` once it took it, else why not. The press stays
   * under way until the record says so (`vaultAskView` reads the record first). A secret saved in
   * stage or production names the project it went to, which the engine checks against the ask.
   */
  const answer = useCallback(
    async (
      outcome: "saved" | "declined" | "leftEmpty",
      notRestarted?: NotRestarted,
    ): Promise<string | null> => {
      const result = await answerVaultAsk({
        environmentId,
        input: {
          threadId: threadRef.threadId,
          requestId,
          outcome: outcome === "leftEmpty" ? "declined" : outcome,
          ...(outcome === "leftEmpty" ? { empty: true as const } : {}),
          ...(elsewhere === undefined || outcome !== "saved"
            ? {}
            : { projectId: elsewhere.projectId }),
          ...(notRestarted === undefined ? {} : { notRestarted }),
          ...(outcome === "saved"
            ? { restarted: [...new Set([...restartedHere.current, ...running])] }
            : {}),
        },
      });
      if (result._tag === "Success" || isAtomCommandInterrupted(result)) return null;
      const error = squashAtomCommandFailure(result);
      return failureWords(error, `${mateName} did not take the answer.`);
    },
    [answerVaultAsk, elsewhere, environmentId, mateName, requestId, running, threadRef.threadId],
  );
  /** The press under way moves on to its next step; what was pressed stays. */
  const stepTo = useCallback(
    (step: VaultAskPress["step"]) => setPending((under) => under && { ...under, step }),
    [],
  );
  const press = useCallback(
    async (
      pressed: VaultAskPress["pressed"],
      run: () => Promise<string | null>,
    ): Promise<boolean> => {
      began(pressed);
      setPending({
        pressed,
        step: pressed === "save" || pressed === "leaveEmpty" ? "write" : "tell",
      });
      setRefusal(null);
      const refused = await run();
      ended(refused === null);
      if (refused === null) return true;
      setPending(null);
      setRefusal(refused);
      return false;
    },
    [began, ended],
  );
  /**
   * Restarts the running services that read the value, one after another, so they run it; `null`
   * once all did, else which did not and why.
   */
  const restartReaders = useCallback(async (): Promise<NotRestarted | null> => {
    const restart = ask.restart ?? [];
    if (project === undefined || restart.length === 0) return null;
    stepTo("restart");
    const { restarted, failed } = await restartInTurn(run, project, restart);
    restartedHere.current = [
      ...new Set([...restartedHere.current, ...restarted.map((service) => service.hostname)]),
    ];
    return failed === null ? null : { hostname: failed.hostname, reason: failed.reason };
  }, [ask.restart, project, run, stepTo]);
  /** Saved, its service still on the old value: what the card says, with a way to finish without it. */
  const keepsOld = useCallback(
    (notRestarted: NotRestarted): string => {
      setUnrestarted(notRestarted);
      return `It's saved in ${elsewhere?.name ?? "the vault"}, but ${notRestarted.hostname} didn't restart: ${notRestarted.reason}`;
    },
    [elsewhere],
  );
  // HQ restarts the readers and tells the Mate how they ended (`vault-restarted`), so the answer
  // waits on no tab (Karel 12-21 #1579 R5); an older Mate is told by this card after its restarts.
  const viaHq = useVaultAskRestartsAtHq(environmentId, ask.restart?.length ?? 0, deploying.length);
  const hqStep = ask.restart?.length ? "restart" : "tell";
  const hqRestarting = useVaultRestartsOpen(project);
  const tellHq = useRestartReadersAtHq(run, project);
  const askHq = useRestartAskAtHq(run);
  const restartAtHq = useCallback(
    async (
      scope: Parameters<typeof write>[0],
      writeValue: (() => Promise<VaultNotSaved | null>) | null,
    ): Promise<string | null> => {
      if (project === undefined || home === undefined)
        return "This environment's project is not known yet.";
      setUnrestarted(null);
      const ended = await askHq(
        {
          orgId: project.orgId,
          projectId: project.projectId,
          mateProjectId: home.projectId,
          conversationId: threadRef.threadId,
          requestId,
          key: ask.key,
          scope,
          restart: ask.restart ?? [],
          deploying,
        },
        writeValue,
        () => stepTo(hqStep),
      );
      return ended === null || typeof ended === "string" ? ended : keepsOld(ended);
    },
    [
      ask.key,
      ask.restart,
      askHq,
      deploying,
      home,
      hqStep,
      keepsOld,
      project,
      requestId,
      stepTo,
      threadRef.threadId,
    ],
  );
  /** The Mate hears saved once the value runs: restarted where it names readers. */
  const savedAndTold = useCallback(async (): Promise<string | null> => {
    setUnrestarted(null);
    const notRestarted = await restartReaders();
    if (notRestarted !== null) return keepsOld(notRestarted);
    stepTo("tell");
    const refused = await answer("saved");
    return refused === null ? null : `It's saved, but ${mateName} wasn't told: ${refused}`;
  }, [answer, keepsOld, mateName, restartReaders, stepTo]);
  const writeIt = useCallback(
    async (...[scope, vaultWrite]: Parameters<typeof write>): Promise<VaultNotSaved | null> => {
      const { outcome } = await write(scope, vaultWrite);
      // Leave empty writes none, and gives nothing to speak of.
      if ("value" in vaultWrite && vaultWrite.value !== "")
        wrote(outcome.ok ? "saved" : outcome.unsure === true ? "unsure" : "refused");
      if (outcome.ok) return null;
      // The vault it went to words its own refusal, as the Vault's rows do.
      const part = view.scopes.find(
        (each) => each.id === (scope.kind === "shared" ? "shared" : scope.serviceId),
      );
      return {
        words:
          part === undefined
            ? (outcome.message ?? "Zerops did not take it.")
            : refusalWords(outcome.code, part, vaultWrite.key, outcome.message, mateName),
        unsure: outcome.unsure === true,
      };
    },
    [mateName, view, write, wrote],
  );
  /** Writes the value and tells HQ of it: why it was refused, or why HQ was not told. */
  const writeAndTellHq = useCallback(
    async (
      scope: Parameters<typeof write>[0],
      vaultWrite: Parameters<typeof write>[1] | null,
      leftEmpty: boolean,
    ): Promise<{ readonly refused: string | null; readonly untold: string | null }> => {
      let refused: string | null = null;
      const ended = await tellHq(
        null,
        { scope, keys: [ask.key], leftEmpty },
        vaultWrite === null
          ? null
          : async () => {
              const notSaved = await writeIt(scope, vaultWrite);
              refused = notSaved?.words ?? null;
              if (notSaved === null) return "written";
              return notSaved.unsure ? "unsure" : "refused";
            },
        () => undefined,
      );
      const untold = ended?.untold ?? null;
      return { refused, untold: untold === null ? null : untoldWords(untold) };
    },
    [ask.key, tellHq, writeIt],
  );
  const onSave = useCallback(
    (...into: Parameters<typeof write>) =>
      press("save", async () => {
        wrote(null);
        if (viaHq) return restartAtHq(into[0], () => writeIt(...into));
        if (elsewhere === undefined) return (await writeIt(...into))?.words ?? savedAndTold();
        const { refused, untold } = await writeAndTellHq(...into, false);
        return refused ?? (await savedAndTold()) ?? untold;
      }),
    [elsewhere, press, restartAtHq, savedAndTold, viaHq, writeAndTellHq, writeIt, wrote],
  );
  // Nothing restarts for it: what runs reads the empty value from its next restart or deploy.
  const onLeaveEmpty = useCallback(
    (scope: Parameters<typeof write>[0], vaultWrite: Parameters<typeof write>[1] | null) =>
      void press("leaveEmpty", async () => {
        // HQ keeps the word in the Mate's own project too: its vault asks for the value no more.
        const { refused, untold } = await writeAndTellHq(scope, vaultWrite, true);
        if (refused !== null || untold !== null) return refused ?? untold;
        stepTo("tell");
        const missed = await answer("leftEmpty");
        return missed === null ? null : `It's left empty, but ${mateName} wasn't told: ${missed}`;
      }),
    [answer, mateName, press, stepTo, writeAndTellHq],
  );
  const onUseGiven = useCallback(() => {
    const scope = askScopeRef(view, ask);
    void press("useGiven", viaHq && scope !== null ? () => restartAtHq(scope, null) : savedAndTold);
  }, [ask, press, restartAtHq, savedAndTold, view, viaHq]);
  const vault = vaultAskState(view, ask);
  // Saved but not restarted (a restart failed, or a reload since the save): finishing says so —
  // never declined, for the value is there.
  const unrestartedReaders = useMemo(
    () => [...(ask.restart ?? []), ...deploying],
    [ask.restart, deploying],
  );
  const savedUnrestarted = vault.kind === "filled" && unrestartedReaders.length > 0;
  const finishUnrestarted = useCallback(
    () =>
      void press("notNow", () =>
        answer("saved", unrestarted ?? notRestartedYet(unrestartedReaders)),
      ),
    [answer, press, unrestarted, unrestartedReaders],
  );
  const onNotNow = useCallback(
    () => (savedUnrestarted ? finishUnrestarted() : void press("notNow", () => answer("declined"))),
    [answer, finishUnrestarted, press, savedUnrestarted],
  );
  return (
    <VaultAsk
      ask={ask}
      askId={requestId}
      givenHere={givenWords(pending)}
      mateName={mateName}
      onFinishUnrestarted={unrestarted === null ? undefined : finishUnrestarted}
      onNotNow={onNotNow}
      onLeaveEmpty={onLeaveEmpty}
      onTyped={typed}
      onSave={onSave}
      onUseGiven={onUseGiven}
      vault={vault}
      view={vaultAskView({
        ask,
        mateName,
        record,
        vault,
        matesOwn: vaultAskIsMates(view, ask),
        pending:
          pending ??
          (viaHq && hqRestarting && vault.kind === "filled"
            ? { pressed: "save", step: hqStep }
            : null),
        refusal,
        nameOf,
        clock: answeredAt,
        readOnly,
      })}
    />
  );
}
