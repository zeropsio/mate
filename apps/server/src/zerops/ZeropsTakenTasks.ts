/**
 * The delivery of taken tasks into the Mate's main conversation and its Board task door at HQ.
 * `GET {hqOrigin}/api/mate/tasks/attachments/:id` reads a picture a task's brief names, one of the
 * Mate's own application (`404` for any other, or none); HQ's answer comes within `TELL_WAIT`.
 * `GET {hqOrigin}/api/mate/tasks` lists the application's open tasks. A retry checks who holds the task.
 * `POST {hqOrigin}/api/mate/tasks/:taskId/started {conversationId}`, its brief reached the agent;
 * `POST {hqOrigin}/api/mate/tasks/:taskId/progress {seq, state, done, total}`, the progress of the
 * crew run for it.
 * Only a 204 from the automated assignment's `take` route authorises work.
 *
 * @module ZeropsTakenTasks
 */
import {
  CommandId,
  ConversationId,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  zeropsSubjectOf,
  type ChatImageAttachment,
  type ConversationAgent,
  type CrewTakeRefused,
  type TaskHeldByCrew,
  type RunId,
  type ServerSettingsError,
  type TakenTaskBrief,
  type ZeropsUserId,
} from "@t3tools/contracts";
import {
  HqMateOpenTasks,
  type HqTaskClaimRequest,
  type HqTaskProgressRequest,
  type HqTaskStartedRequest,
} from "@t3tools/shared/hqIntake";
import type { TaskStopAckUp, TaskStopDown } from "@t3tools/shared/mateLink";
import { resolvePrimaryConversation } from "@t3tools/shared/primaryConversation";
import { briefForAgent, briefPictures, type TaskPictureFetch } from "@t3tools/shared/taskPictures";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as ServerConfig from "../config.ts";
import { MateEngine, type ConversationView } from "../engine/MateEngine.ts";
import {
  MessagePictures,
  TakenTasks,
  type TakenStanding,
  type TakenTaskAnswer,
} from "../engine/ports.ts";
import { engineShellOf } from "./engineOverview.ts";
import { taskBriefPictures, type TaskBriefPictures } from "./taskBriefPictures.ts";
import { ZeropsMateKey } from "./ZeropsMateKey.ts";
import { ZeropsSignIns } from "./zeropsSignIns.ts";
import { ZeropsMateOwner } from "./ZeropsMateOwner.ts";

/** How long one word waits on HQ before it is told again. */
const TELL_WAIT = Duration.seconds(15);

const decodeOpenTasks = Schema.decodeUnknownEffect(HqMateOpenTasks);

const decodeRefusal = Schema.decodeUnknownOption(
  Schema.Struct({ code: Schema.String, reason: Schema.optionalKey(Schema.String) }),
);

/** HQ's refusal of a word about a taken task: its answer's `reason` says which, under a broad `code`. */
export const takenTaskRefused = (status: number, body: unknown): TakenTaskAnswer => ({
  outcome: "refused",
  status,
  reason: Option.match(decodeRefusal(body), {
    onNone: () => null,
    onSome: (refusal) => refusal.reason ?? refusal.code,
  }),
});

/** What a Take onto a crew is given to the Mate's crews with: the task, the crew its frame named, where its run stands, for whom. */
export interface TakenCrewGiveInput {
  readonly task: TakenTaskBrief;
  /** The taken frame's `crew`, as HQ handed it. */
  readonly crew: unknown;
  /** The Mate's main conversation, where the crew's card stands. */
  readonly main: string;
  /** The Mate's owner, who took it: the run is theirs. */
  readonly startedBy: ZeropsUserId;
}

/** `null`: the crew holds the task, or is being given it; else why not, and the Mate takes it itself. */
export type TakenCrewGive = (input: TakenCrewGiveInput) => Effect.Effect<CrewTakeRefused | null>;

/**
 * What became of a taken brief: a run of the Mate's holds it already, a crew has it, it was sent to
 * the main conversation, its task is no longer taken on this Mate (marked done, merged), or the Mate
 * could not take it in now, with the reason for the log.
 */
export type TakenHeard =
  | { readonly heard: "held" | "crew" | "sent" | "over" }
  | { readonly heard: "not-now"; readonly why: string };

/** A word's `take`, left out where the brief had none. */
export const takeNamed = (take: number | undefined) => (take === undefined ? {} : { take });

const notNow = (why: string): TakenHeard => ({ heard: "not-now", why });

/** HQ told of the Mate's taken tasks by its own key, as the engine's `TakenTasks` port takes it. */
export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const httpClient = yield* HttpClient.HttpClient;
  /** `POST` of `body` to the task's `verb` on the Mate door, as HQ answered it. */
  const tell = (taskId: string, verb: "started" | "progress" | "take", body: object) =>
    Effect.gen(function* () {
      const environment = config.zerops;
      if (environment === undefined)
        return { outcome: "unreachable", why: "not a Zerops project" } as const;
      const key = yield* mateKey.read;
      if (key === undefined) return { outcome: "unreachable", why: "no Mate key" } as const;
      const request = HttpClientRequest.post(
        `${environment.hqOrigin}/api/mate/tasks/${encodeURIComponent(taskId)}/${verb}`,
      ).pipe(
        HttpClientRequest.setHeaders({
          authorization: `Project ${key}`,
          accept: "application/json",
        }),
        HttpClientRequest.bodyJsonUnsafe(body),
      );
      return yield* httpClient.execute(request).pipe(
        Effect.flatMap((response): Effect.Effect<TakenTaskAnswer, unknown> =>
          response.status === 204 || (verb !== "take" && response.status === 200)
            ? Effect.succeed({ outcome: "kept" })
            : response.status === 429 || response.status >= 500
              ? Effect.succeed({ outcome: "unreachable", why: `status ${response.status}` })
              : response.json.pipe(
                  Effect.orElseSucceed(() => null),
                  Effect.map((body): TakenTaskAnswer => {
                    const status = response.status;
                    if (verb !== "take") return takenTaskRefused(status, body);
                    const reply = Option.getOrUndefined(decodeRefusal(body));
                    if (
                      (status === 409 &&
                        reply?.code === "conflict" &&
                        reply.reason === "not_taken_here") ||
                      (status === 404 &&
                        reply?.code === "not_found" &&
                        reply.reason === "task_not_found")
                    )
                      return { outcome: "refused", status, reason: reply.reason };
                    return { outcome: "unreachable", why: `status ${status}` };
                  }),
                ),
        ),
        Effect.orElseSucceed((): TakenTaskAnswer => ({
          outcome: "unreachable",
          why: "unreachable",
        })),
        Effect.timeoutOrElse({
          duration: TELL_WAIT,
          orElse: () =>
            Effect.succeed<TakenTaskAnswer>({ outcome: "unreachable", why: "timed out" }),
        }),
      );
    });
  /** A picture a task's brief names, by HQ's id, read through the Mate door. */
  const picture = (id: string): Effect.Effect<TaskPictureFetch> =>
    Effect.gen(function* () {
      const environment = config.zerops;
      if (environment === undefined) return { kind: "unreachable" } as const;
      const key = yield* mateKey.read;
      if (key === undefined) return { kind: "unreachable" } as const;
      const response = yield* httpClient.execute(
        HttpClientRequest.get(
          `${environment.hqOrigin}/api/mate/tasks/attachments/${encodeURIComponent(id)}`,
        ).pipe(
          HttpClientRequest.setHeaders({ authorization: `Project ${key}`, accept: "image/*" }),
        ),
      );
      if (response.status === 404) return { kind: "gone" } as const;
      if (response.status !== 200) return { kind: "unreachable" } as const;
      // One past what a turn takes is never read whole.
      const length = Number(response.headers["content-length"] ?? Number.NaN);
      if (length > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES) return { kind: "too-large" } as const;
      const bytes = new Uint8Array(yield* response.arrayBuffer);
      if (bytes.byteLength > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES)
        return { kind: "too-large" } as const;
      const mimeType = (response.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
      return { kind: "read", bytes, mimeType } as const;
    }).pipe(
      Effect.orElseSucceed((): TaskPictureFetch => ({ kind: "unreachable" })),
      Effect.timeoutOrElse({
        duration: TELL_WAIT,
        orElse: () => Effect.succeed<TaskPictureFetch>({ kind: "unreachable" }),
      }),
    );
  /** Whether the task is still taken on this Mate, as HQ lists it. */
  const stillTaken = (taskId: string, take?: number): Effect.Effect<TakenStanding> =>
    Effect.gen(function* () {
      const environment = config.zerops;
      if (environment === undefined) return { kind: "unread" } as const;
      const key = yield* mateKey.read;
      if (key === undefined) return { kind: "unread" } as const;
      const response = yield* httpClient.execute(
        HttpClientRequest.get(`${environment.hqOrigin}/api/mate/tasks`).pipe(
          HttpClientRequest.setHeaders({
            authorization: `Project ${key}`,
            accept: "application/json",
          }),
        ),
      );
      if (response.status !== 200) return { kind: "unread" } as const;
      const { tasks } = yield* decodeOpenTasks(yield* response.json);
      const task = tasks.find((row) => row.id === taskId);
      if (task === undefined) return { kind: "over" } as const;
      if (task.stored === undefined && (task.state === "review" || task.state === "closed"))
        return { kind: "unread" } as const;
      if ((task.stored ?? task.state) !== "taken") return { kind: "over" } as const;
      if (task.taker == null) return { kind: "unread" } as const;
      if (task.taker.mateProjectId !== environment.projectId) return { kind: "over" } as const;
      if (take !== undefined && task.take === undefined) return { kind: "unread" } as const;
      if (take !== undefined && task.take !== take) return { kind: "over" } as const;
      return {
        kind: "taken",
        ...(task.startedAt === null && task.taker.kind === "person" && task.taker.userId
          ? { unbegunFor: zeropsSubjectOf(task.taker.userId) }
          : {}),
      } as const;
    }).pipe(
      Effect.timeout(TELL_WAIT),
      Effect.match({
        onFailure: (): TakenStanding => ({ kind: "unread" }),
        onSuccess: (standing) => standing,
      }),
    );
  return {
    picture,
    stillTaken,
    claim: (taskId: string, request: HqTaskClaimRequest) =>
      tell(taskId, "take", request).pipe(
        Effect.map((answer) =>
          answer.outcome === "kept"
            ? ("claimed" as const)
            : answer.outcome === "refused"
              ? ("over" as const)
              : ("unknown" as const),
        ),
      ),
    started: (input: {
      readonly taskId: string;
      readonly conversationId: string;
      readonly take?: number;
    }): Effect.Effect<TakenTaskAnswer> =>
      tell(input.taskId, "started", {
        conversationId: input.conversationId,
        ...takeNamed(input.take),
      } satisfies HqTaskStartedRequest),
    progress: ({ taskId, ...word }: { readonly taskId: string } & HqTaskProgressRequest) =>
      tell(taskId, "progress", word satisfies HqTaskProgressRequest),
  };
});

/** Read the pictures named in the brief, in order, through the Mate door. */
export const readTaskBrief = Effect.fnUntraced(function* (
  body: string,
  hq: Pick<TakenTasks["Service"], "picture"> | undefined,
) {
  const named = briefPictures(body);
  const fetched =
    hq === undefined
      ? named.map(() => ({ kind: "unreachable" as const }))
      : yield* Effect.forEach(named, (picture) => hq.picture(picture.id), { concurrency: 4 });
  return taskBriefPictures(body, fetched);
});

/** Claim a brief's pictures for its conversation, keeping the brief legible on a store refusal. */
export const claimTaskBrief = (
  conversationId: ConversationId,
  body: string,
  brief: Extract<TaskBriefPictures, { kind: "brief" }>,
  pictures: MessagePictures["Service"],
): Effect.Effect<{
  readonly body: string;
  readonly attachments: ReadonlyArray<ChatImageAttachment>;
}> =>
  brief.pictures.length === 0
    ? Effect.succeed({ body: brief.body, attachments: [] })
    : pictures.claim(conversationId, brief.pictures).pipe(
        Effect.map((attachments) => ({
          body: brief.body,
          attachments: attachments.filter(
            (each): each is ChatImageAttachment => each.type === "image",
          ),
        })),
        Effect.catchTags({
          PicturesRefused: () =>
            Effect.succeed({ body: briefForAgent(body, () => "unread"), attachments: [] }),
        }),
      );

/**
 * Delivers a person's taken brief through the conversation's Send command. A task one of the
 * Mate's crews holds (the crews' records as they stand when the frame is heard) is not delivered;
 * a Take that names a crew (`crewTake`) is that crew's to start, and the Mate's own only where
 * the crew cannot.
 * One a crew works is told started in the main conversation, where the crew's card stands; one
 * a crew has up next stays taken but not started until that crew's run begins and says so.
 * A brief tried `again` starts only a task HQ says is still taken here: its frame may be hours old,
 * and HQ sends no stop for one marked done or merged meanwhile.
 */
export const makeTakenTaskDelivery = Effect.fnUntraced(function* (
  agentFor: (
    main: ConversationView | undefined,
    owner: ZeropsUserId,
  ) => Effect.Effect<ConversationAgent | undefined, ServerSettingsError>,
) {
  const engine = yield* MateEngine;
  const signIns = yield* ZeropsSignIns;
  const { owner } = yield* ZeropsMateOwner;
  const hq = Option.getOrUndefined(yield* Effect.serviceOption(TakenTasks));
  const pictures = yield* MessagePictures;
  const crypto = yield* SecureRandom.SecureRandom;
  const receive = (
    task: TakenTaskBrief,
    crewsHold: Effect.Effect<ReadonlyMap<string, TaskHeldByCrew>>,
    crewTake?: (main: string, startedBy: ZeropsUserId) => Effect.Effect<CrewTakeRefused | null>,
    again = false,
  ): Effect.Effect<TakenHeard> =>
    Effect.gen(function* () {
      const held = yield* engine.taskTake(task.id);
      // A hold from before HQ numbered its takes is this brief's own: HQ sends no later take's
      // before the Mate has acknowledged the earlier one's stop.
      const older = held?.take === undefined && task.take !== undefined;
      if (held !== undefined && (held.started || !older)) {
        if (!older && task.take !== undefined && task.take !== held.take)
          return notNow("another take holds the conversation");
        if (held.started && hq !== undefined) {
          yield* hq.started({
            taskId: task.id,
            conversationId: held.conversationId,
            ...takeNamed(held.take ?? task.take),
          });
        }
        return { heard: "held" } as const;
      }
      const desk = yield* engine.conversations;
      if (!desk.complete) return notNow("the conversations are not all read yet");
      const person = yield* owner;
      if (person == null) return notNow("the Mate's owner is not known");
      const ends = Effect.gen(function* () {
        if (!again) return;
        const standing = hq === undefined ? undefined : yield* hq.stillTaken(task.id, task.take);
        if (standing?.kind === "taken") return;
        if (standing?.kind === "over") return { heard: "over" } as const;
        return notNow("HQ did not say whether it is still taken");
      });
      const ended = yield* ends;
      if (ended !== undefined) return ended;
      // Never begun, and without its number nothing could begin it: it goes again with it, only
      // while the brief may still start by itself and for the person who took it.
      const main = resolvePrimaryConversation(
        desk.views.map((view) => ({ ...engineShellOf(view), view })),
      ).primary?.view;
      if (held !== undefined) {
        const brief = yield* engine.loginBrief(held.conversationId, held.runId, undefined);
        if (
          held.conversationId !== main?.conversationId ||
          brief?.principal.subject !== zeropsSubjectOf(person)
        )
          return notNow("the older hold may not start by itself");
      }
      const letGo = held === undefined ? Effect.succeed(true) : release(task.id, held);
      const crewHold = (yield* crewsHold).get(task.id);
      if (crewHold !== undefined) {
        if (task.take !== undefined && crewHold.take !== task.take)
          return notNow("a crew holds a different take");
        if (crewHold.hold === "works" && main !== undefined && hq !== undefined) {
          const told = yield* hq.started({
            taskId: task.id,
            conversationId: main.conversationId,
            ...takeNamed(crewHold.take),
          });
          if (told.outcome === "refused" && told.reason === "not_taken_here")
            // Only the brief's own take is over; another one's run is still finishing.
            return crewHold.take === task.take
              ? ({ heard: "over" } as const)
              : notNow("a crew's run for an earlier take still holds it");
        }
        return { heard: "crew" } as const;
      }
      // A Take onto a crew: the crew starts on it; one it cannot is the Mate's own, as any Take.
      // Its card stands in the main conversation: a Mate with none yet gets its first one for it.
      let crewRefused: CrewTakeRefused | undefined;
      let at = main?.conversationId;
      if (crewTake !== undefined) {
        if (at === undefined) {
          const first = yield* agentFor(main, person);
          if (first === undefined) return notNow("no agent is available");
          at = ConversationId.make(yield* crypto.uuidV4());
          if (!(yield* engine.assignAgent(at, first)))
            return notNow("the conversation did not get its agent");
        }
        if (!(yield* letGo)) return notNow("the older hold was not let go");
        // Whole: one a stop interrupts could leave a crew at work that no one lets go.
        const refused = yield* Effect.uninterruptible(crewTake(at, person));
        if (refused === null) return { heard: "crew" } as const;
        crewRefused = refused;
      }
      const agent = main?.agent ?? (yield* agentFor(main, person));
      if (agent === undefined) return notNow("no agent is available");

      const body = task.body.trim() === "" ? task.source.title : task.body;
      const brief = yield* readTaskBrief(body, hq);
      if (brief.kind === "not-now") return notNow("its pictures could not be read");
      // HQ can mark the task done while its pictures load.
      const endedMeanwhile = yield* ends;
      if (endedMeanwhile !== undefined) return endedMeanwhile;
      const attempt = yield* crypto.uuidV4();
      const conversationId = at ?? ConversationId.make(attempt);
      const commandId = CommandId.make(`taken-task:${task.id}:${attempt}`);
      // Once submitted, a Send can commit even if the HQ link closes. Keep its attachments
      // until the engine gives its receipt.
      return yield* Effect.gen(function* () {
        if (main?.agent == null && !(yield* engine.assignAgent(conversationId, agent)))
          return notNow("the conversation did not get its agent");
        if (!(yield* letGo)) return notNow("the older hold was not let go");
        const claimed = yield* claimTaskBrief(conversationId, body, brief, pictures);
        const receipt = yield* engine
          .deliver(
            conversationId,
            {
              _tag: "Send",
              text: claimed.body,
              attachments: claimed.attachments,
              from: {
                kind: "task",
                taskId: task.id,
                source: task.source,
                ask: claimed.body,
                ...takeNamed(task.take),
                ...(crewRefused === undefined ? {} : { crewRefused }),
              },
              takenFromHq: true,
              ...takeNamed(task.take),
            },
            commandId,
            { kind: "person", subject: zeropsSubjectOf(person) },
          )
          .pipe(
            Effect.onExit((exit) =>
              Exit.isSuccess(exit) && exit.value._tag === "Accepted"
                ? Effect.void
                : pictures.release(claimed.attachments),
            ),
          );
        if (receipt._tag === "Accepted") return { heard: "sent" } as const;
        // Refused because another Send took the task meanwhile: its run holds the brief.
        const other = yield* engine.taskTake(task.id);
        return other === undefined || (task.take !== undefined && task.take !== other.take)
          ? notNow(`the conversation refused it: ${receipt.rejection.reason}`)
          : ({ heard: "held" } as const);
      }).pipe(Effect.uninterruptible);
    }).pipe(
      Effect.catchTags({
        ServerSettingsError: () => Effect.succeed(notNow("the agent settings could not be read")),
        EngineStoreError: () => Effect.succeed(notNow("the task's take could not be read")),
        DeliveryUnrecorded: () => Effect.succeed(notNow("the brief could not be recorded")),
      }),
    );

  /** The conversation lets go of its take, and what still works on it stops; whether it did. */
  const release = (
    taskId: string,
    held: { readonly conversationId: ConversationId; readonly runId: RunId },
  ) =>
    Effect.gen(function* () {
      const receipt = yield* engine.deliver(
        held.conversationId,
        { _tag: "ReleaseTaskTake", taskId, runId: held.runId },
        CommandId.make(`release-task-take:${held.runId}`),
        { kind: "engine" },
      );
      if (receipt._tag === "Accepted") return true;
      yield* Effect.logWarning("The Board task's take release was refused", {
        taskId,
        reason: receipt.rejection.reason,
      });
      return false;
    });

  const reconsider = (onLink: boolean) =>
    Effect.gen(function* () {
      if (hq === undefined) return;
      const tasks = yield* engine.unbegunTakes;
      if (tasks.length === 0) return;
      const times = yield* signIns.signedAt;
      const current = yield* signIns.load;
      const signedAt = Object.fromEntries(
        Object.entries(times).filter(([id]) => current[id] !== undefined),
      );
      for (const taskId of tasks) {
        const unbegun = yield* engine.taskTake(taskId);
        if (unbegun === undefined) continue;
        const { conversationId, runId, take } = unbegun;
        const retry =
          unbegun.started || take === undefined
            ? undefined
            : yield* engine.loginBrief(conversationId, runId, take, signedAt);
        if (!onLink && retry === undefined) continue;
        const standing = yield* hq.stillTaken(taskId, take);
        if (standing.kind === "over") yield* Effect.uninterruptible(release(taskId, unbegun));
        if (
          standing.kind === "taken" &&
          retry !== undefined &&
          standing.unbegunFor === retry.principal.subject &&
          take !== undefined
        )
          yield* engine.deliver(
            conversationId,
            { _tag: "StartBriefAgain", runId, take },
            retry.commandId,
            retry.principal,
          );
      }
    }).pipe(
      Effect.catchTags({
        EngineStoreError: () => Effect.logWarning("Could not read the Board tasks not begun"),
        DeliveryUnrecorded: () => Effect.logWarning("Could not record a Board task change"),
      }),
    );

  /**
   * HQ's stop, or its put back, of a task: the conversation's take is released, and each of the
   * Mate's crews lets go of its hold on it (`crewsLetGo`, whether every crew recorded that); then
   * the stop is acknowledged. Whether it ended so: the frame's delivery is acknowledged with it,
   * and one that did not stays owed in HQ's mailbox, told again on the next link. A stop told
   * again finds nothing more to end and is acknowledged again.
   */
  const stop = (
    { taskId, stopId, take }: TaskStopDown,
    sendAck: (ack: TaskStopAckUp) => Effect.Effect<void>,
    crewsLetGo: (taskId: string, take?: number) => Effect.Effect<boolean>,
  ): Effect.Effect<boolean> =>
    Effect.gen(function* () {
      const held = yield* engine.taskTake(taskId);
      if (
        held !== undefined &&
        // A hold with no number is older than any numbered one: the stop ends it too.
        (take === undefined || held.take === undefined || held.take === take) &&
        !(yield* release(taskId, held))
      )
        return false;
      // Unacknowledged, HQ tells the stop again on the next link.
      if (!(yield* crewsLetGo(taskId, take))) return false;
      // HQ can repeat the stop if the link ended before it heard the acknowledgment.
      if (stopId !== undefined) yield* sendAck({ type: "task-stop-ack", taskId, stopId });
      return true;
    }).pipe(
      Effect.uninterruptible,
      Effect.catchTags({
        EngineStoreError: () =>
          Effect.logWarning("Could not read the Board task's take", { taskId }).pipe(
            Effect.as(false),
          ),
        DeliveryUnrecorded: () =>
          Effect.logWarning("Could not release the Board task's take", { taskId }).pipe(
            Effect.as(false),
          ),
      }),
    );

  return { receive, stop, letGoEnded: reconsider(true), resumeBriefs: reconsider(false) };
});
