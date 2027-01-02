import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { gitOverview } from "@t3tools/client-runtime/zerops";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";

import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { ZeropsRepositoryBrowser } from "~/components/zerops/ZeropsRepositoryBrowser";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { useMateNames } from "~/zerops/projectFlows";
import { useChangeOffers } from "~/zerops/useChangeOffers";

import { backToProject } from "../PageTop";
import { repositoryLocation, type RepositoryQuery } from "../settingsNext.logic";

/**
 * A repository's page in our Git, under the project (`?tab=code&repo=`): its way back is the
 * project, which lists its repositories, and its pages keep the project's address. It reads every
 * repository HQ holds for the project, its setup files among them, and the Mates' changes open on
 * this one, as our Git's own page lists them.
 */
export function SettingsRepositoryPage({
  application,
  groupId,
  projectName,
  repo,
  query,
}: {
  readonly application: Pick<ApplicationPlaces, "flow">;
  readonly groupId: string;
  readonly projectName: string;
  readonly repo: string;
  readonly query: RepositoryQuery;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const offersOf = useChangeOffers();
  const orgId = useAccountOrgId();
  const { all: repos } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  const { flow } = application;
  const mateName = useMateNames();
  const changesKnown = flow?.changesKnown === true;
  const repository = useMemo(
    () =>
      repos === undefined
        ? undefined
        : gitOverview({
            apps: [
              {
                appId: groupId,
                name: projectName,
                repositories: repos,
                changes: changesKnown ? (flow?.pullRequests ?? []) : [],
                coverage: changesKnown ? "complete" : "unread",
              },
            ],
            mateName: (projectId) => mateName.get(projectId),
          })[0]?.repositories.find(({ name }) => name === repo),
    [changesKnown, flow?.pullRequests, groupId, mateName, projectName, repo, repos],
  );
  const toProject = () => {
    void navigate({ to: "/group/$groupId/settings", params: { groupId } });
  };
  return (
    <ZeropsRepositoryBrowser
      accessReason={offersOf(groupId)?.why.read}
      allowed={offersOf(groupId)?.read}
      appId={groupId}
      appListed
      appsKnown
      back={backToProject(groupId)}
      hrefOf={(search) => router.buildLocation(repositoryLocation(groupId, repo, search)).href}
      key={repo}
      onBack={toProject}
      onNavigate={(search) => {
        void navigate(repositoryLocation(groupId, repo, search));
      }}
      onOpenChange={(number) => {
        void navigate({
          to: "/change/$groupId/$number",
          params: { groupId, number: String(number) },
        });
      }}
      project={projectName}
      query={query}
      repo={repo}
      repositories={repos?.map(({ name }) => name)}
      repository={repository}
    />
  );
}
