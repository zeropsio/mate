import { SectionHeader } from "~/components/ui/section";

import { settingsSections } from "../settingsNext.logic";

export function MatesSection() {
  return <SectionHeader title={settingsSections.mates.title} />;
}
