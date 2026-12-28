import type { ServerProvider } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { CollectionRead } from "../CollectionRead";
import { collectionPresentation, useEnvironmentQuery } from "../../state/query";
import { usePlatformCapabilities } from "../../zerops/usePlatformCapabilities";
import { useEnvironmentProjectRef } from "../../zerops/useZeropsFeeds";
import { zeropsMateAt } from "../../zerops/mateIdentities";
import { useZeropsMateDirectory } from "../../zerops/useZeropsMates";
import { connectionStatusText } from "@t3tools/client-runtime/connection";
import { safeErrorLogAttributes } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  defaultInstanceIdForDriver,
  defaultProviderInstanceConfig,
  type EnvironmentId,
  PROVIDER_DISPLAY_NAMES,
  ProviderDriverKind,
  type ProviderInstanceConfig,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import * as Arr from "effect/Array";
import * as Result from "effect/Result";
import { PlusIcon, RefreshCwIcon } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";

import { usePrimarySessionState } from "../../environments/primary";
import {
  type AgentEdit,
  useEnvironmentSettings,
  useSettingsEdit,
  useUpdateEnvironmentSettings,
} from "../../hooks/useSettings";
import type { AgentChange } from "./providerInstanceChange.logic";
import { useEnvironments, type EnvironmentPresentation } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentSessionState } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { getRelativeTimeState } from "../../timestampFormat";
import { useSecondsNowMs } from "../../zerops/useNowMs";
import {
  isProviderSettingsUpdateCandidate,
  isProviderUpdateActive,
  type ProviderSettingsUpdateCandidate,
} from "../ProviderUpdateLaunchNotification.logic";
import { SettingsSubPage } from "../settingsNext/SettingsSubPage";
import { PanelBar } from "../ui/panel-bar";
import { Spinner } from "../ui/spinner";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { AddProviderInstanceDialog } from "./AddProviderInstanceDialog";
import { CodingAgentsList } from "./CodingAgentsList";
import { ProviderInstanceCard } from "./ProviderInstanceCard";
import { dropEnvironmentEditor, useAgentVariables } from "./providerEnvironmentEditors";
import { UsageProviderSettings } from "./UsageProviderSettings";
import { OpenCodeProviderKeys } from "./OpenCodeProviderKeys";
import { SettingsBarEnd } from "./SettingsBar";
import { DRIVER_OPTIONS, getDriverOption } from "./providerDriverMeta";
import {
  SettingResetButton,
  SettingsLines,
  SettingsPageContainer,
  SettingsRow,
} from "./settingsLayout";
import {
  classifyProviderEnvironmentAccess,
  namedProviderEnvironment,
  providerEditorEmpty,
  type ProviderEnvironmentAccess,
  type ProviderOperateAccess,
  resolvePrimaryOperateAccess,
  resolveRemoteOperateAccess,
} from "./ProviderSettingsPanel.logic";
import { Loading } from "../ui/loading";
import { Text } from "~/components/ui/text";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";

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

const PROVIDER_SETTINGS = DRIVER_OPTIONS.map((definition) => ({
  provider: definition.value,
}));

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

/** Its agents while they cannot be read or set: read still, refused, or their Mate not answering. */
function EnvironmentUnavailableRow({
  environment,
  access,
}: {
  readonly environment: EnvironmentPresentation;
  readonly access: Exclude<ProviderEnvironmentAccess, { kind: "editable" | "read-only" }>;
}) {
  if (access.kind === "loading") {
    return (
      <Card size="rows">
        <Loading height={168} label="Coding agents" shape="area" />
      </Card>
    );
  }
  return (
    <SettingsLines>
      <SettingsRow
        title={
          access.kind === "error"
            ? "Could not connect to this Mate"
            : "Coding agents are unavailable"
        }
        description={connectionStatusText(environment.connection)}
      />
    </SettingsLines>
  );
}

interface ProviderSettingsTarget {
  readonly environmentId?: EnvironmentId;
  readonly instanceId?: ProviderInstanceId;
}

/** The person's Mates; with one named in the address, that Mate's coding agents. */
export function ProviderSettingsPanel(target: ProviderSettingsTarget) {
  return (
    <SettingsPageContainer>
      {target.environmentId === undefined ? (
        <CodingAgentsList />
      ) : (
        <MateCodingAgents
          {...target}
          environmentId={target.environmentId}
          key={`${target.environmentId}:${target.instanceId ?? ""}`}
        />
      )}
    </SettingsPageContainer>
  );
}

/**
 * One Mate's coding agents, under a trail back to the list. The address holds the Mate, so the app
 * dials it while this page is open (`__root`); its agents show once it answers.
 */
function MateCodingAgents({
  environmentId,
  instanceId,
}: Required<Pick<ProviderSettingsTarget, "environmentId">> &
  Pick<ProviderSettingsTarget, "instanceId">) {
  const { environments, isReady } = useEnvironments();
  const at = zeropsMateAt(useZeropsMateDirectory(), environmentId);
  const environment = environments.find((candidate) => candidate.environmentId === environmentId);
  const navigate = useNavigate();
  const named = useMemo(
    () => (environment === undefined ? null : namedProviderEnvironment(environment, at)),
    [at, environment],
  );
  const phase = environment?.connection.phase;
  // A Mate the listing names that is not connected yet is on its way, never unavailable.
  const dialing =
    phase === undefined
      ? !isReady || at.kind === "mate"
      : phase === "connecting" || phase === "reconnecting" || phase === "available";
  const title =
    at.kind === "mate"
      ? at.mate.project === undefined
        ? at.mate.name
        : `${at.mate.project} · ${at.mate.name}`
      : (named?.label ?? "A Mate");
  return (
    <SettingsSubPage
      trail={[
        { label: "Coding agents", onClick: () => void navigate({ to: "/settings/providers" }) },
        { label: title },
      ]}
    >
      {named !== null && phase === "connected" ? (
        <SelectedEnvironmentProviderSettings environment={named} targetInstanceId={instanceId} />
      ) : dialing ? (
        <Card size="rows">
          <Loading height={168} label={`Connecting to ${title}`} shape="area" />
        </Card>
      ) : (
        <SettingsLines>
          <SettingsRow
            title="Not answering"
            description="Its coding agents show once it answers again."
          />
        </SettingsLines>
      )}
    </SettingsSubPage>
  );
}

function SelectedEnvironmentProviderSettings({
  environment,
  targetInstanceId,
}: {
  readonly environment: EnvironmentPresentation;
  readonly targetInstanceId?: ProviderInstanceId | undefined;
}) {
  const isPrimary = environment.entry.target._tag === "PrimaryConnectionTarget";
  if (isPrimary) {
    return (
      <PrimarySessionGatedProviderSettings
        environment={environment}
        targetInstanceId={targetInstanceId}
      />
    );
  }
  return (
    <RemoteSessionGatedProviderSettings
      environment={environment}
      targetInstanceId={targetInstanceId}
    />
  );
}

function PrimarySessionGatedProviderSettings({
  environment,
  targetInstanceId,
}: {
  readonly environment: EnvironmentPresentation;
  readonly targetInstanceId?: ProviderInstanceId | undefined;
}) {
  const primarySessionState = usePrimarySessionState();
  const operateAccess = resolvePrimaryOperateAccess({
    isPrimary: true,
    session: primarySessionState.data,
    isPending: primarySessionState.isPending,
    hasError: primarySessionState.error !== null,
  });
  return (
    <AccessGatedProviderSettings
      environment={environment}
      operateAccess={operateAccess}
      targetInstanceId={targetInstanceId}
    />
  );
}

function RemoteSessionGatedProviderSettings({
  environment,
  targetInstanceId,
}: {
  readonly environment: EnvironmentPresentation;
  readonly targetInstanceId?: ProviderInstanceId | undefined;
}) {
  const sessionState = useEnvironmentSessionState(environment.environmentId);
  const operateAccess = resolveRemoteOperateAccess({
    session: sessionState.data,
    isPending: sessionState.isPending,
    hasError: sessionState.hasError,
  });
  return (
    <AccessGatedProviderSettings
      environment={environment}
      operateAccess={operateAccess}
      targetInstanceId={targetInstanceId}
    />
  );
}

function AccessGatedProviderSettings({
  environment,
  operateAccess,
  targetInstanceId,
}: {
  readonly environment: EnvironmentPresentation;
  readonly operateAccess: ProviderOperateAccess;
  readonly targetInstanceId?: ProviderInstanceId | undefined;
}) {
  const nativeProject = useEnvironmentProjectRef(environment.environmentId);
  const capabilities = usePlatformCapabilities(environment.environmentId);
  const access = classifyProviderEnvironmentAccess({
    connectionPhase: environment.connection.phase,
    hasServerConfig: environment.serverConfig !== null,
    operateAccess: nativeProject !== null && !capabilities.operate ? "denied" : operateAccess,
  });
  if (access.kind !== "editable" && access.kind !== "read-only") {
    return <EnvironmentUnavailableRow environment={environment} access={access} />;
  }
  return (
    <EnvironmentProviderSettings
      environmentId={environment.environmentId}
      environmentLabel={environment.label}
      readOnly={access.kind === "read-only"}
      targetInstanceId={targetInstanceId}
    />
  );
}

interface EnvironmentProviderSettingsProps {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly targetInstanceId?: ProviderInstanceId | undefined;
  /**
   * Render the full provider layout, greyed out and inert, when this session's
   * credential lacks `orchestration:operate` on the environment. Showing the
   * real configuration keeps the view honest; disabling interaction keeps
   * every one of its writes from being offered and then rejected.
   */
  readonly readOnly?: boolean;
}

function EnvironmentProviderSettings(props: EnvironmentProviderSettingsProps) {
  const query = useEnvironmentQuery(
    serverEnvironment.configProjection({
      environmentId: props.environmentId,
      input: {},
    }),
  );
  const providers = collectionPresentation(query, ({ config }) => config.providers, {
    subject: "Agents",
    unavailable: "This environment did not report its agents.",
  });
  if (providers.state === "ready") {
    return <EnvironmentProviderSettingsBody {...props} serverProviders={providers.items} />;
  }
  return (
    <CollectionRead presentation={providers}>
      {(items) => <EnvironmentProviderSettingsBody {...props} serverProviders={items} readOnly />}
    </CollectionRead>
  );
}

function EnvironmentProviderSettingsBody({
  environmentId,
  environmentLabel,
  targetInstanceId,
  readOnly = false,
  serverProviders,
}: EnvironmentProviderSettingsProps & { readonly serverProviders: ReadonlyArray<ServerProvider> }) {
  const settings = useEnvironmentSettings(environmentId);
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  const editSettings = useSettingsEdit(environmentId);
  const refreshServerProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const updateProvider = useAtomCommand(serverEnvironment.updateProvider, {
    reportFailure: false,
  });
  const [isRefreshingProviders, setIsRefreshingProviders] = useState(false);
  const [isAddInstanceDialogOpen, setIsAddInstanceDialogOpen] = useState(false);
  const [selectedInstanceId, setSelectedInstanceId] = useState<ProviderInstanceId | null>(
    targetInstanceId ?? null,
  );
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
  // An agent whose first check has not answered, or broke off, was not checked yet: its time is its
  // Mate's start.
  const lastCheckedAt = serverProviders.reduce<string | null>(
    (latest, provider) =>
      (provider.installed || provider.inventory === undefined) &&
      (latest === null || provider.checkedAt > latest)
        ? provider.checkedAt
        : latest,
    null,
  );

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
        noticeDoor.add(
          noticeDoor.stacked({
            type: "error",
            title: `Could not update ${PROVIDER_DISPLAY_NAMES[candidate.driver] ?? candidate.driver}`,
            description: failureWords(error, "The coding agent update could not be started."),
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
    PROVIDER_SETTINGS.map((providerSettings) =>
      String(defaultInstanceIdForDriver(providerSettings.provider)),
    ),
  );

  const rows: InstanceRow[] = [];
  const visibleDriverKinds = new Set<ProviderDriverKind>(
    PROVIDER_SETTINGS.map((providerSettings) => providerSettings.provider),
  );

  for (const providerSettings of PROVIDER_SETTINGS) {
    const driver = providerSettings.provider;
    const defaultInstanceId = defaultInstanceIdForDriver(driver);
    const explicitInstance = settings.providerInstances?.[defaultInstanceId];
    rows.push({
      instanceId: defaultInstanceId,
      instance: explicitInstance ?? defaultProviderInstanceConfig(driver),
      driver,
      isDefault: true,
      isDirty: explicitInstance !== undefined,
    });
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

  const targetInstanceMissing =
    targetInstanceId !== undefined &&
    selectedInstanceId === targetInstanceId &&
    !rows.some((row) => row.instanceId === targetInstanceId);
  const selectedRow =
    rows.find((row) => row.instanceId === selectedInstanceId) ??
    (targetInstanceMissing ? null : (rows[0] ?? null));
  const editorEmpty = providerEditorEmpty({
    providersRead: true,
    targetInstanceMissing,
  });

  const editFailed = (failed: string, reason: string) =>
    noticeDoor.add(noticeDoor.stacked({ type: "error", title: failed, description: reason }));

  const editProviderInstance = async (edit: AgentEdit, failed: string) => {
    const result = await editSettings({ providerInstance: edit });
    if (result._tag !== "Failure") return true;
    if (isAtomCommandInterrupted(result)) return false;
    editFailed(failed, failureWords(squashAtomCommandFailure(result), "Try again."));
    return false;
  };

  const changeProviderInstance = ({ instanceId, driver }: InstanceRow, change: AgentChange) =>
    void editProviderInstance(
      { kind: "change", instanceId, driver, change },
      "Could not save the coding agent",
    );

  const variablesOf = useAgentVariables(environmentId, (reason) =>
    editFailed("Could not save the coding agent", reason),
  );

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

  // What each is called: its person's name for it, else the agent's own.
  const namedRows = new Map(
    rows.map((row) => {
      const driverOption = getDriverOption(row.driver);
      const name = row.instance.displayName?.trim() || driverOption?.label || String(row.driver);
      return [row.instanceId, { driverOption, name }];
    }),
  );
  const renderProviderInstance = (row: InstanceRow, mode: "list" | "editor") => {
    const { driverOption, name } = namedRows.get(row.instanceId)!;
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
    const removeProviderInstance = async (failed: string) => {
      // Dropped at the press: a save still under way then brings nothing typed back after it.
      dropEnvironmentEditor(variablesOf(row).key);
      await editProviderInstance(
        { kind: "remove", instanceId: row.instanceId, driver: row.driver },
        failed,
      );
    };

    return (
      <ProviderInstanceCard
        key={row.instanceId}
        instanceId={row.instanceId}
        instance={row.instance}
        driverOption={driverOption}
        liveProvider={liveProvider}
        mode={mode}
        name={name}
        nameShared={[...namedRows.values()].filter((other) => other.name === name).length > 1}
        selected={mode === "list" && selectedRow?.instanceId === row.instanceId}
        onSelect={mode === "list" ? () => setSelectedInstanceId(row.instanceId) : undefined}
        readOnly={readOnly}
        setup={
          mode === "editor" && row.driver === "opencode" && row.isDefault ? (
            <OpenCodeProviderKeys environmentId={environmentId} readOnly={readOnly} />
          ) : null
        }
        onChange={(change) => changeProviderInstance(row, change)}
        variables={variablesOf(row)}
        onDelete={
          mode === "editor" && !row.isDefault
            ? () => void removeProviderInstance("Could not delete the coding agent")
            : undefined
        }
        headerAction={
          mode === "editor" && row.isDefault && row.isDirty ? (
            <SettingResetButton
              label={`${resetLabel} provider settings`}
              whole
              onClick={() => void removeProviderInstance("Could not reset the coding agent")}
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

  return (
    <>
      {readOnly ? null : (
        <SettingsBarEnd>
          <Button
            aria-label="Add coding agent"
            onClick={() => setIsAddInstanceDialogOpen(true)}
            size="sm"
            variant="secondary"
          >
            <PlusIcon />
            <span className="max-sm:hidden">Add</span>
          </Button>
        </SettingsBarEnd>
      )}
      <div className="grid gap-12">
        <div className="grid gap-3">
          {readOnly ? (
            <SettingsLines>
              <SettingsRow
                title="Limited permissions"
                description={`This session can view ${environmentLabel}'s coding agents, but its credential does not allow changing them.`}
              />
            </SettingsLines>
          ) : null}
          <Card className="overflow-hidden lg:grid lg:h-[min(38rem,calc(100dvh-16rem))] lg:min-h-[30rem] lg:grid-cols-[20rem_minmax(0,1fr)]">
            <div className="border-b border-rule lg:flex lg:min-h-0 lg:flex-col lg:border-r lg:border-b-0">
              <PanelBar className="justify-between">
                <span className="text-2xs font-medium text-muted-foreground">Coding agent</span>
                <span className="text-2xs font-medium text-muted-foreground">On</span>
              </PanelBar>
              <List className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                {rows.map((row) => renderProviderInstance(row, "list"))}
              </List>
              <PanelBar className="justify-between" edge={rows.length > 0 ? "top" : "none"}>
                <ProviderLastChecked lastCheckedAt={lastCheckedAt} />
                {!readOnly ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          disabled={isRefreshingProviders}
                          onClick={() => void refreshProviders()}
                          aria-label="Check coding agents again"
                        >
                          {isRefreshingProviders ? (
                            <Spinner size="xs" />
                          ) : (
                            <RefreshCwIcon className="size-3" />
                          )}
                        </Button>
                      }
                    />
                    <TooltipPopup side="top">Check coding agents again</TooltipPopup>
                  </Tooltip>
                ) : null}
              </PanelBar>
            </div>

            <div className="min-w-0 lg:min-h-0">
              {selectedRow ? (
                renderProviderInstance(selectedRow, "editor")
              ) : (
                <Text className="p-6" render={<div />} variant="description">
                  {editorEmpty === "missing"
                    ? "This coding agent is no longer available on this device."
                    : editorEmpty === "none"
                      ? "No coding agents yet."
                      : null}
                </Text>
              )}
            </div>
          </Card>
        </div>

        <UsageProviderSettings
          key={environmentId}
          environmentId={environmentId}
          environmentLabel={environmentLabel}
          sources={settings.usageLimitSources}
          readOnly={readOnly}
        />
      </div>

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
