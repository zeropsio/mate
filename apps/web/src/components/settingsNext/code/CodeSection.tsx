import { useState } from "react";

import { Section } from "~/components/ui/section";
import { GitMirrorDialog } from "~/components/zerops/GitMirrorDialog";
import { ProjectRepositories } from "~/components/zerops/github/GithubRepoRows";
import { useCompactProjectFlows } from "~/zerops/projectFlows";

export function CodeSection({
  groupId,
  projectName,
  connectReturned = null,
}: {
  readonly groupId: string;
  readonly projectName: string | undefined;
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
}) {
  const [connecting, setConnecting] = useState(connectReturned);
  const flow = useCompactProjectFlows([groupId]).flows.get(groupId);
  const repos = flow?.codeRepos ?? flow?.repos;
  const groupName = projectName ?? "this project’s code";
  return (
    <Section title="Repositories">
      <ProjectRepositories groupId={groupId} groupName={groupName} repos={repos} />
      {connecting === null ? null : (
        <GitMirrorDialog
          appId={groupId}
          appName={groupName}
          onClose={() => setConnecting(null)}
          repo={connecting.repo}
        />
      )}
    </Section>
  );
}
