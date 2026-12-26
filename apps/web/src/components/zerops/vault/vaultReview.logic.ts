/** A part's edit in review, and what of it is left once Zerops took a part of it. */
import { hidesValue, type VaultWrite } from "@t3tools/client-runtime/data";

/** Stands for a sensitive value as stored: kept unless typed over. */
export const VAULT_MASK = "••••••••";

/** The edit and the writes it still makes; `unsaved` names those tried and not saved. */
interface Reviewed {
  readonly opened: ReadonlyArray<{
    readonly key: string;
    readonly sensitive: boolean;
    readonly value: string | null;
  }>;
  readonly text: { readonly plain: string; readonly sensitive: string };
  readonly writes: ReadonlyArray<VaultWrite>;
  readonly unsaved: ReadonlySet<string>;
}

const keyOf = (line: string) => /^\s*(?:export\s+)?([^=\s#]+)\s*=/u.exec(line)?.[1];

/**
 * The review once `tried` were written: without the `saved` ones, which the edit knows from now on
 * as it wrote them, a hidden one's typed value masked in its text; `null` where each was saved.
 */
export function reviewAfter<Review extends Reviewed>(
  review: Review,
  tried: ReadonlyArray<string>,
  saved: ReadonlySet<string>,
): Review | null {
  const unsaved = new Set(tried.filter((key) => !saved.has(key)));
  if (unsaved.size === 0) return null;
  const wrote = review.writes.flatMap((write) => {
    if (write.kind === "remove" || !saved.has(write.key)) return [];
    const sensitive = hidesValue(write);
    return [{ key: write.key, sensitive, value: sensitive ? null : write.value }];
  });
  const hidden = new Set(wrote.filter((each) => each.sensitive).map((each) => each.key));
  const sensitive = review.text.sensitive
    .split("\n")
    .map((raw) => {
      const key = keyOf(raw);
      return key !== undefined && hidden.has(key) ? `${key}=${VAULT_MASK}` : raw;
    })
    .join("\n");
  return {
    ...review,
    opened: [...review.opened.filter(({ key }) => !saved.has(key)), ...wrote],
    text: { ...review.text, sensitive },
    writes: review.writes.filter((write) => !saved.has(write.key)),
    unsaved,
  };
}
