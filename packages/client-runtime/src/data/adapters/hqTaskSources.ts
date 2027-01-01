/**
 * The settings for where automated Mates take tasks from besides GitHub, as the account holds
 * them: the organization's Slack app and Discord application, the limits on each task, and per
 * application its channel on each, its webhooks and its schedules — each read while a screen
 * demands it and after our writes; the writes themselves, through their own
 * coordinator; and a webhook's secret, held while the screen that made it is open — HQ shows it
 * once, so closing that screen forgets it, and nothing else ever holds it.
 *
 * A token or a signing secret typed to connect Slack or Discord goes to the executor alone, for
 * its own request, and is gone once sent.
 */
import type { HqGithubManifestRequest, HqGithubManifestView } from "@t3tools/shared/hqGithub";
import type {
  HqAppTask,
  HqEditTaskRequest,
  HqPlanTasksRequest,
  HqPutTaskRequest,
  HqTakeTaskRequest,
  HqWebhookView,
} from "@t3tools/shared/hqIntake";
import * as Effect from "effect/Effect";
import type { HqApi } from "../../zerops/hq/client.ts";
import {
  settingId,
  settingLink,
  settingRequestId,
  settingRequestScope,
  settingScope,
  taskAnswerRequestId,
  taskAnswerRequestScope,
  taskPutRequestId,
  taskPutRequestScope,
  taskWriteRequestId,
  taskWriteRequestScope,
  webhookRevealScope,
  type AppSetting,
  type AppSettingKey,
  type OrgSetting,
  type OrgSettingKey,
  type RepoSetting,
  type RepoSettingKey,
  type SettingKey,
  type SettingKeyOf,
  type TaskSourceSetting,
} from "../families/hqTaskSources.ts";
import { makeOperations } from "../operations/coordinator.ts";
import {
  makeTaskSourceExecutor,
  type TaskSourceWrites,
  type TypedSecrets,
} from "../operations/executors/hqTaskSources.ts";
import { taskSourceWriteSetting, type TaskSourceWrite } from "../operations/hqTaskSources.ts";
import { taskSourceWriteAction, taskWriteAnswer } from "../projections/hqTaskSources.ts";
import { hqAwayAnswer, hqLineOf } from "../projections/hqLink.ts";
import type { ScopeKey } from "../model.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { streamOf } from "../reducer.ts";
import { commitOwn, makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";
import { boardVersion, namedTasksAsk, orgTasksSignature } from "./hqTaskBoardRefresh.ts";

type TaskSourceApi = TaskSourceWrites &
  Pick<
    HqApi,
    | "slack"
    | "slackManifest"
    | "slackChannels"
    | "discord"
    | "taskLimits"
    | "appSlackChannel"
    | "appDiscordChannel"
    | "webhooks"
    | "schedules"
    | "appTasks"
    | "appTask"
    | "github"
    | "githubReach"
  >;

/** Where a write's request record is kept: a task's by its task, a put's by its card, else its setting's. */
function requestRecordOf(
  key: OrgSettingKey | AppSettingKey,
  change: TaskSourceWrite,
  family: TaskSourceSetting,
): { readonly id: string; readonly scope: ScopeKey } {
  if ("appId" in key) {
    if (change.kind === "task-message")
      return {
        id: taskAnswerRequestId(key, change.taskId),
        scope: taskAnswerRequestScope(key, change.taskId),
      };
    if (change.kind === "task-put" || change.kind === "task-plan")
      return {
        id: taskPutRequestId(key, change.card),
        scope: taskPutRequestScope(key, change.card),
      };
    if (
      change.kind === "task-stop" ||
      change.kind === "task-need-drop" ||
      change.kind === "task-edit" ||
      change.kind === "task-take" ||
      change.kind === "task-release" ||
      change.kind === "task-done" ||
      change.kind === "task-approve" ||
      change.kind === "task-dismiss" ||
      change.kind === "task-retry"
    )
      return {
        id: taskWriteRequestId(key, change.taskId),
        scope: taskWriteRequestScope(key, change.taskId),
      };
  }
  return { id: settingRequestId(family, key), scope: settingRequestScope(family, key) };
}

/** A webhook's answer as a list holds it: never its secret. */
const withoutSecret = ({ secret: _secret, ...view }: HqWebhookView): HqWebhookView => view;

export function makeTaskSourceSettings(options: {
  readonly store: AccountStore;
  readonly api: TaskSourceApi;
  readonly makeId: () => string;
}) {
  const { store, api } = options;
  let closed = false;
  const reads = makeSettingsReads(store);
  /** The tasks each application's shown chapters name, by its setting id, each with its holders. */
  const named = new Map<string, Map<string, number>>();
  /** What a read of the application's named tasks asks now (`namedTasksAsk`). */
  const namedAsk = (key: AppSettingKey) =>
    namedTasksAsk(
      named.get(settingId(key))?.keys() ?? [],
      readsOfState(store.state()).fact("hqAppTasks", settingId(key)),
    );

  function specOf<F extends TaskSourceSetting>(family: F, key: SettingKeyOf<F>): SettingRead<F>;
  function specOf(family: TaskSourceSetting, key: SettingKey): SettingRead<TaskSourceSetting> {
    const appId = "appId" in key ? key.appId : "";
    const read = (signal: AbortSignal): Promise<unknown> => {
      switch (family) {
        case "hqSlack":
          return api.slack();
        case "hqSlackManifest":
          return api.slackManifest().then((manifest) => JSON.stringify(manifest, null, 2));
        case "hqSlackChannels":
          return api.slackChannels();
        case "hqDiscord":
          return api.discord();
        case "hqTaskLimits":
          return api.taskLimits();
        case "hqGithub":
          // HQ asks GitHub for every installation: a page left cancels it.
          return api.github(signal);
        case "hqGithubReach":
          // One bounded GitHub read per app for this repository alone.
          return api.githubReach("repository" in key ? key.repository : "", signal);
        case "hqAppSlack":
          return api.appSlackChannel(appId).then((channel) => ({ channel }));
        case "hqAppDiscord":
          return api.appDiscordChannel(appId).then((channel) => ({ channel }));
        case "hqAppWebhooks":
          return api.webhooks(appId).then((list) => list.map(withoutSecret));
        case "hqAppSchedules":
          return api.schedules(appId);
        case "hqAppTasks":
          return api.appTasks(appId, signal);
        case "hqAppNamedTasks": {
          const asked = "appId" in key ? namedAsk(key) : [];
          // Each task by its own record (S20a detail), never the whole Board again beside it.
          return Promise.all(asked.map((taskId) => api.appTask(appId, taskId, signal))).then(
            (answers) => ({
              asked,
              tasks: answers.filter((task): task is HqAppTask => task !== null),
            }),
          );
        }
      }
    };
    return {
      family,
      id: settingId(key),
      scope: settingScope(family, key),
      link: settingLink(family, key),
      read: read as SettingRead<TaskSourceSetting>["read"],
      ...(family === "hqAppTasks" && "appId" in key
        ? { version: () => boardVersion(store.state(), key.orgId, key.appId) }
        : {}),
    };
  }

  // ── the task board and the month's spend, read again as navigation says tasks moved ─────────
  const following = new Map<
    string,
    { count: number; readonly check: () => void; readonly stop: () => void }
  >();
  /** While `spec` is demanded, reads it again each time `signature` moves (`hqTaskBoardRefresh`). */
  const follow = (spec: SettingRead<TaskSourceSetting>, signature: () => string | number) => {
    const id = `${spec.family}:${spec.id}`;
    const held = following.get(id);
    if (held !== undefined) held.count++;
    else {
      let seen = signature();
      const check = () => {
        const next = signature();
        if (next === seen) return;
        seen = next;
        // A refused read waits for the person, never for navigation.
        if (streamOf(store.state(), spec.link).phase === "refused") return;
        reads.again(spec);
      };
      following.set(id, { count: 1, check, stop: store.subscribe(check) });
    }
    return () => {
      const entry = following.get(id);
      if (entry === undefined || --entry.count > 0) return;
      following.delete(id);
      entry.stop();
    };
  };
  /**
   * What moves an application's tasks: its Board revision. A read begun before the navigation held
   * it is as current as revision 0, when HQ has moved no task yet.
   */
  const boardMoves = (key: AppSettingKey) => boardVersion(store.state(), key.orgId, key.appId) ?? 0;
  /**
   * What moves an application's named tasks: what moves its tasks' read, or a chapter naming a task
   * the last read did not ask. A chapter gone asks nothing again: what was asked stays the answer.
   */
  const namedTasksSignature = (key: AppSettingKey) => {
    const ask = namedAsk(key);
    const held = readsOfState(store.state()).fact("hqAppNamedTasks", settingId(key));
    return JSON.stringify([
      boardMoves(key),
      held.kind === "known" && ask.every((id) => held.value.asked.includes(id))
        ? held.value.asked
        : ask,
    ]);
  };
  /** A chapter shown names its task: its record is asked once the application's tasks' read lacks it. */
  const wantTask = (key: AppSettingKey, taskId: string): (() => void) => {
    const id = settingId(key);
    const holders = named.get(id) ?? new Map<string, number>();
    named.set(id, holders);
    holders.set(taskId, (holders.get(taskId) ?? 0) + 1);
    following.get(`hqAppNamedTasks:${id}`)?.check();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const count = (holders.get(taskId) ?? 1) - 1;
      if (count > 0) holders.set(taskId, count);
      else holders.delete(taskId);
      if (holders.size === 0 && named.get(id) === holders) named.delete(id);
    };
  };
  const demandFollowed = (spec: SettingRead<TaskSourceSetting>, key: SettingKey) => {
    const release = reads.demand(spec);
    if (
      spec.family === "hqAppWebhooks" ||
      spec.family === "hqAppSchedules" ||
      spec.family === "hqAppDiscord" ||
      spec.family === "hqAppSlack" ||
      spec.family === "hqSlack" ||
      spec.family === "hqDiscord"
    )
      reads.opened(spec);
    const signature =
      spec.family === "hqAppTasks" && "appId" in key
        ? () => boardMoves(key)
        : spec.family === "hqAppNamedTasks" && "appId" in key
          ? () => namedTasksSignature(key)
          : spec.family === "hqTaskLimits"
            ? () => orgTasksSignature(store.state(), key.orgId)
            : null;
    if (signature === null) return release;
    const unfollow = follow(spec, signature);
    return () => {
      unfollow();
      release();
    };
  };

  // ── a webhook's answer, held while its screen is open ─────────────────────────────────────
  const views = new Map<string, number>();
  const epochs = new Map<string, number>();
  const revealedFor = new Map<string, { readonly key: AppSettingKey; readonly epoch: number }>();
  const publish = (key: AppSettingKey, requestId: string, view: HqWebhookView | null) => {
    if (!closed)
      commitOwn(store, "hqWebhookReveal", webhookRevealScope(key), settingId(key), {
        requestId,
        view,
      });
  };
  const forget = (key: AppSettingKey) => {
    const fact = store.state().facts.get(`hqWebhookReveal:${settingId(key)}`);
    if (fact?.content.kind === "value") {
      const held = fact.content.value as { readonly requestId: string; readonly view: unknown };
      if (held.view !== null) publish(key, held.requestId, null);
    }
  };

  // ── the writes ────────────────────────────────────────────────────────────────────────────
  type TaskResult = HqAppTask & { readonly sentBrief?: string };
  const secrets = new Map<string, TypedSecrets>();
  /** HQ's manifest for the GitHub app, by the request that asked: taken by that request alone. */
  const manifests = new Map<string, HqGithubManifestView>();
  /** HQ's install link, by the request that asked: taken by that request alone. */
  const links = new Map<string, string>();
  /** The task as HQ answered a write to it, by the request that asked: taken by that request alone. */
  const tasks = new Map<string, TaskResult>();
  const taskWrites = new Set<string>();
  /** The task writes under way when the person's access moved: their answers show no price. */
  const unpriced = new Set<string>();
  /** A plan's tasks as HQ answered them, by the request that asked: taken by that request alone. */
  const plans = new Map<string, ReadonlyArray<HqAppTask>>();
  const operations = makeOperations({
    store,
    makeId: options.makeId,
    executors: {
      hq: makeTaskSourceExecutor({
        api,
        current: () => !closed,
        takeSecrets: (requestId) => {
          const typed = secrets.get(requestId);
          secrets.delete(requestId);
          return typed;
        },
        revealed: (requestId, view) => {
          const held = revealedFor.get(requestId);
          if (
            held !== undefined &&
            (views.get(settingId(held.key)) ?? 0) > 0 &&
            held.epoch === (epochs.get(settingId(held.key)) ?? 0)
          )
            publish(held.key, requestId, view);
        },
        manifested: (requestId, view) => {
          if (!closed) manifests.set(requestId, view);
        },
        linked: (requestId, url) => {
          if (!closed) links.set(requestId, url);
        },
        answeredTask: (requestId, task, sentBrief) => {
          if (closed || !taskWrites.has(requestId)) return;
          const result = sentBrief === undefined ? task : { ...task, sentBrief };
          if (unpriced.has(requestId)) {
            // The Board's read after the write follows with what they may see now.
            tasks.set(requestId, { ...result, spentUsd: null });
            return;
          }
          tasks.set(requestId, result);
          const intent = store.state().operations.get(requestId)?.intent;
          // A Take's row and an edit's words stand at once: the Board's read after it follows.
          if (
            intent?.kind !== "task-source" ||
            (intent.write.kind !== "task-take" && intent.write.kind !== "task-edit") ||
            intent.appId === null
          )
            return;
          const board = specOf("hqAppTasks", { orgId: intent.orgId, appId: intent.appId });
          const held = readsOfState(store.state()).fact("hqAppTasks", board.id);
          if (held.kind !== "known") return;
          const before = held.value.tasks.find((row) => row.id === task.id);
          if (
            before === undefined ||
            (intent.write.kind === "task-take" && before.state !== "queued")
          )
            return;
          // A write answers only its task. Needs and history come from the Board read.
          const answered = {
            ...(before.needs === undefined ? {} : { needs: before.needs }),
            ...(before.history === undefined ? {} : { history: before.history }),
            ...task,
          };
          reads.answered(board, {
            ...held.value,
            tasks: held.value.tasks.map((row) => (row === before ? answered : row)),
          });
        },
        answeredPlan: (requestId, answered) => {
          if (closed || !taskWrites.has(requestId)) return;
          plans.set(
            requestId,
            unpriced.has(requestId)
              ? answered.map((task) => ({ ...task, spentUsd: null }))
              : answered,
          );
        },
        away: (orgId) => hqAwayAnswer(hqLineOf(readsOfState(store.state()), orgId)),
      }),
    },
  });

  const write = async (
    key: OrgSettingKey | AppSettingKey,
    change: TaskSourceWrite,
    typed?: TypedSecrets,
  ): Promise<string> => {
    const family = taskSourceWriteSetting(change);
    // A write to one task is recorded by its task, a put by its card; every other write by the
    // setting it changes.
    const { id, scope } = requestRecordOf(key, change, family);
    if (change.kind === "task-message") {
      const read = readsOfState(store.state());
      const latest = read.fact("hqTaskSourceRequest", id);
      if (latest.kind === "known") {
        const record = read.operation(latest.value.requestId);
        const previous = record?.intent.kind === "task-source" ? record.intent.write : undefined;
        // The request is published before its operation starts. After it starts, its own state
        // admits another send only after a refusal or a lost answer, or for a newer question.
        if (
          record === undefined ||
          (previous?.kind === "task-message" &&
            previous.askedAt === change.askedAt &&
            (record.submission === "recorded" || record.receipt?.acceptance.kind === "accepted"))
        )
          return latest.value.requestId;
      }
    }
    const requestId = options.makeId();
    if (family === "hqAppTasks") taskWrites.add(requestId);
    const spec = specOf(family, key as never);
    if (typed !== undefined) secrets.set(requestId, typed);
    commitOwn(store, "hqTaskSourceRequest", scope, id, { requestId, refreshed: false });
    if (change.kind === "webhook-make" && "appId" in key) {
      revealedFor.set(requestId, { key, epoch: epochs.get(settingId(key)) ?? 0 });
      publish(key, requestId, null);
    }
    try {
      await Effect.runPromise(
        operations.submit(
          {
            kind: "task-source",
            orgId: key.orgId,
            appId: "appId" in key ? key.appId : null,
            write: change,
          },
          requestId,
        ),
      );
      return requestId;
    } finally {
      taskWrites.delete(requestId);
      unpriced.delete(requestId);
      secrets.delete(requestId);
      revealedFor.delete(requestId);
      if (!closed && change.kind !== "task-message") {
        reads.readAfterWrite(spec, () => {
          if (change.kind === "task-take") return;
          const latest = readsOfState(store.state()).fact("hqTaskSourceRequest", id);
          if (latest.kind === "known" && latest.value.requestId === requestId)
            commitOwn(store, "hqTaskSourceRequest", scope, id, { requestId, refreshed: true });
        });
        // HQ renames or drops applications' Slack channels as Slack connects again — to another
        // workspace, all of them (`mate-hq spec/protocol.md` § Slack, Discord and the GitHub webhook) — and
        // the bot it connects is in channels of its own; Discord keeps its channels.
        if (change.kind === "slack-connect" || change.kind === "slack-disconnect") {
          const ofOrg = (held: string) => (JSON.parse(held) as [string])[0] === key.orgId;
          reads.againEvery("hqAppSlack", ofOrg);
          reads.againEvery("hqSlackChannels", ofOrg);
        }
      }
    }
  };

  /**
   * Asks HQ for the manifest GitHub makes the organization's app from: the answer, for the
   * screen to post to GitHub, or `null` where HQ refused or did not answer — its words are the
   * GitHub setting's action.
   */
  const githubManifest = async (
    key: OrgSettingKey,
    request: HqGithubManifestRequest,
  ): Promise<HqGithubManifestView | null> => {
    const requestId = await write(key, { kind: "github-manifest", ...request });
    const view = manifests.get(requestId) ?? null;
    manifests.delete(requestId);
    return view;
  };

  /**
   * Asks HQ for GitHub's page installing the app on another account or more repositories: its
   * address with a one-time state, for the screen to open, or `null` where HQ refused or did not
   * answer — its words are the GitHub setting's action.
   */
  const githubInstall = async (
    key: OrgSettingKey,
    githubAppId: number,
    returnTo: string,
  ): Promise<string | null> => {
    const requestId = await write(key, { kind: "github-install", githubAppId, returnTo });
    const url = links.get(requestId) ?? null;
    links.delete(requestId);
    return url;
  };

  /**
   * A write to a task on the Board whose answer is the task as it stands: that task, for the surface
   * that pressed (a put's card answers its agent with the task's id), or `null` where HQ refused or
   * did not answer — its words are the write's action.
   */
  const taskWrite = async (
    key: AppSettingKey,
    change: Extract<
      TaskSourceWrite,
      {
        readonly kind:
          | "task-put"
          | "task-done"
          | "task-approve"
          | "task-dismiss"
          | "task-need-drop"
          | "task-edit";
      }
    >,
  ): Promise<TaskResult | null> => {
    const requestId = await write(key, change);
    const task = tasks.get(requestId) ?? null;
    tasks.delete(requestId);
    return task;
  };

  /**
   * A write to a task whose press acts on how HQ answered it (`taskWriteAnswer`): a crew that
   * holds the task lets it go only once HQ took it back, or refused to give it.
   */
  const taskAnswer = async (
    key: AppSettingKey,
    change: Extract<TaskSourceWrite, { readonly kind: "task-take" | "task-release" }>,
  ) => {
    const requestId = await write(key, change);
    const answered = tasks.delete(requestId);
    return taskWriteAnswer(readsOfState(store.state()).operation(requestId), answered);
  };

  return {
    accessChanged: () => {
      for (const requestId of taskWrites) unpriced.add(requestId);
      for (const [requestId, task] of tasks) tasks.set(requestId, { ...task, spentUsd: null });
      for (const [requestId, answered] of plans)
        plans.set(
          requestId,
          answered.map((task) => ({ ...task, spentUsd: null })),
        );
      for (const family of ["hqTaskLimits", "hqAppTasks", "hqAppNamedTasks"] as const)
        reads.againEvery(family, () => true);
    },
    githubManifest,
    githubInstall,
    /**
     * Puts work on the Board, pressed on `card`: the task queued, or `null`. A New task's
     * `pictures` go first, each named in the brief where its label stands.
     */
    putTask: (
      key: AppSettingKey,
      card: string,
      request: HqPutTaskRequest,
      pictures?: ReadonlyArray<Blob>,
    ) =>
      taskWrite(key, {
        kind: "task-put",
        card,
        request,
        ...(pictures === undefined || pictures.length === 0 ? {} : { pictures }),
      }),
    /**
     * Puts a plan on the Board from a conversation, pressed on `card`, all or nothing: its tasks in
     * the plan's order, or `null` where HQ refused or did not answer.
     */
    planTasks: async (
      key: AppSettingKey,
      card: string,
      request: Omit<HqPlanTasksRequest, "requestId">,
    ): Promise<ReadonlyArray<HqAppTask> | null> => {
      const requestId = await write(key, { kind: "task-plan", card, request });
      const answered = plans.get(requestId) ?? null;
      plans.delete(requestId);
      return answered;
    },
    /** Drops one of a held task's needs: the task as it stands, or `null`. */
    dropNeed: (key: AppSettingKey, taskId: string, neededId: string) =>
      taskWrite(key, { kind: "task-need-drop", taskId, neededId }),
    /** Changes a person's put's title or brief: the task with its new words, or `null`. */
    editTask: (key: AppSettingKey, taskId: string, request: HqEditTaskRequest) =>
      taskWrite(key, { kind: "task-edit", taskId, request }),
    /** Takes a queued task for one of the person's own Mates, or onto its `crew`: how HQ answered. */
    takeTask: (
      key: AppSettingKey,
      taskId: string,
      mateProjectId: string,
      crew?: HqTakeTaskRequest["crew"],
    ) =>
      taskAnswer(key, {
        kind: "task-take",
        taskId,
        mateProjectId,
        ...(crew === undefined ? {} : { crew }),
      }),
    /** Puts a taken task back on the Board's queue: how HQ answered. */
    releaseTask: (key: AppSettingKey, taskId: string) =>
      taskAnswer(key, { kind: "task-release", taskId }),
    doneTask: (key: AppSettingKey, taskId: string) => taskWrite(key, { kind: "task-done", taskId }),
    /** Accepts a task held for approval, in the words marked `wordsMark`: it queued, or `null`. */
    approveTask: (key: AppSettingKey, taskId: string, wordsMark?: string) =>
      taskWrite(key, { kind: "task-approve", taskId, wordsMark }),
    /** Dismisses a task held for approval: the task stopped, or `null`. */
    dismissTask: (key: AppSettingKey, taskId: string) =>
      taskWrite(key, { kind: "task-dismiss", taskId }),
    /** Asks a failed standalone task's Mate to try it again: HQ keeps the retry, or refuses it. */
    retryTask: (key: AppSettingKey, taskId: string) => write(key, { kind: "task-retry", taskId }),
    /** Stops a task and returns this stop's receipt. */
    stopTask: async (key: AppSettingKey, taskId: string) => {
      const requestId = await write(key, { kind: "task-stop", taskId });
      return taskSourceWriteAction(readsOfState(store.state()).operation(requestId));
    },
    /** Reads an organization's setting while a screen shows it. */
    demandOrg: (family: OrgSetting, key: OrgSettingKey) => demandFollowed(specOf(family, key), key),
    /** Reads an application's setting while a screen shows it. */
    demandApp: (family: AppSetting, key: AppSettingKey) => demandFollowed(specOf(family, key), key),
    /** Reads a setting of one of the organization's GitHub repositories while a screen shows it. */
    demandRepo: (family: RepoSetting, key: RepoSettingKey) =>
      demandFollowed(specOf(family, key), key),
    wantTask,
    schedulesAfterDecision: (key: AppSettingKey) => {
      const spec = specOf("hqAppSchedules", key);
      const after = reads.started(spec);
      reads.again(spec);
      return after;
    },
    again: (family: TaskSourceSetting, key: SettingKey) =>
      reads.again(specOf(family, key as never)),
    write,
    /** While a screen shows an application's webhooks: a secret HQ answered there stays shown. */
    holdWebhooks: (key: AppSettingKey): (() => void) => {
      const id = settingId(key);
      views.set(id, (views.get(id) ?? 0) + 1);
      return () => {
        const count = (views.get(id) ?? 1) - 1;
        views.set(id, count);
        if (count > 0 || closed) return;
        epochs.set(id, (epochs.get(id) ?? 0) + 1);
        forget(key);
      };
    },
    close: () => {
      if (closed) return;
      for (const id of views.keys()) {
        const [orgId, appId] = JSON.parse(id) as [string, string];
        forget({ orgId, appId });
      }
      closed = true;
      for (const entry of following.values()) entry.stop();
      following.clear();
      named.clear();
      secrets.clear();
      manifests.clear();
      tasks.clear();
      plans.clear();
      revealedFor.clear();
      views.clear();
      epochs.clear();
      reads.close();
    },
  };
}
