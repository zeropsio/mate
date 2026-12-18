/**
 * Settings › Providers, per Mate: whether the Mate on Zerops keeps its daily backup in its project
 * (the server's zerops/mateBackup.ts). On by default; off, the Mate leaves one point that says so, and
 * a new disk then starts fresh.
 */
import { Switch } from "../ui/switch";
import { SettingsRow, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

export function MateBackupSetting({
  enabled,
  onChange,
  readOnly,
}: {
  readonly enabled: boolean;
  readonly onChange: (enabled: boolean) => void;
  readonly readOnly: boolean;
}) {
  return (
    <SettingsSection title="Backup">
      <SettingsRow
        {...searchableSetting("mate-backup")}
        description="On Zerops, once a day, this Mate keeps a copy of its conversations and settings in its own project, so a lost disk comes back."
        control={
          <Switch
            checked={enabled}
            disabled={readOnly}
            onCheckedChange={(checked) => onChange(Boolean(checked))}
            aria-label="Daily backup"
          />
        }
      />
    </SettingsSection>
  );
}
