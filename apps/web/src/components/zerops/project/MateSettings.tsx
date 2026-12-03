import { ChevronRightIcon } from "lucide-react";
import { useId, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";
import type { ZeropsMenuAction } from "../ZeropsProjectMenu";
import type { mateSettingsActions } from "./projectSettings.logic";

type MateSettingsRead = ReturnType<typeof mateSettingsActions>;

export function MateSettings({
  actions,
  renderHeader,
  workspace,
  signIns,
}: {
  readonly actions: MateSettingsRead;
  readonly renderHeader: (lifecycle: ReactNode) => ReactNode;
  readonly workspace?: ReactNode;
  readonly signIns?: ReactNode;
}) {
  const { lifecycle, rows, check, deletion, version, notifications } = actions;
  const showRows =
    rows.length > 0 ||
    check !== undefined ||
    notifications !== undefined ||
    workspace != null ||
    signIns != null;
  return (
    <div className="grid min-w-0 gap-4" data-zerops-surface="mate-settings">
      <ul>
        {renderHeader(
          lifecycle.length === 0
            ? null
            : lifecycle.map((action) => <LifecyclePress action={action} key={action.id} />),
        )}
      </ul>
      {showRows ? (
        <List edges>
          {rows.map((action) => (
            <MateSettingsRow action={action} key={action.id} />
          ))}
          {check === undefined ? null : <MateSettingsRow action={check} />}
          {notifications === undefined ? null : (
            <Row
              control={
                <Switch
                  aria-label="Notify me"
                  checked={notifications.enabled}
                  onCheckedChange={notifications.toggle}
                />
              }
              size="sm"
              title="Notify me"
            />
          )}
          {workspace == null ? null : (
            <Row control={workspace} line={version} lineWraps size="sm" title="Workspace" />
          )}
          {signIns == null ? null : <Row control={signIns} size="sm" title="Sign-ins" />}
        </List>
      ) : null}
      {deletion === undefined ? null : (
        <section className="grid gap-1" data-mate-danger-zone="">
          <SectionHeader title="Danger zone" />
          <div>
            <Button
              data-mate-settings-action={deletion.id}
              disabled={deletion.disabled}
              onClick={deletion.onSelect}
              size="sm"
              variant="destructive"
            >
              {deletion.label}
            </Button>
          </div>
          {deletion.why === undefined ? null : <Text variant="note">{deletion.why}</Text>}
        </section>
      )}
    </div>
  );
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

function MateSettingsRow({
  action,
}: {
  readonly action: MateSettingsRead["rows"][number] | NonNullable<MateSettingsRead["check"]>;
}) {
  return (
    <Row
      aria-disabled={action.disabled}
      control={
        action.disabled ? undefined : (
          <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        )
      }
      data-mate-settings-action={action.id}
      line={action.why}
      lineWraps
      pressable
      render={
        <Button
          disabled={action.disabled}
          onClick={"onSelect" in action ? action.onSelect : undefined}
          variant="bare"
        />
      }
      size="sm"
      title={action.label}
    />
  );
}
