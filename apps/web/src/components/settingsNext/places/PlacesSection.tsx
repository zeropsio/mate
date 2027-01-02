import type { ComponentProps } from "react";
import { useAtomValue } from "@effect/atom-react";

import { placeRowsAtom } from "~/zerops/applicationFlow";
import { useFrontDoorAsk } from "~/zerops/frontDoorAsk";

import type { PlaceAccessPeople } from "../access/AccessSection";
import type { PlaceSubPageId, SettingsSearch } from "../settingsNext.logic";
import { PlacePage, ToProject } from "./PlacePage";
import { PlaceSubPage } from "./PlaceSubPage";

/**
 * A place's own page (`PlacePage`) or one of its Domains, Vault and Settings pages (`PlaceSubPage`),
 * under the project. The places themselves are listed on the project's page: an address that names
 * none leads there.
 */
export function PlacesSection({
  groupId,
  place,
  sub,
  addresses,
  access,
  release,
}: {
  readonly groupId: string;
  readonly place?: string | undefined;
  /** One of the place's pages below its page. */
  readonly sub?: PlaceSubPageId | undefined;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
  /** The project's access reads, which a place's settings changes access through. */
  readonly access: ComponentProps<typeof PlaceAccessPeople>["reads"];
  readonly release: ComponentProps<typeof PlacePage>["release"];
}) {
  const frontDoor = useFrontDoorAsk(groupId);
  const rows = useAtomValue(placeRowsAtom(groupId, frontDoor.asker));
  if (place === undefined) return <ToProject groupId={groupId} />;
  if (sub !== undefined)
    return (
      <PlaceSubPage
        access={access}
        addresses={addresses}
        groupId={groupId}
        place={place}
        rows={rows}
        sub={sub}
      />
    );
  return <PlacePage groupId={groupId} place={place} release={release} rows={rows} />;
}
