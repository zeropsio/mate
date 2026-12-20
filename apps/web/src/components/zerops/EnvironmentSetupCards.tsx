import { hqOperationOf } from "@t3tools/client-runtime/data";
import { projectSetup } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { useState, type ComponentProps, type ReactNode } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useOpenAddStage } from "~/zerops/placeSheet";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { writeTrouble } from "~/zerops/zeropsWrite";

import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Failure } from "../ui/failure";
import {
  creationStartAgain,
  environmentCreationNames,
  setupCardShown,
  setupOnItsLine,
} from "./environmentCreationCard.logic";
import { ZeropsEnvironmentCreation } from "./ZeropsEnvironmentCreation";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";

const NO_SETUP = Atom.make<ReturnType<typeof projectSetup.derive>>([]);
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
  /** Whether a running Stage's or Production's set-up is drawn on its row instead. */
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
  // Each place's own setup, side by side (`application.places`), and the deploy key's.
  const setups = useProjection(
    projectSetup,
    orgId === null ? null : { orgId, appId: group.groupId },
    NO_SETUP,
  );
  // A failed setup's card goes once dismissed here; its next start shows anew.
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  return setups.map((operation) => {
    if (dismissed.has(operation.id)) return null;
    const standing = hqOperationOf(operation, operation.kind);
    if (standing.kind === "none" || !setupCardShown(operation, standing, onStageLine)) return null;
    return (
      <ShownSetupCard
        group={group}
        key={operation.id}
        onRow={onStageLine}
        onDismiss={() => setDismissed((was) => new Set([...was, operation.id]))}
        operation={operation}
        orgId={orgId}
        standing={standing}
      />
    );
  });
}

/**
 * One setup's card (`ZeropsEnvironmentCreation`) with its Continue, End, Start again and Dismiss,
 * and what a Continue or End the person pressed could not do, under it.
 */
function ShownSetupCard({
  group,
  onDismiss,
  onRow,
  operation,
  orgId,
  standing,
}: {
  readonly group: SetupGroup;
  readonly onDismiss: () => void;
  /** Its application's rows are drawn: a stopped or failed setup is one line, its card a modal. */
  readonly onRow: boolean;
  readonly operation: ReturnType<typeof projectSetup.derive>[number];
  readonly orgId: string | null;
  readonly standing: ComponentProps<typeof ZeropsEnvironmentCreation>["standing"];
}) {
  const operations = useAccountOperations();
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
  const name =
    creationName ??
    (operation.kind === "deploy_key"
      ? `the deploy key of ${group.name}`
      : `an environment of ${group.name}`);
  const card = (
    <>
      <ZeropsEnvironmentCreation
        kind={operation.kind}
        name={name}
        nowMs={nowMs}
        onDismiss={onDismiss}
        onStartAgain={again ? () => openAddStage(group.groupId) : undefined}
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
  return onRow && setupOnItsLine(standing) ? (
    <SetupLine
      card={card}
      cause={standing.kind === "failed" ? `${name} didn’t come up` : `Setting up ${name} stopped`}
    />
  ) : (
    card
  );
}

/**
 * A stopped or failed setup where its rows are drawn: one line under them, its card with its
 * Continue, End and Start again in a modal opened from it, never a frame of its own that pushes
 * the page down (Karel, 12-20 10:52: "pokud potřebuješ detail ... půjde do modalu").
 */
function SetupLine({ card, cause }: { readonly card: ReactNode; readonly cause: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Failure
        action={
          <Button onClick={() => setOpen(true)} size="sm" variant="secondary">
            Details
          </Button>
        }
        cause={cause}
        size="line"
      />
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{cause}</DialogTitle>
          </DialogHeader>
          <DialogPanel>{card}</DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}
