import {
  type AssetCreateUrlInput,
  type AssetResource,
  AssetAttachmentNotFoundError,
  AssetImageAccessError,
  AssetWorkspaceAssetNotFoundError,
  AssetWorkspaceResolutionError,
  AssetWorkspaceContextNotFoundError,
  AssetWorkspaceContextResolutionError,
} from "@t3tools/contracts";
import type { MateReach } from "@t3tools/shared/mateReach";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Result from "effect/Result";

import { resolveAssetContext } from "../engineSessionDirectory.ts";
import type { ProjectionSnapshotQuery } from "../orchestration/Services/ProjectionSnapshotQuery.ts";
import { isWorkspaceImagePreviewPath } from "@t3tools/shared/filePreview";

import { ServerConfig } from "../config.ts";
import { expandHomePath } from "../pathExpansion.ts";
import type { OpensFolder } from "../workspace/callerFolders.ts";
import { issueAssetUrl } from "./AssetAccess.ts";
import { resolveImageAsset } from "./ImageAsset.ts";
import { recordDestinations } from "./recordNames.ts";
import {
  parseThreadSegmentFromAttachmentId,
  PENDING_ATTACHMENT_THREAD_SEGMENT,
} from "../attachmentStore.ts";

interface CreateAssetUrlDeps {
  readonly projectionSnapshotQuery: ProjectionSnapshotQuery["Service"];
  /**
   * Who asks; none stands for the server itself. A person without the work door opens only what
   * {@link readerMayOpen} allows; one who does not operate the Mate also the project's files.
   */
  readonly caller?: {
    readonly reach: Effect.Effect<MateReach>;
    readonly opensFolder: OpensFolder;
  };
}

/** Every string a stored record holds, at any depth. */
const stringsOf = (value: unknown, into: Array<string> = []): Array<string> => {
  if (typeof value === "string") into.push(value);
  else if (Array.isArray(value)) for (const entry of value) stringsOf(entry, into);
  else if (typeof value === "object" && value !== null)
    for (const entry of Object.values(value)) stringsOf(entry, into);
  return into;
};

/**
 * What a person who only reads a conversation may open of its files: what its record shows
 * (Jan's re-audit L-1). A picture it stored (`mate-asset:`) is bound to its conversation by its
 * occurrence (`ImageAsset.ts`); any other path opens only when the conversation's record shows
 * it: a person's message or the Mate's note by any picture or link in its words, any other row
 * (a call, its result, an ask) only by a picture it holds, never by a file it read or wrote.
 * Absolute, or relative to the conversation's code folder as the chat joins it
 * (`packages/client-runtime/src/markdownImages.ts`, `conversationCodeFolder`). Neither the workspace's folder nor a copy
 * kept when a worker opened a file opens anything to a reader: the container's files are the
 * work door's (mate-hq spec/sign-in.md, "Read only").
 */
export const readerMayOpen = Effect.fnUntraced(function* (
  resource: Extract<AssetResource, { readonly _tag: "media-file" | "workspace-file" }>,
  context: {
    readonly workspaceRoot: string;
    /**
     * The folder the chat joins a relative picture to (`conversationCodeFolder`: a conversation's
     * sole lease's checkout, else its workspace); the workspace when absent.
     */
    readonly markdownRoot?: string;
    readonly recordTexts?: (
      needles: ReadonlyArray<string>,
    ) => Effect.Effect<
      ReadonlyArray<{ readonly text: string; readonly words: boolean; readonly plain?: true }>
    >;
  },
) {
  if (/^mate-asset:[a-f0-9-]{36}(?::[a-z-]+)?$/.test(resource.path)) return true;
  if (context.recordTexts === undefined) return false;
  const path = yield* Path.Path;
  const root = path.resolve(context.workspaceRoot);
  const requested = path.resolve(root, resource.path);
  const markdownRoot = path.resolve(context.markdownRoot ?? context.workspaceRoot);
  const name = path.basename(requested);
  if (name === "" || requested === root) return false;
  const picture = isWorkspaceImagePreviewPath(name);
  const needles = [...new Set([name, encodeURIComponent(name), encodeURI(name)])];
  const shown = (yield* context.recordTexts(needles)).flatMap((record) => {
    if (!record.words && !picture) return [];
    if (record.plain) return [record.text];
    try {
      return stringsOf(JSON.parse(record.text));
    } catch {
      return [record.text];
    }
  });
  return recordDestinations(shown).some((target) => {
    if (target.startsWith("mate-asset:")) return false;
    if (path.isAbsolute(target)) return path.resolve(target) === requested;
    const relative = path.normalize(target);
    if (relative.startsWith("..")) return false;
    return path.resolve(markdownRoot, relative) === requested;
  });
});

export const createAssetUrl =
  ({ projectionSnapshotQuery, caller }: CreateAssetUrlDeps) =>
  (input: AssetCreateUrlInput) =>
    Effect.gen(function* () {
      if (input.resource._tag === "attachment") {
        // A reader opens what a conversation claimed, never an upload still waiting for one.
        if (
          caller !== undefined &&
          !(yield* caller.reach).work &&
          parseThreadSegmentFromAttachmentId(input.resource.attachmentId) ===
            PENDING_ATTACHMENT_THREAD_SEGMENT
        ) {
          return yield* new AssetAttachmentNotFoundError({ resource: input.resource });
        }
        const image =
          input.imageMode === "reference"
            ? yield* resolveImageAsset(input).pipe(
                Effect.mapError(
                  (cause) =>
                    new AssetImageAccessError({
                      code:
                        "code" in cause &&
                        typeof cause.code === "string" &&
                        [
                          "source-missing",
                          "source-changed",
                          "storage-full",
                          "object-missing",
                          "unsupported",
                          "persistence-failed",
                          "preview-unavailable",
                        ].includes(cause.code)
                          ? (cause.code as AssetImageAccessError["code"])
                          : "persistence-failed",
                      status:
                        "code" in cause && cause.code === "storage-full"
                          ? 507
                          : "code" in cause && cause.code === "object-missing"
                            ? 404
                            : 422,
                    }),
                ),
              )
            : null;
        return image ?? (yield* issueAssetUrl({ resource: input.resource }));
      }
      if (input.resource._tag === "project-favicon") {
        const project = yield* projectionSnapshotQuery
          .getActiveProjectByWorkspaceRoot(input.resource.cwd)
          .pipe(
            Effect.mapError(
              (cause) =>
                new AssetWorkspaceContextResolutionError({
                  resource: input.resource,
                  cause,
                }),
            ),
          );
        if (Option.isNone(project)) {
          return yield* new AssetWorkspaceContextNotFoundError({
            resource: input.resource,
          });
        }
        const image =
          input.imageMode === "reference"
            ? yield* resolveImageAsset({
                ...input,
                projectId: project.value.id,
                ...(project.value.faviconPath
                  ? { projectFaviconPath: project.value.faviconPath }
                  : {}),
              }).pipe(
                Effect.mapError(
                  (cause) =>
                    new AssetImageAccessError({
                      code:
                        "code" in cause &&
                        typeof cause.code === "string" &&
                        [
                          "source-missing",
                          "source-changed",
                          "storage-full",
                          "object-missing",
                          "unsupported",
                          "persistence-failed",
                          "preview-unavailable",
                        ].includes(cause.code)
                          ? (cause.code as AssetImageAccessError["code"])
                          : "persistence-failed",
                      status:
                        "code" in cause && cause.code === "storage-full"
                          ? 507
                          : "code" in cause && cause.code === "object-missing"
                            ? 404
                            : 422,
                    }),
                ),
              )
            : null;
        if (image !== null) return image;
        return yield* issueAssetUrl({
          resource: input.resource,
          ...(project.value.faviconPath ? { projectFaviconPath: project.value.faviconPath } : {}),
        });
      }
      const context = yield* resolveAssetContext(input.resource.threadId).pipe(
        Effect.mapError(
          (cause) => new AssetWorkspaceContextResolutionError({ resource: input.resource, cause }),
        ),
      );
      if (context === undefined) {
        return yield* new AssetWorkspaceContextNotFoundError({ resource: input.resource });
      }
      const path = yield* Path.Path;
      const { homeDir } = yield* ServerConfig;
      // Outside the project another person opens what the conversation itself shows, that file alone.
      const inProject =
        caller === undefined
          ? Result.succeed(true)
          : (yield* caller.reach).work
            ? yield* Effect.result(
                caller.opensFolder(
                  path.resolve(context.workspaceRoot, expandHomePath(input.resource.path, homeDir)),
                ),
              )
            : Result.succeed(false);
      const opens = Result.getOrElse(inProject, () => false);
      if (!opens && !(yield* readerMayOpen(input.resource, context))) {
        // A disk that did not answer says nothing of the file.
        return yield* Result.isFailure(inProject)
          ? new AssetWorkspaceResolutionError({
              resource: input.resource,
              cause: inProject.failure,
            })
          : new AssetWorkspaceAssetNotFoundError({ resource: input.resource });
      }
      const image =
        input.imageMode === "reference"
          ? yield* resolveImageAsset({
              ...input,
              ...context,
            }).pipe(
              Effect.mapError(
                (cause) =>
                  new AssetImageAccessError({
                    code:
                      "code" in cause &&
                      typeof cause.code === "string" &&
                      [
                        "source-missing",
                        "source-changed",
                        "storage-full",
                        "object-missing",
                        "unsupported",
                        "persistence-failed",
                        "preview-unavailable",
                      ].includes(cause.code)
                        ? (cause.code as AssetImageAccessError["code"])
                        : "persistence-failed",
                    status:
                      "code" in cause && cause.code === "storage-full"
                        ? 507
                        : "code" in cause && cause.code === "object-missing"
                          ? 404
                          : 422,
                  }),
              ),
            )
          : null;
      if (image !== null) return image;
      return yield* issueAssetUrl({
        resource: input.resource,
        workspaceRoot: context.workspaceRoot,
        ...(context.ownsThread === undefined ? {} : { ownsThread: context.ownsThread }),
        ...(opens ? {} : { exactFile: true }),
      });
    });
