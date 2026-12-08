import { hqOperationOf } from "@t3tools/client-runtime/data";
import { projectSetup } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { useState, type ComponentProps } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useOpenAddStage, useOpenPutLive } from "~/zerops/placeSheet";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { writeTrouble } from "~/zerops/zeropsWrite";

import { Failure } from "../ui/failure";
import { creationStartAgain, environmentCreationNames } from "./environmentCreationCard.logic";
import { ZeropsEnvironmentCreation } from "./ZeropsEnvironmentCreation";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";

const NO_SETUP = Atom.make<ReturnType<typeof projectSetup.derive>>(null);
const NO_CREATION_NAMES = Atom.make<Readonly<Record<string, string>>>({});

/** Whom a stopped setup waits for, by the member list's name of them; mounted only for one. */
function EnvironmentWaitingWords({
  orgId,
  userId,
}: {
  readonly orgId: string;
  readonly userId: string;
}) {
  const name = useHqPersonNames(orgId)(userId);
  return `Its setup stopped: waiting for ${name ?? "the person who started it"} to continue.`;
}

interface SetupGroup {
  readonly groupId: string;
  readonly name: string;
}

/**
 * The setup card of each given application's Stage or Production being set up, or of its deploy
 * key, as HQ's navigation shows it (`project.setup`).
 */
export function EnvironmentSetupCards({
  groups,
  onStageLine,
}: {
  readonly groups: ReadonlyArray<SetupGroup>;
  /** Whether a running stage's progress is drawn on its application's Stage line instead. */
  readonly onStageLine?: ((groupId: string) => boolean) | undefined;
}) {
  return groups.map((group) => (
    <EnvironmentSetupCard
      group={group}
      key={group.groupId}
      onStageLine={onStageLine?.(group.groupId) === true}
    />
  ));
}

function EnvironmentSetupCard({
  group,
  onStageLine,
}: {
  readonly group: SetupGroup;
  readonly onStageLine: boolean;
}) {
  const orgId = useAccountOrgId();
  const operation = useProjection(
    projectSetup,
    orgId === null ? null : { orgId, appId: group.groupId },
    NO_SETUP,
  );
  // A failed setup's card goes once dismissed here; its next start shows anew.
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (operation === null || operation.id === dismissed) return null;
  const standing = hqOperationOf(operation, operation.kind);
  if (standing.kind === "none") return null;
  if (
    standing.kind === "going" &&
    operation.kind === "environment" &&
    operation.tier === "stage" &&
    onStageLine
  )
    return null;
  return (
    <ShownSetupCard
      group={group}
      key={operation.id}
      onDismiss={() => setDismissed(operation.id)}
      operation={operation}
      orgId={orgId}
      standing={standing}
    />
  );
}

/**
 * One setup's card (`ZeropsEnvironmentCreation`) with its Continue, End, Start again and Dismiss,
 * and what a Continue or End the person pressed could not do, under it.
 */
function ShownSetupCard({
  group,
  onDismiss,
  operation,
  orgId,
  standing,
}: {
  readonly group: SetupGroup;
  readonly onDismiss: () => void;
  readonly operation: NonNullable<ReturnType<typeof projectSetup.derive>>;
  readonly orgId: string | null;
  readonly standing: ComponentProps<typeof ZeropsEnvironmentCreation>["standing"];
}) {
  const operations = useAccountOperations();
  const openPutLive = useOpenPutLive();
  const openAddStage = useOpenAddStage();
  const [trouble, setTrouble] = useState<string | null>(null);
  const creationName = useProjection(environmentCreationNames, [operation.id], NO_CREATION_NAMES)[
    operation.id
  ];
  const nowMs = useSecondsNowMs(standing.kind === "going");
  const submit = (intent: Parameters<typeof operations.submit>[0]) => {
    setTrouble(null);
    void operations.submit(intent).then(({ progress, evidence }) => {
      setTrouble(writeTrouble(progress, evidence));
    });
  };
  const again = creationStartAgain(operation, creationName);
  const end =
    standing.kind !== "waiting" || orgId === null
      ? undefined
      : endOperationIntent(standing, orgId, group.groupId);
  return (
    <>
      <ZeropsEnvironmentCreation
        kind={operation.kind}
        name={
          creationName ??
          (operation.kind === "deploy_key"
            ? `the deploy key of ${group.name}`
            : `an environment of ${group.name}`)
        }
        nowMs={nowMs}
        onDismiss={onDismiss}
        onStartAgain={
          again === undefined
            ? undefined
            : again === "prod"
              ? () => openPutLive(group.groupId)
              : () => openAddStage(group.groupId)
        }
        {...(standing.kind !== "waiting" || orgId === null
          ? {}
          : {
              waitingFor: <EnvironmentWaitingWords orgId={orgId} userId={standing.continueBy} />,
              ...(standing.yours
                ? {
                    onContinue: () =>
                      submit({
                        kind: "continue-operation",
                        orgId,
                        id: standing.id,
                        appId: group.groupId,
                      }),
                  }
                : {}),
              ...(end === undefined ? {} : { onEnd: () => submit(end) }),
            })}
        phase={operation.phase}
        standing={standing}
        startedAtMs={Date.parse(operation.acceptedAt)}
      />
      {trouble === null ? null : <Failure cause={trouble} role="alert" size="line" />}
    </>
  );
}
