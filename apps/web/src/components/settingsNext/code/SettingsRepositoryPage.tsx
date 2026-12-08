import type { GitOverviewRepository } from "@t3tools/client-runtime/zerops";
import { useNavigate, useRouter } from "@tanstack/react-router";

import { Crumbs } from "~/components/zerops/system";
import { ZeropsRepositoryBrowser } from "~/components/zerops/ZeropsRepositoryBrowser";
import { useChangeOffers } from "~/zerops/useChangeOffers";

import { repositoryLocation, type RepositoryQuery } from "../settingsNext.logic";

/**
 * A repository's page in our Git, in the column under the Code tab (rule A): the project's tabs
 * stay above it, its trail leads back to Code, and its pages keep the settings address.
 */
export function SettingsRepositoryPage({
  groupId,
  projectName,
  repo,
  query,
  repository,
  listed,
}: {
  readonly groupId: string;
  readonly projectName: string;
  readonly repo: string;
  readonly query: RepositoryQuery;
  readonly repository: GitOverviewRepository | undefined;
  readonly listed: ReadonlyArray<string> | undefined;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const offersOf = useChangeOffers();
  const toCode = () => {
    void navigate({ to: "/group/$groupId/settings", params: { groupId }, search: { tab: "code" } });
  };
  return (
    <ZeropsRepositoryBrowser
      accessReason={offersOf(groupId)?.why.read}
      allowed={offersOf(groupId)?.read}
      appId={groupId}
      appListed
      appsKnown
      hrefOf={(search) => router.buildLocation(repositoryLocation(groupId, repo, search)).href}
      key={repo}
      onBack={toCode}
      onNavigate={(search) => {
        void navigate(repositoryLocation(groupId, repo, search));
      }}
      onOpenChange={(number) => {
        void navigate({
          to: "/change/$groupId/$repository/$number",
          params: { groupId, repository: repo, number: String(number) },
        });
      }}
      project={projectName}
      query={query}
      repo={repo}
      repositories={listed}
      repository={repository}
      trail={<Crumbs trail={[{ label: "Code", onClick: toCode }, { label: repo }]} />}
    />
  );
}
