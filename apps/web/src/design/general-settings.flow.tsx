import { SettingsBreadcrumb } from "~/components/settings/SettingsBreadcrumb";
import { GeneralSettingsPanel } from "~/components/settings/SettingsPanels";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";

import states from "./general-settings.states";
import { defineFlow } from "./mount";

function GeneralSettingsView() {
  return (
    <>
      <WorkspacePageHeader>
        <SettingsBreadcrumb pathname="/settings/general" />
      </WorkspacePageHeader>
      <div className="min-h-0 flex flex-1 flex-col">
        <GeneralSettingsPanel />
      </div>
    </>
  );
}

export default defineFlow<(typeof states.states)[number], Record<string, never>>(states, {
  view: GeneralSettingsView,
  frame: "page",
  states: { default: {} },
});
