import { gitCiLine, gitWhereLine } from "../../../zerops/gitDelivery.ts";
import type { ProjectionReads } from "../../store.ts";
import { projectFlow } from "../projectFlow.ts";
import type { GitProductionKey, GitProductionRead } from "./index.ts";

/** How the last push stands in one repository: HQ's line with its next step, then CI's. */
function standsOf(
  git: NonNullable<GitStop["git"]>,
  repo: NonNullable<GitStop["git"]>["repositories"][number],
): string | undefined {
  const ci = gitCiLine(repo);
  const parts = [
    ...(git.standing === "not-released" ? [] : [git.line, git.nextAction]),
    ci === undefined
      ? ""
      : [ci.words, ci.failed.map(({ name }) => name).join(", ")]
          .filter((part) => part !== "")
          .join(": "),
  ];
  return parts.filter((part) => part !== "").join(" · ") || undefined;
}

type GitStop = NonNullable<ReturnType<typeof projectFlow.derive>>["environments"][number];

/** `gitProduction`'s answer, from the application's flow. */
export function gitProductionOf(
  read: ProjectionReads,
  { environmentId, ...key }: GitProductionKey,
): GitProductionRead | undefined {
  const flow = read.derived(projectFlow, key);
  const stop = flow?.environments.find(({ id }) => id === environmentId);
  if (flow === undefined || stop?.target.kind !== "git") return undefined;
  const { git, target } = stop;
  const makers = new Map(flow.merged.map((change) => [change.number, change.mateProjectId]));
  return {
    repositories: (git?.repositories ?? []).map((repo) => ({
      repo: repo.repo,
      goes: gitWhereLine(
        "production",
        target,
        git?.remotes.find((entry) => entry.repo === repo.repo)?.url,
      ),
      stands: git === undefined ? undefined : standsOf(git, repo),
    })),
    releases: flow.releases.map((release) => ({
      release,
      makers: release.history?.changes.map(({ number }) => ({
        mateProjectId: makers.get(number),
      })),
    })),
    releasesRead: flow.releasesRead,
    standing: flow.productionRelease,
  };
}
