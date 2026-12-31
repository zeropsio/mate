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

/** A Stage or Production Mate delivers to outside Zerops is still there when the last project goes. */
const outsideZerops = ({ environments }: Pick<KeptGitQuestion, "environments">) =>
  environments?.some(({ target }) => target !== "zerops") === true;

/** The question itself, true of what is left. */
export function keptCodeAsk(question: Pick<KeptGitQuestion, "appName" | "environments">): string {
  const left = outsideZerops(question)
    ? "no project left in Zerops"
    : "no Mate, Stage or Production left";
  return `${question.appName} has ${left}. Keep its code?`;
}

/** What Delete code deletes for good and what stays, said before the second press. */
export function keptCodeConfirm(question: Pick<KeptGitQuestion, "repos" | "environments">): string {
  const { repos } = question;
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
  const rest = outsideZerops(question)
    ? "tasks, changes, releases and environments"
    : "tasks, changes and releases";
  return `Delete code permanently deletes ${code}the project's ${rest} in Mate. Repositories on GitHub and sites outside Zerops stay.`;
}
