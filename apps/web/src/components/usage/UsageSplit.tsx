/**
 * Where the usage went, split one way at a time: by person, project or Mate (the who-dimensions,
 * `usageDimensions`), by coding agent, by model or by period. Each part is a row on one card: who
 * or what it is, its share of the whole as a bar, and its amount.
 */
import {
  formatCount,
  formatPercent,
  formatTokens,
  formatUsageCost,
  formatUsd,
  formatUsageTokens,
} from "@t3tools/shared/usageFormat";
import { isModelCostUnknown, type ModelTotals } from "@t3tools/shared/usageMerge";
import { oneOrMany } from "@t3tools/shared/listWords";
import { ChevronRightIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "../../lib/utils";
import {
  isAutomatedMatesOwner,
  type UsageEnvironmentOwner,
} from "../../zerops/usageEnvironmentIdentities";
import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { EmptyState } from "../ui/empty";
import { LogoTile } from "../ui/logo-tile";
import { Meter } from "../ui/meter";
import { Text } from "../ui/text";
import { PersonAvatar } from "../zerops/primitives/PersonAvatar";
import { UsageMateTaskRows } from "./UsageAutomated";
import type {
  UsageDimension,
  UsageDimensionMetric,
  UsageDimensions,
  UsageMateRow,
  UsagePersonRow,
  UsageScope,
} from "./usageDimensions";
import { modelShare } from "./usageBreakdown";
import { PROVIDER_PRESENTATION } from "./usageProviders";

/** How the list splits the usage. */
export type UsageSplitBy = UsageDimension | "agent" | "model" | "time";

/** What an amount reads where its cost is not known: unpriced, or hidden from this reader. */
export type UsageUnpriced = "Unpriced" | "Hidden";

function amount(
  metric: UsageDimensionMetric,
  unpriced: UsageUnpriced,
  row: {
    costUsd: number;
    totalTokens: number;
    costKnown?: boolean;
    costPartial?: boolean;
    tokensKnown?: boolean;
  },
): ReactNode {
  if (metric !== "cost") return formatUsageTokens(row);
  if (row.costKnown === false) return unpriced;
  if (row.costPartial !== true) return formatUsd(row.costUsd);
  // Under the figure, so every figure stands in one column.
  return (
    <span className="flex flex-col items-end">
      {formatUsd(row.costUsd)}
      <Text variant="note">partial</Text>
    </span>
  );
}

/** The part's share of the whole by the metric shown; none where its cost is not known. */
function shareOf(
  metric: UsageDimensionMetric,
  row: { costShare: number; tokenShare: number; costKnown?: boolean },
): number | null {
  if (metric === "cost" && row.costKnown === false) return null;
  return metric === "cost" ? row.costShare : row.tokenShare;
}

const shareWords = (share: number | null) => (share === null ? undefined : formatPercent(share));

const turns = (count: number) => `${formatCount(count)} ${oneOrMany(count, "turn", "turns")}`;

/** A row's words where they are several facts: those it has, a dot between, each on one line. */
const facts = (...parts: ReadonlyArray<ReactNode>): ReactNode => {
  const said = parts.filter((part) => part !== undefined && part !== null && part !== "");
  return said.length === 0
    ? undefined
    : said.reduce((before, part) => (
        <>
          {before}&nbsp;· <span className="whitespace-nowrap">{part}</span>
        </>
      ));
};

/**
 * One part of the whole: its lead, its name and the line under it, its share as a bar, its amount,
 * and at its end the press that opens what it holds. A part inside another stands a step in.
 */
export function ShareLine({
  lead,
  name,
  badge,
  line,
  share,
  value,
  nested = 0,
  end,
}: {
  readonly lead?: ReactNode;
  readonly name: ReactNode;
  /** A mark after the name: You, beside the person's own. */
  readonly badge?: ReactNode;
  readonly line?: ReactNode;
  /** 0 to 1; none draws no bar. */
  readonly share: number | null;
  readonly value: ReactNode;
  /** How many parts it stands inside. */
  readonly nested?: 0 | 1 | 2;
  readonly end?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-14 items-center gap-3 py-2 pe-3",
        nested === 0 ? "ps-5" : nested === 1 ? "ps-16" : "ps-24",
      )}
    >
      {lead === undefined ? null : <span className="flex flex-none">{lead}</span>}
      <span className="flex min-w-0 flex-1 flex-col sm:w-56 sm:flex-none">
        <span className="flex min-w-0 items-center gap-1.5">
          <Text truncate variant="heading">
            {name}
          </Text>
          {badge}
        </span>
        {line === undefined ? null : (
          // The facts take the lines they need: a figure is never cut.
          <Text variant="remark">{line}</Text>
        )}
      </span>
      <span className="flex min-w-0 flex-1 max-sm:hidden">
        {share === null ? null : <Meter size="md" tone="primary" value={share} />}
      </span>
      <span className="w-24 flex-none text-end">
        <Text variant="heading">
          <span className="tabular-nums">{value}</span>
        </Text>
      </span>
      <span className="flex size-6 flex-none items-center justify-center">{end}</span>
    </div>
  );
}

/** The press that opens a part into what it holds. */
function Disclosure({
  open,
  label,
  onToggle,
}: {
  readonly open: boolean;
  readonly label: string;
  readonly onToggle: () => void;
}) {
  return (
    <Button
      variant="ghost-muted"
      size="icon-xs"
      aria-expanded={open}
      aria-label={label}
      onClick={onToggle}
    >
      <ChevronRightIcon
        aria-hidden
        className={cn(
          "transition-transform duration-200 ease-out-strong motion-reduce:transition-none",
          open && "rotate-90",
        )}
      />
    </Button>
  );
}

/** A name that narrows the page to that part when pressed. */
function DrillButton({
  label,
  onDrill,
  children,
}: {
  readonly label: string;
  readonly onDrill: (() => void) | null;
  readonly children: ReactNode;
}) {
  if (onDrill === null) return children;
  return (
    <InlineButton tone="plain" aria-label={label} onClick={onDrill}>
      {children}
    </InlineButton>
  );
}

function ownerName(owner: UsageEnvironmentOwner | null, state: UsagePersonRow["ownerState"]) {
  return owner?.name ?? (state === "unassigned" ? "Unassigned" : "Unknown owner");
}

function OwnerFace({
  owner,
  size,
}: {
  readonly owner: UsageEnvironmentOwner | null;
  readonly size: 16 | 32;
}) {
  return owner === null || isAutomatedMatesOwner(owner) ? (
    <PersonAvatar nobody size={size} />
  ) : (
    <PersonAvatar name={owner.name} picture={owner.avatarUrl} size={size} title={owner.name} />
  );
}

/** The report's period, for an automated Mate's tasks. */
interface UsagePeriod {
  readonly since: string | null;
  readonly until: string;
}

/** An automated Mate's row opens into its tasks; a Mate's row is the same otherwise. */
function taskSource(mate: UsageMateRow): { appId: string; mateProjectId: string } | null {
  return isAutomatedMatesOwner(mate.owner) &&
    mate.projectId !== null &&
    mate.mateProjectId !== undefined
    ? { appId: mate.projectId, mateProjectId: mate.mateProjectId }
    : null;
}

const NO_EXPANDED: ReadonlySet<string> = new Set();

/** The split by person, project or Mate: each opens into its Mates, an automated Mate into its tasks. */
export function UsageWhoRows({
  dimension,
  dimensions,
  metric,
  unpriced,
  period,
  scope,
  onScopeChange,
}: {
  readonly dimension: UsageDimension;
  readonly dimensions: UsageDimensions;
  readonly metric: UsageDimensionMetric;
  readonly unpriced: UsageUnpriced;
  /** The report's period; null while none is read: an automated Mate's tasks wait for it. */
  readonly period: UsagePeriod | null;
  readonly scope: UsageScope;
  readonly onScopeChange: (scope: UsageScope) => void;
}) {
  const [expanded, setExpanded] = useState(NO_EXPANDED);
  const toggle = (key: string) => {
    const next = new Set(expanded);
    if (!next.delete(key)) next.add(key);
    setExpanded(next);
  };

  /** A Mate's row, and its tasks under it while open. */
  const mateRows = (mate: UsageMateRow, key: string, nested: 0 | 1, showOwner: boolean) => {
    const source = period === null ? null : taskSource(mate);
    const open = source !== null && expanded.has(key);
    const share = shareOf(metric, mate);
    return [
      <ShareLine
        end={
          source === null ? undefined : (
            <Disclosure
              open={open}
              label={`${open ? "Hide" : "Show"} ${mate.mateName}'s tasks`}
              onToggle={() => toggle(key)}
            />
          )
        }
        key={key}
        lead={
          nested === 0 ? <OwnerFace owner={showOwner ? mate.owner : null} size={32} /> : undefined
        }
        line={facts(dimension === "project" ? undefined : mate.projectName, shareWords(share))}
        name={
          <DrillButton
            label={`Show ${mate.mateName}'s usage`}
            onDrill={() => onScopeChange({ ...scope, mate: mate.environmentId })}
          >
            {mate.mateName}
          </DrillButton>
        }
        nested={nested}
        share={share}
        value={amount(metric, unpriced, mate)}
      />,
      ...(open && source !== null && period !== null
        ? [
            <UsageMateTaskRows
              key={`${key}:tasks`}
              appId={source.appId}
              mateProjectId={source.mateProjectId}
              nested={nested === 0 ? 1 : 2}
              since={period.since}
              until={period.until}
            />,
          ]
        : []),
    ];
  };

  if (dimension === "person")
    return dimensions.people.flatMap((person) => {
      const key = person.owner?.id ?? person.ownerState;
      const open = expanded.has(key);
      const name = ownerName(person.owner, person.ownerState);
      const share = shareOf(metric, person);
      return [
        <ShareLine
          end={
            <Disclosure
              open={open}
              label={`${open ? "Hide" : "Show"} ${name}'s Mates`}
              onToggle={() => toggle(key)}
            />
          }
          badge={person.owner?.isViewer === true ? <Badge tone="neutral">You</Badge> : undefined}
          key={key}
          lead={<OwnerFace owner={person.owner} size={32} />}
          line={facts(
            shareWords(share),
            `${formatCount(person.mates.length)} ${oneOrMany(person.mates.length, "Mate", "Mates")}`,
          )}
          name={
            <DrillButton
              label={`Show ${name}'s usage`}
              onDrill={
                person.owner === null
                  ? null
                  : () => onScopeChange({ ...scope, person: person.owner?.id })
              }
            >
              {name}
            </DrillButton>
          }
          share={share}
          value={amount(metric, unpriced, person)}
        />,
        ...(open
          ? person.mates.flatMap((mate) => mateRows(mate, `${key}:${mate.environmentId}`, 1, false))
          : []),
      ];
    });
  if (dimension === "project")
    return dimensions.projects.flatMap((project) => {
      const key = `project:${project.projectId ?? "unknown"}`;
      const open = expanded.has(key);
      const name = project.projectName ?? "Unknown project";
      const share = shareOf(metric, project);
      return [
        <ShareLine
          end={
            <Disclosure
              open={open}
              label={`${open ? "Hide" : "Show"} ${name}'s Mates`}
              onToggle={() => toggle(key)}
            />
          }
          key={key}
          lead={<LogoTile>{name.slice(0, 1).toUpperCase()}</LogoTile>}
          line={facts(
            shareWords(share),
            project.owners.length === 0 ? undefined : (
              <span className="inline-flex -space-x-1 align-middle">
                {project.owners.map((owner) => (
                  <OwnerFace key={owner.id} owner={owner} size={16} />
                ))}
              </span>
            ),
          )}
          name={
            <DrillButton
              label={`Show ${name} usage`}
              onDrill={
                project.projectId === null
                  ? null
                  : () => onScopeChange({ ...scope, project: project.projectId ?? undefined })
              }
            >
              {name}
            </DrillButton>
          }
          share={share}
          value={amount(metric, unpriced, project)}
        />,
        ...(open
          ? project.mates.flatMap((mate) =>
              mateRows(mate, `${key}:${mate.environmentId}`, 1, dimensions.visible.person),
            )
          : []),
      ];
    });
  return dimensions.mates.flatMap((mate) =>
    mateRows(mate, mate.environmentId, 0, dimensions.visible.person),
  );
}

/** A coding agent, as the usage report names it. */
type Agent = keyof typeof PROVIDER_PRESENTATION;

/** What one coding agent spent in the period, as the report's agent split says it. */
interface AgentTotals {
  readonly provider: Agent;
  readonly sessions: number;
  readonly costUsd: number;
  readonly costKnown?: boolean;
  readonly costPartial?: boolean;
  readonly totalTokens: number;
  readonly tokensKnown?: boolean;
  readonly costShare: number;
  readonly tokenShare: number;
}

/** A coding agent's or a model's mark, in a tile as a row's lead. */
function ProviderTile({ provider }: { readonly provider: Agent }) {
  const Mark = PROVIDER_PRESENTATION[provider].mark;
  return (
    <LogoTile>
      <Mark aria-hidden />
    </LogoTile>
  );
}

/** The split by coding agent: each with its turns, and the other metric beside its share. */
export function UsageAgentRows({
  providers,
  metric,
  unpriced,
}: {
  readonly providers: ReadonlyArray<AgentTotals>;
  readonly metric: UsageDimensionMetric;
  readonly unpriced: UsageUnpriced;
}) {
  if (providers.length === 0)
    return <EmptyState size="list">No coding agent recorded usage in this period.</EmptyState>;
  return providers.map((totals) => {
    const share = shareOf(metric, totals);
    return (
      <ShareLine
        key={totals.provider}
        lead={<ProviderTile provider={totals.provider} />}
        line={facts(
          shareWords(share),
          turns(totals.sessions),
          metric === "cost"
            ? totals.tokensKnown === false
              ? "tokens not reported"
              : `${formatTokens(totals.totalTokens)} tokens`
            : totals.costKnown === false
              ? unpriced
              : formatUsageCost(totals),
        )}
        name={PROVIDER_PRESENTATION[totals.provider].label}
        share={share}
        value={amount(metric, unpriced, totals)}
      />
    );
  });
}

/** The split by model: a turn can use several, so their shares overlap. A model opens its own page. */
export function UsageModelRows<Model extends ModelTotals>({
  models,
  metric,
  unpriced,
  read,
  onOpen,
}: {
  readonly models: ReadonlyArray<Model>;
  readonly metric: UsageDimensionMetric;
  readonly unpriced: UsageUnpriced;
  /** The models' own read has answered. */
  readonly read: boolean;
  readonly onOpen: (model: Model) => void;
}) {
  if (models.length === 0)
    return (
      <EmptyState size="list">
        {read ? "No recorded model data." : "Model values are not available."}
      </EmptyState>
    );
  return models.map((model) => {
    const share = modelShare(model, metric);
    const costUnknown = isModelCostUnknown(model);
    return (
      <ShareLine
        key={`${model.provider}:${model.model}`}
        lead={<ProviderTile provider={model.provider} />}
        line={facts(
          shareWords(share),
          metric === "cost"
            ? `${formatUsageTokens(model)} tokens`
            : costUnknown
              ? unpriced
              : formatUsageCost(model),
        )}
        name={
          <InlineButton
            tone="plain"
            aria-label={`Open ${model.model}`}
            onClick={() => onOpen(model)}
          >
            {model.model}
          </InlineButton>
        }
        share={share}
        value={metric === "cost" && costUnknown ? unpriced : amount(metric, unpriced, model)}
      />
    );
  });
}

interface UsagePeriodTotals {
  readonly costUsd: number;
  readonly costKnown?: boolean;
  readonly costPartial?: boolean;
  readonly totalTokens: number;
  readonly byProvider: ReadonlyMap<
    Agent,
    { readonly costUsd: number; readonly totalTokens: number; readonly costKnown?: boolean }
  >;
}

/** The split by day or hour, newest first: each with every agent's own amount in its line. */
export function UsagePeriodRows({
  periods,
  providers,
  metric,
  unpriced,
  read,
  label,
}: {
  readonly periods: ReadonlyArray<UsagePeriodTotals & ({ day: string } | { hourStart: string })>;
  readonly providers: ReadonlyArray<Agent>;
  readonly metric: UsageDimensionMetric;
  readonly unpriced: UsageUnpriced;
  /** The periods' own read has answered. */
  readonly read: boolean;
  readonly label: (period: { day: string } | { hourStart: string }) => string;
}) {
  if (periods.length === 0)
    return (
      <EmptyState size="list">
        {read ? "No recorded usage in this period." : "Period values are not available."}
      </EmptyState>
    );
  const valueOf = (period: UsagePeriodTotals) =>
    metric === "cost" ? (period.costKnown === false ? 0 : period.costUsd) : period.totalTokens;
  const most = Math.max(...periods.map(valueOf));
  return periods.map((period) => (
    <ShareLine
      key={"hourStart" in period ? period.hourStart : period.day}
      line={facts(
        ...providers.map((provider) => {
          const row = period.byProvider.get(provider);
          return row === undefined
            ? undefined
            : `${PROVIDER_PRESENTATION[provider].label} ${metric === "cost" ? (row.costKnown === false ? unpriced : formatUsageCost(row)) : formatTokens(row.totalTokens)}`;
        }),
        metric === "cost" ? `${formatTokens(period.totalTokens)} tokens` : undefined,
      )}
      name={label(period)}
      share={most > 0 ? valueOf(period) / most : null}
      value={
        metric === "cost"
          ? period.costKnown === false
            ? unpriced
            : formatUsageCost(period)
          : formatTokens(period.totalTokens)
      }
    />
  ));
}
