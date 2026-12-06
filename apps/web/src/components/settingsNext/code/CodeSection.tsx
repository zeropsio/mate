import type { CanonicalProjectFlow } from "@t3tools/client-runtime/data";

import { Section } from "~/components/ui/section";
import { ProjectRepositories } from "~/components/zerops/github/GithubRepoRows";

export function CodeSection({
  groupId,
  groupName,
  repos,
}: {
  readonly groupId: string;
  readonly groupName: string;
  readonly repos: CanonicalProjectFlow["codeRepos"];
}) {
  return (
    <Section title="Repositories">
      <ProjectRepositories groupId={groupId} groupName={groupName} repos={repos} />
    </Section>
  );
}
