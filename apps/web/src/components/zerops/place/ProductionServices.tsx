/**
 * Production's services in the *Put live* dialog, under who it is for: one row a service, its
 * plan in words and what it costs from, opened in place (one at a time) to the few settings a
 * person may change before production is created. What the rows offer is decided by
 * `productionPlan`; this draws it, and the press creates production with it. Fine tuning (database profiles, disk, scaling thresholds) is
 * Zerops' own, said once under the rows with its link: the project does not exist yet.
 */
import { ArrowUpRightIcon, ChevronDownIcon } from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { oneOrMany } from "@t3tools/shared/listWords";

import {
  PRICE_LIST,
  UNITS,
  gigabytes,
  leastContainers,
  memoryOf,
  type CpuMode,
  type PlanRow,
  type ProductionPlan,
  type ServiceSettings,
} from "~/zerops/productionPlan.logic";

import { Button, InlineButton } from "../../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../ui/collapsible";
import { List } from "../../ui/list";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "../../ui/number-field";
import { Row } from "../../ui/row";
import { Switch } from "../../ui/switch";
import { Text } from "../../ui/text";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";

const SCALING_DOCS = "https://docs.zerops.io/features/scaling";

/** What the app must handle once a runtime whose setup has no line runs as several containers. */
const SEVERAL_CONTAINERS =
  "On several containers, your app must keep sessions and uploads in the database or storage and run each job once.";

export function ProductionServices({
  plan,
  opened,
  disabled,
  onEdit,
  onReset,
}: {
  readonly plan: ProductionPlan;
  /** The service open as the dialog opens: a design state. */
  readonly opened?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onEdit: (hostname: string, change: Partial<ServiceSettings>) => void;
  readonly onReset: () => void;
}) {
  const [open, setOpen] = useState<string | undefined>(opened);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-h-5 items-baseline justify-between gap-3">
        <Text render={<p />} variant="heading">
          Services
        </Text>
        {plan.changed === 0 ? null : (
          <InlineButton disabled={disabled} onClick={onReset} tone="muted">
            Reset {plan.changed} {oneOrMany(plan.changed, "service", "services")}
          </InlineButton>
        )}
      </div>
      <List edges>
        {plan.rows.map((row) => (
          <ServiceRow
            disabled={disabled}
            key={row.service.hostname}
            onEdit={(change) => onEdit(row.service.hostname, change)}
            onOpen={(next) => setOpen(next ? row.service.hostname : undefined)}
            open={open === row.service.hostname}
            row={row}
          />
        ))}
      </List>
      <Total plan={plan} />
      {plan.severalContainers ? (
        <Text render={<p />} variant="note">
          {SEVERAL_CONTAINERS}
        </Text>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Text className="min-w-0 flex-1" render={<p />} variant="note">
          Tune disk, database settings and scaling in Zerops once it runs.
        </Text>
        <Button
          render={<a href={SCALING_DOCS} rel="noreferrer" target="_blank" />}
          size="sm"
          variant="outline"
        >
          Scaling in Zerops
          <ArrowUpRightIcon aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

const usd = (value: number) => formatUsd(value);

/**
 * The month's estimate: from what runs at rest, up to what everything grown to its limits costs.
 * Its room stands empty until HQ says how many containers each part can run.
 */
function Total({ plan }: { readonly plan: ProductionPlan }) {
  if (plan.total === undefined) return <div aria-hidden="true" className="min-h-10" />;
  return (
    <div className="flex items-start justify-between gap-4 pt-1">
      <Text className="min-w-0" render={<p />} variant="note">
        Estimate
        {plan.core.usd > 0 ? `, including the project's ${usd(plan.core.usd)} monthly fee` : ""}.
        {plan.partial ? " Storage is priced by what it stores." : ""}
      </Text>
      <div className="grid shrink-0 justify-items-end">
        <span className="text-body font-semibold tabular-nums text-foreground">
          from {usd(plan.total.from)} / month
        </span>
        <Text variant="meta">up to {usd(plan.total.upTo)} at peak</Text>
      </div>
    </div>
  );
}

function ServiceRow({
  row,
  open,
  onOpen,
  onEdit,
  disabled,
}: {
  readonly row: PlanRow;
  readonly open: boolean;
  readonly onOpen: (open: boolean) => void;
  readonly onEdit: (change: Partial<ServiceSettings>) => void;
  readonly disabled: boolean | undefined;
}) {
  const { service } = row;
  const title = (
    <span className="flex min-w-0 items-baseline gap-2">
      <span className="max-w-full shrink-0 truncate">{service.hostname}</span>
      <span className="min-w-0 truncate">
        <Text variant="meta">{service.kind}</Text>
      </span>
    </span>
  );
  const meta =
    row.price === undefined ? undefined : (
      <span className="tabular-nums text-foreground">from {usd(row.price.from)}</span>
    );
  return (
    <Collapsible onOpenChange={onOpen} open={open}>
      <CollapsibleTrigger
        disabled={disabled}
        nativeButton={false}
        render={
          <Row
            control={
              <ChevronDownIcon
                aria-hidden="true"
                className="size-4 text-muted-foreground transition-transform duration-200 ease-out-strong in-data-panel-open:rotate-180 motion-reduce:transition-none"
              />
            }
            controlStays
            line={
              <>
                {row.why === undefined ? null : <span className="block">{row.why}</span>}
                <WholeParts parts={[...row.parts, ...(row.edited ? ["changed"] : [])]} />
              </>
            }
            lineUnderControl
            lineWraps
            meta={meta}
            pressable
            size="sm"
            title={title}
          />
        }
      />
      <CollapsiblePanel>
        {/* One width for the service's steppers, fitting the widest value its limits allow, so the
            column keeps one edge and 47.875 GB shows whole (Karel 12-21 17:53). */}
        <div
          className="grid gap-1 ps-3 pb-3"
          style={{ "--field-chars": fieldChars(service) } as CSSProperties}
        >
          <Settings disabled={disabled} onEdit={onEdit} row={row} />
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** The settings a service offers, by what it is. */
function Settings({
  row,
  onEdit,
  disabled,
}: {
  readonly row: PlanRow;
  readonly onEdit: (change: Partial<ServiceSettings>) => void;
  readonly disabled: boolean | undefined;
}) {
  const { service, settings } = row;
  const { limits } = service;
  // The free tier's bounds are said where they stop a stepper (docs billing/overview, Limits).
  const freeMost = (words: string) => (limits.freeTier ? ` Free tier: up to ${words}.` : "");
  // A runtime whose setup says what it can run has its number alone: none where it runs one.
  const switched = service.managed || service.line?.kind === "none";
  const counted = service.line?.kind === "none" || service.line?.kind === "several";
  return (
    <>
      {switched ? (
        <Setting
          label="Highly available"
          note={
            !service.haOffered
              ? "This type runs on one server only."
              : service.managed
                ? settings.ha
                  ? `${service.servers ?? "Several"} servers: keeps running when one fails. Can't be changed later.`
                  : "One server: down while it fails or is maintained. Can't be changed later."
                : settings.ha
                  ? "At least 2 containers: keeps serving when one fails. Turn off if your app can't run as several at once."
                  : oneOrMany(
                      settings.upTo,
                      "One container: down while it fails. Turn on once your app can run as several at once.",
                      "No spare container: down while its only one fails at low load. Set Containers to 1 if your app can't run as several at once.",
                    )
          }
        >
          <Switch
            aria-label={`Highly available: ${service.hostname}`}
            checked={settings.ha}
            disabled={disabled === true || !service.haOffered}
            onCheckedChange={(ha) => onEdit({ ha })}
          />
        </Setting>
      ) : null}
      {counted ? (
        <Setting
          label="Containers, up to"
          note={`${
            switched
              ? "Zerops adds and removes containers with load."
              : settings.ha
                ? "At least 2, so it keeps serving when one fails. Zerops adds more with load."
                : "One container: down while it fails."
          }${freeMost(String(limits.containers.most))}`}
        >
          <Stepper
            disabled={disabled}
            label="Containers, up to"
            max={limits.containers.most}
            min={switched ? leastContainers(settings) : 1}
            onChange={(upTo) => onEdit({ upTo })}
            value={settings.upTo}
          />
        </Setting>
      ) : null}
      {/* One row, as Zerops' own: the processor's kind, and its cores beside it (Karel 14:39). */}
      <div className="grid gap-0.5 px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <Text variant="heading">Processor</Text>
          <div className="ms-auto flex items-center gap-2">
            <Segments<CpuMode>
              disabled={disabled}
              label={`Processor: ${service.hostname}`}
              unavailable={limits.freeTier ? ["dedicated"] : []}
              onChange={(cpu) => onEdit({ cpu })}
              options={[
                ["shared", "Shared"],
                ["dedicated", "Dedicated"],
              ]}
              value={settings.cpu}
            />
            <Stepper
              disabled={disabled}
              label="Cores, up to"
              max={limits.cores.most}
              min={limits.cores.least}
              onChange={(cores) => onEdit({ cores })}
              value={settings.cores}
            />
          </div>
        </div>
        <Text className="max-w-xl" variant="note">
          {settings.cpu === "shared"
            ? `Shared, ${usd(PRICE_LIST.core.shared)} a core: speed may vary.`
            : `Dedicated, ${usd(PRICE_LIST.core.dedicated)} a core: steady speed.`}{" "}
          Up to {settings.cores} {oneOrMany(settings.cores, "core", "cores")} each container.
          {limits.freeTier
            ? ` Free tier: up to ${limits.cores.most} ${oneOrMany(limits.cores.most, "core", "cores")}, dedicated after the organization's first top-up.`
            : ""}
        </Text>
      </div>
      <Setting
        label="Memory in GB, up to"
        note={`Per container, parts of a GB too: 0.5, 1.25.${freeMost(gigabytes(limits.memory.most))}`}
      >
        <Stepper
          disabled={disabled}
          label="Memory in GB, up to"
          max={limits.memory.most}
          min={limits.memory.least}
          // "2.0", never "2": the field shows it takes parts of a GB (Karel 12-21 19:27).
          format={{ minimumFractionDigits: 1, maximumFractionDigits: 3 }}
          onChange={(memory) => onEdit({ memory: memoryOf(memory, limits) })}
          step={UNITS.memory.step}
          value={settings.memory}
        />
      </Setting>
    </>
  );
}

function Setting({
  label,
  note,
  children,
}: {
  readonly label: string;
  readonly note: ReactNode;
  readonly children: ReactNode;
}) {
  return <Row control={children} controlStays line={note} lineWraps size="sm" title={label} />;
}

/** A row's plan, its parts joined by " · " and each kept whole where the line wraps. */
function WholeParts({ parts }: { readonly parts: ReadonlyArray<string> }) {
  return parts.map((part, index) => (
    <span key={part}>
      {index === 0 ? null : " "}
      <span className="whitespace-nowrap">
        {index === 0 ? null : "· "}
        {part}
      </span>
    </span>
  ));
}

/** Characters the widest value a service's steppers allow takes. */
function fieldChars({ managed, limits }: PlanRow["service"]): number {
  return Math.max(
    managed ? 0 : charsOf(limits.containers.most, 1),
    charsOf(limits.cores.most, 1),
    charsOf(limits.memory.most, UNITS.memory.unit),
  );
}

/** Characters the widest value up to `max` in steps of `step` takes: 48 by 0.125 is "47.875". */
function charsOf(max: number, step: number): number {
  const decimals = String(step).split(".")[1]?.length ?? 0;
  return String(Math.floor(max)).length + (decimals === 0 ? 0 : decimals + 1);
}

function Stepper({
  label,
  value,
  min = 1,
  max,
  step = 1,
  format,
  onChange,
  disabled,
}: {
  readonly label: string;
  /** How the field writes its value (Intl number options). */
  readonly format?: Intl.NumberFormatOptions;
  readonly value: number;
  readonly min?: number;
  readonly step?: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
  readonly disabled: boolean | undefined;
}) {
  return (
    <NumberField
      className="w-auto"
      disabled={disabled}
      format={format}
      max={max}
      min={min}
      onValueChange={(next) => {
        if (next !== null)
          onChange(Math.min(max, Math.max(min, step === 1 ? Math.round(next) : next)));
      }}
      size="sm"
      step={step}
      value={value}
    >
      <NumberFieldGroup>
        <NumberFieldDecrement aria-label={`Fewer: ${label}`} />
        <NumberFieldInput
          aria-label={label}
          className="w-[calc(var(--field-chars)*1ch+1.125rem)] grow-0"
        />
        <NumberFieldIncrement aria-label={`More: ${label}`} />
      </NumberFieldGroup>
    </NumberField>
  );
}

function Segments<V extends string | number>({
  label,
  value,
  options,
  unavailable,
  onChange,
  disabled,
}: {
  readonly label: string;
  readonly value: V;
  readonly options: ReadonlyArray<readonly [V, string]>;
  /** Options the organization may not pick now, shown and not pressable. */
  readonly unavailable: ReadonlyArray<V>;
  readonly onChange: (value: V) => void;
  readonly disabled: boolean | undefined;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      disabled={disabled}
      onValueChange={(next) => {
        const picked = options.find(([each]) => String(each) === next[0]);
        if (picked !== undefined) onChange(picked[0]);
      }}
      value={[String(value)]}
    >
      {options.map(([each, words]) => (
        <Toggle disabled={unavailable.includes(each)} key={String(each)} value={String(each)}>
          {words}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
