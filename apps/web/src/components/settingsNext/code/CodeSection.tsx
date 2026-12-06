import type { CanonicalProjectFlow } from "@t3tools/client-runtime/data";
import { useState } from "react";

import { Section } from "~/components/ui/section";
import { GitMirrorDialog } from "~/components/zerops/GitMirrorDialog";
import { ProjectRepositories } from "~/components/zerops/github/GithubRepoRows";

export function CodeSection({
  groupId,
  projectName,
  repos,
  connectReturned = null,
}: {
  readonly groupId: string;
  readonly projectName: string | undefined;
  readonly repos: CanonicalProjectFlow["codeRepos"];
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
}) {
  const [connecting, setConnecting] = useState(connectReturned);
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
