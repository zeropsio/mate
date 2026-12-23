import type { EnvironmentId, UnifiedSettings } from "@t3tools/contracts";
import { ConfirmDialog } from "~/components/ConfirmDialog";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { Button } from "../ui/button";
import { AddUsageLimitSourceDialog } from "./AddUsageLimitSourceDialog";
import { searchableSetting } from "./settingsSearch";
import {
  SettingsGroup,
  SettingsLines,
  SettingsRow,
  useSettingsSearchTarget,
} from "./settingsLayout";

/** Hub management follows the selected device and access rules of provider settings. */
export function UsageProviderSettings({
  environmentId,
  environmentLabel,
  sources,
  readOnly,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly sources: UnifiedSettings["usageLimitSources"];
  readonly readOnly: boolean;
}) {
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  const [adding, setAdding] = useState(false);
  const entries = Object.entries(sources);

  return (
    <>
      {entries.length === 0 ? (
        // Nothing yet: the card says so, with no heading over nothing.
        <UsageProvidersNone add={readOnly ? undefined : () => setAdding(true)} />
      ) : (
        <SettingsGroup
          {...searchableSetting("usage-providers")}
          action={
            readOnly ? undefined : (
              <Button onClick={() => setAdding(true)} size="xs" variant="secondary">
                <PlusIcon aria-hidden />
                Add hub
              </Button>
            )
          }
        >
          {entries.map(([id, source]) => {
            const label = source.label?.trim() || source.url;
            return (
              <SettingsRow
                key={id}
                title={label}
                description={
                  <span className="break-all">
                    CLI Proxy{source.enabled ? "" : " · Disabled"}
                    {label !== source.url ? ` · ${source.url}` : ""}
                  </span>
                }
                control={
                  !readOnly ? (
                    <RemoveUsageProviderButton
                      label={label}
                      onConfirm={() => updateSettings({ usageLimitSources: { [id]: null } })}
                    />
                  ) : null
                }
              />
            );
          })}
        </SettingsGroup>
      )}
      {adding && !readOnly ? (
        <AddUsageLimitSourceDialog
          open
          onOpenChange={setAdding}
          environmentId={environmentId}
          environmentLabel={environmentLabel}
        />
      ) : null}
    </>
  );
}

/** Removing a hub deletes its stored management key, so it requires confirmation. */
function RemoveUsageProviderButton({
  label,
  onConfirm,
}: {
  readonly label: string;
  readonly onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Remove
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Remove ${label}?`}
        description="The hub's management key is deleted from this server. Its accounts leave the Limits view; the hub itself is untouched. Add it again with the URL and key to bring them back."
        confirm="Remove hub"
        tone="destructive"
        onConfirm={onConfirm}
      />
    </>
  );
}

/** No usage provider yet: one row on its card, which adds the first. */
function UsageProvidersNone({ add }: { readonly add: (() => void) | undefined }) {
  const setting = searchableSetting("usage-providers");
  const anchor = useSettingsSearchTarget<HTMLDivElement>(setting.id);
  return (
    <div id={setting.id} ref={anchor} tabIndex={-1}>
      <SettingsLines>
        <SettingsRow
          control={
            add === undefined ? undefined : (
              <Button onClick={add} size="sm" variant="secondary">
                <PlusIcon aria-hidden />
                Add hub
              </Button>
            )
          }
          description="A hub that reports how much of each subscription is left"
          title="No usage providers"
        />
      </SettingsLines>
    </div>
  );
}
