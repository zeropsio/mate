// @effect-diagnostics nodeBuiltinImport:off - a kept picture is a plain file under the Mate's directory.
/**
 * The pictures Mates' messages carry (`zeropsio/mate-hq:spec/mate-link.md`, _Mate messages_,
 * Pictures). An ask's end or follow-up to another Mate uploads each kept picture (`shot-N`) its
 * words show, `POST {hqOrigin}/api/mate/messages/pictures`, and names it in its frame. A message
 * that comes with pictures has each read, `GET {hqOrigin}/api/mate/messages/pictures/:id`, and kept
 * in the asset store before it is taken, as HQ lets go of them once it hears `message-taken`; one
 * read again after a restart is the same picture. Its agent is given them as a person's attached
 * pictures reach a run. Either way it waits {@link PICTURES_WAIT} altogether: a picture not done by
 * then, refused or unreadable stays its caption.
 *
 * @module zerops/work/carriedPictures
 */
import * as NodeFSP from "node:fs/promises";

import {
  type ChatImageAttachment,
  type ConversationId,
  isProviderSendTurnSupportedImageMimeType,
  type MateMessage,
  type MateMessageFrom,
  type MateMessagePicture,
  type NotePicture,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  ThreadId,
} from "@t3tools/contracts";
import { KEPT_PICTURE_ID } from "@t3tools/shared/filePreview";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { contentAssetsAt } from "../../assets/ContentAssets.ts";
import * as ServerConfig from "../../config.ts";
import type { MessagePictures } from "../../engine/ports.ts";
import { keptPictureFile } from "../zcpPictures.ts";
import { requestWithMateKey, ZeropsMateKey } from "../ZeropsMateKey.ts";
import { MATE_MESSAGES_OWNER } from "./WorkOwner.ts";

/** How long a message's pictures may hold its words back, all of them together. */
export const PICTURES_WAIT = Duration.seconds(10);

/** The most pictures one message carries, as HQ gives them. */
const CARRIED_MAX = 8;

/** The most bytes of one picture HQ takes. */
const UPLOAD_MAX_BYTES = 20 * 1024 * 1024;

/** A picture words show, `![what](target)`, its target in angle brackets or plain, with a title or none. */
export const SHOWN_PICTURE =
  /!\[([^\]]*)\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/gu;

/** A shown picture's target as HQ names it: without its angle brackets. */
export const shownTarget = (written: string): string =>
  written.trim().replace(/^<|>$/gu, "").trim();

/**
 * The kept pictures (`shot-N`) an ask's end or follow-up carries to `asker`: each its words show,
 * once, in their order, at most {@link CARRIED_MAX}. None to a connected assistant's ask, which
 * has no Mate at the other end to read them.
 */
const carriedPictures = (words: string, asker: MateMessageFrom | null): ReadonlyArray<string> => {
  if (asker === null) return [];
  const targets = new Set<string>();
  for (const [, , written] of words.matchAll(SHOWN_PICTURE)) {
    const target = shownTarget(written!);
    if (KEPT_PICTURE_ID.test(target) && targets.size < CARRIED_MAX) targets.add(target);
  }
  return [...targets];
};

const EXTENSIONS: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** A picture that does not travel, whatever stopped it: its words keep its caption. */
const CAPTION = "caption" as const;

/** A claim the conversation refused: none of the pictures is given. */
const REFUSED = "refused" as const;

const decodeUploaded = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }));

/** Reading and sending the pictures of messages, through the Mate door. */
export const makeCarriedPictures = Effect.gen(function* () {
  const { cwd, stateDir, zerops } = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const http = yield* HttpClient.HttpClient;
  const store = contentAssetsAt(stateDir);

  /** One picture of `message` read from HQ and kept here; none when it could not be. */
  const keepOne = (messageId: string, picture: MateMessagePicture, origin: string) =>
    Effect.gen(function* () {
      const { response } = yield* requestWithMateKey(mateKey, (key) =>
        http.execute(
          HttpClientRequest.get(
            `${origin}/api/mate/messages/pictures/${encodeURIComponent(picture.id)}`,
          ).pipe(
            HttpClientRequest.setHeaders({ authorization: `Project ${key}`, accept: "image/*" }),
          ),
        ),
      );
      if (response?.status !== 200) return CAPTION;
      const mimeType = (response.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
      if (!isProviderSendTurnSupportedImageMimeType(mimeType)) return CAPTION;
      // One past what a turn takes is never read whole.
      if (Number(response.headers["content-length"] ?? 0) > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES)
        return CAPTION;
      const bytes = new Uint8Array(yield* response.arrayBuffer);
      if (bytes.byteLength === 0 || bytes.byteLength > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES)
        return CAPTION;
      // The same bytes under the same message and id are one occurrence: read twice, kept once.
      const kept = yield* Effect.promise(() =>
        store.ingestBytes(bytes, {
          threadId: ThreadId.make(MATE_MESSAGES_OWNER),
          ownerId: messageId,
          name: `${picture.id}.${EXTENSIONS[mimeType] ?? "png"}`,
          mimeType,
          provenance: "capture",
        }),
      );
      const original = kept.original;
      if (original.status !== "ready" || original.width === undefined) return CAPTION;
      if (original.height === undefined) return CAPTION;
      return {
        target: picture.target,
        asset: `mate-asset:${kept.id}`,
        width: original.width,
        height: original.height,
      } satisfies NotePicture;
    }).pipe(Effect.match({ onFailure: () => CAPTION, onSuccess: (read) => read }));

  /** The pictures a message came with, kept here, in its order; those not kept stay captions. */
  const keep = (message: MateMessage): Effect.Effect<ReadonlyArray<NotePicture>> => {
    const named = "pictures" in message ? (message.pictures ?? []).slice(0, CARRIED_MAX) : [];
    if (named.length === 0 || zerops === undefined) return Effect.succeed([]);
    return Effect.forEach(
      named,
      (picture) =>
        keepOne(message.id, picture, zerops.hqOrigin).pipe(
          Effect.timeoutOrElse({ duration: PICTURES_WAIT, orElse: () => Effect.succeed(CAPTION) }),
        ),
      { concurrency: "unbounded" },
    ).pipe(Effect.map((kept) => kept.filter((each) => each !== CAPTION)));
  };

  /** One kept picture uploaded to HQ; none when it could not be. */
  const sendOne = (target: string, origin: string) =>
    Effect.gen(function* () {
      const file = keptPictureFile(cwd, target);
      if (file === null) return CAPTION;
      const bytes = yield* Effect.tryPromise(() => NodeFSP.readFile(file));
      if (bytes.byteLength === 0 || bytes.byteLength > UPLOAD_MAX_BYTES) return CAPTION;
      const { response } = yield* requestWithMateKey(mateKey, (key) =>
        http.execute(
          HttpClientRequest.post(`${origin}/api/mate/messages/pictures`, {
            headers: { authorization: `Project ${key}`, accept: "application/json" },
          }).pipe(HttpClientRequest.bodyUint8Array(new Uint8Array(bytes), "image/png")),
        ),
      );
      if (response?.status !== 200) return CAPTION;
      const uploaded = decodeUploaded(yield* response.json);
      return uploaded._tag === "Some"
        ? ({ target, id: uploaded.value.id } satisfies MateMessagePicture)
        : CAPTION;
    }).pipe(Effect.match({ onFailure: () => CAPTION, onSuccess: (read) => read }));

  /** The pictures an end's or follow-up's `words` carry to `asker`, uploaded; the rest stay captions. */
  const carry = (
    words: string,
    asker: MateMessageFrom | null,
  ): Effect.Effect<ReadonlyArray<MateMessagePicture>> => {
    const targets = carriedPictures(words, asker);
    if (targets.length === 0 || zerops === undefined) return Effect.succeed([]);
    return Effect.forEach(
      targets,
      (target) =>
        sendOne(target, zerops.hqOrigin).pipe(
          Effect.timeoutOrElse({ duration: PICTURES_WAIT, orElse: () => Effect.succeed(CAPTION) }),
        ),
      { concurrency: "unbounded" },
    ).pipe(Effect.map((sent) => sent.filter((each) => each !== CAPTION)));
  };

  return { keep, carry };
});

/** What a message's agent is given of its kept pictures: the attachments, and the targets they stand for. */
export interface AttachedPictures {
  readonly attachments: ReadonlyArray<ChatImageAttachment>;
  /** The target each attachment stands for, in their order: picture n is the n-th. */
  readonly attached: ReadonlyArray<string>;
}

const NONE: AttachedPictures = { attachments: [], attached: [] };

/**
 * A message's kept pictures claimed for `conversation` as a person's attached pictures are; one
 * that can no longer be read is left out, and a refused claim gives none: they stay captions.
 */
export const attachKept = (
  /** The Mate's state directory, where its asset store is. */
  stateDir: string,
  conversation: ConversationId,
  kept: ReadonlyArray<NotePicture>,
  claim: MessagePictures["Service"]["claim"],
): Effect.Effect<AttachedPictures> =>
  Effect.gen(function* () {
    if (kept.length === 0) return NONE;
    const store = contentAssetsAt(stateDir);
    const read = yield* Effect.forEach(kept, (picture) =>
      Effect.tryPromise(async () => {
        const id = /^mate-asset:(.+)$/u.exec(picture.asset ?? "")?.[1];
        if (id === undefined) return CAPTION;
        const original = (await store.occurrence(id)).original;
        if (original.status !== "ready") return CAPTION;
        const bytes = await NodeFSP.readFile((await store.object(original.digest)).path);
        return { target: picture.target, mimeType: original.mimeType, bytes };
      }).pipe(Effect.match({ onFailure: () => CAPTION, onSuccess: (read) => read })),
    );
    const given = read.filter((each) => each !== CAPTION);
    if (given.length === 0) return NONE;
    const claimed = yield* claim(
      conversation,
      given.map(({ mimeType, bytes }, index) => ({
        type: "image",
        name: `picture-${String(index + 1)}.${EXTENSIONS[mimeType] ?? "png"}`,
        mimeType,
        sizeBytes: bytes.byteLength,
        dataUrl: `data:${mimeType};base64,${bytes.toString("base64")}`,
      })),
    ).pipe(Effect.match({ onFailure: () => REFUSED, onSuccess: (claimed) => claimed }));
    // Every picture is claimed, or none is.
    return claimed === REFUSED
      ? NONE
      : {
          attachments: claimed.filter((each): each is ChatImageAttachment => each.type === "image"),
          attached: given.map(({ target }) => target),
        };
  });
