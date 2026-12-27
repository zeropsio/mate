import { ArrowUpRightIcon } from "lucide-react";
import { Fragment } from "react";
import {
  gitCiLine,
  gitRemoteExpiry,
  gitWhereLine,
  type GitDelivery,
  type GitRepositoryDelivery,
} from "@t3tools/client-runtime/zerops";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import type { HqEnvironmentTarget } from "@t3tools/shared/hqEnvironment";
import { gitTokenGuide } from "@t3tools/shared/gitTokenGuide";

import { InlineButton } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useNowMs } from "~/zerops/useNowMs";
import { Text } from "~/components/ui/text";

type GitTarget = Extract<HqEnvironmentTarget, { readonly kind: "git" }>;

/** A confirmed receipt is the only authority for a host commit link. */
/** The pushed commit on its host, after its line; nothing where the host's commit pages aren't known. */
function GitCommitLink({ remote, sha }: { readonly remote: string; readonly sha: string }) {
  const url = remote.replace(/\.git\/?$/u, "").replace(/\/$/u, "");
  const guide = gitTokenGuide(remote, "");
  if (guide.kind !== "guide" || guide.host === "unknown") return null;
  const path = guide.host === "gitlab" ? "/-/commit/" : "/commit/";
  return (
    <>
      {" · "}
      <InlineButton render={<a href={`${url}${path}${sha}`} rel="noreferrer" target="_blank" />}>
        Open {new URL(remote).host}
        <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
    </>
  );
}

/** The origin's CI for a repository's last push, as HQ last wrote it on the push record. */
function GitCiStatus({ repo }: { readonly repo: GitRepositoryDelivery }) {
  const line = gitCiLine(repo);
  if (line === undefined) return null;
  return (
    <Text className="mt-1.5" render={<p />} variant="description" data-git-ci>
      {line.words}
      {line.failed.length === 0 ? null : ": "}
      {line.failed.map((check, index) => (
        <Fragment key={check.name}>
          {index === 0 ? null : ", "}
          {check.url === null ? (
            check.name
          ) : (
            <InlineButton render={<a href={check.url} rel="noreferrer" target="_blank" />}>
              {check.name}
              <ArrowUpRightIcon aria-hidden="true" />
            </InlineButton>
          )}
        </Fragment>
      ))}
      {line.notes.map((note) => ` · ${note}`).join("")}
    </Text>
  );
}

export function GitDeliveryStatus({
  environment,
  delivery,
  repos,
  now: at,
  showDestination = true,
  showExpiry = true,
}: {
  readonly environment: { readonly target: GitTarget; readonly tier: "stage" | "production" };
  readonly delivery?: GitDelivery | undefined;
  readonly repos?: ReadonlyArray<RepoListEntry> | undefined;
  readonly now?: number;
  readonly showDestination?: boolean;
  readonly showExpiry?: boolean;
}) {
  const clock = useNowMs();
  const now = at ?? clock;
  const connected = repos?.filter(
    (repo) =>
      repo.remote != null &&
      (delivery === undefined || delivery.remotes.some((remote) => remote.repo === repo.name)),
  );
  return (
    <div data-zerops-surface="git-delivery-status" data-standing={delivery?.standing ?? "checking"}>
      <p className="text-body leading-5.5 text-pretty">
        {delivery?.line ?? "Checking what was pushed…"}
      </p>
      {!showDestination ? null : connected === undefined || connected.length === 0 ? (
        <Text className="mt-1.5" render={<p />} variant="description">
          {gitWhereLine(environment.tier, environment.target)}
          {showExpiry ? " · Expiry not reported" : null}
        </Text>
      ) : (
        connected.map((repo) => (
          <Text className="mt-1.5" render={<p />} variant="description" key={repo.name}>
            <Tooltip>
              <TooltipTrigger render={<span tabIndex={0} />}>
                {gitWhereLine(environment.tier, environment.target, repo.remote!.url)}
              </TooltipTrigger>
              <TooltipPopup variant="rich">
                Mate pushes here. What that repository does with a push is up to how it is set up.
              </TooltipPopup>
            </Tooltip>
            {!showExpiry || gitRemoteExpiry(repo.remote!, now) === undefined ? null : (
              <> · {gitRemoteExpiry(repo.remote!, now)}</>
            )}
          </Text>
        ))
      )}
      {delivery?.previousVersion === undefined ? null : (
        <Text className="mt-1.5" render={<p />} variant="description">
          Previous hand-over: {delivery.previousVersion}
        </Text>
      )}
      {delivery?.repositories.map((repo) => (
        <Fragment key={repo.repo}>
          <Text className="mt-1.5" render={<p />} variant="description">
            {repo.repo} · {repo.sha.slice(0, 7)} ·{" "}
            {repo.confirmed === undefined ? (repo.reason ?? repo.state) : "Pushed"}
            {repo.confirmed === undefined ? null : (
              <GitCommitLink remote={repo.confirmed.remote.url} sha={repo.confirmed.after} />
            )}
          </Text>
          <GitCiStatus repo={repo} />
        </Fragment>
      ))}
      {delivery?.nextAction ? (
        <Text className="mt-1.5" render={<p />} variant="description">
          {delivery.nextActor === "hq" ? "Mate: " : ""}
          {delivery.nextAction}
        </Text>
      ) : null}
    </div>
  );
}
