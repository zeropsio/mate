import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { safeErrorLogAttributes } from "@t3tools/client-runtime/errors";
import {
  agentIdForDriverKind,
  agentIdForProviderInstance,
  defaultInstanceIdForAgent,
  defaultInstanceIdForDriver,
  type EnvironmentId,
  PROVIDER_DISPLAY_NAMES,
  ProviderDriverKind,
  type ProviderInstanceConfig,
  type ProviderInstanceId,
  resolveProviderInstanceEnabled,
  type ServerProvider,
} from "@t3tools/contracts";
import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Result from "effect/Result";
import { ChevronRightIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";

import { isElectron } from "~/env";
import { usePrimarySessionState } from "~/environments/primary";
import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "~/hooks/useSettings";
import { stackedThreadToast, toastManager } from "~/lib/toasts";
import { resolveAppModelSelectionState } from "~/modelSelection";
import { useEnvironment, type EnvironmentPresentation } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { getRelativeTimeState } from "~/timestampFormat";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentSessionState } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { useTryMateAgain } from "~/zerops/accountEnvironments";
import { usePlatformCapabilities } from "~/zerops/usePlatformCapabilities";
import { useEnvironmentProjectRef } from "~/zerops/useZeropsFeeds";
import {
  isProviderSettingsUpdateCandidate,
  isProviderUpdateActive,
  type ProviderSettingsUpdateCandidate,
} from "../ProviderUpdateLaunchNotification.logic";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Failure } from "../ui/failure";
import { List } from "../ui/list";
import { Loading } from "../ui/loading";
import { PageHeader } from "../ui/page-header";
import { Row } from "../ui/row";
import { SectionHeader } from "../ui/section";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { ZeropsHostedFrame } from "../zerops/landing/ZeropsHostedFrame";
import { PageTrail } from "../zerops/system";
import { MateAgentLogins } from "../zerops/useMateAgents";
import { AddProviderInstanceDialog } from "./AddProviderInstanceDialog";
import { agentSettingsInstanceLabel, type AgentSettingsTarget } from "./agentSettingsLocation";
import { OpenCodeProviderKeys } from "./OpenCodeProviderKeys";
import { ProviderInstanceCard } from "./ProviderInstanceCard";
import {
  resolvePrimaryOperateAccess,
  resolveRemoteOperateAccess,
  type ProviderOperateAccess,
} from "./agentSettingsAccess";
import { DRIVER_OPTIONS, getDriverOption } from "./providerDriverMeta";
import {
  buildProviderInstanceUpdatePatch,
  defaultProviderInstanceConfig,
} from "./SettingsPanels.logic";
import { SettingResetButton } from "./settingsLayout";
import { UsageProviderSettings } from "./UsageProviderSettings";

type NavigateAgentSettings = (
  target: AgentSettingsTarget,
  options?: { readonly replace: boolean },
) => void;

interface AgentSettingsProps {
  readonly environmentId: EnvironmentId | null;
  readonly environmentLabel: string;
  readonly target: AgentSettingsTarget;
  readonly onNavigate: NavigateAgentSettings;
  readonly mateLogins?: boolean | undefined;
}

/** Local and paired environments have no project Settings frame. */
export function EnvironmentAgentsPage({
  environmentId,
  environmentLabel,
  target,
  onNavigate,
  mateLogins,
}: AgentSettingsProps) {
  const detail =
    target.agents === "usage" ? "Usage sources" : agentSettingsInstanceLabel(target.instanceId);
  return (
    <ZeropsHostedFrame bar={false} width="page">
      <div className="grid min-w-0 gap-6">
        <PageHeader
          title={environmentLabel}
          trail={
            <PageTrail
              trail={
                detail === undefined
                  ? [{ label: "Agents" }]
                  : [
                      { label: "Agents", onClick: () => onNavigate({ agents: "providers" }) },
                      { label: detail },
                    ]
              }
            />
          }
        />
        <AgentSettings
          environmentId={environmentId}
          environmentLabel={environmentLabel}
          onNavigate={onNavigate}
          mateLogins={mateLogins}
          target={target}
        />
      </div>
    </ZeropsHostedFrame>
  );
}

export function AgentSettings({ environmentId, ...props }: AgentSettingsProps) {
  const environment = useEnvironment(environmentId);
  if (environment === null) {
    return <Loading label={`Connecting to ${props.environmentLabel}`} shape="rows" count={3} />;
  }
  const accessProps = { ...props, environment };
  if (environment.entry.target._tag !== "PrimaryConnectionTarget") {
    return <RemoteAgentSettings {...accessProps} />;
  }
  return isElectron ? (
    <AgentSettingsAccess {...accessProps} operateAccess="granted" />
  ) : (
    <PrimaryAgentSettings {...accessProps} />
  );
}

type AccessProps = Omit<AgentSettingsProps, "environmentId"> & {
  readonly environment: EnvironmentPresentation;
};

function PrimaryAgentSettings(props: AccessProps) {
  const session = usePrimarySessionState();
  return (
    <AgentSettingsAccess
      {...props}
      operateAccess={resolvePrimaryOperateAccess({
        session: session.data,
        isPending: session.isPending,
        hasError: session.error !== null,
      })}
    />
  );
}

function RemoteAgentSettings(props: AccessProps) {
  const session = useEnvironmentSessionState(props.environment.environmentId);
  return (
    <AgentSettingsAccess
      {...props}
      operateAccess={resolveRemoteOperateAccess({
        session: session.data,
        isPending: session.isPending,
        hasError: session.hasError,
      })}
    />
  );
}

function AgentSettingsAccess({
  environment,
  environmentLabel,
  target,
  onNavigate,
  mateLogins,
  operateAccess,
}: AccessProps & { readonly operateAccess: ProviderOperateAccess }) {
  const { environmentId, connection } = environment;
  const config = useEnvironmentQuery(
    serverEnvironment.configProjection({ environmentId, input: {} }),
  );
  const nativeProject = useEnvironmentProjectRef(environmentId);
  const capabilities = usePlatformCapabilities(environmentId);
  const tryAgain = useTryMateAgain();
  const readOnly = operateAccess === "denied" || (nativeProject !== null && !capabilities.operate);

  if (connection.phase === "error" || connection.phase === "offline") {
    return (
      <Failure
        cause={`Could not connect to ${environmentLabel}`}
        action={
          nativeProject === null ? undefined : (
            <Button onClick={() => tryAgain(environmentId)} size="sm" variant="secondary">
              Try again
            </Button>
          )
        }
      />
    );
  }
  if (connection.phase === "connected" && config.data === null && config.error !== null) {
    return <Failure cause={`Could not read agent settings on ${environmentLabel}`} />;
  }
  if (connection.phase !== "connected" || config.data === null || operateAccess === "pending") {
    return <Loading label={`Reading agents on ${environmentLabel}`} shape="rows" count={3} />;
  }
  const { config: serverConfig } = config.data;
  return (
    <div className="grid min-w-0 gap-4" data-zerops-surface="mate-agent-settings">
      {readOnly ? (
        <Text render={<p />} variant="description">
          This session can view agent settings. Changing them requires permission to operate{" "}
          {environmentLabel}.
        </Text>
      ) : null}
      {target.agents === "usage" ? (
        <UsageProviderSettings
          environmentId={environmentId}
          environmentLabel={environmentLabel}
          sources={serverConfig.settings.usageLimitSources}
          readOnly={readOnly}
        />
      ) : (
        <ProviderInstances
          environmentId={environmentId}
          environmentLabel={environmentLabel}
          instanceId={target.instanceId}
          onNavigate={onNavigate}
          readOnly={readOnly}
          mateLogins={mateLogins}
          serverProviders={serverConfig.providers}
        />
      )}
    </div>
  );
}

function withoutProviderInstanceKey<V>(
  record: Readonly<Record<ProviderInstanceId, V>> | undefined,
  key: ProviderInstanceId,
): Record<ProviderInstanceId, V> {
  const next = { ...record } as Record<ProviderInstanceId, V>;
  delete next[key];
  return next;
}

function withoutProviderInstanceFavorites(
  favorites: ReadonlyArray<{ readonly provider: ProviderInstanceId; readonly model: string }>,
  instanceId: ProviderInstanceId,
) {
  return favorites.filter((favorite) => favorite.provider !== instanceId);
}

function ProviderLastChecked({ lastCheckedAt }: { lastCheckedAt: string | null }) {
  useSecondsNowMs(lastCheckedAt !== null);
  const lastCheckedRelative = getRelativeTimeState(lastCheckedAt);

  if (lastCheckedRelative.status === "missing") {
    return null;
  }

  if (lastCheckedRelative.status === "invalid") {
    return <span className="text-2xs text-muted-foreground/50">Checked unavailable</span>;
  }

  return (
    <span className="text-2xs text-muted-foreground/60">
      {lastCheckedRelative.suffix ? (
        <>
          Checked <span className="font-mono tabular-nums">{lastCheckedRelative.value}</span>{" "}
          {lastCheckedRelative.suffix}
        </>
      ) : (
        <>Checked {lastCheckedRelative.value}</>
      )}
    </span>
  );
}

const PROVIDER_SETTINGS = DRIVER_OPTIONS.map((definition) => ({ provider: definition.value }));

function ProviderInstances({
  environmentId,
  environmentLabel,
  instanceId,
  onNavigate,
  readOnly,
  mateLogins,
  serverProviders,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly instanceId: ProviderInstanceId | undefined;
  readonly onNavigate: NavigateAgentSettings;
  readonly readOnly: boolean;
  readonly mateLogins: boolean | undefined;
  readonly serverProviders: ReadonlyArray<ServerProvider>;
}) {
  const settings = useEnvironmentSettings(environmentId);
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  const refreshServerProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const updateProvider = useAtomCommand(serverEnvironment.updateProvider, {
    reportFailure: false,
  });
  const [isRefreshingProviders, setIsRefreshingProviders] = useState(false);
  const [isAddInstanceDialogOpen, setIsAddInstanceDialogOpen] = useState(false);
  const [updatingProviderInstanceIds, setUpdatingProviderInstanceIds] = useState<
    ReadonlySet<ProviderInstanceId>
  >(() => new Set());
  const refreshingRef = useRef(false);
  const updatingInstanceIdsRef = useRef<Set<ProviderInstanceId>>(new Set());

  const providerUpdateCandidateByInstanceId = useMemo(
    () =>
      new Map(
        serverProviders
          .filter(isProviderSettingsUpdateCandidate)
          .map((candidate) => [candidate.instanceId, candidate]),
      ),
    [serverProviders],
  );
  const visibleProviderSettings = PROVIDER_SETTINGS.filter(
    (providerSettings) =>
      providerSettings.provider !== "cursor" ||
      serverProviders.some(
        (provider) =>
          provider.instanceId === defaultInstanceIdForDriver(ProviderDriverKind.make("cursor")),
      ),
  );
  const textGenerationModelSelection = resolveAppModelSelectionState(settings, serverProviders);
  const textGenInstanceId = textGenerationModelSelection.instanceId;
  const lastCheckedAt =
    serverProviders.length > 0
      ? serverProviders.reduce(
          (latest, provider) => (provider.checkedAt > latest ? provider.checkedAt : latest),
          serverProviders[0]!.checkedAt,
        )
      : null;

  const refreshProviders = useCallback(() => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setIsRefreshingProviders(true);
    void (async () => {
      const result = await refreshServerProviders({
        environmentId,
        input: { refreshModels: true },
      });
      refreshingRef.current = false;
      setIsRefreshingProviders(false);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        console.warn("Failed to refresh providers", {
          operation: "refresh-providers",
          environmentId,
          ...safeErrorLogAttributes(squashAtomCommandFailure(result)),
        });
      }
    })();
  }, [environmentId, refreshServerProviders]);

  const runProviderUpdate = useCallback(
    async (candidate: ProviderSettingsUpdateCandidate) => {
      // Ref-based re-entry guard, mirroring refreshProviders: a state updater
      // may run after this function returns, so it cannot gate the dispatch.
      if (updatingInstanceIdsRef.current.has(candidate.instanceId)) {
        return;
      }
      updatingInstanceIdsRef.current.add(candidate.instanceId);
      setUpdatingProviderInstanceIds((previous) => new Set(previous).add(candidate.instanceId));

      const result = await updateProvider({
        environmentId,
        input: {
          provider: candidate.driver,
          instanceId: candidate.instanceId,
        },
      });
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: `Could not update ${PROVIDER_DISPLAY_NAMES[candidate.driver] ?? candidate.driver}`,
            description:
              error instanceof Error
                ? error.message
                : "The provider update command could not be started.",
          }),
        );
      }
      updatingInstanceIdsRef.current.delete(candidate.instanceId);
      setUpdatingProviderInstanceIds((previous) => {
        if (!previous.has(candidate.instanceId)) {
          return previous;
        }
        const next = new Set(previous);
        next.delete(candidate.instanceId);
        return next;
      });
    },
    [environmentId, updateProvider],
  );

  interface InstanceRow {
    readonly instanceId: ProviderInstanceId;
    readonly instance: ProviderInstanceConfig;
    readonly driver: ProviderDriverKind;
    readonly isDefault: boolean;
    readonly isDirty?: boolean;
  }

  const instancesByDriver = new Map<
    ProviderDriverKind,
    Array<[ProviderInstanceId, ProviderInstanceConfig]>
  >();
  for (const [rawId, instance] of Object.entries(settings.providerInstances)) {
    const driver = instance.driver;
    const list = instancesByDriver.get(driver) ?? [];
    list.push([rawId as ProviderInstanceId, instance]);
    instancesByDriver.set(driver, list);
  }

  const defaultSlotIdsBySource = new Set<string>(
    visibleProviderSettings.map((providerSettings) =>
      String(defaultInstanceIdForDriver(providerSettings.provider)),
    ),
  );

  const rows: InstanceRow[] = [];
  const visibleDriverKinds = new Set<ProviderDriverKind>(
    visibleProviderSettings.map((providerSettings) => providerSettings.provider),
  );

  for (const providerSettings of visibleProviderSettings) {
    type LegacyProviderSettings = (typeof settings.providers)[keyof typeof settings.providers];
    const legacyProviders = settings.providers as Record<string, LegacyProviderSettings>;
    const defaultLegacyProviders = DEFAULT_UNIFIED_SETTINGS.providers as Record<
      string,
      LegacyProviderSettings
    >;
    const driver = providerSettings.provider;
    const defaultInstanceId = defaultInstanceIdForDriver(driver);
    const explicitInstance = settings.providerInstances[defaultInstanceId];
    // A remote device may run a server version whose settings predate this
    // driver, so the legacy mirror can be absent. Without either an explicit
    // instance or a legacy blob there is nothing to render for the slot.
    const legacyConfig = legacyProviders[providerSettings.provider];
    const defaultLegacyConfig = defaultLegacyProviders[providerSettings.provider];
    const effectiveInstance: ProviderInstanceConfig | undefined =
      explicitInstance ?? defaultProviderInstanceConfig(settings, driver);
    // Only the default slot depends on the legacy blob; custom instances for
    // the driver must still render even when the slot has nothing to show.
    if (effectiveInstance !== undefined) {
      const isDirty =
        explicitInstance !== undefined || !Equal.equals(legacyConfig, defaultLegacyConfig);
      rows.push({
        instanceId: defaultInstanceId,
        instance: effectiveInstance,
        driver,
        isDefault: true,
        isDirty,
      });
    }
    for (const [id, instance] of instancesByDriver.get(providerSettings.provider) ?? []) {
      if (id === defaultInstanceId) continue;
      rows.push({ instanceId: id, instance, driver: instance.driver, isDefault: false });
    }
  }
  for (const [driver, list] of instancesByDriver) {
    if (visibleDriverKinds.has(driver)) continue;
    for (const [id, instance] of list) {
      rows.push({
        instanceId: id,
        instance,
        driver: instance.driver,
        isDefault: defaultSlotIdsBySource.has(String(id)),
      });
    }
  }

  const requestedAgent = agentIdForProviderInstance(instanceId);
  const selectedRow =
    rows.find((row) => row.instanceId === instanceId) ??
    (requestedAgent === undefined
      ? undefined
      : rows.find((row) => row.instanceId === defaultInstanceIdForAgent(requestedAgent)));

  const updateProviderInstance = (
    row: InstanceRow,
    next: ProviderInstanceConfig,
    options?: {
      readonly textGenerationModelSelection?: Parameters<
        typeof buildProviderInstanceUpdatePatch
      >[0]["textGenerationModelSelection"];
    },
  ) => {
    updateSettings(
      buildProviderInstanceUpdatePatch({
        settings,
        instanceId: row.instanceId,
        instance: next,
        driver: row.driver,
        isDefault: row.isDefault,
        textGenerationModelSelection: options?.textGenerationModelSelection,
      }),
    );
  };

  const deleteProviderInstance = (id: ProviderInstanceId) => {
    updateSettings({
      providerInstances: withoutProviderInstanceKey(settings.providerInstances, id),
    });
  };

  const updateProviderModelPreferences = (
    instanceId: ProviderInstanceId,
    next: {
      readonly hiddenModels: ReadonlyArray<string>;
      readonly modelOrder: ReadonlyArray<string>;
    },
  ) => {
    const hiddenModels = [...new Set(next.hiddenModels.filter((slug) => slug.trim().length > 0))];
    const modelOrder = [...new Set(next.modelOrder.filter((slug) => slug.trim().length > 0))];
    const rest = withoutProviderInstanceKey(settings.providerModelPreferences, instanceId);
    updateSettings({
      providerModelPreferences:
        hiddenModels.length === 0 && modelOrder.length === 0
          ? rest
          : {
              ...rest,
              [instanceId]: {
                hiddenModels,
                modelOrder,
              },
            },
    });
  };

  const updateProviderFavoriteModels = (
    instanceId: ProviderInstanceId,
    nextFavoriteModels: ReadonlyArray<string>,
  ) => {
    const favoriteModels = [
      ...new Set(
        Arr.filterMap(nextFavoriteModels, (slug) => {
          const trimmedSlug = slug.trim();
          return trimmedSlug.length > 0 ? Result.succeed(trimmedSlug) : Result.failVoid;
        }),
      ),
    ];
    updateSettings({
      favorites: [
        ...withoutProviderInstanceFavorites(settings.favorites, instanceId),
        ...favoriteModels.map((model) => ({ provider: instanceId, model })),
      ],
    });
  };

  const resetDefaultInstance = (driverKind: ProviderDriverKind) => {
    type LegacyProviderSettings = (typeof settings.providers)[keyof typeof settings.providers];
    const defaultLegacyProviders = DEFAULT_UNIFIED_SETTINGS.providers as Record<
      string,
      LegacyProviderSettings | undefined
    >;
    const defaultInstanceId = defaultInstanceIdForDriver(driverKind);
    const defaultLegacyProvider = defaultLegacyProviders[driverKind];
    if (defaultLegacyProvider === undefined) return;
    updateSettings({
      providers: {
        ...settings.providers,
        [driverKind]: defaultLegacyProvider,
      } as typeof settings.providers,
      providerInstances: withoutProviderInstanceKey(settings.providerInstances, defaultInstanceId),
    });
  };

  const renderProviderInstance = (row: InstanceRow, mode: "list" | "editor") => {
    const driverOption = getDriverOption(row.driver);
    const liveProvider = serverProviders.find(
      (candidate) => candidate.instanceId === row.instanceId,
    );
    const updateCandidate = providerUpdateCandidateByInstanceId.get(row.instanceId);
    const isInstanceUpdateRunning =
      updateCandidate !== undefined &&
      (updatingProviderInstanceIds.has(updateCandidate.instanceId) ||
        isProviderUpdateActive(updateCandidate));
    const showInlineUpdateButton = updateCandidate !== undefined;
    const canRunInlineUpdate = updateCandidate !== undefined && !isInstanceUpdateRunning;
    const modelPreferences = settings.providerModelPreferences?.[row.instanceId] ?? {
      hiddenModels: [],
      modelOrder: [],
    };
    const favoriteModels = Arr.filterMap(settings.favorites, (favorite) =>
      favorite.provider === row.instanceId ? Result.succeed(favorite.model) : Result.failVoid,
    );
    const resetLabel = driverOption?.label ?? String(row.driver);

    return (
      <ProviderInstanceCard
        key={row.instanceId}
        instanceId={row.instanceId}
        instance={row.instance}
        driverOption={driverOption}
        liveProvider={liveProvider}
        mode={mode}
        onSelect={
          mode === "list"
            ? () => onNavigate({ agents: "providers", instanceId: row.instanceId })
            : undefined
        }
        readOnly={readOnly}
        setup={
          mode === "editor" && row.driver === "opencode" && row.isDefault ? (
            <OpenCodeProviderKeys environmentId={environmentId} readOnly={readOnly} />
          ) : null
        }
        onUpdate={(next) => {
          const wasEnabled = resolveProviderInstanceEnabled(row.instance);
          const isDisabling = next.enabled === false && wasEnabled;
          const shouldClearTextGen = isDisabling && textGenInstanceId === row.instanceId;
          updateProviderInstance(
            row,
            next,
            shouldClearTextGen
              ? {
                  textGenerationModelSelection:
                    DEFAULT_UNIFIED_SETTINGS.textGenerationModelSelection,
                }
              : undefined,
          );
        }}
        onDelete={
          mode === "editor" && !row.isDefault
            ? () => {
                deleteProviderInstance(row.instanceId);
                onNavigate({ agents: "providers" }, { replace: true });
              }
            : undefined
        }
        headerAction={
          mode === "editor" && row.isDefault && row.isDirty ? (
            <SettingResetButton
              label={`${resetLabel} provider settings`}
              onClick={() => resetDefaultInstance(row.driver)}
            />
          ) : null
        }
        hiddenModels={modelPreferences.hiddenModels}
        favoriteModels={favoriteModels}
        modelOrder={modelPreferences.modelOrder}
        onHiddenModelsChange={(hiddenModels) =>
          updateProviderModelPreferences(row.instanceId, {
            ...modelPreferences,
            hiddenModels,
          })
        }
        onFavoriteModelsChange={(next) => updateProviderFavoriteModels(row.instanceId, next)}
        onModelOrderChange={(modelOrder) =>
          updateProviderModelPreferences(row.instanceId, {
            ...modelPreferences,
            modelOrder,
          })
        }
        onRunUpdate={
          mode === "editor" && showInlineUpdateButton && updateCandidate
            ? () => {
                if (canRunInlineUpdate) void runProviderUpdate(updateCandidate);
              }
            : undefined
        }
        isUpdating={
          mode === "editor" && showInlineUpdateButton ? isInstanceUpdateRunning : undefined
        }
      />
    );
  };

  if (instanceId !== undefined) {
    if (selectedRow === undefined) {
      return <Failure cause="This provider instance is no longer available." />;
    }
    const agentId = agentIdForDriverKind(selectedRow.driver);
    return (
      <>
        <Card className="min-w-0">{renderProviderInstance(selectedRow, "editor")}</Card>
        {mateLogins && agentId !== undefined && !readOnly ? (
          <MateAgentLogins
            agentId={agentId}
            environmentId={environmentId}
            mateName={environmentLabel}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      <SectionHeader
        title="Provider instances"
        action={
          readOnly ? undefined : (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={isRefreshingProviders}
                aria-busy={isRefreshingProviders}
                onClick={refreshProviders}
              >
                {isRefreshingProviders ? <Spinner size="sm" /> : <RefreshCwIcon />}
                Refresh
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setIsAddInstanceDialogOpen(true)}
              >
                <PlusIcon />
                Add provider
              </Button>
            </div>
          )
        }
        actionWraps
      />
      <List edges>
        {rows.length === 0 ? (
          <Row size="sm" title="No providers configured." />
        ) : (
          rows.map((row) => renderProviderInstance(row, "list"))
        )}
      </List>
      <Text variant="note">
        <ProviderLastChecked lastCheckedAt={lastCheckedAt} />
      </Text>
      <List edges>
        <Row
          control={<ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />}
          pressable
          render={<button type="button" onClick={() => onNavigate({ agents: "usage" })} />}
          size="sm"
          title="Usage sources"
        />
      </List>

      {isAddInstanceDialogOpen ? (
        <AddProviderInstanceDialog
          open
          environmentId={environmentId}
          environmentLabel={environmentLabel}
          onOpenChange={setIsAddInstanceDialogOpen}
        />
      ) : null}
    </>
  );
}
