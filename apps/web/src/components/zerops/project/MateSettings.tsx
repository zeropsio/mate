import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { useId, type ReactElement, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";
import type { ZeropsMenuAction } from "../ZeropsProjectMenu";
import type { mateSettingsActions } from "./projectSettings.logic";

type MateSettingsRead = ReturnType<typeof mateSettingsActions>;

export interface MateSettingsServerRow {
  readonly title: string;
  readonly line?: ReactNode;
  readonly control?: ReactNode;
}

export function MateSettings({
  actions,
  agents,
  configuration,
  dialogs,
  project,
  access,
  renderHeader,
  workspace,
}: {
  readonly actions: MateSettingsRead;
  readonly agents?: ReactNode;
  readonly configuration?: ReactNode;
  readonly dialogs?: ReactNode;
  readonly project?: { readonly name: string; readonly role: string | null };
  readonly access?: ReactNode;
  readonly renderHeader: (lifecycle: ReactNode) => ReactNode;
  readonly workspace?: {
    readonly server?: MateSettingsServerRow;
    readonly restartFailure?: string;
    readonly addresses?: (() => void) | undefined;
    readonly vault?: { readonly open: () => void; readonly count: number | undefined } | undefined;
    readonly platformUrl: string;
    readonly services?: number | undefined;
  };
}) {
  const { lifecycle, identity, projectChange, handOver, leave, deletion, notifications } = actions;
  const hasProject = project !== undefined || projectChange !== undefined;
  const showProject = hasProject || handOver !== undefined || access != null || leave !== undefined;
  const projectLine = [
    project?.role == null ? undefined : `Role: ${project.role}`,
    projectChange?.why,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="grid min-w-0 max-w-[720px] gap-6" data-zerops-surface="mate-settings">
      <ul>
        {renderHeader(
          lifecycle.length === 0
            ? null
            : lifecycle.map((action) => <LifecyclePress action={action} key={action.id} />),
        )}
      </ul>
      {agents == null ? null : (
        <Section title="Agents">
          <List edges>{agents}</List>
        </Section>
      )}
      {identity === undefined && configuration == null ? null : (
        <Section title="Mate">
          <List edges>
            {identity === undefined ? null : <MateSettingsAction action={identity} />}
            {configuration}
          </List>
        </Section>
      )}
      {showProject ? (
        <Section title="Project">
          <List edges>
            {hasProject ? (
              <Row
                control={
                  projectChange === undefined ? undefined : (
                    <Button
                      data-mate-settings-action={projectChange.id}
                      disabled={projectChange.disabled}
                      onClick={projectChange.onSelect}
                      size="sm"
                      variant="secondary"
                    >
                      Change
                    </Button>
                  )
                }
                controlStays
                line={projectLine || undefined}
                lineWraps
                setting
                size="sm"
                title={project?.name ?? "Project or role"}
              />
            ) : null}
            {handOver === undefined ? null : <MateSettingsAction action={handOver} />}
            {access}
            {leave === undefined ? null : <MateSettingsAction action={leave} />}
          </List>
        </Section>
      ) : null}
      {workspace === undefined ? null : (
        <Section title="Workspace">
          <List edges>
            {workspace.server === undefined ? null : (
              <Row controlStays lineWraps setting size="sm" {...workspace.server} />
            )}
            {workspace.restartFailure === undefined ? null : (
              <Row
                line={workspace.restartFailure}
                lineWraps
                setting
                size="sm"
                title="Restart failed"
              />
            )}
            {workspace.addresses === undefined ? null : (
              <MateSettingsAction
                action={{ id: "addresses", label: "Addresses", onSelect: workspace.addresses }}
              />
            )}
            {workspace.vault === undefined ? null : (
              <MateSettingsAction
                action={{ id: "vault", label: "Vault", onSelect: workspace.vault.open }}
                line={countLine(workspace.vault.count, "value", "values")}
              />
            )}
            <MateSettingsLink
              external
              line={countLine(workspace.services, "service", "services")}
              render={<a href={workspace.platformUrl} rel="noreferrer" target="_blank" />}
              title="Open in Platform"
            />
          </List>
        </Section>
      )}
      {notifications === undefined ? null : (
        <Section title="Only for you">
          <List edges>
            <Row
              control={
                <Switch
                  aria-label="Notify me"
                  checked={notifications.enabled}
                  onCheckedChange={notifications.toggle}
                />
              }
              controlStays
              setting
              size="sm"
              title="Notify me"
            />
          </List>
        </Section>
      )}
      {deletion === undefined ? null : (
        <Section data-mate-danger-zone="" title="Danger zone">
          <List edges>
            <MateSettingsAction action={deletion} />
          </List>
        </Section>
      )}
      {dialogs}
    </div>
  );
}

function countLine(
  count: number | undefined,
  singular: string,
  plural: string,
): string | undefined {
  return count === undefined ? undefined : `${count} ${count === 1 ? singular : plural}`;
}

function LifecyclePress({ action }: { readonly action: ZeropsMenuAction }) {
  const reasonId = useId();
  return (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <Button
        aria-describedby={action.why === undefined ? undefined : reasonId}
        className="max-w-full whitespace-normal text-start"
        data-mate-lifecycle-action={action.id}
        disabled={action.disabled}
        onClick={action.onSelect}
        size="sm"
        variant={action.variant === "destructive" ? "destructive-ghost" : "secondary"}
      >
        {action.label}
      </Button>
      {action.why === undefined ? null : (
        <Text className="wrap-anywhere" id={reasonId} variant="note">
          {action.why}
        </Text>
      )}
    </span>
  );
}

function MateSettingsAction({
  action,
  line,
}: {
  readonly action: ZeropsMenuAction;
  readonly line?: string | undefined;
}) {
  return (
    <Row
      aria-disabled={action.disabled}
      control={
        action.disabled ? undefined : (
          <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        )
      }
      controlStays
      data-mate-settings-action={action.id}
      line={action.why ?? line}
      lineWraps
      pressable
      render={<Button disabled={action.disabled} onClick={action.onSelect} variant="bare" />}
      setting
      size="sm"
      title={
        action.variant === "destructive" ? (
          <span className="text-destructive">{action.label}</span>
        ) : (
          action.label
        )
      }
    />
  );
}

export function MateSettingsLink({
  attention = false,
  external,
  lead,
  line,
  render,
  title,
}: {
  readonly attention?: boolean;
  readonly external?: boolean;
  readonly lead?: ReactNode;
  readonly line?: ReactNode;
  readonly render: ReactElement;
  readonly title: ReactNode;
}) {
  const Icon = external === true ? ArrowUpRightIcon : ChevronRightIcon;
  return (
    <Row
      className="[&_[data-slot=row-line]]:wrap-anywhere"
      control={
        <>
          {attention ? <Badge aria-label="Needs attention" dot role="img" tone="warning" /> : null}
          <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
        </>
      }
      controlStays
      lead={lead}
      line={line}
      lineWraps
      pressable
      render={render}
      setting
      size="sm"
      title={title}
    />
  );
}
