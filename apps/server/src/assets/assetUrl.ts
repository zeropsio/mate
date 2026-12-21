import {
  type AssetCreateUrlInput,
  type AssetResource,
  AssetImageAccessError,
  AssetWorkspaceAssetNotFoundError,
  AssetWorkspaceContextNotFoundError,
  AssetWorkspaceContextResolutionError,
} from "@t3tools/contracts";
import type { MateReach } from "@t3tools/shared/mateReach";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import { ServerConfig } from "../config.ts";
import { resolveAssetContext } from "../engineSessionDirectory.ts";
import type { ProjectionSnapshotQuery } from "../orchestration/Services/ProjectionSnapshotQuery.ts";
import { issueAssetUrl } from "./AssetAccess.ts";
import { resolveImageAsset } from "./ImageAsset.ts";
import { findRetainedMedia } from "./RetainedMedia.ts";
import { keptPictureFile } from "../zerops/zcpPictures.ts";

interface CreateAssetUrlDeps {
  readonly projectionSnapshotQuery: ProjectionSnapshotQuery["Service"];
  /** Who asks: a person without the work door opens only what {@link readerMayOpen} allows. */
  readonly reach?: Effect.Effect<MateReach>;
}

/**
 * What a person who only reads a conversation may open of its files: one under its workspace,
 * every link resolved, one the conversation kept for itself when it was shown (a temporary
 * screenshot, a zcp picture), or a picture it stored (`mate-asset:`). A path is the client's
 * word, so any other file of the container stays closed to them, as its terminal is.
 */
export const readerMayOpen = Effect.fnUntraced(function* (
  resource: Extract<AssetResource, { readonly _tag: "media-file" | "workspace-file" }>,
  workspaceRoot: string,
) {
  if (/^mate-asset:[a-f0-9-]{36}(?::[a-z-]+)?$/.test(resource.path)) return true;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const requested = path.resolve(workspaceRoot, resource.path);
  const root = yield* Effect.option(fileSystem.realPath(workspaceRoot));
  const canonical = yield* Effect.option(fileSystem.realPath(requested));
  if (Option.isSome(root) && Option.isSome(canonical)) {
    const relative = path.relative(root.value, canonical.value);
    if (relative !== "" && relative.split(path.sep)[0] !== ".." && !path.isAbsolute(relative))
      return true;
  }
  const source =
    (resource._tag === "workspace-file"
      ? keptPictureFile((yield* ServerConfig).cwd, resource.path, workspaceRoot)
      : null) ?? requested;
  // Kept as the chat asks for it (`workspace-file`) or as a strip or a card does (`media-file`).
  for (const _tag of ["workspace-file", "media-file"] as const) {
    const retained = yield* findRetainedMedia({ ...resource, _tag }, source).pipe(
      Effect.orElseSucceed(() => null),
    );
    if (retained !== null) return true;
  }
  return false;
});

export const createAssetUrl =
  ({ projectionSnapshotQuery, reach }: CreateAssetUrlDeps) =>
  (input: AssetCreateUrlInput) =>
    Effect.gen(function* () {
      if (input.resource._tag === "attachment") {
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
      if (
        reach !== undefined &&
        !(yield* reach).work &&
        !(yield* readerMayOpen(input.resource, context.workspaceRoot))
      ) {
        return yield* new AssetWorkspaceAssetNotFoundError({ resource: input.resource });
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
      });
    });
