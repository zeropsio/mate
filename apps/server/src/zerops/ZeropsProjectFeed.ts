/**
 * ZeropsProjectFeed — the Mate's one interface to its own project at Zerops: the project document
 * (its name and organisation) and the live frames of the project's processes.
 *
 * Usage (`UsageLink`), the restart read (`ZeropsRestartRead`), agent sign-in (`ZeropsAgentFlag`)
 * and the crew's platform processes read this, never the source behind it. In a Zerops container
 * the source is the Mate's own project key ({@link layer}): `GET /project/{own}` for the document,
 * and the Zerops websocket's process frames (`ZeropsProjectSocket`). The document is read when
 * first asked and again before each socket connection; a read that fails keeps the last one that
 * landed. Elsewhere (fixture scenes, dev) the feed knows no project and hears no frames.
 *
 * @module ZeropsProjectFeed
 */
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { HttpClient } from "effect/http";

import type { ZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { requestWithMateKey, ZeropsMateKey } from "./ZeropsMateKey.ts";
import {
  connectProjectSocket,
  type ProcessLiveEvent,
  processEvents,
} from "./ZeropsProjectSocket.ts";
import { readJson, zeropsGet } from "./zeropsApiRead.ts";

/** The Mate's own project as its read carries it: its organisation and its name. */
export interface OwnProject {
  readonly clientId: string;
  readonly name?: string;
}

/** One read of the own project: the document, or why there is none. */
export type OwnProjectRead =
  | { readonly kind: "read"; readonly project: OwnProject }
  | { readonly kind: "failed"; readonly reason: string };

/** A control process aimed at this Mate's own service, as the server writes it to its log. */
export interface OwnServiceProcessRequest {
  readonly processId: string;
  readonly actionName: "stack.restart" | "stack.stop";
  readonly byUser: string;
  readonly bySystem: boolean;
}

const nonEmptyText = (value: unknown): string | undefined => {
  if (!Predicate.isString(value)) return undefined;
  const text = value.trim();
  return text.length > 0 ? text : undefined;
};

/** The request a process row proves targeted `serviceId`; undefined for every other process. */
const ownServiceProcessRequest = (
  process: Extract<ProcessLiveEvent, { readonly _tag: "process" }>["processes"][number],
  serviceId: string,
): OwnServiceProcessRequest | undefined => {
  const row = process.row;
  const actionName = nonEmptyText(row["actionName"]);
  if (actionName !== "stack.restart" && actionName !== "stack.stop") return undefined;
  const serviceStacks = row["serviceStacks"];
  const targetsOwnService =
    row["serviceStackId"] === serviceId ||
    (Array.isArray(serviceStacks) &&
      serviceStacks.some((service) => Predicate.isObject(service) && service["id"] === serviceId));
  if (!targetsOwnService) return undefined;
  const creator = row["createdByUser"];
  const creatorRecord = Predicate.isObject(creator) ? creator : undefined;
  return {
    processId: process.id,
    actionName,
    byUser: nonEmptyText(creatorRecord?.["id"]) ?? "unknown",
    bySystem: row["createdBySystem"] === true,
  };
};

/** One structured log line for each own-service stop or restart process, however often it moves. */
export const makeOwnServiceProcessReporter = Effect.fnUntraced(function* (
  serviceId: string | undefined,
) {
  const reported = yield* Ref.make<ReadonlySet<string>>(new Set());
  return (event: ProcessLiveEvent): Effect.Effect<void> => {
    if (serviceId === undefined || event._tag !== "process") return Effect.void;
    return Effect.forEach(
      event.processes,
      (process) =>
        Effect.gen(function* () {
          const request = ownServiceProcessRequest(process, serviceId);
          if (request === undefined) return;
          const first = yield* Ref.modify(reported, (seen): [boolean, ReadonlySet<string>] => {
            if (seen.has(request.processId)) return [false, seen];
            const next = new Set(seen);
            next.add(request.processId);
            return [true, next];
          });
          if (!first) return;
          yield* Effect.logInfo("zerops: own container process requested", request);
        }),
      { discard: true },
    );
  };
});

export class ZeropsProjectFeed extends Context.Service<
  ZeropsProjectFeed,
  {
    /**
     * The Mate's own project — its name and organisation — as the last read that landed left it,
     * while the env store holds what it held for that read. While none has landed, or once the
     * store changed (a pool claim moves the project to its owner's organisation and changes its
     * key), it joins the read in flight (or starts one); the last landed one where that read
     * fails, none where there is no own project or no read landed.
     */
    readonly ownProject: Effect.Effect<Option.Option<OwnProject>>;
    /**
     * Whether Zerops takes the Mate's key now: a fresh read of the own project, or the one in
     * flight, landed. A refusal, silence and an unreadable answer are all no.
     */
    readonly takesKey: Effect.Effect<boolean>;
    /**
     * The project's processes as Zerops pushes them from the moment this runs: `connected` after
     * each (re)connect, then each frame's own-project processes. Nothing without an own project.
     */
    readonly processes: Effect.Effect<Stream.Stream<ProcessLiveEvent>, never, Scope.Scope>;
  }
>()("t3/zerops/ZeropsProjectFeed") {}

/** The own project in a `GET /project/{id}` body, if it names its organisation. */
const ownProjectOf = (body: unknown): OwnProject | undefined => {
  if (typeof body !== "object" || body === null) return undefined;
  const record = body as Record<string, unknown>;
  const clientId = record["clientId"];
  if (typeof clientId !== "string" || clientId.length === 0) return undefined;
  const name = record["name"];
  return {
    clientId,
    ...(typeof name === "string" && name.trim().length > 0 ? { name: name.trim() } : {}),
  };
};

/**
 * The feed over `own`: `read` reads the own project, `live` streams its process frames, asking
 * the organisation of whoever it is handed before each connection. Without `own`, a feed that
 * knows no project and hears no frames.
 */
export const make = (own?: {
  readonly read: Effect.Effect<OwnProjectRead>;
  /** The env store's revision: a project read under an older one is read again. */
  readonly revision?: Effect.Effect<number>;
  readonly serviceId?: string | undefined;
  readonly live?: (
    organisation: Effect.Effect<string | undefined>,
  ) => Stream.Stream<ProcessLiveEvent>;
}) =>
  Effect.gen(function* () {
    const held = yield* Ref.make<
      { readonly project: OwnProject; readonly revision: number } | undefined
    >(undefined);
    const revision = own?.revision ?? Effect.succeed(0);
    const processes = yield* PubSub.unbounded<ProcessLiveEvent>();
    const reportOwnServiceProcess = yield* makeOwnServiceProcessReporter(own?.serviceId);
    const scope = yield* Effect.scope;
    /** The read in flight: whoever asks joins it rather than starting a read of its own. */
    const inFlight = yield* Ref.make<Deferred.Deferred<OwnProjectRead> | undefined>(undefined);

    // The store's revision is taken before the read, so a change during it reads again.
    const readOnce = (from: NonNullable<typeof own>) =>
      Effect.flatMap(revision, (mark) =>
        from.read.pipe(
          Effect.tap((read) =>
            read.kind === "read"
              ? Ref.set(held, { project: read.project, revision: mark })
              : Effect.logWarning("zerops project feed: the own project read failed", {
                  reason: read.reason,
                }),
          ),
        ),
      );

    /**
     * A fresh read, or the one in flight. The read runs in the feed's scope, so a waiter that goes
     * away leaves it to the others.
     */
    const readFresh =
      own === undefined
        ? Effect.succeed<OwnProjectRead>({ kind: "failed", reason: "no own project" })
        : Effect.gen(function* () {
            const fresh = yield* Deferred.make<OwnProjectRead>();
            const running = yield* Ref.modify(
              inFlight,
              (
                current,
              ): [
                Deferred.Deferred<OwnProjectRead> | undefined,
                Deferred.Deferred<OwnProjectRead>,
              ] => (current === undefined ? [undefined, fresh] : [current, current]),
            );
            if (running !== undefined) return yield* Deferred.await(running);
            yield* readOnce(own).pipe(
              Effect.ensuring(Ref.set(inFlight, undefined)),
              Deferred.into(fresh),
              Effect.forkIn(scope, { startImmediately: true }),
            );
            return yield* Deferred.await(fresh);
          });
    /** The project a fresh read names; the last landed one where it fails. */
    const reread = Effect.flatMap(readFresh, (read) =>
      read.kind === "read"
        ? Effect.succeed<OwnProject | undefined>(read.project)
        : Effect.map(Ref.get(held), (last) => last?.project),
    );

    if (own?.live !== undefined) {
      yield* Effect.forkScoped(
        Stream.runForEach(own.live(Effect.map(reread, (project) => project?.clientId)), (event) =>
          reportOwnServiceProcess(event).pipe(Effect.andThen(PubSub.publish(processes, event))),
        ),
      );
    }

    return ZeropsProjectFeed.of({
      takesKey: Effect.map(readFresh, (read) => read.kind === "read"),
      ownProject: Effect.gen(function* () {
        const known = yield* Ref.get(held);
        const current = known !== undefined && known.revision === (yield* revision);
        return Option.fromUndefinedOr(current ? known.project : yield* reread);
      }),
      processes: Effect.map(PubSub.subscribe(processes), Stream.fromSubscription),
    });
  });

/** A feed that knows no project: where there is no platform to read (fixture scenes, dev). */
export const emptyLayer = Layer.effect(ZeropsProjectFeed, make());

/**
 * The feed of the Mate's own project, read with its project key: `GET /project/{own}` and the
 * Zerops websocket's process frames.
 */
export const layer = (
  environment: Pick<ZeropsEnvironment, "apiBaseUrl" | "projectId" | "serviceId">,
) =>
  Layer.effect(
    ZeropsProjectFeed,
    Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient;
      const mateKey = yield* ZeropsMateKey;
      // 4 s an attempt, so the read and its one retry end within 10 s (Zerops answers a read
      // by id within 0.25 s at p99).
      const call = { op: "the own project read", bound: "4 seconds" } as const;
      const read: Effect.Effect<OwnProjectRead> = requestWithMateKey(mateKey, (token) =>
        zeropsGet({
          url: `${environment.apiBaseUrl}/project/${encodeURIComponent(environment.projectId)}`,
          token,
          ...call,
        }),
      ).pipe(
        Effect.flatMap(({ response }) => {
          if (response === undefined)
            return Effect.succeed<OwnProjectRead>({ kind: "failed", reason: "no-key" });
          if (response.status !== 200)
            return Effect.succeed<OwnProjectRead>({
              kind: "failed",
              reason: `status ${response.status}`,
            });
          return Effect.map(readJson(response, call), (body): OwnProjectRead => {
            const project = ownProjectOf(body);
            return project === undefined
              ? { kind: "failed", reason: "the project read names no organisation" }
              : { kind: "read", project };
          });
        }),
        Effect.catchTags({
          ZeropsApiUnavailableError: (error) =>
            Effect.succeed<OwnProjectRead>({ kind: "failed", reason: error.reason }),
        }),
        Effect.provideService(HttpClient.HttpClient, httpClient),
      );
      return yield* make({
        read,
        revision: mateKey.revision,
        serviceId: environment.serviceId,
        live: (organisation) =>
          processEvents({
            ...environment,
            organisation,
            mateKey,
            connect: connectProjectSocket,
          }).pipe(Stream.provideService(HttpClient.HttpClient, httpClient)),
      });
    }),
  );
