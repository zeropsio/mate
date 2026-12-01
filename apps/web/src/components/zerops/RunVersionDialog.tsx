import {
  runVersionOffer,
  versionRunLabel,
  type AppAddress,
  type RunDialog,
  type RunVersionLabel,
  type RunWarning,
} from "@t3tools/client-runtime/zerops";
import type { ZeropsVersionRun } from "@t3tools/contracts";
import { Link, useParams } from "@tanstack/react-router";
import { ExternalLinkIcon } from "lucide-react";
import { use } from "react";

import { Button, type ButtonSize } from "~/components/ui/button";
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
import { resolveThreadRouteRef } from "~/threadRoutes";
import { OpenInMatePanelContext } from "~/zerops/openInMatePanel";
import { previewWindowLocation } from "./previewWindow/previewWindow.logic";
import { ProcessSteps } from "./primitives";
import {
  fullRunOffer,
  runVersionStartSteps,
  type RunVersionHolderReads,
} from "./RunVersionDialog.logic";

export function RunVersionOpen({
  address,
  groupId,
  projectId,
  size = "md",
  onOpenPanel,
}: {
  readonly address: AppAddress;
  readonly groupId: string;
  readonly projectId: string;
  readonly size?: ButtonSize;
  readonly onOpenPanel?: (() => void) | undefined;
}) {
  const thread = useParams({
    strict: false,
    shouldThrow: false,
    select: resolveThreadRouteRef,
  });
  const openInPanel = use(OpenInMatePanelContext);
  const open =
    thread == null || openInPanel === null
      ? undefined
      : () => {
          onOpenPanel?.();
          openInPanel([projectId], address.part ?? address.host, address.url);
        };
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <Button
        onClick={open}
        render={
          open === undefined ? (
            <Link
              {...previewWindowLocation(groupId, address.host)}
              rel="noreferrer"
              target="_blank"
            />
          ) : undefined
        }
        size={size}
        title={address.host}
        variant="secondary"
      >
        Open
      </Button>
      <Button
        aria-label={`Open ${address.host} in a new tab`}
        render={<a href={address.url} rel="noreferrer" target="_blank" />}
        size={size}
        variant="ghost"
      >
        <ExternalLinkIcon aria-hidden="true" />
      </Button>
    </span>
  );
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
  readonly groupId: string;
  readonly projectId: string;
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
  groupId,
  projectId,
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
    version,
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
          <ProcessSteps aria-label="Version start steps" steps={runVersionStartSteps(run?.phase)} />
          {run === undefined ? (
            <DialogDescription>
              {state.uncertain ?? `Waiting for ${mateName} to start the version.`}
            </DialogDescription>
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
      title = active?.line.join(" · ") ?? "Running";
      body = active?.addresses.map((address) => (
        <Row
          key={address.key}
          title={address.host}
          control={
            <RunVersionOpen
              address={address}
              groupId={groupId}
              projectId={projectId}
              onOpenPanel={onClose}
              size="sm"
            />
          }
          controlStays
          size="sm"
        />
      ));
      actions =
        stop == null ? null : (
          <Button onClick={() => onStop?.(stop)} variant="destructive">
            Stop it
          </Button>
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
