// What a service runs and where an app version came from, as values: the data layer's `serviceRuns`
// and `versionSource` projections derive them.

/**
 * What a service runs: its active version's id and source (`NONE` on a runtime nothing was
 * ever deployed to), each `null` when it has no active version — the source also where its row
 * leaves it unstated — and that version's name, `null` where nothing names it.
 */
export interface ZeropsServiceDeployedVersion {
  readonly activeId: string | null;
  readonly source: string | null;
  readonly name: string | null;
}

export type VersionSource =
  | { readonly kind: "known"; readonly source: string | null }
  /** Not read yet. */
  | { readonly kind: "awaited" }
  /** The read by id found none: the platform does not have it. */
  | { readonly kind: "not-listed" }
  /** The read by id stopped on an answer its family cannot read: it alone, said so. */
  | { readonly kind: "unreadable" }
  /** The account's link to Zerops was refused: nothing will state it. */
  | { readonly kind: "refused" };

/** What the read by id of an app version states of it. */
export interface VersionValue {
  /** `GIT`, `CLI`, or `NONE` on a runtime nothing was ever deployed to; `null` where unstated. */
  readonly source: string | null;
}
