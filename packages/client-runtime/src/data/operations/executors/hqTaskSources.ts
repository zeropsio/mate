/**
 * HQ as the owner of the settings' writes for Slack, Discord, webhooks, schedules and task limits.
 * HQ keeps no request id for them: a lost answer is read in the setting once it is read again. The
 * tokens and secrets typed for a connection come from the screen they were typed into, for their
 * own request only, and are gone once sent: never retried, never in a refusal's words.
 */
import * as Effect from "effect/Effect";
import type { HqGithubManifestView } from "@t3tools/shared/hqGithub";
import { boardPutRequestId, type HqAppTask, type HqWebhookView } from "@t3tools/shared/hqIntake";
import { briefWithPictures } from "@t3tools/shared/taskPictures";
import { HqError, type HqApi } from "../../../zerops/hq/client.ts";
import { ASK_CHANGED_WORDS, EDIT_CHANGED_WORDS } from "../../../zerops/hq/refusals.ts";
import type { OperationExecutor } from "../coordinator.ts";
import type { TaskSourceWrite } from "../hqTaskSources.ts";

export type TaskSourceWrites = Pick<
  HqApi,
  | "connectSlack"
  | "disconnectSlack"
  | "connectDiscord"
  | "disconnectDiscord"
  | "setAppSlackChannel"
  | "setAppDiscordChannel"
  | "stopAppChannel"
  | "makeWebhook"
  | "deleteWebhook"
  | "makeSchedule"
  | "adoptSchedule"
  | "deleteSchedule"
  | "setTaskLimits"
  | "stopAppTask"
  | "putAppTask"
  | "putTaskPicture"
  | "planAppTasks"
  | "dropAppTaskNeed"
  | "editAppTask"
  | "takeAppTask"
  | "releaseAppTask"
  | "doneAppTask"
  | "approveAppTask"
  | "dismissAppTask"
  | "retryAppTask"
  | "messageAppTask"
  | "githubManifest"
  | "githubForget"
  | "githubInstall"
  | "githubAcceptInstallation"
  | "githubSuspendInstallation"
  | "githubResumeInstallation"
>;

/** The secrets typed for one connection, by their field's name. */
export type TypedSecrets = Readonly<Record<string, string>>;

/**
 * HQ's refusal of an install link, an Accept or a Suspend in words: an installation or app HQ no
 * longer holds is gone, and an app
 * whose key GitHub no longer takes is gone. `undefined`: HQ's own words stand.
 */
function installationRefusal(cause: HqError, of: "installation" | "app"): string | undefined {
  if (cause.code === "not_found")
    return of === "app"
      ? "That GitHub app is no longer in this organization."
      : "That installation is gone from GitHub.";
  if (of === "app" && cause.reason === "github_unavailable")
    return "GitHub didn't take this app's key. Check the app on GitHub, or remove it and add another.";
  return undefined;
}

/**
 * HQ's refusal of a task's stop in words: a person who is no Owner or Admin may not, and a task
 * that ended meanwhile has nothing to stop.
 * `undefined`: HQ's own words stand.
 */
function taskStopRefusal(cause: HqError): string | undefined {
  if (cause.status === 403)
    return "Only the person who put it, the person who took it, or an Owner or Admin can stop a task.";
  if (cause.reason === "task_not_found") return "That task has ended already.";
  return undefined;
}

/**
 * HQ's refusal of a write to a task on the Board in words: one no longer where the write needs it
 * (taken by somebody else meanwhile, released, ended) says so. `undefined`: HQ's own words stand.
 */
function boardRefusal(cause: HqError, write: TaskSourceWrite["kind"]): string | undefined {
  if (cause.reason === "task_not_found") return "That task is no longer on the Board.";
  if (cause.reason === "not_task_putter")
    return "Only the person who put this task on the Board lets its Mate try again.";
  if (cause.reason === "task_not_retryable")
    return "This task can't be tried again now. Look at the Board again.";
  if (cause.reason === "too_many_messages")
    return "Its Mate has too many messages waiting. Try again in a while.";
  // A Take into a Mate whose server reads no task of the task's source (a New task, protocol 2).
  if (cause.reason === "mate_cannot_read_source")
    return "That Mate can’t take this task until it is updated.";
  // A Take onto a crew of a Mate whose server starts no crew on a taken task (Board protocol 6).
  if (cause.reason === "mate_cannot_take_crew")
    return "That Mate can’t start a crew on a Board task until it is updated.";
  if (cause.reason === "plan_cycle")
    return "Tasks of this plan wait for each other, so it cannot go on the Board. Ask the Mate to propose it again.";
  if (cause.reason === "plan_key")
    return "A task of this plan has no key of its own, or waits for a task outside the plan and the Board. Ask the Mate to propose it again.";
  if (cause.reason === "need_other_app")
    return "A task of this plan waits for a task of another project.";
  if (cause.reason === "too_many")
    return "A plan puts at most 20 tasks on the Board, each waiting for at most 20.";
  if (cause.reason === "need")
    return "A task here waits for a task this organization does not have.";
  if (cause.reason === "request_reused")
    return "This card's put was already used for other work. Ask the Mate to propose it again.";
  if (cause.reason === "mate_not_in_app")
    return write === "task-take"
      ? "That Mate is no longer in this project. Take it into another of your Mates."
      : "This Mate is no longer in the project, so it cannot put work on its Board.";
  if (cause.reason === "answers") return "The Mate that proposed this is no longer in Mate.";
  if (cause.reason === "need_not_found") return "That task no longer waits for it.";
  if (cause.reason === "task_not_held") return "This task waits for no other task now.";
  if (write === "task-edit" && cause.reason === "ask_changed") return EDIT_CHANGED_WORDS;
  if (cause.reason === "ask_changed") return ASK_CHANGED_WORDS;
  if (cause.reason === "task_not_awaiting") return "This task no longer waits for approval.";
  if (cause.reason === "not_owner_or_admin")
    return "Only an owner or admin accepts or dismisses a task from outside the team.";
  if (cause.reason === "not_need_dropper")
    return "Only the person who put this task on the Board, or an owner or admin, drops what it waits for.";
  // The permission's own words (`hq/refusals`), before a conflict's general ones.
  if (cause.reason === "task_started" || cause.reason === "not_editor") return cause.message;
  if (write === "task-message") return cause.message;
  if (write === "task-edit" && cause.status === 400)
    return "A title holds 1 to 120 characters and a brief 1 to 8,000.";
  if (cause.status === 409) return "That task moved meanwhile. Look at the Board again.";
  return undefined;
}

/**
 * Why picture `n` of a brief was not kept, in the person's words: what the Board keeps of a picture,
 * a project gone or out of sight, a put the person may not make, or a picture that did not go
 * through and goes again with the next press.
 */
function pictureRefusal(cause: unknown, n: number): string {
  const picture = `Picture ${String(n)}`;
  if (!(cause instanceof HqError) || cause.kind !== "refused")
    return `${picture} didn't go through, so nothing was put. Try again.`;
  if (cause.status === 413 || cause.code === "too_large")
    return `${picture} is too large to keep: 20 MB at most.`;
  if (cause.status === 400)
    return `${picture} isn't one the Board keeps: PNG, JPEG, GIF, WebP or AVIF.`;
  // HQ answers a person who does not see the application as it answers one that is gone.
  if (cause.status === 404) return "This project is gone or no longer yours to see.";
  if (cause.status === 403) return "You can't put tasks on this Board.";
  return `${picture} wasn't kept: ${cause.message}`;
}

export function makeTaskSourceExecutor(options: {
  readonly api: TaskSourceWrites;
  readonly current: () => boolean;
  /** The secrets typed for this request, moved out: `undefined` once taken, or never given. */
  readonly takeSecrets: (requestId: string) => TypedSecrets | undefined;
  /** HQ's answer to a webhook made: its URL and its secret, shown this once. */
  readonly revealed: (requestId: string, view: HqWebhookView) => void;
  /** HQ's manifest for the organization's GitHub app, for the screen that asked for it alone. */
  readonly manifested: (requestId: string, view: HqGithubManifestView) => void;
  /** HQ's install link for the organization's GitHub app, for the screen that asked for it alone. */
  readonly linked: (requestId: string, url: string) => void;
  /** The task as HQ answered a write to it (a put, take, release, done, drop), for its request. */
  readonly answeredTask: (requestId: string, task: HqAppTask, sentBrief?: string) => void;
  /** A plan's tasks as HQ put them, in its order, for its request. */
  readonly answeredPlan: (requestId: string, tasks: ReadonlyArray<HqAppTask>) => void;
  /** HQ's words while it is away from this organization (`hqAwayAnswer`); `null`: it is not. */
  readonly away: (orgId: string) => string | null;
}): OperationExecutor {
  const refused = (message: string) => ({ outcome: "definitive-refusal" as const, message });
  return {
    isCurrent: options.current,
    submit: (requestId, intent) =>
      Effect.gen(function* () {
        if (!options.current())
          return yield* Effect.fail(refused("This Zerops sign-in has ended."));
        if (intent.kind !== "task-source")
          return yield* Effect.fail(refused("This action is unavailable."));
        // HQ away since it last answered here: answered at once, nothing sent (`hqLink`).
        const away = options.away(intent.orgId);
        if (away !== null)
          return yield* Effect.fail({
            outcome: "definitive-refusal" as const,
            message: away,
            writeNotSent: true,
          });
        const { api } = options;
        const { write } = intent;
        const appId = intent.appId ?? "";
        // A connection's secrets, taken once whatever the call: never kept past it.
        const secrets =
          write.kind === "slack-connect" || write.kind === "discord-connect"
            ? options.takeSecrets(requestId)
            : undefined;
        const call = (): Promise<unknown> => {
          switch (write.kind) {
            case "slack-connect": {
              // Both to connect; once connected, either alone replaces the one HQ holds.
              const botToken = secrets?.botToken;
              const signingSecret = secrets?.signingSecret;
              if (botToken === undefined && signingSecret === undefined)
                return Promise.reject(refused("Enter the token and the secret again."));
              return api.connectSlack({
                ...(botToken === undefined ? {} : { botToken }),
                ...(signingSecret === undefined ? {} : { signingSecret }),
              });
            }
            case "slack-disconnect":
              return api.disconnectSlack(write.seen);
            case "discord-connect": {
              const botToken = secrets?.botToken;
              if (botToken === undefined) return Promise.reject(refused("Enter the token again."));
              return api.connectDiscord({
                applicationId: write.applicationId,
                publicKey: write.publicKey,
                botToken,
              });
            }
            case "discord-disconnect":
              return api.disconnectDiscord(write.seen);
            case "channel":
              return write.source === "slack"
                ? api.setAppSlackChannel(appId, { channelId: write.channelId })
                : api.setAppDiscordChannel(appId, {
                    channelId: write.channelId,
                    ...(write.approval === undefined ? {} : { approval: write.approval }),
                  });
            case "channel-stop":
              return api.stopAppChannel(appId, write.source, write.seen);
            case "webhook-make":
              return api.makeWebhook(appId, { name: write.name }).then((view) => {
                options.revealed(requestId, view);
              });
            case "webhook-delete":
              return api.deleteWebhook(appId, write.webhookId);
            case "schedule-make":
              return api.makeSchedule(appId, write.request);
            case "schedule-adopt":
              return api.adoptSchedule(appId, write.scheduleId, write.basis);
            case "schedule-delete":
              return api.deleteSchedule(appId, write.scheduleId);
            case "task-limits":
              return api.setTaskLimits(write.limits);
            case "task-stop":
              return api.stopAppTask(appId, write.taskId);
            case "task-put": {
              // One task per card however often it is sent — again after a lost answer, from
              // another tab or device: HQ keys the put by the card's own id and answers the task
              // the first send made. A send whose answer was lost goes once more under that id.
              const put = (brief: string) => {
                const request = {
                  ...write.request,
                  brief,
                  requestId: boardPutRequestId(write.request.from, write.card),
                };
                return api.putAppTask(appId, request).catch((cause: unknown) => {
                  if (cause instanceof HqError && cause.kind === "refused") throw cause;
                  return api.putAppTask(appId, request);
                });
              };
              // Its pictures first, one at a time in the brief's order: one not kept puts nothing,
              // and the next press keeps them all again under new paths.
              const keep = async (): Promise<ReadonlyArray<string>> => {
                const paths: string[] = [];
                for (const [index, picture] of (write.pictures ?? []).entries()) {
                  const kept = await api.putTaskPicture(appId, picture).catch((cause: unknown) => {
                    throw {
                      ...refused(pictureRefusal(cause, index + 1)),
                      writeNotSent: true as const,
                    };
                  });
                  paths.push(kept.path);
                }
                return paths;
              };
              return keep().then(async (paths) => {
                const brief = briefWithPictures(write.request.brief, paths);
                options.answeredTask(requestId, await put(brief), brief);
              });
            }
            case "task-plan": {
              // All or nothing, one plan per card however often it is sent: HQ answers a repeat
              // with the tasks the first send put (the put's own rule).
              const request = {
                ...write.request,
                requestId: boardPutRequestId(write.request.from, write.card),
              };
              const plan = () => api.planAppTasks(appId, request);
              return plan()
                .catch((cause: unknown) => {
                  if (cause instanceof HqError && cause.kind === "refused") throw cause;
                  return plan();
                })
                .then((tasks) => {
                  options.answeredPlan(requestId, tasks);
                });
            }
            case "task-need-drop":
              return api.dropAppTaskNeed(appId, write.taskId, write.neededId).then((task) => {
                options.answeredTask(requestId, task);
              });
            case "task-edit":
              return api.editAppTask(appId, write.taskId, write.request).then((task) => {
                options.answeredTask(requestId, task);
              });
            case "task-take":
              return api
                .takeAppTask(appId, write.taskId, {
                  mateProjectId: write.mateProjectId,
                  ...(write.crew === undefined ? {} : { crew: write.crew }),
                })
                .then((task) => {
                  options.answeredTask(requestId, task);
                });
            case "task-release":
              return api.releaseAppTask(appId, write.taskId).then((task) => {
                options.answeredTask(requestId, task);
              });
            case "task-done":
              return api.doneAppTask(appId, write.taskId).then((task) => {
                options.answeredTask(requestId, task);
              });
            case "task-approve":
              return api.approveAppTask(appId, write.taskId, write.wordsMark).then((task) => {
                options.answeredTask(requestId, task);
              });
            case "task-dismiss":
              return api.dismissAppTask(appId, write.taskId).then((task) => {
                options.answeredTask(requestId, task);
              });
            case "task-retry":
              return api.retryAppTask(appId, write.taskId);
            case "task-message":
              return api.messageAppTask(appId, write.taskId, { text: write.text });
            case "github-manifest":
              return api
                .githubManifest({
                  owner: write.owner,
                  name: write.name,
                  returnTo: write.returnTo,
                })
                .then((view) => {
                  options.manifested(requestId, view);
                });
            case "github-forget":
              return api.githubForget(write.githubAppId);
            case "github-install":
              return api
                .githubInstall(write.githubAppId, { returnTo: write.returnTo })
                .then((view) => {
                  options.linked(requestId, view.url);
                });
            case "github-accept":
              return api.githubAcceptInstallation(write.installationId);
            case "github-suspend":
              return api.githubSuspendInstallation(write.installationId);
            case "github-resume":
              return api.githubResumeInstallation(write.installationId);
          }
        };
        const pending = call();
        const typed = Object.values(secrets ?? {}).filter((value) => value.length > 0);
        yield* Effect.tryPromise({
          try: () => pending,
          catch: (cause) =>
            typeof cause === "object" && cause !== null && "outcome" in cause
              ? (cause as ReturnType<typeof refused>)
              : cause instanceof HqError && cause.kind === "refused"
                ? // HQ's refusal is said, never words that may echo what was typed.
                  refused(
                    (write.kind === "task-stop"
                      ? taskStopRefusal(cause)
                      : write.kind === "task-put" ||
                          write.kind === "task-plan" ||
                          write.kind === "task-need-drop" ||
                          write.kind === "task-edit" ||
                          write.kind === "task-take" ||
                          write.kind === "task-release" ||
                          write.kind === "task-done" ||
                          write.kind === "task-approve" ||
                          write.kind === "task-dismiss" ||
                          write.kind === "task-retry" ||
                          write.kind === "task-message"
                        ? boardRefusal(cause, write.kind)
                        : write.kind === "github-install" || write.kind === "github-forget"
                          ? installationRefusal(cause, "app")
                          : write.kind === "github-accept" ||
                              write.kind === "github-suspend" ||
                              write.kind === "github-resume"
                            ? installationRefusal(cause, "installation")
                            : write.kind === "schedule-adopt" && cause.reason === "schedule_changed"
                              ? "The schedule changed. Check its next run."
                              : write.kind === "schedule-make" && cause.reason === "decided"
                                ? "Someone already answered this card."
                                : undefined) ??
                      (typed.some((value) => cause.message.includes(value))
                        ? "What was entered wasn't accepted."
                        : cause.message),
                  )
                : {
                    outcome: "uncertain-acceptance" as const,
                    message:
                      write.kind === "task-message" && cause instanceof HqError
                        ? cause.message
                        : "This change may have gone through. Check it before trying again.",
                  },
        });
        if (!options.current())
          return yield* Effect.fail({
            outcome: "uncertain-acceptance",
            message: "The account changed before the answer came.",
          } as const);
        return {
          requestId,
          operationId: requestId,
          executor: "hq",
          handles: [intent.appId ?? intent.orgId],
          affected: [],
          acceptance: { kind: "accepted" },
          outcome: { kind: "succeeded", evidence: "This change was answered." },
        };
      }),
  };
}
