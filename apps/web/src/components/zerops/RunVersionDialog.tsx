import {
  RUN_PHASES,
  runVersionOffer,
  type AcceptedRunVersion,
  type RunDialog,
  type RunPhase,
  type RunWarning,
} from "@t3tools/client-runtime/zerops";
import type { ZeropsVersionRun } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { ProcessSteps, type ProcessStep } from "./primitives";
import { fullRunOffer, type RunVersionHolderReads } from "./RunVersionDialog.logic";

export type RunVersionLabel = Pick<AcceptedRunVersion, "title" | "acceptedAt">;
const runDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export function versionRunLabel(version: RunVersionLabel) {
  return `${version.title} as accepted ${runDate.format(new Date(version.acceptedAt))}`;
}

const PHASE_WORDS: Record<RunPhase, string> = {
  place: "Getting a place",
  checkout: "Checking out",
  install: "Installing",
  start: "Starting",
};

function stepsOf(phase: RunPhase): ReadonlyArray<ProcessStep> {
  const current = RUN_PHASES.indexOf(phase);
  return RUN_PHASES.map((id, index) => ({
    id,
    label: PHASE_WORDS[id],
    state: index < current ? "done" : index === current ? "running" : "queued",
    stateLabel: index < current ? "Done" : index === current ? "Running" : "Waiting",
  }));
}

function warningWords(warning: RunWarning, mate: string) {
  switch (warning.kind) {
    case "today":
      return "It runs against today's data and vault values.";
    case "later":
      return warning.count === 1
        ? "One version was accepted after it. It may have changed the database's tables."
        : `${warning.count} versions were accepted after it. They may have changed the database's tables.`;
    case "service-changed": {
      const type = ({ type, version }: typeof warning.then) =>
        version === undefined ? type : `${type} ${version}`;
      return `${warning.then.name} was ${type(warning.then)} then and is ${type(warning.now)} now.`;
    }
    case "service-added":
      return `${warning.service.name} did not exist then.`;
    case "service-removed":
      return `${warning.service.name} existed then and is gone.`;
    case "vault":
      return warning.count === 1
        ? "One vault value was added, changed or removed since."
        : `${warning.count} vault values were added, changed or removed since.`;
    case "dependencies":
      return `Its dependencies differ from today's. ${mate} installs them for this run first.`;
  }
}

export interface RunVersionDialogProps {
  readonly state: Exclude<RunDialog, { kind: "closed" }>;
  readonly version: RunVersionLabel;
  readonly mateName: string;
  readonly warnings: ReadonlyArray<RunWarning>;
  readonly runs: ReadonlyArray<ZeropsVersionRun>;
  readonly holderReads?: RunVersionHolderReads | undefined;
  readonly replacement?: string | undefined;
  readonly ownerId?: string | undefined;
  readonly stopFailure?: string | undefined;
  readonly onRun?: () => void;
  readonly onStop?: (runId: string) => void;
  readonly onAgain?: () => void;
  readonly onClose?: () => void;
}

export function RunVersionDialog({
  state,
  version,
  mateName,
  warnings,
  runs,
  holderReads,
  replacement,
  ownerId,
  stopFailure,
  onRun,
  onStop,
  onAgain,
  onClose,
}: RunVersionDialogProps) {
  const label = versionRunLabel({ ...version, title: `“${version.title}”` });
  const run =
    state.kind === "starting" || state.kind === "running"
      ? runs.find(({ id }) => id === state.runId)
      : undefined;
  const offer = runVersionOffer({
    owner: ownerId !== undefined,
    supported: true,
    accepted: true,
    run,
  });
  const active = offer?.kind === "active" ? offer : undefined;
  const stop = active?.stop;
  let title;
  let body;
  let actions;
  switch (state.kind) {
    case "confirm":
      title = `Run ${label}?`;
      body = (
        <div className="space-y-2">
          {replacement === undefined ? null : (
            <DialogDescription>This stops {replacement}.</DialogDescription>
          )}
          {warnings.map((warning) => (
            <DialogDescription key={warningWords(warning, mateName)}>
              {warningWords(warning, mateName)}
            </DialogDescription>
          ))}
        </div>
      );
      actions = (
        <>
          <Button onClick={onClose} variant="secondary">
            Cancel
          </Button>
          <Button disabled={state.check === undefined} onClick={onRun}>
            Run it
          </Button>
        </>
      );
      break;
    case "starting":
      title = `Starting ${label}`;
      body = (
        <>
          <ProcessSteps aria-label="Version start steps" steps={stepsOf(run?.phase ?? "place")} />
          {run === undefined && state.uncertain !== undefined ? (
            <DialogDescription>{state.uncertain}</DialogDescription>
          ) : null}
        </>
      );
      actions = (
        <Button
          disabled={stop == null}
          onClick={() => {
            if (stop != null) onStop?.(stop);
          }}
          variant="secondary"
        >
          Stop it
        </Button>
      );
      break;
    case "running":
      title = `Running ${label}`;
      body = <DialogDescription>Temporary address</DialogDescription>;
      actions = (
        <>
          {active?.addresses.map((address) => (
            <Button key={address} render={<a href={address} rel="noreferrer" target="_blank" />}>
              Open
            </Button>
          ))}
          {stop == null ? null : (
            <Button onClick={() => onStop?.(stop)} variant="destructive">
              Stop it
            </Button>
          )}
        </>
      );
      break;
    case "failed":
      title = "Did not start";
      body = (
        <DialogDescription>
          {state.missingTree ? "This version's code is no longer available." : state.reason}
        </DialogDescription>
      );
      actions = (
        <>
          <Button onClick={onClose} variant="secondary">
            Close
          </Button>
          <Button onClick={onAgain}>Run it again</Button>
        </>
      );
      break;
    case "full": {
      const full = fullRunOffer(state, mateName, ownerId, runs, holderReads);
      title = state.placeFreed ? "A place was freed" : `${mateName} has no free place to run it`;
      body =
        full.rows.length === 0 ? null : (
          <>
            <DialogDescription>These hold one.</DialogDescription>
            <ul className="space-y-1" aria-label="Places in use">
              {full.rows.map(({ key, label, heldBy, stop }) => (
                <li key={key}>
                  <Row
                    size="sm"
                    title={
                      <RealName>
                        {label.kind === "title" ? label.title : `${label.mateName}'s unsaved work`}
                      </RealName>
                    }
                    line={
                      heldBy === undefined ? undefined : heldBy.kind === "viewer" ? (
                        "Yours"
                      ) : (
                        <RealName>{`${heldBy.name ?? "A colleague"}'s`}</RealName>
                      )
                    }
                    control={
                      stop === undefined ? undefined : (
                        <Button size="sm" variant="secondary" onClick={() => onStop?.(stop)}>
                          Stop it
                        </Button>
                      )
                    }
                    controlStays
                  />
                </li>
              ))}
            </ul>
          </>
        );
      actions = full.footer.map((press) =>
        press === "close" ? (
          <Button key={press} onClick={onClose} variant="secondary">
            Close
          </Button>
        ) : (
          <Button key={press} onClick={onAgain}>
            Run it again
          </Button>
        ),
      );
      break;
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose?.();
      }}
    >
      <DialogPopup
        placement="center"
        showCloseButton={state.kind === "starting" || state.kind === "running"}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {body}
          {stopFailure === undefined ? null : (
            <Text variant="error" render={<p role="status" />}>
              {stopFailure}
            </Text>
          )}
        </DialogPanel>
        <DialogFooter>{actions}</DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
