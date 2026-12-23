/**
 * The account's designs: one demanded stream per Mate and folder, shared by every view that holds
 * it and stopped with the last, and the writes a canvas makes. Gone with the account.
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import {
  DesignError,
  EnvironmentAuthorizationError,
  WS_METHODS,
  type DesignBrought,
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
import { neverLeft } from "../../rpc/link.ts";
import { mateDesignId, type MateDesignKey } from "../families/mateDesign.ts";
import { designWriteSend } from "../operations/executors/mateDesignWrite.ts";
import type { AccountStore } from "../store.ts";
import { makeMateDesignWire, startMateDesign } from "./mateDesign.ts";
import { makeDesignHistoryReads } from "./mateDesignHistory.ts";
import {
  designAssetSend,
  designFontsSend,
  designCarrySend,
  designCopySend,
  designVectoriseSend,
  designMoveSend,
  makeDesignWrites,
} from "./mateDesignWrites.ts";

/** A page's reading, its pictures copied and its screen written: the server's own bounds, and a little. */
const BRING_PAGE_BOUND_MS = 60_000;
const isDesignError = Schema.is(DesignError);
const isAuthorization = Schema.is(EnvironmentAuthorizationError);

export function makeMateDesigns(options: {
  readonly store: AccountStore;
  readonly registry: EnvironmentRegistry["Service"];
  readonly makeId: () => string;
}) {
  const { store, registry } = options;
  const held = new Map<string, { count: number; readonly stop: () => void }>();
  let closed = false;
  const writes = makeDesignWrites({
    store,
    send: designWriteSend(registry),
    sendAsset: designAssetSend(registry),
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
        if (--holding.count === 0) {
          holding.stop();
          held.delete(id);
        }
      };
    },
    write: writes.write,
    putAsset: writes.putAsset,
    putFile: writes.putFile,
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
      page: { readonly url: string; readonly width: number; readonly selector?: string },
      writer: string | undefined,
    ): Promise<DesignBrought> {
      const answer = await Effect.runPromise(
        Effect.result(
          registry
            .run(
              key.environmentId as EnvironmentId,
              request(WS_METHODS.designsBringPage, {
                path: key.path,
                url: page.url,
                width: page.width,
                ...(page.selector === undefined ? {} : { selector: page.selector }),
                ...(writer === undefined ? {} : { writer }),
              }),
            )
            .pipe(Effect.timeout(BRING_PAGE_BOUND_MS)),
        ),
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
      const answer = await Effect.runPromise(
        Effect.result(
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
        ),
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
      const read = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const http = yield* HttpClient.HttpClient;
            const response = yield* http.execute(HttpClientRequest.get(address));
            if (response.status < 200 || response.status >= 300) return null;
            return new Uint8Array(yield* response.arrayBuffer);
          }).pipe(Effect.provide(FetchHttpClient.layer)),
        ),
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
      for (const entry of held.values()) entry.stop();
      held.clear();
    },
  };
}

export type MateDesigns = ReturnType<typeof makeMateDesigns>;

/** A picture's boxes as read, or that they could not be. */
export type PictureBoxes =
  | { readonly kind: "read"; readonly boxes: ReadonlyArray<ElementBox> }
  | { readonly kind: "unread" };
