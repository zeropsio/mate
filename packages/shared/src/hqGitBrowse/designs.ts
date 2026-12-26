/**
 * `designs`: an application's designs as Git holds them, all in one read — each `design/<name>`
 * branch's folder, then each of main's design folders whose branch is gone, by name
 * (`zeropsio/mate-hq:spec/git.md`, Git browser).
 *
 * @module hqGitBrowse/designs
 */
import * as Schema from "effect/Schema";
import { Sha } from "../hqChanges.ts";

/** A hand of a save as its `Design-By` trailer names it; a person's with the Mate it came through. */
export const GitDesignHand = Schema.Struct({
  kind: Schema.Literals(["person", "mate"]),
  id: Schema.String,
  name: Schema.String,
  mate: Schema.optionalKey(Schema.String),
});
export type GitDesignHand = typeof GitDesignHand.Type;

export const GitDesign = Schema.Struct({
  /** The design's folder name under `design/`. */
  name: Schema.String,
  /** The commit it is read at: its branch's tip, or main's. */
  sha: Sha,
  /** When its last save that drew was made; null where none did, or only main holds it. */
  at: Schema.NullOr(Schema.String),
  /** Who drew in that save. */
  by: Schema.Array(GitDesignHand),
  /** Its `design.json`, null where it has none or it is past the text limit. */
  manifest: Schema.NullOr(Schema.String),
  /** The names of the folder's own files. */
  files: Schema.Array(Schema.String),
});
export type GitDesign = typeof GitDesign.Type;

export const GitDesigns = Schema.Struct({
  designs: Schema.Array(GitDesign),
  truncated: Schema.Boolean,
});
export type GitDesigns = typeof GitDesigns.Type;
