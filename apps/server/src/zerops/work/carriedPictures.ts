// @effect-diagnostics nodeBuiltinImport:off - a kept picture is a plain file under the Mate's directory.
/**
 * The pictures Mates' messages carry (`zeropsio/mate-hq:spec/mate-link.md`, _Mate messages_,
 * Pictures). An ask's end or follow-up uploads each picture its words show that its
 * note kept (`travelOf`), `POST {hqOrigin}/api/mate/messages/pictures`, and names it in its frame by
 * the target its words show it by: a picture zcp keeps as zcp wrote it, any other only as the asset
 * store's lossless copy at its own size, never a file's own bytes. To a connected assistant each
 * goes as a small JPEG, which any app reads (`zeropsio/mate-hq:spec/assistants.md`). A message
 * that comes with pictures has each read, `GET {hqOrigin}/api/mate/messages/pictures/:id`, and kept
 * in the asset store before it is taken, as HQ lets go of them once it hears `message-taken`; one
 * read again after a restart is the same picture. Its agent is given them as a person's attached
 * pictures reach a run. Either way it waits {@link PICTURES_WAIT} altogether: a picture not done by
 * then, refused or unreadable stays its caption.
 *
 * @module zerops/work/carriedPictures
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import {
  type ChatImageAttachment,
  type ConversationId,
  type ImageOccurrence,
  isProviderSendTurnSupportedImageMimeType,
  type MateMessage,
  type MateMessageFrom,
  type MateMessagePicture,
  type NotePicture,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  ThreadId,
} from "@t3tools/contracts";
import { pictureNameOf } from "@t3tools/client-runtime/markdown-images";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { contentAssetsAt } from "../../assets/ContentAssets.ts";
import * as ServerConfig from "../../config.ts";
import type { MessagePictures } from "../../engine/ports.ts";
import { keptPicturesFolder } from "../zcpPictures.ts";
import { requestWithMateKey, ZeropsMateKey } from "../ZeropsMateKey.ts";
import { MATE_MESSAGES_OWNER } from "./WorkOwner.ts";

/** How long a message's pictures may hold its words back, all of them together. */
export const PICTURES_WAIT = Duration.seconds(10);

/** The most pictures one message carries, as HQ gives them. */
const CARRIED_MAX = 8;

/** The most pixels of a picture an app outside Mate is sent: taller than wide, so a long page stays legible. */
const APP_SIZE = { width: 1600, height: 3200 };

/** The most characters of a picture's target HQ takes. */
const TARGET_MAX = 300;

/** A picture words show, `![what](target)`, its target in angle brackets or plain, with a title or none. */
export const SHOWN_PICTURE =
  /!\[([^\]]*)\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/gu;

/** A shown picture's target as HQ names it: without its angle brackets. */
export const shownTarget = (written: string): string =>
  written.trim().replace(/^<|>$/gu, "").trim();

/** How a picture an end's or a follow-up's words show goes up, if at all. */
export type Travel =
  /** Its kept bytes as they are: zcp's picture, which zcp wrote. */
  | "as-is"
  /** The asset store's lossless copy at its own size, never the file's own bytes. */
  | "re-encoded"
  /** A JPEG within {@link APP_SIZE}, made from that copy: what an app outside Mate takes. */
  | "for-app"
  /** Not at all: its words keep its caption. */
  | "caption";

/** What is known of one picture the words show, as {@link travelOf} decides on it. */
export interface ShownPicture {
  /** As the words show it, without its angle brackets. */
  readonly target: string;
  /** What the note kept of it; none where its answer could not keep it (a film, or outside what it may read). */
  readonly kept: { readonly width: number; readonly height: number } | null;
  /** Whether its kept bytes are a picture of zcp's, as zcp's folder holds it. */
  readonly zcps: boolean;
  /** The bytes of the copy that would go, once made; none before. */
  readonly bytes: number | null;
}

/**
 * How a picture an ask's end or follow-up shows goes up to `asker`, none for a connected assistant.
 * Only one its note kept goes. To a Mate zcp's picture goes as zcp wrote it and any other only as
 * the store's re-encoded copy, so no byte the agent's tools wrote after a picture's end leaves the
 * Mate; to an assistant every one goes as a copy made for an app. A target HQ would not take, or a
 * copy no turn takes, stays its caption.
 */
export const travelOf = (asker: MateMessageFrom | null, picture: ShownPicture): Travel => {
  if (picture.kept === null) return "caption";
  if (Array.from(picture.target).length > TARGET_MAX) return "caption";
  if (picture.bytes !== null && picture.bytes > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES)
    return "caption";
  if (asker === null) return "for-app";
  return picture.zcps ? "as-is" : "re-encoded";
};

/**
 * Each picture `words` show, once, in their order, by the target they show it by, with the one
 * its note kept of that name.
 */
const shownWithKept = (
  words: string,
  kept: ReadonlyArray<NotePicture>,
): ReadonlyArray<{ readonly target: string; readonly kept: NotePicture | undefined }> => {
  const shown = new Map<string, NotePicture | undefined>();
  for (const [, , written] of words.matchAll(SHOWN_PICTURE)) {
    const target = shownTarget(written!);
    const name = pictureNameOf(target);
    if (!shown.has(target))
      shown.set(
        target,
        kept.find((one) => one.target === target || one.target === name),
      );
  }
  return [...shown].map(([target, one]) => ({ target, kept: one }));
};

const sha256 = (bytes: Uint8Array) => NodeCrypto.createHash("sha256").update(bytes).digest("hex");

/** A kept picture's stored original, as a copy of it is made. */
interface KeptOriginal {
  readonly digest: string;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
}

/** The stored original of a kept picture, with its size in pixels; none for one not kept whole. */
const keptOriginal = (original: ImageOccurrence["original"]): KeptOriginal | null =>
  original.status === "ready" && original.width !== undefined && original.height !== undefined
    ? {
        digest: original.digest,
        sizeBytes: original.sizeBytes,
        width: original.width,
        height: original.height,
      }
    : null;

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

  /**
   * Whether `original` is a picture zcp keeps now, as zcp wrote it: a file of zcp's folder of its
   * size and bytes, never its name.
   */
  const isZcps = (original: { readonly digest: string; readonly sizeBytes: number }) =>
    Effect.tryPromise(async () => {
      const folder = keptPicturesFolder(cwd);
      for (const name of await NodeFSP.readdir(folder)) {
        const file = NodePath.join(folder, name);
        if (!name.endsWith(".png") || (await NodeFSP.stat(file)).size !== original.sizeBytes)
          continue;
        if (sha256(await NodeFSP.readFile(file)) === original.digest) return true;
      }
      return false;
    }).pipe(Effect.match({ onFailure: () => false, onSuccess: (read) => read }));

  /** The bytes that go of a kept picture, as `how` says, and their type. */
  const copyOf = (how: Exclude<Travel, "caption">, id: string, original: KeptOriginal) =>
    Effect.tryPromise(async () => {
      if (how === "for-app")
        return {
          bytes: await store.jpeg(id, APP_SIZE.width, APP_SIZE.height),
          mimeType: "image/jpeg",
        };
      const copy =
        how === "as-is"
          ? await store.object(original.digest)
          : await store.object(
              (await store.preview(id, original.width, original.height)).digest,
              true,
            );
      return { bytes: await NodeFSP.readFile(copy.path), mimeType: copy.mimeType };
    });

  /** One picture the words show uploaded to HQ, as {@link travelOf} says; none when it could not be. */
  const sendOne = (
    target: string,
    kept: NotePicture | undefined,
    asker: MateMessageFrom | null,
    origin: string,
  ) =>
    Effect.gen(function* () {
      const id = /^mate-asset:(.+)$/u.exec(kept?.asset ?? "")?.[1];
      const found = id === undefined ? null : yield* Effect.tryPromise(() => store.occurrence(id));
      const original = found === null ? null : keptOriginal(found.original);
      const facts: ShownPicture = {
        target,
        kept: original,
        zcps: original !== null && (yield* isZcps(original)),
        bytes: null,
      };
      const how = travelOf(asker, facts);
      if (how === "caption" || id === undefined || original === null) return CAPTION;
      const { bytes, mimeType } = yield* copyOf(how, id, original);
      if (travelOf(asker, { ...facts, bytes: bytes.byteLength }) === "caption") return CAPTION;
      const { response } = yield* requestWithMateKey(mateKey, (key) =>
        http.execute(
          HttpClientRequest.post(`${origin}/api/mate/messages/pictures`, {
            headers: { authorization: `Project ${key}`, accept: "application/json" },
          }).pipe(HttpClientRequest.bodyUint8Array(new Uint8Array(bytes), mimeType)),
        ),
      );
      if (response?.status !== 200) return CAPTION;
      const uploaded = decodeUploaded(yield* response.json);
      return uploaded._tag === "Some"
        ? ({ target, id: uploaded.value.id } satisfies MateMessagePicture)
        : CAPTION;
    }).pipe(Effect.match({ onFailure: () => CAPTION, onSuccess: (read) => read }));

  /**
   * The pictures an end's or follow-up's `words` show that its note kept (`shown`) and carry to
   * `asker`, none for a connected assistant, uploaded, at most {@link CARRIED_MAX}; the rest stay captions.
   */
  const carry = (
    words: string,
    shown: ReadonlyArray<NotePicture>,
    asker: MateMessageFrom | null,
  ): Effect.Effect<ReadonlyArray<MateMessagePicture>> => {
    const candidates = shownWithKept(words, shown)
      .filter(({ kept }) => kept !== undefined)
      .slice(0, CARRIED_MAX);
    if (candidates.length === 0 || zerops === undefined) return Effect.succeed([]);
    return Effect.forEach(
      candidates,
      ({ target, kept }) =>
        sendOne(target, kept, asker, zerops.hqOrigin).pipe(
          Effect.timeoutOrElse({ duration: PICTURES_WAIT, orElse: () => Effect.succeed(CAPTION) }),
        ),
      { concurrency: "unbounded" },
    ).pipe(Effect.map((sent) => sent.filter((each) => each !== CAPTION)));
  };

  return { keep, carry };
});

/**
 * What a message's run is given of the pictures that came with it: the attachments its agent gets,
 * the target each stands for (picture n is the n-th), and the pictures its item names by those
 * targets, each the conversation's own occurrence of the attachment's bytes.
 */
export interface HandedOver {
  readonly attachments: ReadonlyArray<ChatImageAttachment>;
  readonly attached: ReadonlyArray<string>;
  readonly pictures: ReadonlyArray<NotePicture>;
}

const NONE: HandedOver = { attachments: [], attached: [], pictures: [] };

/** The occurrence a kept picture's asset reference names; none for another reference. */
const occurrenceOf = (picture: NotePicture): string | undefined =>
  /^mate-asset:([a-f0-9-]{36})$/u.exec(picture.asset ?? "")?.[1];

/**
 * A message's kept pictures handed to `conversation` as it is sent there, as a person's attached
 * pictures are: claimed for it, each its own occurrence of the same bytes, named for the send
 * (`sendId`, its command id) so the same send told again after a restart is the same one, and a
 * send let go of forgets none another send holds. A conversation opens only its own
 * occurrences, so the item names those, never the messages' own. One that can no longer be read is
 * left out, and a refused claim gives none: they stay captions.
 */
export const handOverKept = (
  /** The Mate's state directory, where its asset store is. */
  stateDir: string,
  conversation: ConversationId,
  sendId: string,
  kept: ReadonlyArray<NotePicture>,
  claim: MessagePictures["Service"]["claim"],
): Effect.Effect<HandedOver> =>
  Effect.gen(function* () {
    if (kept.length === 0) return NONE;
    const store = contentAssetsAt(stateDir);
    const read = yield* Effect.forEach(kept, (picture) =>
      Effect.tryPromise(async () => {
        const id = occurrenceOf(picture);
        if (id === undefined) return CAPTION;
        const original = (await store.occurrence(id)).original;
        if (original.status !== "ready") return CAPTION;
        const bytes = await NodeFSP.readFile((await store.object(original.digest)).path);
        return { picture, mimeType: original.mimeType, bytes };
      }).pipe(Effect.match({ onFailure: () => CAPTION, onSuccess: (read) => read })),
    );
    const given = read.filter((each) => each !== CAPTION);
    if (given.length === 0) return NONE;
    const claimed = yield* claim(
      conversation,
      given.map(({ mimeType, bytes }, index) => ({
        type: "image",
        name: `picture-${String(index + 1)}-of-${sendId.replaceAll(":", "-")}.${EXTENSIONS[mimeType] ?? "png"}`,
        mimeType,
        sizeBytes: bytes.byteLength,
        dataUrl: `data:${mimeType};base64,${bytes.toString("base64")}`,
      })),
    ).pipe(Effect.match({ onFailure: () => REFUSED, onSuccess: (claimed) => claimed }));
    // Every picture is claimed, or none is.
    if (claimed === REFUSED) return NONE;
    const attachments = claimed.filter(
      (each): each is ChatImageAttachment => each.type === "image",
    );
    return {
      attachments,
      attached: given.map(({ picture }) => picture.target),
      pictures: given.flatMap(({ picture }, index) => {
        const own = attachments[index]?.asset;
        return own === undefined ? [] : [{ ...picture, asset: `mate-asset:${own.id}` }];
      }),
    };
  });

/**
 * Lets go of what a send that was not taken was handed: its attachments, and the conversation's
 * occurrences of them, which nothing names.
 */
export const letGoOf = (
  stateDir: string,
  handed: HandedOver,
  release: MessagePictures["Service"]["release"],
): Effect.Effect<void> =>
  handed.attachments.length === 0
    ? Effect.void
    : Effect.andThen(
        release(handed.attachments),
        forget(
          stateDir,
          handed.attachments.flatMap(({ asset }) => (asset === undefined ? [] : [asset.id])),
        ),
      );

/**
 * Forgets the pictures a message came with, kept under the messages' own owner, once it ended: it
 * is never sent again, and its item names the conversation's own.
 */
export const forgetKept = (
  stateDir: string,
  kept: ReadonlyArray<NotePicture>,
): Effect.Effect<void> =>
  forget(
    stateDir,
    kept.flatMap((picture) => occurrenceOf(picture) ?? []),
  );

const forget = (stateDir: string, ids: ReadonlyArray<string>): Effect.Effect<void> =>
  ids.length === 0
    ? Effect.void
    : Effect.tryPromise(() =>
        Promise.all(ids.map((id) => contentAssetsAt(stateDir).forget(id))),
      ).pipe(
        Effect.asVoid,
        Effect.catchCause((cause) =>
          Effect.logWarning("zerops mate messages: a picture could not be forgotten", cause),
        ),
      );
