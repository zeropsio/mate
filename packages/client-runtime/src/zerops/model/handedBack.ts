/**
 * A call zcp answered before its end (`handedBack`: a person wrote while it ran, or the agent asked
 * for it). What it started runs on, so its card reads by the processes it named, never by the
 * call's own return.
 */
import { callCardSource, readRecordArray, readString } from "../cards/decode.ts";
import type { DeployBuildRead } from "../activity/deployBuild.ts";
import { processEnded, processStatusOf } from "../platformStatus.ts";
import { NO_RESTARTS, readRestart, type RestartProcess, type RestartReading } from "../restart.ts";
import {
  type OperationBuildContext,
  type OwnResult,
  UNREPORTED_STEP_STATUS,
} from "./builders/shared.ts";
import type { ZeropsCall } from "./types.ts";

export interface HandedBack {
  /** The call as what it started stands: still running, or answered with its end. */
  readonly call: ZeropsCall;
  readonly processIds?: ReadonlyArray<string>;
  /** When its own result came, brought by a wait. */
  readonly reportedAt?: string;
  /** Nothing here can read what it started. */
  readonly uncertain?: true;
}

interface StartedProcess {
  readonly processId: string;
  readonly actionName: string;
  readonly status: string;
  readonly service: string;
  readonly appVersionId?: string;
}

function startedProcesses(document: Record<string, unknown>): ReadonlyArray<StartedProcess> {
  return readRecordArray(document.processes).flatMap((entry) => {
    const processId = readString(entry.processId);
    const appVersionId = readString(entry.appVersionId);
    return processId === undefined
      ? []
      : [
          {
            processId,
            actionName: readString(entry.actionName) ?? "",
            status: readString(entry.status) ?? "",
            service: readString(entry.service) ?? "",
            ...(appVersionId === undefined ? {} : { appVersionId }),
          },
        ];
  });
}

const phaseOf = (readings: ReadonlyArray<Pick<RestartReading, "phase">>): RestartReading["phase"] =>
  (["running", "failed", "uncertain"] as const).find((phase) =>
    readings.some((reading) => reading.phase === phase),
  ) ?? "done";

/** The document of a call zcp answered before its end; undefined for any other call. */
function handedDocument(call: ZeropsCall): Record<string, unknown> | undefined {
  // Read of every call at every derivation, so a result without the word is not parsed for it.
  if (call.status !== "completed" || call.resultText?.includes("handedBack") !== true) {
    return undefined;
  }
  const document = callCardSource(call)?.document;
  return document?.handedBack === true ? document : undefined;
}

/**
 * What goes on after the processes it named, to parts it starts later or to the app's own start:
 * its end is its own result. Any other call ends as its processes do, and a result written when a
 * poll gave up says less than they.
 */
const GOES_PAST_ITS_PROCESSES = new Set(["zerops_standup", "zerops_deploy", "zerops_deploy_batch"]);

const callKey = (processIds: ReadonlyArray<string>) => [...processIds].sort().join(" ");

/**
 * A wait's results by the call each belongs to. zcp gives one per call it handed back whose
 * processes this wait all saw end, in the order of the waited processes, and names in `pending`
 * those of a call still at its last steps. A result that is no document stays in the count; where
 * the thread's calls and the results do not come to the same number, none is taken. A process no call
 * here started may own any of them, so then none is taken either.
 */
function ownResults(
  document: Record<string, unknown>,
  started: ReadonlyArray<ReadonlyArray<string>>,
): ReadonlyArray<readonly [string, Record<string, unknown>]> {
  const answers: ReadonlyArray<unknown> = Array.isArray(document.results) ? document.results : [];
  if (answers.length === 0) return [];
  const waited = startedProcesses(document).map(({ processId }) => processId);
  const pending: ReadonlyArray<unknown> = Array.isArray(document.pending) ? document.pending : [];
  const handed = started.filter((ids) => ids.length > 0 && ids.every((id) => waited.includes(id)));
  const answered = new Set(
    waited.flatMap((id) => {
      const ids = handed.findLast((candidate) => candidate.includes(id));
      return ids === undefined || ids.some((own) => pending.includes(own)) ? [] : [callKey(ids)];
    }),
  );
  if (answered.size !== answers.length) return [];
  if (waited.some((id) => !handed.some((ids) => ids.includes(id)))) return [];
  return [...answered].flatMap((key, index) => {
    const [result] = readRecordArray([answers[index]]);
    return result === undefined ? [] : [[key, result] as const];
  });
}

/**
 * The context with what the thread's own waits answered (`zerops_process`): each process's end,
 * which stays known where the project's history no longer holds it, and a waited call's own result.
 */
export function withWaitAnswers(
  calls: ReadonlyArray<ZeropsCall>,
  context: OperationBuildContext,
): OperationBuildContext {
  const ends = new Map<string, Pick<RestartProcess, "status" | "failReason">>();
  const results = new Map<string, OwnResult>();
  const handed = calls.map((call) => startedProcesses(handedDocument(call) ?? {}));
  const started = handed.map((processes) => processes.map(({ processId }) => processId));
  for (const call of calls) {
    if (call.toolName !== "zerops_process" || call.status !== "completed") continue;
    const document = callCardSource(call)?.document;
    if (document === undefined) continue;
    for (const [key, result] of ownResults(document, started)) {
      results.set(key, { result, at: call.settledAt ?? call.startedAt });
    }
    // A wait lists its processes; a status or a cancel answers with the one it is about.
    const read =
      document.processes === undefined ? [document] : readRecordArray(document.processes);
    for (const entry of read) {
      const processId = readString(entry.processId);
      const status = processStatusOf(readString(entry.status) ?? "");
      const failReason = readString(entry.failReason);
      if (processId !== undefined && processEnded(status)) {
        ends.set(processId, { status, ...(failReason === undefined ? {} : { failReason }) });
      }
    }
  }
  if (ends.size === 0 && results.size === 0) return context;
  const builds = new Map<string, DeployBuildRead>();
  for (const processes of handed) {
    for (const { processId, appVersionId } of processes) {
      const end = ends.get(processId);
      if (appVersionId !== undefined && end !== undefined) {
        builds.set(appVersionId, end.status === "FINISHED" ? "finished" : "failed");
      }
    }
  }
  return {
    ...context,
    builds: (appVersionId) => builds.get(appVersionId) ?? context.builds(appVersionId),
    ownResult: (processIds) => results.get(callKey(processIds)),
    restarts: (process) => {
      const source = { ...process, ...ends.get(process.id) };
      return context.restarts?.(source) ?? readRestart(NO_RESTARTS, source);
    },
  };
}

/** Undefined for a call that answered its own end. */
export function readHandedBack(
  call: ZeropsCall,
  context: OperationBuildContext,
): HandedBack | undefined {
  const document = handedDocument(call);
  if (document === undefined) return undefined;
  const processes = startedProcesses(document);
  const processIds = processes.map(({ processId }) => processId);
  const answered = (result: Record<string, unknown>): ZeropsCall => ({
    ...call,
    resultText: JSON.stringify(result),
  });

  const own = context.ownResult?.(processIds);
  if (own !== undefined && GOES_PAST_ITS_PROCESSES.has(call.toolName)) {
    // Its own answer, read as any call's: zcp's error is its failure.
    const { result, at } = own;
    const refused = readString(result.code) !== undefined && readString(result.error) !== undefined;
    return {
      call: refused ? { ...answered(result), status: "failed" } : answered(result),
      reportedAt: at,
    };
  }

  const builds = processes.map(({ service, appVersionId }) => ({
    targetService: service,
    status: "BUILD_TRIGGERED",
    appVersionId,
  }));
  if (call.toolName === "zerops_deploy_batch") {
    // A service zcp named no build for ended before the others' builds began: how, only the
    // batch's own result says.
    const unnamed = readRecordArray(call.input.targets)
      .map((target) => readString(target.targetService))
      .filter((service) => processes.every((process) => process.service !== service))
      .map((service) => ({ targetService: service, status: "BUILD_TRIGGERED" }));
    return {
      call: answered({
        entries: [...builds, ...unnamed].map((result) => ({
          target: { targetService: result.targetService },
          result,
        })),
      }),
    };
  }
  if (call.toolName === "zerops_deploy" && builds[0]?.appVersionId !== undefined) {
    // What it pushed is built now: from here it reads as any deploy whose build runs.
    const { strategy: _, ...input } = call.input;
    return { call: { ...answered(builds[0]), input } };
  }

  const [first] = processes;
  if (call.toolName === "zerops_manage" && first?.actionName === "stack.restart") {
    return {
      call: answered({ id: first.processId, actionName: first.actionName, status: first.status }),
    };
  }

  const readings = processes.map(({ processId, actionName, status }) => {
    const source = { id: processId, actionName, status: processStatusOf(status) };
    return context.restarts?.(source) ?? readRestart(NO_RESTARTS, source);
  });
  const phase = processes.length === 0 ? "uncertain" : phaseOf(readings);
  const { resultText: _, ...unanswered } = call;
  // An import's services are the processes it named: one read from a file names them nowhere else.
  const standing =
    call.toolName === "zerops_import"
      ? answered({
          processes: processes.map(({ processId, actionName, service }, index) => ({
            processId,
            actionName,
            service,
            status: UNREPORTED_STEP_STATUS[readings[index]?.phase ?? "uncertain"],
            failReason: readings[index]?.process.failReason,
          })),
          // A service Zerops refused has no process: only the import's own result names it.
          serviceErrors: own?.result.serviceErrors,
        })
      : undefined;
  if (phase === "running" || phase === "uncertain") {
    return {
      call: { ...(standing ?? unanswered), status: "inProgress" },
      processIds,
      ...(phase === "uncertain" ? { uncertain: true } : {}),
    };
  }
  if (standing !== undefined) return { call: standing, processIds };
  if (call.toolName === "zerops_standup" && phase === "done") {
    // It names only the first it starts: the parts it goes on to are in its own result alone,
    // which the turn that waits for it can still bring.
    const brings = call.turnId !== null && call.turnId === context.runningTurnId;
    return {
      call: { ...unanswered, status: "inProgress" },
      ...(brings ? {} : { uncertain: true }),
    };
  }
  if (phase === "failed") {
    const reason = readings.find((reading) => reading.phase === "failed")?.process.failReason;
    return {
      call: {
        ...unanswered,
        status: "failed",
        ...(reason === undefined ? {} : { resultText: reason }),
      },
      processIds,
    };
  }
  return {
    call:
      call.toolName === "zerops_deploy" && first !== undefined
        ? answered({ targetService: first.service, status: "DEPLOYED" })
        : unanswered,
    processIds,
  };
}
