import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Meter } from "~/components/ui/meter";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { ZeropsMenuAction } from "~/components/zerops/ZeropsProjectMenu";
import { cn } from "~/lib/utils";

import { computerMeter, type MateComputerReading, type MateVersionRow } from "./mateLead.logic";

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
const COMPUTER_ROW = `h-18 ${TITLE_LINE}`;
const UPDATE_WIDTH = "w-36";
const METRIC_GRID =
  "grid min-w-0 max-w-[35rem] grid-cols-[repeat(3,auto)] gap-2 sm:grid-cols-3 sm:gap-4";
const NO_RECOVERY: ReadonlyArray<ZeropsMenuAction> = [];
const METRICS = [
  { label: "CPU", key: "cores", units: "" },
  { label: "RAM", key: "memoryGb", units: " GB" },
  { label: "Disk", key: "diskGb", units: " GB" },
] as const;

function ComputerLine({ reading }: { readonly reading: MateComputerReading }) {
  switch (reading.kind) {
    case "live":
    case "last":
      return (
        <div className={METRIC_GRID}>
          {METRICS.map(({ label, key, units }) => {
            const meter = computerMeter(reading.usage[key]);
            return (
              <div className="flex min-w-0 flex-col gap-1" key={key}>
                <span className="whitespace-nowrap">
                  {label}{" "}
                  <span className={reading.kind === "live" ? "text-foreground" : undefined}>
                    {meter.used}
                  </span>
                  {` / ${meter.limit}${units}`}
                </span>
                <Meter
                  className="h-0.5"
                  tone={reading.kind === "last" ? "neutral" : meter.tone}
                  value={meter.fraction}
                />
              </div>
            );
          })}
        </div>
      );
    case "waiting":
      return (
        <span aria-label="Reading the computer" className={METRIC_GRID}>
          {METRICS.map(({ key }) => (
            <Skeleton className="h-3 w-4/5" key={key} />
          ))}
        </span>
      );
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
  const computerRow = {
    className: COMPUTER_ROW,
    "data-mate-lead-computer": "",
    "data-reading": computer.kind,
    size: "sm",
    title: "Computer",
    reading: (
      <Text render={<div />} variant="meta">
        <ComputerLine reading={computer} />
      </Text>
    ),
  } as const;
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
      {version.compact === true ? null : computer.kind !== "failed" && computerUrl !== undefined ? (
        <Row {...computerRow} externalHref={computerUrl} />
      ) : (
        <Row
          {...computerRow}
          controlStays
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
        />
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
      <Row
        className={COMPUTER_ROW}
        size="sm"
        title={<Skeleton className="h-4 w-20" />}
        reading={<ComputerLine reading={{ kind: "waiting" }} />}
      />
    </Card>
  );
}
