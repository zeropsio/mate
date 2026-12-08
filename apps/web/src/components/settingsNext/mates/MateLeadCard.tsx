import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import type { ZeropsMenuAction } from "~/components/zerops/ZeropsProjectMenu";
import { cn } from "~/lib/utils";

import { ResourceMeters, ResourceMetersWaiting, ResourceRow } from "../ResourceMeters";
import type { MateComputerReading, MateVersionRow } from "./mateLead.logic";

const UPDATE_LABELS = {
  check: "Check for updates",
  update: "Update…",
  "retry-check": "Try again",
  "retry-update": "Try again",
} as const;

const LINE_INK = {
  muted: "text-muted-foreground",
  update: "text-update-role",
  failed: "text-status-failed-text",
} as const;

const TITLE_LINE = "[--row-head-height:--spacing(7)]";
// Each row holds one height in every state; the version line runs under the end slot.
const VERSION_ROW = `h-16 ${TITLE_LINE}`;
const UPDATE_WIDTH = "w-36";
const NO_RECOVERY: ReadonlyArray<ZeropsMenuAction> = [];

function ComputerLine({ reading }: { readonly reading: MateComputerReading }) {
  switch (reading.kind) {
    case "live":
    case "last":
      return <ResourceMeters live={reading.kind === "live"} usage={reading.usage} />;
    case "waiting":
      return <ResourceMetersWaiting label="Reading the computer" />;
    case "off":
      return (
        <span className="inline-flex items-center gap-1.5">
          <Dot hollow size="sm" /> Off
        </span>
      );
    case "unread":
      return "Not read";
    case "failed":
      return (
        <span className="inline-flex items-center gap-1.5 text-status-failed-text">
          <Dot size="sm" tone="danger" /> Couldn't read the computer
        </span>
      );
  }
}

export function MateLeadCard({
  version,
  computer,
  computerUrl,
  recovery = NO_RECOVERY,
  primary,
  onCheck,
  onUpdate,
  onRetryComputer,
}: {
  readonly version: MateVersionRow;
  readonly computer: MateComputerReading;
  readonly computerUrl?: string | undefined;
  readonly recovery?: ReadonlyArray<ZeropsMenuAction>;
  readonly primary?: "version" | "computer" | undefined;
  readonly onCheck?: () => void;
  readonly onUpdate?: (() => void) | undefined;
  readonly onRetryComputer?: () => void;
}) {
  const { press } = version;
  return (
    <Card data-mate-lead-card="">
      <Row
        className={version.compact ? "h-12" : VERSION_ROW}
        data-mate-lead-version=""
        size="sm"
        title={version.title}
        holdLine={!version.compact}
        controlStays
        lineUnderControl
        control={
          recovery.length > 0 ? (
            <span className="flex gap-2">
              {recovery.map((action) => (
                <Button
                  key={action.id}
                  aria-label={action.label}
                  disabled={action.disabled}
                  size="sm"
                  variant={action.id.startsWith("continue-") ? "primary" : "secondary"}
                  onClick={action.onSelect}
                >
                  {action.id.startsWith("continue-") ? "Continue" : "End"}
                </Button>
              ))}
            </span>
          ) : press === undefined ? undefined : (
            <Button
              className={UPDATE_WIDTH}
              data-mate-update-press=""
              disabled={version.disabled || version.busy}
              onClick={press === "check" || press === "retry-check" ? onCheck : onUpdate}
              size="sm"
              variant={
                press !== "check" && primary === "version" && !version.busy && !version.disabled
                  ? "primary"
                  : "secondary"
              }
            >
              {version.busy && <Spinner className="size-3.5" />}
              {UPDATE_LABELS[press]}
            </Button>
          )
        }
        line={
          version.line === undefined ? undefined : (
            <span
              aria-live="polite"
              className={version.tone === undefined ? undefined : LINE_INK[version.tone]}
            >
              {version.dot && <Dot className="me-1.5 align-middle" size="sm" tone="danger" />}
              {version.line}
            </span>
          )
        }
      />
      {version.compact === true ? null : (
        <ResourceRow
          control={
            computer.kind === "failed" ? (
              <Button
                size="sm"
                onClick={onRetryComputer}
                variant={primary === "computer" ? "primary" : "secondary"}
              >
                Try again
              </Button>
            ) : undefined
          }
          data-mate-lead-computer=""
          data-reading={computer.kind}
          externalHref={computer.kind === "failed" ? undefined : computerUrl}
          title="Computer"
        >
          <ComputerLine reading={computer} />
        </ResourceRow>
      )}
    </Card>
  );
}

export function MateLeadCardSkeleton() {
  return (
    <Card aria-label="Reading the Mate" data-mate-lead-card="">
      <Row
        className={VERSION_ROW}
        size="sm"
        title={<Skeleton className="h-4 w-24" />}
        line={<Skeleton className="h-3 w-16" />}
        controlStays
        control={<Skeleton className={cn("h-7", UPDATE_WIDTH)} />}
      />
      <ResourceRow title={<Skeleton className="h-4 w-20" />}>
        <ComputerLine reading={{ kind: "waiting" }} />
      </ResourceRow>
    </Card>
  );
}
