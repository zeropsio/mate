import {
  ThreadId,
  type ProjectId,
  type AssetCreateUrlInput,
  type AssetCreateUrlResult,
} from "@t3tools/contracts";
import {
  isWorkspaceImagePreviewPath,
  mediaMimeTypeFromExtension,
} from "@t3tools/shared/filePreview";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { ServerConfig } from "../config.ts";
import {
  resolveAttachmentPathById,
  parseThreadSegmentFromAttachmentId,
} from "../attachmentStore.ts";
import { issueAssetUrl, resolveAsset, resolveConversationImageFile } from "./AssetAccess.ts";
import { contentAssetsAt, ContentAssetError } from "./ContentAssets.ts";
import { shownPictures } from "./recordNames.ts";
import { findRetainedMedia, retainedMediaDirectory } from "./RetainedMedia.ts";

const decodeNote = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      text: Schema.optionalKey(Schema.String),
      pictures: Schema.optionalKey(
        Schema.Array(
          Schema.Struct({ target: Schema.String, asset: Schema.optionalKey(Schema.String) }),
        ),
      ),
    }),
  ),
);

/** One stored text of the conversation's record that a picture's name lies in. */
interface RecordText {
  readonly text: string;
  readonly plain?: true;
  /** The answer the text is of. */
  readonly note?: string;
}

/**
 * How many answers show the file by its path alone. The copy kept by a path is the first such
 * answer's, so with more than one a file changed since is as likely the later one's picture.
 */
const answersByPath = (
  records: ReadonlyArray<RecordText>,
  folder: string,
  isAsked: (file: string) => boolean,
): number => {
  const named = new Map<string, Set<string>>();
  const kept = new Map<string, Set<string>>();
  const add = (to: Map<string, Set<string>>, note: string, target: string) =>
    to.set(note, (to.get(note) ?? new Set()).add(target));
  for (const { note, plain, text } of records) {
    if (note === undefined) continue;
    const body = plain ? undefined : Option.getOrUndefined(decodeNote(text));
    for (const shown of shownPictures(plain ? text : (body?.text ?? ""), folder))
      if (isAsked(shown.path)) add(named, note, shown.target);
    // A long answer names its copies in its row and a picture past the row's words in its whole text.
    for (const { asset, target } of body?.pictures ?? [])
      if (asset !== undefined) add(kept, note, target);
  }
  return [...named].filter(([note, targets]) =>
    [...targets].some((target) => !kept.get(note)?.has(target)),
  ).length;
};

/** One metadata read, followed by one protected representation; no signed-image fallback. */
export const resolveImageAsset = Effect.fn("resolveImageAsset")(function* (
  input: AssetCreateUrlInput & {
    readonly projectId?: ProjectId;
    readonly workspaceRoot?: string;
    /** The conversation wiring recognizes captured provider sessions; V1 uses exact thread ids. */
    readonly ownsThread?: (thread: ThreadId) => boolean;
    readonly projectFaviconPath?: string;
    /** The folder the chat joins a relative picture to; the workspace when absent. */
    readonly markdownRoot?: string;
    readonly recordTexts?: (
      needles: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<RecordText>>;
  },
) {
  const config = yield* ServerConfig;
  const path = yield* Path.Path;
  const store = contentAssetsAt(config.stateDir);
  const resource = input.resource;
  const occurrenceId =
    resource._tag === "attachment"
      ? resource.occurrenceId
      : resource._tag === "project-favicon"
        ? undefined
        : /^mate-asset:([a-f0-9-]{36})(?::(?:source-missing|source-changed|storage-full|unsupported|persistence-failed))?$/.exec(
            resource.path,
          )?.[1];
  const threadId =
    resource._tag === "workspace-file" || resource._tag === "media-file"
      ? resource.threadId
      : resource._tag === "attachment"
        ? ThreadId.make(parseThreadSegmentFromAttachmentId(resource.attachmentId) ?? "workspace")
        : ThreadId.make("workspace");
  const refusal =
    resource._tag === "attachment"
      ? resource.captureFailure
      : resource._tag === "project-favicon"
        ? undefined
        : /^mate-asset:[a-f0-9-]{36}:(source-missing|source-changed|storage-full|unsupported|persistence-failed)$/.exec(
            resource.path,
          )?.[1];
  // A page a call published, under the same reference as a picture: its document, no picture's
  // occurrence, to its own conversation alone.
  const page =
    occurrenceId && resource._tag !== "attachment" && resource._tag !== "project-favicon"
      ? yield* Effect.promise(() => store.pageOccurrence(occurrenceId).catch(() => null))
      : null;
  if (page !== null) {
    if (!(input.ownsThread ? input.ownsThread(page.threadId) : page.threadId === threadId))
      return yield* Effect.fail(new ContentAssetError("object-missing"));
    const relativeUrl = `/api/assets/objects/${page.original.digest}/original`;
    return {
      relativeUrl,
      expiresAt: 0,
      representation: {
        digest: page.original.digest,
        mimeType: page.original.mimeType,
        sizeBytes: page.original.sizeBytes,
        relativeUrl,
      },
    } satisfies AssetCreateUrlResult;
  }
  let occurrence;
  if (occurrenceId) {
    occurrence = yield* Effect.tryPromise({
      try: () => store.occurrence(occurrenceId),
      catch: () => new ContentAssetError("object-missing"),
    }).pipe(
      Effect.catch((error) =>
        refusal
          ? Effect.succeed({
              id: occurrenceId,
              threadId,
              ownerId: "capture-refusal",
              name: "image",
              provenance: "capture" as const,
              original: {
                status: "failed" as const,
                code: refusal as NonNullable<
                  Extract<typeof resource, { _tag: "attachment" }>["captureFailure"]
                >,
              },
            })
          : Effect.fail(error),
      ),
    );
    if (
      (resource._tag === "workspace-file" || resource._tag === "media-file") &&
      !(input.ownsThread
        ? input.ownsThread(occurrence.threadId)
        : occurrence.threadId === resource.threadId)
    )
      return yield* Effect.fail(new ContentAssetError("object-missing"));
  } else {
    let source: string | null = null;
    if (resource._tag === "attachment") {
      if (!resource.mimeType?.startsWith("image/")) return null;
      source = resolveAttachmentPathById({
        attachmentsDir: config.attachmentsDir,
        attachmentId: resource.attachmentId,
      });
    } else if (resource._tag === "project-favicon") {
      const signed = yield* issueAssetUrl(input);
      const suffix = signed.relativeUrl.slice("/api/assets/".length);
      const separator = suffix.indexOf("/");
      source =
        (yield* resolveAsset(suffix.slice(0, separator), suffix.slice(separator + 1)))?.path ??
        null;
    } else {
      if (
        !isWorkspaceImagePreviewPath(resource.path) &&
        !mediaMimeTypeFromExtension(path.extname(resource.path))?.startsWith("image/")
      )
        return null;
      if (!input.workspaceRoot) return null;
      const sourcePath = path.resolve(input.workspaceRoot, resource.path);
      const original = resolveConversationImageFile(
        { ...resource, _tag: "workspace-file" },
        input.workspaceRoot,
      );
      const retained = yield* findRetainedMedia(resource, sourcePath);
      if (retained === null) source = yield* original;
      else {
        const name = path.basename(sourcePath);
        const records =
          input.recordTexts === undefined
            ? []
            : yield* input.recordTexts([name, encodeURIComponent(name), encodeURI(name)]);
        const shared =
          answersByPath(
            records,
            input.markdownRoot ?? input.workspaceRoot,
            (file) => path.resolve(file) === sourcePath,
          ) > 1;
        source =
          (shared ? yield* original.pipe(Effect.orElseSucceed(() => null)) : null) ??
          path.join(yield* retainedMediaDirectory, retained);
      }
    }
    const owner = {
      threadId,
      ...(input.projectId ? { projectId: input.projectId } : {}),
      ownerId: resource._tag === "attachment" ? resource.attachmentId : "workspace-preview",
      name: source ? path.basename(source) : "image",
      provenance: "legacy" as const,
    };
    occurrence = yield* Effect.promise(() =>
      source === null ? store.failure(owner, "source-missing") : store.ingestFile(source, owner),
    );
  }
  if (occurrence.original.status !== "ready")
    return { relativeUrl: `/api/assets/occurrences/${occurrence.id}`, expiresAt: 0, occurrence };
  const original = occurrence.original;
  const previewResult =
    input.preview === undefined
      ? null
      : yield* Effect.tryPromise({
          try: () => store.preview(occurrence.id, input.preview!.width, input.preview!.height),
          catch: (error) =>
            error instanceof ContentAssetError
              ? error
              : new ContentAssetError("preview-unavailable"),
        }).pipe(Effect.result);
  if (previewResult?._tag === "Failure")
    return {
      relativeUrl: `/api/assets/occurrences/${occurrence.id}`,
      expiresAt: 0,
      occurrence,
      renditionFailure:
        previewResult.failure.code === "storage-full"
          ? ("storage-full" as const)
          : ("preview-unavailable" as const),
    };
  const representation =
    previewResult === null
      ? { ...original, relativeUrl: `/api/assets/objects/${original.digest}/original` }
      : previewResult.success;
  return {
    relativeUrl: representation.relativeUrl,
    expiresAt: 0,
    occurrence,
    representation,
    ...(original.width && original.height
      ? { imageDimensions: { width: original.width, height: original.height } }
      : {}),
  } satisfies AssetCreateUrlResult;
});
