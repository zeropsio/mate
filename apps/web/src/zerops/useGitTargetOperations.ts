/** Mounted Git controls use the account coordinator and the official HQ's offered verdicts. */
import {
  hqEnvironmentOffers,
  hqNavigation,
  OperationStopped,
  STREAM_POLICY,
} from "@t3tools/client-runtime/data";
import type { HqEnvironmentId } from "@t3tools/contracts";
import {
  HQ_FOLLOW_VERB,
  HQ_REMOTE_WRITE_VERB,
  type HqOffers,
  type HqOfferState,
  hqOffer,
} from "@t3tools/shared/hqOffers";
import { seenRemote, type ShownRemote } from "@t3tools/shared/hqGitTargets";
import type { ShownRepo } from "@t3tools/client-runtime/zerops/repoState";
import { Atom } from "effect/reactivity";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "./ZeropsAccountData";
import {
  useAccountOperationsOptional,
  type AccountOperations,
  type PressIntent,
} from "./accountOperations";
import { hqWritesOf } from "./hqWrites";
import { mirrorAuthorityLine } from "./gitAuthority";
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

/** HQ's verdict on mounting, drawn per state: a yes only once its operations can be sent, a no only
 * when HQ refused, and not known yet while it is unread or unreadable. */
function mountableOf(offer: HqOfferState, canSend: boolean): boolean | undefined {
  switch (offer.kind) {
    case "allowed":
      return canSend ? true : undefined;
    case "refused":
      return false;
    case "unknown":
    case "unreadable":
      return undefined;
  }
}

export function useGitTargetOperations(appId: string) {
  const orgId = useAccountOrgId();
  const navigation = useProjection(hqNavigation, orgId, NONE);
  const operations = useAccountOperationsOptional();
  const account = useAccountDataOptional();
  const app = navigation?.structure?.apps.find((row) => row.id === appId);
  const scope = orgId === null || hqWritesOf(orgId) === null ? null : { orgId, appId };
  const options = {
    orgId: orgId ?? "",
    unobserved: "No answer. This may have gone through, so check before trying again.",
  };
  return {
    orgId,
    can: app?.can,
    /** Who may connect it to GitHub, for a person HQ does not let (`mirrorAuthorityLine`); null for one it does. */
    authority: mirrorAuthorityLine(hqOffer(app?.can, HQ_REMOTE_WRITE_VERB)),
    /** Whether the person connects a repository to GitHub here; undefined while that is not known. */
    connects: mountableOf(
      hqOffer(app?.can, HQ_REMOTE_WRITE_VERB),
      scope !== null && operations !== null,
    ),
    /** Whether HQ lets the person bring a GitHub repository's code into Mate (`actions.follow`). */
    keeps: hqOffer(app?.can, HQ_FOLLOW_VERB).kind !== "refused",
    /**
     * Presses a remote write (`press`) without waiting for its end: `requestId`, the press's own,
     * is there at once, so the press follows it through its operation's record (`useRepoPress`),
     * and `sent` settles once its owner answered.
     */
    send:
      scope === null || operations === null
        ? undefined
        : {
            disconnect: (shown: ShownRepo) =>
              pressed(operations, {
                kind: "disconnect-git-remote",
                ...scope,
                repo: shown.name,
                ...seenRemote(shown.remote),
              }),
            /** `keptAt`: when the connection the page showed was kept, `null` for none. */
            viaApp: (
              repo: string,
              repository: string,
              githubAppId: number,
              keptAt: string | null,
            ) =>
              pressed(operations, (id) => ({
                kind: "connect-git-remote-via-app",
                orgId: scope.orgId,
                appId,
                id,
                repo,
                repository,
                githubAppId,
                keptAt,
              })),
            // HQ creates `account/name` through the installation's app, then connects to it.
            createViaApp: (repo: string, installationId: number, account: string, name: string) =>
              pressed(operations, (id) => ({
                kind: "create-git-remote-via-app",
                orgId: scope.orgId,
                appId,
                id,
                repo,
                installationId,
                account,
                name,
              })),
          },
    actions:
      scope === null || operations === null
        ? undefined
        : {
            ...(operations.runGitCandidate === undefined
              ? {}
              : {
                  /** `shown`: the connection the page showed, `null` for none. */
                  connect: (repo: string, url: string, token: string, shown: ShownRemote | null) =>
                    operations.runGitCandidate!(
                      { kind: "connect-git-remote", ...scope, repo, url, ...seenRemote(shown) },
                      token,
                    ),
                  replaceToken: (shown: ShownRepo, token: string) =>
                    operations.runGitCandidate!(
                      {
                        kind: "replace-git-remote-token",
                        ...scope,
                        repo: shown.name,
                        ...seenRemote(shown.remote),
                      },
                      token,
                    ),
                }),
            // `ref`: the branch or tag the ask named, which HQ makes each repository's main.
            // Resolves once HQ's record shows the start: HQ carries it on without this tab, and a
            // press after a lost answer goes under the same id.
            follow: async (repos: ReadonlyArray<string>, url: string, ref?: string) => {
              const start = (id: string) =>
                ({
                  kind: "follow-github-repository",
                  orgId: scope.orgId,
                  appId,
                  id,
                  repos,
                  url,
                  ...(ref === undefined ? {} : { ref }),
                }) as const;
              const { requestId } = operations.pressId(start);
              await operations.run(start(requestId), { ...options, requestId });
            },
            // HQ asks GitHub again now, after the person fixed what GitHub refused there.
            check: async (repo: string, basis?: string) => {
              try {
                await operations.run(
                  {
                    kind: "check-github-repository",
                    ...scope,
                    repo,
                    ...(basis === undefined ? {} : { basis }),
                  },
                  options,
                );
              } catch (cause) {
                if (
                  basis !== undefined &&
                  (!(cause instanceof OperationStopped) || cause.code === "repository_changed")
                ) {
                  await account?.readAfresh(
                    { family: "hqAppDetail", ownerId: appId },
                    { within: STREAM_POLICY.baselineTimeoutMs },
                  );
                }
                throw cause;
              }
            },
            unfollow: async (shown: ShownRepo) => {
              await operations.run(
                {
                  kind: "stop-following-github-repository",
                  orgId: scope.orgId,
                  appId,
                  repo: shown.name,
                  seen: shown.follows ?? "",
                },
                options,
              );
            },
            // A row from before HQ said `createdAt` names no repository, so HQ deletes none.
            deleteRepository: async (shown: ShownRepo) => {
              await operations.run(
                {
                  kind: "delete-repository",
                  orgId: scope.orgId,
                  appId,
                  repo: shown.name,
                  seen: shown.createdAt ?? "",
                },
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
             * arrives as the app's preflight and is returned.
             */
            preflight: (asked: { readonly tag: string }) =>
              operations.run(
                {
                  kind: "preflight-git-release",
                  ...scope,
                  tag: asked.tag,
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
