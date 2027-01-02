/**
 * A project's Production in its menu: its address, one press away. One app says its address and
 * opens it; of several none is picked, they open as Open's own list (`AppsList`). With no address
 * to open, or none read yet, it says how Production stands and leads to its page. Two lines
 * whatever it says, so the menu under it never moves as the addresses are read.
 */
import { countWords } from "@t3tools/shared/listWords";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, GlobeIcon } from "lucide-react";
import { useId } from "react";

import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";

import { MenuItem, MenuItemText, MenuSub, MenuSubPopup, MenuSubTrigger } from "../../ui/menu";
import { AppsList } from "../addresses/OpenApp";
import { addressesOf, listedApps } from "../addresses/openApp.logic";
import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { useWayPlaces } from "../workWay/useWayPlaces";
import { usePlaceSites } from "./PlaceSites";

interface ProductionMenuItemProps {
  readonly groupId: string;
  /** Shuts the menu, as a press in the list of several apps leads away. */
  readonly onClose: () => void;
  /** The press leads to another page of Mate's own. */
  readonly onLeave?: (() => void) | undefined;
}

/** Nothing where the project has no Production. */
export function ProductionMenuItem(props: ProductionMenuItemProps) {
  const production = useWayPlaces(props.groupId).find(({ kind }) => kind === "production");
  return production?.page === undefined ? null : (
    <Item {...props} environmentId={production.page} stands={production.word} />
  );
}

function Item({
  groupId,
  environmentId,
  stands,
  onClose,
  onLeave,
}: ProductionMenuItemProps & {
  readonly environmentId: string;
  /** How it stands, in its row's words. */
  readonly stands: string | undefined;
}) {
  const said = useId();
  const sites = usePlaceSites(groupId, environmentId);
  const apps = listedApps(sites?.changed ?? []).filter((app) => addressesOf(app).length > 0);
  const words = (line: string | undefined) => (
    <>
      <GlobeIcon />
      <MenuItemText
        description={line ?? "\u00a0"}
        descriptionId={said}
        label={PLACE_WORDS.production}
      />
    </>
  );
  // The app's own domain leads its addresses.
  const only = apps.length === 1 ? addressesOf(apps[0]!)[0] : undefined;
  if (only !== undefined)
    return (
      <MenuItem
        aria-describedby={said}
        render={<a href={only.url} rel="noopener noreferrer" target="_blank" />}
      >
        {words(only.host)}
        <span className="ms-auto ps-2">
          <ArrowUpRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        </span>
      </MenuItem>
    );
  if (sites === undefined || apps.length === 0)
    return (
      <MenuItem
        aria-describedby={said}
        onClick={onLeave}
        render={<Link {...placePageLocation(groupId, environmentId)} />}
      >
        {words(stands)}
      </MenuItem>
    );
  return (
    <MenuSub>
      <MenuSubTrigger aria-describedby={said}>
        {words(countWords(apps.length, "app", "apps"))}
      </MenuSubTrigger>
      <MenuSubPopup aria-label={PLACE_WORDS.production} width="fit">
        <LeaveDialogContext value={onClose}>
          <div className="p-2">
            <AppsList
              manage={{ groupId, environmentId }}
              parts={sites.changed}
              place={sites.place}
            />
          </div>
        </LeaveDialogContext>
      </MenuSubPopup>
    </MenuSub>
  );
}
