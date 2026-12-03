import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";

import { ProcessSteps } from "../primitives";
import type { WorkPreviewWindow } from "../previewWindow/previewWindow.logic";
import { runVersionStartSteps } from "../RunVersionDialog.logic";

export function PreviewStatus({
  view,
  title,
  groupName,
  onStart,
  onStop,
  stopping,
}: {
  readonly view: WorkPreviewWindow["view"];
  readonly title?: string | undefined;
  readonly groupName?: string | undefined;
  readonly onStart?: (() => void) | undefined;
  readonly onStop?: ((runId: string) => void) | undefined;
  readonly stopping?: boolean | undefined;
}) {
  switch (view.kind) {
    case "target":
    case "running":
      return null;
    case "starting": {
      const { phase, stop, notice } = view;
      return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto p-6">
          <div className="flex w-full max-w-sm flex-col gap-3">
            <Text variant="heading">Starting this version</Text>
            <ProcessSteps aria-label="Version start steps" steps={runVersionStartSteps(phase)} />
            {notice === undefined ? null : (
              <Text role="status" variant="meta">
                {notice}
              </Text>
            )}
            <Button
              className="self-end"
              disabled={stop === undefined || stopping}
              onClick={stop === undefined ? undefined : () => onStop?.(stop)}
              size="sm"
              variant="secondary"
            >
              Stop
            </Button>
          </div>
        </div>
      );
    }
    case "did-not-start":
      return (
        <Failure
          action={view.start ? <Button onClick={onStart}>Start</Button> : undefined}
          cause="Did not start"
          size="page"
        >
          {view.reason}
        </Failure>
      );
    default: {
      const message = {
        opening: "Opening the draft…",
        stopped: `${title} is stopped.`,
        reading: "Reading the application's addresses…",
        "unknown-host": `This address isn't listed for ${groupName ?? "this application"}.`,
        empty: `Nothing of ${groupName ?? "this application"} runs at an address yet.`,
        unavailable: "This application isn't available.",
        "closed-address": view.kind === "closed-address" ? view.message : "",
      }[view.kind];
      return (
        <EmptyState
          action={
            view.kind === "stopped" && view.start ? (
              <Button onClick={onStart}>Start</Button>
            ) : undefined
          }
          data-preview-window-state={view.kind}
          role="status"
          size="page"
        >
          {message}
        </EmptyState>
      );
    }
  }
}
