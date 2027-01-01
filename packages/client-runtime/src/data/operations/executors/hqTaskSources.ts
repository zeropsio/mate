/**
 * HQ as the owner of the settings' writes for Slack, Discord, webhooks, schedules and task limits.
 * HQ keeps a press on a task under its request id (`isTaskPress`), and what a put, a plan, an edit,
 * a dropped need, a message, a webhook or a schedule made (`isReplayedWrite`): their lost answer is
 * asked for by the same request again. Any other write's lost answer is read in the setting once it
 * is read again. The tokens and secrets typed for a connection come from the screen they were typed into, for their
 * own request only, and are gone once sent: never retried, never in a refusal's words.
 */
import * as Effect from "effect/Effect";
import type { HqWriteCommit } from "@t3tools/shared/hqStream";
import type { HqGithubManifestView } from "@t3tools/shared/hqGithub";
import {
  boardPutRequestId,
  type HqPlanPut,
  type HqTaskPut,
  type HqWebhookView,
} from "@t3tools/shared/hqIntake";
import { briefWithPictures } from "@t3tools/shared/taskPictures";
import { HqError, type HqApi } from "../../../zerops/hq/client.ts";
import { ASK_CHANGED_WORDS, HQ_NOT_OPEN } from "../../../zerops/hq/refusals.ts";
import type { OperationReceipt } from "../../model.ts";
import { boardRefusal } from "../boardRefusal.ts";
import type { OperationExecutor } from "../coordinator.ts";
import { isTaskPress, keptTaskWrite, type TaskPressWrite } from "../hqTaskSources.ts";
import { faultOf, settlePressOf } from "./hq.ts";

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
  | "pressAppTask"
  | "settlePress"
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

/** The numbered request of a task press; `undefined` where it names no mark of the task. */
const taskPress = (
  api: TaskSourceWrites,
  appId: string,
  requestId: string,
  write: TaskPressWrite,
): Promise<Partial<HqWriteCommit>> | undefined => {
  const kept = keptTaskWrite(write);
  if (kept === undefined) return undefined;
  const { taskId } = kept;
  switch (kept.kind) {
    case "task-take":
      return api.pressAppTask(appId, taskId, "take", {
        requestId,
        wordsMark: kept.wordsMark,
        mateProjectId: kept.mateProjectId,
        ...(write.kind !== "task-take" || write.crew === undefined ? {} : { crew: write.crew }),
      });
    case "task-approve":
    case "task-dismiss":
      return api.pressAppTask(appId, taskId, kept.kind === "task-approve" ? "approve" : "dismiss", {
        requestId,
        wordsMark: kept.wordsMark,
      });
    case "task-release":
    case "task-done":
    case "task-retry":
      return api.pressAppTask(
        appId,
        taskId,
        kept.kind === "task-release" ? "release" : kept.kind === "task-done" ? "done" : "retry",
        { requestId, basis: kept.basis },
      );
  }
};

/** HQ's answer to a task press as a fault: its refusal in the Board's words. */
const taskPressFault = (
  cause: unknown,
  write: TaskPressWrite["kind"],
  called: (userId: string) => string | undefined,
) => {
  const fault = faultOf(cause, true);
  const words =
    cause instanceof HqError && cause.kind === "refused"
      ? boardRefusal(cause, write, cause.taker === undefined ? undefined : called(cause.taker))
      : undefined;
  return words === undefined ? fault : { ...fault, message: words };
};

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
  /** The task a put's card stands for, and whether this put made it, for its request. */
  readonly answeredTask: (requestId: string, put: HqTaskPut) => void;
  /** The same of a plan's tasks, in the plan's order. */
  readonly answeredPlan: (requestId: string, put: HqPlanPut) => void;
  /** HQ's words while it is away from this organization (`hqAwayAnswer`); `null`: it is not. */
  readonly away: (orgId: string) => string | null;
  /** Another person of the organization as the screens call them; `undefined`: the reader, or unnamed. */
  readonly called: (orgId: string, userId: string) => string | undefined;
}): OperationExecutor {
  const refused = (message: string) => ({ outcome: "definitive-refusal" as const, message });
  const markless = () => Promise.reject({ ...refused(ASK_CHANGED_WORDS), writeNotSent: true });
  /** Where HQ keeps a put's pictures while its answer is open: its repeat names the same ones. */
  const picturePaths = new Map<string, ReadonlyArray<string>>();
  return {
    isCurrent: options.current,
    settlePress: settlePressOf(() => (options.current() ? options.api : null)),
    submit: (requestId, intent, canSend) =>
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
        const accepted = (committed?: HqWriteCommit["committed"]): OperationReceipt => ({
          requestId,
          operationId: requestId,
          executor: "hq",
          handles: [intent.appId ?? intent.orgId],
          affected: [],
          acceptance: { kind: "accepted", ...(committed === undefined ? {} : { committed }) },
          outcome: { kind: "succeeded", evidence: "This change was answered." },
        });
        if (isTaskPress(write)) {
          if (canSend?.() === false)
            return yield* Effect.fail({ outcome: "transient" as const, message: HQ_NOT_OPEN });
          const sent = taskPress(api, appId, requestId, write);
          if (sent === undefined)
            return yield* Effect.fail({ ...refused(ASK_CHANGED_WORDS), writeNotSent: true });
          const { committed } = yield* Effect.tryPromise({
            try: () => sent,
            catch: (cause) =>
              taskPressFault(cause, write.kind, (userId) => options.called(intent.orgId, userId)),
          });
          return accepted(committed);
        }
        // A connection's secrets, taken once whatever the call: never kept past it.
        const secrets =
          write.kind === "slack-connect" || write.kind === "discord-connect"
            ? options.takeSecrets(requestId)
            : undefined;
        let committed: HqWriteCommit["committed"] | undefined;
        const noted = (commit: Partial<HqWriteCommit>) => {
          committed = commit.committed;
        };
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
              return api.makeWebhook(appId, { requestId, name: write.name }).then((view) => {
                options.revealed(requestId, view);
              });
            case "webhook-delete":
              return api.deleteWebhook(appId, write.webhookId);
            case "schedule-make":
              return api.makeSchedule(appId, { ...write.request, requestId }).then(noted);
            case "schedule-adopt":
              return api.adoptSchedule(appId, write.scheduleId, write.basis);
            case "schedule-delete":
              return api.deleteSchedule(appId, write.scheduleId);
            case "task-limits":
              return api.setTaskLimits(write.limits);
            case "task-stop":
              return api.stopAppTask(appId, write.taskId);
            case "task-put": {
              // One task per card however often it is pressed, from any tab or device: HQ keys the
              // put by the card's own id, and answers a later press with the task the first made.
              // Its pictures first, one at a time in the brief's order: one not kept puts nothing,
              // and the next press keeps them all again under new paths.
              const keep = async (): Promise<ReadonlyArray<string>> => {
                const held = picturePaths.get(requestId);
                if (held !== undefined) return held;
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
                if (paths.length > 0) picturePaths.set(requestId, paths);
                return paths;
              };
              return keep()
                .then((paths) =>
                  api.putAppTask(appId, {
                    ...write.request,
                    brief: briefWithPictures(write.request.brief, paths),
                    requestId: boardPutRequestId(write.request.from, write.card),
                    pressId: requestId,
                  }),
                )
                .then((put) => {
                  options.answeredTask(requestId, { taskId: put.taskId, made: put.made });
                  noted(put);
                });
            }
            case "task-plan": {
              // All or nothing, one plan per card, by the put's own rule.
              return api
                .planAppTasks(appId, {
                  ...write.request,
                  requestId: boardPutRequestId(write.request.from, write.card),
                  pressId: requestId,
                })
                .then((put) => {
                  options.answeredPlan(requestId, { taskIds: put.taskIds, made: put.made });
                  noted(put);
                });
            }
            case "task-need-drop":
              return write.wordsMark
                ? api
                    .dropAppTaskNeed(appId, write.taskId, write.neededId, {
                      requestId,
                      wordsMark: write.wordsMark,
                    })
                    .then(noted)
                : markless();
            case "task-edit":
              return write.request.wordsMark
                ? api.editAppTask(appId, write.taskId, { ...write.request, requestId }).then(noted)
                : markless();
            case "task-message":
              return write.basis
                ? api
                    .messageAppTask(appId, write.taskId, {
                      requestId,
                      basis: write.basis,
                      text: write.text,
                    })
                    .then(noted)
                : markless();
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
                                : write.kind === "webhook-make" &&
                                    cause.reason === "webhook_not_found"
                                  ? "This webhook was removed."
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
        return accepted(committed);
      }).pipe(
        Effect.tapError((fault) =>
          Effect.sync(() => {
            if (fault.outcome === "definitive-refusal") picturePaths.delete(requestId);
          }),
        ),
        Effect.tap(() =>
          Effect.sync(() => {
            picturePaths.delete(requestId);
          }),
        ),
      ),
  };
}
