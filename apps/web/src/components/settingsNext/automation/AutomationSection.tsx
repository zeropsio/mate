import { SectionHeader } from "~/components/ui/section";

import { settingsSections } from "../settingsNext.logic";

export function AutomationSection() {
  return <SectionHeader title={settingsSections.automation.title} />;
}
