import { McpPanelBody } from "~/components/mcp/McpPanel";
import { PageTop } from "~/components/settingsNext/PageTop";
import { MatePageLink } from "~/components/settingsNext/SettingsSubPage";
import { Page, PageBody } from "~/components/ui/page";

import states from "./mate-tools.states";
import { mateToolsFixtures, type McpFixtureProps } from "./mcp.fixtures";
import { defineFlow } from "./mount";

/** The Tools section as a Mate's Agents page draws it, under its line. */
function MateSettingsTools(props: McpFixtureProps) {
  return (
    <Page>
      <PageBody>
        <PageTop
          back={<MatePageLink groupId="design-project" mate="mate" sub="settings" />}
          name={`${props.mateName ?? "This Mate"}’s agents`}
        />
        <McpPanelBody {...props} />
      </PageBody>
    </Page>
  );
}

export default defineFlow<(typeof states.states)[number], McpFixtureProps>(states, {
  view: MateSettingsTools,
  frame: "page",
  states: mateToolsFixtures,
});
