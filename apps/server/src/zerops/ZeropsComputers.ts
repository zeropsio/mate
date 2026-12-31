// @effect-diagnostics nodeBuiltinImport:off
/**
 * The person's own computers as the Your computers tab shows them: whether each is here, what runs on
 * it, what was made there, and the open app's window. A sibling of {@link ./ZeropsBrowserStream.ts}
 * with the same shape: `subscribe` for what they say, `act` for what the person presses.
 *
 * On demand: the first subscriber opens each link's socket (`computer/attach.ts` serves them) and the
 * last one's leaving lets them go. Nothing is asked on a timer: a computer says each change on
 * `GET /events`, and one that is away is waited for on the folder of records and sockets. A window and
 * what was made there are read only while a subscriber takes pictures.
 *
 * @module ZeropsComputers
 */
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
import * as Clock from "effect/Clock";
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
import * as SubscriptionRef from "effect/SubscriptionRef";

import { ServerConfig } from "../config.ts";
import {
  keptComputer,
  makeKeptReader,
  readComputerRecords,
  writeComputerRecord,
} from "./computer/attach.ts";
import { type GoAheadGiven, type HandsHeard, makeGoAheads } from "./computer/goAheads.ts";
import {
  ask,
  askJson,
  ComputerAnswer,
  filesOnly,
  lendLess,
  forgetComputer,
  isRefused,
  openCurrentLink,
  packedDigest,
  updateWaits,
  openLink,
  type Session,
  stopComputer,
} from "./computer/client.ts";
import {
  computerPaths,
  type ComputerRecord,
  connectLines,
  type KeptComputers,
} from "./computer/record.ts";
import {
  type DoorYes,
  type HandsAnswer,
  type HandsAsked,
  type HostMade,
  type HostState,
  type Press,
  type Pressed,
  readFiles,
} from "./computer/wire.ts";
import { makeWindowReader, type WindowMessage } from "./computer/windowWire.ts";
import { watchFolder, type WatchFiles } from "./fileWatch.ts";
import { ZeropsComputerEntry } from "./ZeropsComputerEntry.ts";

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
  readonly entry: Pick<ZeropsComputerEntry["Service"], "shown" | "changes" | "letIn" | "refuse">;
  readonly readKept: Effect.Effect<KeptComputers>;
  /** Notes the key a computer offers, before a press can let it in: Forget then takes it off Zerops. */
  readonly noteKey: (id: string, key: string) => Effect.Effect<void>;
  /** One computer's link, or nothing while it is not connected. */
  readonly openLink: (id: string) => Effect.Effect<ComputerLink | undefined, never, Scope.Scope>;
  /** A watch on the records and the links' sockets. */
  readonly watch: WatchFiles;
  readonly act: (
    id: string,
    act: Exclude<ZeropsComputerAct, { readonly kind: "go-ahead" }>,
    /** The app whose window the tab shows, and its picture. */
    seen: { readonly app: string; readonly frame: ZeropsComputerFrame } | undefined,
  ) => Effect.Effect<ZeropsComputerActed>;
  readonly picture: (input: ZeropsComputerPictureInput) => Effect.Effect<ZeropsComputerPicture>;
  /** Hands one computer the person's word that the Mate may click and type while they use it. */
  readonly tellHands: (id: string, asked: HandsAsked) => Effect.Effect<HandsHeard>;
}

export class ZeropsComputers extends Context.Service<
  ZeropsComputers,
  {
    /** `wordsOnly`: the states alone, and no picture is read for this subscriber. */
    readonly subscribe: (input: {
      readonly wordsOnly?: boolean;
    }) => Effect.Effect<Stream.Stream<ZeropsComputerEvent>, never, Scope.Scope>;
    /** What the person presses in the tab; a no-op while that computer is not here. */
    readonly act: (input: ZeropsComputerActInput) => Effect.Effect<ZeropsComputerActed>;
    readonly picture: (input: ZeropsComputerPictureInput) => Effect.Effect<ZeropsComputerPicture>;
    /**
     * What the person said lets the Mate click and type while they use the computer.
     */
    readonly goAhead: (
      meant: ComputerRecord,
      given: Omit<GoAheadGiven, "computer">,
    ) => Effect.Effect<{ readonly text: string; readonly isError: boolean }>;
    /** The person took their word back: clicking and typing waits for them again everywhere. */
    readonly takeBack: Effect.Effect<boolean>;
    /** A run ended; `run` is the one its conversation is on now. */
    readonly workEnded: (conversation: string, run: string | undefined) => Effect.Effect<void>;
  }
>()("t3/zerops/ZeropsComputers") {}

/** Pictures drawn small in the tab; the rest are named. */
const PREVIEWS = 4;
const WINDOW_RETRY = Duration.seconds(2);
/** How often a line on the page looks whether its word is due to change. */
const WORD_LOOK = Duration.minutes(1);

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
  goAhead: (id: string) => ZeropsConnectedComputer["goAhead"] = () => undefined,
  entry?: ZeropsComputersState["entry"],
): ZeropsComputersState => ({
  type: "state",
  computers: kept.computers.map(({ id, computer, tooOld }) => {
    const holds = goAhead(id);
    return {
      id,
      ...(heard.get(id) ?? quiet(computer, "asking")),
      ...(holds === undefined ? {} : { goAhead: holds }),
      ...(tooOld ? { updateNeeded: true as const } : {}),
    };
  }),
  connect,
  unreadable: kept.unreadable,
  stops: true,
  levels: true,
  ...(entry === undefined ? {} : { entry }),
});

export const make = (options: ZeropsComputersOptions) =>
  Effect.gen(function* () {
    const events = yield* PubSub.unbounded<Internal>();
    const subscribers = yield* Ref.make(0);
    /** The subscribers that take pictures too. */
    const lookers = yield* SubscriptionRef.make(0);
    const running = yield* Ref.make<Fiber.Fiber<void> | undefined>(undefined);
    const mutex = yield* Semaphore.make(1);
    // What is known now, for whoever subscribes next.
    let kept: KeptComputers | undefined;
    let said: ZeropsComputersState | undefined;
    const heard = new Map<string, Heard>();
    const made = new Map<string, ZeropsComputerMadeEvent>();
    const frames = new Map<string, ZeropsComputerFrame>();
    /** Computers whose app closed the window it showed: with no picture there is nothing to press. */
    const windowless = new Set<string>();
    const forgetAll = () => {
      kept = undefined;
      said = undefined;
      for (const known of [heard, made, frames, windowless]) known.clear();
    };

    const say = Effect.gen(function* () {
      const entry = yield* options.entry.shown;
      if (kept === undefined) return;
      const event = computersState(kept, heard, options.connect, goAheads.shown, entry);
      if (NodeUtil.isDeepStrictEqual(said, event)) return;
      said = event;
      yield* PubSub.publish(events, { kind: "state", event });
    });
    const goAheads = yield* makeGoAheads({
      tell: options.tellHands,
      changed: Effect.suspend(() => say),
    });
    const hear = (id: string, now: Heard) =>
      Effect.suspend(() => {
        // A frame of an earlier app never shows under another, nor under no app at all.
        if (heard.get(id)?.app !== now.app) frames.delete(id);
        heard.set(id, now);
        return say;
      });

    /** Runs `look` while somebody takes pictures, and `left` once nobody does. */
    const whileLookedAt = (look: Effect.Effect<unknown>, left: Effect.Effect<unknown>) =>
      SubscriptionRef.changes(lookers).pipe(
        Stream.map((count) => count > 0),
        Stream.changes,
        Stream.switchMap((looked) => Stream.fromEffect(looked ? look : left)),
        Stream.runDrain,
      );

    /** Whoever looks next starts from no picture; a window seen closed stays so until one is seen. */
    const leaveWindow = (id: string) => Effect.sync(() => frames.delete(id));

    /** The window of the app that is open, for as long as this app is. */
    const showWindow = (id: string, app: string, link: ComputerLink) =>
      Stream.runForEach(link.window, (message) =>
        Effect.gen(function* () {
          const now = heard.get(id);
          if (now === undefined || message.type === "tick") return;
          if (message.type === "state") {
            // An app that has shown nothing yet is still opening.
            if (!frames.has(id)) return;
            windowless.add(id);
            const { app: _closed, ...rest } = now;
            return yield* hear(id, rest);
          }
          if (windowless.delete(id)) yield* hear(id, { ...now, app });
          const { bytes, size: _size, ...rest } = message;
          frames.set(id, { ...rest, computer: id, data: Buffer.from(bytes).toString("base64") });
          yield* PubSub.publish(events, { kind: "frame", computer: id });
        }),
      ).pipe(Effect.andThen(Effect.sleep(WINDOW_RETRY)), Effect.forever);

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
            | {
                readonly items: ReadonlyArray<HostMade>;
                /** It was over since these were asked for. */
                over: boolean;
                readonly fiber: Fiber.Fiber<unknown>;
              }
            | undefined;
          yield* Stream.runForEach(link.states, (state) =>
            Effect.gen(function* () {
              const app = state.computer.apps === "on" ? state.app : undefined;
              // Stopped or over at the computer itself, or its apps turned off there, no word holds any more.
              if (
                state.computer.stopped !== undefined ||
                state.computer.loan?.over !== undefined ||
                state.computer.apps !== "on"
              ) {
                yield* goAheads.over(id);
              }
              // First, so that no picture of the app before stands under this one.
              const before = window;
              if (before !== undefined && before.app !== app) {
                yield* Fiber.interrupt(before.fiber);
                window = undefined;
                windowless.delete(id);
              }
              if (state.entry?.waiting) yield* options.noteKey(id, state.entry.key);
              yield* hear(id, {
                computer: state.computer,
                presence: "here",
                runs: state.runs,
                inUse: state.inUse,
                ...(updateWaits(state, packedDigest()) ? { updateWaits: true } : {}),
                ...(state.hands === true ? { takesGoAhead: true } : {}),
                ...(app === undefined || windowless.has(id) ? {} : { app }),
                ...(state.entry?.waiting ? { moves: state.entry.key } : {}),
              });
              if (window === undefined && app !== undefined) {
                window = {
                  app,
                  fiber: yield* Effect.forkScoped(
                    whileLookedAt(showWindow(id, app, link), leaveWindow(id)),
                  ),
                };
              }
              // A computer whose loan is over hands out no picture; lent again it has those it owes.
              const over = state.computer.loan?.over !== undefined;
              const owes = shown?.over === true && !over;
              if (shown !== undefined) shown.over ||= over;
              if (owes || !NodeUtil.isDeepStrictEqual(shown?.items, state.made)) {
                if (shown !== undefined) yield* Fiber.interrupt(shown.fiber);
                shown = {
                  items: state.made,
                  over,
                  fiber: yield* Effect.forkScoped(
                    whileLookedAt(
                      showMade(id, link, state.made),
                      Effect.sync(() => made.delete(id)),
                    ),
                  ),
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
          windowless.delete(id);
          yield* hear(id, quiet(heard.get(id)?.computer ?? computer, "away"));
          yield* Queue.take(changed);
        }
      });

    /** Runs while someone watches. */
    const watching = Effect.scoped(
      Effect.gen(function* () {
        const changes = yield* options.watch;
        yield* Effect.forkScoped(Stream.runForEach(options.entry.changes, () => say));
        yield* Effect.forkScoped(Effect.forever(Effect.andThen(Effect.sleep(WORD_LOOK), say)));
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
            for (const known of [heard, made, frames, windowless]) known.delete(id);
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

    const subscribe: ZeropsComputers["Service"]["subscribe"] = Effect.fnUntraced(function* ({
      wordsOnly = false,
    }) {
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
      if (!wordsOnly) {
        yield* Effect.acquireRelease(
          SubscriptionRef.update(lookers, (count) => count + 1),
          () => SubscriptionRef.update(lookers, (count) => count - 1),
        );
      }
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
          if (wordsOnly && internal.kind !== "state") return undefined;
          if (internal.kind !== "frame") return internal.event;
          const frame = frames.get(internal.computer);
          if (frame === undefined || frame === sent.get(internal.computer)) return undefined;
          sent.set(internal.computer, frame);
          return frame;
        }),
        Stream.filter((event): event is ZeropsComputerEvent => event !== undefined),
      );
    });

    const pressGoAhead = (computer: string, on: boolean): Effect.Effect<ZeropsComputerActed> =>
      on
        ? Clock.currentTimeMillis.pipe(
            Effect.flatMap((at) => goAheads.give({ computer, at })),
            Effect.map((heard) =>
              typeof heard !== "string" && heard.held
                ? undefined
                : { refused: heard === "away" ? GO_ON_UNKNOWN : NO_GO_AHEAD },
            ),
          )
        : goAheads
            .end(computer)
            .pipe(Effect.map((ended) => (ended ? undefined : { refused: GO_ON_UNKNOWN })));

    // Clicks and text reach the app in the order the person made them.
    const order = yield* Semaphore.make(1);
    /** How often each was stopped: what still waited for its turn then is never made. */
    const stops = new Map<string, number>();
    return {
      subscribe,
      act: ({ computer, act, readsAnswer }) =>
        Effect.suspend(() => {
          // The picture it was made on, before it waits for its turn.
          const app = heard.get(computer)?.app;
          const frame = frames.get(computer);
          const seen = app === undefined || frame === undefined ? undefined : { app, frame };
          if (act.kind === "go-ahead") return pressGoAhead(computer, act.on);
          // Whatever ends the Mate's work there ends the word it worked on; it never waits for that.
          const ends =
            act.kind === "stop-all" ||
            act.kind === "files-only" ||
            act.kind === "forget" ||
            (act.kind === "apps" && !act.on);
          // A key, not one of those kept.
          const acted: Effect.Effect<ZeropsComputerActed> =
            act.kind === "let-in"
              ? options.entry.letIn(computer)
              : act.kind === "refuse"
                ? options.entry.refuse(computer)
                : ends
                  ? Effect.andThen(goAheads.over(computer), options.act(computer, act, seen))
                  : options.act(computer, act, seen);
          const before = stops.get(computer) ?? 0;
          if (act.kind === "stop-all" || act.kind === "files-only") stops.set(computer, before + 1);
          // Only what the person does in the app waits: a Stop never does, behind anything.
          if (act.kind !== "click" && act.kind !== "text") return acted;
          return order.withPermits(1)(
            Effect.suspend(() =>
              (stops.get(computer) ?? 0) === before ? acted : Effect.succeed(STOPPED_MEANWHILE),
            ),
          );
        }).pipe(Effect.map((acted) => (readsAnswer === true ? acted : undefined))),
      picture: options.picture,
      goAhead: (meant, given) =>
        Effect.gen(function* () {
          const heard = yield* goAheads.give({ ...given, computer: meant.id });
          return goAheadWords(heard, meant.computer.name);
        }),
      takeBack: goAheads.endAll,
      workEnded: goAheads.workEnded,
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

/**
 * What the computer is told of a click or words: for the window as it stood in the picture they were
 * made on, which may be older than the last one here. A page from before that says none.
 */
export const pressOf = (
  act: Extract<ZeropsComputerAct, { readonly kind: "click" | "text" }>,
  seen: { readonly app: string; readonly frame: ZeropsComputerFrame } | undefined,
): Press | undefined => {
  const on = act.on ?? (seen && { app: seen.app, bounds: seen.frame.bounds });
  if (on === undefined) return undefined;
  // Sent as the tab closes, so the Mate may have let its picture go already.
  if (act.kind === "text") return { ...on, text: act.text };
  return seen && { ...on, at: screenPoint({ ...seen.frame, bounds: on.bounds }, act) };
};

/** A connector from before presses went by their picture; it updates itself while nothing runs. */
const OLD_CONNECTOR_WORDS =
  "The connector on this computer updates once what runs there has ended, so nothing was pressed.";
const JUST_UPDATED_WORDS =
  "The connector on this computer has just updated, so nothing was pressed. Try again.";
const STOPPED_MEANWHILE: ZeropsComputerActed = {
  refused: "This computer was stopped meanwhile, so nothing was pressed.",
  drop: true,
};
/** What the page says under a Stop or a go-on. */
const STOP_UNKNOWN = "The computer did not answer, so your Mate may still work there. Try again.";
const STOP_LEFT = "Something there has not ended yet. Press Stop again.";
const STOP_UNSAVED =
  "Stopped now, but the computer couldn't save that, so a restart may let your Mate go on. Its disk may be full.";
/** Under a choice of only files. */
const APPS_UNKNOWN = "The computer did not answer, so this may not have changed there. Try again.";
const FILES_ONLY_UNKNOWN = "The computer did not answer, so nothing changed for sure. Try again.";
const FILES_ONLY_OLD =
  "The connector there can't do this yet. Paste the line on that computer again, with only files.";
const FILES_ONLY_LEFT = "Your Mate can start nothing there now, but something has not ended yet.";
const FILES_ONLY_UNSAVED =
  "Only files now, but the computer couldn't save that. Its disk may be full: after a restart, check here what holds.";
const LEND_LESS_UNKNOWN = "The computer did not answer, so it may still be lent always. Try again.";
const ASK_ON_ENTRY_UNKNOWN =
  "The computer did not answer, so it may still be kept open. Try again.";
const FORGET_DEVICES_UNKNOWN =
  "The computer did not answer, so it may still know your other computers. Try again.";
const LEND_LESS_OLD =
  "The connector there can't do this yet. It updates itself once nothing runs there; then try again.";
const LEND_LESS_UNSAVED =
  "Only for this work now, but the computer couldn't save that. Its disk may be full: after a restart, check here what holds.";
const ASK_ON_ENTRY_UNSAVED =
  "It closes and asks you now, but the computer couldn't save that. Its disk may be full: after a restart, check here what holds.";
const FORGET_DEVICES_UNSAVED =
  "It asks about them now, but the computer couldn't save that. Its disk may be full: after a restart, check here what holds.";
/** What the page reads of a press that only takes back: nothing heard, and heard but not kept. */
const TAKEN_BACK = {
  "lend-less": [LEND_LESS_UNKNOWN, LEND_LESS_UNSAVED],
  "ask-on-entry": [ASK_ON_ENTRY_UNKNOWN, ASK_ON_ENTRY_UNSAVED],
  "forget-devices": [FORGET_DEVICES_UNKNOWN, FORGET_DEVICES_UNSAVED],
} as const;
const GO_ON_UNKNOWN = "The computer did not answer. Try again.";
/** Under a computer that is to get a way of its own. */
const MOVE_UNKNOWN = "The computer did not answer, so nothing changed. Try again.";
const MOVE_UNREAD = "Zerops did not say whether this computer is let in. Try again.";
const MOVE_NOT_IN = "Zerops has not let this computer in yet, so nothing changed. Try again.";
const NO_GO_AHEAD = "Your Mate can't click there now, so nothing changed.";
/** What the agent is told once it handed on the person's word. */
export const goAheadWords = (heard: HandsHeard, name: string) => {
  if (heard === "away") {
    return { text: `${name} does not answer now, so nothing changed.`, isError: true };
  }
  if (heard === "too-old") {
    return {
      text: `The connector on ${name} is from before this and updates itself once nothing runs there. Until it has, their yes holds for this turn: put --while-in-use as the first word after computer device where you click or type.`,
      isError: false,
    };
  }
  return heard.held
    ? {
        text: `You may click and type on ${name} while they use it, until this turn ends or they end it. They see it in Your computers.`,
        isError: false,
      }
    : {
        text: `Not taken on ${name}: ${heard.why ?? "after they said this they ended it, or apps are not allowed there now. Ask them again."}`,
        isError: true,
      };
};
const NO_ANSWER: Pressed = {
  refused: "The computer did not answer. Look at the window before you try again.",
  drop: true,
};

/** What the computer itself answered; a link that broke on the way is no answer. */
const bySelf = (error: unknown): ComputerAnswer => {
  if (error instanceof ComputerAnswer && error.status < 500 && !isRefused(error)) return error;
  throw error;
};

const PREVIEW_SIDE = 640;
const PICTURE_SIDE = 2400;
/** A picture larger than this is brought back by the Mate, not drawn in a tab. */
const PICTURE_BYTES = 60 * 1024 * 1024;
const PREVIEWS_KEPT = 40;

const loadSharp = () => import("sharp").then((module) => module.default);

/** One picture from the computer as a JPEG no larger than `side`, base64. */
const readPicture = async (
  session: Session,
  path: string,
  side: number,
  came: () => void = () => {},
): Promise<string> => {
  const chunks: Buffer[] = [];
  const asked = await ask(session, "GET", `/get?path=${encodeURIComponent(path)}&shown=1`);
  await readFiles(asked as AsyncIterable<Uint8Array>, async (head) => {
    if (head.size > PICTURE_BYTES) {
      came();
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
  came();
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
export const drawPreview = async (
  session: Session,
  path: string,
): Promise<string | "not-read" | undefined> => {
  let answered = false;
  try {
    return await readPicture(session, path, PREVIEW_SIDE, () => {
      answered = true;
    });
  } catch {
    // Refused or cut: another time the computer may hand it out.
    return answered ? undefined : "not-read";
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
  // Read anew each time it runs: the window is asked for again after its picture ended.
  Stream.suspend(() => Stream.fromAsyncIterable(read(), (cause) => cause)).pipe(
    Stream.catch(() => Stream.empty),
  );

export const layer = Layer.effect(
  ZeropsComputers,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const paths = computerPaths(config.baseDir);
    const entry = yield* ZeropsComputerEntry;
    /** Where a computer away from the project's network asks this Mate. */
    const publicly = config.zerops?.publicOrigin;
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
    /**
     * A computer is one of those the Mate keeps, never a path the caller made up. One whose record
     * can't be read is still one of them, so it is the computer itself that says what became of it.
     */
    const whenKept = <A>(id: string, unknown: A, effect: Effect.Effect<A>) =>
      Effect.suspend(() =>
        keptComputer(paths, id) === undefined ? Effect.succeed(unknown) : effect,
      );
    const noteKey = (id: string, key: string) =>
      Effect.sync(() => {
        const record = readComputerRecords(paths).computers.find((one) => one.id === id);
        if (record !== undefined && record.key !== key && record.offers !== key) {
          writeComputerRecord(paths, { ...record, offers: key });
        }
      });
    return yield* make({
      noteKey,
      connect: connectLines(
        config.zerops?.projectId ?? "<project>",
        config.zerops?.hostname ?? "zcp",
      ),
      entry,
      readKept: Effect.sync(makeKeptReader(paths)),
      watch: watchFolder(paths.dir),
      openLink: (id) =>
        Effect.acquireRelease(
          Effect.promise(() =>
            openCurrentLink(paths.socket(id)).catch((error: unknown) => {
              // Refused, the link is of no use to this server; the next change of the record asks again.
              if (isRefused(error)) return undefined;
              throw error;
            }),
          ),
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
                  if (!previews.has(key)) {
                    const drawn = await drawPreview(session, item.path);
                    if (drawn === "not-read") return undefined;
                    previews.set(key, drawn);
                  }
                  for (const old of [...previews.keys()].slice(0, previews.size - PREVIEWS_KEPT)) {
                    previews.delete(old);
                  }
                  return previews.get(key);
                }),
            };
          }),
        ),
      act: (id, act, seen) =>
        whenKept<ZeropsComputerActed>(
          id,
          { refused: "This computer is no longer connected.", drop: true },
          Effect.suspend((): Effect.Effect<ZeropsComputerActed> => {
            switch (act.kind) {
              case "forget":
                return Effect.asVoid(Effect.promise(() => forgetComputer(paths, id)));
              case "let-in":
              case "refuse":
                // Of a key: `make` answered it.
                return Effect.void;
              case "move":
                return Effect.gen(function* () {
                  const read = yield* once(id, (session) =>
                    askJson<HostState>(session, "GET", "/state"),
                  );
                  if (read === "not-answered") return { refused: MOVE_UNKNOWN };
                  const waiting = read.answer.entry;
                  if (!waiting?.waiting) return undefined;
                  const way = yield* entry.wayOf(waiting.key);
                  if (way === "unreadable") return { refused: MOVE_UNREAD };
                  if (way === undefined) return { refused: MOVE_NOT_IN };
                  yield* noteKey(id, waiting.key);
                  const moved = yield* once(id, (session) =>
                    askJson<Pressed>(session, "PUT", "/way", {
                      way,
                      ...(publicly === undefined ? {} : { mate: `${publicly}/mate` }),
                    }),
                  );
                  if (moved === "not-answered") return { refused: MOVE_UNKNOWN };
                  const { refused } = moved.answer;
                  return refused === undefined ? undefined : { refused };
                });
              case "stop-all":
                return Effect.map(
                  Effect.promise(() => stopComputer(paths.socket(id))),
                  (came) => {
                    if (came === undefined) return { refused: STOP_UNKNOWN };
                    if (came.left > 0) return { refused: STOP_LEFT, stopHolds: true };
                    return came.kept ? undefined : { refused: STOP_UNSAVED, stopHolds: true };
                  },
                );
              case "files-only":
                return Effect.map(
                  Effect.promise(() => filesOnly(paths.socket(id))),
                  (came) => {
                    if (came === undefined) return { refused: FILES_ONLY_UNKNOWN };
                    if (came === "too old") return { refused: FILES_ONLY_OLD };
                    if (came.left > 0) return { refused: FILES_ONLY_LEFT, stopHolds: true };
                    return came.kept ? undefined : { refused: FILES_ONLY_UNSAVED, stopHolds: true };
                  },
                );
              case "lend-less":
              case "ask-on-entry":
              case "forget-devices": {
                const [unknown, unsaved] = TAKEN_BACK[act.kind];
                return Effect.map(
                  Effect.promise(() => lendLess(paths.socket(id), act.kind)),
                  (came) => {
                    if (came === undefined) return { refused: unknown };
                    if (came === "too old") return { refused: LEND_LESS_OLD };
                    return came.kept ? undefined : { refused: unsaved, stopHolds: true };
                  },
                );
              }
              case "open-door":
              case "go-on":
                return Effect.map(
                  once(id, (session) =>
                    act.kind === "open-door"
                      ? askJson<Pressed>(session, "POST", "/door/yes", {
                          random: act.random,
                          key: act.key,
                          signature: act.signature,
                          device: act.device,
                        } satisfies DoorYes)
                      : askJson<Pressed>(session, "POST", "/go-on", { stopped: act.stopped }),
                  ),
                  (read) => {
                    const refused = read === "not-answered" ? GO_ON_UNKNOWN : read.answer.refused;
                    return refused === undefined ? undefined : { refused };
                  },
                );
              case "stop":
                return Effect.map(
                  once(id, (session) =>
                    askJson(session, "DELETE", `/runs/${act.run}`).catch(bySelf),
                  ),
                  (read) => (read === "not-answered" ? { refused: STOP_UNKNOWN } : undefined),
                );
              case "apps":
                return Effect.map(
                  once(id, (session) =>
                    askJson(session, "POST", "/apps", { on: act.on, mate: act.mate }).then(
                      () => undefined,
                      // Allowed there and nowhere else: the page says so where it was pressed.
                      (error: unknown) => {
                        const said = bySelf(error);
                        return said.status === 409 ? said.message : undefined;
                      },
                    ),
                  ),
                  (read) => {
                    const refused = read === "not-answered" ? APPS_UNKNOWN : read.answer;
                    return refused === undefined ? undefined : { refused };
                  },
                );
              case "click":
              case "text": {
                // No picture, no press: what stands there now is not what the person pressed on.
                const press = pressOf(act, seen);
                if (press === undefined) {
                  return Effect.succeed({
                    refused: "No window is shown here now, so nothing was pressed.",
                  });
                }
                return once(id, (session) =>
                  askJson<Pressed>(session, "POST", "/press", press).catch(
                    async (error: unknown): Promise<Pressed> => {
                      if (!(error instanceof ComputerAnswer && error.status === 404))
                        return NO_ANSWER;
                      // The page stays on its link while a run ends, so the update is asked for here.
                      const link = await openCurrentLink(paths.socket(id));
                      link?.session.close();
                      const updated = link !== undefined && link.state.runs.length === 0;
                      return { refused: updated ? JUST_UPDATED_WORDS : OLD_CONNECTOR_WORDS };
                    },
                  ),
                ).pipe(
                  Effect.map((read) => {
                    const { refused, drop } = read === "not-answered" ? NO_ANSWER : read.answer;
                    if (refused === undefined) return undefined;
                    return drop === true ? { refused, drop } : { refused };
                  }),
                );
              }
            }
          }),
        ),
      tellHands: (id, asked) =>
        whenKept<HandsHeard>(
          id,
          { held: false },
          Effect.map(
            once(id, (session) =>
              askJson<HandsAnswer>(session, "POST", "/hands", asked).catch(
                (error: unknown): HandsHeard => {
                  if (!(error instanceof ComputerAnswer) || error.status === 503) return "away";
                  // It never got there, so what held there still does.
                  if (isRefused(error)) return "away";
                  // Stopped there, over, or only files.
                  return error.status === 404
                    ? "too-old"
                    : { held: false, ...(error.status === 409 ? { why: error.message } : {}) };
                },
              ),
            ),
            (read) => (read === "not-answered" ? "away" : read.answer),
          ),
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
