import { SectionHeader } from "~/components/ui/section";

import { settingsSections } from "../settingsNext.logic";

export function PlacesSection() {
  return <SectionHeader title={settingsSections.places.title} />;
}
