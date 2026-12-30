import { assert, it } from "@effect/vitest";
import type { DesignMaking } from "@t3tools/contracts";
import type { HqMadeListed } from "@t3tools/shared/hqMade";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { type MadeDelivery, makeDesignMakes } from "./designMakes.ts";
import type { MadeAsk, MadeHq } from "./madeHq.ts";

const MAKE_ID = "7f1c2a9e-0b6d-4e8f-9a3b-1c2d3e4f5a6b";
const DESIGN = "design/fernwood";
const PICTURE = new Uint8Array([0x52, 0x49, 0x46, 0x46]);

/** HQ as the spec says it answers, holding what the Mate asked; `file` answers as `fileAnswer`. */
const fakeHq = (options: {
  readonly listed?: ReadonlyArray<HqMadeListed>;
  readonly fileAnswer?: "made" | "silent";
}) => {
  const asked: Array<MadeAsk> = [];
  const hq: MadeHq = {
    offer: () => Effect.succeed({ _tag: "answered", value: { payer: "organisation", models: [] } }),
    ask: (ask) =>
      Effect.sync(() => {
        asked.push(ask);
        return { _tag: "answered", value: { id: MAKE_ID, price: 0.04 } };
      }),
    list: Effect.succeed({ _tag: "answered", value: options.listed ?? [] }),
    file: () =>
      Effect.succeed(
        options.fileAnswer === "silent"
          ? { _tag: "silent" }
          : { _tag: "answered", value: { bytes: PICTURE, contentType: "image/webp" } },
      ),
    upload: () => Effect.succeed({ _tag: "answered", value: "upload-1" }),
  };
  return { hq, asked };
};

/** A design whose box `d_box` takes pictures; what is written and put in is kept. */
const fakeDesigns = (box: "there" | "gone" = "there") => {
  const written = new Map<string, Uint8Array>();
  const placed: Array<{ readonly element: string; readonly file: string }> = [];
  return {
    written,
    placed,
    designs: {
      madeTarget: () => Effect.succeed({ kind: "box" as const }),
      assetBytes: () => Effect.succeed({ bytes: PICTURE, mimeType: "image/png" }),
      putMade: (_path: string, name: string, bytes: Uint8Array) =>
        Effect.sync(() => {
          const file = `${name}.webp`;
          if (!written.has(file)) written.set(file, bytes);
          return file;
        }),
      placeMade: (input: { readonly element: string; readonly file: string }) =>
        Effect.sync(() => {
          if (box === "gone") return "gone" as const;
          placed.push({ element: input.element, file: input.file });
          return "placed" as const;
        }),
    },
  };
};

const PRESS = {
  path: DESIGN,
  screen: "home.html",
  element: "d_box",
  kind: "picture",
  act: "new",
  model: "quill-3",
  words: "A fern on a sunlit windowsill",
  ratio: "5:6",
} as const;
const ANA = { id: "user-ana", name: "Ana" };

const delivery = (made: Partial<MadeDelivery> = {}): MadeDelivery => ({
  delivery: MAKE_ID,
  id: MAKE_ID,
  state: "made",
  kind: "picture",
  design: DESIGN,
  file: "assets/a-fern-on-a-sunlit-windowsill-00000000",
  place: JSON.stringify({ screen: "home.html", element: "d_box", by: ANA }),
  ...made,
});

const setUp = (hq: ReturnType<typeof fakeHq>, designs: ReturnType<typeof fakeDesigns>) =>
  makeDesignMakes({
    hq: hq.hq,
    designs: designs.designs,
    mate: Effect.succeed({ name: "Juno" }),
    newId: Effect.succeed("00000000-0000-4000-8000-000000000000"),
  });

/** What the design's list says now, as a canvas reads it. */
const listNow = (makes: Effect.Effect.Success<ReturnType<typeof setUp>>) =>
  makes.making(DESIGN, null).pipe(
    Stream.take(1),
    Stream.runCollect,
    Effect.map((all) => all[0]!),
  );

// witness: apps/server/src/zerops/design/designMakes.ts | askedBy: asker?.id ?? null, → askedBy: null,
it.effect(
  "DG-MADE-ASKER: A person's press asks HQ with that person as who asked, so their own key pays only for their own presses; breaks: a colleague's press on a Mate spends its owner's own key",
  () =>
    Effect.gen(function* () {
      const hq = fakeHq({});
      const makes = yield* setUp(hq, fakeDesigns());
      yield* makes.make(PRESS, ANA);
      assert.strictEqual(hq.asked[0]?.askedBy, "user-ana");
    }),
);

// witness: apps/server/src/zerops/design/designMakes.ts | if (got._tag === "silent") return false; → if (got._tag === "silent") return true;
it.effect(
  "DG-MADE-SILENT: A made delivery whose file HQ does not hand over now is left unacknowledged and its box stays being made, so HQ tells it again; breaks: a made picture is acknowledged as taken and lost for good",
  () =>
    Effect.gen(function* () {
      const designs = fakeDesigns();
      const makes = yield* setUp(fakeHq({ fileAnswer: "silent" }), designs);
      yield* makes.make(PRESS, ANA);
      const taken = yield* makes.delivered(delivery());
      assert.isFalse(taken);
      assert.strictEqual(designs.written.size, 0);
      assert.deepStrictEqual(
        (yield* listNow(makes)).map((one: DesignMaking) => one.id),
        [MAKE_ID],
      );
    }),
);

// witness: apps/server/src/zerops/design/designMakes.ts | if (Option.isSome(claimed)) return true; → if (Option.isSome(claimed)) {}
it.effect(
  "DG-MADE-CLAIMED: A made picture whose asker has the design open is put in its box by their canvas alone, the Mate putting in nothing, so their undo takes it out; breaks: the picture is put in twice, once by the canvas and once by the Mate",
  () =>
    Effect.gen(function* () {
      const designs = fakeDesigns();
      const makes = yield* setUp(fakeHq({}), designs);
      yield* makes.make(PRESS, ANA);
      // Ana's canvas has the design open.
      const open = yield* makes
        .making(DESIGN, "user-ana")
        .pipe(Stream.runDrain, Effect.forkChild({ startImmediately: true }));
      const taken = yield* makes
        .delivered(delivery())
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* makes.placed(DESIGN, MAKE_ID);
      assert.isTrue(yield* Fiber.join(taken));
      assert.deepStrictEqual(designs.placed, []);
      assert.strictEqual(designs.written.size, 1);
      yield* Fiber.interrupt(open);
    }),
);

// witness: apps/server/src/zerops/design/designMakes.ts | export const PLACE_WAIT = "20 seconds"; → export const PLACE_WAIT = "30 seconds";
it.effect(
  "DG-MADE-UNCLAIMED: A made picture the asker's open canvas does not put in within its wait is put in its box by the Mate; breaks: a canvas that went to sleep leaves the picture out of its box for good",
  () =>
    Effect.gen(function* () {
      const designs = fakeDesigns();
      const makes = yield* setUp(fakeHq({}), designs);
      yield* makes.make(PRESS, ANA);
      const open = yield* makes
        .making(DESIGN, "user-ana")
        .pipe(Stream.runDrain, Effect.forkChild({ startImmediately: true }));
      const taken = yield* makes
        .delivered(delivery())
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("21 seconds");
      yield* Effect.yieldNow;
      assert.deepStrictEqual(designs.placed, [
        { element: "d_box", file: "assets/a-fern-on-a-sunlit-windowsill-00000000.webp" },
      ]);
      yield* Fiber.interrupt(open);
      yield* Fiber.interrupt(taken);
    }),
);

// witness: apps/server/src/zerops/design/designMakes.ts | for (const one of listed.value) { → for (const one of listed.value.slice(1)) {
it.effect(
  "DG-MADE-RESTART: After a restart the Mate shows what HQ still makes for its designs, and the delivery that comes then puts the picture in the box HQ handed back; breaks: a picture asked before a restart is lost or put in no box",
  () =>
    Effect.gen(function* () {
      const designs = fakeDesigns();
      const makes = yield* setUp(
        fakeHq({
          listed: [
            {
              id: MAKE_ID,
              kind: "picture",
              act: "new",
              state: "making",
              design: DESIGN,
              file: "assets/a-fern-on-a-sunlit-windowsill-00000000",
              place: JSON.stringify({ screen: "home.html", element: "d_box", by: ANA }),
              price: 0.04,
              askedAt: "2026-12-30T18:00:00Z",
            },
          ],
        }),
        designs,
      );
      assert.isTrue(yield* makes.restore);
      const before = yield* listNow(makes);
      assert.deepStrictEqual(
        before.map((one: DesignMaking) => [one.id, one.element, one.by.kind]),
        [[MAKE_ID, "d_box", "person"]],
      );
      assert.isTrue(yield* makes.delivered(delivery()));
      assert.deepStrictEqual(
        designs.placed.map((one) => one.element),
        ["d_box"],
      );
      assert.deepStrictEqual(yield* listNow(makes), []);
    }),
);

// witness: apps/server/src/zerops/design/designMakes.ts | const words = madeRefusalWords({ reason: made.why ?? "" }, made.kind); → const words = "";
it.effect(
  "DG-MADE-FAILED: A failed make stands on its box with HQ's reason in words until somebody reads it, and the box takes nothing; breaks: a failure leaves the box looking as if nothing was ever asked",
  () =>
    Effect.gen(function* () {
      const designs = fakeDesigns();
      const makes = yield* setUp(fakeHq({}), designs);
      yield* makes.make(PRESS, ANA);
      assert.isTrue(yield* makes.delivered(delivery({ state: "failed", why: "provider-failed" })));
      const [failed] = yield* listNow(makes);
      assert.strictEqual(
        failed?.failed,
        "The provider could not make the picture. Nothing was charged.",
      );
      assert.deepStrictEqual(designs.placed, []);
      yield* makes.read(DESIGN, MAKE_ID);
      assert.deepStrictEqual(yield* listNow(makes), []);
    }),
);

// witness: apps/server/src/zerops/design/designMakes.ts | yield* setEntry(made.id, null); → yield* Effect.void;
it.effect(
  "DG-MADE-GONE: A made picture whose box was deleted meanwhile stays in the design's assets and leaves the list, its delivery taken; breaks: a deleted box keeps a spinner forever and the delivery is told again for a week",
  () =>
    Effect.gen(function* () {
      const designs = fakeDesigns("gone");
      const makes = yield* setUp(fakeHq({}), designs);
      yield* makes.make(PRESS, ANA);
      assert.isTrue(yield* makes.delivered(delivery()));
      assert.strictEqual(designs.written.size, 1);
      assert.deepStrictEqual(yield* listNow(makes), []);
    }),
);
