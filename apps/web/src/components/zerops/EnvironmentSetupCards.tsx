import { hqOperationOf } from "@t3tools/client-runtime/data";
import { projectSetup } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { memo, useState, type ComponentProps, type ReactNode } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useOpenAddStage } from "~/zerops/placeSheet";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useOperationPresses } from "~/zerops/useOperationPresses";

import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Failure } from "../ui/failure";
import { OperationPressSaid } from "./OperationPressSaid";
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
      groupId={group.groupId}
      key={group.groupId}
      name={group.name}
      onStageLine={onStageLine?.(group.groupId) === true}
    />
  ));
}

/** One application's cards; drawn again only when its own words move, not on every page render. */
const EnvironmentSetupCard = memo(function EnvironmentSetupCard({
  groupId,
  name,
  onStageLine,
}: {
  readonly groupId: string;
  readonly name: string;
  readonly onStageLine: boolean;
}) {
  const group: SetupGroup = { groupId, name };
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
});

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
  const openAddStage = useOpenAddStage();
  const creationName = useProjection(environmentCreationNames, [operation.id], NO_CREATION_NAMES)[
    operation.id
  ];
  const nowMs = useSecondsNowMs(standing.kind === "going");
  const again = creationStartAgain(operation, creationName);
  // Its Continue and End: one press each, said and held from the account's state of it.
  const waiting = useOperationPresses(
    standing.kind === "waiting" && standing.yours && orgId !== null
      ? { kind: "continue-operation", orgId, id: standing.id, appId: group.groupId }
      : undefined,
    standing.kind !== "waiting" || orgId === null
      ? undefined
      : endOperationIntent(standing, orgId, group.groupId),
    standing.kind === "waiting" ? standing.press : undefined,
  );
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
              ...(waiting.continue === undefined ? {} : { onContinue: waiting.continue.press }),
              ...(waiting.end === undefined ? {} : { onEnd: waiting.end.press }),
            })}
        phase={operation.phase}
        standing={standing}
        startedAtMs={Date.parse(operation.acceptedAt)}
        waiting={waiting}
      />
      <OperationPressSaid presses={waiting} />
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
