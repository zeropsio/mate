import type { ComponentProps } from "react";

import { ProviderUpdatePrimaryNotification } from "~/components/ProviderUpdatePrimaryNotification";
import { DiagnosticsSettingsPanel } from "~/components/settings/DiagnosticsSettings";
import {
  SettingsRow,
  SettingsGroup,
  SettingsPageContainer,
} from "~/components/settings/settingsLayout";
import { SettingsRoutePage } from "~/components/settings/SettingsRoutePage";

import { defineFlow } from "./mount";
import states from "./settings-page.states";

export default defineFlow<(typeof states.states)[number], ComponentProps<typeof SettingsRoutePage>>(
  states,
  {
    view: SettingsRoutePage,
    frame: "page",
    states: {
      page: {
        children: (
          <SettingsPageContainer>
            <SettingsGroup title="Reading">
              <SettingsRow description="As your system says it" title="Time" />
            </SettingsGroup>
          </SettingsPageContainer>
        ),
      },
      diagnostics: {
        children: (
          <>
            <DiagnosticsSettingsPanel />
            <ProviderUpdatePrimaryNotification />
          </>
        ),
      },
    },
  },
);
