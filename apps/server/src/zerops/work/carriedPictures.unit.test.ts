// @effect-diagnostics nodeBuiltinImport:off - the Mate's directory is a temporary folder.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import type { MateMessage } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../../config.ts";
import { snapshotOnlyReader, ZeropsMateKey } from "../ZeropsMateKey.ts";
import { makeCarriedPictures } from "./carriedPictures.ts";

/** A picture of one pixel, as zcp keeps one. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const BEE = { projectId: "p-b", projectName: "Notes", mateName: "Bee" };
const SHOWN = "10000000-0000-4000-8000-00000000000a";

const answer = {
  id: "m-2",
  chainId: "m-1",
  kind: "answer",
  hop: 1,
  inReplyTo: "m-1",
  from: BEE,
  words: "Done: ![Home after](shot-3) and ![Cart](shot-4).",
  pictures: [
    { target: "shot-3", id: SHOWN },
    { target: "shot-4", id: "10000000-0000-4000-8000-00000000000b" },
  ],
  sentAt: "2026-12-29T09:00:00.000Z",
} satisfies MateMessage;

/** Pictures read and sent through `answer`, in a Mate whose directory is a fresh folder. */
const carriedThrough = (
  answer: (request: HttpClientRequest.HttpClientRequest) => Effect.Effect<Response>,
) => {
  const cwd = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "carried-pictures-"));
  return {
    cwd,
    carried: makeCarriedPictures.pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.map(answer(request), (response) => HttpClientResponse.fromWeb(request, response)),
        ),
      ),
      Effect.provideService(ZeropsMateKey, snapshotOnlyReader("key")),
      Effect.provideService(ServerConfig.ServerConfig, {
        cwd,
        stateDir: NodePath.join(cwd, "state"),
        zerops: { hqOrigin: "https://hq.test" },
      } as never),
    ),
  };
};

const png = () =>
  Effect.succeed(new Response(PIXEL, { status: 200, headers: { "content-type": "image/png" } }));

// witness: apps/server/src/zerops/work/carriedPictures.ts | export const PICTURES_WAIT = Duration.seconds(10); → export const PICTURES_WAIT = Duration.seconds(60);
it.effect(
  "WM-PICTURESWAIT: A message's pictures hold it back 10 seconds at most altogether: those HQ does not hand over by then stay captions; breaks: a picture HQ never sends holds the message, and its answer reaches no agent",
  () =>
    Effect.gen(function* () {
      const { carried } = carriedThrough(() => Effect.never);
      const fiber = yield* Effect.forkChild((yield* carried).keep(answer));
      yield* TestClock.adjust("10 seconds");
      yield* Effect.yieldNow;
      const kept = fiber.pollUnsafe();
      expect(kept?._tag === "Success" ? kept.value : "still waiting").toEqual([]);
    }),
);

// witness: apps/server/src/zerops/work/carriedPictures.ts |           ownerId: messageId, →           ownerId: crypto.randomUUID(),
it.effect(
  "WM-PICTURESONCE: A message read again after a restart keeps each of its pictures once: the same bytes under the same message are the same kept picture; breaks: every restart before message-taken keeps another copy, and the chat draws one the store no longer holds",
  () =>
    Effect.gen(function* () {
      const { carried } = carriedThrough(png);
      const pictures = yield* carried;
      const first = yield* pictures.keep(answer);
      const again = yield* pictures.keep(answer);
      expect([first.length, again.map(({ asset }) => asset)]).toEqual([
        2,
        first.map(({ asset }) => asset),
      ]);
    }),
);

// witness: apps/server/src/zerops/work/carriedPictures.ts |   if (asker === null) return []; →   if (asker === undefined) return [];
it.effect(
  "WM-PICTURESASSISTANT: An ask's end carries the kept pictures its words show up to the Mate that asked, and none to a connected assistant, which has no Mate at the other end; breaks: an assistant's answer uploads pictures nobody reads",
  () =>
    Effect.gen(function* () {
      const uploads: Array<string> = [];
      const { carried, cwd } = carriedThrough((request) =>
        Effect.sync(() => {
          uploads.push(request.url);
          return Response.json({ id: SHOWN });
        }),
      );
      const pictures = NodePath.join(cwd, ".zcp", "state", "pictures");
      NodeFS.mkdirSync(pictures, { recursive: true });
      NodeFS.writeFileSync(NodePath.join(pictures, "shot-3.png"), PIXEL);
      const words = "Done: ![Home after](shot-3), see https://example.com.";
      const pictured = yield* carried;
      expect([
        yield* pictured.carry(words, null),
        uploads.length,
        yield* pictured.carry(words, BEE),
        uploads,
      ]).toEqual([
        [],
        0,
        [{ target: "shot-3", id: SHOWN }],
        ["https://hq.test/api/mate/messages/pictures"],
      ]);
    }),
);
