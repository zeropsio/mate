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

/** What Delete code deletes for good, as its confirm says it before the second press. */
export function keptCodeConfirm({
  appName,
  repos,
  setup,
  environments,
}: Pick<KeptGitQuestion, "appName" | "repos" | "setup" | "environments">) {
  const items: string[] = [];
  if (repos === undefined || setup === undefined || environments === undefined) {
    return {
      prompt: `Delete ${appName} and everything it holds in Mate, including any repositories, setup files and environment records?`,
      items,
    };
  }
  if (repos.length > 0) {
    const names = listWords(repos);
    items.push(
      oneOrMany(
        repos.length,
        `Repository ${names}, with its history`,
        `Repositories ${names}, with their history`,
      ),
    );
  }
  if (setup) items.push("Setup files for Mate, Stage and Production");
  for (const { name, tier, target } of environments) {
    const place = tier === "stage" ? "Stage" : "Production";
    if (target === "git") {
      items.push(`Git ${place} ${name} and its push history`);
    } else {
      const where = target === "outside" ? "outside Zerops" : "on Zerops";
      items.push(`The record of ${place} ${where}, ${name}`);
    }
  }
  if (items.length === 0) {
    return { prompt: `Delete ${appName} and everything it holds in Mate?`, items };
  }
  return {
    prompt: `Delete ${appName} and everything it holds, including these files and records?`,
    items,
    closing:
      "This permanently deletes the project with its tasks, changes and releases in Mate. Repositories and sites elsewhere stay.",
  };
}
