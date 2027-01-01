/**
 * Where automated Mates take tasks from besides GitHub. The account reads and writes Slack,
 * Discord, task limits, channels, webhooks and schedules. A screen demands what it shows, and a
 * webhook's secret lives while the screen that made it stays open. The same adapter handles the
 * organization's GitHub apps.
 */
import {
  appTaskPut,
  appTaskAnswer,
  appTaskWrites,
  showTaskWrites,
  taskSourceSetting,
  type AccountStore,
  type AppSetting,
  type OrgSetting,
  type RepoSetting,
  type TaskSourceSettingRead,
  type TaskSourceSettingValue,
  type TaskSourceWrite,
  type TaskWriteAction,
  type TaskWriteAnswer,
} from "@t3tools/client-runtime/data";
import type {
  HqGithubApp,
  HqGithubManifestRequest,
  HqGithubManifestView,
} from "@t3tools/shared/hqGithub";
import type {
  HqAppTask,
  HqEditTaskRequest,
  HqPlanPut,
  HqPlanTasksRequest,
  HqPutTaskRequest,
  HqTakeTaskRequest,
  HqTaskPut,
} from "@t3tools/shared/hqIntake";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import { letGoAfterHandOver } from "./useDetailHolds";
import { useHqDetailTarget } from "./useHqDetailTarget";
import { useAccountOrgId, useAccountStoreForAdapters, useProjection } from "./accountData";
import { noticeDoor } from "~/lib/notices";
import { BOARD_MESSAGE_MAX } from "@t3tools/shared/hqIntake";
import type { TaskAnswer } from "./waiting.logic";

const UNREAD = Atom.make<TaskSourceSettingRead<never>>({
  setting: { state: "unread" },
  action: { kind: "idle" },
  revealed: null,
});

function useHost() {
  const host = useSettingsReadHost("taskSources");
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  return { host, store, orgId };
}

export interface TaskSourceControls<F extends OrgSetting | AppSetting | RepoSetting> {
  readonly read: TaskSourceSettingValue<F>;
  /** A write to it; a connection's tokens and secrets go with it to HQ alone. */
  readonly write: (change: TaskSourceWrite, secrets?: Readonly<Record<string, string>>) => void;
  readonly again: () => void;
}

/** One of the organization's settings, read while `shown`. */
export function useOrgTaskSource<F extends OrgSetting>(
  family: F,
  shown = true,
): TaskSourceControls<F> {
  const { host, store, orgId } = useHost();
  const key = useMemo(() => (orgId === null ? null : { orgId }), [orgId]);
  const read = useAtomValue(
    store === null || key === null
      ? UNREAD
      : store.data.project(taskSourceSetting, { family, orgId: key.orgId }),
  ) as TaskSourceSettingValue<F>;
  useEffect(() => {
    if (shown && host !== null && key !== null) return host.demandOrg(family, key);
  }, [family, host, key, shown]);
  return {
    read,
    write: (change, secrets) => {
      if (host !== null && key !== null) void host.write(key, change, secrets);
    },
    again: () => {
      if (host !== null && key !== null) host.again(family, key);
    },
  };
}

/**
 * One of the organization's GitHub repositories' settings (`repository`: `owner/name`), read while
 * `repository` is given; no writes go through it.
 */
export function useRepoTaskSource<F extends RepoSetting>(
  family: F,
  repository: string | null,
): Pick<TaskSourceControls<F>, "read" | "again"> {
  const { host, store, orgId } = useHost();
  const key = useMemo(
    () => (orgId === null || repository === null ? null : { orgId, repository }),
    [orgId, repository],
  );
  const read = useAtomValue(
    store === null || key === null
      ? UNREAD
      : store.data.project(taskSourceSetting, { family, ...key }),
  ) as TaskSourceSettingValue<F>;
  useEffect(() => {
    if (host !== null && key !== null) return host.demandRepo(family, key);
  }, [family, host, key]);
  return {
    read,
    again: () => {
      if (host !== null && key !== null) host.again(family, key);
    },
  };
}

function useAppHost(appId: string | null, scheduleCard?: string) {
  const { store, key: target } = useHqDetailTarget("app", appId);
  const host = useSettingsReadHost("taskSources");
  const key = useMemo(
    () => (target === null ? null : { orgId: target.orgId, appId: target.id, scheduleCard }),
    [target, scheduleCard],
  );
  return { host, store, key };
}

/** One of an application's settings, read while its row is drawn; none while `appId` is not known. */
export function useAppTaskSource<F extends AppSetting>(
  family: F,
  appId: string | null,
): TaskSourceControls<F> {
  return useAppSource(family, useAppHost(appId));
}

export function useScheduleCard(
  appId: string | null,
  card: string,
  approved: boolean,
  readDecision: () => void,
) {
  const target = useAppHost(appId, card);
  const controls = useAppSource("hqAppSchedules", target, readDecision);
  const { host, key } = target;
  const [baseline, setBaseline] = useState<{
    key: typeof key;
    host: typeof host;
    after: number;
  } | null>(null);
  useLayoutEffect(() => {
    if (!approved || host === null || key === null) return;
    setBaseline({ key, host, after: host.schedulesAfterDecision(key) });
  }, [approved, host, key]);
  return {
    controls,
    after: baseline?.key === key && baseline.host === host ? baseline.after : null,
  };
}

function useAppSource<F extends AppSetting>(
  family: F,
  { host, key }: ReturnType<typeof useAppHost>,
  readDecision?: () => void,
): TaskSourceControls<F> {
  const read = useProjection(
    taskSourceSetting,
    key === null ? null : { family, ...key },
    UNREAD,
  ) as TaskSourceSettingValue<F>;
  useLayoutEffect(() => {
    if (host === null || key === null) return;
    const release = host.demandApp(family, key);
    // A webhook made here shows its secret while this row stays drawn.
    const hold = family === "hqAppWebhooks" ? host.holdWebhooks(key) : () => {};
    return () => {
      hold();
      letGoAfterHandOver(release);
    };
  }, [family, host, key]);
  return {
    read,
    write: (change) => {
      if (host === null || key === null) return;
      const sent = host.write(key, change);
      if (change.kind === "schedule-make" && change.request.card !== null && readDecision)
        void sent.finally(readDecision);
    },
    again: () => {
      if (host !== null && key !== null) host.again(family, key);
    },
  };
}

/**
 * The records of an application's tasks its Board's read does not hold (they ended before its
 * latest), as HQ answered for the tasks shown chapters name (`hqAppNamedTasks`): this chapter's
 * task among them while it is drawn; `null` while not read, or no task is named.
 */
function useNamedTasks(
  appId: string | null,
  taskId: string | null,
): ReadonlyArray<HqAppTask> | null {
  const { host, store, key } = useAppHost(taskId === null ? null : appId);
  const read = useAtomValue(
    store === null || key === null
      ? UNREAD
      : store.data.project(taskSourceSetting, {
          family: "hqAppNamedTasks",
          orgId: key.orgId,
          appId: key.appId,
        }),
  ) as TaskSourceSettingValue<"hqAppNamedTasks">;
  useLayoutEffect(() => {
    if (host === null || key === null || taskId === null) return;
    const unwant = host.wantTask(key, taskId);
    const release = host.demandApp("hqAppNamedTasks", key);
    return () => {
      release();
      unwant();
    };
  }, [host, key, taskId]);
  return read.setting.state === "known" ? read.setting.held.tasks : null;
}

/** A task shown on its own reads the Board first, then asks by ID if its record is older. */
export function useTaskRecord(appId: string | null, taskId: string | null) {
  const { setting } = useAppTaskSource("hqAppTasks", appId).read;
  const listed =
    setting.state === "known" ? setting.held.find((task) => task.id === taskId) : undefined;
  const named = useNamedTasks(
    appId,
    setting.state === "known" && listed === undefined ? taskId : null,
  );
  return {
    listed,
    record: listed ?? named?.find((task) => task.id === taskId),
    boardKnown: setting.state === "known",
  };
}

const NO_STOPS = Atom.make<Readonly<Record<string, TaskWriteAction>>>({});

export interface TaskStops {
  /** Where this account's stop of each task stands, by the task; a task with none is absent. */
  readonly stops: Readonly<Record<string, TaskWriteAction>>;
  /** Asks HQ to stop the task; its answer is `stops[taskId]`. */
  readonly stop: (
    taskId: string,
    onFailure?: (words: string) => void,
    onStopped?: () => void,
  ) => void;
}

/**
 * The stops of an application's tasks a surface shows, one record per task (`appTaskWrites`): the
 * session band and the board read the same one, and a second stop never hides the first. `says`: which
 * of their writes' refusals the surface draws (`null`: none), which no notice then repeats.
 */
export function useAppTaskStops(
  appId: string | null,
  taskIds: ReadonlyArray<string>,
  says: Parameters<typeof showTaskWrites>[3] | null = "every",
): TaskStops {
  const { host, store, key: app } = useAppHost(appId);
  const ids = taskIds.join("\n");
  const key = useMemo(
    () => (app === null ? null : { ...app, taskIds: ids === "" ? [] : ids.split("\n") }),
    [app, ids],
  );
  useLayoutEffect(
    () =>
      store === null || key === null || says === null
        ? undefined
        : showTaskWrites(store, key, key.taskIds, says),
    [store, key, says],
  );
  const stops = useAtomValue(
    store === null || key === null ? NO_STOPS : store.data.project(appTaskWrites, key),
  );
  return {
    stops,
    stop: (taskId, onFailure, onStopped) => {
      if (host !== null && key !== null)
        void host.stopTask({ orgId: key.orgId, appId: key.appId }, taskId).then((receipt) => {
          if (receipt.kind === "done") onStopped?.();
          if (receipt.kind === "failed" || receipt.kind === "unresolved")
            onFailure?.(receipt.words);
        });
    },
  };
}

export interface GithubAppControls extends TaskSourceControls<"hqGithub"> {
  /** Every app HQ holds for the organization, oldest first; `null` while HQ has not answered. */
  readonly apps: ReadonlyArray<HqGithubApp> | null;
  /**
   * Asks HQ for the manifest GitHub makes another of the organization's apps from: the answer to
   * post to GitHub, or `null` where HQ refused or did not answer — its words are `read.action`'s.
   * It adds an app and never replaces one.
   */
  readonly manifest: (request: HqGithubManifestRequest) => Promise<HqGithubManifestView | null>;
  /**
   * Asks HQ for GitHub's page installing app `githubAppId` further, with a one-time state: its
   * address to open, or `null` where HQ refused or did not answer — its words are `read.action`'s.
   */
  readonly install: (githubAppId: number, returnTo: string) => Promise<string | null>;
  /** HQ forgets the app and its installations; it stays on GitHub. */
  readonly forget: (githubAppId: number) => void;
}

/** The organization's GitHub apps, read while `shown`; made, installed and forgotten from here. */
export function useGithubApp(shown = true): GithubAppControls {
  const controls = useOrgTaskSource("hqGithub", shown);
  const { host, orgId } = useHost();
  const setting = controls.read.setting;
  return {
    ...controls,
    apps: setting.state === "known" ? setting.held.apps : null,
    manifest: async (request) =>
      host === null || orgId === null ? null : host.githubManifest({ orgId }, request),
    install: async (githubAppId, returnTo) =>
      host === null || orgId === null ? null : host.githubInstall({ orgId }, githubAppId, returnTo),
    forget: (githubAppId) => {
      controls.write({ kind: "github-forget", githubAppId });
    },
  };
}

const IDLE_PUT = Atom.make<TaskWriteAction>({ kind: "idle" });

/** The Board's writes to an application's tasks. */
export interface BoardTaskWrites {
  /**
   * Puts work on the Board, pressed on `card`; a New task's pictures go first (`putTask`). Answered
   * by the task the card stands for and whether this press made it, or `null`.
   */
  readonly put: (
    card: string,
    request: HqPutTaskRequest,
    pictures?: ReadonlyArray<Blob>,
  ) => Promise<HqTaskPut | null>;
  /** Puts a plan on the Board from a conversation, pressed on `card`, all or nothing. */
  readonly plan: (
    card: string,
    request: Omit<HqPlanTasksRequest, "requestId">,
  ) => Promise<HqPlanPut | null>;
  /** Drops one of a held task's needs, as the task marked `wordsMark` stood. */
  readonly dropNeed: (
    taskId: string,
    neededId: string,
    wordsMark: string | undefined,
  ) => Promise<TaskWriteAnswer>;
  /** Changes a person's put's title or brief while no Mate works on it. */
  readonly edit: (taskId: string, request: HqEditTaskRequest) => Promise<TaskWriteAnswer>;
  /**
   * Takes a queued task for one of the person's own Mates, or onto its `crew`. Each press on a task
   * names what the person saw: its words' mark (`wordsMark`), or its take or failure (`basis`).
   */
  readonly take: (
    taskId: string,
    mateProjectId: string,
    wordsMark: string | undefined,
    crew?: HqTakeTaskRequest["crew"],
  ) => Promise<TaskWriteAnswer>;
  /** Puts a taken task back on the Board's queue, for another. */
  readonly release: (taskId: string, basis: string | undefined) => Promise<TaskWriteAnswer>;
  readonly done: (taskId: string, basis: string | undefined) => Promise<TaskWriteAnswer>;
  /** Accepts a task held for approval onto the queue, in the words marked `wordsMark`. */
  readonly approve: (taskId: string, wordsMark: string | undefined) => Promise<TaskWriteAnswer>;
  /** Dismisses a task held for approval: it ends stopped. */
  readonly dismiss: (taskId: string, wordsMark: string | undefined) => Promise<TaskWriteAnswer>;
  /** Asks a failed standalone task's Mate to try it again, on HQ's `retry` ask. */
  readonly retry: (taskId: string, basis: string | undefined) => Promise<TaskWriteAnswer>;
}

/**
 * The Board's writes to application `appId`'s tasks; where each stands is `useAppTaskStops`'s
 * record by the task, and a put's `useAppTaskPut`'s by its card. `null` while no HQ or application
 * is known.
 */
export function useBoardTaskWrites(appId: string | null): BoardTaskWrites | null {
  const { host, key } = useAppHost(appId);
  return useMemo(() => {
    if (host === null || key === null) return null;
    return {
      put: (card, request, pictures) => host.putTask(key, card, request, pictures),
      plan: (card, request) => host.planTasks(key, card, request),
      dropNeed: (taskId, neededId, wordsMark) => host.dropNeed(key, taskId, neededId, wordsMark),
      edit: (taskId, request) => host.editTask(key, taskId, request),
      take: (taskId, mateProjectId, wordsMark, crew) =>
        host.takeTask(key, taskId, mateProjectId, wordsMark, crew),
      release: (taskId, basis) => host.releaseTask(key, taskId, basis),
      done: (taskId, basis) => host.doneTask(key, taskId, basis),
      approve: (taskId, wordsMark) => host.approveTask(key, taskId, wordsMark),
      dismiss: (taskId, wordsMark) => host.dismissTask(key, taskId, wordsMark),
      retry: (taskId, basis) => host.retryTask(key, taskId, basis),
    };
  }, [host, key]);
}

/**
 * Takes a task somebody put for one of the reader's Mates into it, from wherever Needs you says it
 * (`given`): the Board's own take, for any application of the organization shown. A take another
 * won meanwhile is HQ's refusal; its ask leaves navigation either way, and the row with it, so a
 * notice says it.
 */
export function useTakeGiven(): ((appId: string, take: GivenTake) => void) | null {
  const store = useAccountStoreForAdapters();
  const host = useSettingsReadHost("taskSources");
  const orgId = useAccountOrgId();
  return useMemo(
    () =>
      host === null || store === null || orgId === null || orgId === undefined
        ? null
        : (appId, take) => void sendTakeGiven(host, store, { orgId, appId }, take),
    [host, store, orgId],
  );
}

interface GivenTake {
  readonly taskId: string;
  readonly title: string;
  readonly mateProjectId: string;
  readonly wordsMark: string | undefined;
}

/** Sends the take and says why it was not taken, once: it stands for the task's screen meanwhile. */
export async function sendTakeGiven(
  host: NonNullable<ReturnType<typeof useAppHost>["host"]>,
  store: AccountStore,
  key: { readonly orgId: string; readonly appId: string },
  { taskId, title, mateProjectId, wordsMark }: GivenTake,
): Promise<void> {
  const shown = showTaskWrites(store, key, [taskId], "task-take");
  const answer = await host.takeTask(key, taskId, mateProjectId, wordsMark).finally(shown);
  if (answer.kind !== "done")
    noticeDoor.add({
      ...noticeDoor.stacked({ type: "error", title, description: answer.words }),
      timeout: 0,
    });
}

const IDLE_WRITE = Atom.make<TaskWriteAction>({ kind: "idle" });

/** Every surface writes and reads the same answer receipt for this task. */
export function useTaskAnswer(wait: TaskAnswer) {
  const { host, store, key: app } = useAppHost(wait.appId);
  const key = app === null ? null : { ...app, taskId: wait.taskId };
  const action = useAtomValue(
    store === null || key === null ? IDLE_WRITE : store.data.project(appTaskAnswer, key),
  );
  const send =
    host === null || app === null
      ? null
      : (text: string) =>
          void host.write(app, {
            kind: "task-message",
            taskId: wait.taskId,
            askedAt: wait.at,
            basis: wait.basis,
            text,
          });
  return { action, max: BOARD_MESSAGE_MAX, send };
}

/** Where the Put on board pressed on `card` stands (`appTaskPut`): idle where none was pressed. */
export function useAppTaskPut(appId: string | null, card: string): TaskWriteAction {
  const { store, key: app } = useAppHost(appId);
  const key = useMemo(() => (app === null ? null : { ...app, card }), [app, card]);
  return useAtomValue(
    store === null || key === null ? IDLE_PUT : store.data.project(appTaskPut, key),
  );
}
