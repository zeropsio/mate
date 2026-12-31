import type { KeptGitQuestion } from "@t3tools/contracts";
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

/** What Delete code deletes for good and what stays, said before the second press. */
export function keptCodeConfirm(repos: KeptGitQuestion["repos"]): string {
  const code =
    repos === undefined
      ? "any repository the project has with its history, and "
      : repos.length === 0
        ? ""
        : oneOrMany(
            repos.length,
            `the repository ${listWords(repos)} with its history, and `,
            `the repositories ${listWords(repos)} with their history, and `,
          );
  return `Delete code permanently deletes ${code}the project's tasks, changes and releases in Mate. Repositories on GitHub and sites outside Zerops stay.`;
}
