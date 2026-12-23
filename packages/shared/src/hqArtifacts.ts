/**
 * An application's public links (`mate-hq spec/artifacts.md`): static files a Mate or a person of the
 * application published at a link anyone who holds it opens without signing in. HQ keeps whose each
 * is and answers the application's live ones; `source` and `version` are what its maker said it was
 * made of, by which a surface finds the link of a thing it shows, and HQ reads nothing of them.
 *
 * @module hqArtifacts
 */
import * as Schema from "effect/Schema";

export const HqArtifact = Schema.Struct({
  id: Schema.String,
  url: Schema.String,
  title: Schema.String,
  createdAt: Schema.String,
  /** 90 days after it was published or last updated; an ended one is in no answer. */
  expiresAt: Schema.String,
  /** The Mate that published it; `null` for a person's. */
  mateProjectId: Schema.NullOr(Schema.String),
  /** The person's Zerops user id; `null` for a Mate's. */
  createdBy: Schema.NullOr(Schema.String),
  source: Schema.NullOr(Schema.String),
  version: Schema.NullOr(Schema.String),
});
export type HqArtifact = typeof HqArtifact.Type;

/** `GET /api/apps/:appId/artifacts`: the live ones, newest first. */
export const HqArtifactList = Schema.Struct({ artifacts: Schema.Array(HqArtifact) });

/** An upload's or an update's answer: the link as it stands now. */
export const HqArtifactAnswer = Schema.Struct({ artifact: HqArtifact });

/** HQ's bounds on an upload's fields, in characters, each trimmed. */
export const ARTIFACT_TITLE_MAX = 120;
export const ARTIFACT_SOURCE_MAX = 256;
export const ARTIFACT_VERSION_MAX = 128;

/** How many live links an application keeps at a time: one more is `conflict/too_many`. */
export const ARTIFACTS_PER_APP = 200;

/** One file of an upload, at its path within the link (`index.html` is what the link opens). */
export interface HqArtifactFile {
  readonly path: string;
  readonly bytes: Blob;
}

/**
 * What an upload sends as `multipart/form-data`. A new link needs a title and a file; an update
 * with files replaces every file the link holds and takes `version` with them, one with none only
 * makes it last 90 days from now. `source` stays as first said.
 */
export interface HqArtifactUpload {
  readonly title?: string;
  readonly source?: string;
  readonly version?: string;
  readonly files: ReadonlyArray<HqArtifactFile>;
}
