/** Mounted Git controls use the account coordinator and the official HQ's offered verdicts. */
import { hqEnvironmentOffers, hqNavigation } from "@t3tools/client-runtime/data";
import type { HqEnvironmentId } from "@t3tools/contracts";
import type { HqOffers } from "@t3tools/shared/hqOffers";
import type { HqGitReleaseCut } from "@t3tools/shared/hqRelease";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "./ZeropsAccountData";
import {
  useAccountOperationsOptional,
  type AccountOperations,
  type PressIntent,
} from "./accountOperations";
import { hqProjectIdOf } from "./hqWrites";
const NONE = Atom.make(null);

/** A press whose request id is read before it is sent, so its row can hold it at once. */
function pressed(operations: AccountOperations, intent: PressIntent) {
  return { requestId: operations.pressId(intent).requestId, sent: operations.press(intent) };
}
const NO_OFFERS = Atom.make<HqOffers | undefined>(undefined);

/** What the client can offer for this environment from the account's existing place facts. */
export function useGitEnvironmentOffers(appId: string, environmentId: string) {
  const orgId = useAccountOrgId();
  return useProjection(
    hqEnvironmentOffers,
    orgId === null ? null : { orgId, appId, environmentId },
    NO_OFFERS,
  );
}

export function useGitTargetOperations(appId: string) {
  const orgId = useAccountOrgId();
  const navigation = useProjection(hqNavigation, orgId, NONE);
  const operations = useAccountOperationsOptional();
  const hqProjectId = orgId === null ? null : hqProjectIdOf(orgId);
  const app = navigation?.structure?.apps.find((row) => row.id === appId);
  const scope = orgId === null || hqProjectId === null ? null : { orgId, appId, hqProjectId };
  const options = {
    orgId: orgId ?? "",
    unobserved: "HQ isn't answering. Check the original operation when it returns.",
  };
  return {
    orgId,
    can: app?.can,
    /**
     * Presses a remote write (`press`) without waiting for its end: `requestId`, the press's own,
     * is there at once, so the press follows it through its operation's record (`useRepoPress`),
     * and `sent` settles once its owner answered.
     */
    send:
      scope === null || operations === null
        ? undefined
        : {
            disconnect: (repo: string) =>
              pressed(operations, { kind: "disconnect-git-remote", ...scope, repo }),
            viaApp: (repo: string, repository: string, githubAppId: number) =>
              pressed(operations, {
                kind: "connect-git-remote-via-app",
                orgId: scope.orgId,
                appId,
                repo,
                repository,
                githubAppId,
              }),
            // HQ creates `account/name` through the installation's app, then connects to it.
            createViaApp: (repo: string, installationId: number, account: string, name: string) =>
              pressed(operations, {
                kind: "create-git-remote-via-app",
                orgId: scope.orgId,
                appId,
                repo,
                installationId,
                account,
                name,
              }),
          },
    actions:
      scope === null || operations === null
        ? undefined
        : {
            ...(operations.runGitCandidate === undefined
              ? {}
              : {
                  connect: (repo: string, url: string, token: string) =>
                    operations.runGitCandidate!(
                      { kind: "connect-git-remote", ...scope, repo, url },
                      token,
                    ),
                  replaceToken: (repo: string, token: string) =>
                    operations.runGitCandidate!(
                      { kind: "replace-git-remote-token", ...scope, repo },
                      token,
                    ),
                  reviewAddress: (repo: string, url: string, token: string) =>
                    operations.runGitCandidate!(
                      { kind: "probe-git-remote", ...scope, repo, url },
                      token,
                    ),
                }),
            disconnect: async (repo: string) => {
              await operations.run({ kind: "disconnect-git-remote", ...scope, repo }, options);
            },
            // `githubAppId`: the org app to go through, where the organization holds several.
            viaApp: async (repo: string, repository: string, githubAppId?: number) => {
              await operations.run(
                {
                  kind: "connect-git-remote-via-app",
                  orgId: scope.orgId,
                  appId,
                  repo,
                  repository,
                  ...(githubAppId === undefined ? {} : { githubAppId }),
                },
                options,
              );
            },
            // `ref`: the branch or tag the ask named, which HQ makes the repository's main.
            follow: async (repo: string, url: string, ref?: string) => {
              await operations.run(
                {
                  kind: "follow-github-repository",
                  orgId: scope.orgId,
                  appId,
                  repo,
                  url,
                  ...(ref === undefined ? {} : { ref }),
                },
                options,
              );
            },
            unfollow: async (repo: string) => {
              await operations.run(
                { kind: "stop-following-github-repository", orgId: scope.orgId, appId, repo },
                options,
              );
            },
            deleteRepository: async (repo: string) => {
              await operations.run(
                { kind: "delete-repository", orgId: scope.orgId, appId, repo },
                options,
              );
            },
            updateAddress: async (repo: string, url: string) => {
              await operations.run(
                { kind: "update-git-remote-address", ...scope, repo, url },
                options,
              );
            },
            removeEnvironment: async (
              environmentId: HqEnvironmentId,
              loseUnresolvedHistory?: true,
            ) => {
              await operations.run(
                {
                  kind: "remove-git-environment",
                  ...scope,
                  environmentId,
                  ...(loseUnresolvedHistory === true ? { loseUnresolvedHistory } : {}),
                },
                options,
              );
            },
            /**
             * HQ reads the release's remote branches now, for the release's `tag`; its answer
             * arrives as the app's preflight and is returned. With `cut`, HQ reviews each repository
             * at the commit a release of that selection takes there, which only this answer names
             * (`readyGitPreflight`'s `cut`).
             */
            preflight: (asked: { readonly tag: string; readonly cut?: HqGitReleaseCut }) =>
              operations.run(
                {
                  kind: "preflight-git-release",
                  ...scope,
                  tag: asked.tag,
                  ...(asked.cut === undefined ? {} : { cut: asked.cut }),
                },
                options,
              ),
            runAgain: async (environmentId: HqEnvironmentId, repo: string) => {
              await operations.run(
                { kind: "run-git-again", ...scope, environmentId, repo },
                options,
              );
            },
          },
  };
}
