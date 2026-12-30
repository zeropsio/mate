import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import { useHourClock } from "../../hooks/useHourClock";
import { useNowMs } from "../../zerops/useNowMs";
import { useZeropsSessionOptional } from "../../zerops/ZeropsSessionProvider";
import { useAtomValue } from "@effect/atom-react";
import { usageCostsHidden } from "@t3tools/client-runtime/data";
import type { EnvironmentId, UsageSummaryInput } from "@t3tools/contracts";
import { RefreshCwIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useState } from "react";

import type { DailyTotals, HourlyTotals, MergedUsage } from "@t3tools/shared/usageMerge";

import { environmentPresentations } from "../../state/presentation";
import { primaryServerKeybindingsAtom, serverEnvironment } from "../../state/server";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import { shortcutLabelForCommand } from "../../keybindings";
import { useEscapeToGoBack } from "../../hooks/useNavigateBack";
import { Spinner } from "../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useAgentUsage } from "../../state/usage";
import { usageNativeCosts } from "../../state/usage.logic";
import { useAtomCommand } from "../../state/use-atom-command";
import {
  isAutomatedMatesOwner,
  type UsageEnvironmentIdentities,
  type UsageEnvironmentOwner,
} from "../../zerops/usageEnvironmentIdentities";
import { useUsageEnvironmentIdentities } from "../../zerops/useUsageEnvironmentIdentities";
import {
  enumerateDays,
  enumerateHourStarts,
  formatCount,
  formatDateTimeShort,
  formatDayShort,
  formatTokens,
  formatUsd,
  makeWindow,
} from "@t3tools/shared/usageFormat";
import { SettingsBarEnd } from "../settings/SettingsBar";
import { SettingsRoutePage } from "../settings/SettingsRoutePage";
import { SettingsGroup, SettingsPageContainer } from "../settings/settingsLayout";
import { SettingsChoice, SettingsViews } from "../settings/settingsParts";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Loading } from "../ui/loading";
import { EmptyState } from "../ui/empty";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { PersonAvatar } from "../zerops/primitives/PersonAvatar";
import {
  usageDimensions,
  type UsageDimension,
  type UsageDimensions,
  type UsageScope,
} from "./usageDimensions";
import { UsageAutomatedBudget } from "./UsageAutomated";
import {
  UsageAgentRows,
  UsageModelRows,
  UsagePeriodRows,
  UsageWhoRows,
  type UsageSplitBy,
} from "./UsageSplit";
import { createUsageIdentityIndex, usagePageState } from "./usagePage.logic";
import { UsageReadStatus } from "./UsageReadStatus";
import { UsageCoverage } from "./UsageCoverage";
import { useUsageLimits } from "../../zerops/usageLimitsRead";
import { UsageLimitsSection } from "./UsageLimits";
import { UsageProviderChart } from "./UsageProviderChart";
import {
  METRIC_OPTIONS,
  WINDOW_OPTIONS,
  resolveUsageShortcut,
  type UsageMetric,
} from "./usageShortcuts";
import { sortModelsByTokens } from "./usageBreakdown";
import { MadeMonthUsage, VoiceMonthUsage } from "../voice/VoicePages";
import { useMadeUsage, useVoiceUsage } from "../../zerops/voice/useVoicePages";
import { UsageModelDialog } from "./UsageModelDialog";
import { providersWithUsage } from "./usageProviders";
import {
  readUsagePagePreferences,
  saveUsagePagePreferences,
  type UsagePagePreferences,
} from "./usagePagePreferences";
import { Text } from "~/components/ui/text";

function isUsageWindowDays(value: number): value is UsagePagePreferences["windowDays"] {
  return WINDOW_OPTIONS.some((option) => option.days === value);
}

/** Who-dimensions in the order Where it went offers them. */
const DIMENSION_OPTIONS = [
  { value: "person", label: "Person" },
  { value: "project", label: "Project" },
  { value: "mate", label: "Mate" },
] as const satisfies readonly { value: UsageDimension; label: string }[];
const ALL = "all";

function scopeOwner(
  identities: UsageEnvironmentIdentities,
  personId: string,
): UsageEnvironmentOwner | null {
  for (const identity of identities.values()) {
    if (identity.owner?.id === personId) return identity.owner;
  }
  return null;
}

function withoutScope(scope: UsageScope, dimension: UsageDimension): UsageScope {
  return {
    ...scope,
    [dimension]: undefined,
    ...(dimension === "project" ? { legacyProject: undefined } : {}),
  };
}

/** Why a reader sees no costs: HQ shows them as Zerops gates its own. */
const COSTS_HIDDEN =
  "Costs show only to people who can view the organisation's finances in Platform";

/** A one-day window reads hour by hour; a longer one, day by day. */
const windowStep = (days: number): "hour" | "day" => (days <= HOURLY_UP_TO_DAYS ? "hour" : "day");
const HOURLY_UP_TO_DAYS = 1;

export function UsagePage({
  scope: requestedScope,
  onScopeChange,
  opensVoice = false,
}: {
  readonly scope: UsageScope;
  /** The address names Voice: it stands first, whatever was picked last. */
  readonly opensVoice?: boolean;
  readonly onScopeChange: (scope: UsageScope) => void;
}) {
  const [preferences, setPreferences] = useState(() => {
    const saved = readUsagePagePreferences(requestedScope.project);
    return opensVoice ? { ...saved, metric: "voice" as const } : saved;
  });
  // Back to the address that names it shows it again.
  const [namedVoice, setNamedVoice] = useState(opensVoice);
  if (namedVoice !== opensVoice) {
    setNamedVoice(opensVoice);
    if (opensVoice) setPreferences((before) => ({ ...before, metric: "voice" }));
  }
  useEscapeToGoBack();
  const clock = useHourClock();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const shortcutOf = (option: (typeof METRIC_OPTIONS)[number] | (typeof WINDOW_OPTIONS)[number]) =>
    shortcutLabelForCommand(keybindings, option.command, { context: { usagePageOpen: true } });
  const [windowSelection, setWindowSelection] = useState<{
    readonly days: UsagePagePreferences["windowDays"];
    readonly window: UsageSummaryInput;
  }>(() => ({
    days: preferences.windowDays,
    window: makeWindow(preferences.windowDays, undefined, windowStep(preferences.windowDays)),
  }));
  const [splitChoice, setSplit] = useState<UsageSplitBy | "auto">("auto");
  const { days: windowDays, window } = windowSelection;
  const isPast24Hours = windowDays === 1;
  const identityRead = useUsageEnvironmentIdentities();
  const { listed, baseline, projects } = identityRead;
  const permitted = useMemo(
    () => new Set(identityRead.identities.keys()),
    [identityRead.identities],
  );
  const {
    merged,
    overall,
    read,
    report,
    overallReport,
    sections,
    refresh,
    scope,
    canSeeOtherPeople,
  } = useAgentUsage(
    window,
    requestedScope,
    preferences.metric !== "limits" &&
      preferences.metric !== "voice" &&
      preferences.metric !== "made",
  );
  // Costs HQ hides from this reader are not offered: Cost then shows tokens, and no cost reads $0.
  const costsHidden = usageCostsHidden(report);
  const metric = costsHidden && preferences.metric === "cost" ? "tokens" : preferences.metric;
  const showingLimits = metric === "limits";
  const showingVoice = metric === "voice";
  const voiceShown = useVoiceUsage(showingVoice);
  const showingMade = metric === "made";
  const madeShown = useMadeUsage(showingMade);
  // Voice and pictures are read a month at a time, with no scope of the page's own.
  const showingMonth = showingVoice || showingMade;
  const unpriced = costsHidden ? "Hidden" : "Unpriced";
  const { identities, labels } = useMemo(
    () =>
      createUsageIdentityIndex({
        report,
        registered: identityRead.identities,
        people: identityRead.people,
        projects,
      }),
    [identityRead.identities, identityRead.people, report, projects],
  );
  const overallIndex = useMemo(
    () =>
      createUsageIdentityIndex({
        report: overallReport,
        registered: identityRead.identities,
        people: identityRead.people,
        projects,
      }),
    [identityRead.identities, identityRead.people, overallReport, projects],
  );
  const dimensionMetric = metric === "tokens" ? "tokens" : "cost";
  const dimensions = useMemo(
    () =>
      usageDimensions({
        byEnvironment: merged.byEnvironment,
        identities,
        labels,
        metric: dimensionMetric,
      }),
    [dimensionMetric, identities, labels, merged.byEnvironment],
  );
  // The top bar's filters choose from the whole window, not from the scope
  // they would narrow.
  const overallDimensions = useMemo(
    () =>
      usageDimensions({
        byEnvironment: overall.byEnvironment,
        identities: overallIndex.identities,
        labels: overallIndex.labels,
        metric: dimensionMetric,
      }),
    [dimensionMetric, overallIndex, overall.byEnvironment],
  );
  const splitOptions: readonly { value: UsageSplitBy; label: string }[] = [
    ...DIMENSION_OPTIONS.filter(
      (option) =>
        dimensions.visible[option.value] && (option.value !== "person" || canSeeOtherPeople),
    ),
    { value: "agent", label: "Agent" },
    { value: "model", label: "Model" },
    { value: "time", label: isPast24Hours ? "Hour" : "Day" },
  ];
  const split: UsageSplitBy =
    splitChoice !== "auto" && splitOptions.some((option) => option.value === splitChoice)
      ? splitChoice
      : (splitOptions[0]?.value ?? "agent");
  const people = dimensions.people.filter(
    (person) => person.owner !== null && !isAutomatedMatesOwner(person.owner),
  ).length;
  const whoSummary = [
    dimensions.visible.mate ? ` · ${formatCount(dimensions.mates.length)} Mates` : "",
    canSeeOtherPeople && dimensions.visible.person
      ? ` · ${formatCount(people)} ${oneOrMany(people, "person", "people")}`
      : "",
  ].join("");
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });

  const nativeCosts = usageNativeCosts(report);
  const viewerUserId = useZeropsSessionOptional()?.user?.id ?? null;
  const state = usagePageState({ read, scope, projects, viewerUserId });
  const settling = state.kind === "reading";
  const noTotals =
    state.kind === "unavailable" || state.kind === "invalid" || state.kind === "empty";
  const sessionsLabel = `${formatCount(merged.records)} ${oneOrMany(merged.records, "turn", "turns")}`;

  const days = useMemo(
    () => enumerateDays(window.sinceDay, window.untilDay),
    [window.sinceDay, window.untilDay],
  );
  const hours = useMemo(
    () =>
      window.sinceTime === undefined || window.untilTime === undefined
        ? []
        : enumerateHourStarts(window.sinceTime, window.untilTime),
    [window.sinceTime, window.untilTime],
  );
  // Newest first: the window can run 90 periods, so the interesting end
  // belongs at the top of the table.
  const splitPeriods = useMemo<readonly (DailyTotals | HourlyTotals)[]>(
    () => (isPast24Hours ? merged.hourly : merged.daily).toReversed(),
    [isPast24Hours, merged.daily, merged.hourly],
  );
  const [openModel, setOpenModel] = useState<(typeof merged.models)[number] | null>(null);
  const splitModels = useMemo(
    () => (metric === "tokens" ? sortModelsByTokens(merged.models) : merged.models),
    [merged.models, metric],
  );
  const activeProviders = useMemo(() => providersWithUsage(merged.providers), [merged.providers]);

  const limitsNow = useNowMs();
  const limits = useUsageLimits({
    showing: showingLimits,
    identities: identityRead.identities,
    environmentIds: permitted,
    listed: listed && baseline === "resolved",
  });
  const windowValue = String(windowDays);
  const selectPeriod = (value: string) => selectWindow(Number(value));
  const selectWindow = (days: number) => {
    if (!isUsageWindowDays(days)) return;
    setPreferences({ metric: preferences.metric, windowDays: days });
    saveUsagePagePreferences({ metric: readUsagePagePreferences().metric, windowDays: days });
    setWindowSelection({
      days,
      window: makeWindow(days, undefined, windowStep(days)),
    });
  };
  const selectMetric = (nextMetric: UsageMetric) => {
    const nextPreferences = { metric: nextMetric, windowDays };
    setPreferences(nextPreferences);
    saveUsagePagePreferences(nextPreferences);
    if (opensVoice && nextMetric !== "voice") onScopeChange(requestedScope);
  };
  const onUsageKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      isCommandPaletteOpen() ||
      isModelPickerOpen()
    )
      return;
    const command = resolveUsageShortcut(event, keybindings);
    const metricOption = METRIC_OPTIONS.find((option) => option.command === command);
    const periodOption = WINDOW_OPTIONS.find((option) => option.command === command);
    if (!metricOption && !periodOption) return;
    event.preventDefault();
    event.stopPropagation();
    if (metricOption) selectMetric(metricOption.value);
    if (periodOption && !showingLimits && !showingMonth) selectWindow(periodOption.days);
  });
  useEffect(() => {
    globalThis.window.addEventListener("keydown", onUsageKeyDown, true);
    return () => globalThis.window.removeEventListener("keydown", onUsageKeyDown, true);
  }, []);

  const refreshWindow = () => {
    if (showingMade) {
      madeShown.refresh();
      return;
    }
    if (showingVoice) {
      voiceShown.refresh();
      return;
    }
    if (showingLimits) {
      const refreshes: Promise<unknown>[] = [];
      for (const [environmentId, presentation] of presentations) {
        if (
          permitted.has(environmentId) &&
          presentation.connection.phase === "connected" &&
          presentation.serverConfig !== null
        ) {
          refreshes.push(refreshProviders({ environmentId, input: {} }));
        }
      }
      void Promise.allSettled(refreshes);
      return;
    }
    const nextWindow = makeWindow(windowDays, undefined, isPast24Hours ? "hour" : "day");
    if (
      nextWindow.sinceDay === window.sinceDay &&
      nextWindow.untilDay === window.untilDay &&
      nextWindow.sinceTime === window.sinceTime &&
      nextWindow.untilTime === window.untilTime
    ) {
      refresh();
    } else {
      setWindowSelection({ days: windowDays, window: nextWindow });
    }
  };
  const windowLabel =
    isPast24Hours && window.sinceTime !== undefined && window.untilTime !== undefined
      ? `${formatDateTimeShort(window.sinceTime, clock, window.timeZone)} to ${formatDateTimeShort(window.untilTime, clock, window.timeZone)}`
      : `${formatDayShort(window.sinceDay)} to ${formatDayShort(window.untilDay)} · UTC days`;
  const filters = scopeFilters({
    scope,
    identities: overallIndex.identities,
    projects,
    dimensions: overallDimensions,
    canSeeOtherPeople,
  });
  const unpricedShare = merged.costQuality.unpricedShare;
  const unpricedWords =
    unpricedShare >= 1
      ? "No model it used has a price."
      : `${countWords(Number(report?.pricing.unpricedModelEntries ?? 0), "entry", "entries")} of models without a price are left out.`;
  const oneMate =
    dimensions.mates.length === 1
      ? [
          dimensions.mates[0]!.mateName,
          dimensions.mates[0]!.projectName,
          dimensions.mates[0]!.owner?.name,
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
  type Read = typeof read;
  const said = (read: Read) => !(read.kind === "reading" || (read.kind === "read" && !read.stale));
  const sectionStatus = (section: Read, label: string) =>
    settling ||
    !said(section) ||
    (read.kind === "read" && read.stale && section.kind === "read") ? null : (
      <div className="px-5 py-3">
        <UsageReadStatus read={section} label={label} onRetry={refresh} />
      </div>
    );

  return (
    <SettingsRoutePage>
      <SettingsBarEnd>
        <Button
          onClick={refreshWindow}
          aria-label={showingLimits ? "Refresh limits" : "Refresh usage"}
          size="bar-sm"
          variant="ghost"
        >
          {/* A read under way spins here, never a line that comes and goes on the page. */}
          {(
            showingVoice
              ? voiceShown.shown.state === "reading"
              : showingMade
                ? madeShown.shown.state === "reading"
                : showingLimits
                  ? limits.page.reading && baseline !== "unavailable"
                  : settling
          ) ? (
            <Spinner />
          ) : (
            <RefreshCwIcon />
          )}
          <span className="max-sm:hidden">Refresh</span>
        </Button>
      </SettingsBarEnd>
      <SettingsPageContainer>
        <SettingsViews<UsageMetric>
          label="Usage metric"
          onChange={selectMetric}
          value={metric}
          views={METRIC_OPTIONS.filter((option) => !(costsHidden && option.value === "cost")).map(
            (option) => ({
              value: option.value,
              label: (
                <ShortcutHint shortcut={shortcutOf(option)}>
                  <span>{option.label}</span>
                </ShortcutHint>
              ),
            }),
          )}
        >
          {showingLimits || showingMonth ? null : (
            <UsageScopeFilters
              filters={filters}
              scope={scope}
              identities={identities}
              projects={projects}
              dimensions={dimensions}
              labels={labels}
              onScopeChange={onScopeChange}
            />
          )}
          {/* The period does not apply to Limits: it stays where it stands, off, so nothing moves. */}
          {showingMonth ? (
            <SettingsChoice
              label="Usage period"
              onChange={() => {}}
              options={[{ value: "month", label: voiceShown.name }]}
              value="month"
            />
          ) : (
            <SettingsChoice
              disabled={showingLimits}
              label="Usage period"
              onChange={selectPeriod}
              options={WINDOW_OPTIONS.map((option) => ({
                value: String(option.days),
                label: (
                  <ShortcutHint shortcut={shortcutOf(option)}>
                    <span>{option.label}</span>
                  </ShortcutHint>
                ),
              }))}
              value={windowValue}
            />
          )}
        </SettingsViews>
        {showingVoice ? (
          <VoiceMonthUsage month={voiceShown} />
        ) : showingMade ? (
          <MadeMonthUsage month={madeShown} />
        ) : showingLimits ? (
          baseline === "unavailable" ? (
            <Card>
              <EmptyState
                action={<InlineButton onClick={identityRead.refresh}>Try again</InlineButton>}
                size="list"
              >
                Subscription limits could not be read.
              </EmptyState>
            </Card>
          ) : (
            <UsageLimitsSection
              now={limitsNow}
              limits={limits}
              unavailableNames={[]}
              onRetry={refreshWindow}
            />
          )
        ) : noTotals ? (
          <Card>
            <EmptyState
              action={
                read.kind === "unavailable" ? (
                  <InlineButton onClick={refresh}>Try again</InlineButton>
                ) : undefined
              }
              size="list"
            >
              {state.message}
            </EmptyState>
          </Card>
        ) : (
          <>
            <Card>
              <div className="flex min-w-0 flex-col gap-1 px-5 pt-4 pb-5">
                {settling ? (
                  <UsageSummarySkeleton />
                ) : (
                  <>
                    <p className="m-0 text-display font-semibold text-foreground tabular-nums">
                      {metric === "cost"
                        ? unpricedShare === 1
                          ? "Unpriced"
                          : formatUsd(merged.costUsd)
                        : formatTokens(merged.totalTokens)}
                      {metric === "cost" && unpricedShare > 0 && unpricedShare < 1 ? (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button className="ms-1.5 align-baseline" variant="bare">
                                <span className="text-body font-normal text-muted-foreground underline decoration-dotted underline-offset-4">
                                  partial
                                </span>
                              </Button>
                            }
                          />
                          <TooltipPopup variant="rich">{unpricedWords}</TooltipPopup>
                        </Tooltip>
                      ) : null}
                    </p>
                    <Text render={<p />} variant="description">
                      {metric === "cost"
                        ? "What the agents’ work is worth at list prices. It is not what you pay."
                        : "What the agents processed, in tokens."}
                    </Text>
                    {costsHidden ? (
                      <Text render={<p />} variant="note">
                        {COSTS_HIDDEN}
                      </Text>
                    ) : null}
                    {report?.coverageMore || report?.groupsMore ? (
                      <Text render={<p />} variant="note" role="status">
                        This report contains more sources or groups than can be shown.
                      </Text>
                    ) : null}
                    {said(read) ? (
                      <UsageReadStatus read={read} label="usage" onRetry={refresh} />
                    ) : null}
                  </>
                )}
              </div>
              {sectionStatus(sections.periods, isPast24Hours ? "hourly usage" : "daily usage")}
              <div className="px-5 pb-4">
                {settling || sections.periods.kind !== "read" ? (
                  <div className="ml-16 flex flex-col gap-1" aria-hidden>
                    {/* The chart with its legend and the card's foot. */}
                    <Loading height={298} label="Usage" shape="area" />
                    <span className="text-3xs">&nbsp;</span>
                  </div>
                ) : metric === "cost" && unpricedShare === 1 ? (
                  <Text render={<p />} variant="description">
                    Recorded tokens have no usable prices.
                  </Text>
                ) : (
                  <UsageProviderChart
                    providers={activeProviders}
                    days={days}
                    daily={merged.daily}
                    hours={hours}
                    hourly={merged.hourly}
                    metric={metric}
                    resolution={isPast24Hours ? "hour" : "day"}
                    timeZone={window.timeZone}
                  />
                )}
              </div>
              {/* What it is counted from, at the card's foot: read when somebody asks, not first. */}
              {settling ? null : (
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-border px-5 py-3">
                  <Text variant="note">
                    {[
                      sessionsLabel,
                      windowLabel,
                      oneMate,
                      ...(costsHidden ? [] : nativeCosts.map((cost) => cost.value)),
                    ]
                      .filter((part) => part !== "")
                      .join(" · ")}
                    {whoSummary}
                  </Text>
                  <UsageAutomatedBudget />
                </div>
              )}
              {metric === "tokens" ? (
                <UsageTotals
                  totals={settling ? null : merged}
                  unknown={report?.totals.unknownComponents !== "0"}
                />
              ) : null}
            </Card>
            <SettingsGroup
              action={
                <>
                  <span className="max-sm:hidden">
                    <SettingsChoice
                      label="Split by"
                      onChange={setSplit}
                      options={splitOptions}
                      value={split}
                    />
                  </span>
                  <span className="sm:hidden">
                    <Select
                      value={split}
                      onValueChange={(value) => {
                        const option = splitOptions.find((entry) => entry.value === value);
                        if (option !== undefined) setSplit(option.value);
                      }}
                    >
                      <SelectTrigger aria-label="Split by" size="compact">
                        <SelectValue>
                          {splitOptions.find((option) => option.value === split)?.label}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectPopup align="end" alignItemWithTrigger={false}>
                        {splitOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                  </span>
                </>
              }
              line={
                split === "model"
                  ? "A turn can use several models: each counts what it used."
                  : undefined
              }
              title="Where it went"
            >
              {split === "model" ? sectionStatus(sections.models, "model usage") : null}
              {split === "agent" ? sectionStatus(sections.providers, "coding agent usage") : null}
              {settling ? (
                <UsageSplitSkeleton />
              ) : split === "person" || split === "project" || split === "mate" ? (
                <UsageWhoRows
                  dimension={split}
                  dimensions={dimensions}
                  metric={dimensionMetric}
                  unpriced={unpriced}
                  period={
                    report === null
                      ? null
                      : { since: report.query.since, until: report.query.until }
                  }
                  scope={scope}
                  onScopeChange={onScopeChange}
                />
              ) : split === "agent" ? (
                <UsageAgentRows
                  metric={dimensionMetric}
                  providers={activeProviders.flatMap((provider) =>
                    merged.providers.filter((entry) => entry.provider === provider),
                  )}
                  unpriced={unpriced}
                />
              ) : split === "model" ? (
                <UsageModelRows
                  metric={dimensionMetric}
                  models={splitModels}
                  onOpen={setOpenModel}
                  read={sections.models.kind === "read"}
                  unpriced={unpriced}
                />
              ) : (
                <UsagePeriodRows
                  label={(period) =>
                    "hourStart" in period
                      ? formatDateTimeShort(period.hourStart, clock, window.timeZone)
                      : formatDayShort(period.day)
                  }
                  metric={dimensionMetric}
                  periods={splitPeriods}
                  providers={activeProviders}
                  read={sections.periods.kind === "read"}
                  unpriced={unpriced}
                />
              )}
            </SettingsGroup>
          </>
        )}
        {!showingLimits && !showingMonth && !settling && report !== null ? (
          <UsageCoverage
            report={report}
            labels={labels}
            now={limitsNow}
            onMate={(mate) => onScopeChange({ ...scope, mate: mate as EnvironmentId })}
          />
        ) : null}
      </SettingsPageContainer>
      {openModel === null ? null : (
        <UsageModelDialog
          model={openModel}
          input={window}
          scope={scope}
          metric={dimensionMetric}
          chartWindow={{
            days,
            hours,
            resolution: isPast24Hours ? "hour" : "day",
            timeZone: window.timeZone,
          }}
          onClose={() => setOpenModel(null)}
        />
      )}
    </SettingsRoutePage>
  );
}

const USAGE_TOTALS = [
  ["Processed tokens", "totalTokens"],
  ["Cached input", "cachedInputTokens"],
  ["Uncached input", "uncachedInputTokens"],
  ["Output", "outputTokens"],
  ["Cache write", "cacheCreationTokens"],
] as const;

/** The tokens by kind, at the total's card's foot. */
function UsageTotals({
  totals,
  unknown,
}: {
  readonly totals: MergedUsage | null;
  readonly unknown: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-rule px-5 py-4 md:grid-cols-5">
      {USAGE_TOTALS.map(([label, key]) => (
        <div className="flex min-w-0 flex-col gap-0.5" key={key}>
          <Text variant="label">{label}</Text>
          <span className="text-emphasis font-medium text-foreground tabular-nums">
            {totals === null
              ? // Its line, empty.
                "\u00a0"
              : unknown && key !== "totalTokens"
                ? "Unknown"
                : formatTokens(totals[key])}
          </span>
        </div>
      ))}
    </div>
  );
}

interface UsageScopeFilter {
  readonly dimension: "person" | "project";
  readonly all: string;
  readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
}

/**
 * Who and which project, as the page offers to narrow them: owners are current attribution;
 * project choices come from HQ identity rather than activity.
 */
function scopeFilters(input: {
  readonly scope: UsageScope;
  readonly identities: UsageEnvironmentIdentities;
  readonly projects: ReadonlyMap<string, string>;
  readonly dimensions: UsageDimensions;
  readonly canSeeOtherPeople: boolean;
}): ReadonlyArray<UsageScopeFilter> {
  const { scope, identities, projects, dimensions } = input;
  const people = dimensions.people.flatMap((person) =>
    person.owner === null ? [] : [{ value: person.owner.id, label: person.owner.name }],
  );
  const projectOptions = [...projects].map(([id, name]) => ({
    value: id,
    label:
      [...projects.values()].filter((other) => other === name).length > 1
        ? `${name} (${id})`
        : name,
  }));
  const filters: UsageScopeFilter[] = [
    ...(input.canSeeOtherPeople && dimensions.visible.person
      ? [{ dimension: "person" as const, all: "Everyone", options: people }]
      : []),
    ...(projects.size > 1 || scope.project !== undefined || scope.legacyProject !== undefined
      ? [{ dimension: "project" as const, all: "Every project", options: projectOptions }]
      : []),
  ];
  // A chosen value the lists no longer hold stays chosen, under its name where it is known.
  return filters.map((filter) => {
    const value = scope[filter.dimension];
    if (value === undefined || filter.options.some((option) => option.value === value))
      return filter;
    return {
      ...filter,
      options: [
        ...filter.options,
        {
          value,
          label:
            filter.dimension === "person"
              ? (scopeOwner(identities, value)?.name ?? value)
              : (projects.get(value) ?? value),
        },
      ],
    };
  });
}

/**
 * The scope at the views line's end: a choice of person and of project where the page offers one,
 * and what else narrows it (a Mate, or a scope the address names that no choice offers) as a press
 * that clears it.
 */
function UsageScopeFilters({
  filters,
  scope,
  identities,
  projects,
  dimensions,
  labels,
  onScopeChange,
}: {
  readonly filters: ReadonlyArray<UsageScopeFilter>;
  readonly scope: UsageScope;
  readonly identities: UsageEnvironmentIdentities;
  readonly projects: ReadonlyMap<string, string>;
  readonly dimensions: UsageDimensions;
  readonly labels: ReadonlyMap<EnvironmentId, string>;
  readonly onScopeChange: (scope: UsageScope) => void;
}) {
  const offered = new Set(filters.map((filter) => filter.dimension));
  const chips: { dimension: UsageDimension; label: string; owner: UsageEnvironmentOwner | null }[] =
    [];
  if (scope.person !== undefined && !offered.has("person")) {
    const owner = scopeOwner(identities, scope.person);
    chips.push({ dimension: "person", label: owner?.name ?? scope.person, owner });
  }
  if ((scope.project !== undefined || scope.legacyProject !== undefined) && !offered.has("project"))
    chips.push({
      dimension: "project",
      label:
        scope.legacyProject ??
        projects.get(scope.project ?? "") ??
        scope.project ??
        "Unknown project",
      owner: null,
    });
  if (scope.mate !== undefined) {
    const mate = dimensions.mates.find((row) => row.environmentId === scope.mate);
    chips.push({
      dimension: "mate",
      label: mate?.mateName ?? labels.get(scope.mate) ?? scope.mate,
      owner: null,
    });
  }
  return (
    <>
      {chips.map((chip) => (
        <Button
          aria-label={`Clear ${chip.label}`}
          key={chip.dimension}
          onClick={() => onScopeChange(withoutScope(scope, chip.dimension))}
          size="sm"
          variant="ghost"
        >
          {chip.owner === null ? null : (
            <PersonAvatar name={chip.owner.name} picture={chip.owner.avatarUrl} size={16} />
          )}
          <span className="max-w-40 truncate">{chip.label}</span>
          <XIcon aria-hidden />
        </Button>
      ))}
      {filters.map((filter) => {
        const value = scope[filter.dimension] ?? ALL;
        return (
          <Select
            key={filter.dimension}
            value={value}
            onValueChange={(next) => {
              onScopeChange(
                next === ALL || next === null
                  ? withoutScope(scope, filter.dimension)
                  : {
                      ...scope,
                      ...(filter.dimension === "project" ? { legacyProject: undefined } : {}),
                      [filter.dimension]: next,
                    },
              );
            }}
          >
            <SelectTrigger
              aria-label={`Usage ${filter.dimension}`}
              size="compact"
              variant="ghost"
              className="w-auto min-w-0"
            >
              <SelectValue>
                {filter.options.find((option) => option.value === value)?.label ?? filter.all}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              <SelectItem value={ALL}>{filter.all}</SelectItem>
              {filter.options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        );
      })}
    </>
  );
}

/** A control's keyboard shortcut in a tooltip, when it has one. */
function ShortcutHint({
  shortcut,
  children,
}: {
  readonly shortcut: string | null;
  readonly children: React.ReactElement;
}) {
  if (shortcut === null) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side="bottom">{shortcut}</TooltipPopup>
    </Tooltip>
  );
}

/** The total's place while the report is read: its figure, its words and its line. The chart's spinner says it. */
function UsageSummarySkeleton() {
  return <div aria-hidden className="h-20.5" />;
}

/** Where it went's rows while the report is read. */
function UsageSplitSkeleton() {
  return <Loading height={224} label="Where it went" shape="area" />;
}
