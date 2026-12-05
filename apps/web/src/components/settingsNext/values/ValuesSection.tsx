import { SectionHeader } from "~/components/ui/section";

import { settingsSections } from "../settingsNext.logic";

export function ValuesSection() {
  return <SectionHeader title={settingsSections.values.title} />;
}
