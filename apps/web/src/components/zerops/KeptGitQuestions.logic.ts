import { listWords, oneOrMany } from "@t3tools/shared/listWords";

/** One menu line directs people to all the kept-code questions. */
export function keptCodeLine(count: number): string | undefined {
  if (count === 0) return undefined;
  return oneOrMany(
    count,
    "1 question about kept code",
    `${String(count)} questions about kept code`,
  );
}

/** What Delete code deletes for good, as its confirm says it before the second press. */
export function keptCodeConfirm({
  appName,
  repos,
}: {
  readonly appName: string;
  /** HQ's own list; `undefined` from an HQ that sends none. */
  readonly repos?: ReadonlyArray<string>;
}): string {
  if (repos === undefined)
    return `Delete ${appName} and its code? This permanently deletes its repositories.`;
  if (repos.length === 0) return `Delete ${appName}? It has no code.`;
  const names =
    repos.length > 5
      ? [...repos.slice(0, 4), `${String(repos.length - 4)} more repositories`]
      : repos;
  return `Delete ${appName} and its code? This permanently deletes ${listWords(names)}.`;
}
