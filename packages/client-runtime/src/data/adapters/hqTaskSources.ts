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
  HqPlanPut,
  HqPlanTasksRequest,
  HqPutTaskRequest,
  HqTakeTaskRequest,
  HqTaskPut,
  HqWebhookView,
} from "@t3tools/shared/hqIntake";
import * as Clock from "effect/Clock";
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
import { makeOperations, type PressPort } from "../operations/coordinator.ts";
import {
  makeTaskSourceExecutor,
  type TaskSourceWrites,
  type TypedSecrets,
} from "../operations/executors/hqTaskSources.ts";
import {
  isReplayedWrite,
  keptTaskWrite,
  taskSourceWriteSetting,
  type SavedTaskPress,
  type TaskPressWrite,
  type TaskSourceWrite,
} from "../operations/hqTaskSources.ts";
import {
  taskSourceWriteAction,
  taskWriteAnswer,
  type TaskWriteAnswer,
} from "../projections/hqTaskSources.ts";
import { hqAwayAnswer, hqLineOf } from "../projections/hqLink.ts";
import { zeropsPeople, zeropsViewerId } from "../projections/zeropsPeople.ts";
import type { OperationRecord, ScopeKey } from "../model.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { CHANGE_PRESS_WORDS } from "../../zerops/work/changePress.ts";
import { sameValue } from "../projections/equal.ts";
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

/**
 * The task press this browser kept before a reload, or one of another tab, as this account's own
 * latest write to its task: every surface says it is being checked. One pressed here since stands.
 */
export function returnTaskPress(store: AccountStore, press: SavedTaskPress): void {
  const { requestId, orgId, appId, write, sentAt } = press;
  const { operations } = store.state();
  if (!operations.has(requestId)) {
    store.dispatch({
      kind: "operation-recorded",
      requestId,
      intent: { kind: "task-source", orgId, appId, write },
      sentAt,
    });
    store.dispatch({ kind: "operation-uncertain", requestId });
  }
  const { id, scope } = requestRecordOf({ orgId, appId }, write, "hqAppTasks");
  const latest = readsOfState(store.state()).fact("hqTaskSourceRequest", id);
  if (latest.kind === "known") {
    if (latest.value.requestId === requestId) return;
    const held = operations.get(latest.value.requestId);
    if (held !== undefined && (held.sentAt ?? 0) >= sentAt) return;
  }
  commitOwn(store, "hqTaskSourceRequest", scope, id, { requestId, refreshed: false });
}

/** The open screens saying where tasks' writes stand, by account. */
const shownWrites = new WeakMap<AccountStore, Set<(press: SavedTaskPress) => boolean>>();

/**
 * A screen says where the writes to these tasks stand, every kind of them or the one it `says`,
 * until the returned release: a refusal that comes back late is read there.
 */
export function showTaskWrites(
  store: AccountStore,
  key: AppSettingKey,
  taskIds: ReadonlyArray<string>,
  says: "every" | TaskPressWrite["kind"] = "every",
): () => void {
  const screens = shownWrites.get(store) ?? new Set();
  shownWrites.set(store, screens);
  const screen = ({ orgId, appId, write }: SavedTaskPress) =>
    orgId === key.orgId &&
    appId === key.appId &&
    taskIds.includes(write.taskId) &&
    (says === "every" || says === write.kind);
  screens.add(screen);
  return () => void screens.delete(screen);
}

/** Whether an open screen says where the press stands (`showTaskWrites`). */
export const taskWritesShown = (store: AccountStore, press: SavedTaskPress): boolean =>
  [...(shownWrites.get(store) ?? [])].some((screen) => screen(press));

/** A press `returnTaskPress` brought here is another window's to end: unanswered, it holds its task no more. */
export function letTaskPressGo(store: AccountStore, press: SavedTaskPress): void {
  const { requestId, orgId, appId, write } = press;
  const { id, scope } = requestRecordOf({ orgId, appId }, write, "hqAppTasks");
  const read = readsOfState(store.state());
  const latest = read.fact("hqTaskSourceRequest", id);
  if (latest.kind !== "known" || latest.value.requestId !== requestId) return;
  const held = read.operation(requestId);
  if (held?.receipt !== null) return;
  if (held.submission !== "uncertain" && held.submission !== "uncertain-unasked") return;
  commitOwn(store, "hqTaskSourceRequest", scope, id, { requestId: "", refreshed: true });
}

/** A press on a task HQ has not answered yet as this account knows it: sent, on its way or lost. */
const awaitsAnswer = ({ intent, receipt, submission }: OperationRecord): boolean =>
  intent.kind === "task-source" &&
  keptTaskWrite(intent.write) !== undefined &&
  receipt === null &&
  submission !== "unsent";

/** What a press asks of its task, whatever it saw there: two such presses are one intention. */
const askedOf = (write: TaskSourceWrite) => ({ ...write, basis: undefined, wordsMark: undefined });

/** A write's words, without where its conversation stood as it was pressed. */
const unplaced = (write: TaskSourceWrite): object =>
  write.kind === "task-put" && write.request.from !== undefined
    ? {
        ...write,
        request: { ...write.request, from: { ...write.request.from, itemId: undefined } },
      }
    : write;

/** Whether two writes ask the same; pictures are the same files, not files that look alike. */
const sameWrite = (held: TaskSourceWrite, next: TaskSourceWrite): boolean => {
  const pictures = (write: TaskSourceWrite) =>
    write.kind === "task-put" ? (write.pictures ?? []) : [];
  const files = pictures(next);
  return (
    pictures(held).length === files.length &&
    pictures(held).every((file, index) => file === files[index]) &&
    sameValue(
      { ...unplaced(held), pictures: undefined },
      { ...unplaced(next), pictures: undefined },
    )
  );
};

/** A webhook's answer as a list holds it: never its secret. */
const withoutSecret = ({ secret: _secret, ...view }: HqWebhookView): HqWebhookView => view;

export function makeTaskSourceSettings(options: {
  readonly store: AccountStore;
  readonly api: TaskSourceApi;
  readonly makeId: () => string;
  /** The organization these writes go to; absent: whichever a write names. */
  readonly orgId?: string;
  /** Keeps a task press until its answer is read, past a reload; absent: this page alone. */
  readonly presses?: PressPort;
  /** What a write sent again waits by; absent: the machine's. */
  readonly clock?: Clock.Clock;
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
  const secrets = new Map<string, TypedSecrets>();
  /** HQ's manifest for the GitHub app, by the request that asked: taken by that request alone. */
  const manifests = new Map<string, HqGithubManifestView>();
  /** HQ's install link, by the request that asked: taken by that request alone. */
  const links = new Map<string, string>();
  /** The task each put's card stands for as HQ answered, by the put's request. */
  const tasks = new Map<string, HqTaskPut>();
  /** The same of each plan's tasks. */
  const plans = new Map<string, HqPlanPut>();
  /** Moves with the person's access: a task read before it may carry a price they no longer see. */
  let access = 0;
  /**
   * The task a write changed, as HQ answers it, in the Board as held, unless a Board read begun
   * since is there already; the Board's own read after it follows, also where this one fails.
   */
  const standAnswered = async (
    key: AppSettingKey,
    kind: "task-take" | "task-edit",
    taskId: string,
  ): Promise<void> => {
    const board = specOf("hqAppTasks", key);
    const since = reads.started(board);
    const asked = access;
    let task: Awaited<ReturnType<typeof api.appTask>>;
    try {
      task = await api.appTask(key.appId, taskId);
    } catch {
      // The Board read answers in its place.
      return;
    }
    if (closed || asked !== access || task === null) return;
    const held = readsOfState(store.state()).fact("hqAppTasks", board.id);
    if (held.kind !== "known") return;
    const before = held.value.tasks.find((row) => row.id === task.id);
    if (before === undefined || (kind === "task-take" && before.state !== "queued")) return;
    // A write answers only its task. Needs and history come from the Board read.
    const answered = {
      ...(before.needs === undefined ? {} : { needs: before.needs }),
      ...(before.history === undefined ? {} : { history: before.history }),
      ...task,
    };
    reads.answered(
      board,
      {
        ...held.value,
        tasks: held.value.tasks.map((row) => (row === before ? answered : row)),
      },
      since,
    );
  };
  const operations = makeOperations({
    ...options.presses,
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
        answeredTask: (requestId, put) => {
          if (!closed) tasks.set(requestId, put);
        },
        answeredPlan: (requestId, put) => {
          if (!closed) plans.set(requestId, put);
        },
        away: (orgId) => hqAwayAnswer(hqLineOf(readsOfState(store.state()), orgId)),
        called: (orgId, userId) => {
          const read = readsOfState(store.state());
          return userId === zeropsViewerId(read, orgId)
            ? undefined
            : zeropsPeople(read, orgId).get(userId)?.called;
        },
      }),
    },
  });

  /** The sends on their way, by request: whoever presses the same again waits for the same answer. */
  const sending = new Map<string, Promise<unknown>>();
  /**
   * The request that already asks HQ for `change` and has no answer yet: on its way, or one HQ was
   * asked about in vain, which the same press sends again under its own id.
   */
  const openRequest = (recordId: string, change: TaskSourceWrite): string | null => {
    if (!isReplayedWrite(change)) return null;
    const read = readsOfState(store.state());
    const latest = read.fact("hqTaskSourceRequest", recordId);
    if (latest.kind !== "known") return null;
    const { requestId } = latest.value;
    const record = read.operation(requestId);
    return record?.intent.kind === "task-source" &&
      record.receipt === null &&
      record.submission !== "unsent" &&
      sameWrite(record.intent.write, change)
      ? requestId
      : null;
  };

  const write = async (
    key: OrgSettingKey | AppSettingKey,
    change: TaskSourceWrite,
    typed?: TypedSecrets,
    newId = options.makeId(),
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
    const open = openRequest(id, change);
    const requestId = open ?? newId;
    if (change.kind === "webhook-make" && "appId" in key)
      revealedFor.set(requestId, { key, epoch: epochs.get(settingId(key)) ?? 0 });
    const onItsWay = open === null ? undefined : sending.get(open);
    if (onItsWay !== undefined) {
      await onItsWay;
      return requestId;
    }
    const spec = specOf(family, key as never);
    if (typed !== undefined) secrets.set(requestId, typed);
    commitOwn(store, "hqTaskSourceRequest", scope, id, { requestId, refreshed: false });
    if (change.kind === "webhook-make" && "appId" in key) publish(key, requestId, null);
    try {
      const submission = Effect.asVoid(
        open === null
          ? operations.submit(
              {
                kind: "task-source",
                orgId: key.orgId,
                appId: "appId" in key ? key.appId : null,
                write: change,
              },
              requestId,
            )
          : operations.retry(requestId),
      );
      const sent = Effect.runPromise(
        options.clock === undefined
          ? submission
          : Effect.provideService(submission, Clock.Clock, options.clock),
      );
      if (isReplayedWrite(change)) sending.set(requestId, sent);
      await sent;
      return requestId;
    } finally {
      if (isReplayedWrite(change)) sending.delete(requestId);
      secrets.delete(requestId);
      revealedFor.delete(requestId);
      // A kept press's Board is read once its answer is known (`readAnswered`), whoever learns it.
      if (!closed && change.kind !== "task-message" && keptTaskWrite(change) === undefined) {
        reads.readAfterWrite(spec, () => {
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

  /** The answered presses whose Board is being read again. */
  const reading = new Set<string>();
  let scanned: ReadonlyMap<string, OperationRecord> | null = null;
  /** Reads the Board once after HQ's answer to a task's latest press, however that answer came. */
  const readAnswered = () => {
    const held = store.state().operations;
    if (closed || held === scanned) return;
    scanned = held;
    for (const [requestId, { intent, receipt }] of held) {
      if (receipt === null || reading.has(requestId)) continue;
      if (intent.kind !== "task-source" || intent.appId === null) continue;
      if (keptTaskWrite(intent.write) === undefined) continue;
      if (options.orgId !== undefined && options.orgId !== intent.orgId) continue;
      const key = { orgId: intent.orgId, appId: intent.appId };
      const { id, scope } = requestRecordOf(key, intent.write, "hqAppTasks");
      const unread = () => {
        const latest = readsOfState(store.state()).fact("hqTaskSourceRequest", id);
        return (
          latest.kind === "known" && latest.value.requestId === requestId && !latest.value.refreshed
        );
      };
      if (!unread()) continue;
      reading.add(requestId);
      reads.readAfterWrite(specOf("hqAppTasks", key), () => {
        reading.delete(requestId);
        if (!closed && unread())
          commitOwn(store, "hqTaskSourceRequest", scope, id, { requestId, refreshed: true });
      });
    }
  };
  const stopReading = store.subscribe(readAnswered);
  readAnswered();

  /**
   * A person's press on a task under its own request id, by how HQ answered it. While the task's
   * last press waits for its answer nothing new is sent: the same act shares that press, and
   * another act says so.
   */
  const pressTask = async (
    key: AppSettingKey,
    change: TaskPressWrite,
  ): Promise<TaskWriteAnswer> => {
    const read = readsOfState(store.state());
    const latest = read.fact("hqTaskSourceRequest", taskWriteRequestId(key, change.taskId));
    let requestId: string | undefined;
    if (latest.kind === "known") {
      const held = read.operation(latest.value.requestId);
      if (held?.intent.kind === "task-source" && awaitsAnswer(held)) {
        if (!sameValue(askedOf(held.intent.write), askedOf(change)))
          return { kind: "refused", words: CHANGE_PRESS_WORDS.checking };
        requestId = latest.value.requestId;
        await sending.get(requestId);
      }
    }
    if (requestId === undefined) {
      requestId = options.makeId();
      const sent = write(key, change, undefined, requestId);
      sending.set(requestId, sent);
      try {
        await sent;
      } finally {
        sending.delete(requestId);
      }
    }
    return taskWriteAnswer(readsOfState(store.state()).operation(requestId));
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

  /** A write to a task by how HQ answered it. */
  const answerOf = async (
    key: AppSettingKey,
    change: Extract<TaskSourceWrite, { readonly kind: "task-need-drop" | "task-edit" }>,
  ): Promise<TaskWriteAnswer> => {
    const requestId = await write(key, change);
    return taskWriteAnswer(readsOfState(store.state()).operation(requestId));
  };

  return {
    accessChanged: () => {
      access += 1;
      for (const family of ["hqTaskLimits", "hqAppTasks", "hqAppNamedTasks"] as const)
        reads.againEvery(family, () => true);
    },
    githubManifest,
    githubInstall,
    /**
     * Puts work on the Board, pressed on `card`: the task the card stands for, or `null` where HQ
     * refused or did not answer. A New task's `pictures` go first, each named in the brief where its
     * label stands.
     */
    putTask: async (
      key: AppSettingKey,
      card: string,
      request: HqPutTaskRequest,
      pictures?: ReadonlyArray<Blob>,
    ): Promise<HqTaskPut | null> => {
      const requestId = await write(key, {
        kind: "task-put",
        card,
        request,
        ...(pictures === undefined || pictures.length === 0 ? {} : { pictures }),
      });
      return tasks.get(requestId) ?? null;
    },
    /**
     * Puts a plan on the Board from a conversation, pressed on `card`, all or nothing: its tasks in
     * the plan's order, or `null` where HQ refused or did not answer.
     */
    planTasks: async (
      key: AppSettingKey,
      card: string,
      request: Omit<HqPlanTasksRequest, "requestId">,
    ): Promise<HqPlanPut | null> => {
      const requestId = await write(key, { kind: "task-plan", card, request });
      return plans.get(requestId) ?? null;
    },
    /** Drops one of a held task's needs, as the task marked `wordsMark` stood. */
    dropNeed: (
      key: AppSettingKey,
      taskId: string,
      neededId: string,
      wordsMark: string | undefined,
    ) => answerOf(key, { kind: "task-need-drop", taskId, neededId, wordsMark }),
    /**
     * Changes a person's put's title or brief: how HQ answered. The task HQ then holds stands on the
     * Board before its whole read; no one waits for it, as the words' fields open again meanwhile.
     */
    editTask: async (key: AppSettingKey, taskId: string, request: HqEditTaskRequest) => {
      const answer = await answerOf(key, { kind: "task-edit", taskId, request });
      if (answer.kind === "done") void standAnswered(key, "task-edit", taskId);
      return answer;
    },
    /**
     * Takes a queued task for one of the person's own Mates, or onto its `crew`, in the words marked
     * `wordsMark`: how HQ answered. The task HQ then holds stands on the Board before its whole read.
     */
    takeTask: async (
      key: AppSettingKey,
      taskId: string,
      mateProjectId: string,
      wordsMark: string | undefined,
      crew?: HqTakeTaskRequest["crew"],
    ) => {
      const answer = await pressTask(key, {
        kind: "task-take",
        taskId,
        mateProjectId,
        wordsMark,
        ...(crew === undefined ? {} : { crew }),
      });
      if (answer.kind === "done") void standAnswered(key, "task-take", taskId);
      return answer;
    },
    /** Puts a taken task back on the Board's queue: how HQ answered. */
    releaseTask: (key: AppSettingKey, taskId: string, basis: string | undefined) =>
      pressTask(key, { kind: "task-release", taskId, basis }),
    doneTask: (key: AppSettingKey, taskId: string, basis: string | undefined) =>
      pressTask(key, { kind: "task-done", taskId, basis }),
    /** Accepts a task held for approval, in the words marked `wordsMark`. */
    approveTask: (key: AppSettingKey, taskId: string, wordsMark: string | undefined) =>
      pressTask(key, { kind: "task-approve", taskId, wordsMark }),
    /** Dismisses a task held for approval. */
    dismissTask: (key: AppSettingKey, taskId: string, wordsMark: string | undefined) =>
      pressTask(key, { kind: "task-dismiss", taskId, wordsMark }),
    /** Asks a failed standalone task's Mate to try it again: HQ keeps the retry, or refuses it. */
    retryTask: (key: AppSettingKey, taskId: string, basis: string | undefined) =>
      pressTask(key, { kind: "task-retry", taskId, basis }),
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
      stopReading();
      sending.clear();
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
