/**
 * Designs: folders of screens in a Mate's code, drawn on the side panel's canvas.
 *
 * A design is the folder `design/<name>` of a working copy. Each screen is one HTML file in it, so
 * a coding agent writes it with its own file tools and git merges it like any code. The files are
 * the only record: nothing here stores a copy. Which files mean what is
 * `@t3tools/shared/design/format`.
 */
import * as Schema from "effect/Schema";

import { NonNegativeInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** The most text one design file carries; a larger one is listed in `skipped`, never cut. */
export const DESIGN_FILE_MAX_BYTES = 1024 * 1024;
/** The most bytes of one picture or font put into a design. */
export const DESIGN_ASSET_MAX_BYTES = 10 * 1024 * 1024;

/** A design's folder, relative to the Mate's workspace: `app/design/checkout`. */
export const DesignPath = TrimmedNonEmptyString.check(Schema.isMaxLength(512));
export type DesignPath = typeof DesignPath.Type;

/** A file of a design, relative to its folder: `home.html`, `parts/button.html`. */
export const DesignFileName = TrimmedNonEmptyString.check(Schema.isMaxLength(256));
export type DesignFileName = typeof DesignFileName.Type;

export const DesignSummary = Schema.Struct({
  path: DesignPath,
  name: TrimmedNonEmptyString,
  screens: NonNegativeInt,
  /** ISO time its newest file changed; null where the disk did not say. */
  changedAt: Schema.NullOr(Schema.String),
});
export type DesignSummary = typeof DesignSummary.Type;

/** Every design in the Mate's working copies, sent whole at each change of the list. */
export const DesignList = Schema.Struct({
  designs: Schema.Array(DesignSummary),
  /**
   * The working copies a new design may go in, as its path begins: `app`, or `""` for the server's
   * own folder. A design `checkout` in `app` is `app/design/checkout`.
   */
  copies: Schema.Array(Schema.String),
  /** Where an agent in this container reads how to draw a design; only it can open the address. */
  guide: Schema.String,
});
export type DesignList = typeof DesignList.Type;

/** A text file as it stood on disk; `revision` names exactly these contents. */
export const DesignFile = Schema.Struct({
  file: DesignFileName,
  revision: TrimmedNonEmptyString,
  text: Schema.String,
});
export type DesignFile = typeof DesignFile.Type;

/** A picture or font: its address is signed by the server and opens in a sandboxed frame. */
export const DesignAsset = Schema.Struct({
  file: DesignFileName,
  revision: TrimmedNonEmptyString,
  url: TrimmedNonEmptyString,
});
export type DesignAsset = typeof DesignAsset.Type;

export const DesignSnapshot = Schema.TaggedStruct("snapshot", {
  path: DesignPath,
  files: Schema.Array(DesignFile),
  assets: Schema.Array(DesignAsset),
  /** Files left out for their size. */
  skipped: Schema.Array(DesignFileName),
});
export type DesignSnapshot = typeof DesignSnapshot.Type;

/** First the whole design, then only what changed. */
export const DesignEvent = Schema.Union([
  DesignSnapshot,
  Schema.TaggedStruct("changed", {
    files: Schema.Array(DesignFile),
    assets: Schema.Array(DesignAsset),
    removed: Schema.Array(DesignFileName),
  }),
  /** The folder is gone (deleted, or its working copy moved to a branch without it). */
  Schema.TaggedStruct("gone", {}),
]);
export type DesignEvent = typeof DesignEvent.Type;

export const DesignSubscribeInput = Schema.Struct({ path: DesignPath });
export type DesignSubscribeInput = typeof DesignSubscribeInput.Type;

/**
 * One file's new contents. `base` is the revision they were made from, null for a file that must
 * not exist yet; `text` null deletes it.
 */
export const DesignFileEdit = Schema.Struct({
  file: DesignFileName,
  base: Schema.NullOr(TrimmedNonEmptyString),
  text: Schema.NullOr(Schema.String),
});
export type DesignFileEdit = typeof DesignFileEdit.Type;

/** All edits are written, or none: one stale base refuses the whole write. */
export const DesignWriteInput = Schema.Struct({
  path: DesignPath,
  edits: Schema.Array(DesignFileEdit),
});
export type DesignWriteInput = typeof DesignWriteInput.Type;

export const DesignWriteResult = Schema.Union([
  Schema.TaggedStruct("written", { files: Schema.Array(DesignFile) }),
  /** Somebody wrote first: the files as they stand now, to make the edit again on. */
  Schema.TaggedStruct("conflict", {
    files: Schema.Array(DesignFile),
    removed: Schema.Array(DesignFileName),
  }),
]);
export type DesignWriteResult = typeof DesignWriteResult.Type;

export const DesignPutAssetInput = Schema.Struct({
  path: DesignPath,
  /** The name it came with; the server makes it a safe, free one under `assets/`. */
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  base64: Schema.String,
});
export type DesignPutAssetInput = typeof DesignPutAssetInput.Type;

export const DesignFailure = Schema.Literals([
  "not_found",
  "outside_workspace",
  "not_a_design_file",
  "too_large",
  "unreadable",
  "unwritable",
]);
export type DesignFailure = typeof DesignFailure.Type;

export class DesignError extends Schema.TaggedError<DesignError>()("DesignError", {
  failure: DesignFailure,
  message: TrimmedNonEmptyString,
}) {}
