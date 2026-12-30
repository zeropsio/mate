/**
 * Where automated Mates take tasks from besides GitHub, as a screen reads each setting: its value
 * as HQ last answered it (never a token or a secret), where this account's last write to it
 * stands — done only once a read started after HQ's answer lands, so a screen never shows the
 * setting as it was after saying it changed — and, for an application's webhooks, the one made
 * from this screen with its secret, while the screen stays open.
 */
import type { HqAppTask, HqScheduleRule, HqWebhookView } from "@t3tools/shared/hqIntake";
import {
  settingId,
  settingRequestId,
  settingScope,
  taskAnswerRequestId,
  taskPutRequestId,
  taskWriteRequestId,
  type TaskSourceSetting,
} from "../families/hqTaskSources.ts";
import type { FamilyValues, OperationRecord } from "../model.ts";
import type { TaskSourceWrite } from "../operations/hqTaskSources.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { actionOf, type AutomationAction } from "./hqAutomation.ts";
import { sameValue } from "./equal.ts";
import { seenStageOf, stageHidden, withoutStage } from "./stageHidden.ts";

interface TaskSourceSettingKey {
  readonly family: TaskSourceSetting;
  readonly orgId: string;
  /** For an application's setting. */
  readonly appId?: string;
  readonly scheduleCard?: string | undefined;
  /** For a setting of one GitHub repository (`owner/name`). */
  readonly repository?: string;
}

/** A setting as HQ last answered it. */
export type SettingValue<T> =
  | { readonly state: "unread" | "reading" | "withheld" }
  /**
   * `stale`: its last read failed, and this is what HQ said before. `checking`: HQ is asked
   * again (Check again, a reconnect), and this is what it said before.
   */
  | {
      readonly state: "known";
      readonly held: T;
      /** How many of an application's tasks HQ sent that this build could not read; absent: none. */
      readonly unread?: number;
      readonly stale: boolean;
      readonly checking: boolean;
    }
  | { readonly state: "failed"; readonly words: string };

export interface TaskSourceSettingRead<T> {
  readonly setting: SettingValue<T>;
  readonly action: TaskWriteAction;
  /** The webhook made from this screen, with its secret, while it stays open; else `null`. */
  readonly revealed: HqWebhookView | null;
}

/** What a setting holds as a screen reads it: of an application's tasks, the tasks. */
type SettingHeld<F extends TaskSourceSetting> = F extends "hqAppTasks"
  ? ReadonlyArray<HqAppTask>
  : FamilyValues[F];

export type TaskSourceSettingValue<F extends TaskSourceSetting> = TaskSourceSettingRead<
  SettingHeld<F>
>;

type Reads = ProjectionReads;

/**
 * Where a write recorded under `requestId` stands. Take reads its own receipt or the task's
 * state, and an Accept stands only while its task waits for approval. A write that awaits a read
 * is done once a read started after HQ's answer lands or fails.
 */
function writeAction(
  read: Reads,
  requestId: string,
  fact: ReturnType<Reads["fact"]>,
  stream: ReturnType<Reads["stream"]>,
  state?: HqAppTask["state"],
): TaskWriteAction {
  const request = read.fact("hqTaskSourceRequest", requestId);
  if (request.kind !== "known") return { kind: "idle" };
  const record = read.operation(request.value.requestId);
  if (record?.intent.kind !== "task-source") return { kind: "idle" };
  const write = record.intent.write;
  const verb = write.kind;
  const action = taskSourceWriteAction(record);
  const taskMoved = state !== undefined && state !== "queued";
  if (verb === "task-take") return taskMoved ? { kind: "idle" } : action;
  if (verb === "task-approve" && state !== undefined && state !== "approval")
    return { kind: "idle" };
  if (write.kind === "task-message") return { ...action, askedAt: write.askedAt };
  const refreshed =
    request.value.after !== null &&
    fact.kind === "known" &&
    fact.revision.kind === "mate-link" &&
    fact.revision.sequence > request.value.after;
  const shown = refreshed || (request.value.after !== null && stream.fault !== null);
  if (write.kind === "schedule-make" && action.kind === "done" && shown && !refreshed)
    return { ...action, acceptedSchedule: write.request.rule };
  const stands: TaskWriteAction =
    action.kind === "done" && !shown ? { kind: "working", verb } : action;
  return write.kind === "github-accept"
    ? { ...stands, installationId: write.installationId }
    : stands;
}

/** A write whose answer never came: HQ may hold it, and the Board says so once it hears. */
const TASK_WRITE_UNRESOLVED = "No answer. The Board updates once there is one.";

export function taskSourceWriteAction(record: OperationRecord | undefined): TaskWriteAction {
  if (record?.intent.kind !== "task-source") return { kind: "idle" };
  const verb = record.intent.write.kind;
  return {
    ...actionOf(
      record,
      () => verb,
      (verb === "task-message" ? record.uncertainBecause : undefined) ?? TASK_WRITE_UNRESOLVED,
    ),
    verb,
  };
}

/**
 * How HQ answered one write to a task, for the press that waits on it to act: done, refused in
 * HQ's words, or not known (HQ may have taken it; what it holds shows once it is read again). A
 * refusal is the only answer that says the write did not happen.
 */
export type TaskWriteAnswer =
  | { readonly kind: "done" }
  | { readonly kind: "refused"; readonly words: string }
  | { readonly kind: "unknown"; readonly words: string };

/** `answered`: HQ answered the write with its task. */
export function taskWriteAnswer(
  record: OperationRecord | undefined,
  answered: boolean,
): TaskWriteAnswer {
  const action = taskSourceWriteAction(record);
  if (answered || action.kind === "done") return { kind: "done" };
  if (action.kind === "failed") return { kind: "refused", words: action.words };
  return {
    kind: "unknown",
    words: action.kind === "unresolved" ? action.words : TASK_WRITE_UNRESOLVED,
  };
}

const keyOfSetting = (key: TaskSourceSettingKey) =>
  key.appId !== undefined
    ? { orgId: key.orgId, appId: key.appId, scheduleCard: key.scheduleCard }
    : key.repository !== undefined
      ? { orgId: key.orgId, repository: key.repository }
      : { orgId: key.orgId };

export const taskSourceSetting: Projection<
  TaskSourceSettingKey,
  TaskSourceSettingRead<SettingHeld<TaskSourceSetting>>
> = {
  name: "taskSourceSetting",
  keyOf: (key) => settingRequestId(key.family, keyOfSetting(key)),
  derive: (read, key) => {
    const owner = keyOfSetting(key);
    const id = settingId(owner);
    const fact = read.fact(key.family, id);
    const stream = read.stream(settingScope(key.family, owner));
    const tasks = key.family === "hqAppTasks" ? read.fact(key.family, id) : null;
    const setting: SettingValue<SettingHeld<TaskSourceSetting>> =
      fact.kind === "known"
        ? {
            state: "known",
            ...(tasks?.kind === "known"
              ? {
                  held:
                    key.appId !== undefined && stageHidden(read, key.appId)
                      ? tasks.value.tasks.map((task) => ({
                          ...task,
                          work: withoutStage(
                            task.work,
                            seenStageOf(
                              read,
                              { orgId: key.orgId, appId: key.appId! },
                              task.changes ?? [],
                            ),
                          ),
                        }))
                      : tasks.value.tasks,
                  ...(tasks.value.unread === undefined ? {} : { unread: tasks.value.unread }),
                }
              : { held: fact.value as SettingHeld<TaskSourceSetting> }),
            stale: stream.fault !== null,
            checking: stream.phase === "connecting" || stream.phase === "baselining",
          }
        : fact.kind === "withheld"
          ? { state: "withheld" }
          : stream.fault !== null
            ? { state: "failed", words: stream.fault.message }
            : {
                state:
                  stream.phase === "baselining" || stream.phase === "connecting"
                    ? "reading"
                    : "unread",
              };
    const reveal = key.family === "hqAppWebhooks" ? read.fact("hqWebhookReveal", id) : null;
    const revealed = reveal?.kind === "known" ? reveal.value.view : null;
    // This account's own record of its last write here: one never published is none made here.
    const action = writeAction(read, settingRequestId(key.family, owner), fact, stream);
    return { setting, action, revealed };
  },
  equals: sameValue,
};

interface AppTaskWritesKey {
  readonly orgId: string;
  readonly appId: string;
  /** The tasks a surface shows. */
  readonly taskIds: ReadonlyArray<string>;
}

/**
 * Where this account's write stands; `verb` names which write it is.
 */
export type TaskWriteAction = AutomationAction<TaskSourceWrite["kind"]> & {
  /** Which write it is, on a refused or unanswered one too; absent: none was made. */
  readonly verb?: TaskSourceWrite["kind"];
  /** HQ accepted this rule, but the read after the write failed. */
  readonly acceptedSchedule?: HqScheduleRule;
  /** Which HQ question the task-message was written for, even after a refusal. */
  readonly askedAt?: string;
  /** Which GitHub installation the `github-accept` accepts. */
  readonly installationId?: number;
};

/**
 * Where this account's latest write to each of an application's tasks stands, by the task, one
 * record each (`taskWriteRequestId`): the session band, the conversation's task row and the Board
 * read the same one. Take ends on its receipt or when HQ shows the task outside the queue,
 * an Accept once the task waits for approval no more, whoever answered it. Other
 * writes show done once a read of the board started after HQ's answer lands.
 */
export const appTaskWrites: Projection<
  AppTaskWritesKey,
  Readonly<Record<string, TaskWriteAction>>
> = {
  name: "appTaskWrites",
  keyOf: (key) => JSON.stringify([key.orgId, key.appId, key.taskIds]),
  derive: (read, key) => {
    const owner = { orgId: key.orgId, appId: key.appId };
    const fact = read.fact("hqAppTasks", settingId(owner));
    const stream = read.stream(settingScope("hqAppTasks", owner));
    const states = new Map<string, HqAppTask["state"]>();
    if (fact.kind === "known") {
      for (const task of fact.value.tasks) states.set(task.id, task.state);
    }
    const writes: Record<string, TaskWriteAction> = {};
    for (const taskId of key.taskIds) {
      const action = writeAction(
        read,
        taskWriteRequestId(owner, taskId),
        fact,
        stream,
        states.get(taskId),
      );
      if (action.kind !== "idle") writes[taskId] = action;
    }
    return writes;
  },
  equals: sameValue,
};

type AppTaskAnswerKey = Omit<AppTaskWritesKey, "taskIds"> & { readonly taskId: string };

/** The task-message receipt. HQ navigation says when the question itself ends. */
export const appTaskAnswer: Projection<AppTaskAnswerKey, TaskWriteAction> = {
  name: "appTaskAnswer",
  keyOf: (key) => JSON.stringify([key.orgId, key.appId, key.taskId]),
  derive: (read, key) =>
    writeAction(
      read,
      taskAnswerRequestId(key, key.taskId),
      read.fact("hqAppTasks", settingId(key)),
      read.stream(settingScope("hqAppTasks", key)),
    ),
  equals: sameValue,
};

interface AppTaskPutKey {
  readonly orgId: string;
  readonly appId: string;
  /** The card it was pressed on (`TaskSourceWrite` `task-put`'s `card`). */
  readonly card: string;
}

/**
 * Where a Put on board pressed on one card stands (`taskPutRequestId`): idle where none was pressed
 * there, done once a read of the board started after HQ's answer lands.
 */
export const appTaskPut: Projection<AppTaskPutKey, TaskWriteAction> = {
  name: "appTaskPut",
  keyOf: (key) => JSON.stringify([key.orgId, key.appId, key.card]),
  derive: (read, key) => {
    const owner = { orgId: key.orgId, appId: key.appId };
    return writeAction(
      read,
      taskPutRequestId(owner, key.card),
      read.fact("hqAppTasks", settingId(owner)),
      read.stream(settingScope("hqAppTasks", owner)),
    );
  },
  equals: sameValue,
};
