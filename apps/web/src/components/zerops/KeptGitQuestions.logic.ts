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
  environments.some(({ target }) => target !== "zerops");

/** The question itself, true of what is left. */
export function keptCodeAsk(question: Pick<KeptGitQuestion, "appName" | "environments">): string {
  const left = outsideZerops(question)
    ? "no project left in Zerops"
    : "no Mate, Stage or Production left";
  return `${question.appName} has ${left}. Keep its code?`;
}

/** What Delete code deletes for good and what stays, said before the second press. */
export function keptCodeConfirm(
  question: Pick<KeptGitQuestion, "repos" | "setup" | "environments">,
): string {
  const { repos, setup } = question;
  const parts = [
    ...(repos.length === 0
      ? []
      : [oneOrMany(repos.length, "the repository ", "the repositories ") + listWords(repos)]),
    ...(setup ? ["the setup repository"] : []),
  ];
  const code =
    parts.length === 0
      ? ""
      : `${listWords(parts)} with ${oneOrMany(repos.length + (setup ? 1 : 0), "its", "their")} history, and `;
  const rest = outsideZerops(question)
    ? "tasks, changes, releases and environments"
    : "tasks, changes and releases";
  return `Delete code permanently deletes ${code}the project's ${rest} in Mate. Repositories on GitHub and sites outside Zerops stay.`;
}
