// @effect-diagnostics nodeBuiltinImport:off - the Mate's directory is a temporary folder.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import { ConversationId, type MateMessage, ThreadId } from "@t3tools/contracts";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";

import { contentAssetsAt } from "../../assets/ContentAssets.ts";
import * as ServerConfig from "../../config.ts";
import { snapshotOnlyReader, ZeropsMateKey } from "../ZeropsMateKey.ts";
import { MessagePictures, PicturesRefused } from "../../engine/ports.ts";
import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import { resolveImageAsset } from "../../assets/ImageAsset.ts";
import * as ProjectFaviconResolver from "../../project/ProjectFaviconResolver.ts";
import * as T3ProjectFileLoader from "../../project/T3ProjectFileLoader.ts";
import * as WorkspacePaths from "../../workspace/WorkspacePaths.ts";
import {
  claimMessageAttachments,
  releaseClaimedAttachments,
} from "../../orchestration/Normalizer.ts";
import {
  forgetKept,
  handOverKept,
  letGoOf,
  makeCarriedPictures,
  type ShownPicture,
  travelOf,
} from "./carriedPictures.ts";
import { MATE_MESSAGES_OWNER } from "./WorkOwner.ts";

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

// witness: apps/server/src/zerops/work/carriedPictures.ts |   return picture.zcps ? "as-is" : "re-encoded"; →   return "as-is";
it("WM-PICTURESTRAVEL: An answer's picture goes up only where its note kept it: to a Mate zcp's own picture as zcp wrote it and any other (a provider's saved tool result, a project file, an SVG) as the store's re-encoded copy, to a connected assistant each as a copy made for an app; a film, a file it may not read, a target past 300 characters or a copy past what a turn takes stays its caption; breaks: a project file's bytes after its picture's end reach another Mate, or a picture the words show never travels", () => {
  const kept = { width: 1440, height: 2400 };
  const picture = (target: string, more: Partial<ShownPicture> = {}): ShownPicture => ({
    target,
    kept,
    zcps: false,
    bytes: null,
    ...more,
  });
  const toolResult =
    "/home/zerops/.claude/projects/-var-www/5f1c2e0a-7b7d-4c43-9f0e-2a1b3c4d5e6f/tool-results/mcp-zerops-blob-1798552214467-8n2vah.png";
  const rows: ReadonlyArray<readonly [string, typeof BEE | null, ShownPicture]> = [
    ["zcp's shot", BEE, picture("shot-3", { zcps: true })],
    ["a provider's saved tool result", BEE, picture(toolResult)],
    ["a project file", BEE, picture("public/plant.png")],
    ["a file outside what the answer may read", BEE, picture("/etc/plant.png", { kept: null })],
    ["a film", BEE, picture("demo.mp4", { kept: null })],
    ["an SVG", BEE, picture("assets/leaf.svg")],
    [
      "past what a turn takes once re-encoded",
      BEE,
      picture("public/huge.png", { bytes: 11 * 1024 * 1024 }),
    ],
    ["a target past 300 characters", BEE, picture(`/home/zerops/${"x".repeat(300)}.png`)],
    ["zcp's shot, to a connected assistant", null, picture("shot-3", { zcps: true })],
    ["a project file, to a connected assistant", null, picture("public/plant.png")],
    ["one the note did not keep, to a connected assistant", null, picture("x.png", { kept: null })],
  ];
  expect(rows.map(([what, asker, shown]) => [what, travelOf(asker, shown)])).toEqual([
    ["zcp's shot", "as-is"],
    ["a provider's saved tool result", "re-encoded"],
    ["a project file", "re-encoded"],
    ["a file outside what the answer may read", "caption"],
    ["a film", "caption"],
    ["an SVG", "re-encoded"],
    ["past what a turn takes once re-encoded", "caption"],
    ["a target past 300 characters", "caption"],
    ["zcp's shot, to a connected assistant", "for-app"],
    ["a project file, to a connected assistant", "for-app"],
    ["one the note did not keep, to a connected assistant", "caption"],
  ]);
});

// witness: apps/server/src/zerops/work/carriedPictures.ts |         how === "as-is" →         how !== "caption"
it.effect(
  "WM-PICTURESCOPY: The picture of an answer's file goes up as the store's re-encoded copy, without what its file holds after the picture's end, while zcp's own picture goes byte for byte; to a connected assistant both go as JPEGs made here; breaks: a file with data hidden after its picture hands it to another Mate or to an app outside it",
  () =>
    Effect.gen(function* () {
      const sent: Array<Uint8Array> = [];
      const { carried, cwd } = carriedThrough((request) =>
        Effect.sync(() => {
          if (request.body._tag === "Uint8Array") sent.push(request.body.body);
          return Response.json({ id: SHOWN });
        }),
      );
      const pictures = NodePath.join(cwd, ".zcp", "state", "pictures");
      NodeFS.mkdirSync(pictures, { recursive: true });
      NodeFS.writeFileSync(NodePath.join(pictures, "shot-3.png"), PIXEL);
      const hidden = Buffer.from("secret after the picture");
      const store = contentAssetsAt(NodePath.join(cwd, "state"));
      const keptAs = async (target: string, bytes: Uint8Array) => {
        const kept = await store.ingestBytes(bytes, {
          threadId: ThreadId.make("chat-1"),
          ownerId: "answer",
          name: NodePath.basename(target),
          provenance: "capture",
        });
        return { target, asset: `mate-asset:${kept.id}`, width: 1, height: 1 };
      };
      const shown = [
        yield* Effect.promise(() => keptAs("shot-3", PIXEL)),
        yield* Effect.promise(() => keptAs("public/my plant.png", Buffer.concat([PIXEL, hidden]))),
      ];
      const words = "Now: ![Home](shot-3) and ![Plant](<public/my plant.png> 'The plant').";
      const { carry } = yield* carried;
      const carriedUp = yield* carry(words, shown, BEE);
      const asSent = sent.splice(0).map((bytes) => Buffer.from(bytes));
      const toApp = yield* carry(words, shown, null);
      const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8;
      expect([
        carriedUp.length,
        asSent.some((bytes) => bytes.equals(PIXEL)),
        asSent.some((bytes) => bytes.includes(hidden)),
        toApp.map(({ target }) => target),
        sent.map((bytes) => isJpeg(bytes) && !Buffer.from(bytes).includes(hidden)),
      ]).toEqual([2, true, false, ["shot-3", "public/my plant.png"], [true, true]]);
    }),
);

/** A Mate's store and attachments in a fresh folder, and V1's claim of a message's pictures there. */
const handOverIn = () => {
  const stateDir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "handed-pictures-"));
  const config = {
    cwd: stateDir,
    stateDir,
    attachmentsDir: NodePath.join(stateDir, "attachments"),
  } as never;
  const files = <A, E>(
    effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | ServerConfig.ServerConfig>,
  ) =>
    effect.pipe(
      Effect.provideService(ServerConfig.ServerConfig, config),
      Effect.provide(NodeServices.layer),
    );
  const claim: MessagePictures["Service"]["claim"] = (conversation, attachments) =>
    files(claimMessageAttachments(conversation, attachments)).pipe(
      Effect.mapError((error) => new PicturesRefused({ message: error.message })),
    );
  const release: MessagePictures["Service"]["release"] = (claimed) =>
    files(releaseClaimedAttachments(claimed)).pipe(Effect.orDie);
  /** What a conversation's request for `asset` is answered, by the access decision the web asks. */
  const opens = (conversation: string, asset: string | undefined) =>
    resolveImageAsset({
      resource: {
        _tag: "workspace-file",
        threadId: ThreadId.make(conversation),
        path: asset ?? "",
      },
      imageMode: "reference",
    }).pipe(
      Effect.match({
        onFailure: (error) => ("code" in error ? error.code : "refused"),
        onSuccess: () => "opened",
      }),
      Effect.scoped,
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(
            AssetSigningKey,
            AssetSigningKey.of({ get: Effect.succeed(new Uint8Array(32)) }),
          ),
          ProjectFaviconResolver.layer.pipe(Layer.provide(T3ProjectFileLoader.layer)),
        ).pipe(
          Layer.provideMerge(WorkspacePaths.layer),
          Layer.provideMerge(Layer.succeed(ServerConfig.ServerConfig, config)),
          Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
        ),
      ),
    );
  /** A picture that came with message `m-2`, kept under the messages' own owner. */
  const kept = Effect.promise(async () => {
    const occurrence = await contentAssetsAt(stateDir).ingestBytes(PIXEL, {
      threadId: ThreadId.make(MATE_MESSAGES_OWNER),
      ownerId: "m-2",
      name: `${SHOWN}.png`,
      mimeType: "image/png",
      provenance: "capture",
    });
    return { target: "shot-3", asset: `mate-asset:${occurrence.id}`, width: 1, height: 1 };
  });
  return { stateDir, claim, release, opens, kept };
};

// witness: apps/server/src/zerops/work/carriedPictures.ts |         return own === undefined ? [] : [{ ...picture, asset: `mate-asset:${own.id}` }]; →         return [picture];
it.effect(
  "WM-PICTURESOWN: A picture that came with a message is its conversation's own once the message is sent there: that conversation opens it, another does not, and the send told again after a restart is the same picture; breaks: the reader's row says the picture could not load while its agent sees it",
  () =>
    Effect.gen(function* () {
      const { stateDir, claim, opens, kept } = handOverIn();
      const picture = yield* kept;
      const send = (sendId: string) =>
        handOverKept(stateDir, ConversationId.make("chat-a"), sendId, [picture], claim);
      const first = yield* send("mate-message:m-2");
      const again = yield* send("mate-message:m-2");
      const asset = first.pictures[0]?.asset;
      expect([
        yield* opens("chat-a", asset),
        yield* opens("chat-b", asset),
        again.pictures[0]?.asset === asset,
      ]).toEqual(["opened", "object-missing", true]);
    }),
);

// witness: apps/server/src/zerops/work/carriedPictures.ts |           handed.attachments.flatMap(({ asset }) => (asset === undefined ? [] : [asset.id])), →           [],
it.effect(
  "WM-PICTURESLETGO: A send that was not taken leaves its conversation no picture of the message, and the message's own copy goes once it ended; breaks: pictures no item names stay openable for ever",
  () =>
    Effect.gen(function* () {
      const { stateDir, claim, release, opens, kept } = handOverIn();
      const picture = yield* kept;
      const handed = yield* handOverKept(
        stateDir,
        ConversationId.make("chat-a"),
        "mate-message:m-2",
        [picture],
        claim,
      );
      yield* letGoOf(stateDir, handed, release);
      yield* forgetKept(stateDir, [picture]);
      expect([
        yield* opens("chat-a", handed.pictures[0]?.asset),
        yield* opens(MATE_MESSAGES_OWNER, picture.asset),
      ]).toEqual(["object-missing", "object-missing"]);
    }),
);
