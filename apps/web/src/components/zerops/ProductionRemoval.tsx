import { Checkbox } from "~/components/ui/checkbox";
import {
  appEnvironments,
  hqOperationOf,
  listedProject,
  operationFailureDetails,
  operationFailureWords,
  type AppEnvironmentsRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { writeTrouble } from "~/zerops/zeropsWrite";
import { ZeropsOperationEnd } from "./ZeropsOperationEnd";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { randomUUID } from "~/lib/utils";
import { stoppedWords } from "~/zerops/stoppedWords";
import { useGitEnvironmentOffers, useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { gitDeliveryOf, type GitDelivery } from "@t3tools/client-runtime/zerops";
import type { HqOffers } from "@t3tools/shared/hqOffers";
import { hqOffer } from "@t3tools/shared/hqOffers";
import { useRef, useState } from "react";
import { Button } from "~/components/ui/button";

import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { gitRemoteLabel } from "@t3tools/client-runtime/zerops";
import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";
import { failureWords } from "@t3tools/shared/failureWords";

/** The same confirmation wherever a person removes a Git environment. */
function GitEnvironmentRemoval({
  environment,
  delivery,
  repos,
  can,
  onRemove,
  label = "Remove environment",
}: {
  readonly environment: {
    readonly name: string;
    readonly tier: "production" | "stage";
    readonly target: { readonly branch: string };
  };
  readonly delivery?: GitDelivery | undefined;
  readonly repos?: ReturnType<typeof useHqAppDetail>["repos"];
  readonly can?: HqOffers | undefined;
  readonly onRemove?: ((loseUnresolvedHistory?: true) => Promise<void>) | undefined;
  readonly label?: string;
}) {
  const [historyLoss, setHistoryLoss] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const targets = repos?.flatMap((repo) =>
    repo.remote == null
      ? []
      : [{ name: repo.name, url: repo.remote.url, viaApp: repo.remote.via === "app" }],
  );
  const targetKnown =
    environment.tier !== "production" || (targets !== undefined && targets.length > 0);
  const remove =
    onRemove !== undefined && hqOffer(can, "remove_git_environment").kind === "allowed";
  return (
    <>
      {remove ? (
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => setRemoving(true)}>
          {label}
        </Button>
      ) : null}
      {notice === undefined ? null : (
        <Failure cause={notice} className="mt-1.5" role="alert" size="line" />
      )}
      {removing ? (
        <div role="group" aria-label={`Remove ${environment.name}`} aria-busy={busy}>
          {environment.tier !== "production" ? null : (
            <>
              {targets?.map((target) => (
                <Text className="mt-1.5" render={<p />} variant="description" key={target.name}>
                  {`Removes production. ${gitRemoteLabel(target.url)} ${environment.target.branch} stays as it is; Mate stops pushing to it.`}
                </Text>
              ))}
              {targetKnown ? null : (
                <Text className="mt-1.5" render={<p />} variant="description">
                  Read the repository addresses before confirming removal.
                </Text>
              )}
              <Text className="mt-1.5" render={<p />} variant="description">
                The remote stays connected. Manage it under Repositories on this project's page.
              </Text>
            </>
          )}
          <Text className="mt-1.5" render={<p />} variant="description">
            Its push history goes with it. Removing this environment never deletes an external
            branch or undoes a push.
            {targets?.length && targets.every((target) => target.viaApp)
              ? ""
              : " The token stays valid at its host until you revoke it there."}
          </Text>
          {delivery?.standing === "unresolved" ? (
            <Text className="mt-1.5" render={<p />} variant="description">
              The last push couldn't be confirmed. Anything already sent may remain at the host.
            </Text>
          ) : null}
          {delivery === undefined || delivery.repositories.length === 0 ? (
            <Text className="mt-1.5" render={<p />} variant="description">
              External leftovers could not be confirmed
            </Text>
          ) : null}
          {delivery?.repositories.map((repo) => (
            <Text className="mt-1.5" render={<p />} variant="description" key={repo.repo}>
              {repo.repo}: {repo.confirmed?.ref ?? "External leftovers could not be confirmed"}
            </Text>
          ))}
          {delivery?.standing === "unresolved" ? (
            <div className="flex items-center gap-2">
              <Checkbox
                aria-label="Confirm unresolved history loss"
                checked={historyLoss}
                onCheckedChange={(checked) => setHistoryLoss(checked === true)}
              />{" "}
              <Text className="mt-1.5" variant="description">
                I understand that the unresolved push history will be lost.
              </Text>
            </div>
          ) : null}
          <Button
            size="sm"
            disabled={busy || !targetKnown || (delivery?.standing === "unresolved" && !historyLoss)}
            onClick={async () => {
              setBusy(true);
              try {
                await onRemove?.(historyLoss ? true : undefined);
                setRemoving(false);
              } catch (cause) {
                setNotice(
                  stoppedWords(
                    cause,
                    "HQ couldn't confirm removal. Check its outcome before trying again.",
                  ),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Removing…" : "Confirm removal"}
          </Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setRemoving(false)}>
            Cancel
          </Button>
        </div>
      ) : null}
    </>
  );
}

const UNTOLD = Atom.make<AppEnvironmentsRead>({
  environments: undefined,
  unread: [],
  jobsWhole: false,
});

/** Menu and Settings read the same authoritative environment and its removal verdict. */
export function ProductionRemoval({
  appId,
  environmentId,
}: {
  readonly appId: string;
  readonly environmentId: string;
}) {
  const orgId = useAccountOrgId();
  const read = useProjection(appEnvironments, orgId === null ? null : { orgId, appId }, UNTOLD);
  const environment = read.environments?.find((row) => row.id === environmentId);
  if (environment === undefined || environment.tier !== "production") return null;
  return environment.target.kind === "git" ? (
    <GitProductionRemoval appId={appId} environment={environment} />
  ) : (
    <ZeropsProductionRemoval appId={appId} environment={environment} />
  );
}

type ProductionEnvironment = NonNullable<AppEnvironmentsRead["environments"]>[number];
function GitProductionRemoval({
  appId,
  environment,
}: {
  readonly appId: string;
  readonly environment: ProductionEnvironment;
}) {
  const detail = useHqAppDetail(appId);
  const operations = useGitTargetOperations(appId);
  const can = useGitEnvironmentOffers(appId, environment.id);
  if (environment.target.kind !== "git") return null;
  return (
    <GitEnvironmentRemoval
      environment={{ ...environment, target: environment.target }}
      delivery={gitDeliveryOf(environment, { repos: detail.repos, releases: detail.releases })}
      repos={detail.repos}
      can={can}
      label="Remove production"
      onRemove={
        operations.actions === undefined
          ? undefined
          : (loseUnresolvedHistory) =>
              operations.actions!.removeEnvironment(environment.id, loseUnresolvedHistory)
      }
    />
  );
}

const NO_PROJECT = Atom.make(null);

/** Whom a stopped removal waits for, by the member list's name of them; mounted only for one. */
function RemovalWaitingWords({
  orgId,
  userId,
}: {
  readonly orgId: string;
  readonly userId: string;
}) {
  const name = useHqPersonNames(orgId)(userId);
  return `Removing stopped: waiting for ${name ?? "the person who started it"}`;
}

/**
 * A production's Remove: one start at HQ (`start-production-removal`) on the person's access
 * token, carrying the fate they reviewed (`deleteProjectOnRemoval`: its project goes too). HQ
 * retires its deploy token and lets go of it — deleting its project for that fate — as its
 * operation, which the row shows on every device from navigation (`hqOperationOf`): going, stopped
 * for its maker's Continue, or failed with Zerops' code and Remove again. The press awaits only the
 * start; a press again after an answer that did not come sends the same id with the same body.
 */
function ZeropsProductionRemoval({
  appId,
  environment,
}: {
  readonly appId: string;
  readonly environment: ProductionEnvironment;
}) {
  const orgId = useAccountOrgId();
  const target = environment.target;
  const project = useProjection(
    listedProject,
    orgId === null || target.kind !== "zerops" ? null : { orgId, projectId: target.projectId },
    NO_PROJECT,
  );
  const operations = useAccountOperationsOptional();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  // One id per start this row makes, sent again with the same body (HQ answers it again) until HQ
  // shows the removal failed: that ended whatever start it took, so Remove after it starts anew.
  const starts = useRef(new Map<string, string>());
  const can = useGitEnvironmentOffers(appId, environment.id);
  const allowed = hqOffer(can, "remove_production").kind === "allowed";
  if (operations === null || orgId === null || target.kind !== "zerops") return null;
  const removal = hqOperationOf(environment.operation, "production_removal");
  const details = removal.kind === "failed" ? operationFailureDetails(removal.failure) : null;
  const submit = async (intent: Parameters<typeof operations.submit>[0]) => {
    setBusy(true);
    setNotice(undefined);
    try {
      const { progress, evidence } = await operations.submit(intent);
      const trouble = writeTrouble(progress, evidence);
      if (trouble !== null) throw new Error(trouble);
      return true;
    } catch (cause) {
      setNotice(failureWords(cause, String(cause)));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const said =
    notice === undefined ? null : (
      <Failure cause={notice} className="mt-1.5" role="alert" size="line" />
    );
  if (removal.kind === "going")
    return (
      <Text
        className="mt-1.5"
        render={<p />}
        variant="description"
        data-zerops-surface="production-removal-going"
      >
        Removing production…
      </Text>
    );
  if (removal.kind === "waiting") {
    const end = endOperationIntent(removal, orgId, appId);
    return (
      <>
        <Text
          className="mt-1.5"
          render={<p />}
          variant="description"
          data-zerops-surface="production-removal-waiting"
        >
          <RemovalWaitingWords orgId={orgId} userId={removal.continueBy} />
        </Text>
        {removal.yours ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              void submit({ kind: "continue-operation", orgId, id: removal.id, appId });
            }}
          >
            {removal.press}
          </Button>
        ) : null}
        {end === undefined ? null : (
          <ZeropsOperationEnd
            disabled={busy}
            kind="production_removal"
            name={environment.name}
            onEnd={() => {
              void submit(end);
            }}
          />
        )}
        {said}
      </>
    );
  }
  if (!allowed) return null;
  const deleteProject = environment.deleteProjectOnRemoval === true;
  const attempt = `${target.projectId}:${String(deleteProject)}`;
  const showRemoval = removal.kind !== "failed" || removal.again === true;
  return (
    <>
      {removal.kind === "failed" ? (
        <div className="w-full min-w-0">
          <Failure
            cause={`Production was not removed · ${operationFailureWords(removal.failure, "production_removal")}`}
            className="mt-1.5"
            data-zerops-surface="production-removal-failed"
            details={details ?? undefined}
            size="line"
          />
        </div>
      ) : null}
      {showRemoval ? (
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => setConfirming(true)}>
          Remove production
        </Button>
      ) : null}
      {said}
      {!showRemoval || !confirming ? null : (
        <div role="group" aria-label={`Remove ${environment.name}`} aria-busy={busy}>
          <Text className="mt-1.5" render={<p />} variant="description">
            {project === null
              ? "Read the project name before confirming removal."
              : deleteProject
                ? `Removes production and deletes the Zerops project ${project.name} with its services and data.`
                : `Removes production. The Zerops project ${project.name} stays as it is; Mate stops releasing to it.`}
          </Text>
          <Button
            size="sm"
            disabled={busy || project === null}
            onClick={async () => {
              const id =
                (removal.kind === "failed" ? undefined : starts.current.get(attempt)) ??
                randomUUID();
              starts.current.set(attempt, id);
              const started = await submit({
                kind: "start-production-removal",
                orgId,
                appId,
                projectId: target.projectId,
                id,
                deleteProject,
              });
              if (started) setConfirming(false);
            }}
          >
            {busy ? "Removing…" : "Confirm removal"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setConfirming(false)}
          >
            Cancel
          </Button>
        </div>
      )}
    </>
  );
}
