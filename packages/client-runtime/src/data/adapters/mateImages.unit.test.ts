import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { settle } from "../__fixtures__/zeropsWire.ts";
import {
  mateImageId,
  mateImageSizeKey,
  type MateImageKey,
  type MateImageReference,
} from "../families/mateImage.ts";
import { mateImage, mateImageSize } from "../projections/mateImage.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import type { StreamFault } from "../streamMachine.ts";
import { classifyImageHttp, makeMateImages } from "./mateImages.ts";

const key: MateImageKey = {
  environmentId: EnvironmentId.make("mate"),
  resource: { _tag: "attachment", attachmentId: "image", mimeType: "image/png" },
  rendition: { width: 80, height: 40 },
};

// witness: packages/client-runtime/src/data/adapters/mateImages.ts | access: fault.outcome === "authoritative-denial" ? "denied" : "unverified", → access: fault.outcome !== "authoritative-denial" ? "denied" : "unverified",
it.effect(
  "AD59: A retained image preview is withheld while access is unverified and purged on an authoritative denial",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const blob = new Blob(["picture"]);
      let receive: (fault: StreamFault | null) => void = () => {};
      const images = makeMateImages({
        store,
        wire: {
          read: () => Effect.succeed({ blob, digest: "picture" }),
          // The session is never repaired here: what is retained stays as access left it.
          repair: () => Effect.never,
          watch: (_, callback) =>
            Effect.sync(() => {
              receive = callback;
            }).pipe(Effect.andThen(Effect.never)),
        },
      });
      const preview = () => mateImage.derive(readsOfState(store.state()), key);
      // The bytes a later read of the same picture may reuse: listed only while they are kept.
      const retained = () => [...readsOfState(store.state()).index("mateImageDigest", "picture")];
      const release = images.demand(key);
      yield* Effect.gen(function* () {
        yield* settle;
        expect(preview()).toMatchObject({ kind: "ready", blob });
        receive(classifyImageHttp(503, "access-unverified"));
        yield* settle;
        expect(preview().kind).toBe("failed");
        expect(retained()).toEqual([mateImageId(key)]);
        receive(classifyImageHttp(403));
        yield* settle;
        expect(preview().kind).toBe("failed");
        expect(retained()).toEqual([]);
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            release();
            images.stop();
            store.close();
            registry.dispose();
          }),
        ),
      );
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateImages.ts | } else if (refused) forgetRefusal(id); → }
it.effect(
  "AD-PICTUREBACK: A picture its Mate could not show is asked again once that Mate is back on the line, one it showed is not; breaks: a picture a Mate's update brings back stays marked as missing in every page left open",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const blob = new Blob(["picture"]);
      let receive: (fault: StreamFault | null) => void = () => {};
      let kept = false;
      let reads = 0;
      const images = makeMateImages({
        store,
        wire: {
          read: () =>
            Effect.suspend(() => {
              reads++;
              return kept
                ? Effect.succeed({ blob, digest: "picture", dimensions: { width: 8, height: 4 } })
                : Effect.fail(classifyImageHttp(404));
            }),
          repair: () => Effect.never,
          watch: (_, callback) =>
            Effect.sync(() => {
              receive = callback;
            }).pipe(Effect.andThen(Effect.never)),
        },
      });
      const shown = () => mateImage.derive(readsOfState(store.state()), key);
      yield* Effect.gen(function* () {
        images.demand(key);
        // The chat lets go of a picture once it says it could not load, and asks again by its size.
        const size = { ...key, rendition: "size" } as const;
        const read = () => mateImageSize.derive(readsOfState(store.state()), key).kind;
        const release = images.demand(size);
        yield* settle;
        release();
        expect([shown().kind, read()]).toEqual(["failed", "none"]);
        kept = true;
        receive(null);
        expect(read()).toBe("reading");
        images.demand(size);
        yield* settle;
        expect(shown()).toMatchObject({ kind: "ready", blob });
        expect(read()).toBe("known");
        receive(null);
        yield* settle;
        expect(reads).toBe(4);
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            images.stop();
            store.close();
            registry.dispose();
          }),
        ),
      );
    }),
);

// witness: packages/client-runtime/src/data/projections/mateImage.ts | return fact.kind !== "unknown" || (fault → return fact.kind === "unknown" || (fault
it.effect(
  "AD-PICTURESIZE: A Mate's picture reads as its size still coming from before its size is asked until its Mate answers, then as the size its Mate read, none of its bytes read; breaks: a conversation is shown before its pictures know their shape, and each shrinks from its room under the reader",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const reference: MateImageReference = {
        environmentId: EnvironmentId.make("mate"),
        resource: { _tag: "attachment", attachmentId: "banner", mimeType: "image/png" },
      };
      const asked: Array<MateImageKey["rendition"]> = [];
      let answer: (size: { width: number; height: number }) => void = () => {};
      const images = makeMateImages({
        store,
        wire: {
          read: (read) =>
            Effect.callback((resume) => {
              asked.push(read.rendition);
              answer = (dimensions) => resume(Effect.succeed({ blob: null, dimensions }));
            }),
          repair: () => Effect.never,
        },
      });
      const size = () => mateImageSize.derive(readsOfState(store.state()), reference);
      yield* Effect.gen(function* () {
        expect(size()).toEqual({ kind: "reading" });
        const release = images.demand(mateImageSizeKey(reference));
        yield* settle;
        expect(size()).toEqual({ kind: "reading" });
        answer({ width: 1280, height: 577 });
        yield* settle;
        expect(size()).toEqual({ kind: "known", width: 1280, height: 577 });
        expect(asked).toEqual(["size"]);
        release();
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            images.stop();
            store.close();
            registry.dispose();
          }),
        ),
      );
    }),
);
