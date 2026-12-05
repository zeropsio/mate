import { SectionHeader } from "~/components/ui/section";

import { settingsSections } from "../settingsNext.logic";

export function PeopleSection() {
  return <SectionHeader title={settingsSections.people.title} />;
}
