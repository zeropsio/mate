/**
 * A canvas's writes to its design. An edit is recorded as an operation before it leaves; its
 * answer, written or a conflict, names the files as they stand and goes into the design the account
 * holds at once, so the canvas draws it before the stream repeats it. A lost answer is never sent
 * again: the stream's next word on the edited files tells what happened, for a bounded while.
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import {
  DESIGN_ASSET_MAX_BYTES,
  DesignError,
  EnvironmentAuthorizationError,
  WS_METHODS,
  type DesignCarried,
  type DesignFileEdit,
  type DesignMoveInput,
  type DesignCopied,
  type DesignCopyInput,
  type DesignVectoriseInput,
  type DesignAssetPut,
  type DesignFindFontsInput,
  type DesignFontsFound,
  type DesignFontTaken,
  type DesignPutAssetInput,
  type DesignPutPhotoFileInput,
  type DesignTakeFontInput,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { request } from "../../rpc/client.ts";
import { answerOf, neverLeft, unknownToMate } from "../../rpc/link.ts";
import { mateDesignId, type MateDesignKey, type MateDesignValue } from "../families/mateDesign.ts";
import { operationResult } from "../model.ts";
import { makeOperations } from "../operations/coordinator.ts";
import {
  DESIGN_WRITE_NOT_CONNECTED,
  makeDesignWriteExecutor,
  type DesignWriteSend,
} from "../operations/executors/mateDesignWrite.ts";
import { designWriteShown, type MateDesignWriteAnswer } from "../operations/mateDesignWrite.ts";
import type { AccountStore } from "../store.ts";
import { STREAM_POLICY } from "../streamMachine.ts";
import { commitDesignAnswer } from "./mateDesign.ts";

const isDesignError = Schema.is(DesignError);
const isAuthorization = Schema.is(EnvironmentAuthorizationError);

/** The longest a move or a merge is waited for: the server's own bound on a push is two minutes. */
const DESIGN_PUSH_BOUND_MS = 150_000;

/** Said when no word on the edited files came in time after a lost answer. */
const DESIGN_WRITE_LOST = "The Mate's answer to the edit was lost, and its files did not say it.";

const sendDesignAsset = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  input: DesignPutAssetInput,
) =>
  registry
    .run(environmentId, request(WS_METHODS.designsPutAsset, input))
    // A picture up to 10 MB goes up the Mate's socket: twice a read's window.
    .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs * 2));

/** A file of a photo's folder at Done, one a call: up to 10 MB as a picture. */
const sendDesignPhotoFile = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  input: DesignPutPhotoFileInput,
) =>
  registry
    .run(environmentId, request(WS_METHODS.designsPutPhotoFile, input))
    .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs * 2));

export type DesignPhotoFileSend = (
  environmentId: EnvironmentId,
  input: DesignPutPhotoFileInput,
) => ReturnType<typeof sendDesignPhotoFile>;

export const designPhotoFileSend =
  (registry: EnvironmentRegistry["Service"]): DesignPhotoFileSend =>
  (environmentId, input) =>
    sendDesignPhotoFile(registry, environmentId, input);

export type DesignAssetSend = (
  environmentId: EnvironmentId,
  input: DesignPutAssetInput,
) => ReturnType<typeof sendDesignAsset>;

export const designAssetSend =
  (registry: EnvironmentRegistry["Service"]): DesignAssetSend =>
  (environmentId, input) =>
    sendDesignAsset(registry, environmentId, input);

/** A search of the open fonts: the Mate reads its list once, which the first search waits for. */
const sendDesignFindFonts = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  input: DesignFindFontsInput,
) =>
  registry
    .run(environmentId, request(WS_METHODS.designsFindFonts, input))
    .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs * 2));

/** An open font taken in: the Mate fetches a family's files, up to a few megabytes. */
const sendDesignTakeFont = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  input: DesignTakeFontInput,
) =>
  registry
    .run(environmentId, request(WS_METHODS.designsTakeFont, input))
    .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs * 4));

export type DesignFontsSend = {
  readonly find: (
    environmentId: EnvironmentId,
    input: DesignFindFontsInput,
  ) => ReturnType<typeof sendDesignFindFonts>;
  readonly take: (
    environmentId: EnvironmentId,
    input: DesignTakeFontInput,
  ) => ReturnType<typeof sendDesignTakeFont>;
};

export const designFontsSend = (registry: EnvironmentRegistry["Service"]): DesignFontsSend => ({
  find: (environmentId, input) => sendDesignFindFonts(registry, environmentId, input),
  take: (environmentId, input) => sendDesignTakeFont(registry, environmentId, input),
});

/** A copy carries up to a few pictures within the Mate: as long as a picture going up. */
const sendDesignCopy = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  input: DesignCopyInput,
) =>
  registry
    .run(environmentId, request(WS_METHODS.designsCopy, input))
    .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs * 2));

export type DesignCopySend = (
  environmentId: EnvironmentId,
  input: DesignCopyInput,
) => ReturnType<typeof sendDesignCopy>;

export const designCopySend =
  (registry: EnvironmentRegistry["Service"]): DesignCopySend =>
  (environmentId, input) =>
    sendDesignCopy(registry, environmentId, input);

/** A picture traced to SVG on the Mate: a moment, bounded by the server at 30 s. */
const sendDesignVectorise = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  input: DesignVectoriseInput,
) =>
  registry
    .run(environmentId, request(WS_METHODS.designsVectorise, input))
    .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs * 2));

export type DesignVectoriseSend = (
  environmentId: EnvironmentId,
  input: DesignVectoriseInput,
) => ReturnType<typeof sendDesignVectorise>;

export const designVectoriseSend =
  (registry: EnvironmentRegistry["Service"]): DesignVectoriseSend =>
  (environmentId, input) =>
    sendDesignVectorise(registry, environmentId, input);

/** A move copies, saves to the project and only then clears the old place: as long as a push takes. */
const sendDesignMove = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  input: DesignMoveInput,
) =>
  registry
    .run(environmentId, request(WS_METHODS.designsMove, input))
    .pipe(Effect.timeout(DESIGN_PUSH_BOUND_MS));

export type DesignMoveSend = (
  environmentId: EnvironmentId,
  input: DesignMoveInput,
) => ReturnType<typeof sendDesignMove>;

export const designMoveSend =
  (registry: EnvironmentRegistry["Service"]): DesignMoveSend =>
  (environmentId, input) =>
    sendDesignMove(registry, environmentId, input);

/** The presses that take one of the project's designs further. */
type DesignCarryMethod =
  | typeof WS_METHODS.designsMerge
  | typeof WS_METHODS.designsAddToDraft
  | typeof WS_METHODS.designsBringIn;

const sendDesignCarry = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  method: DesignCarryMethod,
  path: string,
) =>
  registry.run(environmentId, request(method, { path })).pipe(Effect.timeout(DESIGN_PUSH_BOUND_MS));

export type DesignCarrySend = (
  environmentId: EnvironmentId,
  method: DesignCarryMethod,
  path: string,
) => ReturnType<typeof sendDesignCarry>;

export const designCarrySend =
  (registry: EnvironmentRegistry["Service"]): DesignCarrySend =>
  (environmentId, method, path) =>
    sendDesignCarry(registry, environmentId, method, path);

export function makeDesignWrites(options: {
  readonly store: AccountStore;
  readonly send: DesignWriteSend;
  readonly sendAsset: DesignAssetSend;
  readonly sendPhotoFile: DesignPhotoFileSend;
  readonly sendFonts: DesignFontsSend;
  readonly sendCopy: DesignCopySend;
  readonly sendVectorise: DesignVectoriseSend;
  readonly sendMove: DesignMoveSend;
  readonly sendCarry: DesignCarrySend;
  readonly current: () => boolean;
  readonly makeId: () => string;
}) {
  const { store } = options;
  const operations = makeOperations({
    store,
    makeId: options.makeId,
    executors: { mate: makeDesignWriteExecutor({ current: options.current, send: options.send }) },
  });

  const designOf = (key: MateDesignKey): MateDesignValue | undefined => {
    const fact = store.state().facts.get(`mateDesign:${mateDesignId(key)}`);
    return fact?.content.kind === "value" ? (fact.content.value as MateDesignValue) : undefined;
  };

  /** Waits, bounded, for the design's stream to say what became of a write whose answer was lost. */
  const shownLater = (key: MateDesignKey, edits: ReadonlyArray<DesignFileEdit>) =>
    Effect.runPromise(
      Effect.raceFirst(
        Effect.callback<MateDesignWriteAnswer>((resume) => {
          const look = () => {
            const shown = designWriteShown(designOf(key), edits);
            if (shown !== null) resume(Effect.succeed(shown));
          };
          const unlisten = store.subscribe(look);
          look();
          return Effect.sync(unlisten);
        }),
        Effect.as(Effect.sleep(STREAM_POLICY.baselineTimeoutMs), {
          kind: "failed",
          message: DESIGN_WRITE_LOST,
          again: true,
        } satisfies MateDesignWriteAnswer),
      ),
    );

  const write = async (
    key: MateDesignKey,
    edits: ReadonlyArray<DesignFileEdit>,
    writer: string | undefined,
    /** The conversation whose canvas it is: its open Draft takes the design along. */
    thread?: ThreadId,
  ): Promise<MateDesignWriteAnswer> => {
    const requestId = await Effect.runPromise(
      operations.submit({
        kind: "mate-design-write",
        environmentId: key.environmentId,
        input: {
          path: key.path,
          edits,
          ...(writer === undefined ? {} : { writer }),
          ...(thread === undefined ? {} : { thread }),
        },
      }),
    );
    const record = store.state().operations.get(requestId);
    const result = operationResult(record, "mate-design-write");
    if (result !== undefined) {
      if (!options.current())
        return { kind: "failed", message: "This account is no longer active." };
      const removed =
        result._tag === "conflict"
          ? result.removed
          : edits.flatMap((edit) => (edit.text === null ? [edit.file] : []));
      // A Mate that answers once the steps are kept, before it folds them, sends no files: the
      // pages come as `changed`, saying which steps they hold.
      const answered = result.files ?? [];
      commitDesignAnswer(store, key, {
        _tag: "changed",
        files: answered,
        assets: [],
        removed,
        version: result.version,
      });
      // The canvas takes the design as it is held now, the answer folded in by its number: a
      // newer change already held stands over the answer's older texts (T's swap).
      const held = designOf(key);
      const design = held?.kind === "files" ? held : undefined;
      const files =
        design === undefined
          ? answered
          : edits.flatMap((edit) => design.files.get(edit.file) ?? []);
      const gone =
        design === undefined
          ? removed
          : edits.flatMap((edit) => (design.files.has(edit.file) ? [] : [edit.file]));
      return result._tag === "written"
        ? { kind: "written", files, took: result.took, version: result.version }
        : { kind: "conflict", files, removed: gone, version: result.version };
    }
    if (record?.submission === "uncertain" || record?.submission === "uncertain-unasked") {
      // Steps are their own identity: the Mate takes each once, so they go again.
      if (edits.some((edit) => edit.steps !== undefined))
        return { kind: "failed", message: DESIGN_WRITE_LOST, again: true };
      return shownLater(key, edits);
    }
    // Refused by the Mate: said and dropped. Never sent (the Mate unreachable): sent again later.
    if (record?.receipt?.acceptance.kind === "refused")
      return { kind: "failed", message: record.receipt.acceptance.reason };
    return {
      kind: "failed",
      message: record?.unsentBecause ?? DESIGN_WRITE_NOT_CONNECTED,
      again: true,
    };
  };

  /**
   * Puts a picture, video or font in the design; answers its name there and, for a font the Mate could
   * read, what the file says of itself. Its bytes never sit in an operation's record, and a Mate
   * keeps no request ids: a lost answer is said, never sent again.
   */
  const putFile = async (
    key: MateDesignKey,
    asset: {
      readonly name: string;
      readonly bytes: number;
      /** Read only once the size is allowed. */
      readonly base64: () => Promise<string>;
    },
    writer: string | undefined,
  ): Promise<DesignAssetPut> => {
    // Said before a byte is sent: the design's files live in the project's Git.
    if (asset.bytes > DESIGN_ASSET_MAX_BYTES)
      throw new Error(
        `${asset.name} is ${String(Math.round(asset.bytes / 104_857.6) / 10)} MB: a picture, video or font goes in up to ${String(DESIGN_ASSET_MAX_BYTES / 1_048_576)} MB.`,
      );
    const base64 = await asset.base64();
    const answer = await answerOf(
      options.sendAsset(key.environmentId as EnvironmentId, {
        path: key.path,
        name: asset.name,
        base64,
        ...(writer === undefined ? {} : { writer }),
      }),
    );
    if (answer._tag === "Success") return answer.success;
    const error = answer.failure;
    if (neverLeft(error))
      throw new Error("The Mate is not connected, so the picture was not added.");
    if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
    throw new Error("The Mate's answer was lost: the picture may be in the design already.");
  };
  const putAsset = async (...put: Parameters<typeof putFile>): Promise<string> =>
    (await putFile(...put)).file;

  /**
   * One file of a photo's folder under its exact name, at Done; resolves once the Mate holds it
   * (a tile it held already too). Refused: its words; never sent: said so, Done can go again.
   */
  const putPhotoFile = async (
    key: MateDesignKey,
    file: string,
    base64: string,
    writer: string | undefined,
  ): Promise<void> => {
    const answer = await answerOf(
      options.sendPhotoFile(key.environmentId as EnvironmentId, {
        path: key.path,
        file,
        base64,
        ...(writer === undefined ? {} : { writer }),
      }),
    ).catch((error: unknown) => {
      // The editor keeps the work in this browser until Done is through.
      if (unknownToMate(error))
        throw new Error(
          "This Mate needs its update before photos can go in. Your work is kept here.",
        );
      throw error;
    });
    if (answer._tag === "Success") return;
    const error = answer.failure;
    if (neverLeft(error))
      throw new Error("The Mate is not connected, so the photo was not put in.");
    if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
    throw new Error("The Mate's answer was lost: press Done again.");
  };

  /** The open fonts a person means by what they typed; the Mate's own words when it cannot look. */
  const findFonts = async (
    environmentId: string,
    query: string,
  ): Promise<DesignFontsFound["fonts"]> => {
    const answer = await Effect.runPromise(
      Effect.result(options.sendFonts.find(environmentId as EnvironmentId, { query })),
    );
    if (answer._tag === "Success") return answer.success.fonts;
    const error = answer.failure;
    if (neverLeft(error)) throw new Error("The Mate is not connected, so no font was looked for.");
    if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
    throw new Error("The Mate's answer was lost: try again.");
  };

  /** Takes an open font into the design; answers its files there. A lost answer is said, never sent again. */
  const takeFont = async (
    key: MateDesignKey,
    id: string,
    writer: string | undefined,
  ): Promise<DesignFontTaken> => {
    const answer = await Effect.runPromise(
      Effect.result(
        options.sendFonts.take(key.environmentId as EnvironmentId, {
          path: key.path,
          id,
          ...(writer === undefined ? {} : { writer }),
        }),
      ),
    );
    if (answer._tag === "Success") return answer.success;
    const error = answer.failure;
    if (neverLeft(error)) throw new Error("The Mate is not connected, so the font was not added.");
    if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
    throw new Error("The Mate's answer was lost: the font may be in the design already.");
  };

  /**
   * Copies files of the design `from` into this one (a library's component taken in with its
   * pictures); answers where each landed. A lost answer is said, never sent again.
   */
  const copy = async (
    key: MateDesignKey,
    from: string,
    files: ReadonlyArray<string>,
    writer: string | undefined,
  ): Promise<DesignCopied["files"]> => {
    const answer = await answerOf(
      options.sendCopy(key.environmentId as EnvironmentId, {
        from,
        into: key.path,
        files,
        ...(writer === undefined ? {} : { writer }),
      }),
    );
    if (answer._tag === "Success") return answer.success.files;
    const error = answer.failure;
    if (neverLeft(error)) throw new Error("The Mate is not connected, so nothing was copied.");
    if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
    throw new Error("The Mate's answer was lost: the design shows what was copied.");
  };

  /** One of the design's pictures traced to SVG; nothing is written. A lost answer is said. */
  const vectorise = async (
    key: MateDesignKey,
    file: string,
    look: DesignVectoriseInput["look"],
  ): Promise<string> => {
    const answer = await answerOf(
      options.sendVectorise(key.environmentId as EnvironmentId, { path: key.path, file, look }),
    );
    if (answer._tag === "Success") return answer.success.svg;
    const error = answer.failure;
    if (neverLeft(error)) throw new Error("The Mate is not connected, so nothing was traced.");
    if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
    throw new Error("The Mate's answer was lost: try again.");
  };

  /** Moves a design found outside the project into it; answers its path there. */
  const move = async (key: MateDesignKey, writer: string | undefined): Promise<string> => {
    const answer = await answerOf(
      options.sendMove(key.environmentId as EnvironmentId, {
        path: key.path,
        ...(writer === undefined ? {} : { writer }),
      }),
    );
    if (answer._tag === "Success") return answer.success.path;
    const error = answer.failure;
    if (neverLeft(error)) throw new Error("The Mate is not connected, so nothing was moved.");
    if (isDesignError(error) || isAuthorization(error))
      throw new Error(`${error.message}. The design is still where it was.`);
    throw new Error("The Mate's answer was lost: the list says where the design is.");
  };

  /** Takes a design further, or what is merged into it; answers where it went. */
  const carry = async (key: MateDesignKey, method: DesignCarryMethod): Promise<DesignCarried> => {
    const answer = await answerOf(
      options.sendCarry(key.environmentId as EnvironmentId, method, key.path),
    );
    if (answer._tag === "Success") return answer.success;
    const error = answer.failure;
    if (neverLeft(error)) throw new Error("The Mate is not connected, so nothing was done.");
    if (isDesignError(error) || isAuthorization(error)) throw new Error(error.message);
    throw new Error("The Mate's answer was lost: the design says where it stands.");
  };
  const merge = (key: MateDesignKey) => carry(key, WS_METHODS.designsMerge);
  const addToDraft = (key: MateDesignKey) => carry(key, WS_METHODS.designsAddToDraft);
  const bringIn = (key: MateDesignKey) => carry(key, WS_METHODS.designsBringIn);

  return {
    write,
    putAsset,
    putFile,
    putPhotoFile,
    findFonts,
    takeFont,
    copy,
    vectorise,
    move,
    merge,
    addToDraft,
    bringIn,
  };
}
