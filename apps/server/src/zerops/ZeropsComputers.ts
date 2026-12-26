// @effect-diagnostics nodeBuiltinImport:off
/**
 * The person's own computers as the Your computers tab shows them: whether each is here, what runs on
 * it, what was made there, and the open app's window. A sibling of {@link ./ZeropsBrowserStream.ts}
 * with the same shape: `subscribe` for what they say, `act` for what the person presses.
 *
 * On demand: the first subscriber opens each link's socket (`computer/attach.ts` serves them) and the
 * last one's leaving lets them go. Nothing is asked on a timer: a computer says each change on
 * `GET /events`, and one that is away is waited for on the folder of records and sockets.
 *
 * @module ZeropsComputers
 */
import * as NodeFS from "node:fs";
import * as NodeUtil from "node:util";

import type {
  ZeropsComputerAct,
  ZeropsComputerActed,
  ZeropsComputerActInput,
  ZeropsComputerConnect,
  ZeropsComputerEvent,
  ZeropsComputerFrame,
  ZeropsComputerMadeEvent,
  ZeropsComputerPicture,
  ZeropsComputerPictureInput,
  ZeropsComputersState,
  ZeropsConnectedComputer,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { ServerConfig } from "../config.ts";
import { readComputerRecords } from "./computer/attach.ts";
import { ask, askJson, openCurrentLink, openLink, type Session } from "./computer/client.ts";
import {
  computerPaths,
  type ComputerRecord,
  connectLines,
  type KeptComputers,
} from "./computer/record.ts";
import { type HostMade, type HostState, keptBack, readFiles } from "./computer/wire.ts";
import { makeWindowReader, type WindowMessage } from "./computer/windowWire.ts";
import { watchFolder, type WatchFiles } from "./fileWatch.ts";

/** One connected computer, for as long as its scope is open. */
export interface ComputerLink {
  /** What it says about itself: once at first, then at each change; it ends with the link. */
  readonly states: Stream.Stream<HostState>;
  /** The open app's window while there is one; ends when there is not. */
  readonly window: Stream.Stream<WindowMessage>;
  /** A small JPEG of a picture made there, base64. */
  readonly preview: (made: HostMade) => Effect.Effect<string | undefined>;
}

export interface ZeropsComputersOptions {
  readonly connect: ZeropsComputerConnect;
  readonly readKept: Effect.Effect<KeptComputers>;
  /** One computer's link, or nothing while it is not connected. */
  readonly openLink: (id: string) => Effect.Effect<ComputerLink | undefined, never, Scope.Scope>;
  /** A watch on the records and the links' sockets. */
  readonly watch: WatchFiles;
  readonly act: (
    id: string,
    act: ZeropsComputerAct,
    frame: ZeropsComputerFrame | undefined,
  ) => Effect.Effect<ZeropsComputerActed>;
  readonly picture: (input: ZeropsComputerPictureInput) => Effect.Effect<ZeropsComputerPicture>;
}

export class ZeropsComputers extends Context.Service<
  ZeropsComputers,
  {
    readonly subscribe: Effect.Effect<Stream.Stream<ZeropsComputerEvent>, never, Scope.Scope>;
    /** What the person presses in the tab; a no-op while that computer is not here. */
    readonly act: (input: ZeropsComputerActInput) => Effect.Effect<ZeropsComputerActed>;
    readonly picture: (input: ZeropsComputerPictureInput) => Effect.Effect<ZeropsComputerPicture>;
  }
>()("t3/zerops/ZeropsComputers") {}

/** Pictures drawn small in the tab; the rest are named. */
const PREVIEWS = 4;
const WINDOW_RETRY = Duration.seconds(2);

type Internal =
  | { readonly kind: "state"; readonly event: ZeropsComputersState }
  | { readonly kind: "made"; readonly event: ZeropsComputerMadeEvent }
  | { readonly kind: "frame"; readonly computer: string };

/** What a computer says of itself, as the tab has it. */
type Heard = Omit<ZeropsConnectedComputer, "id">;
const quiet = (computer: Heard["computer"], presence: "asking" | "away"): Heard => ({
  computer,
  presence,
  runs: [],
  inUse: false,
});

/** All of them for the tab: the ones the Mate keeps, each as it was last heard. */
export const computersState = (
  kept: KeptComputers,
  heard: ReadonlyMap<string, Heard>,
  connect: ZeropsComputerConnect,
): ZeropsComputersState => ({
  type: "state",
  computers: kept.computers.map(({ id, computer }) => ({
    id,
    ...(heard.get(id) ?? quiet(computer, "asking")),
  })),
  connect,
  unreadable: kept.unreadable,
});

export const make = (options: ZeropsComputersOptions) =>
  Effect.gen(function* () {
    const events = yield* PubSub.unbounded<Internal>();
    const subscribers = yield* Ref.make(0);
    const running = yield* Ref.make<Fiber.Fiber<void> | undefined>(undefined);
    const mutex = yield* Semaphore.make(1);
    // What is known now, for whoever subscribes next.
    let kept: KeptComputers | undefined;
    let said: ZeropsComputersState | undefined;
    const heard = new Map<string, Heard>();
    const made = new Map<string, ZeropsComputerMadeEvent>();
    const frames = new Map<string, ZeropsComputerFrame>();
    const forgetAll = () => {
      kept = undefined;
      said = undefined;
      for (const known of [heard, made, frames]) known.clear();
    };

    const say = Effect.suspend(() => {
      if (kept === undefined) return Effect.void;
      const event = computersState(kept, heard, options.connect);
      if (NodeUtil.isDeepStrictEqual(said, event)) return Effect.void;
      said = event;
      return Effect.asVoid(PubSub.publish(events, { kind: "state", event }));
    });
    const hear = (id: string, now: Heard) =>
      Effect.suspend(() => {
        // A frame of an earlier app never shows under another, nor under no app at all.
        if (heard.get(id)?.app !== now.app) frames.delete(id);
        heard.set(id, now);
        return say;
      });

    /** The window of the app that is open, for as long as this app is. */
    const showWindow = (id: string, link: ComputerLink) =>
      Stream.runForEach(link.window, (message) => {
        if (message.type !== "frame") return Effect.void;
        const { bytes, size: _size, ...rest } = message;
        frames.set(id, { ...rest, computer: id, data: Buffer.from(bytes).toString("base64") });
        return Effect.asVoid(PubSub.publish(events, { kind: "frame", computer: id }));
      }).pipe(Effect.andThen(Effect.sleep(WINDOW_RETRY)), Effect.forever);

    const showMade = (id: string, link: ComputerLink, found: ReadonlyArray<HostMade>) =>
      Effect.forEach(
        found,
        (item, index) =>
          item.kind === "picture" && index < PREVIEWS
            ? Effect.map(link.preview(item), (preview) => ({
                ...item,
                ...(preview === undefined ? {} : { preview }),
              }))
            : Effect.succeed(item),
        { concurrency: 2 },
      ).pipe(
        Effect.flatMap((items) => {
          const event: ZeropsComputerMadeEvent = { type: "made", computer: id, items };
          made.set(id, event);
          return Effect.asVoid(PubSub.publish(events, { kind: "made", event }));
        }),
      );

    /** One connected computer, until its link ends. */
    const follow = (id: string, link: ComputerLink) =>
      Effect.scoped(
        Effect.gen(function* () {
          let window: { readonly app: string; readonly fiber: Fiber.Fiber<unknown> } | undefined;
          let shown:
            | { readonly items: ReadonlyArray<HostMade>; readonly fiber: Fiber.Fiber<unknown> }
            | undefined;
          yield* Stream.runForEach(link.states, (state) =>
            Effect.gen(function* () {
              const app = state.computer.apps === "on" ? state.app : undefined;
              yield* hear(id, {
                computer: state.computer,
                presence: "here",
                runs: state.runs,
                inUse: state.inUse,
                ...(app === undefined ? {} : { app }),
              });
              if (window?.app !== app) {
                if (window !== undefined) yield* Fiber.interrupt(window.fiber);
                window =
                  app === undefined
                    ? undefined
                    : { app, fiber: yield* Effect.forkScoped(showWindow(id, link)) };
              }
              if (!NodeUtil.isDeepStrictEqual(shown?.items, state.made)) {
                if (shown !== undefined) yield* Fiber.interrupt(shown.fiber);
                shown = {
                  items: state.made,
                  fiber: yield* Effect.forkScoped(showMade(id, link, state.made)),
                };
              }
            }),
          );
        }),
      );

    /** One of the Mate's computers, as it comes and goes; `changed` is worth another look for it. */
    const attend = ({ id, computer }: ComputerRecord, changed: Queue.Dequeue<void>) =>
      Effect.gen(function* () {
        while (true) {
          yield* Effect.scoped(
            Effect.gen(function* () {
              const link = yield* options.openLink(id);
              if (link !== undefined) yield* follow(id, link);
            }),
          );
          yield* hear(id, quiet(heard.get(id)?.computer ?? computer, "away"));
          yield* Queue.take(changed);
        }
      });

    /** Runs while someone watches. */
    const watching = Effect.scoped(
      Effect.gen(function* () {
        const changes = yield* options.watch;
        const attended = new Map<
          string,
          { readonly fiber: Fiber.Fiber<void>; readonly changed: Queue.Queue<void> }
        >();
        while (true) {
          const now = yield* options.readKept;
          kept = now;
          for (const [id, { fiber, changed }] of attended) {
            if (now.computers.some((record) => record.id === id)) {
              yield* Queue.offer(changed, undefined);
              continue;
            }
            yield* Fiber.interrupt(fiber);
            attended.delete(id);
            for (const known of [heard, made, frames]) known.delete(id);
          }
          yield* say;
          for (const record of now.computers) {
            if (attended.has(record.id)) continue;
            const changed = yield* Queue.sliding<void>(1);
            const fiber = yield* Effect.forkScoped(attend(record, changed));
            attended.set(record.id, { fiber, changed });
          }
          yield* changes.next;
        }
      }),
    );

    const subscribe = Effect.gen(function* () {
      const subscription = yield* PubSub.subscribe(events);
      const first: ReadonlyArray<Internal> = [
        ...(said === undefined ? [] : [{ kind: "state", event: said } as const]),
        ...[...made.values()].map((event) => ({ kind: "made", event }) as const),
        ...[...frames.keys()].map((computer) => ({ kind: "frame", computer }) as const),
      ];
      yield* mutex.withPermits(1)(
        Effect.gen(function* () {
          if ((yield* Ref.updateAndGet(subscribers, (count) => count + 1)) > 1) return;
          yield* Ref.set(running, yield* Effect.forkDetach(watching));
        }),
      );
      yield* Effect.addFinalizer(() =>
        mutex.withPermits(1)(
          Effect.gen(function* () {
            if ((yield* Ref.updateAndGet(subscribers, (count) => count - 1)) > 0) return;
            const fiber = yield* Ref.getAndSet(running, undefined);
            if (fiber !== undefined) yield* Fiber.interrupt(fiber);
            // The next first subscriber starts from nothing known, never from this one's view.
            yield* Effect.sync(forgetAll);
          }),
        ),
      );
      // Per subscriber: a backlog of a computer's frames converges on the latest one, sent once.
      const sent = new Map<string, ZeropsComputerFrame>();
      return Stream.concat(Stream.fromIterable(first), Stream.fromSubscription(subscription)).pipe(
        Stream.map((internal): ZeropsComputerEvent | undefined => {
          if (internal.kind !== "frame") return internal.event;
          const frame = frames.get(internal.computer);
          if (frame === undefined || frame === sent.get(internal.computer)) return undefined;
          sent.set(internal.computer, frame);
          return frame;
        }),
        Stream.filter((event): event is ZeropsComputerEvent => event !== undefined),
      );
    });

    // Clicks and text reach the app in the order the person made them.
    const order = yield* Semaphore.make(1);
    return {
      subscribe,
      act: ({ computer, act, readsAnswer }) =>
        order
          .withPermits(1)(Effect.suspend(() => options.act(computer, act, frames.get(computer))))
          .pipe(Effect.map((acted) => (readsAnswer === true ? acted : undefined))),
      picture: options.picture,
    } satisfies ZeropsComputers["Service"];
  });

/**
 * A point on a captured window (pixels; a Retina capture is twice the window's size) as the screen
 * point a click presses.
 */
export const screenPoint = (
  { bounds, width, height }: Pick<ZeropsComputerFrame, "bounds" | "width" | "height">,
  pixel: { readonly x: number; readonly y: number },
): { readonly x: number; readonly y: number } => ({
  x: Math.round(bounds.x + (pixel.x * bounds.width) / (width || bounds.width || 1)),
  y: Math.round(bounds.y + (pixel.y * bounds.height) / (height || bounds.height || 1)),
});

const PREVIEW_SIDE = 640;
const PICTURE_SIDE = 2400;
/** A picture larger than this is brought back by the Mate, not drawn in a tab. */
const PICTURE_BYTES = 60 * 1024 * 1024;
const PREVIEWS_KEPT = 40;

const loadSharp = () => import("sharp").then((module) => module.default);

/** One picture from the computer as a JPEG no larger than `side`, base64. */
const readPicture = async (session: Session, path: string, side: number): Promise<string> => {
  const chunks: Buffer[] = [];
  const asked = await ask(session, "GET", `/get?path=${encodeURIComponent(path)}`);
  await readFiles(asked as AsyncIterable<Uint8Array>, async (head) => {
    if (head.size > PICTURE_BYTES) {
      asked.close();
      throw new Error("Too large to show.");
    }
    return {
      write: async (bytes) => {
        chunks.push(Buffer.from(bytes));
      },
      end: async () => {},
    };
  });
  const jpeg = await (
    await loadSharp()
  )(Buffer.concat(chunks))
    .rotate()
    .resize(side, side, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#808080" })
    .jpeg({ quality: side > PREVIEW_SIDE ? 86 : 72 })
    .toBuffer();
  return jpeg.toString("base64");
};

/** A picture drawn small; one that is no picture, or half written, is shown by its name. */
const drawPreview = async (session: Session, path: string): Promise<string | undefined> => {
  try {
    return await readPicture(session, path, PREVIEW_SIDE);
  } catch {
    return undefined;
  }
};

/** What `GET /events` sends: one state on each line. */
const readStates = async function* (session: Session): AsyncGenerator<HostState> {
  let rest = "";
  for await (const chunk of (await ask(session, "GET", "/events")) as AsyncIterable<Uint8Array>) {
    const lines = (rest + Buffer.from(chunk).toString("utf8")).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) yield JSON.parse(line) as HostState;
  }
};
const readWindow = async function* (session: Session): AsyncGenerator<WindowMessage> {
  const reader = makeWindowReader();
  for await (const chunk of (await ask(session, "GET", "/window")) as AsyncIterable<Uint8Array>) {
    yield* reader.push(chunk);
    if (reader.broken) return;
  }
};

/** A stream that ends where its source fails: the link is gone, and the feed says so. */
const untilGone = <A>(read: () => AsyncIterable<A>): Stream.Stream<A> =>
  Stream.fromAsyncIterable(read(), (cause) => cause).pipe(Stream.catch(() => Stream.empty));

export const layer = Layer.effect(
  ZeropsComputers,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const paths = computerPaths(config.baseDir);
    const previews = new Map<string, string | undefined>();
    /** Asks on a session of its own; a computer that is not here, or refuses, answers nothing. */
    const once = <A>(id: string, work: (session: Session) => Promise<A>) =>
      Effect.promise(async (): Promise<{ readonly answer: A } | "not-answered"> => {
        const session = await openLink(paths.socket(id));
        if (session === undefined) return "not-answered";
        try {
          return { answer: await work(session) };
        } catch {
          return "not-answered";
        } finally {
          session.close();
        }
      });
    /** A computer is one of those the Mate keeps, never a path the caller made up. */
    const whenKept = <A>(id: string, unknown: A, effect: Effect.Effect<A>) =>
      Effect.suspend(() =>
        readComputerRecords(paths).computers.some((record) => record.id === id)
          ? effect
          : Effect.succeed(unknown),
      );
    return yield* make({
      connect: connectLines(
        config.zerops?.projectId ?? "<project>",
        config.zerops?.hostname ?? "zcp",
      ),
      readKept: Effect.sync(() => readComputerRecords(paths)),
      watch: watchFolder(paths.dir),
      openLink: (id) =>
        Effect.acquireRelease(
          Effect.promise(() => openCurrentLink(paths.socket(id))),
          (link) => Effect.sync(() => link?.session.destroy()),
        ).pipe(
          Effect.map((link): ComputerLink | undefined => {
            if (link === undefined) return undefined;
            const { session } = link;
            return {
              states: untilGone(() => readStates(session)),
              window: untilGone(() => readWindow(session)),
              preview: (item) =>
                Effect.promise(async () => {
                  const key = `${id}\n${item.path}\n${item.at}\n${item.size}`;
                  if (!previews.has(key)) previews.set(key, await drawPreview(session, item.path));
                  for (const old of [...previews.keys()].slice(0, previews.size - PREVIEWS_KEPT)) {
                    previews.delete(old);
                  }
                  return previews.get(key);
                }),
            };
          }),
        ),
      act: (id, act, frame) =>
        whenKept<ZeropsComputerActed>(
          id,
          undefined,
          Effect.suspend((): Effect.Effect<ZeropsComputerActed> => {
            switch (act.kind) {
              case "forget":
                return once(id, (session) => askJson(session, "POST", "/forget")).pipe(
                  // Last: the computer's next attach is refused by the missing record.
                  Effect.andThen(
                    Effect.sync(() => NodeFS.rmSync(paths.record(id), { force: true })),
                  ),
                );
              case "stop":
                return Effect.asVoid(
                  once(id, (session) => askJson(session, "DELETE", `/runs/${act.run}`)),
                );
              case "apps":
                return Effect.asVoid(
                  once(id, (session) => askJson(session, "POST", "/apps", { on: act.on })),
                );
              case "click":
              case "text": {
                // The tab takes no input without a window; a click that lost its frame is a race at worst.
                if (act.kind === "click" && frame === undefined) return Effect.void;
                const point =
                  act.kind === "click" && frame !== undefined ? screenPoint(frame, act) : undefined;
                // The person's own press is their go-ahead, so it does not wait for the computer to be free.
                const words = [
                  "--while-in-use",
                  ...(point === undefined
                    ? ["type", act.kind === "text" ? act.text : ""]
                    : ["press", String(point.x), String(point.y)]),
                ];
                return once(id, async (session) => {
                  const asked = await ask(session, "POST", "/device", (stream) =>
                    stream.end(JSON.stringify({ words })),
                  );
                  return keptBack(asked as AsyncIterable<Uint8Array>);
                }).pipe(
                  Effect.map((read) =>
                    read === "not-answered" || read.answer === undefined
                      ? undefined
                      : { refused: read.answer },
                  ),
                );
              }
            }
          }),
        ),
      picture: ({ computer, path }) =>
        whenKept(
          computer,
          {},
          Effect.map(
            once(computer, (session) => readPicture(session, path, PICTURE_SIDE)),
            (read) => (read === "not-answered" ? {} : { data: read.answer }),
          ),
        ),
    });
  }),
);
