/** A part's edit in review, and what of it is left once Zerops took a part of it. */
/** Stands for a sensitive value as stored: kept unless typed over. */
export const VAULT_MASK = "••••••••";

/** The edit's text and the writes it still makes; `unsaved` names those tried and not saved. */
interface Reviewed {
  readonly text: { readonly sensitive: string };
  readonly writes: ReadonlyArray<{ readonly key: string }>;
  readonly unsaved: ReadonlySet<string>;
}

const keyOf = (line: string) => /^\s*(?:export\s+)?([^=\s#]+)\s*=/u.exec(line)?.[1];

/**
 * The review once `tried` were written: without the `saved` ones, whose hidden values its text
 * holds as stored so that going back to it offers none again; `null` where each was saved.
 */
export function reviewAfter<Review extends Reviewed>(
  review: Review,
  tried: ReadonlyArray<string>,
  saved: ReadonlySet<string>,
): Review | null {
  const unsaved = new Set(tried.filter((key) => !saved.has(key)));
  if (unsaved.size === 0) return null;
  const sensitive = review.text.sensitive
    .split("\n")
    .map((raw) => {
      const key = keyOf(raw);
      return key !== undefined && saved.has(key) ? `${key}=${VAULT_MASK}` : raw;
    })
    .join("\n");
  return {
    ...review,
    text: { ...review.text, sensitive },
    writes: review.writes.filter((write) => !saved.has(write.key)),
    unsaved,
  };
}
