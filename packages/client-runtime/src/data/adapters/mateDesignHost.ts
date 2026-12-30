/**
 * The account's designs: one demanded stream per Mate and folder, shared by every view that holds
 * it, left open for {@link DESIGN_LINGER_MS} after the last lets go ({@link DESIGNS_LINGERING} of
 * them at most) and stopped then, and the writes a canvas makes. Gone with the account.
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import {
  DesignError,
  EnvironmentAuthorizationError,
  WS_METHODS,
  type DesignBrought,
  type DesignMakeAccepted,
  type DesignMakeInput,
  type MadeKind,
  type MadeOffer,
  type DesignPictured,
  type EnvironmentId,
} from "@t3tools/contracts";
import {
  BOXES_KEYWORD,
  decodeBoxes,
  type ElementBox,
} from "@t3tools/shared/design/io/elementBoxes";
import { pngText } from "@t3tools/shared/design/io/pngText";

import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { request } from "../../rpc/client.ts";
import { answerOf, neverLeft } from "../../rpc/link.ts";
import { mateDesignId, mateDesignScope, type MateDesignKey } from "../families/mateDesign.ts";
import { streamOf } from "../reducer.ts";
import { liveOrHeld } from "../streamMachine.ts";
import { designWriteSend } from "../operations/executors/mateDesignWrite.ts";
import type { AccountStore } from "../store.ts";
import { makeMateDesignWire, startMateDesign } from "./mateDesign.ts";
import { startMateDesignWriting } from "./mateDesignWriting.ts";
import { startMateDesignMaking } from "./mateDesignMaking.ts";
import { makeDesignHistoryReads } from "./mateDesignHistory.ts";
import {
  designAssetSend,
  designPhotoFileSend,
  designFontsSend,
  designCarrySend,
  designCopySend,
  designVectoriseSend,
  designMoveSend,
  makeDesignWrites,
} from "./mateDesignWrites.ts";

/** A page's reading, its pictures copied and its screen written: the server's own bounds, and a little. */
const BRING_PAGE_BOUND_MS = 60_000;
/** A make's ask passes the Mate to HQ, with a picture to start from uploaded first. */
const MADE_BOUND_MS = 45_000;

/** A press's make as the Mate answered it: taken, refused, or not known whether it was asked. */
export type MadeAnswer =
  | ({ readonly _tag: "accepted" } & DesignMakeAccepted)
  | { readonly _tag: "refused"; readonly words: string }
  | { readonly _tag: "unconfirmed"; readonly words: string };
const isDesignError = Schema.is(DesignError);
const isAuthorization = Schema.is(EnvironmentAuthorizationError);

/**
 * How long a design's stream stays open after its last holder let it go: a reply scrolled back
 * into view, a tab opened again, takes the open stream over, its pages as the Mate has them now,
 * with no second snapshot and nothing shown from before.
 */
export const DESIGN_LINGER_MS = 2 * 60 * 1000;

/**
 * How many designs nobody holds stay open at once; one more closes the one let go longest ago.
 * Four: the Mate tells HQ the designs it has open so that it hears colleagues' changes, the latest
 * sixteen only (`sayOpen` in the server's Designs), so designs left open by a tab or two must
 * never push out the one a person is drawing on; and each costs the Mate a folder watch.
 */
export const DESIGNS_LINGERING = 4;

export function makeMateDesigns(options: {
  readonly store: AccountStore;
  readonly registry: EnvironmentRegistry["Service"];
  readonly makeId: () => string;
  readonly setTimer: (callback: () => void, delayMs: number) => unknown;
  readonly clearTimer: (handle: unknown) => void;
}) {
  const { store, registry } = options;
  const held = new Map<string, { count: number; readonly stop: () => void }>();
  /** The streams of the pages being written, by design, while a canvas holds them. */
  const writingHeld = new Map<string, { count: number; readonly stop: () => void }>();
  /** The streams of what is being made into a design's boxes, by design, while a canvas holds them. */
  const makingHeld = new Map<string, { count: number; readonly stop: () => void }>();
  /** Holds one stream of `held` per design until the last release. */
  const holdIn = (
    held: Map<string, { count: number; readonly stop: () => void }>,
    key: MateDesignKey,
    start: () => { readonly stop: () => void },
  ): (() => void) => {
    if (closed) return () => {};
    const id = mateDesignId(key);
    let entry = held.get(id);
    if (entry === undefined) {
      entry = { count: 0, ...start() };
      held.set(id, entry);
    }
    entry.count++;
    const holding = entry;
    let released = false;
    return () => {
      if (released || closed) return;
      released = true;
      if (--holding.count > 0) return;
      holding.stop();
      held.delete(id);
    };
  };
  /** The streams nobody holds, left open, the one let go longest ago first. */
  const lingering = new Map<string, { readonly timer: unknown; readonly unwatch: () => void }>();
  const unlinger = (id: string) => {
    const entry = lingering.get(id);
    if (entry === undefined) return;
    lingering.delete(id);
    options.clearTimer(entry.timer);
    entry.unwatch();
  };
  const stop = (id: string) => {
    unlinger(id);
    held.get(id)?.stop();
    held.delete(id);
  };
  const linger = (id: string, key: MateDesignKey) => {
    const scope = mateDesignScope(key);
    const live = () => liveOrHeld(streamOf(store.state(), scope));
    // A Mate that went away is not called again for a design nobody shows.
    if (!live()) return stop(id);
    const unwatch = store.subscribe(() => {
      if (!live()) stop(id);
    });
    lingering.set(id, { timer: options.setTimer(() => stop(id), DESIGN_LINGER_MS), unwatch });
    for (const [oldest] of lingering) {
      if (lingering.size <= DESIGNS_LINGERING) break;
      stop(oldest);
    }
  };
  let closed = false;
  const writes = makeDesignWrites({
    store,
    send: designWriteSend(registry),
    sendAsset: designAssetSend(registry),
    sendPhotoFile: designPhotoFileSend(registry),
    sendFonts: designFontsSend(registry),
    sendCopy: designCopySend(registry),
    sendVectorise: designVectoriseSend(registry),
    sendMove: designMoveSend(registry),
    sendCarry: designCarrySend(registry),
    current: () => !closed,
    makeId: options.makeId,
  });
  return {
    data: store.data,
    /** Holds one design's stream until the returned release; a closed account holds nothing. */
    hold(key: MateDesignKey): () => void {
      if (closed) return () => {};
      const id = mateDesignId(key);
      // One left open is taken over as it stands: the same stream, never a new one.
      unlinger(id);
      let entry = held.get(id);
      if (entry === undefined) {
        entry = {
          count: 0,
          ...startMateDesign({ key, store, wire: makeMateDesignWire({ registry, key }) }),
        };
        held.set(id, entry);
      }
      entry.count++;
      const holding = entry;
      let released = false;
      return () => {
        if (released || closed) return;
        released = true;
        if (--holding.count === 0) linger(id, key);
      };
    },
    /**
     * Holds the stream of the pages agents are writing in one design until the returned release:
     * only a canvas that shows the design asks, of a Mate that tells them (`designWriting`).
     */
    holdWriting(key: MateDesignKey): () => void {
      return holdIn(writingHeld, key, () => startMateDesignWriting({ key, store, registry }));
    },
    /**
     * Holds the stream of what is being made into one design's boxes until the returned release:
     * only a canvas that shows the design asks, of a Mate that makes them (`designMaking`).
     */
    holdMaking(key: MateDesignKey): () => void {
      return holdIn(makingHeld, key, () => startMateDesignMaking({ key, store, registry }));
    },
    /** HQ's offer of a kind to the signed-in person, as the Mate asks it; why not, in words. */
    async madeOffer(environmentId: string, kind: MadeKind): Promise<MadeOffer> {
      const answer = await answerOf(
        registry
          .run(environmentId as EnvironmentId, request(WS_METHODS.designsMadeOffer, { kind }))
          .pipe(Effect.timeout(MADE_BOUND_MS)),
      );
      if (answer._tag === "Success") return answer.success;
      const error = answer.failure;
      if (neverLeft(error)) throw new Error("The Mate is not connected.");
      if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
      throw new Error("The Mate did not answer in time: try again.");
    },
    /**
     * A press's make into a box: HQ's id and price once the Mate asked it, else why not in words.
     * A lost answer is not sent again: the box shows it where it was asked.
     */
    async make(
      key: MateDesignKey,
      input: Omit<DesignMakeInput, "path" | "writer">,
      writer: string | undefined,
    ): Promise<MadeAnswer> {
      const answer = await answerOf(
        registry
          .run(
            key.environmentId as EnvironmentId,
            request(WS_METHODS.designsMake, {
              ...input,
              path: key.path,
              ...(writer === undefined ? {} : { writer }),
            }),
          )
          .pipe(Effect.timeout(MADE_BOUND_MS)),
      );
      if (answer._tag === "Success") return { _tag: "accepted", ...answer.success };
      const error = answer.failure;
      if (neverLeft(error))
        return { _tag: "refused", words: "The Mate is not connected, so nothing was made." };
      if (isDesignError(error) && error.failure === "unconfirmed")
        return { _tag: "unconfirmed", words: error.message };
      if (isDesignError(error) || isAuthorization(error))
        return { _tag: "refused", words: error.message };
      // It may have gone through: never asked again on its own, the box shows it if it was.
      return {
        _tag: "unconfirmed",
        words: "The Mate's answer was lost: the box shows it if it was asked.",
      };
    },
    /** A failure read, or a made file put in its box by this canvas: the Mate's list lets it go. */
    async madeDone(key: MateDesignKey, id: string, how: "read" | "placed"): Promise<void> {
      await answerOf(
        registry.run(
          key.environmentId as EnvironmentId,
          request(how === "read" ? WS_METHODS.designsMadeRead : WS_METHODS.designsMadePlaced, {
            path: key.path,
            id,
          }),
        ),
      );
    },
    write: writes.write,
    putAsset: writes.putAsset,
    putFile: writes.putFile,
    putPhotoFile: writes.putPhotoFile,
    findFonts: writes.findFonts,
    takeFont: writes.takeFont,
    copy: writes.copy,
    vectorise: writes.vectorise,
    move: writes.move,
    /**
     * Brings a page of the web into the design as a new screen, read by the Mate's own browser;
     * answers its screen, or why not in words for the person.
     */
    async bringPage(
      key: MateDesignKey,
      page: {
        readonly url: string;
        readonly width: number;
        readonly selector?: string;
        readonly dark?: true;
      },
      writer: string | undefined,
    ): Promise<DesignBrought> {
      const answer = await answerOf(
        registry
          .run(
            key.environmentId as EnvironmentId,
            request(WS_METHODS.designsBringPage, {
              path: key.path,
              url: page.url,
              width: page.width,
              ...(page.selector === undefined ? {} : { selector: page.selector }),
              ...(page.dark === undefined ? {} : { dark: page.dark }),
              ...(writer === undefined ? {} : { writer }),
            }),
          )
          .pipe(Effect.timeout(BRING_PAGE_BOUND_MS)),
      );
      if (answer._tag === "Success") return answer.success;
      const error = answer.failure;
      if (neverLeft(error)) throw new Error("The Mate is not connected, so no page was read.");
      if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
      throw new Error("The Mate's answer was lost: the design shows the page if it came.");
    },
    /**
     * Takes a picture of a page of the web into the design's assets, by the Mate's own browser;
     * answers its file, or why not in words for the person.
     */
    async takePicture(
      key: MateDesignKey,
      page: { readonly url: string; readonly width: number; readonly name: string },
      writer: string | undefined,
    ): Promise<DesignPictured> {
      const answer = await answerOf(
        registry
          .run(
            key.environmentId as EnvironmentId,
            request(WS_METHODS.designsTakePicture, {
              path: key.path,
              url: page.url,
              width: page.width,
              name: page.name,
              ...(writer === undefined ? {} : { writer }),
            }),
          )
          .pipe(Effect.timeout(BRING_PAGE_BOUND_MS)),
      );
      if (answer._tag === "Success") return answer.success;
      const error = answer.failure;
      if (neverLeft(error)) throw new Error("The Mate is not connected, so no picture was taken.");
      if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
      throw new Error("The Mate's answer was lost: the design shows the picture if it came.");
    },
    /**
     * The boxes a page's picture carries inside it, read from the picture's own address: `unread`
     * where the picture could not be fetched, `read` with none where it carries none.
     */
    async pictureBoxes(address: string): Promise<PictureBoxes> {
      const read = await answerOf(
        Effect.gen(function* () {
          const http = yield* HttpClient.HttpClient;
          const response = yield* http.execute(HttpClientRequest.get(address));
          if (response.status < 200 || response.status >= 300) return null;
          return new Uint8Array(yield* response.arrayBuffer);
        }).pipe(Effect.provide(FetchHttpClient.layer)),
      );
      if (read._tag === "Failure" || read.success === null) return { kind: "unread" };
      const text = pngText(read.success, BOXES_KEYWORD);
      if (text === null) return { kind: "read", boxes: [] };
      const boxes = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown))(text);
      return boxes._tag === "Some"
        ? { kind: "read", boxes: decodeBoxes(boxes.value) }
        : { kind: "unread" };
    },
    merge: writes.merge,
    addToDraft: writes.addToDraft,
    bringIn: writes.bringIn,
    ...makeDesignHistoryReads(registry),
    close() {
      closed = true;
      for (const id of lingering.keys()) unlinger(id);
      for (const entry of held.values()) entry.stop();
      held.clear();
      for (const entry of writingHeld.values()) entry.stop();
      writingHeld.clear();
      for (const entry of makingHeld.values()) entry.stop();
      makingHeld.clear();
    },
  };
}

export type MateDesigns = ReturnType<typeof makeMateDesigns>;

/** A picture's boxes as read, or that they could not be. */
export type PictureBoxes =
  | { readonly kind: "read"; readonly boxes: ReadonlyArray<ElementBox> }
  | { readonly kind: "unread" };
