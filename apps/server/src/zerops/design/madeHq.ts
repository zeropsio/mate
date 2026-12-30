/**
 * What the Mate asks HQ of pictures and videos under its own key (`zeropsio/mate-hq:spec/media.md`,
 * Makes): the offer to one person, a make, the makes HQ holds for it, a made file's bytes, and a
 * picture to start from uploaded. HQ owns every one of these facts; nothing is kept here but the
 * answer each call returns. No key of a provider ever passes through here.
 */
import type { MadeKind, MadeOffer } from "@t3tools/contracts";
import {
  HqMadeAccepted,
  HqMadeList,
  type HqMadeListed,
  HqMadeOffer,
  HqMadeRefusal,
} from "@t3tools/shared/hqMade";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { requestWithMateKey, type ZeropsMateKeyReader } from "../ZeropsMateKey.ts";

/** How long one ask waits on HQ; a made file, a large one, longer. */
const ASK_WAIT = "15 seconds";
const FILE_WAIT = "90 seconds";

const decodeOffer = Schema.decodeUnknownOption(HqMadeOffer);
const decodeAccepted = Schema.decodeUnknownOption(HqMadeAccepted);
const decodeList = Schema.decodeUnknownOption(HqMadeList);
const decodeRefusal = Schema.decodeUnknownOption(HqMadeRefusal);
const decodeUploaded = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }));

/** An answer of HQ's, or its refusal in its own words, or its silence. */
export type MadeAnswer<A> =
  | { readonly _tag: "answered"; readonly value: A }
  | { readonly _tag: "refused"; readonly refusal: HqMadeRefusal }
  | { readonly _tag: "silent" };

const SILENT = { _tag: "silent" } as const;

/** What the Mate sends with a make: HQ hands `design`, `file` and `place` back untouched. */
export interface MadeAsk {
  readonly kind: MadeKind;
  readonly act: string;
  readonly model: string;
  readonly words: string;
  readonly inputs: ReadonlyArray<string>;
  readonly ratio: string;
  readonly seconds?: number | undefined;
  readonly design: string;
  readonly file: string;
  readonly place?: string | undefined;
  readonly price?: number | undefined;
  readonly askedBy: string | null;
}

/** A made file as HQ hands it over: its bytes and what it says it is. */
export interface MadeFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

export interface MadeHq {
  readonly offer: (kind: MadeKind, askedBy: string | null) => Effect.Effect<MadeAnswer<MadeOffer>>;
  readonly ask: (ask: MadeAsk) => Effect.Effect<MadeAnswer<HqMadeAccepted>>;
  /** The Mate's makes HQ holds: asked, making, or made and not taken. */
  readonly list: Effect.Effect<MadeAnswer<ReadonlyArray<HqMadeListed>>>;
  readonly file: (id: string) => Effect.Effect<MadeAnswer<MadeFile>>;
  /** A picture uploaded for a make to start from: its id, within the hour. */
  readonly upload: (bytes: Uint8Array, mimeType: string) => Effect.Effect<MadeAnswer<string>>;
}

export const makeMadeHq = Effect.fn("madeHq.make")(function* (options: {
  readonly hqOrigin: string;
  readonly mateKey: ZeropsMateKeyReader;
}) {
  const http = yield* HttpClient.HttpClient;
  const { hqOrigin, mateKey } = options;

  const call = <A>(
    request: HttpClientRequest.HttpClientRequest,
    ok: (status: number) => boolean,
    read: (body: unknown) => Option.Option<A>,
  ): Effect.Effect<MadeAnswer<A>> =>
    requestWithMateKey(mateKey, (key) =>
      http.execute(
        HttpClientRequest.setHeaders(request, {
          authorization: `Project ${key}`,
          accept: "application/json",
        }),
      ),
    ).pipe(
      Effect.flatMap(({ response }) =>
        response === undefined
          ? Effect.succeed<MadeAnswer<A>>(SILENT)
          : Effect.map(
              // A body that does not read is told as HQ's silence or a refusal without words.
              Effect.option(response.json),
              (read_): MadeAnswer<A> => {
                const body = Option.getOrUndefined(read_);
                if (ok(response.status)) {
                  const value = read(body);
                  return Option.isSome(value) ? { _tag: "answered", value: value.value } : SILENT;
                }
                if (response.status >= 500) return SILENT;
                const refusal = decodeRefusal(body);
                return Option.isSome(refusal)
                  ? { _tag: "refused", refusal: refusal.value }
                  : { _tag: "refused", refusal: { code: `status_${response.status}` } };
              },
            ),
      ),
      Effect.timeout(ASK_WAIT),
      Effect.option,
      Effect.map((answer) => Option.getOrElse(answer, (): MadeAnswer<A> => SILENT)),
    );

  const hq: MadeHq = {
    offer: (kind, askedBy) =>
      call(
        HttpClientRequest.get(
          `${hqOrigin}/api/mate/made/offer?${new URLSearchParams({
            kind,
            ...(askedBy === null ? {} : { askedBy }),
          }).toString()}`,
        ),
        (status) => status === 200,
        decodeOffer,
      ),
    ask: (ask) =>
      call(
        HttpClientRequest.post(`${hqOrigin}/api/mate/made`).pipe(
          HttpClientRequest.bodyJsonUnsafe({
            kind: ask.kind,
            act: ask.act,
            model: ask.model,
            words: ask.words,
            inputs: ask.inputs,
            ratio: ask.ratio,
            ...(ask.seconds === undefined ? {} : { seconds: ask.seconds }),
            design: ask.design,
            file: ask.file,
            ...(ask.place === undefined ? {} : { place: ask.place }),
            ...(ask.price === undefined ? {} : { price: ask.price }),
            askedBy: ask.askedBy,
          }),
        ),
        (status) => status === 202,
        decodeAccepted,
      ),
    list: call(
      HttpClientRequest.get(`${hqOrigin}/api/mate/made`),
      (status) => status === 200,
      (body) => Option.map(decodeList(body), ({ made }) => made),
    ),
    file: (id) =>
      requestWithMateKey(mateKey, (key) =>
        http.execute(
          HttpClientRequest.get(`${hqOrigin}/api/mate/made/${encodeURIComponent(id)}`, {
            headers: { authorization: `Project ${key}` },
          }),
        ),
      ).pipe(
        Effect.flatMap(({ response }): Effect.Effect<MadeAnswer<MadeFile>, unknown> => {
          if (response === undefined || response.status >= 500)
            return Effect.succeed<MadeAnswer<never>>(SILENT);
          if (response.status !== 200)
            return Effect.map(Effect.option(response.json), (body): MadeAnswer<never> => ({
              _tag: "refused",
              refusal: Option.getOrElse(decodeRefusal(Option.getOrUndefined(body)), () => ({
                code: `status_${response.status}`,
              })),
            }));
          return Effect.map(response.arrayBuffer, (buffer): MadeAnswer<MadeFile> => ({
            _tag: "answered",
            value: {
              bytes: new Uint8Array(buffer),
              contentType: response.headers["content-type"] ?? "application/octet-stream",
            },
          }));
        }),
        Effect.timeout(FILE_WAIT),
        Effect.option,
        Effect.map((answer) => Option.getOrElse(answer, (): MadeAnswer<MadeFile> => SILENT)),
      ),
    upload: (bytes, mimeType) =>
      call(
        HttpClientRequest.post(`${hqOrigin}/api/mate/messages/pictures`).pipe(
          HttpClientRequest.bodyUint8Array(bytes, mimeType),
        ),
        (status) => status === 200,
        (body) => Option.map(decodeUploaded(body), ({ id }) => id),
      ),
  };
  return hq;
});
