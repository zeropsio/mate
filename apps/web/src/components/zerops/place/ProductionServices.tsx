/**
 * Production's services in the *Put it live* dialog, under who it is for: one row a service, its
 * plan in words and what it costs from, opened in place (one at a time) to the few settings a
 * person may change before production is created. What the rows offer is decided by
 * `productionPlan`; this draws it. Fine tuning (database profiles, disk, scaling thresholds) is
 * Zerops' own, said once under the rows with its link: the project does not exist yet.
 */
import { ChevronDownIcon, ExternalLinkIcon, TriangleAlertIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { oneOrMany } from "@t3tools/shared/listWords";

import {
  CEILINGS,
  COPIES_MAX,
  GROWS_MAX,
  PRICE_LIST,
  type Ceiling,
  type CpuMode,
  type PlanRow,
  type ProductionPlan,
  type ServiceSettings,
} from "~/zerops/productionPlan.logic";

import { InlineButton } from "../../ui/button";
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

/** What the app must handle once a runtime runs as several copies (`putLiveShapes`' Needs). */
const SEVERAL_COPIES =
  "Several copies need an app that keeps sessions and uploads in the database or storage, and runs jobs and migrations once.";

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
            Reset {plan.changed} {oneOrMany(plan.changed, "change", "changes")}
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
      {plan.severalCopies ? (
        <Text render={<p />} variant="note">
          {SEVERAL_COPIES}
        </Text>
      ) : null}
      <Text render={<p />} variant="note">
        Database profiles, disk and scaling thresholds are set in Zerops once it is created.{" "}
        <InlineButton
          render={<a href={SCALING_DOCS} rel="noreferrer" target="_blank" />}
          tone="muted"
        >
          Scaling in Zerops
          <ExternalLinkIcon aria-hidden="true" />
        </InlineButton>
      </Text>
    </div>
  );
}

const usd = (value: number) => formatUsd(value);

/** The month's estimate: from what runs at rest, up to what everything grown to its limits costs. */
function Total({ plan }: { readonly plan: ProductionPlan }) {
  return (
    <div className="flex items-start justify-between gap-4 pt-1">
      <Text className="min-w-0" render={<p />} variant="note">
        Estimate by Zerops prices of {PRICE_LIST.date}
        {plan.core.usd > 0 ? `, ${plan.core.name} core ${usd(plan.core.usd)} included` : ""}.
        Traffic and builds extra{plan.partial ? ", storage by what it stores" : ""}.
      </Text>
      <div className="grid shrink-0 justify-items-end">
        <span className="text-body font-semibold tabular-nums text-foreground">
          from {usd(plan.total.from)} / month
        </span>
        <Text variant="meta">up to {usd(plan.total.upTo)} if all grows</Text>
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
      <span className="truncate">{service.hostname}</span>
      <span className="min-w-0 truncate">
        <Text variant="meta">{service.kind}</Text>
      </span>
    </span>
  );
  const meta =
    row.price === undefined ? undefined : (
      <span className="tabular-nums text-foreground">from {usd(row.price.from)}</span>
    );
  if (service.role === "storage")
    return <Row line={row.words} meta={meta} size="sm" title={title} />;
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
            line={row.edited ? `${row.words} · changed` : row.words}
            meta={meta}
            pressable
            size="sm"
            title={title}
          />
        }
      />
      <CollapsiblePanel>
        <div className="grid gap-1 ps-3 pb-3">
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
  return (
    <>
      {service.role === "web" ? (
        <>
          <Setting label="Always running" note="Copies that serve all the time.">
            <Stepper
              disabled={disabled}
              label="Copies always running"
              max={COPIES_MAX}
              onChange={(always) => onEdit({ always })}
              value={settings.always}
            />
          </Setting>
          <Setting
            label="When busy, up to"
            note="Zerops adds copies under load and removes them after."
          >
            <Stepper
              disabled={disabled}
              label="Copies when busy, up to"
              max={GROWS_MAX}
              min={settings.always}
              onChange={(upTo) => onEdit({ upTo })}
              value={settings.upTo}
            />
          </Setting>
        </>
      ) : null}
      {service.role === "worker" ? (
        <Setting
          label="Copies"
          note={
            settings.always > 1 ? (
              <span className="text-status-failed-text">
                <TriangleAlertIcon aria-hidden="true" className="me-1 inline size-3 align-[-1px]" />
                Each copy runs every job: only if a job may run twice.
              </span>
            ) : (
              "No ports: it runs jobs, so one copy runs each job once."
            )
          }
        >
          <Stepper
            disabled={disabled}
            label="Copies"
            max={COPIES_MAX}
            onChange={(always) => onEdit({ always })}
            value={settings.always}
          />
        </Setting>
      ) : null}
      {service.role === "managed" ? (
        service.haOffered ? (
          <Setting
            label="Highly available"
            note={
              settings.highlyAvailable
                ? "3 servers: keeps running when one fails. Fixed once created."
                : "One server: down while it fails or is maintained. Fixed once created."
            }
          >
            <Switch
              aria-label="Highly available"
              checked={settings.highlyAvailable}
              disabled={disabled}
              onCheckedChange={(highlyAvailable) => onEdit({ highlyAvailable })}
            />
          </Setting>
        ) : (
          <Setting label="Highly available" note="This type runs on one server only.">
            <Switch aria-label="Highly available" checked={false} disabled />
          </Setting>
        )
      ) : null}
      <Setting
        label="Processor"
        note={
          settings.cpu === "shared"
            ? "Shared: cheapest, speed may vary."
            : `Dedicated: steady speed, ${usd(PRICE_LIST.core.dedicated)} a core instead of ${usd(PRICE_LIST.core.shared)}.`
        }
      >
        <Segments<CpuMode>
          disabled={disabled}
          label="Processor"
          onChange={(cpu) => onEdit({ cpu })}
          options={[
            ["shared", "Shared"],
            ["dedicated", "Dedicated"],
          ]}
          value={settings.cpu}
        />
      </Setting>
      <Setting label="Cores, up to" note="Each copy, when busy.">
        <Segments<Ceiling>
          disabled={disabled}
          label="Cores, up to"
          onChange={(cores) => onEdit({ cores })}
          options={CEILINGS.map((each) => [each, String(each)])}
          value={settings.cores}
        />
      </Setting>
      <Setting label="Memory, up to" note="Each copy, when busy.">
        <Segments<Ceiling>
          disabled={disabled}
          label="Memory, up to"
          onChange={(memory) => onEdit({ memory })}
          options={CEILINGS.map((each) => [each, `${each} GB`])}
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

function Stepper({
  label,
  value,
  min = 1,
  max,
  onChange,
  disabled,
}: {
  readonly label: string;
  readonly value: number;
  readonly min?: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
  readonly disabled: boolean | undefined;
}) {
  return (
    <NumberField
      className="w-28"
      disabled={disabled}
      max={max}
      min={min}
      onValueChange={(next) => {
        if (next !== null) onChange(Math.min(max, Math.max(min, Math.round(next))));
      }}
      size="sm"
      value={value}
    >
      <NumberFieldGroup>
        <NumberFieldDecrement aria-label={`Fewer: ${label}`} />
        <NumberFieldInput aria-label={label} />
        <NumberFieldIncrement aria-label={`More: ${label}`} />
      </NumberFieldGroup>
    </NumberField>
  );
}

function Segments<V extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  readonly label: string;
  readonly value: V;
  readonly options: ReadonlyArray<readonly [V, string]>;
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
        <Toggle key={String(each)} value={String(each)}>
          {words}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
