import { McpPanelBody } from "~/components/mcp/McpPanel";
import { SettingsSubPage } from "~/components/settingsNext/SettingsSubPage";
import { Page } from "~/components/ui/page";

import states from "./mate-tools.states";
import { mateToolsFixtures, type McpFixtureProps } from "./mcp.fixtures";
import { defineFlow } from "./mount";

/** The Tools page as Mate Settings draws it: under the Mate's trail, in the page's column. */
function MateSettingsTools(props: McpFixtureProps) {
  return (
    <Page>
      <SettingsSubPage trail={[{ label: props.mateName ?? "This Mate" }, { label: "Tools" }]}>
        <McpPanelBody {...props} />
      </SettingsSubPage>
    </Page>
  );
}

export default defineFlow<(typeof states.states)[number], McpFixtureProps>(states, {
  view: MateSettingsTools,
  frame: "page",
  states: mateToolsFixtures,
});
