import type { NoteFilm, NotePicture, ThreadId } from "@t3tools/contracts";
import {
  isWorkspaceFilmPreviewPath,
  mediaMimeTypeFromExtension,
} from "@t3tools/shared/filePreview";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

import { ServerConfig } from "../config.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import { keptPictureFile } from "../zerops/zcpPictures.ts";
import { resolveConversationMediaFile } from "./AssetAccess.ts";
import { contentAssetsAt, KEPT_FILE_MAX_BYTES } from "./ContentAssets.ts";
import { readImageDimensionsFromHeader } from "./imageHeader.ts";
import { shownPictures } from "./recordNames.ts";

/** What an answer shows from files, as its record names it once kept. */
export interface KeptWithAnswer {
  readonly pictures: ReadonlyArray<NotePicture>;
  readonly films: ReadonlyArray<NoteFilm>;
}

/** The most pictures and films of one answer its record names: a bound on the record, not on an answer. */
const NOTED_PICTURES = 100;

/**
 * Keeps the pictures and films an answer shows, as it shows them when it is recorded, and names
 * each by its stored bytes, a picture with its size: the chat asks for those, so a file changed,
 * pruned or gone since, a checkout handed to another change, or a later answer naming the same path
 * alters nothing. Kept is only what its path itself would show (`resolveConversationMediaFile`), up to
 * `KEPT_FILE_MAX_BYTES`; anything else is left out and asked for by its path.
 */
export const keepAnswerPictures = Effect.fn("keepAnswerPictures")(function* (
  threadId: ThreadId,
  text: string,
  /** Where the conversation's session works, and the folder the chat joins a relative name to. */
  at: { readonly workspaceRoot: string; readonly folder: string },
) {
  const path = yield* Path.Path;
  const { cwd, stateDir } = yield* ServerConfig;
  const store = contentAssetsAt(stateDir);
  const pictures: Array<NotePicture> = [];
  const films: Array<NoteFilm> = [];
  for (const { target, path: joined } of shownPictures(text, at.folder)) {
    if (pictures.length + films.length >= NOTED_PICTURES) break;
    const shot = keptPictureFile(cwd, target) ?? keptPictureFile(cwd, joined, at.workspaceRoot);
    const film = shot === null && isWorkspaceFilmPreviewPath(joined);
    if (
      shot === null &&
      !film &&
      mediaMimeTypeFromExtension(path.extname(joined))?.startsWith("image/") !== true
    )
      continue;
    // The agent may have written it relative to where it works, not to the checkout it holds.
    for (const named of new Set([shot ?? joined, shot ?? path.resolve(at.workspaceRoot, target)])) {
      const file =
        shot ??
        (yield* resolveConversationMediaFile(
          { _tag: "workspace-file", threadId, path: named },
          at.workspaceRoot,
          film ? "film" : "image",
        ).pipe(Effect.orElseSucceed(() => null)));
      if (file === null) continue;
      const mimeType = mediaMimeTypeFromExtension(path.extname(file));
      const { original, id } = yield* Effect.promise(() =>
        store.ingestFile(
          file,
          {
            threadId,
            ownerId: "answer",
            name: path.basename(file),
            provenance: "capture",
            ...(film && mimeType !== null ? { mimeType } : {}),
          },
          KEPT_FILE_MAX_BYTES,
        ),
      );
      if (original.status === "failed") {
        if (original.code !== "source-missing")
          yield* Effect.logWarning("What an answer shows could not be kept.", {
            target,
            code: original.code,
          });
        continue;
      }
      if (film) {
        films.push({ target, asset: `mate-asset:${id}` });
        break;
      }
      // The header's size is as the picture is displayed, turned as its camera says.
      const { width, height } = (yield* readImageDimensionsFromHeader(file)) ?? original;
      if (width !== undefined && height !== undefined)
        pictures.push({ target, asset: `mate-asset:${id}`, width, height });
      break;
    }
  }
  return { pictures, films } satisfies KeptWithAnswer;
}, Effect.provide(WorkspacePaths.layer));
