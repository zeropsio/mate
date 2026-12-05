import { SectionHeader } from "~/components/ui/section";

import { settingsSections } from "../settingsNext.logic";

export function AccessSection() {
  return <SectionHeader title={settingsSections.access.title} />;
}
