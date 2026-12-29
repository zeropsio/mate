import * as Schema from "effect/Schema";

import { PositiveInt, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const AssetDigest = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
/** A picture the asset store keeps with a conversation, or a film an answer showed. */
export const ImageOccurrence = Schema.Struct({
  id: TrimmedNonEmptyString,
  threadId: ThreadId,
  projectId: Schema.optionalKey(ProjectId),
  ownerId: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  provenance: Schema.Literals(["capture", "upload", "legacy"]),
  original: Schema.Union([
    Schema.Struct({
      status: Schema.Literal("ready"),
      digest: AssetDigest,
      mimeType: Schema.String.check(Schema.isPattern(/^(?:image|video)\//)),
      sizeBytes: PositiveInt,
      width: Schema.optionalKey(PositiveInt),
      height: Schema.optionalKey(PositiveInt),
    }),
    Schema.Struct({
      status: Schema.Literal("failed"),
      code: Schema.Literals([
        "source-missing",
        "source-changed",
        "storage-full",
        "unsupported",
        "persistence-failed",
      ]),
    }),
  ]),
});
export type ImageOccurrence = typeof ImageOccurrence.Type;

/**
 * A picture words show, with its size in pixels: its room stands before its bytes come. An
 * answer's, or the pictures another Mate's words show that reached this Mate with them.
 */
export const NotePicture = Schema.Struct({
  /** As the text names it, its escapes decoded: zcp's id (`shot-3`), or a path. */
  target: Schema.String,
  /** The bytes the words showed (`mate-asset:<id>`); absent on a record kept by its path alone. */
  asset: Schema.optionalKey(Schema.String),
  width: Schema.Int,
  height: Schema.Int,
});
export type NotePicture = typeof NotePicture.Type;

/**
 * A page an agent published, as the asset store keeps it: apart from its pictures, in an index of
 * its own, so a Mate that reads only pictures never meets one.
 */
export const PageOccurrence = Schema.Struct({
  id: TrimmedNonEmptyString,
  threadId: ThreadId,
  projectId: Schema.optionalKey(ProjectId),
  ownerId: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  provenance: Schema.Literal("capture"),
  original: Schema.Struct({
    status: Schema.Literal("ready"),
    digest: AssetDigest,
    mimeType: Schema.Literal("text/html"),
    sizeBytes: PositiveInt,
  }),
});
export type PageOccurrence = typeof PageOccurrence.Type;

export const AssetRepresentation = Schema.Struct({
  digest: AssetDigest,
  mimeType: Schema.String,
  sizeBytes: PositiveInt,
  width: Schema.optionalKey(PositiveInt),
  height: Schema.optionalKey(PositiveInt),
  relativeUrl: Schema.String,
});
export type AssetRepresentation = typeof AssetRepresentation.Type;
